#!/usr/bin/env python3
"""Control plane for AWS-compatible emulators: an admin API on :4570 and the gateway on :4571, stock Python only."""

from __future__ import annotations

import base64
import hashlib
import hmac
import html
import http.client
import json
import os
import re
import secrets
import signal
import sys
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlencode, urlsplit

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import console  # noqa: E402  (local module: action catalogue)
import buckets  # noqa: E402  (local module: the console's bucket create)
import signed  # noqa: E402  (local module: the root-signed calls)
import s3extra  # noqa: E402  (local module: S3 Tables / S3 Files listings)
import accesspoints  # noqa: E402  (local module: S3 Control access points)
import ecr_sizes  # noqa: E402  (local module: image sizes from the manifests)
import mail  # noqa: E402  (local module: the one outbound message)
import totp  # noqa: E402  (local module: the RFC 6238 code check)
import traffic  # noqa: E402  (local module: the gateway's bounded request record)
from dynamo import DynamoError  # noqa: E402
from backends import profile  # noqa: E402
from store import Store, StoreNotProvisioned  # noqa: E402

# No database file: control-plane documents live in the emulator's DynamoDB (control/store.py), whose tables Layer 0 creates.
CONTROL_PORT = 4570
GATEWAY_PORT = 4571
# The API bearer token lives in the settings store as a SHA-256 digest (control/api_token.py mints it), never in `.env`.
TOKEN_KEY = "admin_token"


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
    return secrets.compare_digest(
        hashlib.sha256(presented.encode()).hexdigest(), expected
    )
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


REQUIRED_SETTINGS = {
    # The two public addresses must be known; the endpoint falls back to a single-host lab, and the node name to the URL's host.
    "EP_GATEWAY_URL": GATEWAY_URL,
    "EP_CONSOLE_URL": CONSOLE_URL,
}
MISSING_SETTINGS = [name for name, value in REQUIRED_SETTINGS.items() if not value]
if MISSING_SETTINGS:
    sys.exit(
        "control: missing required .env setting(s): " + ", ".join(MISSING_SETTINGS)
    )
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
SPA_ROUTES = {"/", "/resources", "/traffic",
              "/Account", "/credentials", "/settings", "/about"}
# Public login pages: `POST /api/auth/login` mints the session, so this route is the login page.
PUBLIC_SPA_ROUTES = {"/login", "/signin"}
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
    '<link rel="icon" type="image/png" sizes="512x512" href="/favicon-512.png">'
    '<link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png">'
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">'
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">'
    '<meta name="theme-color" content="#0f141a">'
)
SESSION_SECONDS = int(os.environ.get("EP_SESSION_SECONDS", "28800"))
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
        "servicediscovery", "autoscaling", "codebuild", "scheduler", "iot",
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


# One emulator: it comes from the environment, not from a database or discovery.
NODES: list[dict] = [
    {
        "name": NODE_NAME,
        "region": DEFAULT_REGION,
        "endpoint": NODE_URL,
        "static": True,
    }
]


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
            # Regions are opt-in per account, like AWS. us-east-1 is always on.
            "regions": [DEFAULT_REGION],
            # Regions added on first use (see enable_region), so the console can say why they are on.
            "auto_regions": [],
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

    def set_disabled(self, account_id: str, disabled: bool) -> tuple[dict | None, str]:
        """Disable/enable an account, never the last enabled global admin."""
        with self.lock:
            account = self.accounts.get(account_id)
            if account is None:
                return None, "unknown account"
            account["disabled"] = bool(disabled)
            self._put(account)
            return account, ""

    def delete(self, account_id: str) -> dict | None:
        with self.lock:
            account = self.accounts.pop(account_id, None)
            if account is None:
                return None
            self.db.delete("accounts", account_id)
            return account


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
            print("control: re-keyed the credential store by account", flush=True)

    def _save(self, account_id: str, username: str, record: dict) -> None:
        key = self._key(account_id, username)
        self.users[key] = record
        self.db.put("users", key, json.dumps(record))

    def _reload(self) -> dict[str, dict]:
        """Read the whole table again, because the host-side `password.py` may have reset a password."""
        try:
            self.users = self.db.payloads("users")
        except (OSError, DynamoError) as exc:
            print(f"control: could not read users: {exc}", flush=True)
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

    def set_password(self, account_id: str, username: str, password: str) -> None:
        with self.lock:
            user = self.get(account_id, username)
            if user is not None:
                user["password_hash"] = self._hash(password)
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
                print(f"control: could not persist setting {key}: {exc}", flush=True)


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
                print(f"control: could not persist ownership: {exc}", flush=True)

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
USERS = _Lazy(lambda: UserStore(DB))
SETTINGS = _Lazy(lambda: Settings(DB))
OWNERS = _Lazy(lambda: Owners(DB))


def seed_local_admin() -> None:
    """Retired tombstone: a fresh control starts with no accounts, only sign-up."""


# No seed call on purpose: the database may be empty and that is the design.


# IAM provisioning: a 12-digit access key is an account root and needs no verified signature.


def iam_request(account_id: str, action: str, **params) -> tuple[bool, str]:
    node = primary_node()
    if node is None:
        return False, "emulator is not registered"
    form = urlencode({"Action": action, "Version": "2010-05-08", **params}).encode()
    url = urlsplit(node["endpoint"])
    host = f"{url.hostname}:{url.port or 80}"
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    headers = {
        "Host": host,
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": str(len(form)),
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={account_id}/{stamp}/{DEFAULT_REGION}"
            "/iam/aws4_request, SignedHeaders=host, Signature=local"
        ),
    }
    conn = http.client.HTTPConnection(url.hostname, url.port or 80, timeout=10)
    try:
        conn.request("POST", "/", body=form, headers=headers)
        response = conn.getresponse()
        return response.status == 200, response.read().decode(errors="replace")
    except OSError as exc:
        return False, str(exc)
    finally:
        conn.close()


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
        return "no such access key"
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


def delete_account(account: dict) -> None:
    """Remove an account, its IAM principals and its bucket-name claims."""
    account_id = account["account_id"]
    for principal in list(account.get("users", {}).values()):
        name = principal.get("iam_user") or principal.get("username")
        purge_iam_user(account_id, name)
    USERS.delete_account(account_id)
    ACCOUNTS.delete(account_id)
    OWNERS.forget(account_id)
    with REGISTRY.lock:
        for bucket in [
            name
            for name, entry in REGISTRY.buckets.items()
            if entry.get("account") == account_id
        ]:
            REGISTRY.buckets.pop(bucket, None)
        REGISTRY.save()


def primary_node() -> dict | None:
    for node in NODES:
        if node["region"] == DEFAULT_REGION:
            return node
    return NODES[0] if NODES else None


def node_by_region(region: str) -> dict | None:
    for node in NODES:
        if node["region"] == region:
            return node
    return primary_node()


def node_by_name(name: str) -> dict | None:
    for node in NODES:
        if node["name"] == name:
            return node
    return None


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


# control-plane sessions (in memory, write-through to the `sessions` store)
SESSIONS: dict[str, dict] = {}
SESSIONS_LOCK = threading.Lock()
# A correct password that still owes a second factor: short-lived and memory-only.
MFA_PENDING: dict[str, dict] = {}
MFA_PENDING_SECONDS = 300


def session_key(token: str) -> str:
    """The store key for a session token: a digest, never the token itself, so the table cannot be replayed."""
    return hashlib.sha256((token or "").encode()).hexdigest()


def save_sessions() -> None:
    """Persist live sessions so a container restart does not sign everyone out."""
    rows = {
        key: json.dumps(info)
        for key, info in list(SESSIONS.items())
        if isinstance(info, dict)
    }
    try:
        DB.replace_all("sessions", rows)
    except (OSError, DynamoError) as exc:
        print(f"control: could not persist sessions: {exc}", flush=True)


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
                restored += 1
                if digest != key:
                    DB.delete("sessions", key)
            else:
                DB.delete("sessions", key)
    if restored:
        print(f"control: restored {restored} live session(s)", flush=True)


def new_session(
    username: str, account: str, role: str = "root", alias: str = "", via: str = "local"
) -> str:
    token = secrets.token_urlsafe(32)
    with SESSIONS_LOCK:
        SESSIONS[session_key(token)] = {
            "expires": time.time() + SESSION_SECONDS,
            "user": username,
            "account": account,
            "role": role,
            "alias": alias,
            "via": via,
        }
        save_sessions()
    return token


def session_info(token: str) -> dict | None:
    with SESSIONS_LOCK:
        info = SESSIONS.get(session_key(token))
        if info is None:
            return None
        if info["expires"] < time.time():
            SESSIONS.pop(token, None)
            save_sessions()
            return None
        account = ACCOUNTS.by_ref(info.get("account", ""))
        if account and account.get("disabled"):
            SESSIONS.pop(token, None)
            save_sessions()
            return None
        # Sliding expiry: an active session does not time out.
        extended = time.time() + SESSION_SECONDS
        if extended - info["expires"] > 60:
            info["expires"] = extended
            save_sessions()
        return info


def session_ok(token: str) -> bool:
    return session_info(token) is not None


def purge_sessions(account_id: str) -> None:
    """Drop every session bound to an account (used when it is disabled)."""
    with SESSIONS_LOCK:
        for key in [
            key
            for key, info in SESSIONS.items()
            if info.get("account") == account_id
        ]:
            SESSIONS.pop(key, None)
        save_sessions()


def purge_user_sessions(account_id: str, username: str) -> None:
    """Drop one principal's sessions (used when its password is reset)."""
    with SESSIONS_LOCK:
        for key in [
            key
            for key, info in SESSIONS.items()
            if info.get("account") == account_id and info.get("user") == username
        ]:
            SESSIONS.pop(key, None)
        save_sessions()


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
) -> tuple[int, bytes]:
    url = urlsplit(node["endpoint"])
    conn = http.client.HTTPConnection(url.hostname, url.port or 80, timeout=timeout)
    headers = {"Host": f"{url.hostname}:{url.port or 80}"}
    if node.get("token"):
        headers["Authorization"] = f"Bearer {node['token']}"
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


def list_bucket_names(
    node: dict, account: str = "", region: str = ""
) -> tuple[bool, dict[str, str]]:
    """List one account's buckets in one region; ListBuckets is regional, so inventory is a union."""
    region = region or DEFAULT_REGION
    extra = {}
    if account:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
        extra["Authorization"] = (
            f"AWS4-HMAC-SHA256 Credential={account}/{stamp}/{region}"
            "/s3/aws4_request, SignedHeaders=host, Signature=local"
        )
    status, body = node_request(
        node, "GET", "/?x-id=ListBuckets", timeout=10, extra_headers=extra
    )
    if status != 200:
        return False, {}
    found = re.findall(r"<Bucket>.*?<Name>([^<]+)</Name>", body.decode(), re.S)
    return True, {name: region for name in found}


def refresh_registry() -> dict:
    """Rebuild the name registry from every known account's inventory, listed per account."""
    conflicts: list[str] = []
    for account_id, account in list(ACCOUNTS.accounts.items()):
        regions = ACCOUNTS.regions_of(account)
        for node in NODES:
            reachable, names = False, {}
            for region in regions:
                ok, found = list_bucket_names(node, account_id, region)
                reachable = reachable or ok
                names.update(found)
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
    conn = http.client.HTTPConnection(url.hostname, url.port or 80, timeout=120)
    forwarded = {
        key: value
        for key, value in headers.items()
        if key.lower() not in HOP_BY_HOP
    }
    # Keep the client's Host: the SigV4 signature covers it, and rewriting it breaks every signed request.
    forwarded.setdefault("Host", f"{url.hostname}:{url.port or 80}")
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

    def send_header(self, keyword: str, value: str) -> None:
        super().send_header(keyword, HEADER_CONTROL.sub("", str(value)))


