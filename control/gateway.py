"""The gateway on :4571: the emulator's front door (authentication, region rules, forwarding)."""

from __future__ import annotations

import hashlib
import hmac
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qsl, quote, urlencode
from xml.etree import ElementTree

from defusedxml import ElementTree as SafeElementTree
from defusedxml.common import DefusedXmlException

from core import metrics, traces
from core.log_gate import emit
from core.net import gateway_path_prefix, strip_path_prefix
from core.observability import debug_line, log_line, request_id_from_headers
from core.state import *  # noqa: F401,F403

# A key minted after this process booted is not in the snapshot; re-read at most this often.
ACCOUNT_REFRESH_SECONDS = 5.0
MAX_CLOCK_SKEW = timedelta(minutes=15)
MAX_PRESIGN_SECONDS = 7 * 24 * 60 * 60
_REFRESH_LOCK = threading.Lock()
_LAST_REFRESH = 0.0

# STS actions AWS serves without credentials: the web-identity token is the proof, not a signature.
PUBLIC_STS_ACTIONS = frozenset({"AssumeRoleWithWebIdentity", "AssumeRoleWithSAML"})
STS_JSON_PREFIX = "AWSSecurityTokenServiceV20110615."
# Temporary credentials the emulator handed out through this gateway, so their next request verifies here.
STS_SESSIONS: dict[str, dict] = {}
STS_SESSIONS_LOCK = threading.Lock()


def _sts_action(method: str, headers: dict, path: str, body: bytes) -> str:
    """The STS action a query- or JSON-protocol request names, or '' when it names none."""
    target = (headers.get("X-Amz-Target") or "").strip()
    if target.startswith(STS_JSON_PREFIX):
        return target[len(STS_JSON_PREFIX):].strip()
    query = urlsplit(path).query
    if query:
        action = (parse_qs(query, keep_blank_values=True).get("Action") or [""])[0].strip()
        if action:
            return action
    content_type = (headers.get("Content-Type") or "").lower()
    if method == "POST" and body and "application/x-www-form-urlencoded" in content_type:
        params = parse_qs(body.decode("utf-8", "replace"), keep_blank_values=True)
        return (params.get("Action") or [""])[0].strip()
    return ""


def _session_expiry(value) -> float:
    """An STS Expiration as epoch seconds, from its ISO string or JSON number."""
    if value in (None, ""):
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        stamp = datetime.fromisoformat(text)
    except ValueError:
        return 0.0
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=timezone.utc)
    return stamp.timestamp()


def _sts_credentials(payload: bytes) -> dict:
    """The credentials an STS success response handed out, parsed from its JSON or XML shape."""
    if not payload:
        return {}
    text = payload.decode("utf-8", "replace")
    fields: dict = {}
    try:
        document = json.loads(text)
    except ValueError:
        document = None
    if isinstance(document, dict):
        credentials = document.get("Credentials") or {}
        assumption = document.get("AssumedRoleUser") or {}
        federation = document.get("FederatedUser") or {}
        if isinstance(credentials, dict):
            fields = {
                "key": credentials.get("AccessKeyId") or "",
                "secret": credentials.get("SecretAccessKey") or "",
                "token": credentials.get("SessionToken") or "",
                "expires": _session_expiry(credentials.get("Expiration")),
                "arn": (
                    (assumption.get("Arn") if isinstance(assumption, dict) else "")
                    or (federation.get("Arn") if isinstance(federation, dict) else "")
                    or ""
                ),
            }
    if not fields.get("key"):
        def tag(name: str) -> str:
            match = re.search(rf"<{name}>([^<]+)</{name}>", text)
            return match.group(1) if match else ""
        fields = {
            "key": tag("AccessKeyId"),
            "secret": tag("SecretAccessKey"),
            "token": tag("SessionToken"),
            "expires": _session_expiry(tag("Expiration")),
            "arn": "",
        }
        match = re.search(r"arn:aws:sts::\d{12}:[^<\s\"]+", text)
        if match:
            fields["arn"] = match.group(0)
    if not fields.get("key") or not fields.get("secret") or not fields.get("token"):
        return {}
    return fields


def _session_identity(arn: str, account: str, user: str, role: str) -> tuple[str, str, str]:
    """Who a session credential acts as: the STS ARN's account, role or federated name, else its caller."""
    match = re.match(r"^arn:aws:sts::(\d{12}):(assumed-role|federated-user)/(.+)$", arn or "")
    if not match:
        return account, user, role
    found_account, kind, resource = match.groups()
    if kind == "federated-user":
        return found_account, resource, "federated"
    name = resource.split("/", 1)[0]
    return found_account, name or user, "assumed-role"


def _session_for(key: str) -> dict:
    """The temporary credential this process handed out, unless it has expired."""
    with STS_SESSIONS_LOCK:
        record = STS_SESSIONS.get(key)
        if not record:
            return {}
        expires = record.get("expires") or 0.0
        if expires and time.time() > expires:
            STS_SESSIONS.pop(key, None)
            return {}
        return dict(record)


