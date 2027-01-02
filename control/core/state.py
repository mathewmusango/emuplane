#!/usr/bin/env python3
"""Shared control-plane state and helpers: the store, sessions, regions, and the registry. No HTTP handlers."""

from __future__ import annotations

import base64
import contextvars
import hashlib
import hmac
import html
import json
import os
import re
import secrets
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler  # noqa: F401  (the handlers' base class, re-exported)
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlencode, urlsplit  # noqa: F401  (unquote is re-exported)

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Only what this layer itself uses: the console's modules are imported by `web.py`, so a
# gateway-only image does not have to carry them.
import signed  # noqa: E402  (local module: the root-signed calls)
import traffic  # noqa: E402  (local module: the gateway's bounded request record)
from dynamo import Dynamo, DynamoError  # noqa: E402
from backends import profile  # noqa: E402
from core.net import (  # noqa: F401,E402  (re-exported)
    CONTROL_PORT,
    GATEWAY_PORT,
    client_endpoint,
    connection,
    control_token_value,
    gateway_auth_enabled,
    gateway_endpoint,
    generated_control_token,
    store_account,
    store_region,
    url_host,
)
from store import Store, StoreNotProvisioned  # noqa: E402
from token_digest import digest as token_digest  # noqa: E402  (one keyed digest, shared with the token CLI)
from core import traces  # noqa: E402  (outbound trace-context propagation)
from core.log_gate import emit  # noqa: E402

# No database file: control-plane documents live in the emulator's DynamoDB (control/store.py), whose tables Layer 0 creates.
# The API bearer token is trusted only as a keyed digest in the settings store, never as a value.
# control/api_token.py writes that digest from the deployment's setting (EP_API_TOKEN) or a rotation.
TOKEN_KEY = "admin_token"

# The signed-in principal of the request being served; a background poller leaves it empty.
CALLER_PRINCIPAL: contextvars.ContextVar[str] = contextvars.ContextVar(
    "caller_principal", default=""
)


def stored_token_hash() -> str:
    """The digest in the settings store, read fresh so a rotation in another process takes effect."""
    try:
        raw = DB.get("settings", TOKEN_KEY)
    except (OSError, DynamoError):
        return ""
    if not raw:
        return ""
    try:
        return str(json.loads(raw).get("hash") or "")
    except ValueError:
        return ""


def bearer_ok(presented: str) -> bool:
    """True when the presented bearer token matches the stored digest."""
    if not presented:
        return False
    expected = stored_token_hash()
    if not expected:
        return False
    return secrets.compare_digest(token_digest(presented), expected)
# The fallback region for unsigned callers; every region exists, chosen by the request's SigV4 scope.
DEFAULT_REGION = "us-east-1"
# The regions seen at the gateway so far, for the UI only.
SEEN_REGIONS: set[str] = set()
SEEN_LOCK = threading.Lock()

# One file in one PutObject; the in-memory emulator's cap is a lab decision, not an S3 limit.
MAX_UPLOAD_BYTES = 25 * 1024 * 1024

# The storage classes a rewrite may name, and the canned grants an object ACL may carry.
STORAGE_CLASSES = (
    "STANDARD",
    "REDUCED_REDUNDANCY",
    "STANDARD_IA",
    "ONEZONE_IA",
    "INTELLIGENT_TIERING",
    "GLACIER_IR",
    "GLACIER",
    "DEEP_ARCHIVE",
    "OUTPOSTS",
)
OBJECT_ACLS = ("private", "public-read", "public-read-write", "authenticated-read")


def s3_error(body: str, status: int) -> str:
    """S3's own sentence out of an error document, so the console repeats rather than paraphrases."""
    code = xml_value(body, "Code")
    message = xml_value(body, "Message")
    if code and message:
        return f"{code}: {message}"
    return message or code or f"S3 answered {status}"

_CONTENT_TYPE_RE = re.compile(r"^[-\w.+/]+\s*(;.*)?$")


def safe_content_type(value: str) -> str:
    """The file's type as S3 should store it, or a neutral one: a CR/LF would split the header."""
    kind = (value or "").split("\r")[0].split("\n")[0].strip()[:128]
    return kind if kind and _CONTENT_TYPE_RE.match(kind) else "application/octet-stream"


# The endpoint this control fronts; anything answering the same APIs works, and the label comes from the URL.
# Empty takes a single-host lab's emulator, which is where a bare `python app.py` finds one.
NODE_URL = os.environ.get("EP_BACKEND_URL", "").strip().rstrip("/") or "http://localhost:4566"
# The node is named after its host, not its backend: the backend is read from the emulator's
# own health route (see `read_health`), so the key that holds its state never depends on it.
NODE_NAME = (urlsplit(NODE_URL).hostname or "").strip() or "node"
POLL_SECONDS = int(os.environ.get("EP_POLL_SECONDS", "10"))

API_VERSION = "v1"
STARTED_AT = time.time()
# Canonical public addresses for the UI; a deployment publishes them (a reverse proxy or a port).
GATEWAY_URL = os.environ.get("EP_GATEWAY_URL", "").strip().rstrip("/")
CONSOLE_URL = os.environ.get("EP_CONSOLE_URL", "").strip().rstrip("/")

# The version this image was built as, written beside this file by the Dockerfile. Nothing
# in a deployment types it, so it cannot go stale; `EP_VERSION` is only an override.
VERSION_FILE = Path(__file__).resolve().parent / "VERSION"


def product_version() -> str:
    """What About reports: the version the image was built as, or the deployment's override."""
    named = os.environ.get("EP_VERSION", "").strip()
    if named:
        return named
    try:
        baked = VERSION_FILE.read_text(encoding="utf-8").strip()
    except OSError:
        return "dev"
    return baked or "dev"


# The two public addresses must be known; the endpoint falls back to a single-host lab, and the node name to the URL's host.
REQUIRED_SETTINGS = ("EP_GATEWAY_URL", "EP_CONSOLE_URL")


def missing_settings() -> list[str]:
    """The `.env` keys a deployment must name, read at start-up so importing a module never exits."""
    return [name for name in REQUIRED_SETTINGS if not os.environ.get(name, "").strip()]
# Regions the picker offers; anything seen at the gateway is added to the account's own list.
REGION_CHOICES = [
    "us-east-1", "us-east-2", "us-west-1", "us-west-2",
    "ca-central-1", "ca-west-1", "sa-east-1", "mx-central-1",
    "eu-west-1", "eu-west-2", "eu-west-3", "eu-central-1", "eu-central-2",
    "eu-north-1", "eu-south-1", "eu-south-2", "eusc-de-east-1",
    "ap-south-1", "ap-south-2", "ap-east-1", "ap-east-2",
    "ap-southeast-1", "ap-southeast-2", "ap-southeast-3", "ap-southeast-4",
    "ap-southeast-5", "ap-southeast-7",
    "ap-northeast-1", "ap-northeast-2", "ap-northeast-3",
    "me-south-1", "me-central-1", "af-south-1", "il-central-1",
]

# The React console, built by `npm run build` in `web/` and mounted here; the server-rendered pages stay at /classic.
STATIC_DIR = os.environ.get("MC_STATIC_DIR", "/app/static")
PUBLIC_DIR = os.environ.get("MC_PUBLIC_DIR", "/app/public")
SPA_ROUTES = {"/", "/resources", "/traffic", "/shell", "/services/catalogue",
              "/Account", "/credentials", "/settings", "/about", "/switch-role"}
# Public login pages: `POST /api/auth/login` mints the session, so this route is the login page.
PUBLIC_SPA_ROUTES = {"/login", "/signin"}
# The console sits under a prefix so the public root belongs to the emulator; `/api` stays the control's.
CONSOLE_PREFIX = os.environ.get("EP_CONSOLE_PATH_PREFIX", "/console").strip().rstrip("/")
# Top-level names Emuplane answers itself, so a bucket with one of them could never be reached.
RESERVED_BUCKET_NAMES = frozenset({"api", "console", "health", "readyz", "v2", "metrics", "_emuplane"})


def console_path(path: str = "/") -> str:
    """A console route as the public address: `/login` becomes `/console/login`."""
    if not path.startswith("/") or path.startswith("//"):
        return path
    if not CONSOLE_PREFIX:
        return path
    if path == CONSOLE_PREFIX or path.startswith(CONSOLE_PREFIX + "/"):
        return path
    return CONSOLE_PREFIX + path


def without_console_prefix(path: str) -> str:
    """The console route behind the public prefix; `/console` itself is `/`."""
    if CONSOLE_PREFIX and (
        path == CONSOLE_PREFIX or path.startswith(CONSOLE_PREFIX + "/")
    ):
        return path[len(CONSOLE_PREFIX) :] or "/"
    return path


def console_address(base: str = "") -> str:
    """The console's public URL, with the prefix whether or not `EP_CONSOLE_URL` names it."""
    base = (base or CONSOLE_URL).rstrip("/")
    if not CONSOLE_PREFIX:
        return base
    if not base:
        return CONSOLE_PREFIX
    if base.endswith(CONSOLE_PREFIX):
        return base
    return base + CONSOLE_PREFIX


def is_console_request(path: str) -> bool:
    """Whether the one-port dispatcher hands a path to the console instead of the gateway."""
    path = urlsplit(path).path
    if path in ("/health", "/readyz", "/metrics"):
        return True
    if path == "/api" or path.startswith("/api/"):
        return True
    return bool(CONSOLE_PREFIX) and (
        path == CONSOLE_PREFIX or path.startswith(CONSOLE_PREFIX + "/")
    )


MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".map": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
}

# Fixed icon names, so they must be servable from the root and revalidated rather than cached as immutable.
ICON_ASSETS = {
    "/favicon.ico",
    "/favicon-32.png",
    "/favicon-192.png",
    "/favicon-512.png",
    "/apple-touch-icon.png",
}

# The same icon declaration for the console's `index.html` and the server-rendered auth pages.
ICON_LINKS = (
    f'<link rel="icon" type="image/png" sizes="512x512" href="{console_path("/favicon-512.png")}">'
    f'<link rel="icon" type="image/png" sizes="192x192" href="{console_path("/favicon-192.png")}">'
    f'<link rel="icon" type="image/png" sizes="32x32" href="{console_path("/favicon-32.png")}">'
    f'<link rel="apple-touch-icon" sizes="180x180" href="{console_path("/apple-touch-icon.png")}">'
    '<meta name="theme-color" content="#0f141a">'
)
SESSION_SECONDS = int(os.environ.get("EP_SESSION_SECONDS", "28800"))
# Closing an account suspends it now and deletes it after this many days (0 = next sweep).
ACCOUNT_CLOSE_DAYS = max(int(os.environ.get("EP_ACCOUNT_CLOSE_DAYS", "60") or 60), 0)
DEFAULT_ACCOUNT_NAME = "MiniStack Local Account"
DEFAULT_ACCOUNT_COLOR = "#d13212"
DEFAULT_CONTACT = {
    "full_name": "MiniStack Local",
    "company": "",
    "address": "1 Localhost Lane",
    "city": "Local",
    "postal": "00000",
    "country": "US",
    "phone": "+10000000000",
    "website": "",
}
CONTACT_FIELDS = tuple(DEFAULT_CONTACT)
# The three alternate contacts AWS keeps per account, and what each one records.
ALTERNATE_TOPICS = ("billing", "operations", "security")
ALTERNATE_DEFAULT = {"full_name": "", "title": "", "email": "", "phone": ""}
ALTERNATE_FIELDS = tuple(ALTERNATE_DEFAULT)
# AWS allows two keys per IAM user; the same cap per account lets a rotation overlap.
MAX_ACCESS_KEYS = 2
RECENT_LIMIT = int(os.environ.get("EP_RECENT_LIMIT", "5") or 5)

GLOBAL_SERVICES = {
    "iam",
    "sts",
    "cloudfront",
    "cloudfront-keyvaluestore",
    "route53",
    "organizations",
}
HOP_BY_HOP = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "expect",
}

# The upstream catalogue's sections, so the menu and /services read as they do upstream; anything else is "Other".
SERVICE_GROUPS: list[tuple[str, set[str]]] = [
    ("Core", {
        "s3", "sqs", "sns", "dynamodb", "dynamodbstreams", "lambda",
        "lambda-core", "lambda-microvms", "iam", "sts", "imds",
        "ecs-metadata", "secretsmanager", "logs", "monitoring", "ses",
        "acm", "backup", "bedrock", "bedrock-runtime", "bedrock-agent",
        "bedrock-agent-runtime", "bedrock-agentcore", "transcribe",
        "translate", "kafka", "waf", "waf-regional", "wafv2", "states",
        "apigateway", "elasticloadbalancing", "kms", "cloudfront",
        "cloudfront-keyvaluestore", "cloudtrail", "resource-groups",
        "config", "cloudcontrol", "cur", "budgets", "kinesisanalyticsv2",
        "inspector2", "mq", "location", "tagging",
    }),
    ("Extended", {
        "ssm", "events", "kinesis", "appsync", "appsync-events",
        "mediaconnect", "pipes",
    }),
    ("Infrastructure", {
        "ecs", "rds", "rds-data", "documentdb", "dsql", "elasticache",
        "glue", "s3tables", "athena", "firehose", "route53", "ec2",
        "elasticfilesystem", "elasticmapreduce", "cognito-idp",
        "cognito-identity", "ecr", "appconfig", "appconfigdata",
        "servicediscovery", "autoscaling", "codebuild", "codedeploy", "scheduler", "iot",
        "iot-data", "iot-jobs-data", "iotwireless", "eks", "opensearch",
        "opensearchserverless", "organizations", "account", "signer",
        "batch", "s3files", "transfer", "airflow",
    }),
    ("CloudFormation", {"cloudformation"}),
]


def grouped_services(services: dict) -> list[tuple[str, list[str]]]:
    """Group the emulator's service map into the upstream sections."""
    groups: list[tuple[str, list[str]]] = []
    seen: set[str] = set()
    for label, members in SERVICE_GROUPS:
        names = sorted(name for name in services if name in members)
        if names:
            groups.append((label, names))
            seen.update(names)
    other = sorted(name for name in services if name not in seen)
    if other:
        groups.append(("Other", other))
    return groups


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%SZ")


def later(days: int) -> str:
    """The same stamp, `days` from now; the account sweep compares these strings."""
    return (datetime.now(timezone.utc) + timedelta(days=max(int(days), 0))).strftime(
        "%Y-%m-%d %H:%M:%SZ"
    )


def normalise_color(value: str) -> str:
    """A `#rrggbb` account colour; an empty value means the account has none, anything else falls back."""
    if value is None:
        return DEFAULT_ACCOUNT_COLOR
    text = str(value).strip().lower()
    if text == "":
        return ""
    if re.fullmatch(r"#[0-9a-f]{6}", text):
        return text
    if re.fullmatch(r"#[0-9a-f]{3}", text):
        return "#" + "".join(ch * 2 for ch in text[1:])
    return DEFAULT_ACCOUNT_COLOR


# One emulator: it comes from the environment, not from a database or discovery.
NODES: list[dict] = [
    {
        "name": NODE_NAME,
        "region": DEFAULT_REGION,
        "endpoint": NODE_URL,
        "static": True,
    }
]


CONTROL_KEY_PREFIX = "EP"


def _deployment_token() -> str:
    """The gateway's signing secret: the deployment's control token, or a process-local one."""
    return control_token_value() or generated_control_token()


def derived_control_secret(token: str, account_id: str) -> str:
    """The control's signing secret for one account, derived from the deployment token."""
    digest = hmac.new(
        token.encode(), f"emuplane-control:{account_id}".encode(), hashlib.sha256
    ).digest()
    return base64.b32encode(digest).decode().rstrip("=")[:40]


def control_key_pair(account_id: str) -> tuple[str, str]:
    """The control's key pair for an account, from the deployment token and nothing else."""
    token = _deployment_token()
    if not token or not account_id:
        return "", ""
    return CONTROL_KEY_PREFIX + account_id, derived_control_secret(token, account_id)


