"""The two addresses the control publishes, and where it sends its own emulator calls."""

from __future__ import annotations

import os

CONTROL_PORT = 4570
GATEWAY_PORT = 4571


def client_endpoint() -> str:
    """Where the control sends its own emulator calls: its gateway, never the emulator itself."""
    return (
        os.environ.get("EP_CLIENT_URL", "").strip().rstrip("/")
        or f"http://127.0.0.1:{GATEWAY_PORT}"
    )