def _local_tag(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def strip_empty_rhp_blocks(payload: bytes) -> bytes:
    """Drop a CloudFront response-headers policy's present-but-empty header blocks.

    MiniStack writes CustomHeadersConfig and RemoveHeadersConfig with Quantity 0 even
    when the policy sets neither; AWS omits them, so Terraform sees drift every run (#633).
    """
    try:
        root = SafeElementTree.fromstring(payload, forbid_dtd=True)
    except (SafeElementTree.ParseError, DefusedXmlException):
        return payload
    changed = False
    for parent in root.iter():
        for child in list(parent):
            if _local_tag(child.tag) not in ("CustomHeadersConfig", "RemoveHeadersConfig"):
                continue
            quantity = next(
                (item for item in child if _local_tag(item.tag) == "Quantity"), None
            )
            if quantity is not None and (quantity.text or "").strip() == "0":
                parent.remove(child)
                changed = True
    if not changed:
        return payload
    if root.tag.startswith("{"):
        ElementTree.register_namespace("", root.tag[1:].split("}", 1)[0])
    body = ElementTree.tostring(root, encoding="unicode").encode("utf-8")
    return b'<?xml version="1.0" encoding="UTF-8"?>\n' + body


# Public data-plane shapes the gateway lets through without a management-plane signature.
EMUPLANE_EXECUTE_API = re.compile(r"^/_emuplane/execute-api/([^/]+)(/.*)?$")
EMUPLANE_LAMBDA_URL = re.compile(r"^/_emuplane/lambda-url/([^/]+)(/.*)?$")
EMUPLANE_LAMBDA_WEB = re.compile(r"^/_emuplane/lambda-web/([^/]+)(/.*)?$")
EMUPLANE_APPSYNC = re.compile(r"^/_emuplane/appsync/([^/]+)/graphql$")
EMUPLANE_ALB = re.compile(r"^/_emuplane/alb/([^/]+)(/.*)?$")
EXECUTE_API_PATH = re.compile(r"^/_aws/execute-api/[^/]+(?:/|$)")
LEGACY_EXECUTE_API_PATH = re.compile(r"^/restapis/[^/]+/[^/]+/_user_request_(?:/|$)")
LAMBDA_URL_PATH = re.compile(r"^/_aws/lambda-url/[^/]+(?:/|$)")
LAMBDA_WEB_PATH = re.compile(r"^/_aws/lambda-web/[^/]+(?:/|$)")
APPSYNC_GRAPHQL_PATH = re.compile(r"^/v1/apis/[^/]+/graphql$")
ALB_PATH = re.compile(r"^/_alb/[^/]+(?:/|$)")
CLOUDFRONT_PATH = re.compile(r"^/_emuplane/cloudfront/([a-z0-9]+)(?:/(.*))?$")
AOSS_PATH = re.compile(r"^/_emuplane/aoss/([a-z0-9]{3,40})/([a-z0-9-]+)(?:/(.*))?$")
EXECUTE_API_HOST = re.compile(r"^[a-z0-9]+\.execute-api\.")
LAMBDA_URL_HOST = re.compile(r"^[a-z0-9-]+\.lambda-url\.")
APPSYNC_HOST = re.compile(r"^[a-z0-9]+\.appsync-api\.")
CLOUDFRONT_HOST = re.compile(r"^[a-z0-9]+\.cloudfront\.")
AOSS_HOST = re.compile(r"^[a-z0-9]{3,40}\.[a-z0-9-]+\.aoss\.")
ALB_HOST = re.compile(r"^[a-z0-9-]+\.[a-z0-9-]+\.elb\.amazonaws\.com$")
ALB_LOCAL_HOST = re.compile(r"^[a-z0-9-]+\.alb\.localhost$")
REGION_LABEL = re.compile(r"^[a-z]{2}(?:-[a-z]+)+-\d+$")
ECR_HOST = re.compile(
    r"^(?P<account>\d{12})\.dkr\.ecr\.(?P<region>[a-z0-9-]+)\.amazonaws\.com(?::\d+)?$"
)
URL_SERVICES = frozenset(
    {"sqs", "ecr", "apigateway", "lambda", "appsync", "aoss", "elasticloadbalancing"}
)


def _host_region(hostname: str, marker: str) -> str | None:
    """The region label right after `marker` in a hostname, when it carries one."""
    labels = hostname.split(".")
    try:
        following = labels[labels.index(marker) + 1]
    except (ValueError, IndexError):
        return None
    return following if REGION_LABEL.match(following) else None


def _with_query(path: str, query: str) -> str:
    return path + (f"?{query}" if query else "")


def public_data_plane(path: str, host: str) -> dict | None:
    """The public data-plane target of a request, or None when it is a management call.

    Canonical paths are `/_emuplane/<service>/...`; the emulator's own `_aws`, `_alb` and
    GraphQL path forms and the AWS host shapes stay accepted as aliases.
    """
    split = urlsplit(path)
    path_only = split.path or "/"
    query = split.query
    hostname = (host or "").split(":")[0].strip().lower()

    match = EMUPLANE_EXECUTE_API.match(path_only)
    if match:
        return {
            "service": "execute-api",
            "region": None,
            "path": _with_query(f"/_aws/execute-api/{match.group(1)}{match.group(2) or ''}", query),
            "host": "",
        }
    match = EMUPLANE_LAMBDA_URL.match(path_only)
    if match:
        return {
            "service": "lambda",
            "region": None,
            "path": _with_query(f"/_aws/lambda-url/{match.group(1)}{match.group(2) or ''}", query),
            "host": "",
        }
    match = EMUPLANE_LAMBDA_WEB.match(path_only)
    if match:
        return {
            "service": "lambda",
            "region": None,
            "path": _with_query(f"/_aws/lambda-web/{match.group(1)}{match.group(2) or ''}", query),
            "host": "",
        }
    match = EMUPLANE_APPSYNC.match(path_only)
    if match:
        return {
            "service": "appsync",
            "region": None,
            "path": _with_query(f"/v1/apis/{match.group(1)}/graphql", query),
            "host": "",
        }
    match = EMUPLANE_ALB.match(path_only)
    if match:
        return {
            "service": "elasticloadbalancing",
            "region": None,
            "path": _with_query(f"/_alb/{match.group(1)}{match.group(2) or ''}", query),
            "host": "",
        }
    match = CLOUDFRONT_PATH.match(path_only)
    if match:
        return {
            "service": "cloudfront",
            "region": None,
            "path": _with_query("/" + (match.group(2) or ""), query),
            "host": f"{match.group(1)}.cloudfront.net",
        }
    match = AOSS_PATH.match(path_only)
    if match:
        collection, region = match.group(1), match.group(2)
        return {
            "service": "aoss",
            "region": region,
            "path": _with_query("/" + (match.group(3) or ""), query),
            "host": f"{collection}.{region}.aoss.emuplane",
        }
    if EXECUTE_API_PATH.match(path_only) or LEGACY_EXECUTE_API_PATH.match(path_only):
        return {"service": "execute-api", "region": None, "path": path, "host": ""}
    if LAMBDA_URL_PATH.match(path_only) or LAMBDA_WEB_PATH.match(path_only):
        return {"service": "lambda", "region": None, "path": path, "host": ""}
    if APPSYNC_GRAPHQL_PATH.match(path_only):
        return {"service": "appsync", "region": None, "path": path, "host": ""}
    if ALB_PATH.match(path_only):
        return {
            "service": "elasticloadbalancing",
            "region": None,
            "path": path,
            "host": "",
        }
    if not hostname:
        return None
    if EXECUTE_API_HOST.match(hostname):
        return {
            "service": "execute-api",
            "region": _host_region(hostname, "execute-api"),
            "path": path,
            "host": "",
        }
    if LAMBDA_URL_HOST.match(hostname):
        return {
            "service": "lambda",
            "region": _host_region(hostname, "lambda-url"),
            "path": path,
            "host": "",
        }
    if APPSYNC_HOST.match(hostname):
        return {
            "service": "appsync",
            "region": _host_region(hostname, "appsync-api"),
            "path": path,
            "host": "",
        }
    if CLOUDFRONT_HOST.match(hostname):
        return {"service": "cloudfront", "region": None, "path": path, "host": ""}
    if AOSS_HOST.match(hostname):
        return {
            "service": "aoss",
            "region": hostname.split(".")[1],
            "path": path,
            "host": "",
        }
    if ALB_HOST.match(hostname):
        return {
            "service": "elasticloadbalancing",
            "region": hostname.split(".")[1],
            "path": path,
            "host": "",
        }
    if ALB_LOCAL_HOST.match(hostname):
        return {
            "service": "elasticloadbalancing",
            "region": None,
            "path": path,
            "host": "",
        }
    return None


def _json_payload(payload: bytes):
    if payload.lstrip()[:1] not in (b"{", b"["):
        return None
    try:
        return json.loads(payload.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return None


def _walk_json(node, change) -> None:
    if isinstance(node, dict):
        for key, value in list(node.items()):
            node[key] = change(key, value)
            _walk_json(node[key], change)
    elif isinstance(node, list):
        for index, value in enumerate(node):
            node[index] = change("", value)
            _walk_json(node[index], change)


def _rewrite_json(payload: bytes, change, walk) -> bytes:
    document = _json_payload(payload)
    if document is None:
        return payload
    if walk is None:
        _walk_json(document, change)
    else:
        walk(document, change)
    return json.dumps(document, separators=(",", ":")).encode()


def _gateway_parts(base: str) -> tuple[str, str]:
    parts = urlsplit(base)
    return parts.netloc, f"{parts.scheme}://{parts.netloc}"


def _rewrite_sqs(payload: bytes, base: str) -> bytes:
    def url(value: str) -> str:
        return base + urlsplit(value).path if isinstance(value, str) and value else value

    document = _json_payload(payload)
    if document is not None:
        def change(key, value):
            if key in ("QueueUrl", "QueueUrls"):
                if isinstance(value, list):
                    return [url(item) for item in value]
                return url(value)
            return value

        return _rewrite_json(payload, change, None)

    def tag(match):
        value = match.group(1).decode("utf-8", "replace")
        return b"<QueueUrl>" + url(value).encode() + b"</QueueUrl>"

    return re.sub(rb"<QueueUrl>([^<]+)</QueueUrl>", tag, payload)


def _rewrite_ecr(payload: bytes, base: str) -> bytes:
    host, origin = _gateway_parts(base)

    def change(key, value):
        if key not in ("repositoryUri", "proxyEndpoint", "downloadUrl") or not isinstance(value, str):
            return value
        parts = urlsplit(value if "://" in value else "//" + value)
        match = ECR_HOST.match(parts.netloc)
        if not match:
            return value
        account, region = match.group("account"), match.group("region")
        path = parts.path.lstrip("/")
        if key == "proxyEndpoint":
            return base
        if key == "downloadUrl":
            tail = path[3:] if path.startswith("v2/") else path
            return f"{origin}/v2/{account}/{region}/{tail}"
        return f"{host}/{account}/{region}/{path}" if path else f"{host}/{account}/{region}"

    return _rewrite_json(payload, change, None)


def _rewrite_apigateway(payload: bytes, base: str) -> bytes:
    def change(key, value):
        if key != "apiEndpoint" or not isinstance(value, str):
            return value
        parts = urlsplit(value)
        if not EXECUTE_API_HOST.match(parts.netloc):
            return value
        api_id = parts.netloc.split(".", 1)[0]
        return f"{base}/_emuplane/execute-api/{api_id}"

    return _rewrite_json(payload, change, None)


def _rewrite_lambda(payload: bytes, base: str) -> bytes:
    def change(key, value):
        if key != "FunctionUrl" or not isinstance(value, str):
            return value
        parts = urlsplit(value)
        if not LAMBDA_URL_HOST.match(parts.netloc):
            return value
        url_id = parts.netloc.split(".", 1)[0]
        return f"{base}/_emuplane/lambda-url/{url_id}/"

    return _rewrite_json(payload, change, None)


def _rewrite_appsync(payload: bytes, base: str) -> bytes:
    def walk(node, change):
        if isinstance(node, dict):
            uris = node.get("uris")
            if isinstance(uris, dict):
                uris["GRAPHQL"] = change("GRAPHQL", uris.get("GRAPHQL", ""))
            for value in node.values():
                walk(value, change)
        elif isinstance(node, list):
            for value in node:
                walk(value, change)

    def change(_key, value):
        if not isinstance(value, str):
            return value
        parts = urlsplit(value)
        if not APPSYNC_HOST.match(parts.netloc):
            return value
        api_id = parts.netloc.split(".", 1)[0]
        return f"{base}/_emuplane/appsync/{api_id}/graphql"

    return _rewrite_json(payload, change, walk)


def _rewrite_aoss(payload: bytes, base: str) -> bytes:
    def change(key, value):
        if key not in ("collectionEndpoint", "dashboardEndpoint") or not isinstance(value, str):
            return value
        parts = urlsplit(value)
        match = AOSS_HOST.match(parts.netloc)
        if not match:
            return value
        collection, region = match.group(0).split(".")[:2]
        suffix = "/_dashboards" if key == "dashboardEndpoint" else ""
        return f"{base}/_emuplane/aoss/{collection}/{region}{suffix}"

    return _rewrite_json(payload, change, None)


def _rewrite_alb(payload: bytes, base: str) -> bytes:
    if b"<DNSName>" not in payload:
        return payload
    host, _origin = _gateway_parts(base)

    def replace(match):
        window = payload[max(0, match.start() - 4096) : match.start()]
        names = re.findall(rb"<LoadBalancerName>([^<]+)</LoadBalancerName>", window)
        if not names:
            return match.group(0)
        name = names[-1].decode("utf-8", "replace")
        value = f"{host}/_emuplane/alb/{name}".replace("&", "&amp;").replace("<", "&lt;")
        return b"<DNSName>" + value.encode("utf-8") + b"</DNSName>"

    return re.sub(rb"<DNSName>[^<]*</DNSName>", replace, payload)


def rewrite_public_urls(service: str, payload: bytes, base: str) -> bytes:
    """Emuplane's gateway address in place of the emulator's endpoint inside a response."""
    if not payload or not base or service not in URL_SERVICES:
        return payload
    rewriters = {
        "sqs": _rewrite_sqs,
        "ecr": _rewrite_ecr,
        "apigateway": _rewrite_apigateway,
        "lambda": _rewrite_lambda,
        "appsync": _rewrite_appsync,
        "aoss": _rewrite_aoss,
        "elasticloadbalancing": _rewrite_alb,
    }
    try:
        return rewriters[service](payload, base)
    except Exception:  # a response the gateway cannot read still reaches the client unchanged
        return payload


def _reload_accounts_once() -> None:
    """Re-read the store, rate-limited, so a freshly minted control key becomes known."""
    global _LAST_REFRESH
    now = time.monotonic()
    if now - _LAST_REFRESH < ACCOUNT_REFRESH_SECONDS:
        return
    with _REFRESH_LOCK:
        if time.monotonic() - _LAST_REFRESH < ACCOUNT_REFRESH_SECONDS:
            return
        _LAST_REFRESH = time.monotonic()
        loader = getattr(ACCOUNTS, "_load", None)
        try:
            if loader:
                loader()
        except (OSError, DynamoError):
            pass


def _request_time(value: str) -> datetime | None:
    try:
        return datetime.strptime(value, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


class GatewayHandler(SafeHeaders, BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    # Set per request; a keep-alive connection reuses this handler instance.
    _body_buffer = None

    def log_message(self, fmt: str, *args) -> None:
        line = fmt % args
        if "/metrics" in line:
            return
        log_line("gateway", line, getattr(self, "_amzn_request_id", ""))

    def do_GET(self):
        self._handle()

    do_HEAD = do_GET
    do_PUT = do_GET
    do_POST = do_GET
    do_DELETE = do_GET
    do_PATCH = do_GET
    do_OPTIONS = do_GET

    def _read_body(self) -> bytes:
        """The request body, read once per request so a keep-alive socket is never left dirty."""
        if self._body_buffer is not None:
            return self._body_buffer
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
            self._body_buffer = b"".join(chunks)
        else:
            length = int(self.headers.get("Content-Length") or 0)
            self._body_buffer = self.rfile.read(length) if length else b""
        return self._body_buffer

    def _send(self, status: int, headers: list, body: bytes) -> None:
        self._response_status = status
        self._response_bytes = len(body)
        self.send_response(status)
        for key, value in headers:
            if key.lower() in HOP_BY_HOP or key.lower() in ("content-length", "x-amzn-requestid"):
                continue
            self.send_header(
                str(key).replace("\n", "").replace("\r", ""),
                str(value).replace("\n", "").replace("\r", ""),
            )
        self.send_header("x-amzn-requestid", self._amzn_request_id)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD" and body:
            self.wfile.write(body)

    def _send_redirect(self, location: str) -> None:
        self._response_status = 302
        self.send_response(302)
        self.send_header("x-amzn-requestid", self._amzn_request_id)
        self.send_header("Location", str(location).replace("\n", "").replace("\r", ""))
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _browser_navigation(self) -> bool:
        """A browser asking for a page, rather than a client signing a request."""
        if self.command not in ("GET", "HEAD"):
            return False
        if "authorization" in {name.lower() for name in self.headers}:
            return False
        query = urlsplit(self.path).query.lower()
        if "x-amz-signature" in query or "x-amz-credential" in query:
            return False
        return "text/html" in (self.headers.get("Accept") or "")

    def _root_page(self) -> None:
        """A browser opening the emulator's root is looking for the console, so say where it is."""
        console = html.escape(console_address())
        body = (
            "<!doctype html><meta charset=utf-8><title>Emuplane</title>"
            "<body style='font:15px system-ui;padding:2rem;background:#0f1b2d;color:#e6edf7'>"
            "<h1>This is the emulator's endpoint</h1>"
            "<p>Sign the request with an access key, or open the "
            f"<a style='color:#7cc4ff' href='{console}'>console</a>.</p>"
        ).encode()
        self._send(403, [("Content-Type", "text/html; charset=utf-8")], body)

    def _error(self, status: int, code: str, message: str) -> None:
        body = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            f"<Error><Code>{code}</Code><Message>{html.escape(message)}</Message></Error>"
        ).encode()
        self._send(status, [("Content-Type", "application/xml")], body)

    def _proxy_headers(self, region: str):
        """The headers the emulator sees: a verified control key is rewritten to the account root."""
        headers = {
            key: value
            for key, value in self.headers.items()
            if key.lower() != "x-amzn-requestid"
        }
        if self._control_key:
            headers["Authorization"] = signed.authorization(
                self._verified_service or "s3",
                self._verified_account,
                self._verified_region or region,
            )
        trace = traces.traceparent_header()
        if trace:
            headers["traceparent"] = trace
        headers["x-amzn-requestid"] = self._amzn_request_id
        return headers

    def _public_base(self) -> str:
        """The gateway address a response URL should name: the configured one, else this request's Host."""
        base = (GATEWAY_URL or "").strip().rstrip("/")
        if base:
            return base
        host = (self.headers.get("Host") or "").strip()
        return f"http://{host}" if host else ""

    def _forward(
        self,
        node: dict,
        region: str,
        body: bytes,
        service: str = "",
        account: str = "",
        path: str | None = None,
        upstream_host: str = "",
    ) -> None:
        headers = self._proxy_headers(region)
        if upstream_host:
            headers = {key: value for key, value in headers.items() if key.lower() != "host"}
            headers["Host"] = upstream_host
        target = path if path is not None else self.path
        span = traces.start_client_span(
            "gateway",
            service or self._traffic_service,
            operation=(self.headers.get("X-Amz-Target") or "").strip(),
            method=self.command,
            path=target,
        )
        try:
            status, headers, payload = proxy(node, self.command, target, headers, body)
        except OSError as exc:
            traces.finish_span(span, status=0, account=account, region=region)
            self._error(
                503,
                "ServiceUnavailable",
                f"region {region} is served by {node['name']}, which is "
                f"unreachable: {exc}",
            )
            return
        traces.finish_span(span, status=status, account=account, region=region)
        if self._traffic_service == "sts":
            self._remember_session(status, payload)
        if 200 <= status < 300 and service and service != "s3" and account:
            name = owner_name(self._operation_params(body))
            if name:
                user, _role = self._principal(account)
                OWNERS.record(account, region, service, name, user or "token")
        if 200 <= status < 300 and getattr(self, "_traffic_service", "") == "cloudfront":
            payload = strip_empty_rhp_blocks(payload)
        if 200 <= status < 300:
            payload = rewrite_public_urls(service or self._traffic_service, payload, self._public_base())
        self._send(status, headers, payload)

    def _remember_session(self, status: int, payload: bytes) -> None:
        """Keep a temporary credential the emulator hands out, so its next signature verifies here."""
        if not gateway_auth_enabled() or not 200 <= status < 300:
            return
        fields = _sts_credentials(payload)
        if not fields:
            return
        account, user, role = _session_identity(
            fields.get("arn", ""),
            self._verified_account,
            self._verified_user or "root",
            self._verified_role or "root",
        )
        if not account:
            return
        record = {
            "account": account,
            "secret": fields["secret"],
            "control": False,
            "user": user or "root",
            "role": role or "root",
            "token": fields.get("token", ""),
            "expires": fields.get("expires", 0.0),
            "session": True,
        }
        with STS_SESSIONS_LOCK:
            now = time.time()
            for key in [k for k, value in STS_SESSIONS.items()
                        if value.get("expires") and now > value["expires"]]:
                STS_SESSIONS.pop(key, None)
            STS_SESSIONS[fields["key"]] = record

    def _operation_params(self, body: bytes) -> dict:
        """The request's own parameters, for the owner audit: a JSON body or a query form."""
        if not body:
            return {}
        if self.headers.get("X-Amz-Target"):
            try:
                value = json.loads(body)
            except ValueError:
                return {}
            return value if isinstance(value, dict) else {}
        parsed = parse_qs(body.decode("utf-8", "replace"), keep_blank_values=True)
        return {key: values[0] for key, values in parsed.items() if key not in ("Action", "Version")}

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

    def _internal_traffic(self) -> None:
        """The gateway's own record, for the split console. Only the shared control token may read it."""
        expected = control_token_value()
        given = self.headers.get("Authorization", "")
        provided = given[7:].strip() if given.lower().startswith("bearer ") else ""
        authorized = bool(expected) and bool(provided) and hmac.compare_digest(
            provided.encode("utf-8", "replace"), expected.encode("utf-8")
        )
        if not authorized:
            self._send(403, [("Content-Type", "application/json")], b'{"error":"forbidden"}')
            return
        if self.command not in ("GET", "HEAD"):
            self._send(
                405,
                [("Content-Type", "application/json"), ("Allow", "GET")],
                b'{"error":"method not allowed"}',
            )
            return
        query = urlsplit(self.path).query
        params = parse_qs(query)
        entries, latest = TRAFFIC.page(
            account=(params.get("account") or [""])[0].strip(),
            **traffic.page_params(query),
        )
        payload = json.dumps(
            {
                "entries": entries,
                "latest": latest,
                "capacity": TRAFFIC.capacity,
                "buffered": len(TRAFFIC),
            }
        ).encode()
        self._send(200, [("Content-Type", "application/json")], payload)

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
        forwarded = {
            key: value
            for key, value in self.headers.items()
            if key.lower() != "x-amzn-requestid"
        }
        forwarded["Host"] = f"{account}.dkr.ecr.{region}.{host}"
        forwarded["x-amzn-requestid"] = self._amzn_request_id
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
        self._body_buffer = None
        started = time.monotonic()
        self._response_status = 0
        self._response_bytes = 0
        self._amzn_request_id = request_id_from_headers(self.headers)
        self._request_id = self._amzn_request_id
        self._request_body = b""
        self._request_bytes = 0
        self._verified_account = ""
        self._verified_region = ""
        self._verified_service = ""
        self._verified_user = ""
        self._verified_role = ""
        self._control_key = False
        self._skip_traffic = False
        self._skip_metrics = False
        self._sts_action = ""
        self._traffic_service = ""
        self._traffic_account = ""
        self._traffic_region = ""
        self._traffic_bucket = ""
        self._traffic_key = ""
        prefix = gateway_path_prefix()
        internal_path = urlsplit(strip_path_prefix(self.path, prefix) if prefix else self.path).path
        tracked = internal_path not in ("/metrics", traffic.INTERNAL_PATH)
        if tracked:
            metrics.inc_in_flight("gateway")
        span = (
            traces.start_span("gateway", self.command, internal_path, self.headers)
            if tracked
            else None
        )
        try:
            self._dispatch()
        finally:
            if tracked:
                metrics.dec_in_flight("gateway")
            self._record(started)
            traces.finish_span(
                span,
                status=self._response_status,
                service=self._traffic_service or "other",
                account=self._traffic_account,
                region=self._traffic_region,
            )

    def _record(self, started: float) -> None:
        if not self._skip_metrics:
            metrics.record_http(
                surface="gateway",
                method=self.command,
                service=self._traffic_service or "other",
                status=self._response_status,
                duration=time.monotonic() - started,
            )
        debug_line(
            "gateway",
            "request complete",
            request_id=getattr(self, "_amzn_request_id", ""),
            method=self.command,
            path=self.path,
            service=self._traffic_service or "other",
            status=self._response_status,
            duration_ms=round((time.monotonic() - started) * 1000, 3),
        )
        if self._skip_traffic:
            return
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
            emit(f"gateway: traffic record failed: {exc}")

    def _credential(self) -> dict:
        """The SigV4 credential on this request: the header form, else a presigned query."""
        auth = (self.headers.get("Authorization") or "").strip()
        if auth.startswith("AWS4-HMAC-SHA256 "):
            fields = {}
            for part in auth[len("AWS4-HMAC-SHA256 ") :].split(","):
                name, _, value = part.strip().partition("=")
                fields[name.strip().lower()] = value.strip()
            credential = fields.get("credential", "")
            signature = fields.get("signature", "")
            signed_headers = fields.get("signedheaders", "host")
            presigned = False
        else:
            params = dict(parse_qsl(urlsplit(self.path).query, keep_blank_values=True))
            if params.get("X-Amz-Algorithm") != "AWS4-HMAC-SHA256":
                return {}
            credential = params.get("X-Amz-Credential", "")
            signature = params.get("X-Amz-Signature", "")
            signed_headers = params.get("X-Amz-SignedHeaders", "host")
            presigned = True
        parts = credential.split("/")
        if len(parts) != 5 or parts[-1] != "aws4_request" or not signature:
            return {}
        return {
            "key": parts[0],
            "day": parts[1],
            "region": parts[2],
            "service": parts[3],
            "signature": signature,
            "signed_headers": signed_headers,
            "presigned": presigned,
        }

    def _principal(self, account: str) -> tuple[str, str]:
        """The caller as (user, role); without verification the account-id marker is the root identity."""
        if self._verified_role:
            return self._verified_user or "root", self._verified_role
        cred = self._credential()
        if cred.get("key") == account:
            return "root", "root"
        return "", ""

    def _verify(self, body: bytes) -> tuple[bool, str, str, dict]:
        """Whether the request carries a signature this deployment can verify, and for whom."""
        headers = {name.lower(): value for name, value in self.headers.items()}
        cred = self._credential()
        if not cred:
            return False, "AccessDenied", "anonymous requests are not accepted", {}
        record = ACCOUNTS.credential_for_key(cred["key"])
        if not record:
            _reload_accounts_once()
            record = ACCOUNTS.credential_for_key(cred["key"])
        if not record:
            record = _session_for(cred["key"])
        if not record or not record.get("secret"):
            return (
                False,
                "InvalidAccessKeyId",
                f"the access key {cred['key']} is not known here",
                {},
            )
        split = urlsplit(self.path)
        params = dict(parse_qsl(split.query, keep_blank_values=True))
        if record.get("session"):
            if cred["presigned"]:
                supplied = params.get("X-Amz-Security-Token", "")
            else:
                supplied = headers.get("x-amz-security-token", "")
            if not supplied:
                return (
                    False,
                    "InvalidAccessKeyId",
                    f"the access key {cred['key']} is not known here",
                    {},
                )
            if record.get("token") and not hmac.compare_digest(record["token"], supplied):
                return (
                    False,
                    "InvalidToken",
                    "The security token included in the request is invalid",
                    {},
                )
            expires = record.get("expires") or 0.0
            if expires and time.time() > expires:
                return (
                    False,
                    "ExpiredToken",
                    "The security token included in the request is expired",
                    {},
                )
        stamp = (headers.get("x-amz-date") or "").strip()
        if not stamp:
            stamp = params.get("X-Amz-Date", "")
        if not stamp:
            return False, "SignatureDoesNotMatch", "x-amz-date is missing", {}
        signed_at = _request_time(stamp)
        if signed_at is None or stamp[:8] != cred["day"]:
            return (
                False,
                "SignatureDoesNotMatch",
                "the request date does not match the credential scope",
                {},
            )
        now = datetime.now(timezone.utc)
        if cred["presigned"]:
            expires = params.get("X-Amz-Expires", "")
            if not expires.isdigit() or not 0 < int(expires) <= MAX_PRESIGN_SECONDS:
                return False, "AuthorizationQueryParametersError", "X-Amz-Expires is invalid", {}
            if now > signed_at + timedelta(seconds=int(expires)):
                return False, "AccessDenied", "Request has expired", {}
        elif abs(now - signed_at) > MAX_CLOCK_SKEW:
            return (
                False,
                "RequestTimeTooSkewed",
                "The difference between the request time and the current time is too large.",
                {},
            )
        payload = (headers.get("x-amz-content-sha256") or "").strip()
        if not payload:
            payload = hashlib.sha256(body or b"").hexdigest()
        elif re.fullmatch(r"[0-9a-fA-F]{64}", payload):
            if hashlib.sha256(body or b"").hexdigest() != payload.lower():
                return (
                    False,
                    "XAmzContentSHA256Mismatch",
                    "the body does not match the x-amz-content-sha256 header",
                    {},
                )
        path = split.path or "/"
        if cred["presigned"]:
            pairs = [
                (name, value)
                for name, value in parse_qsl(split.query, keep_blank_values=True)
                if name != "X-Amz-Signature"
            ]
            query = urlencode(sorted(pairs), quote_via=quote)
        else:
            query = signed.canonical_query(split.query)
        canonical_headers = "".join(
            f"{name}:{(headers.get(name) or '').strip()}\n"
            for name in cred["signed_headers"].split(";")
        )
        canonical_request = "\n".join(
            [
                self.command,
                quote(path),
                query,
                canonical_headers,
                cred["signed_headers"],
                payload,
            ]
        )
        scope = f"{cred['day']}/{cred['region']}/{cred['service']}/aws4_request"
        to_sign = "\n".join(
            [
                "AWS4-HMAC-SHA256",
                stamp,
                scope,
                hashlib.sha256(canonical_request.encode()).hexdigest(),
            ]
        )
        key = signed.signing_key(
            record["secret"], cred["day"], cred["region"], cred["service"]
        )
        expected = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, cred["signature"]):
            return (
                False,
                "SignatureDoesNotMatch",
                "the request signature we calculated does not match the one you provided",
                {},
            )
        return True, "", "", {**record, "region": cred["region"], "service": cred["service"]}

    def _dispatch(self) -> None:
        body = self._read_body()
        self._request_body = body
        self._request_bytes = len(body)
        # The split console reads this process's record here, before the SigV4/S3 routing
        # so the reserved path can never be mistaken for a bucket.
        prefix = gateway_path_prefix()
        internal = strip_path_prefix(self.path, prefix) if prefix else self.path
        if urlsplit(internal).path == "/metrics":
            self._skip_traffic = True
            self._skip_metrics = True
            status, headers, payload = metrics.http_response(self.headers.get("Authorization", ""))
            self._send(status, headers, payload)
            return
        if urlsplit(internal).path == traffic.INTERNAL_PATH:
            self._skip_traffic = True
            self._skip_metrics = True
            self._internal_traffic()
            return
        # A browser reached an address the console used to serve at the root: send it onward
        # before the SigV4 gate, which an unsigned page load would otherwise refuse.
        if self._browser_navigation():
            prefix = gateway_path_prefix()
            path = strip_path_prefix(self.path, prefix) if prefix else self.path
            if urlsplit(path).path in ("", "/"):
                return self._root_page()
            target = console_redirect(path)
            if target:
                query = urlsplit(path).query
                return self._send_redirect(target + (f"?{query}" if query else ""))
        # The registry authenticates a Docker client with its own Basic credential, so it is
        # dispatched before the SigV4 gate — otherwise the login challenge never reaches it.
        prefix = gateway_path_prefix()
        registry_path = strip_path_prefix(self.path, prefix) if prefix else self.path
        if is_registry_path(registry_path):
            self.path = registry_path
            self._dispatch_registry(body)
            return
        self._sts_action = _sts_action(self.command, self.headers, self.path, body)
        public = public_data_plane(internal, self.headers.get("Host", ""))
        if gateway_auth_enabled():
            anonymous = not self._credential()
            ok, code, message, record = self._verify(body)
            if not ok:
                allowed_public = public is not None and anonymous and code == "AccessDenied"
                if not allowed_public and (
                    code != "AccessDenied" or self._sts_action not in PUBLIC_STS_ACTIONS
                ):
                    self._error(403, code, message)
                    return
            else:
                self._verified_account = record["account"]
                self._verified_region = record.get("region", "")
                self._verified_service = record.get("service", "")
                self._verified_user = record.get("user", "")
                self._verified_role = record.get("role", "")
                self._control_key = bool(record.get("control"))
        # Verify first: a client signs the public path, then the gateway forwards the stripped one.
        if prefix:
            self.path = strip_path_prefix(self.path, prefix)
        region, service = detect_region_service(self.headers, urlsplit(self.path).query)
        if self._sts_action in PUBLIC_STS_ACTIONS:
            service = "sts"
        if public:
            service = public["service"]
            if public.get("region"):
                region = public["region"]
        account = request_account(self.headers, urlsplit(self.path).query)
        if self._verified_account:
            account = self._verified_account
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
                emit(
                    f"gateway: enabled {region} for {owner.get('alias', account)} on first use"
                )

        if public:
            node = primary_node() if service in GLOBAL_SERVICES else node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            self._forward(
                node,
                region,
                body,
                service,
                account,
                path=public["path"],
                upstream_host=public.get("host", ""),
            )
            return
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
            self._forward(node, region, body, service, account)
            return

        bucket, key, query, _ = s3_target(self.path, self.headers.get("Host", ""))
        self._traffic_bucket = bucket or ""
        self._traffic_key = key
        if not bucket:
            if not account:
                # ListBuckets is account-scoped, so the emulator's bucket-scoped anonymous gate never sees it.
                if "text/html" in (self.headers.get("Accept") or ""):
                    return self._root_page()
                console = console_address()
                self._error(
                    403,
                    "AccessDenied",
                    "no access key to list buckets: this request names no account, "
                    f"so sign it with an access key or open the console at {console}",
                )
                return
            node = node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            self._forward(node, region, body, "s3", account)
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
                    node, self.command, self.path, self._proxy_headers(region), body
                )
            except OSError as exc:
                if reserved:
                    release_across(bucket)
                self._error(503, "ServiceUnavailable", f"{node['name']} unreachable: {exc}")
                return
            if not 200 <= status < 300 and reserved:
                release_across(bucket)
            if 200 <= status < 300:
                user, _role = self._principal(account)
                OWNERS.record(account, region, "s3", bucket, user or "token")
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
                    node, self.command, self.path, self._proxy_headers(region), body
                )
            except OSError as exc:
                self._error(503, "ServiceUnavailable", f"{node['name']} unreachable: {exc}")
                return
            if 200 <= status < 300:
                release_across(bucket)
            self._send(status, headers, payload)
            return

        # The setting lives on the claim: the emulator takes MfaDelete and never answers it, so the
        # gateway persists it on the way through and puts it back on a versioning read.
        if not key and "versioning" in params:
            match = re.search(
                r"<MfaDelete>\s*([A-Za-z]+)\s*</MfaDelete>",
                body.decode("utf-8", "replace"),
            )
            requested = match.group(1) if match else ""
            entry = bucket_owner(bucket)
            node = node_by_name(entry["node"]) if entry else node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            try:
                status, out_headers, payload = proxy(
                    node, self.command, self.path, self._proxy_headers(region), body
                )
            except OSError as exc:
                self._error(503, "ServiceUnavailable", f"{node['name']} unreachable: {exc}")
                return
            if 200 <= status < 300:
                if requested:
                    record_mfa_delete(bucket, region, account, requested)
                elif (
                    self.command == "GET"
                    and bucket_mfa_delete(bucket) == "Enabled"
                    and b"<MfaDelete>" not in payload
                ):
                    payload = payload.replace(
                        b"</VersioningConfiguration>",
                        b"<MfaDelete>Enabled</MfaDelete></VersioningConfiguration>",
                        1,
                    )
            self._send(status, out_headers, payload)
            return

        entry = bucket_owner(bucket)
        node = node_by_name(entry["node"]) if entry else node_by_region(region)
        if node is None:
            self._error(503, "ServiceUnavailable", "no emulator is configured")
            return
        self._forward(node, region, body, "s3", account)
