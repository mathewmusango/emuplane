"""Importing the control must not touch the store: every other role waits on that."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

CONTROL = Path(__file__).resolve().parent.parent.parent / "control"


def _env(wait: int = 0) -> dict[str, str]:
    """The two public addresses the module requires, pointed at a port nothing listens on."""
    return {
        **os.environ,
        "EP_BACKEND_URL": "http://127.0.0.1:1",
        # The control's own calls go to the gateway; point that at the dead port too.
        "EP_CLIENT_URL": "http://127.0.0.1:1",
        "EP_GATEWAY_URL": "http://localhost:4571",
        "EP_CONSOLE_URL": "http://localhost:4570",
        # No wait by default: the test asks what happens when the store never arrives.
        "EP_STARTUP_WAIT_SECONDS": str(wait),
    }


def _run(source: str, wait: int = 0) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, "-c", source],
        cwd=CONTROL,
        env=_env(wait),
        capture_output=True,
        text=True,
        timeout=60,
    )


def test_import_needs_no_store():
    """`import app` succeeds against an endpoint with nothing listening."""
    result = _run("import app")
    assert result.returncode == 0, result.stdout + result.stderr


def test_a_missing_store_still_stops_startup_once_the_wait_expires():
    """Waiting is a courtesy to a slow neighbour, not permission to serve without one."""
    result = _run("import app; app.main()")
    assert result.returncode == 1
    assert "cannot reach the store" in result.stdout + result.stderr


def test_a_gateway_role_imports_no_console_module():
    """The gateway role must not pull the console in: a per-role image leaves those modules out."""
    names = ["console", "buckets", "s3extra", "accesspoints", "ecr_sizes", "mail", "totp", "web"]
    source = (
        "import sys, app; app.endpoints('gateway'); "
        f"print(sorted(m for m in {names!r} if m in sys.modules))"
    )
    result = _run(source)
    assert result.returncode == 0, result.stdout + result.stderr
    assert result.stdout.strip() == "[]", result.stdout
