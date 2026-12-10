"""The first-setup job reaches the emulator itself, not the gateway that waits on it.

`Dynamo()` used to read `EP_BACKEND_URL`; after #435 it falls back to the client
endpoint (the gateway), which does not exist yet when the tables are created. The
job must name its endpoint, so both table paths take `endpoint()`.

Run in a subprocess: this suite swaps `store` for a stand-in, and the job imports
the real one, so importing `apply` in-process would read the stand-in.
"""

from __future__ import annotations

import os
import subprocess
import sys
import textwrap
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent


def test_both_table_paths_read_the_store_at_the_backend():
    source = textwrap.dedent(
        """
        import apply

        seen = []

        class FakeDynamo:
            def __init__(self, endpoint=None, *args, **kwargs):
                seen.append(endpoint)

            def table_exists(self, name):
                return True

            def call(self, operation, payload):
                return {}

        apply.Dynamo = FakeDynamo
        apply.status = lambda: ""
        apply.missing_tables()
        apply.drop_tables()
        print(seen)
        """
    )
    env = {
        **os.environ,
        "EP_BACKEND_URL": "http://emulator:4566",
        "EP_STORE_URL": "",
        "EP_CLIENT_URL": "",
    }
    result = subprocess.run(
        [sys.executable, "-c", source],
        cwd=ROOT / "bootstrap",
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    last = result.stdout.strip().splitlines()[-1]
    assert last == "['http://emulator:4566', 'http://emulator:4566']"


def test_the_bootstrap_speaks_https_when_the_store_url_does():
    """`EP_BACKEND_TLS_VERIFY=off` skips verification; the scheme picks the connection."""
    source = textwrap.dedent(
        """
        import os
        from urllib.parse import urlsplit

        import apply

        os.environ["EP_BACKEND_TLS_VERIFY"] = "off"
        https = apply._connection(urlsplit("https://emulator:4566"))
        http = apply._connection(urlsplit("http://emulator:4566"))
        print(type(https).__name__, https.port, https._context.check_hostname, type(http).__name__)
        """
    )
    env = {**os.environ, "EP_BACKEND_URL": "https://emulator:4566"}
    result = subprocess.run(
        [sys.executable, "-c", source],
        cwd=ROOT / "bootstrap",
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert result.stdout.strip() == "HTTPSConnection 4566 False HTTPConnection"
