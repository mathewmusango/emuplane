"""The two addresses the control publishes, and where it sends its own emulator calls."""

from __future__ import annotations

import os
from urllib.parse import urlsplit

CONTROL_PORT = 4570
GATEWAY_PORT = 4571


def client_endpoint() -> str:
    """Where the control sends its own emulator calls: its gateway, never the emulator itself."""
    return gateway_endpoint() or f"http://127.0.0.1:{GATEWAY_PORT}"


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