class Accounts:
    """Accounts are the tenancy boundary: one store row per account, its principals holding IAM keys."""

    def __init__(self, db: Store) -> None:
        self.db = db
        self.lock = threading.Lock()
        self.accounts: dict[str, dict] = {}
        self._load()

    def _load(self) -> None:
        self.accounts = self.db.payloads("accounts")
        if self.accounts:
            changed = False
            for account in self.accounts.values():
                if "global_admin" not in account:
                    account["global_admin"] = False
                    changed = True
                if "disabled" not in account:
                    account["disabled"] = False
                    changed = True
                if "default_admin" not in account:
                    account["default_admin"] = False
                    changed = True
                if "name" not in account:
                    account["name"] = DEFAULT_ACCOUNT_NAME
                    changed = True
                if "contact" not in account:
                    account["contact"] = dict(DEFAULT_CONTACT)
                    changed = True
                if "color" not in account:
                    account["color"] = DEFAULT_ACCOUNT_COLOR
                    changed = True
                if "status" not in account:
                    account["status"] = "suspended" if account.get("disabled") else "active"
                    changed = True
                if "suspended_at" not in account:
                    account["suspended_at"] = None
                    changed = True
                if "delete_after" not in account:
                    account["delete_after"] = None
                    changed = True
                # Tenancy is AWS-shaped: an old cross-tenant grant is cleared here, the flags kept only for shape.
                if account.get("global_admin") or account.get("default_admin"):
                    account["global_admin"] = False
                    account["default_admin"] = False
                    changed = True
                # Regions are opt-in: an account carrying the whole list is treated as untouched and keeps its home region.
                regions = account.get("regions")
                if regions is not None and set(regions) == set(REGION_CHOICES):
                    account["regions"] = [DEFAULT_REGION]
                    changed = True
            # One key per principal used to live in the flat fields; fold it into the list for a single shape.
            for account in self.accounts.values():
                for user in account.get("users", {}).values():
                    if "access_keys" in user:
                        continue
                    user["access_keys"] = []
                    if user.get("access_key_id"):
                        user["access_keys"].append(
                            {
                                "name": "primary",
                                "access_key_id": user["access_key_id"],
                                "secret_access_key": user.get("secret_access_key", ""),
                                "created_at": user.get("credentials_issued") or now(),
                            }
                        )
                    changed = True
            # A principal is stored under one normalised key, whatever case it was created with.
            for account in self.accounts.values():
                users = account.get("users") or {}
                normalised = {self._key(name): user for name, user in users.items()}
                # The account's own principal is `root`, as in IAM: nobody chooses that name.
                for name, user in list(normalised.items()):
                    if user.get("role") == "root":
                        user["username"] = "root"
                        if name != "root":
                            normalised.pop(name)
                            normalised["root"] = user
                if normalised != users:
                    account["users"] = normalised
                    changed = True
            if changed:
                self._save()

    @staticmethod
    def _blank(account_id: str, alias: str) -> dict:
        return {
            "account_id": account_id,
            "alias": alias,
            "root": alias,
            "created_at": now(),
            "name": DEFAULT_ACCOUNT_NAME,
            "contact": dict(DEFAULT_CONTACT),
            "alternate_contacts": {},
            "color": DEFAULT_ACCOUNT_COLOR,
            "status": "active",
            "suspended_at": None,
            "delete_after": None,
            # Regions are opt-in per account, like AWS. us-east-1 is always on.
            "regions": [DEFAULT_REGION],
            # Regions added on first use (see enable_region), so the console can say why they are on.
            "auto_regions": [],
            # The organization this account manages, once it creates one in the console.
            "organization": None,
            "global_admin": False,
            "default_admin": False,
            "disabled": False,
            "users": {},
        }

    def _save(self) -> None:
        """Persist the accounts this process holds, row by row; removal is explicit in `delete()`."""
        for account_id, account in self.accounts.items():
            self.db.put("accounts", account_id, json.dumps(account))

    def _put(self, account: dict) -> None:
        """Write one account row. Callers change one account, so they save one."""
        self.db.put("accounts", account["account_id"], json.dumps(account))

    @staticmethod
    def _key(username: str) -> str:
        """The key a principal is stored under: one name, one case."""
        return (username or "").strip().lower()

    @staticmethod
    def _slug(value: str) -> str:
        slug = re.sub(r"[^a-z0-9-]+", "-", value.lower()).strip("-")
        return slug[:32] or "account"

    def alias_taken(self, name: str) -> bool:
        """Is this account name already in use? Case and punctuation do not distinguish it."""
        wanted = self._slug(name)
        self._load()
        return any(a["alias"] == wanted for a in self.accounts.values())

    def unique_alias(self, wanted: str) -> str:
        base = self._slug(wanted)
        alias, n = base, 1
        while any(a["alias"] == alias for a in self.accounts.values()):
            n += 1
            alias = f"{base}-{n}"
        return alias

    def by_ref(self, ref: str) -> dict | None:
        """Account by ID or alias (case-insensitive on the alias); a miss re-reads the table once."""
        ref = (ref or "").strip()
        if not ref:
            return None
        found = self._by_ref(ref)
        if found is not None:
            return found
        self._load()
        return self._by_ref(ref)

    def _by_ref(self, ref: str) -> dict | None:
        if ref in self.accounts:
            return self.accounts[ref]
        for account in self.accounts.values():
            if account["alias"].lower() == ref.lower():
                return account
        return None

    def _new_id(self) -> str:
        while True:
            candidate = "1" + "".join(
                secrets.choice("0123456789") for _ in range(11)
            )
            if candidate not in self.accounts:
                return candidate

    def create(self, username: str, name: str = "") -> tuple[dict, dict]:
        account_id = self._new_id()
        account = self._blank(account_id, self.unique_alias(name or username))
        # No account is a global administrator: root owns its own tenancy.
        account["global_admin"] = False
        account["default_admin"] = False
        user = {"username": username, "role": "root"}
        account["users"][self._key(username)] = user
        self.accounts[account_id] = account
        self._put(account)
        return account, user

    def adopt(
        self, account_id: str, name: str = "", username: str = "root"
    ) -> tuple[dict, dict] | None:
        """Give an emulator account (an organization member) an Emuplane tenancy of its own."""
        with self.lock:
            if account_id in self.accounts:
                return None
            account = self._blank(account_id, self.unique_alias(name or account_id))
            account["global_admin"] = False
            account["default_admin"] = False
            user = {"username": username, "role": "root"}
            account["users"][self._key(username)] = user
            self.accounts[account_id] = account
            self._put(account)
            return account, user

    def add_principal(
        self, account_id: str, username: str, role: str = "iam"
    ) -> dict | None:
        """Add an IAM principal to an existing account, or None if it is taken."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None or self._key(username) in account["users"]:
                return None
            principal = {"username": username, "role": role, "iam_user": username}
            account["users"][self._key(username)] = principal
            self._put(account)
            return principal

    def remove_principal(self, account_id: str, username: str) -> bool:
        """Drop one IAM principal from an account; False when it was not there."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return False
            key = self._key(username)
            if key not in account["users"]:
                return False
            account["users"].pop(key)
            self._put(account)
            return True

    def set_mfa(self, account_id: str, username: str, serial: str, secret: str) -> bool:
        """Record an enrolled TOTP device on the principal the sign-in will ask it of."""
        with self.lock:
            account = self.accounts.get(account_id)
            user = ((account or {}).get("users") or {}).get(self._key(username))
            if user is None:
                return False
            user["mfa_enabled"] = True
            user["mfa_serial"] = serial
            user["mfa_secret"] = secret
            self._put(account)
            return True

    def clear_mfa(self, account_id: str, username: str) -> bool:
        with self.lock:
            account = self.accounts.get(account_id)
            user = ((account or {}).get("users") or {}).get(self._key(username))
            if user is None:
                return False
            for key in ("mfa_enabled", "mfa_serial", "mfa_secret"):
                user.pop(key, None)
            self._put(account)
            return True

    def principal_color(self, account_id: str, username: str) -> str:
        """The display colour of one identity: its own, else the root/account fallback."""
        account = self.accounts.get(account_id) or {}
        principal = (account.get("users") or {}).get(self._key(username)) or {}
        if "color" in principal:
            return normalise_color(str(principal["color"] or ""))
        if principal.get("role") == "root":
            return normalise_color(account.get("color", ""))
        return DEFAULT_ACCOUNT_COLOR

    def set_principal_color(
        self, account_id: str, username: str, color: str
    ) -> dict | None:
        """Record a colour on one identity, independent of the account and other users."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None
            principal = (account.get("users") or {}).get(self._key(username))
            if principal is None:
                return None
            principal["color"] = normalise_color(str(color))
            self._put(account)
            return principal

    def set_name(self, account_id: str, name: str) -> dict | None:
        """Record the human-readable account name shown in the console."""
        account = self.accounts.get(account_id)
        if account is None:
            return None
        account["name"] = name
        self._put(account)
        return account

    @staticmethod
    def _mirror_primary(user: dict) -> None:
        """Point the legacy flat fields at the principal's first key."""
        keys = user.get("access_keys") or []
        primary = keys[0] if keys else {}
        user["access_key_id"] = primary.get("access_key_id")
        user["secret_access_key"] = primary.get("secret_access_key")
        user["credentials_issued"] = primary.get("created_at")

    def account_for_key(self, key_id: str) -> str:
        """Account that owns an IAM key, from the local store."""
        if not key_id:
            return ""
        for account in self.accounts.values():
            for user in (account.get("users") or {}).values():
                for key in user.get("access_keys") or []:
                    if key.get("access_key_id") == key_id:
                        return account["account_id"]
        return ""

    def control_key(self, account_id: str) -> tuple[str, str]:
        """The key pair the control signs with for this account, derived from the deployment token."""
        return control_key_pair(account_id)

    def credential_for_key(self, key_id: str) -> dict:
        """Who a key belongs to: the account, the secret, the principal, and whether it is the control's own."""
        if not key_id:
            return {}
        if key_id.startswith(CONTROL_KEY_PREFIX):
            account_id = key_id[len(CONTROL_KEY_PREFIX):]
            token = _deployment_token()
            if token and re.fullmatch(r"\d{12}", account_id):
                return {
                    "account": account_id,
                    "secret": derived_control_secret(token, account_id),
                    "control": True,
                    "user": "root",
                    "role": "root",
                }
        for account in self.accounts.values():
            held = account.get("control_key") or {}
            if held.get("access_key_id") == key_id:
                return {
                    "account": account["account_id"],
                    "secret": held.get("secret_access_key", ""),
                    "control": True,
                    "user": "root",
                    "role": "root",
                }
            for user in (account.get("users") or {}).values():
                for key in user.get("access_keys") or []:
                    if key.get("access_key_id") == key_id:
                        return {
                            "account": account["account_id"],
                            "secret": key.get("secret_access_key", ""),
                            "control": False,
                            "user": user.get("username", ""),
                            "role": user.get("role", ""),
                        }
        return {}

    def key_count(self, account: dict) -> int:
        """Every IAM key the account holds, across its principals."""
        return sum(
            len(user.get("access_keys") or [])
            for user in (account.get("users") or {}).values()
        )

    def add_access_key(
        self, account_id: str, username: str, name: str, key_id: str, secret: str
    ) -> tuple[dict | None, str]:
        """Store one issued key. Returns `(entry, error)`; the cap is enforced here."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None, "unknown account"
            user = account["users"].get(self._key(username))
            if user is None:
                return None, "unknown principal"
            if self.key_count(account) >= MAX_ACCESS_KEYS:
                return (
                    None,
                    f"an account may hold at most {MAX_ACCESS_KEYS} access keys",
                )
            taken = {
                key["name"].lower()
                for holder in account["users"].values()
                for key in holder.get("access_keys") or []
            }
            if name.lower() in taken:
                return None, "that key name is already in use"
            entry = {
                "name": name,
                "access_key_id": key_id,
                "secret_access_key": secret,
                "created_at": now(),
            }
            user.setdefault("access_keys", []).append(entry)
            user["iam_user"] = username
            self._mirror_primary(user)
            self._put(account)
            return entry, ""

    def remove_access_key(
        self, account_id: str, username: str, key_id: str
    ) -> tuple[dict | None, str]:
        """Drop one key from the store. Returns `(entry, error)`."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None, "unknown account"
            user = account["users"].get(self._key(username))
            if user is None:
                return None, "unknown principal"
            keys = user.get("access_keys") or []
            entry = next(
                (key for key in keys if key["access_key_id"] == key_id), None
            )
            if entry is None:
                return None, "no such access key"
            keys.remove(entry)
            user["access_keys"] = keys
            self._mirror_primary(user)
            self._put(account)
            return entry, ""

    @staticmethod
    def alternates_of(account: dict) -> dict:
        """The alternate contacts the account has set, each one filled out."""
        stored = account.get("alternate_contacts") or {}
        return {
            topic: {**ALTERNATE_DEFAULT, **(stored.get(topic) or {})}
            for topic in ALTERNATE_TOPICS
            if stored.get(topic)
        }

    def regions_of(self, account: dict) -> list[str]:
        """Enabled regions for one account; us-east-1 can never be removed."""
        return sorted({DEFAULT_REGION, *(account.get("regions") or [])})

    def set_regions(self, account_id: str, regions: list[str]) -> dict | None:
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None
            account["regions"] = sorted({DEFAULT_REGION, *regions})
            # A region that is no longer enabled is no longer "added on first use" either; keep the note only for regions still on.
            if account.get("auto_regions"):
                account["auto_regions"] = [
                    name for name in account["auto_regions"] if name in account["regions"]
                ]
            self._put(account)
            return account

    def enable_region(self, account_id: str, region: str) -> dict | None:
        """Enable an advertised region on first use, recorded in `auto_regions` so the console can say why."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None or region in self.regions_of(account):
                return account
            account["regions"] = sorted({DEFAULT_REGION, *account["regions"], region})
            auto = sorted({*(account.get("auto_regions") or []), region})
            account["auto_regions"] = auto
            self._put(account)
            return account

    def set_organization(self, account_id: str, organization: dict) -> dict | None:
        """Record the organization the account manages (the console creates it)."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None
            account["organization"] = dict(organization)
            self._put(account)
            return account

    def clear_organization(self, account_id: str) -> dict | None:
        """Forget the organization: the account is standalone in the console again."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None
            account["organization"] = None
            self._put(account)
            return account

    def set_disabled(self, account_id: str, disabled: bool) -> tuple[dict | None, str]:
        """Disable/enable an account; re-enabling cancels a scheduled closure too."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None, "unknown account"
            account["disabled"] = bool(disabled)
            if disabled:
                account.setdefault("status", "suspended")
                if account.get("status") == "active":
                    account["status"] = "suspended"
                if not account.get("suspended_at"):
                    account["suspended_at"] = now()
            else:
                account["status"] = "active"
                account["suspended_at"] = None
                account["delete_after"] = None
            self._put(account)
            return account, ""

    def delete(self, account_id: str) -> dict | None:
        with self.lock:
            account = self.accounts.pop(account_id, None)
            if account is None:
                return None
            self.db.delete("accounts", account_id)
            return account

    def view(self, account: dict) -> dict:
        """The account's console record: what Emuplane owns, not the emulator's stub."""
        return {
            "account_id": account["account_id"],
            "alias": account["alias"],
            "name": account.get("name") or DEFAULT_ACCOUNT_NAME,
            "contact": {**DEFAULT_CONTACT, **(account.get("contact") or {})},
            "alternate_contacts": self.alternates_of(account),
            "color": normalise_color(account.get("color", "")),
            "status": account.get("status")
            or ("suspended" if account.get("disabled") else "active"),
            "created_at": account.get("created_at", ""),
            "suspended_at": account.get("suspended_at"),
            "delete_after": account.get("delete_after"),
            "close_days": ACCOUNT_CLOSE_DAYS,
            "disabled": bool(account.get("disabled")),
            "regions": self.regions_of(account),
            "organization": account.get("organization"),
        }

    def update(
        self,
        account_id: str,
        *,
        name: str | None = None,
        contact: dict | None = None,
        alternate_contacts: dict | None = None,
        color: str | None = None,
    ) -> dict | None:
        """Edit the display name, the contact block and the account colour."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None
            if name is not None:
                account["name"] = (str(name).strip() or DEFAULT_ACCOUNT_NAME)[:128]
            if color is not None:
                account["color"] = normalise_color(str(color))
            if contact is not None:
                merged = {**DEFAULT_CONTACT, **(account.get("contact") or {})}
                for key in CONTACT_FIELDS:
                    if key in contact:
                        merged[key] = str(contact.get(key) or "").strip()[:256]
                account["contact"] = merged
            if alternate_contacts is not None:
                current = self.alternates_of(account)
                for topic in ALTERNATE_TOPICS:
                    if topic not in alternate_contacts:
                        continue
                    given = alternate_contacts.get(topic)
                    if not given:
                        current.pop(topic, None)
                        continue
                    entry = dict(current.get(topic) or ALTERNATE_DEFAULT)
                    for key in ALTERNATE_FIELDS:
                        if key in given:
                            entry[key] = str(given.get(key) or "").strip()[:256]
                    current[topic] = entry
                account["alternate_contacts"] = {
                    topic: entry
                    for topic, entry in current.items()
                    if any(entry.values())
                }
            self._put(account)
            return account

    def close(self, account_id: str, days: int | None = None) -> tuple[dict | None, str]:
        """Suspend an account now and schedule its deletion; sign-in stops immediately."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None, "unknown account"
            account["status"] = "suspended"
            account["disabled"] = True
            account["suspended_at"] = now()
            account["delete_after"] = later(ACCOUNT_CLOSE_DAYS if days is None else days)
            self._put(account)
            return account, ""

    def reopen(self, account_id: str) -> tuple[dict | None, str]:
        """Cancel a scheduled closure, before the account is deleted."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None, "unknown account"
            account["status"] = "active"
            account["disabled"] = False
            account["suspended_at"] = None
            account["delete_after"] = None
            self._put(account)
            return account, ""

    def expired(self, at: str | None = None) -> list[dict]:
        """Accounts whose suspension grace has run out; the sweep deletes them."""
        stamp = at or now()
        return [
            account
            for account in list(self.accounts.values())
            if account.get("delete_after") and account["delete_after"] <= stamp
        ]


class UserStore:
    """Local credentials, keyed by `account/principal`: one document per principal."""

    ROUNDS = 260_000

    def __init__(self, db: Store) -> None:
        self.db = db
        self.lock = threading.Lock()
        self.users: dict[str, dict] = db.payloads("users")
        self._migrate()

    def _hash(self, password: str) -> str:
        salt = secrets.token_bytes(16)
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), salt, self.ROUNDS
        )
        return "pbkdf2_sha256${}${}${}".format(
            self.ROUNDS,
            base64.b64encode(salt).decode(),
            base64.b64encode(digest).decode(),
        )

    @staticmethod
    def _matches(password: str, stored: str) -> bool:
        try:
            algo, rounds, salt, digest = stored.split("$")
            if algo != "pbkdf2_sha256":
                return False
            computed = hashlib.pbkdf2_hmac(
                "sha256",
                password.encode(),
                base64.b64decode(salt),
                int(rounds),
            )
        except (ValueError, TypeError):
            return False
        return hmac.compare_digest(computed, base64.b64decode(digest))

    @staticmethod
    def _key(account_id: str, username: str) -> str:
        return f"{account_id}/{(username or '').strip().lower()}"

    def _migrate(self) -> None:
        """Re-key rows written before the account was part of the key, and name every root `root`."""
        changed = False
        for key, row in list(self.users.items()):
            if "/" in key:
                continue
            account_id = row.get("account_id", "")
            name = "root" if row.get("role") == "root" else row.get("username", "")
            if row.get("role") == "root":
                row["username"] = "root"
            self.users.pop(key, None)
            self.db.delete("users", key)
            new_key = self._key(account_id, name)
            self.users[new_key] = row
            self.db.put("users", new_key, json.dumps(row))
            changed = True
        if changed:
            emit("control: re-keyed the credential store by account")

    def _save(self, account_id: str, username: str, record: dict) -> None:
        key = self._key(account_id, username)
        self.users[key] = record
        self.db.put("users", key, json.dumps(record))

    def _reload(self) -> dict[str, dict]:
        """Read the whole table again, because the host-side `password.py` may have reset a password."""
        try:
            self.users = self.db.payloads("users")
        except (OSError, DynamoError) as exc:
            emit(f"control: could not read users: {exc}")
        return self.users

    def count(self) -> int:
        return len(self._reload())

    def get(self, account_id: str, username: str) -> dict | None:
        return self._reload().get(self._key(account_id, username))

    def all_by_email(self, email: str) -> list[dict]:
        """Every principal holding this address; two means a store that predates the rule."""
        wanted = (email or "").strip().lower()
        if not wanted:
            return []
        return [
            user
            for user in self._reload().values()
            if (user.get("email") or "").strip().lower() == wanted
        ]

    def find_by_email(self, email: str) -> dict | None:
        """The one principal whose address matches; an address two principals hold matches neither."""
        matches = self.all_by_email(email)
        return matches[0] if len(matches) == 1 else None

    def email_taken(self, account_id: str, username: str, email: str) -> bool:
        """Is this address already spoken for by a principal other than the one named?"""
        mine = self._key(account_id, username)
        return any(
            self._key(other.get("account_id", ""), other.get("username", "")) != mine
            for other in self.all_by_email(email)
        )

    def exists(self, account_id: str, username: str) -> bool:
        return self._key(account_id, username) in self._reload()

    def create(
        self,
        username: str,
        email: str,
        password: str,
        account_id: str,
        role: str = "root",
        console_enabled: bool = True,
        password_reset_required: bool = False,
    ) -> None:
        with self.lock:
            self._save(
                account_id,
                username,
                {
                    "username": username,
                    "email": email,
                    "password_hash": self._hash(password),
                    "account_id": account_id,
                    "role": role,
                    "created_at": now(),
                    "last_login": None,
                    "console_enabled": bool(console_enabled),
                    "password_reset_required": bool(password_reset_required),
                },
            )

    def verify(self, account_id: str, username: str, password: str) -> dict | None:
        user = self.get(account_id, username)
        if user is None or not self._matches(password, user["password_hash"]):
            return None
        with self.lock:
            user["last_login"] = now()
            self._save(account_id, username, user)
        return user

    def matches(self, account_id: str, username: str, password: str) -> bool:
        """Is this already the password on file? Unlike verify, no side effects."""
        user = self.get(account_id, username)
        return bool(user and self._matches(password, user.get("password_hash", "")))

    def delete_account(self, account_id: str) -> None:
        with self.lock:
            for key, user in list(self._reload().items()):
                if user.get("account_id") == account_id:
                    del self.users[key]
                    self.db.delete("users", key)

    def set_email(self, account_id: str, username: str, email: str) -> None:
        """Fill in a missing address; never overwrite one the principal already has."""
        if not email:
            return
        with self.lock:
            user = self.get(account_id, username)
            if user is not None and not user.get("email"):
                user["email"] = email
                self._save(account_id, username, user)

    def update_email(self, account_id: str, username: str, email: str) -> None:
        """Set the address from the owner's own request."""
        with self.lock:
            user = self.get(account_id, username)
            if user is not None:
                user["email"] = email
                self._save(account_id, username, user)

    def set_password(
        self,
        account_id: str,
        username: str,
        password: str,
        reset_required: bool | None = None,
    ) -> None:
        with self.lock:
            user = self.get(account_id, username)
            if user is not None:
                user["password_hash"] = self._hash(password)
                if reset_required is not None:
                    user["password_reset_required"] = bool(reset_required)
                self._save(account_id, username, user)

    def set_login_flags(
        self,
        account_id: str,
        username: str,
        *,
        console_enabled: bool | None = None,
        password_reset_required: bool | None = None,
    ) -> None:
        with self.lock:
            user = self.get(account_id, username)
            if user is None:
                return
            if console_enabled is not None:
                user["console_enabled"] = bool(console_enabled)
            if password_reset_required is not None:
                user["password_reset_required"] = bool(password_reset_required)
            self._save(account_id, username, user)

    def delete(self, account_id: str, username: str) -> None:
        """Forget one principal's console record; sessions are purged by the caller."""
        with self.lock:
            key = self._key(account_id, username)
            self.users.pop(key, None)
            self.db.delete("users", key)


