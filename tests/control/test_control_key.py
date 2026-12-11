"""The control key is derived from the deployment token, not minted into the store."""

from __future__ import annotations

from core import dynamo as dynamo_module
from core import state
from core.dynamo import Dynamo
from core.state import Accounts, derived_control_secret

import pytest


@pytest.fixture(autouse=True)
def no_split_control_token(monkeypatch):
    """These tests name the legacy API token; an ambient split token must not shadow it."""
    monkeypatch.delenv("EP_CONTROL_TOKEN", raising=False)
    monkeypatch.delenv("EP_CONTROL_TOKEN_FILE", raising=False)


class _EmptyStore:
    """A fresh deployment's store: no rows, and any write is a mistake."""

    def payloads(self, store):
        return {}


def test_the_control_key_is_derived_from_the_token(monkeypatch):
    monkeypatch.setenv("EP_API_TOKEN", "test-token")
    monkeypatch.delenv("EP_API_TOKEN_FILE", raising=False)
    accounts = Accounts(_EmptyStore())
    key, secret = accounts.control_key("111111111111")
    assert key == "EP111111111111"
    assert secret == derived_control_secret("test-token", "111111111111")
    assert len(secret) == 40


def test_the_gateway_reverses_the_same_secret(monkeypatch):
    monkeypatch.setenv("EP_API_TOKEN", "test-token")
    accounts = Accounts(_EmptyStore())
    record = accounts.credential_for_key("EP111111111111")
    assert record["control"] is True
    assert record["account"] == "111111111111"
    assert record["secret"] == derived_control_secret("test-token", "111111111111")


def test_two_accounts_get_different_secrets(monkeypatch):
    monkeypatch.setenv("EP_API_TOKEN", "test-token")
    accounts = Accounts(_EmptyStore())
    _, first = accounts.control_key("111111111111")
    _, second = accounts.control_key("222222222222")
    assert first != second


def test_the_dynamo_client_receives_the_key_provider():
    assert callable(Dynamo.key_provider)


def test_the_dynamo_call_signs_with_the_derived_key(monkeypatch):
    monkeypatch.setenv("EP_API_TOKEN", "test-token")
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    client = Dynamo(endpoint="http://gateway:4571")
    monkeypatch.setattr(client, "via_gateway", True)
    seen: dict = {}

    class Connection:
        def request(self, method, path, body=None, headers=None):
            seen.update(headers or {})

        def getresponse(self):
            class Response:
                status = 200

                def read(self):
                    return b"{}"

            return Response()

        def close(self):
            pass

    monkeypatch.setattr(dynamo_module, "connection", lambda url, timeout: Connection())
    client.call("Scan", {})
    assert "Credential=EP111111111111/" in seen["Authorization"]


def test_wait_for_store_retries_an_unprovisioned_store(monkeypatch):
    calls = {"n": 0}

    def verify():
        calls["n"] += 1
        if calls["n"] < 2:
            raise state.StoreNotProvisioned("missing tables")

    monkeypatch.setattr(state.DB, "verify_tables", verify)
    monkeypatch.setattr(state.time, "sleep", lambda _seconds: None)
    state.wait_for_store(deadline_seconds=5)
    assert calls["n"] == 2


def test_no_configured_token_still_derives_a_process_local_key(monkeypatch):
    """A single process that is its own gateway signs and verifies with one generated value."""
    for name in ("EP_CONTROL_TOKEN", "EP_CONTROL_TOKEN_FILE", "EP_API_TOKEN", "EP_API_TOKEN_FILE"):
        monkeypatch.delenv(name, raising=False)
    accounts = Accounts(_EmptyStore())
    first = accounts.control_key("111111111111")
    second = accounts.control_key("111111111111")
    assert first[0] == "EP111111111111"
    assert first[1]
    assert first == second


def test_the_control_token_beats_the_legacy_api_token(monkeypatch):
    monkeypatch.setenv("EP_API_TOKEN", "legacy-token")
    monkeypatch.delenv("EP_CONTROL_TOKEN", raising=False)
    accounts = Accounts(_EmptyStore())
    assert accounts.control_key("111111111111")[1] == derived_control_secret(
        "legacy-token", "111111111111"
    )
    monkeypatch.setenv("EP_CONTROL_TOKEN", "control-token")
    assert accounts.control_key("111111111111")[1] == derived_control_secret(
        "control-token", "111111111111"
    )
