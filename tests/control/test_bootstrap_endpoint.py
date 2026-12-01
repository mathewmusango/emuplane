"""The first-setup job reaches the emulator itself, not the gateway that waits on it.

`Dynamo()` used to read `EP_BACKEND_URL`; after #435 it falls back to the client
endpoint (the gateway), which does not exist yet when the tables are created. The
job must name its endpoint, so both table paths take `endpoint()`.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent


def _apply():
    spec = importlib.util.spec_from_file_location(
        "bootstrap_apply", ROOT / "bootstrap" / "apply.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_both_table_paths_read_the_store_at_the_backend(monkeypatch):
    apply = _apply()
    seen = []

    class FakeDynamo:
        def __init__(self, endpoint=None, *args, **kwargs):
            seen.append(endpoint)

        def table_exists(self, name):
            return True

        def call(self, operation, payload):
            return {}

    monkeypatch.setattr(apply, "Dynamo", FakeDynamo)
    monkeypatch.setattr(apply, "status", lambda: "")
    monkeypatch.setenv("EP_BACKEND_URL", "http://emulator:4566")
    monkeypatch.delenv("EP_STORE_URL", raising=False)
    monkeypatch.delenv("EP_CLIENT_URL", raising=False)

    apply.missing_tables()
    apply.drop_tables()

    assert seen == ["http://emulator:4566", "http://emulator:4566"]
