#!/usr/bin/env python3
"""The control's API bearer token: `token.py --status` or `--rotate`, or `EP_API_TOKEN`/`EP_API_TOKEN_FILE` hashed in the `settings` store on boot."""

from __future__ import annotations

import os
import secrets
import sys
from datetime import datetime, timezone
from pathlib import Path

from core.net import control_token_value, gateway_auth_enabled
from dynamo import DynamoError
from store import Store
from token_digest import digest

KEY = "admin_token"


def load(store: Store) -> dict:
    return store.payloads("settings").get(KEY) or {}


def source() -> str:
    """Where the deployment supplied the token: the setting's name, or empty when it supplied none."""
    if os.environ.get("EP_API_TOKEN", "").strip():
        return "EP_API_TOKEN"
    return "EP_API_TOKEN_FILE" if os.environ.get("EP_API_TOKEN_FILE", "").strip() else ""


def configured() -> str:
    """The deployment's token: `EP_API_TOKEN`, else the file `EP_API_TOKEN_FILE` names, stripped."""
    token = os.environ.get("EP_API_TOKEN", "").strip()
    if token:
        return token
    path = os.environ.get("EP_API_TOKEN_FILE", "").strip()
    if not path:
        return ""
    try:
        return Path(path).read_text(encoding="utf-8").strip()
    except OSError:
        print(f"api_token: cannot read EP_API_TOKEN_FILE at {path}", file=sys.stderr)
        return ""


def require_shared(role: str) -> None:
    """Refuse a split install whose gateway authenticates but has no control token to sign with.

    The console signs its emulator calls with a key derived from this token, and the gateway
    verifies with the same one, so the two processes must share a value the deployment supplied.
    A single-process (`all`) role derives and verifies in one process and needs none.
    """
    if role == "all" or not gateway_auth_enabled() or control_token_value():
        return
    raise SystemExit(
        "control: EP_GATEWAY_AUTH is on but no EP_CONTROL_TOKEN or EP_CONTROL_TOKEN_FILE is set; "
        "the web and gateway processes must share one control token "
        "(the chart generates one unless global.tokens.control.mode is manual)"
    )


def apply(store: Store | None = None) -> str:
    """Boot: hash the deployment's API token into the store, which stays the single source of truth."""
    token = configured()
    if not token:
        return ""
    store = store or Store()
    wanted = digest(token)
    previous = load(store)
    if previous.get("hash") == wanted:
        return wanted
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    store.put(
        "settings",
        KEY,
        {
            "hash": wanted,
            "created_at": previous.get("created_at") or now,
            "rotations": int(previous.get("rotations", 0)) + (1 if previous.get("hash") else 0),
        },
    )
    return wanted


def banner() -> str:
    """The startup banner's phrase: `set` when the store holds a digest, whatever supplied it."""
    try:
        record = load(Store())
    except (OSError, DynamoError):
        return "unset"
    return "set" if record.get("hash") else "unset"


def status() -> int:
    record = load(Store())
    if not record.get("hash"):
        print("token: none set — bearer API access is off")
        return 0
    supplied = source()
    print(
        "token: set "
        f"(created {record.get('created_at', 'unknown')}, "
        f"rotations {record.get('rotations', 0)}"
        f"{', from ' + supplied if supplied else ''})"
    )
    return 0


def rotate() -> int:
    supplied = source()
    if supplied:
        print(
            f"token: {supplied} supplies the token, so a rotation would be replaced at the "
            "next start; update the secret and restart instead",
            file=sys.stderr,
        )
        return 1
    store = Store()
    previous = load(store)
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    store.put(
        "settings",
        KEY,
        {
            "hash": digest(token),
            "created_at": now,
            "rotations": int(previous.get("rotations", 0)) + 1,
        },
    )
    # Shown once, on stdout, to whoever asked for the rotation. Nothing logs it.
    print(token)
    print(
        "token rotated: store this value, it is not retrievable "
        "(only a hash is kept)",
        file=sys.stderr,
    )
    return 0


def main() -> int:
    if "--status" in sys.argv[1:]:
        return status()
    if "--rotate" in sys.argv[1:]:
        return rotate()
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