class GatewayHandler(SafeHeaders, BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        print(f"gateway: {fmt % args}", flush=True)

    def do_GET(self):
        self._handle()

    do_HEAD = do_GET
    do_PUT = do_GET
    do_POST = do_GET
    do_DELETE = do_GET
    do_PATCH = do_GET
    do_OPTIONS = do_GET

    def _read_body(self) -> bytes:
        if self.headers.get("Expect", "").lower() == "100-continue":
            self.send_response_only(100)
            self.end_headers()
        if "chunked" in self.headers.get("Transfer-Encoding", "").lower():
            chunks = []
            while True:
                line = self.rfile.readline().strip()
                size = int(line.split(b";")[0] or b"0", 16)
                if size == 0:
                    self.rfile.readline()
                    break
                chunks.append(self.rfile.read(size))
                self.rfile.read(2)
            return b"".join(chunks)
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def _send(self, status: int, headers: list, body: bytes) -> None:
        self._response_status = status
        self._response_bytes = len(body)
        self.send_response(status)
        for key, value in headers:
            if key.lower() == "x-amz-request-id":
                self._request_id = value
            if key.lower() in HOP_BY_HOP or key.lower() == "content-length":
                continue
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD" and body:
            self.wfile.write(body)

    def _error(self, status: int, code: str, message: str) -> None:
        body = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            f"<Error><Code>{code}</Code><Message>{html.escape(message)}</Message></Error>"
        ).encode()
        self._send(status, [("Content-Type", "application/xml")], body)

    def _forward(self, node: dict, region: str, body: bytes) -> None:
        try:
            status, headers, payload = proxy(
                node, self.command, self.path, self.headers, body
            )
        except OSError as exc:
            self._error(
                503,
                "ServiceUnavailable",
                f"region {region} is served by {node['name']}, which is "
                f"unreachable: {exc}",
            )
            return
        self._send(status, headers, payload)

    def _registry_error(self, status: int, code: str, message: str, challenge: bool = False) -> None:
        """The OCI error shape a Docker client reads, with the challenge that makes it log in."""
        payload = json.dumps({"errors": [{"code": code, "message": message}]}).encode()
        headers = [("Content-Type", "application/json")]
        if challenge:
            headers.append(("WWW-Authenticate", 'Basic realm="ecr"'))
        self._send(status, headers, payload)

    def _registry_ping(self, body: bytes) -> None:
        """`GET /v2/` names no tenant, so it answers the login challenge and nothing else.

        A Docker client pings before it authenticates, so this is where the password is
        judged: every tenant request below is checked against its own account anyway, but
        a login that always said *succeeded* would hide a wrong password until the push.
        """
        self._traffic_service = "ecr"
        given = registry_credential(self.headers)
        if given and any_registry_password(given):
            self._send(
                200,
                [
                    ("Content-Type", "application/json"),
                    ("Docker-Distribution-API-Version", "registry/2.0"),
                ],
                b"{}",
            )
            return
        self._registry_error(
            401,
            "UNAUTHORIZED",
            "log in with `aws ecr get-login-password` as user AWS",
            challenge=True,
        )

    def _dispatch_registry(self, body: bytes) -> None:
        """Docker Registry v2 at the gateway, so a push is a client call like any other.

        The tenant and region are the first two path segments — the gateway's own host
        carries them as a path, `<account>.dkr.ecr.<region>/<repository>`, so one name and
        one certificate serve every account. The Basic credential `aws ecr
        get-login-password` issues is checked here, then the path and the host are put
        back into the shape the emulator reads.
        """
        self._traffic_service = "ecr"
        named = registry_path_target(self.path)
        if named is None:
            if registry_is_ping(self.path):
                self._registry_ping(body)
                return
            self._registry_error(
                400,
                "UNSUPPORTED",
                "the registry path must start /v2/<account>/<region>/<repository>",
            )
            return
        account, region, path = named
        self._traffic_account = account
        self._traffic_region = region
        owner = ACCOUNTS.accounts.get(account)
        if owner is None:
            self._registry_error(
                403, "DENIED", f"account {account} is not registered here"
            )
            return
        if region not in ACCOUNTS.regions_of(owner):
            if region not in REGION_CHOICES:
                self._registry_error(
                    403, "DENIED", f"region {region} is not enabled for this account"
                )
                return
            ACCOUNTS.enable_region(account, region)
        expected = registry_password(account, region)
        if not expected or registry_credential(self.headers) != expected:
            self._registry_error(
                401,
                "UNAUTHORIZED",
                "log in with `aws ecr get-login-password` as user AWS",
                challenge=True,
            )
            return
        node = node_by_region(region) or primary_node()
        if node is None:
            self._registry_error(503, "UNAVAILABLE", "no emulator is configured")
            return
        # The emulator scopes an unsigned registry request by the tenant in its Host, so
        # name the account the client put in the path.
        host = (self.headers.get("Host", "") or "").split(":")[0].strip()
        forwarded = dict(self.headers.items())
        forwarded["Host"] = f"{account}.dkr.ecr.{region}.{host}"
        try:
            status, headers, payload = proxy(node, self.command, path, forwarded, body)
        except OSError as exc:
            self._registry_error(
                503,
                "UNAVAILABLE",
                f"region {region} is served by {node['name']}, which is unreachable: {exc}",
            )
            return
        # A client follows `Location` verbatim — an upload's next PATCH, a chunk, a manifest —
        # so the tenant has to go back into any path the emulator hands out.
        self._send(status, registry_locations(headers, account, region), payload)

    def _handle(self) -> None:
        """Every request goes through here, so the record is written whatever the outcome."""
        started = time.monotonic()
        self._response_status = 0
        self._response_bytes = 0
        self._request_id = ""
        self._request_body = b""
        self._request_bytes = 0
        self._traffic_service = ""
        self._traffic_account = ""
        self._traffic_region = ""
        self._traffic_bucket = ""
        self._traffic_key = ""
        try:
            self._dispatch()
        finally:
            self._record(started)

    def _record(self, started: float) -> None:
        try:
            TRAFFIC.record(
                method=self.command,
                path=self.path,
                headers=self.headers,
                body=self._request_body,
                service=self._traffic_service,
                account=self._traffic_account,
                region=self._traffic_region,
                status=self._response_status,
                duration_ms=(time.monotonic() - started) * 1000,
                request_bytes=self._request_bytes,
                response_bytes=self._response_bytes,
                bucket=self._traffic_bucket,
                key=self._traffic_key,
                request_id=self._request_id,
            )
        except Exception as exc:  # the inspector must never fail a forwarded request
            print(f"gateway: traffic record failed: {exc}", flush=True)

    def _dispatch(self) -> None:
        body = self._read_body()
        self._request_body = body
        self._request_bytes = len(body)
        if is_registry_path(self.path):
            self._dispatch_registry(body)
            return
        region, service = detect_region_service(self.headers, urlsplit(self.path).query)
        account = request_account(self.headers, urlsplit(self.path).query)
        self._traffic_service = service
        self._traffic_account = account
        self._traffic_region = region

        if account and service not in GLOBAL_SERVICES:
            owner = ACCOUNTS.accounts.get(account)
            if owner is not None and region not in ACCOUNTS.regions_of(owner):
                if region not in REGION_CHOICES:
                    self._error(
                        403,
                        "AccessDenied",
                        f"region {region} is not enabled for this account",
                    )
                    return
                # A region in the catalogue is honoured as enabled on first use; one outside stays refused.
                ACCOUNTS.enable_region(account, region)
                print(
                    f"gateway: enabled {region} for {owner.get('alias', account)} on first use",
                    flush=True,
                )

        if service in GLOBAL_SERVICES:
            node = primary_node()
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            self._forward(node, node["region"], body)
            return
        if service != "s3":
            node = node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            self._forward(node, region, body)
            return

        bucket, key, query, _ = s3_target(self.path, self.headers.get("Host", ""))
        self._traffic_bucket = bucket or ""
        self._traffic_key = key
        if not bucket:
            if not account:
                # ListBuckets is account-scoped, so the emulator's bucket-scoped anonymous gate never sees it.
                self._error(403, "AccessDenied", "no access key to list buckets for")
                return
            node = node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            self._forward(node, region, body)
            return

        params = parse_qs(query, keep_blank_values=True)
        keys = set(params) - {"x-id"}
        request_id = (params.get("x-id") or [""])[0]

        # S3's MFA delete: a version delete and a versioning change need the header, and a plain delete does not.
        if account and bucket_mfa_delete(bucket) == "Enabled":
            guarded = (self.command == "DELETE" and key and "versionId" in params) or (
                self.command == "PUT" and not key and "versioning" in params
            )
            if guarded and not (self.headers.get("x-amz-mfa") or "").strip():
                self._error(403, "AccessDenied", MFA_REQUIRED)
                return
            # No standard tool can put a code on DeleteBucket, so the bucket waits until the flag is off.
            if self.command == "DELETE" and not key and not keys:
                self._error(403, "AccessDenied", MFA_REQUIRED_BUCKET)
                return
        create = (
            self.command == "PUT"
            and not key
            and not keys
            and request_id in ("", "CreateBucket")
        )
        destroy = (
            self.command == "DELETE"
            and not key
            and not keys
            and request_id in ("", "DeleteBucket")
        )

        if create:
            entry = bucket_owner(bucket)
            reserved = entry is None
            if entry is None:
                ok, message, code = reserve_across(bucket, region, account)
                if not ok:
                    self._error(
                        code,
                        "BucketAlreadyExists" if code == 409 else "ServiceUnavailable",
                        message,
                    )
                    return
            elif entry.get("account_id") != account or entry.get("region") != region:
                # Another account's name, or this account's bucket elsewhere: one answer either way.
                self._error(409, "BucketAlreadyExists", bucket_taken(bucket))
                return
            # The owner re-creating in the bucket's own region is forwarded; the reservation stays.
            node = node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            try:
                status, headers, payload = proxy(
                    node, self.command, self.path, self.headers, body
                )
            except OSError as exc:
                if reserved:
                    release_across(bucket)
                self._error(503, "ServiceUnavailable", f"{node['name']} unreachable: {exc}")
                return
            if not 200 <= status < 300 and reserved:
                release_across(bucket)
            self._send(status, headers, payload)
            return

        if destroy:
            entry = bucket_owner(bucket)
            node = node_by_name(entry["node"]) if entry else node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            try:
                status, headers, payload = proxy(
                    node, self.command, self.path, self.headers, body
                )
            except OSError as exc:
                self._error(503, "ServiceUnavailable", f"{node['name']} unreachable: {exc}")
                return
            if 200 <= status < 300:
                release_across(bucket)
            self._send(status, headers, payload)
            return

        entry = bucket_owner(bucket)
        node = node_by_name(entry["node"]) if entry else node_by_region(region)
        if node is None:
            self._error(503, "ServiceUnavailable", "no emulator is configured")
            return
        self._forward(node, region, body)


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
    --bg: #f3f6fc; --panel: #ffffff; --fg: #0b1b3f; --muted: #5a6b8c;
    --border: #d7e0f5; --input: #ffffff; --primary: #ff8a1f;
    --primary-hover: #ef700a; --link: #1b4fd8;
    --error-bg: #fdf3f3; --error-border: #e07979; --error-fg: #8b1a1a;
    --ok-bg: #f1f8f3; --ok-border: #7fb98a; --ok-fg: #1d5b2c;
    color-scheme: light;
  }
  [data-theme="dark"] {
    --bg: #0a1220; --panel: #111c31; --fg: #e8eefb; --muted: #93a4c4;
    --border: #23324f; --input: #0a1220; --primary: #ff8a1f;
    --primary-hover: #ef700a; --link: #6cb6ff;
    --error-bg: #2a1215; --error-border: #6e2b2b; --error-fg: #ff8f8f;
    --ok-bg: #10241a; --ok-border: #2f6b45; --ok-fg: #7fe0a0;
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         background: var(--bg); color: var(--fg);
         font: 15px/1.5 "Open Sans", system-ui, -apple-system, sans-serif; }
  .auth-card { width: 100%; max-width: 25rem; padding: 2.25rem 2rem;
               background: var(--panel); border: 1px solid var(--border);
               border-radius: 8px;
               position: relative; }
  .theme { position: absolute; top: .75rem; right: .75rem; display: inline-flex;
           align-items: center; margin: 0; background: transparent; }
  .theme button { display: inline-flex; align-items: center; justify-content: center;
                  width: 34px; height: 34px; padding: 0; border: none;
                  border-radius: 50%; background: transparent; color: inherit;
                  cursor: pointer; opacity: .85; }
  .theme button:hover { opacity: 1; }
  .theme button span[hidden] { display: none !important; }
  .theme button span { display: inline-flex; align-items: center; }
  .brand { display: flex; align-items: center; justify-content: center; gap: .6rem;
           margin-bottom: 1.75rem; font-weight: 600; letter-spacing: .02em; }
  .brand .logo { height: 3.6rem; width: auto; }
  [data-theme="dark"] .brand .logo { background: #fff; padding: .25rem .5rem;
                                     border-radius: 8px; }
  h1 { font-size: 1.45rem; text-align: center; margin: 0 0 .4rem; font-weight: 600; }
  p.sub { text-align: center; color: var(--muted); margin: 0 0 1.6rem; font-size: .9rem; }
  .field { margin-bottom: 1rem; }
  label { display: block; font-size: .85rem; margin: 0 0 .35rem; }
  label .opt { color: var(--muted); font-weight: normal; }
  input { width: 100%; padding: .3rem .55rem; border-radius: 6px;
          border: 1px solid var(--border); background: var(--input);
          color: var(--fg); font: inherit; font-size: .875rem; }
  input:focus { outline: 2px solid var(--primary); outline-offset: 0;
                border-color: transparent; }
  input::placeholder { color: var(--muted); opacity: .8; }
  button { width: 100%; margin-top: 1rem; padding: .65rem; border: 0;
           border-radius: 8px; background: var(--primary); color: #0b1b3f;
           font: inherit; font-weight: 700; cursor: pointer; }
  button:hover { background: var(--primary-hover); }
  .brand-mark { display: block; height: 4.5rem; width: auto;
                margin: 0 auto 1.25rem; }
  .auth-title { text-align: left; font-size: 1.75rem; line-height: 1.25;
                margin: 0 0 1.6rem; font-weight: 700; }
  .hint { color: var(--muted); font-size: .85rem; margin: -.05rem 0 .5rem; }
  .field-error { display: flex; gap: .4rem; align-items: flex-start;
                 margin: .4rem 0 0; color: #d91515; font-size: .85rem; }
  [data-theme="dark"] .field-error { color: #ff8f8f; }
  .field-error .dot { flex: 0 0 auto; width: 1rem; height: 1rem; border-radius: 50%;
                      background: #d91515; color: #fff; font-size: .7rem;
                      font-weight: 700; display: inline-flex; align-items: center;
                      justify-content: center; }
  /* The reveal control lives inside the field, the way the console's sign-in
     pages show it, so the eye lines up with the input it acts on. */
  .pwd { position: relative; }
  .pwd input { padding-inline-end: 2.1rem; }
  .reveal { position: absolute; top: 50%; inset-inline-end: .3rem;
            transform: translateY(-50%); width: 1.75rem; height: 1.75rem;
            margin: 0; padding: 0; border: 0; border-radius: 6px;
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
               width: 100%; padding: .6rem .75rem; border: 1px solid var(--link);
               border-radius: 8px; color: var(--link); text-decoration: none;
               font-weight: 600; text-align: center; line-height: 1.25; }
  .secondary:hover { background: rgba(9, 114, 211, .08); }
  .divider { display: flex; align-items: center; gap: .75rem; margin: 1.4rem 0;
             color: var(--muted); font-size: .8rem; }
  .divider::before, .divider::after { content: ""; flex: 1; height: 1px;
                                      background: var(--border); }
  .error { background: var(--error-bg); border: 1px solid var(--error-border);
           color: var(--error-fg); padding: .6rem .75rem; border-radius: 6px;
           font-size: .85rem; margin-bottom: 1rem; }
  .ok { background: var(--ok-bg); border: 1px solid var(--ok-border);
        color: var(--ok-fg); padding: .6rem .75rem; border-radius: 6px;
        font-size: .85rem; margin-bottom: 1rem; }
  .links { margin-top: 1.4rem; text-align: center; font-size: .85rem;
           color: var(--muted); }
  .links a { color: var(--link); text-decoration: none; }
  .links a:hover { text-decoration: underline; }
  pre.code { margin: .55rem 0 0; padding: .55rem .7rem; border-radius: 6px;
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
    "iam", "s3", "dynamodb", "sqs", "sns", "lambda", "logs",
    "secretsmanager", "ssm", "kinesis", "stepfunctions", "ecr",
]


# resource browser: a 12-digit access key is an account root, so no secret is held.


def aws_call(
    account: str,
    region: str,
    service: str,
    action: str = "",
    target: str = "",
    params: dict | None = None,
    version: str = "2010-05-08",
    body: dict | None = None,
) -> tuple[int, str]:
    node = primary_node()
    if node is None:
        return 0, "emulator is not registered"
    url = urlsplit(node["endpoint"])
    host = f"{url.hostname}:{url.port or 80}"
    now_utc = datetime.now(timezone.utc)
    stamp = now_utc.strftime("%Y%m%d")
    headers = {
        "Host": host,
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={account}/{stamp}/{region}/{service}"
            "/aws4_request, SignedHeaders=host, Signature=local"
        ),
        "x-amz-date": now_utc.strftime("%Y%m%dT%H%M%SZ"),
    }
    if target:
        data = json.dumps(body or {}).encode()
        headers["X-Amz-Target"] = target
        headers["Content-Type"] = "application/x-amz-json-1.0"
    else:
        data = urlencode(
            {"Action": action, "Version": version, **(params or {})}
        ).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    headers["Content-Length"] = str(len(data))
    conn = http.client.HTTPConnection(url.hostname, url.port or 80, timeout=10)
    try:
        conn.request("POST", "/", body=data, headers=headers)
        response = conn.getresponse()
        return response.status, response.read().decode(errors="replace")
    except OSError as exc:
        return 0, str(exc)
    finally:
        conn.close()


def signed_rest(
    service: str,
    account: str,
    region: str,
    method: str,
    path: str,
    body="",
    extra_headers: dict | None = None,
) -> tuple[int, str]:
    """A generic REST call (S3, Lambda, API Gateway, ...) as the account root, signed in `signed.py`."""
    node = primary_node()
    if node is None:
        return 0, "emulator is not registered"
    return signed.request(
        node["endpoint"], service, account, region, method, path, body, extra_headers
    )


def signed_rest_raw(
    service: str,
    account: str,
    region: str,
    method: str,
    path: str,
    body=b"",
    extra_headers: dict | None = None,
) -> tuple[int, dict, bytes]:
    """The same call, answering headers and bytes — for an object download."""
    node = primary_node()
    if node is None:
        return 0, {}, b"emulator is not registered"
    return signed.request_bytes(
        node["endpoint"], service, account, region, method, path, body, extra_headers
    )


def signed_s3(
    account: str,
    region: str,
    method: str,
    path: str,
    body: str = "",
    extra_headers: dict | None = None,
) -> tuple[int, str]:
    """Path-style S3 call signed as the account root, so no secret is held."""
    return signed_rest("s3", account, region, method, path, body, extra_headers)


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
    if parts[0] in ("s3", "iam", "ecr"):
        return True
    return len(parts) == 2 and parts[1] in ("home", "create")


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
        return rows

    if service == "dynamodb":
        _, body = aws_call(
            account, region, "dynamodb",
            target="DynamoDB_20120810.ListTables", body={},
        )
        tables = json.loads(body).get("TableNames", []) if body.startswith("{") else []
        return [{"name": name, "kind": "table", "detail": {}} for name in tables]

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

    if service == "sqs":
        _, body = aws_call(
            account, region, "sqs", action="ListQueues", version="2012-11-05"
        )
        return [
            {"name": url.rstrip("/").rsplit("/", 1)[-1], "kind": "queue", "detail": {"url": url}}
            for url in xml_all(body, "QueueUrl")
        ]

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
        return [
            {
                "name": fn.get("FunctionName", ""),
                "kind": "function",
                "detail": {
                    "runtime": fn.get("Runtime", ""),
                    "memory": fn.get("MemorySize", ""),
                    "modified": fn.get("LastModified", ""),
                },
            }
            for fn in functions
        ]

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
                "detail": {"changed": secret.get("LastChangedDate", "")},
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
        return [{"name": name, "kind": "stream", "detail": {}} for name in streams]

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


class ControlHandler(SafeHeaders, BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        print(f"control: {fmt % args}", flush=True)

    def _json(self, status: int, payload, cookie: str = "") -> None:
        body = json.dumps(payload, indent=2).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _page(self, body: str, status: int = 200) -> None:
        payload = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        # These pages carry a form and change with every build, so they are never cached.
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def _bytes(
        self,
        payload: bytes,
        content_type: str,
        status: int = 200,
        filename: str = "",
    ) -> None:
        """One object's bytes, as an attachment when `filename` is given."""
        self.send_response(status)
        self.send_header("Content-Type", content_type or "application/octet-stream")
        self.send_header("Content-Length", str(len(payload)))
        if filename:
            self.send_header(
                "Content-Disposition",
                "attachment; filename*=UTF-8''" + quote(filename, safe=""),
            )
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def _spa(self) -> None:
        payload = spa_index()
        if payload is None:
            return self._page(
                "<!doctype html><meta charset=utf-8><title>Emuplane</title>"
                "<body style='font:15px system-ui;padding:2rem;background:#0f1b2d;color:#e6edf7'>"
                "<h1>Console not built</h1><p>Run <code>npm install &amp;&amp; npm run build</code>"
                " in <code>web/</code>, then restart this container.</p>"
                "<p>The server-rendered pages are still at <a style='color:#7cc4ff' href='/classic'>/classic</a>.</p>",
                503,
            )
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def _asset(self, url_path: str) -> None:
        found = static_asset(url_path)
        if found is None:
            return self._json(404, {"error": "asset not found"})
        payload, content_type = found
        # Hashed build output is immutable; the brand files keep their name and revalidate.
        brand = url_path in ICON_ASSETS or url_path.startswith("/backends/")
        cache = (
            "public, max-age=86400"
            if brand or url_path == "/emuplane.png"
            else "public, max-age=31536000, immutable"
        )
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(payload)

    def _cookies(self) -> dict[str, str]:
        cookies = {}
        for part in self.headers.get("Cookie", "").split(";"):
            key, _, value = part.strip().partition("=")
            if key:
                cookies[key] = value
        return cookies

    def _session_token(self) -> str:
        for part in self.headers.get("Cookie", "").split(";"):
            key, _, value = part.strip().partition("=")
            if key == "emuplane_session":
                return value
        return ""

    def _authenticated(self) -> bool:
        token = self._session_token()
        if token and session_ok(token):
            return True
        header = self.headers.get("Authorization", "")
        if not header.lower().startswith("bearer "):
            return False
        return bearer_ok(header[7:].strip())

    def _require_admin(self) -> bool:
        if self._authenticated():
            return True
        self._json(401, {"error": "authentication required"})
        return False

    def _caller(self) -> dict:
        """The signed-in principal, or {} for a bearer-token caller."""
        return session_info(self._session_token()) or {}

    @staticmethod
    def _platform(info: dict) -> bool:
        """Cross-tenant access belongs to the deployment's bearer token, never to a login."""
        return not info

    def _can_touch(self, info: dict, account: str) -> bool:
        return self._platform(info) or account == info.get("account")

    @staticmethod
    def _api_path(path: str) -> str:
        prefix = f"/api/{API_VERSION}"
        if path.startswith(prefix):
            return "/api" + path[len(prefix) :]
        return path

    def _redirect(self, location: str) -> None:
        self.send_response(302)
        self.send_header("Location", location)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _logout(self) -> None:
        token = self._session_token()
        if token:
            with SESSIONS_LOCK:
                SESSIONS.pop(session_key(token), None)
                save_sessions()
        self.send_response(302)
        self.send_header("Location", "/login")
        self.send_header(
            "Set-Cookie",
            "emuplane_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
        )
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _auth_login(self) -> None:
        """JSON sign-in for the console's own screens, minting the same session cookie as before."""
        payload = self._body()
        mode = str(payload.get("mode") or "root").strip().lower()
        password = str(payload.get("password") or "")
        if mode not in {"root", "iam"}:
            return self._json(400, {"error": "user type must be root or iam"})
        if not password:
            return self._json(400, {"error": "Enter your password."})

        if mode == "root":
            identifier = str(payload.get("email") or "").strip()
            if not identifier:
                return self._json(
                    400, {"error": "Enter the email address for the account."}
                )
            user = USERS.find_by_email(identifier)
            if user is None:
                # An account provisioned without an address signs in by its account name.
                account = ACCOUNTS.by_ref(identifier)
                if account is not None:
                    user = USERS.get(account["account_id"], "root")
            if user is None:
                time.sleep(0.4)
                return self._json(
                    401, {"error": "That email address and password do not match."}
                )
            account_id = user.get("account_id", "")
            username = user["username"]
        else:
            reference = str(payload.get("account") or "").strip()
            username = str(payload.get("username") or "").strip()
            if not reference or not username:
                return self._json(
                    400, {"error": "Enter the account and the IAM username."}
                )
            account = ACCOUNTS.by_ref(reference)
            user = USERS.get(account["account_id"], username) if account else None
            if account is None or user is None:
                time.sleep(0.4)
                return self._json(
                    401, {"error": "That account, username and password do not match."}
                )
            account_id = account["account_id"]

        record = USERS.verify(account_id, username, password)
        if record is None:
            time.sleep(0.4)
            return self._json(401, {"error": "That password does not match."})
        account = ACCOUNTS.by_ref(record["account_id"])
        principal = ((account or {}).get("users") or {}).get(ACCOUNTS._key(username))
        if account is not None and principal is None:
            # The account was cached before this principal existed; read the table once more.
            ACCOUNTS._load()
            account = ACCOUNTS.by_ref(record["account_id"])
            principal = ((account or {}).get("users") or {}).get(ACCOUNTS._key(username))
        if account is None or principal is None:
            return self._json(
                500, {"error": "This user has no account record; sign up again."}
            )
        if account.get("disabled"):
            return self._json(403, {"error": "This account is disabled."})
        if principal.get("role") == "root" and not account.get(
            "root_credentials_enabled", True
        ):
            return self._json(
                403, {"error": "Root credentials for this account are disabled."}
            )
        if principal.get("mfa_enabled"):
            # The password is right; the second factor is a separate, short-lived step.
            mfa_token = secrets.token_urlsafe(24)
            MFA_PENDING[mfa_token] = {
                "user": username,
                "account": account["account_id"],
                "role": principal["role"],
                "alias": account["alias"],
                "expires": time.time() + MFA_PENDING_SECONDS,
            }
            return self._json(
                200,
                {
                    "ok": True,
                    "mfa_required": True,
                    "mfa_token": mfa_token,
                    "user": username,
                    "account": account["account_id"],
                    "alias": account["alias"],
                    "role": principal["role"],
                },
            )

        token = new_session(
            username, account["account_id"], principal["role"], account["alias"]
        )
        answer = {
            "ok": True,
            "mfa_required": False,
            "user": username,
            "account": account["account_id"],
            "alias": account["alias"],
            "role": principal["role"],
        }
        if payload.get("multi"):
            # Opt-in: only ever returned on request, so the browser can switch back without a password.
            answer["token"] = token
        self._json(
            200,
            answer,
            cookie=(
                f"emuplane_session={token}; Path=/; Max-Age={SESSION_SECONDS}; "
                "HttpOnly; SameSite=Lax"
            ),
        )

    def _auth_mfa(self) -> None:
        """Finish a sign-in that owes a code: verify the TOTP and mint the session."""
        payload = self._body()
        token = str(payload.get("mfa_token") or payload.get("token") or "").strip()
        code = str(payload.get("code") or "").strip()
        pending = MFA_PENDING.get(token)
        if pending is None or pending.get("expires", 0) <= time.time():
            MFA_PENDING.pop(token, None)
            return self._json(
                400, {"error": "This sign-in request expired. Sign in again."}
            )
        account = ACCOUNTS.by_ref(pending["account"])
        principal = ((account or {}).get("users") or {}).get(
            ACCOUNTS._key(pending["user"])
        )
        if principal is None or not principal.get("mfa_enabled"):
            MFA_PENDING.pop(token, None)
            return self._json(400, {"error": "MFA is not enabled for this user."})
        if not totp.matches(principal.get("mfa_secret", ""), code):
            return self._json(
                401, {"error": "That code is not valid. Try the next one."}
            )
        MFA_PENDING.pop(token, None)
        session = new_session(
            pending["user"], account["account_id"], principal["role"], account["alias"]
        )
        self._json(
            200,
            {
                "ok": True,
                "mfa_required": False,
                "user": pending["user"],
                "account": account["account_id"],
                "alias": account["alias"],
                "role": principal["role"],
            },
            cookie=(
                f"emuplane_session={session}; Path=/; Max-Age={SESSION_SECONDS}; "
                "HttpOnly; SameSite=Lax"
            ),
        )

    def _auth_switch(self) -> None:
        """Adopt an identity the browser holds a live session token for; a dead one is refused."""
        payload = self._body()
        token = str(payload.get("token") or "").strip()
        info = session_info(token) if token else None
        if info is None:
            return self._json(401, {"error": "that identity is no longer signed in"})
        return self._json(
            200,
            {
                "ok": True,
                "user": info.get("user"),
                "account": info.get("account"),
                "alias": info.get("alias"),
                "role": info.get("role"),
            },
            cookie=(
                f"emuplane_session={token}; Path=/; Max-Age={SESSION_SECONDS}; "
                "HttpOnly; SameSite=Lax"
            ),
        )

    def _signup(self) -> None:
        """Create an account and sign in; the first one becomes the platform owner."""
        if not SETTINGS.get("signup_enabled", True):
            return self._page(
                self._signup_page({"form": "Sign-up is disabled on this lab."}), 403
            )
        form = self._form()
        account_name = (form.get("account") or "").strip()
        email = (form.get("email") or "").strip()
        password = form.get("password") or ""
        confirm = form.get("confirm") or ""
        errors: dict[str, str] = {}
        if not account_name:
            errors["account"] = "An account name is required."
        elif not re.fullmatch(r"[A-Za-z0-9._-]{3,32}", account_name):
            errors["account"] = (
                "An account name is 3-32 characters: letters, digits, dot, dash "
                "or underscore."
            )
        elif ACCOUNTS.alias_taken(account_name):
            errors["account"] = (
                "An account with that name already exists. Choose another account "
                "name."
            )
        if not email:
            errors["email"] = "An email address is required."
        elif not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            errors["email"] = "That email address does not look right."
        elif USERS.all_by_email(email):
            errors["email"] = (
                "That email address already belongs to a principal. One address, one "
                "sign-in."
            )
        if len(password) < 8:
            errors["password"] = "Password must be at least 8 characters."
        elif password != confirm:
            errors["confirm"] = "The passwords do not match."
        if errors:
            return self._page(self._signup_page(errors, email, account_name), 400)

        account, principal = ACCOUNTS.create("root", account_name)
        USERS.create(
            "root",
            email,
            password,
            account["account_id"],
            principal.get("role", "root"),
        )
        session = new_session(
            principal["username"],
            account["account_id"],
            principal["role"],
            account["alias"],
        )
        self.send_response(302)
        self.send_header("Location", "/")
        self.send_header(
            "Set-Cookie",
            f"emuplane_session={session}; Path=/; Max-Age={SESSION_SECONDS}; "
            "HttpOnly; SameSite=Lax",
        )
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _auth_layout(
        self, title: str, body: str, logo: bool | None = None
    ) -> str:
        """The shell every server-rendered auth page sits in; `logo` defaults to on for /reset."""
        if logo is None:
            logo = urlsplit(self.path).path == "/reset"
        mark = (
            '<img class="brand-mark" src="/emuplane.png" alt="Emuplane" '
            'width="72" height="72">'
            if logo
            else ""
        )
        return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} · Emuplane</title>{ICON_LINKS}<style>{AUTH_STYLE}</style>
</head><body><main class="auth-card">
<div class="theme" id="theme-toggle">
  <button type="button" aria-label="Toggle colour theme" title="Toggle colour theme">
    <span class="icon-sun">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <circle cx="12" cy="12" r="4"></circle>
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path>
      </svg>
    </span>
    <span class="icon-moon">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="2" stroke-linecap="round"
           stroke-linejoin="round">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"></path>
      </svg>
    </span>
  </button>
</div>
{mark}
{body}</main><script>{AUTH_THEME_SCRIPT}</script><script>{AUTH_REVEAL_SCRIPT}</script></body></html>"""

    def _signup_page(
        self,
        errors: dict[str, str] | None = None,
        email: str = "",
        account: str = "",
    ) -> str:
        """Step one: the address that identifies the root, and the account's name."""
        errors = errors or {}

        def problem(field: str) -> str:
            message = errors.get(field, "")
            if not message:
                return ""
            return (
                '<p class="field-error"><span class="dot" aria-hidden="true">!</span>'
                f"{html.escape(message)}</p>"
            )

        reveal = reveal_control

        notice = errors.get("form", "")
        notice_html = f'<div class="error">{html.escape(notice)}</div>' if notice else ""
        return self._auth_layout(
            "Create account",
            f"""
    <h1 class="auth-title">Create your account</h1>
    {notice_html}
    <form method="post" action="/signup">
      <div class="field">
        <label for="email">Email address</label>
        <input id="email" name="email" type="email" value="{html.escape(email)}"
               placeholder="username@example.com" autocomplete="email" required autofocus>
        {problem("email")}
      </div>
      <div class="field">
        <label for="account">Account name</label>
        <p class="hint">The name of your AWS account. You sign in as its root user
          with the email address above.</p>
        <input id="account" name="account" value="{html.escape(account)}"
               placeholder="my-account" required>
        {problem("account")}
      </div>
      <div class="field">
        <label for="password">Password</label>
        <p class="hint">At least 8 characters.</p>
        <div class="pwd">
          <input id="password" name="password" type="password"
                 autocomplete="new-password" required>
          {reveal("password")}
        </div>
        {problem("password")}
      </div>
      <div class="field">
        <label for="confirm">Confirm password</label>
        <p class="hint">The same password again.</p>
        <div class="pwd">
          <input id="confirm" name="confirm" type="password"
                 autocomplete="new-password" required>
          {reveal("confirm")}
        </div>
        {problem("confirm")}
      </div>
      <div class="actions">
        <button type="submit">Create Account</button>
        <span class="or">OR</span>
        <a class="secondary" href="/login">Sign in to an existing account</a>
      </div>
    </form>
""",
        )

    def _forgot_page(self, sent: bool = False, problem: str = "") -> str:
        """Ask for the address: we send the link when a relay is configured."""
        minutes = RESET_SECONDS // 60
        notice = f'<div class="error">{html.escape(problem)}</div>' if problem else ""
        if sent:
            return self._auth_layout(
                "Reset password",
                f"""
    <h1 class="auth-title">Check your mail</h1>
    <div class="ok">If that address belongs to an account, a reset link is on its
      way. It expires in {minutes} minutes and works once.</div>
    <p class="hint">Nothing arrived? An administrator can mint a link instead
      with <code>./scripts/reset-link.sh &lt;username&gt;</code>.</p>
    <div class="actions">
      <a class="secondary" href="/login">Back to sign in</a>
    </div>
""",
            )

        if not mail.configured():
            return self._auth_layout(
                "Reset password",
                """
    <h1 class="auth-title">Reset your password</h1>
    <p class="hint">This server has no mail relay configured, so a reset link
      cannot be emailed. Ask an administrator: they mint a single-use link that
      opens <code>/reset</code>, where you choose the password yourself. It
      expires after 30 minutes and stops working once used.</p>
    <div class="field">
      <label>If you can still sign in</label>
      <p class="hint">Change the password yourself under Settings &rarr; Account.
        It asks for the current password first.</p>
    </div>
    <div class="field">
      <label>If you are the platform owner</label>
      <p class="hint">Mint a link from the host, in the service directory:</p>
      <pre class="code">./scripts/reset-link.sh &lt;username&gt;</pre>
    </div>
    <div class="actions">
      <a class="secondary" href="/login">Back to sign in</a>
    </div>
""",
            )

        return self._auth_layout(
            "Reset password",
            f"""
    <h1 class="auth-title">Reset your password</h1>
    <p class="hint">Enter the address on the account and we will email a link.
      It expires in {minutes} minutes and can be used once.</p>
    {notice}
    <form method="post" action="/forgot">
      <div class="field">
        <label for="email">Email address</label>
        <input id="email" name="email" type="email"
               placeholder="username@example.com" autocomplete="email"
               required autofocus>
      </div>
      <div class="actions">
        <button type="submit">Send reset link</button>
        <a class="secondary" href="/login">Sign in</a>
      </div>
    </form>
""",
        )

    def _forgot_submit(self) -> None:
        """Mail a reset link. The answer is identical whether or not it exists."""
        form = self._form()
        email = (form.get("email") or "").strip()
        if not mail.configured():
            return self._page(
                self._forgot_page(
                    problem="No mail relay is configured on this server."
                ),
                400,
            )
        if not email:
            return self._page(
                self._forgot_page(problem="An email address is required."), 400
            )
        matches = USERS.all_by_email(email)
        if len(matches) > 1:
            # Two principals on one address is a store written before addresses had to be unique.
            print(
                f"control: {len(matches)} principals share an address; no reset mailed",
                flush=True,
            )
        user = matches[0] if len(matches) == 1 else None
        if user is not None:
            token = mint_reset(user["username"], user.get("account_id", ""))
            link = f"{CONSOLE_URL}/reset?token={token}"
            body = (
                f"A password reset was requested for {user['username']} "
                f"at {CONSOLE_URL}.\n\n"
                "Open this link to choose a new password. It is single use and "
                f"expires in {RESET_SECONDS // 60} minutes:\n\n"
                f"{link}\n\n"
                "If you did not ask for this, ignore this message - your "
                "password has not changed.\n"
            )
            try:
                mail.send(
                    user.get("email") or email,
                    "Reset your Emuplane password",
                    body,
                    html_body=reset_email_html(
                        link, user["username"], RESET_SECONDS // 60
                    ),
                    logo=brand_logo_path(),
                )
            except mail.MailError as exc:
                print(f"control: could not send a reset mail: {exc}", flush=True)
                return self._page(
                    self._forgot_page(
                        problem="The mail relay refused the message. Ask an "
                        "administrator for a reset link."
                    ),
                    502,
                )
        return self._page(self._forgot_page(sent=True))

    def _reset_page(
        self, token: str = "", errors: dict[str, str] | None = None
    ) -> str:
        """The page a reset link opens: choose a new password."""
        errors = errors or {}
        if not token:
            token = (parse_qs(urlsplit(self.path).query).get("token") or [""])[0]
        notice = errors.get("form", "")
        notice_html = f'<div class="error">{html.escape(notice)}</div>' if notice else ""
        record = read_reset(token) if token else None
        if record is None:
            return self._auth_layout(
                "Reset password",
                f"""
    <h1 class="auth-title">Reset your password</h1>
    {notice_html or '<div class="error">This reset link is not valid any more. Ask an administrator for a new one.</div>'}
    <div class="actions">
      <a class="secondary" href="/login">Back to sign in</a>
    </div>
""",
            )

        def problem(field: str) -> str:
            message = errors.get(field, "")
            if not message:
                return ""
            return (
                '<p class="field-error"><span class="dot" aria-hidden="true">!</span>'
                f"{html.escape(message)}</p>"
            )

        return self._auth_layout(
            "Choose a password",
            f"""
    <h1 class="auth-title">Choose a password</h1>
    <p class="hint">Setting a new password for
      <strong>{html.escape(record.get("user", ""))}</strong>.</p>
    {notice_html}
    <form method="post" action="/reset">
      <input type="hidden" name="token" value="{html.escape(token)}">
      <div class="field">
        <label for="password">New password</label>
        <p class="hint">At least 8 characters.</p>
        <div class="pwd">
          <input id="password" name="password" type="password"
                 autocomplete="new-password" required autofocus>
          {reveal_control("password")}
        </div>
        {problem("password")}
      </div>
      <div class="field">
        <label for="confirm">Confirm password</label>
        <div class="pwd">
          <input id="confirm" name="confirm" type="password"
                 autocomplete="new-password" required>
          {reveal_control("confirm")}
        </div>
        {problem("confirm")}
      </div>
      <div class="actions">
        <button type="submit">Set password</button>
      </div>
    </form>
""",
        )

    def _read_body(self) -> bytes:
        """The request body as bytes — a file upload is not JSON."""
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def _body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        try:
            return json.loads(self.rfile.read(length))
        except json.JSONDecodeError:
            return {}

    def _form(self) -> dict:
        """The request body as a flat form dict (last value wins)."""
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        raw = self.rfile.read(length).decode()
        return {key: values[0] for key, values in parse_qs(raw).items()}

    def _traffic(self) -> None:
        """The gateway's record, newest first. A session sees its own account; the token sees all."""
        params = parse_qs(urlsplit(self.path).query)

        def number(name: str) -> int | None:
            raw = (params.get(name) or [""])[0].strip()
            if not raw:
                return None
            try:
                return int(raw)
            except ValueError:
                return None

        info = self._caller()
        entries, latest = TRAFFIC.page(
            since=number("since"),
            before=number("before"),
            limit=number("limit") or 100,
            service=(params.get("service") or [""])[0].strip(),
            status=(params.get("status") or [""])[0].strip(),
            account="" if self._platform(info) else info.get("account", ""),
        )
        self._json(
            200,
            {
                "entries": entries,
                "latest": latest,
                "capacity": TRAFFIC.capacity,
                "buffered": len(TRAFFIC),
            },
        )

    def _route_get(self):
        path = urlsplit(self.path).path
        if path == "/health":
            # Public and unauthenticated: liveness only; counts and mode are in /api/meta.
            return self._json(200, {"status": "ok"})
        if path == "/readyz":
            # Readiness: the process is up, but is the emulator it fronts answering?
            reachable = store_reachable()
            node = primary_node() or {}
            return self._json(
                200 if reachable else 503,
                {
                    "status": "ready" if reachable else "degraded",
                    "emulator": {
                        "reachable": reachable,
                        "endpoint": node.get("endpoint", ""),
                        "checked_at": health_snapshot().get("checked_at", ""),
                    },
                },
            )
        if path == "/signup":
            return self._page(self._signup_page())
        if path == "/forgot":
            return self._page(self._forgot_page())
        if path == "/reset":
            token = (parse_qs(urlsplit(self.path).query).get("token") or [""])[0]
            live = bool(token) and read_reset(token) is not None
            return self._page(self._reset_page(), 200 if live else 400)
        if path in ("/accounts", "/onboarding"):
            # Retired console pages. The account view is Billing and Cost Management > Account now.
            return self._redirect("/Account")
        if path == "/favorites":
            # Favourites as a page is gone; it pins services on All services.
            return self._redirect("/services")
        if path in PUBLIC_SPA_ROUTES:
            return self._spa()
        if path in SPA_ROUTES or path.startswith("/resources/") or is_console_route(path):
            if not self._authenticated():
                return self._redirect("/login?next=" + quote(path))
            return self._spa()
        if path.startswith("/assets/"):
            return self._asset(path)
        if path == "/emuplane.png" or path.startswith("/backends/"):
            # Public brand marks: the sign-in pages carry Emuplane's, the console the backend's.
            return self._asset(path)
        if path in ICON_ASSETS:
            return self._asset(path)
        if path == "/logout":
            return self._logout()
        if path.startswith("/api"):
            if not self._authenticated():
                return self._json(401, {"error": "authentication required"})
            path = self._api_path(path)
        elif not self._authenticated():
            return self._redirect("/login?next=" + quote(path))

        if path == "/api/mfa":
            return self._mfa_status()
        if path == "/api/traffic":
            return self._traffic()
        if path == "/api/accounts/me":
            info = session_info(self._session_token()) or {}
            account = ACCOUNTS.by_ref(info.get("account", "")) if info else None
            record = USERS.get(info.get("account", ""), info.get("user", "")) if info else None
            return self._json(
                200,
                {
                    **{
                        key: info.get(key)
                        for key in ("user", "account", "alias", "role", "expires")
                    },
                    "name": (account or {}).get("name", ""),
                    "email": (record or {}).get("email") or "",
                },
            )
        if path == "/api/credentials":
            info = session_info(self._session_token()) or {}
            account_obj = ACCOUNTS.by_ref(info.get("account", ""))
            principal = ((account_obj or {}).get("users") or {}).get(
                info.get("user", "")
            )
            if account_obj is None or principal is None:
                return self._json(
                    400, {"error": "sign in as an account principal first"}
                )
            return self._json(
                200,
                {
                    "account": account_obj["account_id"],
                    "user": principal["username"],
                    "iam_user": principal.get("iam_user") or principal["username"],
                    "max_keys": MAX_ACCESS_KEYS,
                    "keys": public_keys(principal),
                },
            )
        if path == "/api/counts":
            if not store_reachable():
                return self._json(503, emulator_down())
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(403, {"error": "account is not in this tenancy"})
            if region not in ACCOUNTS.regions_of(target):
                return self._json(403, {"error": "region is not enabled"})
            counts = {
                service: len(browse(service, target["account_id"], region))
                for service in console.CATALOGUE
            }
            return self._json(
                200,
                {"account": target["account_id"], "region": region, "counts": counts},
            )
        if path == "/api/s3/bucket-head":
            # HeadBucket: the page asks where this bucket really is before it reads anything.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            result = buckets.head_bucket(
                bucket,
                lambda method, target_path: signed_rest_raw(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            return self._json(
                200 if result.get("ok") else 502,
                # `region` is the bucket's own answer; the page's requested region is echoed separately.
                dict(result, account=target["account_id"], requested_region=region),
            )
        if path in (
            "/api/s3/bucket-documents",
            "/api/s3/object",
            "/api/s3/object-download",
            "/api/s3/object-meta",
            "/api/s3/object-acl",
            "/api/s3/object-annotation",
        ):
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            key = (params.get("key") or [""])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            if path.endswith("bucket-documents"):
                result = buckets.read_documents(
                    bucket,
                    lambda method, target_path: signed_rest(
                        "s3", target["account_id"], region, method, target_path
                    ),
                )
                return self._json(
                    200 if result.get("ok") else 404,
                    dict(result, account=target["account_id"], region=region),
                )
            if not key:
                return self._json(400, {"error": "a key is required"})
            if path.endswith("object-meta"):
                # The reads beside an object: tag set, annotations and the two Object Lock states.
                result = buckets.read_object_meta(
                    bucket,
                    key,
                    lambda method, target_path: signed_rest(
                        "s3", target["account_id"], region, method, target_path
                    ),
                )
                return self._json(
                    200, dict(result, account=target["account_id"], region=region)
                )
            if path.endswith("object-annotation"):
                # GetObjectAnnotation: one annotation's own content.
                annotation = (params.get("name") or [""])[0].strip()
                if not annotation:
                    return self._json(400, {"error": "an annotation name is required"})
                result = buckets.read_annotation(
                    bucket,
                    key,
                    annotation,
                    lambda method, target_path: signed_rest(
                        "s3", target["account_id"], region, method, target_path
                    ),
                )
                return self._json(
                    200 if result.get("ok") else 404,
                    dict(result, account=target["account_id"], region=region),
                )
            if path.endswith("object-acl"):
                # GetObjectAcl: the owner and the grants, for an object (or one version of it).
                result = buckets.read_acl(
                    bucket,
                    key,
                    lambda method, target_path: signed_rest(
                        "s3", target["account_id"], region, method, target_path
                    ),
                    (params.get("version_id") or [""])[0],
                )
                return self._json(
                    200 if result.get("ok") else 404,
                    dict(result, account=target["account_id"], region=region),
                )
            if path.endswith("object-download"):
                # The object as a file, for everything the console does not show as text.
                version_id = (params.get("version_id") or [""])[0]
                target_path = "/" + quote(bucket) + "/" + quote(key, safe="/")
                if version_id:
                    target_path += "?versionId=" + quote(version_id, safe="")
                status, headers, data = signed_rest_raw(
                    "s3",
                    target["account_id"],
                    region,
                    "GET",
                    target_path,
                )
                if not 200 <= status < 300:
                    return self._json(
                        status if status in (403, 404) else 502,
                        {"error": data.decode(errors="replace")[:300]},
                    )
                return self._bytes(
                    data,
                    safe_content_type(headers.get("content-type", "")),
                    filename=key.rsplit("/", 1)[-1],
                )
            result = buckets.read_object(
                bucket,
                key,
                lambda method, target_path: signed_rest_raw(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            return self._json(
                200 if result.get("ok") else 404,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/bucket-settings":
            # The create page's "copy settings from an existing bucket".
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket name is required"})
            result = buckets.read_settings(
                bucket,
                lambda method, target_path: signed_rest(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            settings = result.get("settings") or {}
            if settings.get("mfa_delete"):
                settings["mfa_delete_source"] = "endpoint"
            else:
                # This endpoint takes MfaDelete and never returns it, so the claim holds the flag the gateway enforces.
                settings["mfa_delete"] = bucket_mfa_delete(bucket) or "Disabled"
                settings["mfa_delete_source"] = "control"
            return self._json(
                200, dict(result, account=target["account_id"], region=region)
            )
        if path == "/api/s3/objects":
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            prefix = (params.get("prefix") or [""])[0]
            token = (params.get("continuation_token") or [""])[0]
            asked_keys = (params.get("max_keys") or ["1000"])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(403, {"error": "account is not in this tenancy"})
            if region not in ACCOUNTS.regions_of(target):
                return self._json(403, {"error": "region is not enabled"})
            if not bucket:
                return self._json(400, {"error": "bucket is required"})
            # A bucket is read in its own region; saying which saves the caller a 301 round trip.
            claim = _bucket_claim(bucket)
            if claim.get("region") and claim["region"] != region:
                return self._json(
                    301,
                    {
                        "error": (
                            f"bucket {bucket} is in {claim['region']}, not {region}"
                        ),
                        "bucket": bucket,
                        "region": claim["region"],
                    },
                )
            # A page is what ListObjectsV2 answers with at most 1000 keys, so the caller asks for one and gets the token for the next.
            limit = min(1000, max(1, int(asked_keys))) if asked_keys.isdigit() else 1000
            query = f"/{quote(bucket)}?list-type=2&delimiter=%2F&max-keys={limit}"
            if prefix:
                query += "&prefix=" + quote(prefix)
            if token:
                query += "&continuation-token=" + quote(token, safe="")
            status, body = signed_s3(account, region, "GET", query)
            if status != 200:
                return self._json(
                    status if status >= 400 else 502, {"error": body[:200]}
                )
            # A delimiter makes the listing one level deep: common prefixes are the folders, contents are the files.
            folders = [
                {
                    "key": xml_value(block, "Prefix"),
                    "size": "",
                    "modified": "",
                    "storage": "",
                }
                for block in re.findall(r"<CommonPrefixes>(.*?)</CommonPrefixes>", body, re.S)
            ]
            objects = folders + [
                {
                    "key": xml_value(block, "Key"),
                    "size": xml_value(block, "Size"),
                    "modified": xml_value(block, "LastModified"),
                    "storage": xml_value(block, "StorageClass"),
                }
                for block in re.findall(r"<Contents>(.*?)</Contents>", body, re.S)
            ]
            # Create folder leaves a zero-byte object keyed exactly as the prefix; S3's own browser hides that marker.
            if prefix.endswith("/"):
                objects = [row for row in objects if row["key"] != prefix]
            truncated = xml_value(body, "IsTruncated").strip().lower() == "true"
            next_token = (
                xml_value(body, "NextContinuationToken").strip() if truncated else ""
            )
            return self._json(
                200,
                {
                    "account": target["account_id"],
                    "region": region,
                    "bucket": bucket,
                    "prefix": prefix,
                    "objects": objects,
                    "truncated": truncated,
                    "next_token": next_token,
                },
            )
        if path in ("/api/s3/versions", "/api/s3/uploads", "/api/s3/upload-parts"):
            # The two listings a bucket page reads beside the current objects.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            prefix = (params.get("prefix") or [""])[0]
            key = (params.get("key") or [""])[0]
            upload_id = (params.get("upload_id") or [""])[0]
            # A listing is one page; these are how the next one is asked for.
            key_marker = (params.get("key_marker") or [""])[0]
            version_id_marker = (params.get("version_id_marker") or [""])[0]
            upload_id_marker = (params.get("upload_id_marker") or [""])[0]
            part_number_marker = (params.get("part_number_marker") or [""])[0]
            max_keys = (params.get("max_keys") or [""])[0]
            max_uploads = (params.get("max_uploads") or [""])[0]
            max_parts = (params.get("max_parts") or [""])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "bucket is required"})
            call = lambda method, target_path: signed_rest(  # noqa: E731
                "s3", target["account_id"], region, method, target_path
            )
            if path.endswith("versions"):
                result = buckets.list_versions(
                    bucket, call, prefix, key_marker, version_id_marker, max_keys
                )
            elif path.endswith("uploads"):
                result = buckets.list_uploads(
                    bucket, call, prefix, key_marker, upload_id_marker, max_uploads
                )
            else:
                if not key or not upload_id:
                    return self._json(
                        400, {"error": "a key and an upload id are required"}
                    )
                result = buckets.list_parts(
                    bucket, key, upload_id, call, part_number_marker, max_parts
                )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path in ("/api/s3/table-buckets", "/api/s3/file-systems"):
            # S3's other tabs are other APIs; the console asks them directly.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            section = (
                "table-buckets" if path.endswith("table-buckets") else "file-systems"
            )
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = s3extra.list_items(
                section,
                lambda service, method, target_path: signed_rest(
                    service, target["account_id"], region, method, target_path
                ),
            )
            return self._json(
                200 if result.get("ok") else 502,
                dict(
                    result,
                    account=target["account_id"],
                    region=region,
                    service=section,
                ),
            )
        if path == "/api/s3/access-points":
            # Access points are S3 Control, each section read from the region that serves it.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            section = (params.get("section") or ["general"])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if section not in accesspoints.SECTIONS:
                return self._json(
                    400, {"error": f"unknown access point section: {section}"}
                )
            result = accesspoints.listing(
                section, region, s3control(target["account_id"], region), bucket
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(
                    result,
                    account=target["account_id"],
                    section=section,
                ),
            )
        if path == "/api/s3/access-point-policy":
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            section = (params.get("section") or ["general"])[0]
            name = (params.get("name") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            rest = s3control(target["account_id"], region)
            # An MRAP's policy is its own resource, read from the region that manages MRAPs; Object Lambda keeps its own path.
            if section == "multi-region":
                result = accesspoints.read_multi_region_policy(name, rest)
            elif section == "object-lambda":
                result = accesspoints.read_object_lambda_policy(region, name, rest)
            else:
                result = accesspoints.read_policy(region, name, rest)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region, section=section),
            )
        if path == "/api/s3/access-point-detail":
            # One access point read from the resources that own it, per its kind.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            section = (params.get("section") or ["general"])[0]
            name = (params.get("name") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.detail(
                section, region, name, s3control(target["account_id"], region)
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(result, account=target["account_id"], section=section),
            )
        if path == "/api/browse":
            if not store_reachable():
                return self._json(503, emulator_down())
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0].strip()
            service = (params.get("service") or ["iam"])[0]
            info = self._caller()
            if service not in BROWSE_SERVICES:
                return self._json(400, {"error": "unknown service"})
            if not account:
                return self._json(400, {"error": "account is required"})
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            every = region.lower() in {"all", "*", "any"}
            regions = served_regions(target)
            if not every and region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            resources = (
                browse_all(service, account, regions)
                if every
                else browse(service, account, region)
            )
            return self._json(
                200,
                {
                    "account": target["account_id"],
                    "region": "all" if every else region,
                    "regions": regions,
                    "service": service,
                    "identity": identity(account, region if not every else regions[0]),
                    "resources": resources,
                },
            )
        if path == "/api/settings":
            return self._json(
                200,
                {
                },
            )
        if path == "/api/meta":
            info = self._caller()
            platform = self._platform(info)
            operator = next(iter(ACCOUNTS.accounts.values()), {})
            # Token clients have no session; present them as the operator.
            display = info or {
                "user": "token",
                "role": "platform-admin",
                "account": operator.get("account_id", ""),
                "alias": "token",
            }
            health = health_snapshot()
            version = next(
                (node.get("version") for node in health.get("nodes", {}).values()
                 if node.get("version")),
                "",
            )
            current = ACCOUNTS.by_ref(info.get("account", "")) if info else None
            enabled = list(ACCOUNTS.regions_of(current)) if current else []
            if not enabled:
                enabled = [DEFAULT_REGION]
            backend = backend_profile()
            auto_regions = sorted((current or {}).get("auto_regions") or [])
            visible = [
                account
                for account in ACCOUNTS.accounts.values()
                if platform or account["account_id"] == info.get("account")
            ]
            return self._json(
                200,
                {
                    "product": "Emuplane",
                    "version": product_version(),
                    "backend": backend.title,
                    "backend_id": backend.id,
                    "backend_logo": backend.logo,
                    "api_version": API_VERSION,
                    "recent_limit": RECENT_LIMIT,
                    "emulator_version": version or "unknown",
                    "me": {
                        key: display.get(key)
                        for key in ("user", "account", "alias", "role")
                    },
                    "accounts": [
                        {
                            "account_id": account["account_id"],
                            "alias": account["alias"],
                            "name": account.get("name") or "",
                            "users": len(account["users"]),
                            "regions": ACCOUNTS.regions_of(account),
                            "global_admin": bool(account.get("global_admin")),
                            "default_admin": bool(account.get("default_admin")),
                            "disabled": bool(account.get("disabled")),
                        }
                        for account in visible
                    ],
                    # One global tenancy per identity: the same account ID works in every region.
                    "regions": enabled,
                    "auto_regions": auto_regions,
                    "all_regions": list(REGION_CHOICES),
                    "platform_admin": platform,
                    "default_admin": bool(current and current.get("default_admin")),
                    "other_global_admins": sum(
                        1
                        for account in ACCOUNTS.accounts.values()
                        if account.get("global_admin")
                        and not account.get("disabled")
                        and account["account_id"]
                        != (current or {}).get("account_id")
                    ),
                    "total_accounts": len(ACCOUNTS.accounts),
                    "global_admins": sum(
                        1
                        for account in ACCOUNTS.accounts.values()
                        if account.get("global_admin")
                    ),
                    "gateway": GATEWAY_URL,
                    "console": CONSOLE_URL,
                    "uptime_seconds": int(time.time() - STARTED_AT),
                },
            )
        if path == "/api/actions":
            return self._json(
                200,
                {
                    "services": console.public_catalogue(),
                    "groups": [
                        {"label": label, "services": sorted(members)}
                        for label, members in SERVICE_GROUPS
                    ],
                },
            )
        if path == "/api/users":
            info = self._caller()
            return self._json(
                200,
                [
                    {
                        "account_id": account["account_id"],
                        "alias": account["alias"],
                        "name": account.get("name") or "",
                        "regions": ACCOUNTS.regions_of(account),
                        "global_admin": bool(account.get("global_admin")),
                        "default_admin": bool(account.get("default_admin")),
                        "disabled": bool(account.get("disabled")),
                        "users": [
                            {
                                "username": user["username"],
                                "role": user.get("role"),
                                "access_key_id": user.get("access_key_id"),
                            }
                            for user in account["users"].values()
                        ],
                    }
                    for account in ACCOUNTS.accounts.values()
                    if self._can_touch(info, account["account_id"])
                ],
            )
        if path == "/api/nodes":
            return self._json(
                200,
                [
                    dict(
                        node,
                        health=health_snapshot()["nodes"].get(node["name"], {}),
                    )
                    for node in NODES
                ],
            )
        if path == "/api/services":
            return self._json(200, health_snapshot().get("services", {}))
        if path == "/api/buckets":
            return self._json(200, current_buckets())
        if path == "/api/s3":
            return self._json(
                200,
                {"buckets": current_buckets(), "nodes": REGISTRY.node_snapshot()},
            )
        if path in ("/classic", "/classic/", "/index.html"):
            return self._page(self._dashboard())
        if path in ("/classic/services", "/classic/services/"):
            return self._page(self._services_page())
        if path in ("/classic/s3", "/classic/s3/"):
            return self._page(self._s3_page())
        if path in ("/classic/users", "/classic/users/", "/users", "/users/"):
            return self._page(self._users_page())
        if path in ("/classic/resources", "/classic/resources/"):
            return self._page(self._resources_page())
        if path in ("/services", "/services/"):
            return self._redirect("/resources")
        if path in ("/s3", "/s3/"):
            return self._redirect("/resources/s3")
        self._json(404, {"error": "not found"})

    def _reset_submit(self) -> None:
        """Set the password a reset link was issued for, then burn the link."""
        form = self._form()
        token = (form.get("token") or "").strip()
        password = form.get("password") or ""
        confirm = form.get("confirm") or ""
        if not token:
            return self._page(
                self._reset_page(errors={"form": "The link is incomplete."}), 400
            )
        if len(password) < 8:
            return self._page(
                self._reset_page(
                    token,
                    {"password": "Password must be at least 8 characters."},
                ),
                400,
            )
        if password != confirm:
            return self._page(
                self._reset_page(token, {"confirm": "The passwords do not match."}),
                400,
            )
        # Read, validate, then burn: a rejected attempt must not spend the link.
        record = read_reset(token)
        if record is None:
            return self._page(
                self._reset_page(
                    errors={"form": "That reset link has expired or was already used."}
                ),
                400,
            )
        user = USERS.get(record.get("account", ""), record.get("user", ""))
        if user is None:
            return self._page(
                self._reset_page(errors={"form": "That account no longer exists."}),
                400,
            )
        if USERS.matches(record.get("account", ""), user["username"], password):
            return self._page(
                self._reset_page(
                    token,
                    {
                        "password": "That is already the password on this account. "
                        "Choose a different one."
                    },
                ),
                400,
            )
        consume_reset(token)
        USERS.set_password(record.get("account", ""), user["username"], password)
        purge_user_sessions(record.get("account", ""), user["username"])
        self.send_response(302)
        self.send_header("Location", "/login?reset=1")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _principal(self, name: str, hint: str = "") -> tuple[str, dict] | None:
        """`(account, record)` for a principal name: the caller's account, a hint, or the only match."""
        info = self._caller()
        accounts = []
        if hint:
            account = ACCOUNTS.by_ref(hint)
            if account is not None:
                accounts = [account]
        elif info.get("account"):
            account = ACCOUNTS.by_ref(info["account"])
            if account is not None:
                accounts = [account]
        else:
            accounts = [
                account
                for account in ACCOUNTS.accounts.values()
                if ACCOUNTS._key(name) in (account.get("users") or {})
            ]
        for account in accounts:
            record = USERS.get(account["account_id"], name)
            if record is not None:
                return account["account_id"], record
        return None

    def _issue_reset_link(self, username: str) -> None:
        """Mint a one-time reset link (platform admin only); the store keeps only its digest."""
        found = self._principal(username)
        if found is None:
            return self._json(
                404, {"error": "unknown user, or the name needs an account"}
            )
        _account, record = found
        if record is None:
            return self._json(404, {"error": "unknown user"})
        account_id = record.get("account_id", "")
        if not self._can_touch(self._caller(), account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        token = mint_reset(record["username"], account_id)
        base = CONSOLE_URL or ""
        return self._json(
            200,
            {
                "user": record["username"],
                "account": account_id,
                "expires_in": RESET_SECONDS,
                "link": f"{base}/reset?token={token}",
            },
        )

    def _reset_user_password(self, username: str) -> None:
        """Set a new password for a principal who cannot sign in, dropping its sessions."""
        payload = self._body()
        password = str(payload.get("password") or "")
        if len(password) < 8:
            return self._json(
                400, {"error": "the new password must be at least 8 characters"}
            )
        found = self._principal(username, str(payload.get("account") or "").strip())
        if found is None:
            return self._json(
                404, {"error": "unknown user, or the name needs an account"}
            )
        account_id, record = found
        if not self._can_touch(self._caller(), account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        if USERS.matches(account_id, record["username"], password):
            return self._json(
                400, {"error": "that is already the password on this account"}
            )
        USERS.set_password(account_id, record["username"], password)
        purge_user_sessions(account_id, record["username"])
        return self._json(
            200,
            {
                "user": record["username"],
                "account": account_id,
                "sessions_revoked": True,
            },
        )

    def _delete_user(self, username: str) -> None:
        """Delete one IAM principal: its emulator identity, keys and console record."""
        params = parse_qs(urlsplit(self.path).query)
        hint = (params.get("account") or [""])[0].strip()
        info = self._caller()
        account = ACCOUNTS.by_ref(hint) if hint else None
        if account is None and info.get("account"):
            account = ACCOUNTS.by_ref(info["account"])
        if account is None:
            return self._json(404, {"error": "unknown account"})
        account_id = account["account_id"]
        if not self._can_touch(info, account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        principal = (account.get("users") or {}).get(ACCOUNTS._key(username))
        record = USERS.get(account_id, username)
        role = (principal or record or {}).get("role")
        name = (principal or record or {}).get("username") or username
        if role == "root" or name == "root":
            return self._json(400, {"error": "the account root cannot be deleted"})
        if info and info.get("user") == name:
            return self._json(
                400, {"error": "you cannot delete the principal you are signed in to"}
            )
        ok, _ = iam_request(account_id, "GetUser", UserName=name)
        if principal is None and record is None and not ok:
            return self._json(404, {"error": "unknown user"})
        if principal is None:
            principal = {"username": name, "iam_user": name}
        problem = delete_principal(account, principal)
        if problem:
            return self._json(502, {"error": problem})
        return self._json(200, {"deleted": name, "account": account_id})

    def _signed_in_principal(self):
        """The caller's account and principal, or an answer already sent for a bearer caller."""
        info = self._caller()
        account = ACCOUNTS.by_ref(info.get("account", "")) if info else None
        principal = (
            ((account or {}).get("users") or {}).get(
                ACCOUNTS._key(info.get("user", ""))
            )
            if info
            else None
        )
        if account is None or principal is None:
            self._json(400, {"error": "sign in to manage your own MFA device"})
            return None, None, None
        return info, account, principal

    def _mfa_device(self) -> None:
        """Mint a fresh virtual device; a new name each time, so an old one never blocks it."""
        self._body()  # drain an empty POST body so keep-alive does not read it as a new request
        _info, account, principal = self._signed_in_principal()
        if account is None:
            return
        if principal.get("role") == "root":
            return self._json(
                400, {"error": "the account root has no IAM MFA device"}
            )
        name = f"{principal['username']}-mfa-{secrets.token_hex(3)}"
        ok, body = iam_request(
            account["account_id"], "CreateVirtualMFADevice", VirtualMFADeviceName=name
        )
        if not ok:
            return self._json(
                502, {"error": f"CreateVirtualMFADevice failed: {body[:120]}"}
            )
        serial = re.search(r"<SerialNumber>([^<]+)</SerialNumber>", body)
        if not serial:
            return self._json(502, {"error": "the emulator returned no MFA serial"})
        # A valid RFC 4648 base32 secret, which is what an authenticator expects. The
        # emulator's own seed is a UUID, not base32, so it is not used here.
        seed = base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")
        return self._json(
            200, {"ok": True, "serial": serial.group(1), "seed": seed}
        )

    def _mfa_enrol(self) -> None:
        """Verify a code for the pending seed, enable the device, and remember the seed."""
        _info, account, principal = self._signed_in_principal()
        if account is None:
            return
        payload = self._body()
        serial = str(payload.get("serial") or "").strip()
        seed = str(payload.get("seed") or "").strip()
        code = str(payload.get("code") or "").strip()
        if not serial or not seed:
            return self._json(
                400, {"error": "the device serial and its seed are required"}
            )
        account_id = account["account_id"]
        _, unassigned = iam_request(
            account_id, "ListVirtualMFADevices", AssignmentStatus="Unassigned"
        )
        if serial not in unassigned:
            return self._json(
                400, {"error": "that device is not an unassigned device in this account"}
            )
        if not totp.matches(seed, code):
            iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=serial)
            return self._json(
                400, {"error": "that code did not match the device; add it again"}
            )
        ok, body = iam_request(
            account_id,
            "EnableMFADevice",
            UserName=principal["username"],
            SerialNumber=serial,
            AuthenticationCode1=code,
            AuthenticationCode2=code,
        )
        if not ok:
            iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=serial)
            return self._json(502, {"error": f"EnableMFADevice failed: {body[:120]}"})
        ACCOUNTS.set_mfa(account_id, principal["username"], serial, seed)
        return self._json(200, {"ok": True, "serial": serial})

    def _mfa_status(self) -> None:
        """The signed-in principal's MFA state, plus every virtual device in the account."""
        _info, account, principal = self._signed_in_principal()
        if account is None:
            return
        _, body = iam_request(
            account["account_id"], "ListVirtualMFADevices", AssignmentStatus="Any"
        )
        devices = []
        for member in xml_members(body, "VirtualMFADevices"):
            user = xml_value(member, "UserName")
            devices.append(
                {
                    "serial": xml_value(member, "SerialNumber"),
                    "user": user,
                    "enabled": bool(user),
                }
            )
        return self._json(
            200,
            {
                "enabled": bool(principal.get("mfa_enabled")),
                "serial": principal.get("mfa_serial", ""),
                "devices": devices,
            },
        )

    def _mfa_remove(self) -> None:
        """Remove the caller's device, or an unassigned one left behind."""
        _info, account, principal = self._signed_in_principal()
        if account is None:
            return
        params = parse_qs(urlsplit(self.path).query)
        serial = (params.get("serial") or [""])[0].strip()
        own = principal.get("mfa_serial") or ""
        if not serial:
            serial = own
        if not serial:
            return self._json(404, {"error": "no MFA device to remove"})
        account_id = account["account_id"]
        if serial == own:
            iam_request(
                account_id,
                "DeactivateMFADevice",
                UserName=principal["username"],
                SerialNumber=serial,
            )
            iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=serial)
            ACCOUNTS.clear_mfa(account_id, principal["username"])
            return self._json(200, {"ok": True, "removed": serial})
        _, unassigned = iam_request(
            account_id, "ListVirtualMFADevices", AssignmentStatus="Unassigned"
        )
        if serial in unassigned:
            iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=serial)
            return self._json(200, {"ok": True, "removed": serial})
        return self._json(
            403, {"error": "that MFA device belongs to another user"}
        )

    def _update_me(self) -> None:
        """Let a signed-in principal change its own name, email and password."""
        info = session_info(self._session_token())
        if not info:
            return self._json(400, {"error": "sign in to change your own account"})
        payload = self._body()
        account = ACCOUNTS.by_ref(info.get("account", "")) or {}
        username = info.get("user", "")
        if not account or username not in (account.get("users") or {}):
            return self._json(400, {"error": "this session has no local account"})
        name = payload.get("name")
        email = payload.get("email")
        current = str(payload.get("current_password") or "")
        new = str(payload.get("new_password") or "")
        if new:
            if len(new) < 8:
                return self._json(
                    400, {"error": "the new password must be at least 8 characters"}
                )
            if USERS.verify(account["account_id"], username, current) is None:
                return self._json(
                    403, {"error": "the current password is not correct"}
                )
        if email is not None:
            email = str(email).strip()
            if email and not looks_like_email(email):
                return self._json(
                    400, {"error": "that email address does not look right"}
                )
            if email and USERS.email_taken(account["account_id"], username, email):
                return self._json(
                    409, {"error": "that email address already belongs to a principal"}
                )
            USERS.update_email(account["account_id"], username, email)
        if name is not None:
            ACCOUNTS.set_name(account["account_id"], str(name).strip())
        if new:
            USERS.set_password(account["account_id"], username, new)
        updated = ACCOUNTS.by_ref(account["account_id"]) or {}
        record = USERS.get(account["account_id"], username) or {}
        return self._json(
            200,
            {
                "user": username,
                "account": account["account_id"],
                "name": updated.get("name", ""),
                "email": record.get("email") or "",
            },
        )

    def _route_post(self):
        path = urlsplit(self.path).path
        if path == "/signup":
            return self._signup()
        if path == "/forgot":
            return self._forgot_submit()
        if path == "/reset":
            return self._reset_submit()
        if path.startswith("/api"):
            path = self._api_path(path)
        if path == "/api/auth/login":
            return self._auth_login()
        if path == "/api/auth/switch":
            return self._auth_switch()
        if path == "/api/auth/mfa":
            return self._auth_mfa()
        if path == "/api/auth/remember":
            # Multi-session opt-in: hand this session's own token back so the browser can switch to it.
            token = self._session_token()
            info = session_info(token) if token else None
            if info is None:
                return self._json(401, {"error": "sign in first"})
            return self._json(
                200,
                {
                    "token": token,
                    "user": info.get("user"),
                    "alias": info.get("alias"),
                    "account": info.get("account"),
                    "role": info.get("role"),
                },
            )
        if path == "/api/me":
            return self._update_me()
        if not self._require_admin():
            return
        if path == "/api/users":
            payload = self._body()
            info = self._caller()
            username = str(payload.get("username") or "").strip()
            password = str(payload.get("password") or "")
            role = str(payload.get("role") or "iam").strip().lower()
            email = str(payload.get("email") or "").strip()
            target = ACCOUNTS.by_ref(str(payload.get("account") or info.get("account") or ""))
            if role != "iam":
                # One root per account, as in AWS: the rest are IAM users.
                return self._json(400, {"error": "a user added here is an IAM user"})
            if not re.fullmatch(r"[A-Za-z0-9._-]{3,32}", username):
                return self._json(
                    400,
                    {
                        "error": "a username is required: 3-32 letters, digits, "
                        "dot, dash or underscore"
                    },
                )
            if len(password) < 8:
                return self._json(
                    400, {"error": "the password must be at least 8 characters"}
                )
            if target is None or not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "you can only add users to your own account"}
                )
            if USERS.exists(target["account_id"], username):
                return self._json(409, {"error": "that username is already taken"})
            if email and USERS.email_taken(target["account_id"], username, email):
                return self._json(
                    409, {"error": "that email address already belongs to a principal"}
                )
            principal = ACCOUNTS.add_principal(target["account_id"], username, role)
            if principal is None:
                return self._json(409, {"error": "that username is already taken"})
            USERS.create(username, email, password, target["account_id"], role)
            problem = ensure_iam_user(target, principal)
            if problem:
                ACCOUNTS.remove_principal(target["account_id"], username)
                USERS.delete(target["account_id"], username)
                return self._json(502, {"error": problem})
            return self._json(
                200,
                {
                    "user": username,
                    "role": role,
                    "account": target["account_id"],
                    "alias": target["alias"],
                },
            )
        reset = re.fullmatch(r"/api/users/([^/]+)/password", path)
        if reset:
            return self._reset_user_password(unquote(reset.group(1)))
        reset_link = re.fullmatch(r"/api/users/([^/]+)/reset-link", path)
        if reset_link:
            return self._issue_reset_link(unquote(reset_link.group(1)))
        if path == "/api/mfa/device":
            return self._mfa_device()
        if path == "/api/mfa/enrol":
            return self._mfa_enrol()
        if path == "/api/credentials":
            payload = self._body()
            info = session_info(self._session_token()) or {}
            account_obj = ACCOUNTS.by_ref(info.get("account", ""))
            principal = ((account_obj or {}).get("users") or {}).get(
                info.get("user", "")
            )
            if account_obj is None or principal is None:
                return self._json(
                    400, {"error": "sign in as an account principal first"}
                )
            action = str(payload.get("action", "rotate")).strip().lower()
            key: dict | None = None
            if action == "delete":
                key_id = str(payload.get("access_key_id", "")).strip()
                if not key_id:
                    return self._json(400, {"error": "access_key_id is required"})
                problem = delete_access_key(
                    account_obj, principal, key_id
                )
            elif action == "create":
                name = str(payload.get("name", "")).strip()
                if not re.fullmatch(r"[A-Za-z0-9._ -]{1,32}", name):
                    return self._json(
                        400,
                        {
                            "error": "a key name is required: 1-32 letters, "
                            "digits, dot, dash, underscore or space"
                        },
                    )
                key, problem = create_access_key(account_obj, principal, name)
            elif action == "rotate":
                key, problem = rotate_credentials(
                    account_obj["account_id"], principal["username"]
                )
            else:
                return self._json(400, {"error": f"unknown action: {action}"})
            if problem:
                return self._json(502, {"error": problem})
            return self._json(
                200,
                {
                    "account": account_obj["account_id"],
                    "user": principal["username"],
                    "max_keys": MAX_ACCESS_KEYS,
                    "keys": public_keys(principal),
                    # The secret is only ever handed back when a key is created.
                    "key": key,
                    "aws_access_key_id": (key or {}).get("access_key_id"),
                    "aws_secret_access_key": (key or {}).get("secret_access_key"),
                    "region": DEFAULT_REGION,
                    "regions": ACCOUNTS.regions_of(account_obj),
                },
            )
        if path == "/api/s3/object":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.put_object(
                bucket,
                key,
                str(payload.get("body") or ""),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-tags":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.write_object_tags(
                bucket,
                key,
                payload.get("tags"),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-annotation":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key or not name:
                return self._json(
                    400, {"error": "a bucket, a key and an annotation name are required"}
                )
            call = lambda method, target_path, body, headers=None: signed_rest(  # noqa: E731
                "s3", target["account_id"], region, method, target_path, body, headers
            )
            if payload.get("remove"):
                result = buckets.clear_annotation(bucket, key, name, call)
            else:
                result = buckets.write_annotation(
                    bucket, key, name, str(payload.get("body") or ""), call
                )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-retention":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.write_retention(
                bucket,
                key,
                payload.get("mode"),
                payload.get("until"),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-legal-hold":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.write_legal_hold(
                bucket,
                key,
                payload.get("status"),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/multipart-create":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.create_multipart(
                bucket,
                key,
                str(payload.get("content_type") or ""),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/multipart-part":
            # The body is the part itself; the upload id and part number travel in the query.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            key = (params.get("key") or [""])[0]
            upload_id = (params.get("upload_id") or [""])[0]
            part_number = (params.get("part_number") or ["0"])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key or not upload_id:
                return self._json(
                    400, {"error": "a bucket, a key and an upload id are required"}
                )
            try:
                number = int(part_number)
            except ValueError:
                return self._json(400, {"error": "the part number must be a number"})
            result = buckets.upload_part(
                bucket,
                key,
                upload_id,
                number,
                self._read_body(),
                lambda method, target_path, body: signed_rest_raw(
                    "s3", target["account_id"], region, method, target_path, body
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path in ("/api/s3/multipart-complete", "/api/s3/multipart-abort"):
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            upload_id = str(payload.get("upload_id") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key or not upload_id:
                return self._json(
                    400, {"error": "a bucket, a key and an upload id are required"}
                )
            def call(method, target_path, body, headers=None):
                return signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                )
            if path.endswith("complete"):
                result = buckets.complete_multipart(
                    bucket, key, upload_id, payload.get("parts"), call
                )
            else:
                result = buckets.abort_multipart(bucket, key, upload_id, call)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-upload":
            # The body is the object itself, not base64 in JSON; the browser's file type is passed through.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            key = (params.get("key") or [""])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            # Read the body first: an early return would leave the file in the socket.
            data = self._read_body()
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            if len(data) > MAX_UPLOAD_BYTES:
                return self._json(
                    413,
                    {
                        "error": (
                            f"that file is {len(data)} bytes; this console uploads up to "
                            f"{MAX_UPLOAD_BYTES} in one request"
                        )
                    },
                )
            result = buckets.put_object(
                bucket,
                key,
                data,
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
                content_type=safe_content_type(self.headers.get("Content-Type", "")),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region, bucket=bucket),
            )
        if path == "/api/s3/object-copy":
            # CopyObject is a PUT to the destination, so the call is signed where the destination lives.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "").strip()
            destination = str(payload.get("destination") or "").strip()
            destination_key = str(payload.get("destination_key") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket or not key or not destination:
                return self._json(
                    400, {"error": "a source bucket and key, and a destination bucket, are required"}
                )
            destination_key = destination_key or key
            where = buckets.head_bucket(
                destination,
                lambda method, target_path: signed_rest_raw(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            if not where.get("ok"):
                return self._json(502, {"error": where.get("error", "could not place the destination")})
            if not where.get("exists"):
                return self._json(
                    400, {"error": f"BucketNotFound: {destination} does not exist"}
                )
            destination_region = where.get("region") or region
            result = buckets.copy_object(
                bucket,
                key,
                destination,
                destination_key,
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3",
                    target["account_id"],
                    destination_region,
                    method,
                    target_path,
                    body,
                    headers,
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(
                    result,
                    account=target["account_id"],
                    region=destination_region,
                ),
            )
        if path == "/api/s3/object-version-delete":
            # DeleteObject with a versionId: one version goes, the rest of the key stays.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            version_id = str(payload.get("version_id") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket or not key or not version_id:
                return self._json(
                    400, {"error": "a bucket, a key and a version id are required"}
                )
            result = buckets.delete_version(
                bucket,
                key,
                version_id,
                lambda method, target_path: signed_rest(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-rewrite":
            # Storage class and per-object encryption are a CopyObject onto the object itself.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "").strip()
            storage_class = str(payload.get("storage_class") or "").strip()
            encryption = str(payload.get("encryption") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            if not storage_class and not encryption:
                return self._json(400, {"error": "nothing to change"})
            if storage_class and storage_class not in STORAGE_CLASSES:
                return self._json(400, {"error": f"unknown storage class: {storage_class}"})
            if encryption and encryption not in buckets.ENCRYPTION:
                return self._json(400, {"error": f"unknown encryption: {encryption}"})
            headers = {
                "x-amz-copy-source": f"/{quote(bucket, safe='')}/{quote(key, safe='')}",
            }
            if storage_class:
                headers["x-amz-storage-class"] = storage_class
            if encryption:
                headers["x-amz-server-side-encryption"] = encryption
            status, body = signed_rest(
                "s3",
                target["account_id"],
                region,
                "PUT",
                f"/{quote(bucket, safe='')}/{quote(key, safe='')}",
                "",
                headers,
            )
            if not 200 <= status < 300:
                return self._json(400, {"error": s3_error(body, status)})
            return self._json(
                200,
                {
                    "ok": True,
                    "status": status,
                    "bucket": bucket,
                    "key": key,
                    "storage_class": storage_class,
                    "encryption": encryption,
                    "account": target["account_id"],
                    "region": region,
                },
            )
        if path == "/api/s3/object-acl":
            # PutObjectAcl with a canned grant; a bucket that disables ACLs refuses it, and says so.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "").strip()
            canned = str(payload.get("canned_acl") or "").strip()
            version_id = str(payload.get("version_id") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            if canned not in OBJECT_ACLS:
                return self._json(400, {"error": f"unknown canned ACL: {canned}"})
            status, body = signed_rest(
                "s3",
                target["account_id"],
                region,
                "PUT",
                f"/{quote(bucket, safe='')}/{quote(key, safe='')}"
                + "?acl"
                + (f"&versionId={quote(version_id, safe='')}" if version_id else ""),
                "",
                {"x-amz-acl": canned},
            )
            if not 200 <= status < 300:
                return self._json(400, {"error": s3_error(body, status)})
            return self._json(
                200,
                {
                    "ok": True,
                    "status": status,
                    "bucket": bucket,
                    "key": key,
                    "version_id": version_id,
                    "canned_acl": canned,
                    "account": target["account_id"],
                    "region": region,
                },
            )
        if path == "/api/s3/empty":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            result = buckets.empty_bucket(
                bucket,
                lambda method, target_path, body="": signed_rest(
                    "s3", target["account_id"], region, method, target_path, body
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/bucket-document":
            # One configuration document: save it or clear it, DELETE or empty document as S3 allows.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            document = str(payload.get("document") or "").strip()
            action = str(payload.get("action") or "save").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            if document not in buckets.EDITABLE:
                return self._json(
                    400, {"error": f"{document} is not a document this page writes"}
                )
            client = lambda method, target_path, body="", headers=None: signed_rest(  # noqa: E731
                "s3", target["account_id"], region, method, target_path, body, headers
            )
            if action == "clear":
                result = buckets.clear_document(bucket, document, client)
            else:
                text = str(payload.get("body") or "")
                if not text.strip():
                    return self._json(400, {"error": "the document is empty"})
                result = buckets.write_document(bucket, document, text, client)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/bucket-settings-edit":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            result = buckets.update_settings(
                bucket,
                payload,
                lambda method, target_path, body="": signed_rest(
                    "s3", target["account_id"], region, method, target_path, body
                ),
            )
            mfa = str(payload.get("mfa_delete") or "")
            if result.get("ok") and mfa in ("Enabled", "Disabled"):
                record_mfa_delete(bucket, region, target["account_id"], mfa)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/access-points":
            # The create form as one request: CreateAccessPoint, then the policy it carries.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = accesspoints.create(
                region, payload, s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-lambda":
            # The Object Lambda create form: one configuration PUT creates the access point.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = accesspoints.create_object_lambda(
                region, payload, s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-lambda-delete":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.delete_object_lambda(
                region, name, s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-lambda-configuration":
            # PutAccessPointConfigurationForObjectLambda: the console edits the document it shows.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.write_object_lambda_configuration(
                region,
                name,
                payload.get("configuration"),
                s3control(target["account_id"], region),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/mrap":
            # An MRAP create is asynchronous: the token it answers with is described here and now.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = accesspoints.create_multi_region(
                payload, s3control(target["account_id"], region)
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/mrap-delete":
            # DeleteMultiRegionAccessPoint is asynchronous too: its token is described with it.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.delete_multi_region(
                name, s3control(target["account_id"], region)
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/mrap-policy":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.write_multi_region_policy(
                name, payload.get("policy"), s3control(target["account_id"], region)
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/mrap-routes":
            # The one Multi-Region write that is not asynchronous, so the dials are read back.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            arn = str(payload.get("arn") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = accesspoints.write_multi_region_routes(
                arn, payload.get("routes"), s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/access-point-delete":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.delete(
                region, name, s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/access-point-policy-edit":
            # An empty policy deletes it, which is what removing the statement does.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            section = str(payload.get("section") or "general")
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            rest = s3control(target["account_id"], region)
            result = (
                accesspoints.write_object_lambda_policy(region, name, payload.get("policy"), rest)
                if section == "object-lambda"
                else accesspoints.write_policy(region, name, payload.get("policy"), rest)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(
                    result,
                    account=target["account_id"],
                    region=region,
                    section=section,
                ),
            )
        if path == "/api/s3/buckets":
            # The console's create page: one request that applies the whole form.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("bucket") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "a bucket name is required"})
            # The namespace suffix is added server-side, so the claimed name is the bucket's name.
            name, problem = buckets.resolve_name(payload, region)
            if problem:
                return self._json(400, {"error": problem})
            # The name is claimed before the emulator sees it, exactly as the gateway does.
            entry = bucket_owner(name)
            reserved = entry is None
            if entry is None:
                ok, message, code = reserve_across(name, region, target["account_id"])
                if not ok:
                    return self._json(code, {"error": message})
            elif (
                entry.get("account_id") != target["account_id"]
                or entry.get("region") != region
            ):
                return self._json(409, {"error": bucket_taken(name)})
            result = buckets.create(
                region,
                payload,
                lambda method, target_path, body, headers=None: signed_s3(
                    target["account_id"], region, method, target_path, body, headers
                ),
            )
            if result.get("created"):
                OWNERS.record(
                    target["account_id"],
                    region,
                    "s3",
                    name,
                    info.get("user") or "token",
                )
                # MFA delete is the control's flag; the emulator has nowhere to put it.
                if result.get("ok") and str(payload.get("mfa_delete") or "") == "Enabled":
                    REGISTRY.set_flag(name, "mfa_delete", "Enabled")
            elif reserved:
                # Nothing was created, so the claim goes back.
                release_across(name)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=account, region=region, service="s3"),
            )
        if path == "/api/exec":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            service = str(payload.get("service") or "").strip()
            operation = str(payload.get("operation") or "").strip()
            params = payload.get("params") or {}
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not isinstance(params, dict):
                return self._json(400, {"error": "params must be an object"})
            if service == "s3" and operation == "delete-bucket":
                deleted = str(params.get("Bucket") or "")
                if deleted and bucket_mfa_delete(deleted) == "Enabled":
                    return self._json(409, {"error": MFA_REQUIRED_BUCKET})
            result = console.run_action(
                service, operation, params, account, region, aws_call, signed_rest
            )
            if result.get("ok"):
                created = owner_name(params)
                if created:
                    OWNERS.record(
                        account, region, service, created, info.get("user") or "token"
                    )
            return self._json(
                200 if result.get("ok") else 400,
                dict(
                    result,
                    account=account,
                    region=region,
                    service=service,
                    operation=operation,
                ),
            )
        if path == "/api/ecr/image-sizes":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            repository = str(payload.get("repository") or "").strip()
            digests = payload.get("digests")
            if not repository:
                return self._json(400, {"error": "repository is required"})
            if digests is not None and not isinstance(digests, list):
                return self._json(400, {"error": "digests must be a list"})
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            sizes = ecr_sizes.image_sizes(
                aws_call,
                account,
                region,
                repository,
                [str(item) for item in digests] if digests else None,
            )
            return self._json(
                200,
                {
                    "sizes": sizes,
                    "cache_seconds": ecr_sizes.cache_seconds(),
                    "account": account,
                    "region": region,
                    "repository": repository,
                },
            )
        if path == "/api/accounts":
            payload = self._body()
            info = self._caller()
            if not self._platform(info):
                return self._json(
                    403,
                    {"error": "only the platform administrator can provision accounts"},
                )
            username = str(payload.get("username", "")).strip()
            email = str(payload.get("email", "")).strip()
            password = str(payload.get("password", ""))
            display_name = str(payload.get("name", "")).strip()
            if not re.fullmatch(r"[A-Za-z0-9._-]{3,32}", username):
                return self._json(
                    400,
                    {
                        "error": "username must be 3-32 characters: letters, "
                        "digits, dot, dash or underscore"
                    },
                )
            if email and not looks_like_email(email):
                return self._json(400, {"error": "that email address does not look right"})
            if email and USERS.all_by_email(email):
                return self._json(
                    400, {"error": "that email address already belongs to a principal"}
                )
            if len(password) < 8:
                return self._json(
                    400, {"error": "password must be at least 8 characters"}
                )
            if ACCOUNTS.alias_taken(username):
                return self._json(400, {"error": "an account with that name already exists"})
            account, principal = ACCOUNTS.create("root", username)
            if display_name:
                ACCOUNTS.set_name(account["account_id"], display_name)
            USERS.create(
                "root", email, password, account["account_id"],
                principal.get("role", "root"),
            )
            _key, problem = create_access_key(account, principal, "primary")
            if problem:
                return self._json(502, {"error": problem})
            return self._json(
                201,
                {
                    "user": principal["username"],
                    "account_name": username,
                    "account_id": account["account_id"],
                    "alias": account["alias"],
                    "iam_user": principal.get("iam_user"),
                    "aws_access_key_id": principal.get("access_key_id"),
                    "aws_secret_access_key": principal.get("secret_access_key"),
                    "region": DEFAULT_REGION,
                    "regions": ACCOUNTS.regions_of(account),
                },
            )
        match = re.fullmatch(r"/api/accounts/([0-9]{12})/disabled", path)
        if match:
            payload = self._body()
            info = self._caller()
            if not self._platform(info):
                return self._json(
                    403, {"error": "only the platform administrator can disable accounts"}
                )
            account = ACCOUNTS.by_ref(match.group(1))
            if account is None:
                return self._json(404, {"error": "unknown account"})
            disabled = bool(payload.get("disabled", True))
            account, problem = ACCOUNTS.set_disabled(account["account_id"], disabled)
            if problem:
                return self._json(400, {"error": problem})
            if disabled:
                purge_sessions(account["account_id"])
            return self._json(
                200,
                {"account": account["account_id"], "disabled": disabled},
            )
        if path == "/api/regions":
            payload = self._body()
            info = self._caller()
            target = ACCOUNTS.by_ref(
                str(payload.get("account") or info.get("account") or "").strip()
            )
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            region = str(payload.get("region", "")).strip()
            if region not in REGION_CHOICES:
                return self._json(400, {"error": "unknown region"})
            enabled = bool(payload.get("enabled", True))
            current = set(ACCOUNTS.regions_of(target))
            if enabled:
                current.add(region)
            elif region != DEFAULT_REGION:
                current.discard(region)
            account = ACCOUNTS.set_regions(target["account_id"], sorted(current))
            return self._json(
                200,
                {
                    "account": account["account_id"],
                    "regions": ACCOUNTS.regions_of(account),
                },
            )
        if path == "/api/refresh":
            self._body()
            return self._json(200, refresh_registry())
        if path == "/api/reserve":
            payload = self._body()
            name = str(payload.get("name", "")).strip()
            region = str(payload.get("region", DEFAULT_REGION)).strip()
            if not name:
                return self._json(400, {"error": "name required"})
            ok, message, code = reserve_across(name, region)
            if not ok:
                return self._json(code, {"error": message})
            return self._json(201, {"bucket": name, "region": region})
        match = re.fullmatch(r"/api/nodes/([^/]+)/reset", path)
        if match:
            node = node_by_name(match.group(1))
            if not node:
                return self._json(404, {"error": "unknown node"})
            status, _ = node_request(node, "POST", "/_ministack/reset", timeout=30)
            with REGISTRY.lock:
                for bucket in [
                    name
                    for name, entry in REGISTRY.buckets.items()
                    if entry["node"] == node["name"]
                ]:
                    REGISTRY.buckets.pop(bucket, None)
                cached = REGISTRY.nodes.get(node["name"], {})
                if cached:
                    cached["buckets"] = []
                REGISTRY.save()
            return self._json(
                200 if status == 200 else 502, {"node": node["name"], "upstream": status}
            )
        self._json(404, {"error": "not found"})

    def _route_delete(self):
        if not self._require_admin():
            return
        path = urlsplit(self.path).path
        if path.startswith("/api"):
            path = self._api_path(path)
        user = re.fullmatch(r"/api/users/([^/]+)", path)
        if user:
            return self._delete_user(unquote(user.group(1)))
        if path == "/api/mfa":
            return self._mfa_remove()
        match = re.fullmatch(r"/api/accounts/([0-9]{12})", path)
        if match:
            info = self._caller()
            if not self._platform(info):
                return self._json(
                    403,
                    {"error": "only the platform administrator can delete accounts"},
                )
            account = ACCOUNTS.by_ref(match.group(1))
            if account is None:
                return self._json(404, {"error": "unknown account"})
            if info and account["account_id"] == info.get("account"):
                return self._json(
                    400, {"error": "you cannot delete the account you are signed in to"}
                )
            delete_account(account)
            return self._json(
                200,
                {"deleted": account["account_id"], "alias": account["alias"]},
            )
        match = re.fullmatch(r"/api/buckets/([^/]+)", path)
        if match:
            REGISTRY.release(match.group(1))
            return self._json(200, {"removed": match.group(1)})
        self._json(404, {"error": "not found"})

    def do_GET(self):
        return self._route_get()

    def do_POST(self):
        return self._route_post()

    def do_DELETE(self):
        return self._route_delete()

    # ---------------------------------------------------------------- pages

    def _layout(self, title: str, body: str) -> str:
        info = session_info(self._session_token()) or {}
        if info:
            identity = (
                '<details class="user">'
                f'<summary>{html.escape(info.get("user") or "user")}</summary>'
                '<div class="panel">'
                f'<p class="muted">{html.escape(info.get("role") or "-")} · '
                f'account <code>{html.escape(info.get("account") or "-")}</code> '
                f'({html.escape(info.get("alias") or "-")})</p>'
                '<a href="/users">Users</a>'
                '<a href="/logout">Sign out</a>'
                "</div></details>"
            )
        else:
            identity = ""
        services = health_snapshot().get("services", {})
        groups = grouped_services(services)
        if groups:
            menu = "".join(
                f"<h3>{html.escape(label)}</h3>"
                + "".join(
                    f'<a href="/services#{html.escape(name)}">{html.escape(name)}</a>'
                    for name in names
                )
                for label, names in groups
            )
            services_nav = (
                '<details class="menu"><summary>Services</summary>'
                f'<div class="panel">{menu}</div></details>'
            )
        else:
            services_nav = '<a href="/services">Services</a>'
        resources_nav = '<a href="/resources">Resources</a>'
        return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title><style>{PAGE_STYLE}</style></head>
<body>
<nav><a href="/">Overview</a>{services_nav}<a href="/s3">S3</a>
<a href="/users">Users</a>{resources_nav}<span style="flex:1"></span>{identity}</nav>
{body}
<p class="muted" style="margin-top:2rem">Control <a href="{html.escape(CONSOLE_URL)}">{html.escape(CONSOLE_URL)}</a>
· gateway <a href="{html.escape(GATEWAY_URL)}">{html.escape(GATEWAY_URL)}</a> · API {API_VERSION}</p>
</body></html>"""

    def _dashboard(self) -> str:
        health = health_snapshot()
        node_health = health.get("nodes", {})
        registry = current_buckets()
        nodes = "".join(
            "<tr>"
            f"<td>{html.escape(node['name'])}</td>"
            f"<td>{html.escape(node['region'])}</td>"
            f"<td>{html.escape(node.get('account_id', ''))}</td>"
            f"<td>{'<span class=up>UP</span>' if node_health.get(node['name'], {}).get('reachable') else '<span class=down>DOWN</span>'}</td>"
            f"<td>{html.escape(str(node_health.get(node['name'], {}).get('version', '-')))}</td>"
            f"<td>{html.escape(str(node_health.get(node['name'], {}).get('checked_at', '-')))}</td>"
            f"<td>{html.escape(str(node_health.get(node['name'], {}).get('joined', '-')))}</td>"
            "</tr>"
            for node in NODES
        )
        mesh_html = ""
        info = session_info(self._session_token()) or {}
        account = info.get("account") or "unassigned"
        alias = info.get("alias") or "-"
        role = info.get("role") or "-"
        signed_in_as = info.get("user") or "-"
        regions = ", ".join(sorted(SEEN_REGIONS)) or "none seen yet"
        registered = len(registry)
        account_obj = ACCOUNTS.by_ref(account) if account else None
        principal = ((account_obj or {}).get("users") or {}).get(signed_in_as) or {}
        if principal.get("access_key_id"):
            key_id = principal["access_key_id"]
            creds = f"""
<h2>Credentials</h2>
<p class="muted">IAM user <code>{html.escape(principal.get('iam_user', ''))}</code> ·
access key <code>{html.escape(mask(key_id))}</code></p>
<details><summary>Show access key ID and secret</summary>
<p class="muted">Access key ID <code>{html.escape(key_id)}</code><br>
Secret <code>{html.escape(principal.get('secret_access_key', ''))}</code></p></details>
<p class="muted">Point any AWS client at
<a href="{html.escape(GATEWAY_URL)}">{html.escape(GATEWAY_URL)}</a>.
The account ID alone also works as a root access key (any secret).</p>
<form id="credrotate"><button>Rotate access key</button></form>"""
        else:
            creds = """
<h2>Credentials</h2>
<p class="muted">No IAM access key has been issued for this principal.</p>
<form id="credrotate"><button>Issue access key</button></form>"""
        region_options = "".join(
            f'<option value="{html.escape(region)}"'
            f'{" selected" if region == DEFAULT_REGION else ""}>'
            f"{html.escape(region)}</option>"
            for region in sorted(set(REGION_CHOICES) | SEEN_REGIONS)
        )
        body = f"""
<h1>Overview</h1>
<p class="muted">Account <code>{html.escape(account)}</code>
(<code>{html.escape(alias)}</code>) · {html.escape(role)} · regions seen:
{html.escape(regions)}</p>
<p class="muted">Gateway
<a href="{html.escape(GATEWAY_URL)}">{html.escape(GATEWAY_URL)}</a> ·
console <a href="{html.escape(CONSOLE_URL)}">{html.escape(CONSOLE_URL)}</a> ·
checked {html.escape(health.get('checked_at', '-'))}</p>
{creds}
<h2>Emulator</h2>
<table><thead><tr><th>Node</th><th>Home region</th><th>Account</th><th>Health</th>
<th>Version</th><th>Last checked</th><th>Joined</th></tr></thead>
<tbody>{nodes}</tbody></table>
{mesh_html}
<p class="muted">{registered} bucket name(s) registered.
<a href="/services">All services →</a></p>
<h2>Actions</h2>
<form id="reserve">
  <input name="name" placeholder="bucket-name" required>
  <select name="region">{region_options}</select>
  <button>Reserve bucket</button>
</form>
<form id="refresh"><button>Refresh registry from nodes</button></form>
<script>
const token = () => '';
document.getElementById('reserve').onsubmit = async (event) => {{
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const response = await fetch('/api/reserve', {{
    method: 'POST', headers: {{'Content-Type': 'application/json'}},
    body: JSON.stringify(data)}});
  alert(response.status + ' ' + await response.text());
  location.reload();
}};
document.getElementById('refresh').onsubmit = async (event) => {{
  event.preventDefault();
  const response = await fetch('/api/refresh', {{method: 'POST'}});
  alert(response.status + ' ' + await response.text());
  location.reload();
}};
document.getElementById('credrotate').onsubmit = async (event) => {{
  event.preventDefault();
  const response = await fetch('/api/credentials', {{
    method: 'POST', headers: {{'Content-Type': 'application/json'}},
    body: JSON.stringify({{action: 'rotate'}})}});
  alert(response.status + ' ' + await response.text());
  location.reload();
}};
</script>"""
        return self._layout("Emuplane federation", body)

    def _resources_page(self) -> str:
        params = parse_qs(urlsplit(self.path).query)
        info = session_info(self._session_token()) or {}
        account = (params.get("account") or [info.get("account") or ""])[0]
        if not account and ACCOUNTS.accounts:
            # Bearer-token sessions carry no account: fall back to the operator's.
            preferred = ACCOUNTS.by_ref(info.get("account", "")) if info else None
            if preferred is None:
                preferred = next(
                    (a for a in ACCOUNTS.accounts.values() if a.get("global_admin")),
                    None,
                )
            if preferred is None:
                preferred = sorted(
                    ACCOUNTS.accounts.values(), key=lambda entry: entry["alias"]
                )[0]
            account = preferred["account_id"]
        region = (params.get("region") or [DEFAULT_REGION])[0]
        service = (params.get("service") or ["iam"])[0]
        if service not in BROWSE_SERVICES:
            service = "iam"
        accounts = "".join(
            f'<option value="{html.escape(account_id)}"'
            f'{" selected" if account_id == account else ""}>'
            f'{html.escape(entry["alias"])} · {html.escape(account_id)}</option>'
            for account_id, entry in sorted(
                ACCOUNTS.accounts.items(), key=lambda item: item[1]["alias"]
            )
        ) or '<option value="">no accounts yet</option>'
        regions = "".join(
            f'<option value="{html.escape(choice)}"'
            f'{" selected" if choice == region else ""}>'
            f"{html.escape(choice)}</option>"
            for choice in sorted(set(REGION_CHOICES) | SEEN_REGIONS)
        )
        services = "".join(
            f'<option value="{html.escape(name)}"'
            f'{" selected" if name == service else ""}>'
            f"{html.escape(name)}</option>"
            for name in BROWSE_SERVICES
        )
        who = identity(account, region) if account else {"error": "no account selected"}
        rows = browse(service, account, region) if account else []
        if "error" in who:
            who_html = f'<p class="error">{html.escape(who["error"])}</p>'
        else:
            who_html = (
                f'<p class="muted">Signed as <code>{html.escape(who.get("arn", ""))}</code>'
                f' · account <code>{html.escape(who.get("account", ""))}</code>'
                f' · region <code>{html.escape(region)}</code></p>'
            )
        table = "".join(
            f'<tr><td class="muted">{html.escape(row["kind"])}</td>'
            f'<td><code>{html.escape(row["name"])}</code></td>'
            f'<td class="muted">{html.escape(", ".join(f"{k}={v}" for k, v in row["detail"].items() if v))}</td></tr>'
            for row in rows
        ) or (
            f'<tr><td colspan="3" class="muted">no {html.escape(service)} '
            "resources in this account and region</td></tr>"
        )
        body = f"""
<style>body {{ max-width: none; }}</style>
<h1>Resources</h1>
<p class="muted">Read straight from the emulator, one account at a time. The
account is chosen by the access key, so this reads every account without
holding any secret.</p>
<form method="get" action="/resources">
  <select name="account">{accounts}</select>
  <select name="region">{regions}</select>
  <select name="service">{services}</select>
  <button>Browse</button>
</form>
{who_html}
<table><thead><tr><th>Kind</th><th>Name</th><th>Detail</th></tr></thead>
<tbody>{table}</tbody></table>
<p class="muted">{len(rows)} resource(s) in <code>{html.escape(service)}</code>.
<a href="/s3">Bucket registry</a> · <a href="/users">Accounts</a></p>
"""
        return self._layout("Resources", body)

    def _services_page(self) -> str:
        health = health_snapshot()
        nodes = health.get("nodes", {})
        node_health = nodes.get(NODE_NAME, {})
        version = html.escape(str(node_health.get("version", "-")))
        services = health.get("services", {})
        sections = []
        for label, names in grouped_services(services):
            rows = "".join(
                f'<tr id="{html.escape(name)}"><td><code>{html.escape(name)}</code></td>'
                f"<td>{state_badge((services.get(name) or {}).get(NODE_NAME))}</td>"
                f'<td class="muted">{version}</td></tr>'
                for name in names
            )
            anchor = html.escape(label.lower().replace(" ", "-"))
            sections.append(
                f'<h2 id="{anchor}">{html.escape(label)} '
                f'<span class="muted">({len(names)})</span></h2>'
                "<table><thead><tr><th>Service</th><th>State</th>"
                f"<th>Emulator</th></tr></thead><tbody>{rows}</tbody></table>"
            )
        body = f"""
<h1>Services</h1>
<p class="muted">{len(services)} services reported by <code>{html.escape(NODE_NAME)}</code>,
grouped like the upstream catalogue; checked {html.escape(health.get('checked_at', '-'))}.</p>
{''.join(sections)}
"""
        return self._layout("Services", body)

    def _users_page(self) -> str:
        rows = []
        for account in sorted(ACCOUNTS.accounts.values(), key=lambda a: a["alias"]):
            for name, user in sorted(account["users"].items()):
                rows.append(
                    "<tr>"
                    f"<td><code>{html.escape(account['account_id'])}</code></td>"
                    f"<td>{html.escape(account['alias'])}</td>"
                    f"<td>{html.escape(name)}</td>"
                    f"<td>{html.escape(str(user.get('role', '-')))}</td>"
                    f"<td><code>{html.escape(user.get('access_key_id') or '—')}</code></td>"
                    f"<td>{html.escape(str(user.get('credentials_issued') or '—'))}</td>"
                    "</tr>"
                )
        body = f"""
<h1>Users</h1>
<p class="muted">An account is the tenancy boundary; a principal is an identity
inside one. The account ID lives here as data — it is never configuration.</p>
<table><thead><tr><th>Account ID</th><th>Alias</th><th>Principal</th><th>Role</th>
<th>Access key</th><th>Issued</th></tr></thead>
<tbody>{''.join(rows) or '<tr><td colspan="6" class="muted">no accounts yet</td></tr>'}</tbody></table>
<p class="muted">Secrets are not shown here; the signed-in principal sees its own
on the <a href="/">overview</a>.</p>
"""
        return self._layout("Users", body)

    def _s3_page(self) -> str:
        registry = current_buckets()
        health = health_snapshot()
        rows = "".join(
            "<tr>"
            f"<td>{html.escape(name)}</td>"
            f"<td>{html.escape(entry['region'])}</td>"
            f"<td>{html.escape(entry['node'])}</td>"
            f"<td>{html.escape(entry.get('account_id', ''))}</td>"
            f"<td>{html.escape(entry.get('last_seen', '-'))}</td>"
            f"<td>{'<span class=down>stale</span>' if entry.get('stale') else '<span class=up>live</span>'}</td>"
            "</tr>"
            for name, entry in sorted(registry.items())
        ) or '<tr><td colspan="6" class="muted">no buckets registered</td></tr>'
        node_cache = REGISTRY.node_snapshot()
        inventory = "".join(
            "<tr>"
            f"<td>{html.escape(node['name'])}</td>"
            f"<td>{'<span class=up>UP</span>' if health.get('nodes', {}).get(node['name'], {}).get('reachable') else '<span class=down>DOWN</span>'}</td>"
            f"<td>{html.escape(str(node_cache.get(node['name'], {}).get('last_seen', '-')))}</td>"
            f"<td>{len(node_cache.get(node['name'], {}).get('buckets', []))}</td>"
            f"<td>{html.escape(', '.join(node_cache.get(node['name'], {}).get('buckets', [])) or '-')}</td>"
            "</tr>"
            for node in NODES
        )
        inventory_title = "Cached inventory"
        inventory_header = (
            "<th>Node</th><th>Health</th><th>Inventory from</th>"
            "<th>Buckets</th><th>Names</th>"
        )
        inventory_note = (
            "An unreachable emulator keeps its last successful inventory; "
            "those rows are marked stale instead of disappearing."
        )
        body = f"""
<h1>S3</h1>
<p class="muted">Bucket names are reserved globally: one registry, one
emulator. The home region is where the bucket was created.</p>
<h2>Registered buckets</h2>
<table><thead><tr><th>Bucket</th><th>Home region</th><th>Node</th>
<th>Account</th><th>Last seen</th><th>State</th></tr></thead>
<tbody>{rows}</tbody></table>
<h2>{html.escape(inventory_title)}</h2>
<table><thead><tr>{inventory_header}</tr></thead><tbody>{inventory}</tbody></table>
<p class="muted">{html.escape(inventory_note)}</p>
<form id="refresh"><button>Refresh</button></form>
<script>
document.getElementById('refresh').onsubmit = async (event) => {{
  event.preventDefault();
  const response = await fetch('/api/refresh', {{method: 'POST'}});
  alert(response.status + ' ' + await response.text());
  location.reload();
}};
</script>"""
        return self._layout("S3", body)


STARTUP_WAIT_SECONDS = float(os.environ.get("EP_STARTUP_WAIT_SECONDS") or 60)


def wait_for_store(deadline_seconds: float | None = None) -> None:
    """A container that starts beside its emulator waits for it, rather than exiting on the first refusal."""
    deadline = time.monotonic() + (
        STARTUP_WAIT_SECONDS if deadline_seconds is None else deadline_seconds
    )
    while True:
        try:
            DB.verify_tables()
            return
        except StoreNotProvisioned:
            raise
        except (OSError, DynamoError) as exc:
            if time.monotonic() >= deadline:
                raise
            endpoint = getattr(getattr(DB, "dynamo", None), "endpoint", "") or "the store"
            print(f"control: waiting for {endpoint}: {exc}", flush=True)
            time.sleep(2)


def main() -> None:
    try:
        wait_for_store()
    except (OSError, DynamoError) as exc:
        endpoint = getattr(getattr(DB, "dynamo", None), "endpoint", "") or "the store"
        print(f"control: cannot reach the store at {endpoint}: {exc}", flush=True)
        raise SystemExit(1)
    except StoreNotProvisioned as exc:
        print(f"control: {exc}", flush=True)
        raise SystemExit(1)
    load_sessions()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    # One health read before the first request, so About names the backend it actually fronts.
    poll_health()
    control = ThreadingHTTPServer(("0.0.0.0", CONTROL_PORT), ControlHandler)
    gateway = ThreadingHTTPServer(("0.0.0.0", GATEWAY_PORT), GatewayHandler)
    threading.Thread(target=gateway.serve_forever, daemon=True).start()

    def poller() -> None:
        while True:
            try:
                poll_health()
                refresh_registry()
            except Exception as exc:  # keep the poller alive
                print(f"poller error: {exc}", flush=True)
            time.sleep(POLL_SECONDS)

    threading.Thread(target=poller, daemon=True).start()
    print(
        f"control on :{CONTROL_PORT}, gateway on :{GATEWAY_PORT}, "
        f"{len(NODES)} nodes, bearer token {'set' if stored_token_hash() else 'unset'}",
        flush=True,
    )
    control.serve_forever()


if __name__ == "__main__":
    main()