class Settings:
    """Small persisted control-plane settings (sign-up toggle, ...)."""

    def __init__(self, db: Store) -> None:
        self.db = db
        self.lock = threading.Lock()
        self.values: dict = db.payloads("settings")

    def get(self, key: str, default=None):
        return self.values.get(key, default)

    def set(self, key: str, value) -> None:
        with self.lock:
            self.values[key] = value
            try:
                self.db.put("settings", key, json.dumps(value))
            except (OSError, DynamoError) as exc:
                emit(f"control: could not persist setting {key}: {exc}")


class Owners:
    """Best-effort provenance: which principal created a named resource, keyed by `account/service/name`."""

    def __init__(self, db: Store) -> None:
        self.db = db
        self.lock = threading.Lock()
        self.entries: dict = db.payloads("owners")

    @staticmethod
    def _key(account: str, service: str, name: str) -> str:
        return f"{account}/{service}/{name}"

    def record(
        self, account: str, region: str, service: str, name: str, user: str
    ) -> None:
        name = (name or "").strip()
        if not name:
            return
        with self.lock:
            key = self._key(account, service, name)
            entry = {"user": user or "token", "region": region, "at": now()}
            self.entries[key] = entry
            try:
                self.db.put("owners", key, json.dumps(entry))
            except (OSError, DynamoError) as exc:
                emit(f"control: could not persist ownership: {exc}")

    def get(self, account: str, service: str, name: str) -> dict:
        return self.entries.get(self._key(account, service, name)) or {}

    def forget(self, account: str) -> None:
        with self.lock:
            prefix = f"{account}/"
            kept = {k: v for k, v in self.entries.items() if not k.startswith(prefix)}
            if kept != self.entries:
                self.entries = kept
                try:
                    self.db.delete_prefix("owners", prefix)
                except (OSError, DynamoError):
                    pass


class _Lazy:
    """Built on first use, so importing this module touches no table."""

    def __init__(self, build) -> None:
        self._build = build
        self._value = None
        self._lock = threading.Lock()

    def __getattr__(self, name):
        value = self._value
        if value is None:
            with self._lock:
                if self._value is None:
                    self._value = self._build()
                value = self._value
        return getattr(value, name)


DB = Store()
ACCOUNTS = _Lazy(lambda: Accounts(DB))
Dynamo.key_provider = staticmethod(control_key_pair)
USERS = _Lazy(lambda: UserStore(DB))
SETTINGS = _Lazy(lambda: Settings(DB))
OWNERS = _Lazy(lambda: Owners(DB))


def seed_local_admin() -> None:
    """Retired tombstone: a fresh control starts with no accounts, only sign-up."""


# No seed call on purpose: the database may be empty and that is the design.


# IAM provisioning: a 12-digit access key is an account root and needs no verified signature.


def iam_request(account_id: str, action: str, **params) -> tuple[bool, str]:
    """One IAM call, routed through the gateway exactly as the control's other emulator calls are.

    In a split install `node["endpoint"]` can be an unreachable default (the console pod
    leaves `EP_BACKEND_URL` empty), so dialing it directly fails with `Connection refused`.
    `node_request` follows `EP_CLIENT_URL` to the gateway and signs with the control key.
    """
    node = primary_node()
    if node is None:
        return False, "emulator is not registered"
    form = urlencode({"Action": action, "Version": "2010-05-08", **params}).encode()
    status, body = node_request(
        node,
        "POST",
        "/",
        body=form,
        timeout=10,
        extra_headers={"Content-Type": "application/x-www-form-urlencoded"},
        account=account_id,
        service="iam",
    )
    return status == 200, body.decode(errors="replace")


def ec2_request(account_id: str, action: str, **params) -> tuple[bool, str]:
    """One EC2 call for an account, routed the way the control's other emulator calls are."""
    node = primary_node()
    if node is None:
        return False, "emulator is not registered"
    form = urlencode({"Action": action, "Version": "2010-05-08", **params}).encode()
    status, body = node_request(
        node,
        "POST",
        "/",
        body=form,
        timeout=10,
        extra_headers={"Content-Type": "application/x-www-form-urlencoded"},
        account=account_id,
        service="ec2",
    )
    return status == 200, body.decode(errors="replace")


def ensure_default_vpc_route(account_id: str) -> bool:
    """AWS's default VPC routes 0.0.0.0/0 to its internet gateway.

    The emulator creates a default VPC per account and Region on first use - with its
    three default subnets, default security group, default network ACL, main route table
    and an attached internet gateway - but that route table carries only the local route.
    This adds the one missing 0.0.0.0/0 -> internet gateway route so the default VPC
    behaves like AWS's; everything else is the emulator's own.
    """
    if not store_reachable():
        return False
    ok, vpcs = ec2_request(
        account_id,
        "DescribeVpcs",
        **{"Filter.1.Name": "is-default", "Filter.1.Value.1": "true"},
    )
    vpc = re.search(r"<vpcId>([^<]+)</vpcId>", vpcs) if ok else None
    if not vpc:
        return False
    vpc_id = vpc.group(1)
    ok_tables, tables = ec2_request(
        account_id,
        "DescribeRouteTables",
        **{
            "Filter.1.Name": "vpc-id",
            "Filter.1.Value.1": vpc_id,
            "Filter.2.Name": "association.main",
            "Filter.2.Value.1": "true",
        },
    )
    table = re.search(r"<routeTableId>([^<]+)</routeTableId>", tables) if ok_tables else None
    if not table:
        return False
    if "<destinationCidrBlock>0.0.0.0/0</destinationCidrBlock>" in tables:
        return True
    ok_gateways, gateways = ec2_request(
        account_id,
        "DescribeInternetGateways",
        **{
            "Filter.1.Name": "attachment.vpc-id",
            "Filter.1.Value.1": vpc_id,
            "Filter.2.Name": "attachment.state",
            "Filter.2.Value.1": "available",
        },
    )
    gateway = re.search(r"<internetGatewayId>([^<]+)</internetGatewayId>", gateways) if ok_gateways else None
    if not gateway:
        return False
    ok_route, _ = ec2_request(
        account_id,
        "CreateRoute",
        RouteTableId=table.group(1),
        DestinationCidrBlock="0.0.0.0/0",
        GatewayId=gateway.group(1),
    )
    return ok_route


def _policy_grants_close(document: str) -> bool:
    """An Allow statement that names `account:CloseAccount`; a `*` wildcard does not count."""
    try:
        body = json.loads(unquote(html.unescape(document)))
    except (ValueError, TypeError):
        return False
    statements = body.get("Statement") if isinstance(body, dict) else None
    if not isinstance(statements, list):
        return False
    for statement in statements:
        if not isinstance(statement, dict) or statement.get("Effect") != "Allow":
            continue
        actions = statement.get("Action")
        actions = [actions] if isinstance(actions, str) else actions or []
        if any(str(action).strip().lower() == "account:closeaccount" for action in actions):
            return True
    return False


def _inline_policies_grant_close(account_id: str, iam_user: str) -> bool:
    ok, names = iam_request(account_id, "ListUserPolicies", UserName=iam_user)
    if ok:
        for name in re.findall(r"<member>([^<]+)</member>", names):
            ok_name, body = iam_request(
                account_id, "GetUserPolicy", UserName=iam_user, PolicyName=name
            )
            found = re.search(r"<PolicyDocument>([^<]+)</PolicyDocument>", body or "")
            if ok_name and found and _policy_grants_close(found.group(1)):
                return True
    ok, groups = iam_request(account_id, "ListGroupsForUser", UserName=iam_user)
    if not ok:
        return False
    for group in re.findall(r"<GroupName>([^<]+)</GroupName>", groups):
        ok_group, names = iam_request(account_id, "ListGroupPolicies", GroupName=group)
        if not ok_group:
            continue
        for name in re.findall(r"<member>([^<]+)</member>", names):
            ok_name, body = iam_request(
                account_id, "GetGroupPolicy", GroupName=group, PolicyName=name
            )
            found = re.search(r"<PolicyDocument>([^<]+)</PolicyDocument>", body or "")
            if ok_name and found and _policy_grants_close(found.group(1)):
                return True
    return False


def can_close_account(account_id: str, username: str) -> bool:
    """Root may close; an IAM principal needs an explicit `account:CloseAccount` grant.

    AWS itself lets only the root user close an account. Emuplane keeps that as the
    default and adds one opt-in: an IAM user (directly or through a group) whose policy
    names the action. A `*` policy does not count, so the console's default admin policy
    does not let every IAM user close the account.
    """
    account = ACCOUNTS.by_ref(account_id)
    principal = ((account or {}).get("users") or {}).get(ACCOUNTS._key(username)) or {}
    if principal.get("role") == "root":
        return True
    iam_user = principal.get("iam_user") or ""
    return bool(iam_user) and _inline_policies_grant_close(account_id, iam_user)


def ensure_iam_user(account: dict, principal: dict) -> str:
    """Create the IAM user and its admin policy once. Returns "" or an error."""
    account_id = account["account_id"]
    username = principal["username"]
    ok, body = iam_request(account_id, "CreateUser", UserName=username)
    if not ok and "EntityAlreadyExists" not in body:
        return f"CreateUser failed: {body[:120]}"
    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [{"Effect": "Allow", "Action": "*", "Resource": "*"}],
        }
    )
    ok, body = iam_request(
        account_id,
        "PutUserPolicy",
        UserName=username,
        PolicyName="ministack-admin",
        PolicyDocument=policy,
    )
    if not ok:
        return f"PutUserPolicy failed: {body[:120]}"
    return ""


def create_access_key(
    account: dict, principal: dict, name: str
) -> tuple[dict | None, str]:
    """Issue one more IAM key and record it; the cap is checked first so a refusal leaves no orphan."""
    account_id = account["account_id"]
    username = principal["username"]
    if ACCOUNTS.key_count(account) >= MAX_ACCESS_KEYS:
        return None, f"an account may hold at most {MAX_ACCESS_KEYS} access keys"
    problem = ensure_iam_user(account, principal)
    if problem:
        return None, problem
    ok, body = iam_request(account_id, "CreateAccessKey", UserName=username)
    if not ok:
        return None, f"CreateAccessKey failed: {body[:120]}"
    key = re.search(r"<AccessKeyId>([^<]+)</AccessKeyId>", body)
    secret = re.search(r"<SecretAccessKey>([^<]+)</SecretAccessKey>", body)
    if not key or not secret:
        return None, "CreateAccessKey returned no credentials"
    entry, problem = ACCOUNTS.add_access_key(
        account_id, username, name, key.group(1), secret.group(1)
    )
    if problem:
        iam_request(
            account_id,
            "DeleteAccessKey",
            UserName=username,
            AccessKeyId=key.group(1),
        )
        return None, problem
    return entry, ""


