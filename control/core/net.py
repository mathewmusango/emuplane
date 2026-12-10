"""The two addresses the control publishes, and where it sends its own emulator calls."""

from __future__ import annotations

import http.client
import os
import ssl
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
