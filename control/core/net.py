"""The two addresses the control publishes, and where it sends its own emulator calls."""

from __future__ import annotations

import http.client
import os
import secrets
import ssl
from pathlib import Path
from urllib.parse import urlsplit

CONTROL_PORT = 4570
GATEWAY_PORT = 4571


def backend_tls_verify() -> bool:
    """Whether the emulator's certificate is verified; off for the self-signed default."""
    value = os.environ.get("EP_BACKEND_TLS_VERIFY", "off").strip().lower()
    return value not in {"", "off", "0", "false", "no"}


def _tls_context() -> ssl.SSLContext:
    context = ssl.create_default_context()
    if not backend_tls_verify():
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
    return context


def otlp_tls_verify() -> bool:
    """Whether OTLP/HTTP exports verify certificates; on unless EP_OTEL_TLS_VERIFY is off."""
    value = os.environ.get("EP_OTEL_TLS_VERIFY", "on").strip().lower()
    return value not in {"off", "0", "false", "no"}


def otlp_tls_context() -> ssl.SSLContext:
    """TLS context for OTLP/HTTP exports, with an optional OTEL_EXPORTER_OTLP_CERTIFICATE CA."""
    cafile = os.environ.get("OTEL_EXPORTER_OTLP_CERTIFICATE", "").strip() or None
    context = ssl.create_default_context(cafile=cafile)
    if not otlp_tls_verify():
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
    return context


def connection(url, timeout: float) -> http.client.HTTPConnection:
    """One connection for a parsed URL: HTTPS when it says so, verified per `EP_BACKEND_TLS_VERIFY`."""
    if url.scheme == "https":
        return http.client.HTTPSConnection(
            url.hostname, url.port or 443, timeout=timeout, context=_tls_context()
        )
    return http.client.HTTPConnection(url.hostname, url.port or 80, timeout=timeout)


def url_host(url) -> str:
    """The `Host` header for a parsed URL, with the scheme's default port."""
    return f"{url.hostname}:{url.port or (443 if url.scheme == 'https' else 80)}"


def client_endpoint() -> str:
    """Where the control sends its own emulator calls: its gateway, never the emulator itself."""
    return gateway_endpoint() or f"http://127.0.0.1:{CONTROL_PORT}"


def gateway_endpoint() -> str:
    """The gateway this deployment reaches, or empty when the control is its own gateway."""
    return os.environ.get("EP_CLIENT_URL", "").strip().rstrip("/")


def store_account() -> str:
    return os.environ.get("EP_STORE_ACCOUNT") or "111111111111"


def store_region() -> str:
    return os.environ.get("EP_STORE_REGION") or "us-east-1"


def _token_from(prefix: str) -> str:
    """The value `prefix` carries, else the file `prefix_FILE` names, stripped."""
    token = os.environ.get(prefix, "").strip()
    if token:
        return token
    path = os.environ.get(f"{prefix}_FILE", "").strip()
    if not path:
        return ""
    try:
        return Path(path).read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def api_token_value() -> str:
    """The control API's bearer token: `EP_API_TOKEN`, else the file `EP_API_TOKEN_FILE` names."""
    return _token_from("EP_API_TOKEN")


def control_token_value() -> str:
    """The secret the per-account control keys are derived from.

    `EP_CONTROL_TOKEN`/`EP_CONTROL_TOKEN_FILE`, or the legacy `EP_API_TOKEN` pair that once
    carried both jobs, so an install that has not split its tokens keeps working.
    """
    return _token_from("EP_CONTROL_TOKEN") or api_token_value()


_GENERATED_CONTROL_TOKEN = ""


def generated_control_token() -> str:
    """A process-local control token, generated on first use.

    A Docker/Podman single process (`EP_ROLE=all`) is its own gateway: it signs an emulator
    call at `EP_CLIENT_URL` and verifies it in the same process, so one generated value is
    enough. A split install may not use this one — `api_token.require_shared` refuses to
    start when the two processes have no configured value to share.
    """
    global _GENERATED_CONTROL_TOKEN
    if not _GENERATED_CONTROL_TOKEN:
        _GENERATED_CONTROL_TOKEN = secrets.token_urlsafe(32)
    return _GENERATED_CONTROL_TOKEN


def gateway_auth_enabled() -> bool:
    """Whether the control signs, and the gateway verifies, real SigV4 credentials.

    Off until the verifier and the credential rewrite ship in the same image; the release
    that carries them flips this default to `on`.
    """
    return os.environ.get("EP_GATEWAY_AUTH", "off").strip().lower() not in {
        "off",
        "0",
        "false",
        "no",
    }


def gateway_path_prefix() -> str:
    """The public path prefix the gateway strips after verifying a request."""
    return os.environ.get("EP_GATEWAY_PATH_PREFIX", "").strip().rstrip("/")


def strip_path_prefix(path: str, prefix: str) -> str:
    """Strip the public prefix; a client signs the public path, the emulator sees the rest."""
    if not prefix:
        return path
    split = urlsplit(path)
    if split.path == prefix or split.path.startswith(prefix + "/"):
        stripped = split.path[len(prefix):] or "/"
        return stripped + ("?" + split.query if split.query else "")
    return path