def delete_access_key(
    account: dict, principal: dict, key_id: str
) -> str:
    """Delete one IAM key and forget it. Returns an error string or ""."""
    account_id = account["account_id"]
    username = principal["username"]
    entry = next(
        (
            key
            for key in principal.get("access_keys") or []
            if key["access_key_id"] == key_id
        ),
        None,
    )
    if entry is None:
        iam_user = principal.get("iam_user") or username
        ok, body = iam_request(
            account_id, "DeleteAccessKey", UserName=iam_user, AccessKeyId=key_id
        )
        if ok:
            return ""
        if "NoSuchEntity" in body:
            return "no such access key"
        return f"DeleteAccessKey failed: {body[:120]}"
    ok, body = iam_request(
        account_id, "DeleteAccessKey", UserName=username, AccessKeyId=key_id
    )
    if not ok and "NoSuchEntity" not in body:
        return f"DeleteAccessKey failed: {body[:120]}"
    _, problem = ACCOUNTS.remove_access_key(account_id, username, key_id)
    return problem


def rotate_credentials(account_id: str, username: str) -> tuple[dict | None, str]:
    """Replace every key with one fresh `primary`. Returns `(key, error)`."""
    account = ACCOUNTS.accounts.get(account_id) or {}
    principal = (account.get("users") or {}).get(username) or {}
    if not principal:
        return None, "unknown principal"
    for key in list(principal.get("access_keys") or []):
        problem = delete_access_key(account, principal, key["access_key_id"])
        if problem:
            return None, problem
    return create_access_key(account, principal, "primary")


def public_keys(principal: dict) -> list[dict]:
    """The console's view of a principal's keys: no secret, ever."""
    return [
        {
            "name": key.get("name", ""),
            "access_key_id": key.get("access_key_id", ""),
            "masked": mask(key.get("access_key_id", "")),
            "masked_secret": "•" * 12,
            "created_at": key.get("created_at", ""),
        }
        for key in principal.get("access_keys") or []
    ]


def iam_access_keys(account_id: str, iam_user: str) -> list[dict]:
    """Keys created directly through the IAM API, not through the console route."""
    ok, body = iam_request(account_id, "ListAccessKeys", UserName=iam_user)
    if not ok:
        return []
    rows = []
    for member in re.findall(r"<member>(.*?)</member>", body, re.S):
        key = re.search(r"<AccessKeyId>([^<]+)</AccessKeyId>", member)
        if not key:
            continue
        status = re.search(r"<Status>([^<]+)</Status>", member)
        created = re.search(r"<CreateDate>([^<]+)</CreateDate>", member)
        rows.append(
            {
                "access_key_id": key.group(1),
                "status": status.group(1) if status else "Active",
                "created_at": created.group(1) if created else "",
            }
        )
    return rows


def credentials_keys(account: dict, principal: dict) -> list[dict]:
    """Every key the principal owns: console-issued plus those made in the IAM API."""
    rows = public_keys(principal)
    known = {row["access_key_id"] for row in rows}
    iam_user = principal.get("iam_user") or principal.get("username") or ""
    if not iam_user:
        return rows
    for key in iam_access_keys(account.get("account_id", ""), iam_user):
        if key["access_key_id"] in known:
            continue
        rows.append(
            {
                "name": "IAM access key",
                "access_key_id": key["access_key_id"],
                "masked": mask(key["access_key_id"]),
                "masked_secret": "•" * 12,
                "created_at": key.get("created_at", ""),
                "status": key.get("status", "Active"),
            }
        )
    return rows


def purge_iam_user(account_id: str, name: str) -> str:
    """Delete one IAM user after clearing the state that blocks DeleteUser. Returns "" or an error."""
    _, body = iam_request(account_id, "ListAccessKeys", UserName=name)
    for key in re.findall(r"<AccessKeyId>([^<]+)</AccessKeyId>", body):
        iam_request(account_id, "DeleteAccessKey", UserName=name, AccessKeyId=key)
    _, body = iam_request(account_id, "ListUserPolicies", UserName=name)
    for policy in xml_members(body, "PolicyNames") or re.findall(
        r"<PolicyName>([^<]+)</PolicyName>", body
    ):
        iam_request(account_id, "DeleteUserPolicy", UserName=name, PolicyName=policy)
    _, body = iam_request(account_id, "ListAttachedUserPolicies", UserName=name)
    for policy in re.findall(r"<PolicyArn>([^<]+)</PolicyArn>", body):
        iam_request(account_id, "DetachUserPolicy", UserName=name, PolicyArn=policy)
    _, body = iam_request(account_id, "ListGroupsForUser", UserName=name)
    for group in re.findall(r"<GroupName>([^<]+)</GroupName>", body):
        iam_request(account_id, "RemoveUserFromGroup", GroupName=group, UserName=name)
    _, body = iam_request(account_id, "ListMFADevices", UserName=name)
    for serial in re.findall(r"<SerialNumber>([^<]+)</SerialNumber>", body):
        iam_request(account_id, "DeactivateMFADevice", UserName=name, SerialNumber=serial)
        iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=serial)
    ok, body = iam_request(account_id, "DeleteUser", UserName=name)
    if not ok and "NoSuchEntity" not in body:
        return f"DeleteUser failed: {body[:120]}"
    return ""


def delete_principal(account: dict, principal: dict) -> str:
    """Remove one principal's IAM user and console record. Returns "" or an error."""
    account_id = account["account_id"]
    name = principal.get("iam_user") or principal["username"]
    problem = purge_iam_user(account_id, name)
    if problem:
        return problem
    ACCOUNTS.remove_principal(account_id, principal["username"])
    USERS.delete(account_id, principal["username"])
    purge_user_sessions(account_id, principal["username"])
    return ""


def expire_accounts() -> int:
    """Delete accounts whose closure grace has run out; the poller calls this."""
    removed = 0
    for account in ACCOUNTS.expired():
        delete_account(account)
        removed += 1
    return removed


def purge_account_resets(account_id: str) -> None:
    """Drop the pending sign-in steps and password-reset links bound to one account."""
    try:
        rows = DB.items("resets")
    except (OSError, DynamoError):
        return
    for key, raw in rows:
        try:
            record = json.loads(raw)
        except ValueError:
            continue
        if isinstance(record, dict) and record.get("account") == account_id:
            try:
                DB.delete("resets", key)
            except (OSError, DynamoError):
                pass


def forget_account_claims(account_id: str) -> None:
    """Drop the owner records and bucket-name claims an account ID holds."""
    OWNERS.forget(account_id)
    with REGISTRY.lock:
        for bucket in [
            name
            for name, entry in REGISTRY.buckets.items()
            if entry.get("account") == account_id
        ]:
            REGISTRY.buckets.pop(bucket, None)
        REGISTRY.save()


def delete_account(account: dict) -> None:
    """Remove an account, its IAM principals, sessions, pending steps and bucket-name claims."""
    account_id = account["account_id"]
    for principal in list(account.get("users", {}).values()):
        name = principal.get("iam_user") or principal.get("username")
        purge_iam_user(account_id, name)
    purge_sessions(account_id)
    purge_account_resets(account_id)
    USERS.delete_account(account_id)
    ACCOUNTS.delete(account_id)
    forget_account_claims(account_id)


def purge_account(account_id: str) -> bool:
    """Everything Emuplane holds for one account ID goes, whether or not it has a tenancy.

    Returns True when an Emuplane account row existed and was deleted. The emulator has
    no per-account purge, so what the emulator holds under the ID stays there.
    """
    existing = ACCOUNTS.by_ref(account_id)
    if existing is not None:
        delete_account(existing)
        return True
    purge_sessions(account_id)
    purge_account_resets(account_id)
    forget_account_claims(account_id)
    return False


def primary_node() -> dict | None:
    for node in NODES:
        if node["region"] == DEFAULT_REGION:
            return node
    return NODES[0] if NODES else None


def public_service_url(url: str) -> str:
    """The emulator's own URL with this deployment's public address in front, when one is configured."""
    base = GATEWAY_URL or CONSOLE_URL
    if not base or not url:
        return url
    return base + urlsplit(url).path


def node_by_region(region: str) -> dict | None:
    for node in NODES:
        if node["region"] == region:
            return node
    return primary_node()


def node_by_name(name: str) -> dict | None:
    for node in NODES:
        if node["name"] == name:
            return node
    # A bucket claimed before the emulator's node was renamed still has one backend here.
    return primary_node()


def reconcile_nodes() -> int:
    """Re-bind bucket claims whose node no longer exists, so a renamed or moved emulator still serves them."""
    primary = primary_node()
    if primary is None:
        return 0
    known = {node["name"] for node in NODES}
    with REGISTRY.lock:
        stale = [
            entry
            for entry in REGISTRY.buckets.values()
            if entry.get("node") and entry["node"] not in known
        ]
        for entry in stale:
            entry["node"] = primary["name"]
        if stale:
            REGISTRY.save()
    return len(stale)


# persistent registry + node cache


class Registry:
    """Bucket ownership plus the last known inventory of every node."""

    def __init__(self, db: Store) -> None:
        self.db = db
        self.lock = threading.Lock()
        self.buckets: dict[str, dict] = {}
        self.nodes: dict[str, dict] = {}
        self._load()

    def _load(self) -> None:
        self.buckets = self.db.payloads("buckets")
        self.nodes = self.db.payloads("bucket_nodes")

    def save(self) -> None:
        self.db.replace_all(
            "buckets", {name: json.dumps(e) for name, e in self.buckets.items()}
        )
        self.db.replace_all(
            "bucket_nodes", {name: json.dumps(e) for name, e in self.nodes.items()}
        )

    def reserve(
        self, bucket: str, region: str, node: dict, account: str = ""
    ) -> dict | None:
        with self.lock:
            if bucket in self.buckets:
                return None
            self.buckets[bucket] = {
                "region": region,
                "node": node["name"],
                "account_id": account or node.get("account_id", ""),
                "last_seen": now(),
                "stale": False,
            }
            self.save()
            return self.buckets[bucket]

    def adopt(self, bucket: str, node: dict, account: str = "") -> dict:
        with self.lock:
            self.buckets[bucket] = {
                "region": node["region"],
                "node": node["name"],
                "account_id": account or node.get("account_id", ""),
                "last_seen": now(),
                "stale": False,
            }
            self.save()
            return self.buckets[bucket]

    def release(self, bucket: str) -> None:
        with self.lock:
            if self.buckets.pop(bucket, None) is not None:
                self.save()

    def owner(self, bucket: str) -> dict | None:
        with self.lock:
            return self.buckets.get(bucket)

    def set_flag(self, bucket: str, key: str, value: str) -> None:
        """Remember a setting the emulator does not keep; the gateway reads it back from here."""
        with self.lock:
            entry = self.buckets.get(bucket)
            if entry is None:
                return
            if value:
                entry[key] = value
            else:
                entry.pop(key, None)
            self.save()

    def snapshot(self) -> dict[str, dict]:
        with self.lock:
            return dict(self.buckets)

    def node_snapshot(self) -> dict[str, dict]:
        with self.lock:
            return dict(self.nodes)

    def reconcile(
        self, node: dict, names: dict[str, str], reachable: bool, account: str = ""
    ) -> list[str]:
        """Merge one account's inventory; unreachable keeps the last known set, and pruning is per account."""
        conflicts: list[str] = []
        checked = now()
        owner = account or node.get("account_id", "")
        with self.lock:
            if reachable:
                # An empty listing is an account with no buckets or an emulator still warming up;
                # deleting claims from it would wipe the registry. A bucket deleted through the
                # gateway is released explicitly, so pruning only needs a non-empty inventory.
                if names:
                    for bucket in [
                        name
                        for name, entry in self.buckets.items()
                        if entry["node"] == node["name"]
                        and entry.get("account_id") == owner
                        and name not in names
                    ]:
                        del self.buckets[bucket]
                for name in names:
                    entry = self.buckets.get(name)
                    if entry is None:
                        self.buckets[name] = {
                            "region": names[name],
                            "node": node["name"],
                            "account_id": owner,
                            "last_seen": checked,
                            "stale": False,
                        }
                    elif entry.get("account_id") == owner:
                        entry["last_seen"] = checked
                        entry["stale"] = False
                        # The inventory's region comes from a HEAD, so it corrects a stale claim.
                        if names.get(name) and entry.get("region") != names[name]:
                            entry["region"] = names[name]
                    else:
                        conflicts.append(name)
                self.nodes[node["name"]] = {
                    "reachable": True,
                    "last_seen": checked,
                    "buckets": sorted(names),
                }
            else:
                previous = self.nodes.get(node["name"], {})
                for entry in self.buckets.values():
                    if entry["node"] == node["name"]:
                        entry["stale"] = True
                self.nodes[node["name"]] = {
                    "reachable": False,
                    "last_seen": previous.get("last_seen", ""),
                    "buckets": previous.get("buckets", []),
                }
            self.save()
        return conflicts


REGISTRY = _Lazy(lambda: Registry(DB))
# The gateway's own record: one process holds both servers, so the console reads what it saw.
TRAFFIC = traffic.TrafficLog()

# node health + service availability, refreshed by the poller
HEALTH: dict[str, dict] = {}
HEALTH_LOCK = threading.Lock()
# The health route is the backend's signature: MiniStack's own, then the generic one.
HEALTH_ROUTES = (("ministack", "/_ministack/health"), ("generic", "/health"))
# What last answered, so About still names the backend while it is unreachable.
DETECTED_BACKEND: dict[str, str] = {}


# control-plane sessions (cached in memory, read-through from the `sessions` store)
SESSIONS: dict[str, dict] = {}
SESSIONS_SEEN: dict[str, float] = {}
SESSIONS_LOCK = threading.Lock()
SESSION_CACHE_SECONDS = 2.0
# Short-lived sign-in steps live in the `resets` table under prefixes, so any replica can finish them.
MFA_PENDING_SECONDS = 300
PASSWORD_RESET_PENDING_SECONDS = 300
MFA_PENDING_PREFIX = "mfa:"
PASSWORD_RESET_PENDING_PREFIX = "pwreset:"


PENDING_KEY_LABEL = b"emuplane-pending"


def _pending_key(prefix: str, token: str) -> str:
    digest = hmac.new(
        (token or "").encode(), PENDING_KEY_LABEL, hashlib.sha256
    ).hexdigest()
    return prefix + digest


def _mint_pending(prefix: str, info: dict) -> str:
    token = secrets.token_urlsafe(24)
    DB.put("resets", _pending_key(prefix, token), json.dumps(info))
    return token


def _read_pending(prefix: str, token: str) -> dict | None:
    if not token:
        return None
    key = _pending_key(prefix, token)
    try:
        raw = DB.get("resets", key)
    except (OSError, DynamoError):
        return None
    if not raw:
        return None
    try:
        pending = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(pending, dict):
        return None
    if pending.get("expires", 0) <= time.time():
        try:
            DB.delete("resets", key)
        except (OSError, DynamoError):
            pass
        return None
    return pending


def _drop_pending(prefix: str, token: str) -> None:
    if not token:
        return
    try:
        DB.delete("resets", _pending_key(prefix, token))
    except (OSError, DynamoError):
        pass


def mint_password_reset(
    account_id: str,
    username: str,
    alias: str = "",
    role: str = "iam",
) -> str:
    return _mint_pending(
        PASSWORD_RESET_PENDING_PREFIX,
        {
            "user": username,
            "account": account_id,
            "alias": alias,
            "role": role,
            "expires": time.time() + PASSWORD_RESET_PENDING_SECONDS,
        },
    )


def read_password_reset(token: str) -> dict | None:
    return _read_pending(PASSWORD_RESET_PENDING_PREFIX, token)


def consume_password_reset(token: str) -> dict | None:
    pending = _read_pending(PASSWORD_RESET_PENDING_PREFIX, token)
    if pending is not None:
        _drop_pending(PASSWORD_RESET_PENDING_PREFIX, token)
    return pending


def mint_mfa_pending(info: dict) -> str:
    return _mint_pending(
        MFA_PENDING_PREFIX,
        {**info, "expires": time.time() + MFA_PENDING_SECONDS},
    )


def read_mfa_pending(token: str) -> dict | None:
    return _read_pending(MFA_PENDING_PREFIX, token)


def drop_mfa_pending(token: str) -> None:
    _drop_pending(MFA_PENDING_PREFIX, token)


def session_key(token: str) -> str:
    """The store key for a session token: a digest, never the token itself, so the table cannot be replayed."""
    return hashlib.sha256((token or "").encode()).hexdigest()


def _put_session(key: str, info: dict) -> None:
    try:
        DB.put("sessions", key, json.dumps(info))
    except (OSError, DynamoError) as exc:
        emit(f"control: could not persist session: {exc}")


def _read_session(key: str) -> dict | None:
    try:
        raw = DB.get("sessions", key)
    except (OSError, DynamoError) as exc:
        emit(f"control: could not read session: {exc}")
        return None
    if not raw:
        return None
    try:
        info = json.loads(raw)
    except ValueError:
        return None
    return info if isinstance(info, dict) else None


def _delete_session_row(key: str) -> None:
    try:
        DB.delete("sessions", key)
    except (OSError, DynamoError) as exc:
        emit(f"control: could not delete session: {exc}")


def _cache_session(key: str, info: dict, seen: float) -> None:
    with SESSIONS_LOCK:
        SESSIONS[key] = info
        SESSIONS_SEEN[key] = seen


def _forget_session(key: str) -> None:
    with SESSIONS_LOCK:
        SESSIONS.pop(key, None)
        SESSIONS_SEEN.pop(key, None)


