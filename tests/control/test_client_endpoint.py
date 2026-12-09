"""The control's own store reads go direct; client calls go through the gateway."""

from __future__ import annotations

from conftest import ACCOUNT


def test_the_client_endpoint_is_the_own_port_by_default(state, monkeypatch):
    monkeypatch.delenv("EP_CLIENT_URL", raising=False)
    assert state.client_endpoint() == "http://127.0.0.1:4570"


def test_a_deployment_can_name_the_gateway(state, monkeypatch):
    monkeypatch.setenv("EP_CLIENT_URL", "http://gateway:4571/")
    assert state.client_endpoint() == "http://gateway:4571"


def test_the_store_defaults_to_the_backend_url(state, monkeypatch):
    from core.dynamo import Dynamo

    monkeypatch.delenv("EP_STORE_URL", raising=False)
    monkeypatch.setenv("EP_BACKEND_URL", "http://emulator.test:4566")
    monkeypatch.setenv("EP_CLIENT_URL", "http://gateway:4571")
    store = Dynamo()
    assert store.endpoint == "http://emulator.test:4566"
    assert store.via_gateway is False


def test_the_store_falls_back_to_the_gateway_without_a_backend(state, monkeypatch):
    from core.dynamo import Dynamo

    monkeypatch.delenv("EP_STORE_URL", raising=False)
    monkeypatch.delenv("EP_BACKEND_URL", raising=False)
    monkeypatch.setenv("EP_CLIENT_URL", "http://gateway:4571")
    assert Dynamo().endpoint == "http://gateway:4571"


def test_a_named_store_endpoint_wins(state, monkeypatch):
    from core.dynamo import Dynamo

    monkeypatch.setenv("EP_CLIENT_URL", "http://gateway:4571")
    monkeypatch.setenv("EP_STORE_URL", "http://store.test:8000")
    assert Dynamo().endpoint == "http://store.test:8000"


def test_a_console_read_traverses_the_gateway(gateway, state, monkeypatch):
    """The gateway is a real process in front of the stand-in, so the read is one hop further."""
    monkeypatch.setenv("EP_CLIENT_URL", f"http://{gateway}")
    status, text = state.signed_rest("s3", ACCOUNT, "us-east-1", "GET", "/")
    assert status == 200, text
    assert "ListAllMyBucketsResult" in text