def _session_rows() -> list[tuple[str, dict]]:
    try:
        rows = DB.items("sessions")
    except (OSError, DynamoError) as exc:
        emit(f"control: could not list sessions: {exc}")
        return []
    found: list[tuple[str, dict]] = []
    for key, payload in rows:
        try:
            info = json.loads(payload)
        except ValueError:
            continue
        if isinstance(info, dict):
            found.append((key, info))
    return found


def load_sessions() -> None:
    current = time.time()
    restored = 0
    with SESSIONS_LOCK:
        for key, payload in DB.items("sessions"):
            try:
                info = json.loads(payload)
            except json.JSONDecodeError:
                continue
            if not isinstance(info, dict):
                continue
            if info.get("expires", 0) > current:
                # Rows written before sessions were hashed are re-keyed in memory and the raw copy dropped.
                digest = key if re.fullmatch(r"[0-9a-f]{64}", key) else session_key(key)
                SESSIONS[digest] = info
                SESSIONS_SEEN[digest] = current
                restored += 1
                if digest != key:
                    DB.delete("sessions", key)
            else:
                DB.delete("sessions", key)
    if restored:
        emit(f"control: restored {restored} live session(s)")


def new_session(
    username: str, account: str, role: str = "root", alias: str = "", via: str = "local"
) -> str:
    token = secrets.token_urlsafe(32)
    key = session_key(token)
    info = {
        "expires": time.time() + SESSION_SECONDS,
        "user": username,
        "account": account,
        "role": role,
        "alias": alias,
        "via": via,
    }
    _put_session(key, info)
    _cache_session(key, info, time.time())
    return token


def session_info(token: str) -> dict | None:
    key = session_key(token)
    now = time.time()
    with SESSIONS_LOCK:
        info = SESSIONS.get(key)
        fresh = (
            info is not None
            and now - SESSIONS_SEEN.get(key, 0) < SESSION_CACHE_SECONDS
        )
    if not fresh:
        info = _read_session(key)
        if info is None:
            _forget_session(key)
            return None
        _cache_session(key, info, now)
    if info.get("expires", 0) < time.time():
        _forget_session(key)
        _delete_session_row(key)
        return None
    account = ACCOUNTS.by_ref(info.get("account", ""))
    if account and account.get("disabled"):
        _forget_session(key)
        _delete_session_row(key)
        return None
    # Sliding expiry: an active session does not time out.
    extended = time.time() + SESSION_SECONDS
    if extended - info.get("expires", 0) > 60:
        info["expires"] = extended
        _put_session(key, info)
        with SESSIONS_LOCK:
            SESSIONS_SEEN[key] = time.time()
    return info


def session_ok(token: str) -> bool:
    return session_info(token) is not None


def delete_session(token: str) -> None:
    """Sign out one session everywhere: drop the local cache entry and the store row."""
    if not token:
        return
    key = session_key(token)
    _forget_session(key)
    _delete_session_row(key)


def _purge_sessions(matches) -> None:
    keys = {key for key, info in _session_rows() if matches(info)}
    with SESSIONS_LOCK:
        keys.update(key for key, info in SESSIONS.items() if matches(info))
        for key in keys:
            SESSIONS.pop(key, None)
            SESSIONS_SEEN.pop(key, None)
    for key in keys:
        _delete_session_row(key)


def purge_sessions(account_id: str) -> None:
    """Drop every session bound to an account (used when it is disabled)."""
    _purge_sessions(lambda info: info.get("account") == account_id)


def purge_user_sessions(account_id: str, username: str) -> None:
    """Drop one principal's sessions (used when its password is reset)."""
    _purge_sessions(
        lambda info: info.get("account") == account_id
        and info.get("user") == username
    )


def reset_password(
    account_id: str,
    username: str,
    password: str,
    reset_required: bool | None = None,
) -> dict | None:
    """Reset a password and end that principal's sessions.

    Resetting the account's root also reopens a suspended account: proving control of
    the root credential is the way back, and it cancels the scheduled deletion.
    """
    USERS.set_password(account_id, username, password, reset_required=reset_required)
    purge_user_sessions(account_id, username)
    account = ACCOUNTS.by_ref(account_id)
    if account is not None:
        principal = (account.get("users") or {}).get(ACCOUNTS._key(username)) or {}
        if principal.get("role") == "root" and account.get("status") == "suspended":
            ACCOUNTS.reopen(account_id)
    return ACCOUNTS.by_ref(account_id)


# password-reset links: the token follows the session contract — only its SHA-256 is stored.

RESET_SECONDS = int(os.environ.get("EP_RESET_SECONDS", "1800"))


def reset_key(token: str) -> str:
    return hashlib.sha256((token or "").encode()).hexdigest()


def mint_reset(username: str, account_id: str) -> str:
    """Create a one-time reset token and return the raw value (shown once)."""
    token = secrets.token_urlsafe(32)
    DB.put(
        "resets",
        reset_key(token),
        json.dumps(
            {
                "user": username,
                "account": account_id,
                "expires": time.time() + RESET_SECONDS,
                "created": now(),
            }
        ),
    )
    return token


def read_reset(token: str) -> dict | None:
    """The live reset record for a token, or None when it is spent/expired."""
    if not token:
        return None
    try:
        raw = DB.get("resets", reset_key(token))
    except (OSError, DynamoError):
        return None
    if not raw:
        return None
    try:
        record = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(record, dict):
        return None
    if record.get("expires", 0) < time.time():
        DB.delete("resets", reset_key(token))
        return None
    return record


def consume_reset(token: str) -> dict | None:
    """Read a reset record and burn it, so a link works exactly once."""
    record = read_reset(token)
    if record is not None:
        DB.delete("resets", reset_key(token))
    return record


# node calls


def node_request(
    node: dict,
    method: str,
    path: str,
    body: bytes | None = None,
    timeout: float = 15,
    extra_headers: dict | None = None,
    account: str = "",
    service: str = "s3",
) -> tuple[int, bytes]:
    """One call to the emulator's own routes, through this deployment's gateway when it has one."""
    gateway = gateway_endpoint()
    endpoint = gateway or node["endpoint"]
    url = urlsplit(endpoint)
    conn = connection(url, timeout)
    headers = {"Host": url_host(url)}
    if node.get("token"):
        headers["Authorization"] = f"Bearer {node['token']}"
    else:
        key, secret = ("", "")
        if gateway and gateway_auth_enabled():
            key, secret = ACCOUNTS.control_key(account or store_account())
        if key:
            split = urlsplit(path)
            headers.update(
                signed.sign(
                    key,
                    secret,
                    headers["Host"],
                    method,
                    split.path or "/",
                    split.query,
                    body or b"",
                    store_region(),
                    service,
                )
            )
        else:
            # No gateway (or no key): the account-id root marker, which the emulator
            # accepts without a verified signature and routes by the service scope.
            headers["Authorization"] = signed.authorization(
                service, account or store_account(), store_region()
            )
    trace = traces.traceparent_header()
    if trace:
        headers.setdefault("traceparent", trace)
    if extra_headers:
        headers.update(extra_headers)
    if body is not None:
        headers["Content-Length"] = str(len(body))
    try:
        conn.request(method, path, body=body, headers=headers)
        response = conn.getresponse()
        return response.status, response.read()
    except OSError as exc:
        return 0, str(exc).encode()
    finally:
        conn.close()


def require_emulator_auth() -> None:
    """Refuse to front an emulator that answers unsigned calls, so AUTH is never off behind us."""
    if os.environ.get("EP_REQUIRE_AUTH", "1") == "0":
        return
    node = primary_node()
    if node is None:
        return
    url = urlsplit(node["endpoint"])
    host = url_host(url)
    headers = {
        "Host": host,
        "Authorization": (
            "AWS4-HMAC-SHA256 Credential=AKIAEMUPLANEPROBE/20260101/us-east-1/s3"
            "/aws4_request, SignedHeaders=host, Signature=probe"
        ),
        "x-amz-date": "20260101T000000Z",
    }
    conn = connection(url, 10)
    try:
        conn.request("GET", "/?x-id=ListBuckets", headers=headers)
        status = conn.getresponse().status
    except OSError as exc:
        emit(f"control: cannot reach the emulator at {node['endpoint']}: {exc}")
        raise SystemExit(1)
    finally:
        conn.close()
    if 200 <= status < 300:
        emit(
            "control: the emulator accepted an unknown access key, so AUTH is off; "
            "start it with AUTH=true (or set EP_REQUIRE_AUTH=0 to accept that)"
        )
        raise SystemExit(1)


def read_health(node: dict) -> tuple[dict, dict]:
    """Return (node health, {service: state}) from one live call, naming the backend that answered.

    The health route is the backend's own signature: `/_ministack/health` is MiniStack's, and
    `/health` is what everything else answers. A deployment cannot get the profile wrong
    because it never states one.
    """
    status, body, backend = 0, b"", ""
    for name, route in HEALTH_ROUTES:
        status, body = node_request(node, "GET", route, timeout=4)
        if status == 200:
            backend = name
            break
    if status != 200:
        return (
            {
                "reachable": False,
                "error": body.decode(errors="replace")[:120] or f"HTTP {status}",
                "checked_at": now(),
                "joined": "no",
            },
            {},
        )
    try:
        payload = json.loads(body)
    except json.JSONDecodeError:
        payload = {}
    return (
        {
            "reachable": True,
            "version": payload.get("version", "?"),
            "edition": payload.get("edition", "?"),
            "auth": payload.get("auth", "?"),
            "backend": backend,
            "checked_at": now(),
            "joined": "yes",
        },
        payload.get("services", {}),
    )


def poll_health() -> None:
    nodes: dict[str, dict] = {}
    services: dict[str, dict] = {}
    for node in NODES:
        health, node_services = read_health(node)
        nodes[node["name"]] = health
        for service, state in node_services.items():
            services.setdefault(service, {})[node["name"]] = state
    seen = next(
        (state.get("backend") for state in nodes.values() if state.get("backend")), ""
    )
    with HEALTH_LOCK:
        HEALTH.clear()
        HEALTH["nodes"] = nodes
        HEALTH["services"] = services
        HEALTH["checked_at"] = now()
        if seen:
            DETECTED_BACKEND["id"] = seen


def backend_profile():
    """The profile of the backend that last answered health, before anything is configured.

    `/api/meta` is served after the first poll, so the answer is the emulator's own most of
    the time; `generic` covers the moment before it and a health route this control cannot read.
    """
    with HEALTH_LOCK:
        return profile(DETECTED_BACKEND.get("id") or "generic")


def health_snapshot() -> dict:
    with HEALTH_LOCK:
        return json.loads(json.dumps(HEALTH)) if HEALTH else {
            "nodes": {},
            "services": {},
            "checked_at": "",
        }


def store_reachable() -> bool:
    """Whether the emulator behind this control answers right now, from the poller's last read."""
    nodes = health_snapshot().get("nodes") or {}
    if not nodes:
        node = primary_node()
        if node is None:
            return False
        health, _ = read_health(node)
        return bool(health.get("reachable"))
    return any(state.get("reachable") for state in nodes.values())


def emulator_down() -> dict:
    """The one answer a page gets when the emulator is not there, so it can say so plainly."""
    node = primary_node() or {}
    return {
        "error": (
            "the emulator is not answering, so there is nothing to read from it; "
            f"check {node.get('endpoint') or 'the emulator'} and reload"
        ),
        "code": "emulator_unreachable",
    }


def list_bucket_names(account: str = "", region: str = "") -> tuple[bool, dict[str, str]]:
    """List one account's buckets and each bucket's real region; ListBuckets is account-global."""
    region = region or DEFAULT_REGION
    status, body = signed_s3(account, region, "GET", "/?x-id=ListBuckets")
    if status != 200:
        return False, {}
    found: dict[str, str] = {}
    for name in re.findall(r"<Bucket>.*?<Name>([^<]+)</Name>", body or "", re.S):
        status, headers, _ = signed_rest_raw(
            "s3", account, region, "HEAD", "/" + quote(name)
        )
        named = ""
        if 200 <= status < 400:
            named = (headers.get("x-amz-bucket-region") or "").strip()
        found[name] = named or region
    return True, found


def refresh_registry() -> dict:
    """Rebuild the name registry from every known account's inventory, with each bucket's real region."""
    conflicts: list[str] = []
    for account_id, account in list(ACCOUNTS.accounts.items()):
        regions = ACCOUNTS.regions_of(account) or [DEFAULT_REGION]
        reachable, names = False, {}
        # ListBuckets is account-global, so one reachable region names every bucket; the HEAD resolves each region.
        for region in regions:
            ok, found = list_bucket_names(account_id, region)
            if ok:
                reachable, names = True, found
                break
        for node in NODES:
            conflicts.extend(
                REGISTRY.reconcile(node, names, reachable, account_id)
            )
    return {
        "buckets": len(REGISTRY.snapshot()),
        "conflicts": conflicts,
        "nodes": REGISTRY.node_snapshot(),
    }


# replication backends


def current_buckets() -> dict:
    return REGISTRY.snapshot()


def bucket_owner(bucket: str) -> dict | None:
    return REGISTRY.owner(bucket)


# MFA delete is a control-plane rule: the emulator takes MfaDelete on PutBucketVersioning and never answers it.
MFA_REQUIRED = (
    "MFA Delete is enabled on this bucket: repeat the request with an x-amz-mfa header"
)
MFA_REQUIRED_BUCKET = (
    "MFA Delete is enabled on this bucket: turn it off before deleting the bucket"
)


def bucket_mfa_delete(bucket: str) -> str:
    entry = bucket_owner(bucket) or {}
    return entry.get("mfa_delete") or ""


def record_mfa_delete(bucket: str, region: str, account: str, value: str) -> None:
    """Keep the flag on the bucket's claim, adopting a bucket the control has not seen yet."""
    if bucket_owner(bucket) is None:
        node = node_by_region(region)
        if node is None:
            return
        REGISTRY.adopt(bucket, node, account)
    REGISTRY.set_flag(bucket, "mfa_delete", "Enabled" if value == "Enabled" else "")


BUCKET_TAKEN = "Bucket {name} already exists"


def bucket_taken(name: str) -> str:
    """The one message for a name that is already taken, the same sentence the emulator sends."""
    return BUCKET_TAKEN.format(name=name)


def reserve_across(
    bucket: str, region: str, account: str = ""
) -> tuple[bool, str, int]:
    """Claim a bucket name for this create; a duplicate gets one 409 wherever it is asked."""
    node = node_by_region(region)
    if node is None:
        return False, "no emulator is configured", 503
    if REGISTRY.reserve(bucket, region, node, account) is None:
        return False, bucket_taken(bucket), 409
    return True, "", 0

def release_across(bucket: str) -> None:
    REGISTRY.release(bucket)


# gateway


def detect_region_service(headers, query: str) -> tuple[str, str]:
    auth = headers.get("Authorization", "")
    match = re.search(r"Credential=[^/]+/\d{8}/([^/]+)/([^/]+)/aws4_request", auth)
    if match:
        region, service = match.group(1), match.group(2)
    else:
        params = parse_qs(query)
        presigned = (params.get("X-Amz-Credential") or [""])[0]
        match = re.match(r"[^/]+/\d{8}/([^/]+)/([^/]+)/aws4_request", presigned)
        if match:
            region, service = match.group(1), match.group(2)
        else:
            region = headers.get("X-Ministack-Region", DEFAULT_REGION)
            target = headers.get("X-Amz-Target", "")
            service = target.split(".")[0].split("_")[0].lower() if target else "s3"
    with SEEN_LOCK:
        SEEN_REGIONS.add(region)
    return region, service


def request_account(headers, query: str) -> str:
    """The account a request belongs to: a 12-digit access key, else the root fallback."""
    auth = headers.get("Authorization", "")
    match = re.search(r"Credential=([^/]+)/\d{8}/", auth)
    if not match:
        params = parse_qs(query)
        match = re.match(
            r"([^/]+)/\d{8}/", (params.get("X-Amz-Credential") or [""])[0]
        )
    if match:
        ref = match.group(1)
        if re.fullmatch(r"\d{12}", ref):
            return ref
        return ACCOUNTS.account_for_key(ref)
    return ""


def s3_target(path: str, host: str) -> tuple[str | None, str, str, bool]:
    parts = urlsplit(path)
    match = re.match(r"^([a-z0-9.-]+)\.s3[.-]", host)
    if match:
        return match.group(1), parts.path.lstrip("/"), parts.query, True
    segments = parts.path.lstrip("/").split("/", 1)
    bucket = segments[0] if segments and segments[0] else None
    key = segments[1] if len(segments) > 1 else ""
    return bucket, key, parts.query, False


def proxy(
    node: dict, method: str, path: str, headers, body: bytes
) -> tuple[int, list, bytes]:
    url = urlsplit(node["endpoint"])
    conn = connection(url, 120)
    forwarded = {
        key: value
        for key, value in headers.items()
        if key.lower() not in HOP_BY_HOP
    }
    # Keep the client's Host: the SigV4 signature covers it, and rewriting it breaks every signed request.
    # Case-insensitive: a proxy may hand us `host`, and adding `Host` beside it sends two.
    if not any(key.lower() == "host" for key in forwarded):
        forwarded["Host"] = url_host(url)
    if body is not None:
        forwarded["Content-Length"] = str(len(body))
    try:
        conn.request(method, path, body=body, headers=forwarded)
        response = conn.getresponse()
        return response.status, response.getheaders(), response.read()
    finally:
        conn.close()


# A header value that carries a line break would split the response.
HEADER_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def looks_like_email(value: str) -> bool:
    """One `@`, a local part, and at least two non-empty labels; no pattern to backtrack through."""
    if not value or len(value) > 254 or value.count("@") != 1:
        return False
    if any(character.isspace() for character in value):
        return False
    local, _, domain = value.partition("@")
    labels = domain.split(".")
    return bool(local) and len(labels) >= 2 and all(labels)


class SafeHeaders:
    """One choke point for response headers: no control character reaches the socket."""

    def send_response(self, code: int, message: str | None = None) -> None:
        self._response_status = code
        super().send_response(code, message)

    def send_header(self, keyword: str, value: str) -> None:
        super().send_header(keyword, HEADER_CONTROL.sub("", str(value)))





# control API + dashboard


def state_badge(state: str | None) -> str:
    if state == "available":
        return '<span class="up">available</span>'
    if state:
        return f'<span class="down">{html.escape(state)}</span>'
    return '<span class="muted">—</span>'


PAGE_STYLE = """
 body { font: 15px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 64rem;
        background: #11151c; color: #e6edf3; }
 h1 { font-size: 1.4rem; } h2 { font-size: 1.05rem; margin-top: 2rem; }
 h3 { font-size: .95rem; margin-top: 1.5rem; color: #9aa7b8; }
 table { width: 100%; border-collapse: collapse; }
 th, td { text-align: left; padding: .45rem .6rem; border-bottom: 1px solid #2b3442; }
 th { color: #9aa7b8; font-weight: 600; }
 code { background: #1b2230; padding: .1rem .3rem; border-radius: 4px; }
 a { color: #6cb6ff; }
 .muted { color: #7d8a9c; }
 .up { color: #4ade80; } .down { color: #f87171; }
 .badge { display: inline-block; padding: .1rem .45rem; border-radius: 999px;
          background: #1b2230; border: 1px solid #2b3442; }
 form { display: flex; gap: .5rem; margin: 1rem 0; flex-wrap: wrap; }
 input, button { font: inherit; padding: .35rem .55rem; border-radius: 6px;
   border: 1px solid #2b3442; background: #1b2230; color: #e6edf3; }
 button { cursor: pointer; }
 nav { margin-bottom: 1rem; display: flex; gap: 1rem; align-items: center; }
 nav details.user { position: relative; }
 nav details.user summary { cursor: pointer; list-style: none; }
 nav details.user summary::-webkit-details-marker { display: none; }
 nav details.user summary::after { content: " ▾"; color: #7d8a9c; }
 nav details.user .panel { position: absolute; right: 0; top: 1.7rem; z-index: 10;
   background: #161c26; border: 1px solid #2b3442; border-radius: 8px;
   padding: .75rem 1rem; min-width: 17rem; box-shadow: 0 12px 30px #0008; }
 nav details.user .panel p { margin: 0 0 .55rem; }
 nav details.user .panel a { display: block; padding: .2rem 0; }
 nav details.menu { position: relative; }
 nav details.menu summary { cursor: pointer; list-style: none; color: #6cb6ff; }
 nav details.menu summary::-webkit-details-marker { display: none; }
 nav details.menu summary::after { content: " ▾"; color: #7d8a9c; }
 nav details.menu .panel { position: absolute; left: 0; top: 1.7rem; z-index: 10;
   background: #161c26; border: 1px solid #2b3442; border-radius: 8px;
   padding: 1rem 1.25rem; box-shadow: 0 12px 30px #0008; max-height: 70vh;
   overflow: auto; columns: 3; column-gap: 2rem; }
 nav details.menu .panel h3 { font-size: .72rem; text-transform: uppercase;
   letter-spacing: .08em; color: #9aa7b8; margin: .6rem 0 .35rem;
   break-after: avoid; }
 nav details.menu .panel h3:first-child { margin-top: 0; }
 nav details.menu .panel a { display: block; padding: .1rem 0; font-size: .85rem;
   color: #c9d4e0; text-decoration: none; break-inside: avoid; }
 nav details.menu .panel a:hover { color: #6cb6ff; }
 .frame iframe { width: 100%; height: calc(100vh - 16rem); min-height: 30rem;
   border: 1px solid #2b3442; border-radius: 8px; background: #0b0c0e; }
 select { font: inherit; padding: .35rem .55rem; border-radius: 6px;
   border: 1px solid #2b3442; background: #1b2230; color: #e6edf3; }
"""


def mask(value: str) -> str:
    """Enough to recognise a credential, never enough to use it."""
    if not value:
        return "—"
    if len(value) <= 8:
        return "•" * len(value)
    return f"{value[:4]}{'•' * 8}{value[-4:]}"


AUTH_STYLE = """
  :root {
    --bg: #f4f7fc; --panel: #ffffff; --fg: #0b1b3f; --muted: #5a6b8c;
    --border: #d7e0f5; --input: #ffffff; --primary: #ff8a1f;
    --primary-hover: #ef700a; --link: #1b4fd8;
    --error-bg: #fdf3f3; --error-border: #e07979; --error-fg: #8b1a1a;
    --ok-bg: #f1f8f3; --ok-border: #7fb98a; --ok-fg: #1d5b2c;
    --shadow: 0 18px 48px rgba(11, 27, 63, .18);
    --glow-a: rgba(255, 138, 31, .16); --glow-b: rgba(27, 79, 216, .12);
    color-scheme: light;
  }
  [data-theme="dark"] {
    --bg: #0a1220; --panel: #111c31; --fg: #e8eefb; --muted: #93a4c4;
    --border: #23324f; --input: #0a1220; --primary: #ff8a1f;
    --primary-hover: #ef700a; --link: #6cb6ff;
    --error-bg: #2a1215; --error-border: #6e2b2b; --error-fg: #ff8f8f;
    --ok-bg: #10241a; --ok-border: #2f6b45; --ok-fg: #7fe0a0;
    --shadow: 0 18px 48px rgba(0, 4, 12, .6);
    --glow-a: rgba(255, 138, 31, .10); --glow-b: rgba(124, 192, 255, .10);
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  @keyframes auth-rise {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: none; }
  }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         padding: 4vh 16px; color: var(--fg);
         font: 15px/1.5 "Open Sans", system-ui, -apple-system, sans-serif;
         background:
           radial-gradient(55rem 38rem at 50% -12%, var(--glow-a), transparent 62%),
           radial-gradient(46rem 34rem at 88% 18%, var(--glow-b), transparent 60%),
           var(--bg); }
  .auth-card { width: 100%; max-width: 27rem; padding: 2.25rem 2rem;
               background: var(--panel); border: 1px solid var(--border);
               border-radius: 20px; box-shadow: var(--shadow);
               animation: auth-rise .35s cubic-bezier(.2, .7, .2, 1) both;
               position: relative; }
  .theme { position: absolute; top: .75rem; right: .75rem; display: inline-flex;
           align-items: center; margin: 0; background: transparent; z-index: 1; }
  .theme button { display: inline-flex; align-items: center; justify-content: center;
                  width: 34px; height: 34px; padding: 0; border: none;
                  border-radius: 10px; background: transparent; color: inherit;
                  cursor: pointer; opacity: .85; }
  .theme button:hover { opacity: 1;
                        background: color-mix(in srgb, var(--fg) 7%, transparent); }
  .theme button span[hidden] { display: none !important; }
  .theme button span { display: inline-flex; align-items: center; }
  .brand { display: flex; align-items: center; justify-content: center; gap: .6rem;
           margin-bottom: 1.75rem; font-weight: 600; letter-spacing: .02em; }
  .brand .logo { height: 3.6rem; width: auto; }
  [data-theme="dark"] .brand .logo { background: #fff; padding: .25rem .5rem;
                                     border-radius: 8px; }
  h1 { font-size: 1.45rem; text-align: center; margin: 0 0 .4rem;
       font-weight: 600; letter-spacing: -.02em; }
  p.sub { text-align: center; color: var(--muted); margin: 0 0 1.6rem;
          font-size: .9rem; }
  .field { margin-bottom: 1rem; }
  label { display: block; font-size: .85rem; font-weight: 600;
          margin: 0 0 .35rem; }
  label .opt { color: var(--muted); font-weight: normal; }
  input { width: 100%; padding: .55rem .7rem; border-radius: .5rem;
          border: 1px solid var(--border); background: var(--input);
          color: var(--fg); font: inherit; font-size: .9rem;
          transition: border-color .12s ease, box-shadow .12s ease; }
  input:focus { outline: none; border-color: var(--link);
                box-shadow: 0 0 0 3px color-mix(in srgb, var(--link) 22%, transparent); }
  input::placeholder { color: var(--muted); opacity: .8; }
  button { width: 100%; margin-top: 1rem; padding: .65rem .9rem; border: 0;
           border-radius: .5rem; background: var(--primary); color: #0b1b3f;
           font: inherit; font-weight: 700; cursor: pointer;
           transition: background-color .12s ease; }
  button:hover { background: var(--primary-hover); }
  button:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; }
  .brand-mark { display: block; height: 5rem; width: auto;
                margin: 0 auto 1.25rem;
                filter: drop-shadow(0 8px 20px rgba(255, 138, 31, .25)); }
  .auth-title { text-align: center; font-size: 1.45rem; line-height: 1.3;
                margin: 0 0 .4rem; font-weight: 600; letter-spacing: -.02em; }
  .hint { color: var(--muted); font-size: .9rem; line-height: 1.45;
          margin: 0 0 .6rem; }
  .secret { display: block; margin: .4rem 0 0; padding: .55rem .7rem;
            border-radius: .5rem; background: rgba(0, 0, 0, .05);
            font-size: .8rem; word-break: break-all; }
  .field-error { display: flex; gap: .4rem; align-items: flex-start;
                 margin: .4rem 0 0; color: #d91515; font-size: .85rem; }
  [data-theme="dark"] .field-error { color: #ff8f8f; }
  .field-error .dot { flex: 0 0 auto; width: 1rem; height: 1rem; border-radius: 50%;
                      background: #d91515; color: #fff; font-size: .7rem;
                      font-weight: 700; display: inline-flex; align-items: center;
                      justify-content: center; }
  /* The password reveal button sits inside the field. */
  .pwd { position: relative; }
  .pwd input { padding-inline-end: 2.1rem; }
  .reveal { position: absolute; top: 50%; inset-inline-end: .3rem;
            transform: translateY(-50%); width: 1.75rem; height: 1.75rem;
            margin: 0; padding: 0; border: 0; border-radius: 8px;
            background: transparent; color: var(--muted); cursor: pointer;
            display: inline-flex; align-items: center; justify-content: center; }
  .reveal:hover { background: transparent; color: var(--fg); }
  .reveal .eye-shut { display: none; }
  .reveal[aria-pressed="true"] .eye-open { display: none; }
  .reveal[aria-pressed="true"] .eye-shut { display: inline-flex; }
  .actions { display: flex; align-items: center; gap: .6rem; margin-top: 1.25rem; }
  .actions > button { flex: 1 1 0; margin-top: 0; }
  .actions > a { flex: 1 1 0; margin-top: 0; }
  .actions .or { flex: 0 0 auto; color: var(--muted); font-size: .72rem;
                 font-weight: 600; letter-spacing: .06em; }
  .secondary { display: flex; align-items: center; justify-content: center;
               width: 100%; padding: .65rem .9rem; border: 1px solid var(--link);
               border-radius: .5rem; color: var(--link); text-decoration: none;
               font-weight: 600; text-align: center; line-height: 1.25; }
  .secondary:hover { background: color-mix(in srgb, var(--link) 10%, transparent); }
  .divider { display: flex; align-items: center; gap: .75rem; margin: 1.4rem 0;
             color: var(--muted); font-size: .8rem; }
  .divider::before, .divider::after { content: ""; flex: 1; height: 1px;
                                      background: var(--border); }
  .error { background: var(--error-bg); border: 1px solid var(--error-border);
           color: var(--error-fg); padding: .65rem .8rem; border-radius: .5rem;
           font-size: .85rem; margin-bottom: 1rem; }
  .ok { background: var(--ok-bg); border: 1px solid var(--ok-border);
        color: var(--ok-fg); padding: .65rem .8rem; border-radius: .5rem;
        font-size: .85rem; margin-bottom: 1rem; }
  .links { margin-top: 1.4rem; text-align: center; font-size: .85rem;
           color: var(--muted); }
  .links a { color: var(--link); text-decoration: none; }
  .links a:hover { text-decoration: underline; }
  pre.code { margin: .55rem 0 0; padding: .55rem .7rem; border-radius: .5rem;
             background: rgba(0, 0, 0, .06); font-size: .8rem;
             overflow-x: auto; }
  [data-theme="dark"] pre.code { background: rgba(255, 255, 255, .07); }
"""


AUTH_THEME_SCRIPT = """
(function () {
  // One button toggles light and dark; it shows the mode it will switch to.
  var authKey = 'emuplane:auth-theme';
  var consoleKey = 'emuplane:theme';
  var toggle = document.querySelector('#theme-toggle button');
  var sun = toggle.querySelector('.icon-sun');
  var moon = toggle.querySelector('.icon-moon');
  function apply(pref) {
    var dark = pref === 'dark' ||
      (pref === 'system' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    sun.hidden = !dark;
    moon.hidden = dark;
    toggle.setAttribute('aria-label',
      dark ? 'Switch to light mode' : 'Switch to dark mode');
    toggle.title = toggle.getAttribute('aria-label');
  }
  var stored = null;
  try {
    stored = localStorage.getItem(authKey) || localStorage.getItem(consoleKey);
  } catch (e) {}
  apply(stored || 'system');
  toggle.addEventListener('click', function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(authKey, next); } catch (e) {}
    apply(next);
  });
})();
"""


def brand_logo_path() -> str:
    """The small mark embedded in mail, from the built assets or the source."""
    for candidate in (
        os.path.join(STATIC_DIR, "email-logo.png"),
        os.path.join(PUBLIC_DIR, "email-logo.png"),
    ):
        if os.path.isfile(candidate):
            return candidate
    return ""


def reset_email_html(link: str, username: str, minutes: int) -> str:
    """The HTML alternative: inline styles only, and the mark by `cid:`, which `mail.py` attaches."""
    safe_link = html.escape(link, quote=True)
    safe_user = html.escape(username)
    return f"""<!doctype html><html><body style="margin:0;padding:24px;background:#f3f6fc;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0b1b3f">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #d7e0f5;border-radius:8px;padding:28px">
  <img src="cid:emuplane-logo" width="72" height="72" alt="Emuplane" style="display:block;margin:0 0 20px;border:0">
  <h1 style="font-size:20px;line-height:1.3;margin:0 0 12px">Reset your password</h1>
  <p style="font-size:15px;line-height:1.55;margin:0 0 20px">Someone asked to reset the password for <strong>{safe_user}</strong>. Choose a new one here:</p>
  <p style="margin:0 0 20px"><a href="{safe_link}" style="display:inline-block;background:#ff8a1f;color:#0b1b3f;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:8px">Choose a new password</a></p>
  <p style="font-size:13px;line-height:1.5;color:#5a6b8c;margin:0 0 8px">The link works once and expires in {minutes} minutes.</p>
  <p style="font-size:13px;line-height:1.5;color:#5a6b8c;margin:0;word-break:break-all">Or paste this address: {safe_link}</p>
  <p style="font-size:13px;line-height:1.5;color:#5a6b8c;margin:16px 0 0">If you did not ask for this, ignore the message &mdash; your password has not changed.</p>
</div>
</body></html>"""


def reveal_control(field: str) -> str:
    """The in-field reveal button; AUTH_REVEAL_SCRIPT flips the input's type."""
    return (
        f'<button type="button" class="reveal" data-target="{field}"'
        ' aria-pressed="false" aria-label="Show password"'
        ' title="Show password">'
        '<svg class="eye-open" width="16" height="16" viewBox="0 0 24 24"'
        ' fill="none" stroke="currentColor" stroke-width="2"'
        ' stroke-linecap="round" stroke-linejoin="round"'
        ' aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7'
        '-10-7-10-7z"></path><circle cx="12" cy="12" r="3"></circle></svg>'
        '<svg class="eye-shut" width="16" height="16" viewBox="0 0 24 24"'
        ' fill="none" stroke="currentColor" stroke-width="2"'
        ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        '<path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0'
        ' 1-2.2 3.1M6.6 6.6A18 18 0 0 0 2 12s3.6 7 10 7a10.7 10.7 0 0 0'
        ' 4.1-.8"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path>'
        '<path d="M2 2l20 20"></path></svg>'
        '</button>'
    )

AUTH_REVEAL_SCRIPT = """
(function () {
  // The in-field eye: flip the input between password and text. Nothing else on
  // the page is touched, so a page with no reveal control costs one query.
  var buttons = document.querySelectorAll('.reveal[data-target]');
  Array.prototype.forEach.call(buttons, function (button) {
    var input = document.getElementById(button.dataset.target);
    if (!input) { return; }
    button.addEventListener('click', function () {
      var shown = input.type === 'text';
      input.type = shown ? 'password' : 'text';
      button.setAttribute('aria-pressed', String(!shown));
      var label = shown ? 'Show password' : 'Hide password';
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
    });
  });
})();
"""


BROWSE_SERVICES = [
    "iam", "s3", "dynamodb", "sqs", "sns", "lambda", "logs", "monitoring",
    "secretsmanager", "ssm", "kinesis", "stepfunctions", "ecr", "ec2",
    "elasticache", "events", "route53", "cloudformation", "kms",
]


# resource browser: a 12-digit access key is an account root, so no secret is held.


def control_credentials(account: str, principal: str = "") -> tuple[str, str]:
    """The key the control signs with: the account root, or the signed-in IAM user's own key."""
    if not gateway_auth_enabled():
        return "", ""
    principal = principal or CALLER_PRINCIPAL.get()
    key, secret = ACCOUNTS.control_key(account)
    if principal and principal != "root":
        user = ((ACCOUNTS.accounts.get(account) or {}).get("users") or {}).get(principal) or {}
        keys = user.get("access_keys") or []
        if keys:
            key = keys[0].get("access_key_id", "")
            secret = keys[0].get("secret_access_key", "")
    return key, secret


def aws_call(
    account: str,
    region: str,
    service: str,
    action: str = "",
    target: str = "",
    params: dict | None = None,
    version: str = "2010-05-08",
    body: dict | None = None,
    principal: str = "",
) -> tuple[int, str]:
    node = primary_node()
    if node is None:
        return 0, "emulator is not registered"
    url = urlsplit(client_endpoint() or node["endpoint"])
    host = url_host(url)
    if target:
        data = json.dumps(body or {}).encode()
        content_type = "application/x-amz-json-1.0"
    else:
        data = urlencode(
            {"Action": action, "Version": version, **(params or {})}
        ).encode()
        content_type = "application/x-www-form-urlencoded"
    headers = {
        "Host": host,
        "Content-Type": content_type,
        "Content-Length": str(len(data)),
    }
    if target:
        headers["X-Amz-Target"] = target
    key, secret = control_credentials(account, principal)
    if key:
        headers.update(signed.sign(key, secret, host, "POST", "/", "", data, region, service))
    else:
        headers["Authorization"] = signed.authorization(service, account, region)
        headers["x-amz-date"] = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    conn = connection(url, 10)
    span = traces.start_client_span(
        "control", service, operation=action or target, method="POST", path="/"
    )
    status = 0
    try:
        conn.request("POST", "/", body=data, headers=headers)
        response = conn.getresponse()
        status = response.status
        return response.status, response.read().decode(errors="replace")
    except OSError as exc:
        return 0, str(exc)
    finally:
        conn.close()
        traces.finish_span(span, status=status, account=account, region=region)


def signed_rest(
    service: str,
    account: str,
    region: str,
    method: str,
    path: str,
    body="",
    extra_headers: dict | None = None,
    principal: str = "",
) -> tuple[int, str]:
    """A generic REST call (S3, Lambda, API Gateway, ...) as the account root, signed in `signed.py`."""
    node = primary_node()
    if node is None:
        return 0, "emulator is not registered"
    key, secret = control_credentials(account, principal)
    span = traces.start_client_span(
        "control", service, method=method, path=path
    )
    status = 0
    try:
        status, payload = signed.request(
            client_endpoint(), service, key or account, region, method, path, body, extra_headers, secret
        )
        return status, payload
    finally:
        traces.finish_span(span, status=status, account=account, region=region)


def signed_rest_raw(
    service: str,
    account: str,
    region: str,
    method: str,
    path: str,
    body=b"",
    extra_headers: dict | None = None,
    principal: str = "",
) -> tuple[int, dict, bytes]:
    """The same call, answering headers and bytes — for an object download."""
    node = primary_node()
    if node is None:
        return 0, {}, b"emulator is not registered"
    key, secret = control_credentials(account, principal)
    span = traces.start_client_span("control", service, method=method, path=path)
    status = 0
    try:
        status, headers, payload = signed.request_bytes(
            client_endpoint(), service, key or account, region, method, path, body, extra_headers, secret
        )
        return status, headers, payload
    finally:
        traces.finish_span(span, status=status, account=account, region=region)


def signed_s3(
    account: str,
    region: str,
    method: str,
    path: str,
    body: str = "",
    extra_headers: dict | None = None,
    principal: str = "",
) -> tuple[int, str]:
    """Path-style S3 call signed as the account root, so no secret is held."""
    return signed_rest("s3", account, region, method, path, body, extra_headers, principal)


def s3control(account: str, region: str):
    """An S3 Control call as `rest(region, method, path, body)`, signed for the region named."""

    def rest(target_region, method, path, body=""):
        return signed_rest(
            "s3",
            account,
            target_region or region,
            method,
            path,
            body,
            {"x-amz-account-id": account},
        )

    return rest


def is_console_route(path: str) -> bool:
    """The console's own paths beyond the flat `SPA_ROUTES`, resolved by the client router at any depth."""
    parts = [part for part in path.split("/") if part]
    if not parts:
        return False
    if parts[0] in (
        "s3", "iam", "ecr", "dynamodb", "lambda", "cloudwatch", "logs", "monitoring",
        "elasticache", "acm", "apigateway", "route53", "cloudfront", "cloudformation",
        "secretsmanager", "kms", "ec2", "vpc", "organizations", "shell",
    ):
        return True
    return len(parts) == 2 and parts[1] in ("home", "create")


# Pages the console used to serve at the root, plus the spellings the old server redirected.
LEGACY_CONSOLE_ROUTES = frozenset({
    "/signup", "/forgot", "/reset", "/logout",
    "/classic/services", "/classic/s3", "/classic/users", "/classic/resources",
    "/classic", "/users", "/services", "/s3",
})
CONSOLE_ALIASES = {
    "/account": "/Account",
    "/accounts": "/Account",
    "/onboarding": "/Account",
    "/favorites": "/services",
}


def console_redirect(path: str) -> str:
    """The console's address for a page path the root used to serve, or "" when it is not one."""
    path = urlsplit(path).path.rstrip("/") or "/"
    if path == "/" or path == "/api" or path.startswith("/api/"):
        return ""
    if path in CONSOLE_ALIASES:
        return console_path(CONSOLE_ALIASES[path])
    if (
        path in SPA_ROUTES
        or path in PUBLIC_SPA_ROUTES
        or path in LEGACY_CONSOLE_ROUTES
        or path.startswith("/resources/")
        or is_console_route(path)
    ):
        return console_path(path)
    return ""


def static_asset(url_path: str) -> tuple[bytes, str] | None:
    """One built asset from `web/dist`, or None. Traversal-safe."""
    if not (
        url_path.startswith("/assets/")
        or url_path.startswith("/backends/")
        or url_path in ICON_ASSETS
        or url_path == "/emuplane.png"
    ):
        return None
    # The logo also ships in `web/public`, so the sign-in pages keep their mark before `web/dist` exists.
    for root in (PUBLIC_DIR, STATIC_DIR):
        base = os.path.realpath(root)
        target = os.path.realpath(os.path.join(base, url_path.lstrip("/")))
        if not target.startswith(base + os.sep) or not os.path.isfile(target):
            continue
        with open(target, "rb") as handle:
            payload = handle.read()
        return payload, MIME.get(
            os.path.splitext(target)[1].lower(), "application/octet-stream"
        )
    return None


def spa_index() -> bytes | None:
    try:
        with open(os.path.join(STATIC_DIR, "index.html"), "rb") as handle:
            return handle.read()
    except OSError:
        return None


def xml_value(block: str, tag: str) -> str:
    match = re.search(rf"<{tag}>(.*?)</{tag}>", block, re.S)
    return match.group(1) if match else ""


def xml_members(text: str, container: str) -> list[str]:
    match = re.search(rf"<{container}>(.*?)</{container}>", text, re.S)
    if not match:
        return []
    return re.findall(r"<member>(.*?)</member>", match.group(1), re.S)


def xml_all(text: str, tag: str) -> list[str]:
    return re.findall(rf"<{tag}>([^<]+)</{tag}>", text)


# The registry path a Docker client is given: the tenant and the region are the first two
# segments, `<account>/<region>/<repository>`, so one host serves every account and the
# console's own two scopes are the address itself.
REGISTRY_TENANT = re.compile(
    r"^/v2/(?P<account>[0-9]{12})/(?P<region>[a-z0-9-]+)(?P<rest>/.*)?$"
)
_REGISTRY_PASSWORDS: dict[str, str] = {}


def is_registry_path(path: str) -> bool:
    """Docker Registry v2, not SES v2 or API Gateway v2 — the same carve-out the emulator makes."""
    if path in ("/v2", "/v2/", "/v2/_catalog"):
        return True
    if not path.startswith("/v2/") or path.startswith("/v2/email"):
        return False
    if "/blobs/" in path or "/manifests/" in path or path.endswith("/tags/list"):
        return True
    # `<tenant>/_catalog` is the same listing under a tenant, and nothing else uses the shape.
    return registry_path_target(path) is not None


def registry_is_ping(path: str) -> bool:
    """`/v2/` is the login ping: it names no tenant, so it can only answer the challenge."""
    return path.rstrip("/") in ("/v2", "") or path == "/v2/"


def registry_path_target(path: str) -> tuple[str, str, str] | None:
    """(account, region, the path the emulator expects) from a tenant-shaped registry path."""
    bare = urlsplit(path)
    match = REGISTRY_TENANT.match(bare.path)
    if not match:
        return None
    rest = match.group("rest") or "/"
    # The query carries the upload digest and the page size: dropping it breaks a push.
    query = f"?{bare.query}" if bare.query else ""
    return match.group("account"), match.group("region"), "/v2" + rest + query


def registry_locations(headers: list, account: str, region: str) -> list:
    """The emulator's own response headers with the tenant put back into every `Location`.

    The gateway strips the tenant before forwarding, so an upload's follow-up URL comes
    back as `/v2/<repository>/…`; a client adopts that verbatim, and would then read a
    path with no account in it.
    """
    returned = []
    for key, value in headers:
        if key.lower() == "location" and value.startswith("/v2/"):
            value = f"/v2/{account}/{region}/{value[4:]}"
        returned.append((key, value))
    return returned


def any_registry_password(given: str) -> bool:
    """Whether a Basic credential is the password of any account here, for the tenant-less ping.

    The ping cannot name an account, so the login step judges the password against the
    accounts this control holds; every tenant request after it is checked against its own.
    """
    if not given:
        return False
    for account in list(ACCOUNTS.accounts)[:8]:
        owner = ACCOUNTS.accounts.get(account) or {}
        region = (ACCOUNTS.regions_of(owner) or [DEFAULT_REGION])[0]
        expected = registry_password(account, region)
        if expected and given == expected:
            return True
    return False


def registry_password(account: str, region: str) -> str:
    """The password `aws ecr get-login-password` answers with, fetched once per account."""
    if account in _REGISTRY_PASSWORDS:
        return _REGISTRY_PASSWORDS[account]
    status, text = aws_call(
        account,
        region,
        "ecr",
        target="AmazonEC2ContainerRegistry_V20150921.GetAuthorizationToken",
        body={},
    )
    if status != 200:
        return ""
    try:
        token = json.loads(text)["authorizationData"][0]["authorizationToken"]
        password = base64.b64decode(token).decode().partition(":")[2]
    except (KeyError, IndexError, TypeError, ValueError):
        return ""
    _REGISTRY_PASSWORDS[account] = password
    return password


def registry_credential(headers) -> str:
    """The password a Docker client sent as Basic auth, or empty when it sent none we can read."""
    value = headers.get("Authorization", "")
    if not value.lower().startswith("basic "):
        return ""
    try:
        decoded = base64.b64decode(value.split(None, 1)[1]).decode()
    except (TypeError, ValueError):
        return ""
    user, _, password = decoded.partition(":")
    return password if user.strip().upper() == "AWS" else ""


def _browse_region(service: str, account: str, region: str) -> list[dict]:
    """Return `[{name, kind, detail}]` for one service in one account/region."""
    rows: list[dict] = []

    if service == "iam":
        spec = [
            ("ListUsers", "Users", "UserName", "user"),
            ("ListRoles", "Roles", "RoleName", "role"),
            ("ListGroups", "Groups", "GroupName", "group"),
            ("ListPolicies", "Policies", "PolicyName", "policy"),
        ]
        for action, container, name_tag, kind in spec:
            _, body = aws_call(account, region, "iam", action=action)
            for member in xml_members(body, container):
                rows.append(
                    {
                        "name": xml_value(member, name_tag),
                        "kind": kind,
                        "detail": {
                            "arn": xml_value(member, "Arn"),
                            "created": xml_value(member, "CreateDate"),
                        },
                    }
                )
        return rows

    if service == "s3":
        # ListBuckets is a REST GET; a query-protocol POST returns MethodNotAllowed.
        status, body = signed_s3(account, region, "GET", "/?x-id=ListBuckets")
        if status != 200:
            return rows
        for name, created in re.findall(
            r"<Bucket>.*?<Name>([^<]+)</Name>.*?<CreationDate>([^<]*)</CreationDate>",
            body,
            re.S,
        ):
            rows.append({"name": name, "kind": "bucket", "detail": {"created": created}})
        for name in re.findall(r"<Bucket>\s*<Name>([^<]+)</Name>", body):
            if not any(row["name"] == name for row in rows):
                rows.append({"name": name, "kind": "bucket", "detail": {}})
        return rows

    if service == "ec2":
        _, body = aws_call(account, region, "ec2", action="DescribeInstances")
        for name, state in re.findall(
            r"<instanceId>([^<]+)</instanceId>.*?<instanceState>\s*<code>[^<]*</code>\s*"
            r"<name>([^<]+)</name>",
            body,
            re.S,
        ):
            rows.append({"name": name, "kind": "instance", "detail": {"state": state}})
        _, vpcs = aws_call(account, region, "ec2", action="DescribeVpcs")
        for vpc_id, cidr, default in re.findall(
            r"<vpcId>([^<]+)</vpcId>.*?<cidrBlock>([^<]*)</cidrBlock>"
            r".*?<isDefault>([^<]*)</isDefault>",
            vpcs,
            re.S,
        ):
            rows.append(
                {
                    "name": vpc_id,
                    "kind": "vpc",
                    "detail": {"cidr": cidr, "default": default},
                }
            )
        _, subnets = aws_call(account, region, "ec2", action="DescribeSubnets")
        for subnet_id, vpc_id, cidr, az in re.findall(
            r"<subnetId>([^<]+)</subnetId>.*?<vpcId>([^<]+)</vpcId>"
            r".*?<cidrBlock>([^<]*)</cidrBlock>.*?<availabilityZone>([^<]*)</availabilityZone>",
            subnets,
            re.S,
        ):
            rows.append(
                {
                    "name": subnet_id,
                    "kind": "subnet",
                    "detail": {"vpc": vpc_id, "cidr": cidr, "az": az},
                }
            )
        _, groups = aws_call(account, region, "ec2", action="DescribeSecurityGroups")
        for group_id, group_name in re.findall(
            r"<groupId>([^<]+)</groupId>\s*<groupName>([^<]+)</groupName>", groups
        ):
            rows.append(
                {
                    "name": group_name,
                    "kind": "security group",
                    "detail": {"id": group_id},
                }
            )
        _, pairs = aws_call(account, region, "ec2", action="DescribeKeyPairs")
        for key_name in re.findall(r"<keyName>([^<]+)</keyName>", pairs):
            rows.append({"name": key_name, "kind": "key pair", "detail": {}})
        for action, tag, kind in (
            ("DescribeRouteTables", "routeTableId", "route table"),
            ("DescribeInternetGateways", "internetGatewayId", "internet gateway"),
            ("DescribeEgressOnlyInternetGateways", "egressOnlyInternetGatewayId", "egress-only internet gateway"),
            ("DescribeNatGateways", "natGatewayId", "nat gateway"),
            ("DescribeNetworkAcls", "networkAclId", "network ACL"),
            ("DescribeAddresses", "allocationId", "elastic IP"),
            ("DescribeVpcEndpoints", "vpcEndpointId", "vpc endpoint"),
            ("DescribeManagedPrefixLists", "prefixListId", "prefix list"),
            ("DescribeTransitGateways", "transitGatewayId", "transit gateway"),
            ("DescribeDhcpOptions", "dhcpOptionsId", "dhcp options"),
            ("DescribeVpnGateways", "vpnGatewayId", "vpn gateway"),
            ("DescribeCustomerGateways", "customerGatewayId", "customer gateway"),
            ("DescribeNetworkInterfaces", "networkInterfaceId", "network interface"),
        ):
            _, xml = aws_call(account, region, "ec2", action=action)
            for value in dict.fromkeys(re.findall(rf"<{tag}>([^<]+)</{tag}>", xml)):
                rows.append({"name": value, "kind": kind, "detail": {}})
        _, images = aws_call(account, region, "ec2", action="DescribeImages")
        image_names = dict(
            re.findall(
                r"<imageId>([^<]+)</imageId>(?:(?!</item>).)*?<name>([^<]*)</name>",
                images,
                re.S,
            )
        )
        for image_id in dict.fromkeys(re.findall(r"<imageId>([^<]+)</imageId>", images)):
            detail = {"name": image_names.get(image_id, "")} if image_names.get(image_id) else {}
            rows.append({"name": image_id, "kind": "image", "detail": detail})
        _, templates = aws_call(account, region, "ec2", action="DescribeLaunchTemplates")
        template_names = dict(
            re.findall(
                r"<launchTemplateId>([^<]+)</launchTemplateId>(?:(?!</item>).)*?"
                r"<launchTemplateName>([^<]*)</launchTemplateName>",
                templates,
                re.S,
            )
        )
        for template_id in dict.fromkeys(re.findall(r"<launchTemplateId>([^<]+)</launchTemplateId>", templates)):
            detail = {"name": template_names.get(template_id, "")} if template_names.get(template_id) else {}
            rows.append({"name": template_id, "kind": "launch template", "detail": detail})
        return rows

    if service == "dynamodb":
        _, body = aws_call(
            account, region, "dynamodb",
            target="DynamoDB_20120810.ListTables", body={},
        )
        tables = json.loads(body).get("TableNames", []) if body.startswith("{") else []
        return [
            {
                "name": name,
                "kind": "table",
                "detail": {"arn": f"arn:aws:dynamodb:{region}:{account}:table/{name}"},
            }
            for name in tables
        ]

    if service == "ecr":
        _, body = aws_call(
            account, region, "ecr",
            target="AmazonEC2ContainerRegistry_V20150921.DescribeRepositories", body={},
        )
        repositories = (
            json.loads(body).get("repositories", []) if body.startswith("{") else []
        )
        return [
            {
                "name": repo.get("repositoryName", ""),
                "kind": "repository",
                "detail": {
                    "uri": repo.get("repositoryUri", ""),
                    "tags": "immutable"
                    if repo.get("imageTagMutability") == "IMMUTABLE"
                    else "mutable",
                    "scan": "on push"
                    if (repo.get("imageScanningConfiguration") or {}).get("scanOnPush")
                    else "off",
                    "encryption": (
                        (repo.get("encryptionConfiguration") or {}).get("encryptionType")
                        or "AES256"
                    ),
                    "created": repo.get("createdAt", ""),
                },
            }
            for repo in repositories
        ]

    if service == "route53":
        status, body = signed_rest(
            "route53", account, region, "GET", "/2013-04-01/hostedzone"
        )
        if status != 200:
            return rows
        for block in re.findall(r"<HostedZone>(.*?)</HostedZone>", body, re.S):
            rows.append(
                {
                    "name": xml_value(block, "Name"),
                    "kind": "hosted zone",
                    "detail": {
                        "id": xml_value(block, "Id").rsplit("/", 1)[-1],
                        "records": xml_value(block, "ResourceRecordSetCount"),
                        "private": xml_value(block, "PrivateZone"),
                        "comment": xml_value(block, "Comment"),
                    },
                }
            )
        return rows

    if service == "elasticache":
        version = "2015-02-02"
        rows: list[dict] = []
        _, body = aws_call(
            account, region, "elasticache",
            action="DescribeCacheClusters", version=version,
        )
        for block in re.findall(r"<CacheCluster>(.*?)</CacheCluster>", body, re.S):
            rows.append({
                "name": xml_value(block, "CacheClusterId"),
                "kind": "cache cluster",
                "detail": {
                    "engine": xml_value(block, "Engine"),
                    "version": xml_value(block, "EngineVersion"),
                    "status": xml_value(block, "CacheClusterStatus"),
                },
            })
        _, body = aws_call(
            account, region, "elasticache",
            action="DescribeReplicationGroups", version=version,
        )
        for block in re.findall(r"<ReplicationGroup>(.*?)</ReplicationGroup>", body, re.S):
            rows.append({
                "name": xml_value(block, "ReplicationGroupId"),
                "kind": "replication group",
                "detail": {
                    "engine": xml_value(block, "Engine"),
                    "status": xml_value(block, "Status"),
                },
            })
        _, body = aws_call(
            account, region, "elasticache",
            action="DescribeServerlessCaches", version=version,
        )
        for block in xml_members(body, "ServerlessCaches"):
            rows.append({
                "name": xml_value(block, "ServerlessCacheName"),
                "kind": "serverless cache",
                "detail": {
                    "engine": xml_value(block, "Engine"),
                    "version": xml_value(block, "FullEngineVersion"),
                    "status": xml_value(block, "Status"),
                },
            })
        return rows

    if service == "sqs":
        _, body = aws_call(
            account, region, "sqs", action="ListQueues", version="2012-11-05"
        )
        queues = []
        for url in xml_all(body, "QueueUrl"):
            name = url.rstrip("/").rsplit("/", 1)[-1]
            queues.append(
                {
                    "name": name,
                    "kind": "queue",
                    "detail": {
                        "url": public_service_url(url),
                        "arn": f"arn:aws:sqs:{region}:{account}:{name}",
                    },
                }
            )
        return queues

    if service == "sns":
        _, body = aws_call(account, region, "sns", action="ListTopics")
        return [
            {
                "name": arn.rsplit(":", 1)[-1],
                "kind": "topic",
                "detail": {"arn": arn},
            }
            for arn in xml_all(body, "TopicArn")
        ]

    if service == "lambda":
        _, body = signed_rest(
            "lambda", account, region, "GET", "/2015-03-31/functions/"
        )
        functions = json.loads(body).get("Functions", []) if body.startswith("{") else []
        rows = []
        for fn in functions:
            name = fn.get("FunctionName", "")
            rows.append(
                {
                    "name": name,
                    "kind": "function",
                    "detail": {
                        "arn": fn.get("FunctionArn")
                        or f"arn:aws:lambda:{region}:{account}:function:{name}",
                        "runtime": fn.get("Runtime", ""),
                        "memory": fn.get("MemorySize", ""),
                        "modified": fn.get("LastModified", ""),
                    },
                }
            )
        return rows

    if service == "events":
        _, body = aws_call(
            account, region, "events",
            target="AWSEvents.ListEventBuses", body={},
        )
        buses = json.loads(body).get("EventBuses", []) if body.startswith("{") else []
        rows = []
        for bus in buses:
            name = bus.get("Name", "")
            rows.append(
                {
                    "name": name,
                    "kind": "event bus",
                    "detail": {
                        "arn": bus.get("Arn")
                        or f"arn:aws:events:{region}:{account}:event-bus/{name}",
                    },
                }
            )
        return rows

    if service == "logs":
        _, body = aws_call(
            account, region, "logs",
            target="Logs_20140328.DescribeLogGroups", body={},
        )
        groups = json.loads(body).get("logGroups", []) if body.startswith("{") else []
        return [
            {
                "name": group.get("logGroupName", ""),
                "kind": "log group",
                "detail": {
                    "storedBytes": group.get("storedBytes", ""),
                    "retention": group.get("retentionInDays", ""),
                },
            }
            for group in groups
        ]

    if service == "monitoring":
        rows = []
        _, body = aws_call(
            account, region, "monitoring",
            target="GraniteServiceVersion20100801.DescribeAlarms",
            body={"AlarmTypes": ["MetricAlarm", "CompositeAlarm"]},
        )
        described = json.loads(body) if body.startswith("{") else {}
        for alarm in described.get("MetricAlarms", []):
            rows.append(
                {
                    "name": alarm.get("AlarmName", ""),
                    "kind": "alarm",
                    "detail": {
                        "state": alarm.get("StateValue", ""),
                        "metric": alarm.get("MetricName", ""),
                    },
                }
            )
        for alarm in described.get("CompositeAlarms", []):
            rows.append(
                {
                    "name": alarm.get("AlarmName", ""),
                    "kind": "composite alarm",
                    "detail": {
                        "state": alarm.get("StateValue", ""),
                        "rule": alarm.get("AlarmRule", ""),
                    },
                }
            )
        _, body = aws_call(
            account, region, "monitoring",
            target="GraniteServiceVersion20100801.ListDashboards", body={},
        )
        listed = json.loads(body) if body.startswith("{") else {}
        for dashboard in listed.get("DashboardEntries", []):
            rows.append(
                {
                    "name": dashboard.get("DashboardName", ""),
                    "kind": "dashboard",
                    "detail": {"modified": dashboard.get("LastModified", "")},
                }
            )
        return rows

    if service == "secretsmanager":
        _, body = aws_call(
            account, region, "secretsmanager",
            target="secretsmanager.ListSecrets", body={},
        )
        secrets = json.loads(body).get("SecretList", []) if body.startswith("{") else []
        return [
            {
                "name": secret.get("Name", ""),
                "kind": "secret",
                "detail": {
                    "arn": secret.get("ARN", ""),
                    "changed": secret.get("LastChangedDate", ""),
                },
            }
            for secret in secrets
        ]

    if service == "ssm":
        _, body = aws_call(
            account, region, "ssm",
            target="AmazonSSM.DescribeParameters", body={},
        )
        parameters = json.loads(body).get("Parameters", []) if body.startswith("{") else []
        return [
            {
                "name": parameter.get("Name", ""),
                "kind": parameter.get("Type", "parameter"),
                "detail": {"modified": parameter.get("LastModifiedDate", "")},
            }
            for parameter in parameters
        ]

    if service == "kinesis":
        _, body = aws_call(
            account, region, "kinesis",
            target="Kinesis_20131202.ListStreams", body={},
        )
        streams = json.loads(body).get("StreamNames", []) if body.startswith("{") else []
        return [
            {
                "name": name,
                "kind": "stream",
                "detail": {"arn": f"arn:aws:kinesis:{region}:{account}:stream/{name}"},
            }
            for name in streams
        ]

    if service == "stepfunctions":
        _, body = aws_call(
            account, region, "states",
            target="AWSStepFunctions.ListStateMachines", body={},
        )
        machines = json.loads(body).get("stateMachines", []) if body.startswith("{") else []
        return [
            {
                "name": machine.get("name", ""),
                "kind": "state machine",
                "detail": {"status": machine.get("status", "")},
            }
            for machine in machines
        ]

    if service == "kms":
        _, body = aws_call(account, region, "kms", target="TrentService.ListKeys", body={})
        keys = json.loads(body).get("Keys", []) if body.startswith("{") else []
        _, alias_body = aws_call(
            account, region, "kms", target="TrentService.ListAliases", body={}
        )
        aliases = json.loads(alias_body).get("Aliases", []) if alias_body.startswith("{") else []
        by_key = {}
        for alias in aliases:
            target = alias.get("TargetKeyId")
            if target:
                by_key.setdefault(target, []).append(alias.get("AliasName", ""))
        return [
            {
                "name": key.get("KeyId", ""),
                "kind": "key",
                "detail": {
                    "arn": key.get("KeyArn", ""),
                    "aliases": by_key.get(key.get("KeyId", ""), []),
                },
            }
            for key in keys
        ]

    if service == "acm":
        _, body = aws_call(
            account, region, "acm", target="CertificateManager.ListCertificates", body={}
        )
        listed = json.loads(body).get("CertificateSummaryList", []) if body.startswith("{") else []
        return [
            {
                "name": summary.get("DomainName", ""),
                "kind": "certificate",
                "detail": {"arn": summary.get("CertificateArn", "")},
            }
            for summary in listed
        ]

    if service == "cloudformation":
        _, body = aws_call(
            account, region, "cloudformation", action="ListStacks", version="2010-05-15"
        )
        for stack in xml_members(body, "StackSummaries"):
            status = xml_value(stack, "StackStatus")
            if status == "DELETE_COMPLETE":
                continue
            name = xml_value(stack, "StackName")
            rows.append(
                {
                    "name": name,
                    "kind": "stack",
                    "detail": {"state": status, "id": xml_value(stack, "StackId")},
                }
            )
            _, resources = aws_call(
                account, region, "cloudformation",
                action="ListStackResources",
                params={"StackName": name},
                version="2010-05-15",
            )
            for resource in xml_members(resources, "StackResourceSummaries"):
                if xml_value(resource, "ResourceType") != "AWS::CloudFormation::StackSet":
                    continue
                if xml_value(resource, "ResourceStatus") == "DELETE_COMPLETE":
                    continue
                # PhysicalResourceId is `<set name>:<uuid>`; the name addresses DescribeStackSet.
                set_name = xml_value(resource, "PhysicalResourceId").split(":")[0]
                if set_name and not any(
                    row["kind"] == "stack set" and row["name"] == set_name for row in rows
                ):
                    rows.append({"name": set_name, "kind": "stack set", "detail": {}})
        return rows

    return rows


# Parameters that name the resource an action creates; the emulator records no owner.
OWNER_PARAMS = (
    "Bucket", "QueueName", "TopicArn", "TableName", "UserName", "RoleName",
    "FunctionName", "ParameterName", "SecretId", "StreamName", "logGroupName",
    "stateMachineArn", "Name",
)
# Those whose row name is the last ARN segment.
OWNER_ARN_PARAMS = {"TopicArn", "stateMachineArn", "SecretId"}


def owner_name(params: dict) -> str:
    """The resource name a successful action created/updated, or ""."""
    for key in OWNER_PARAMS:
        value = params.get(key)
        if not isinstance(value, str) or not value.strip():
            continue
        value = value.strip()
        if key in OWNER_ARN_PARAMS and value.startswith("arn:"):
            return value.rsplit(":", 1)[-1]
        return value
    return ""


def _bucket_claim(name: str) -> dict:
    with REGISTRY.lock:
        return dict(REGISTRY.buckets.get(name) or {})


def _bucket_location(account: str, region: str, name: str) -> str:
    """Where a bucket really lives, asked of S3 itself: `GetBucketLocation`, empty meaning us-east-1."""
    status, body = signed_s3(account, region, "GET", "/" + quote(name) + "?location")
    if not 200 <= status < 300:
        return ""
    found = re.search(
        r"<LocationConstraint[^>]*>([^<]+)</LocationConstraint>", body or ""
    )
    return found.group(1).strip() if found else "us-east-1"


def _annotate(
    service: str, account: str, region: str, rows: list[dict]
) -> list[dict]:
    """Attach the region and owner metadata every row carries, locating an unclaimed bucket by asking S3."""
    for row in rows:
        claim = _bucket_claim(row["name"]) if service == "s3" else {}
        entry = OWNERS.get(account, service, row["name"])
        owner = {"account": claim.get("account_id") or account}
        if entry.get("user"):
            owner["user"] = entry["user"]
            owner["at"] = entry.get("at", "")
        row["region"] = claim.get("region") or region
        if service == "s3" and not claim.get("region"):
            row["region"] = _bucket_location(account, region, row["name"]) or row["region"]
        row["owner"] = owner
        row["detail"] = dict(row.get("detail") or {})
    return rows


def browse(service: str, account: str, region: str) -> list[dict]:
    """Rows for one service in one account/region, with region + owner."""
    return _annotate(service, account, region, _browse_region(service, account, region))


def served_regions(account: dict) -> list[str]:
    """The account's enabled regions that the registered emulator serves."""
    known = {node.get("region") for node in NODES if node.get("region")}
    regions = [
        name for name in ACCOUNTS.regions_of(account) if not known or name in known
    ]
    return regions or [DEFAULT_REGION]


def browse_all(service: str, account: str, regions: list[str]) -> list[dict]:
    """Every region at once, one row per resource; S3 rows dedupe by name alone."""
    rows: list[dict] = []
    seen: set[tuple] = set()
    for region in regions:
        for row in browse(service, account, region):
            key = (
                row["kind"],
                row["name"],
                "" if service == "s3" else row.get("region", ""),
            )
            if key in seen:
                continue
            seen.add(key)
            rows.append(row)
    return rows


def identity(account: str, region: str) -> dict:
    status, body = aws_call(
        account, region, "sts", action="GetCallerIdentity", version="2011-06-15"
    )
    if status != 200:
        return {"error": body[:160]}
    return {"arn": xml_value(body, "Arn"), "account": xml_value(body, "Account")}





STARTUP_WAIT_SECONDS = float(os.environ.get("EP_STARTUP_WAIT_SECONDS") or 60)


def _wait_reason(exc: Exception) -> str:
    """One line saying why the store is not ready, without an upstream XML body."""
    if isinstance(exc, StoreNotProvisioned):
        return "the store tables are not provisioned yet"
    if isinstance(exc, DynamoError):
        if exc.code == "ResourceNotFoundException":
            return "the store tables are not provisioned yet"
        return exc.code or "the store did not answer"
    return str(exc).splitlines()[0][:120]


def wait_for_store(deadline_seconds: float | None = None) -> None:
    """A container that starts beside its emulator waits for it, rather than exiting on the first refusal."""
    deadline = time.monotonic() + (
        STARTUP_WAIT_SECONDS if deadline_seconds is None else deadline_seconds
    )
    last = ""
    while True:
        try:
            DB.verify_tables()
            return
        except (OSError, DynamoError, StoreNotProvisioned) as exc:
            if time.monotonic() >= deadline:
                raise
            endpoint = getattr(getattr(DB, "dynamo", None), "endpoint", "") or "the store"
            line = f"control: waiting for {endpoint}: {_wait_reason(exc)}"
            if line != last:
                emit(line)
                last = line
            time.sleep(2)


