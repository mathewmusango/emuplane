"""The gateway verifies SigV4 before it forwards, and knows whose key it is."""

from __future__ import annotations

import types

import gateway
import core.signed as signed

SECRET = "s3cr3t-value"
RECORD = {"account": "123456789012", "secret": SECRET, "control": True}


def _gateway(monkeypatch, record=RECORD):
    monkeypatch.setattr(
        gateway,
        "ACCOUNTS",
        types.SimpleNamespace(
            credential_for_key=lambda key: record if key == "AKIAEXAMPLE" else {}
        ),
    )


def _stub(headers, path="/?x-id=ListBuckets", command="GET"):
    stub = types.SimpleNamespace(command=command, path=path, headers=headers)
    stub._credential = lambda: gateway.GatewayHandler._credential(stub)
    return stub


def _signed(body=b"", path="/", query="x-id=ListBuckets", method="GET", service="s3"):
    return signed.sign(
        "AKIAEXAMPLE", SECRET, "gateway:4571", method, path, query, body,
        "us-east-1", service,
    )


def test_a_valid_signature_passes_and_names_the_control_key(monkeypatch):
    _gateway(monkeypatch)
    ok, code, message, record = gateway.GatewayHandler._verify(_stub(_signed()), b"")
    assert ok, (code, message)
    assert record["account"] == "123456789012"
    assert record["control"] is True
    assert record["service"] == "s3"


def test_a_tampered_body_does_not_verify(monkeypatch):
    _gateway(monkeypatch)
    headers = _signed(body=b'{"a":1}', path="/", query="", method="POST", service="dynamodb")
    stub = _stub(headers, path="/", command="POST")
    ok, code, _message, _record = gateway.GatewayHandler._verify(stub, b'{"a":2}')
    assert not ok and code == "XAmzContentSHA256Mismatch"


def test_an_unknown_key_is_refused(monkeypatch):
    _gateway(monkeypatch, record={})
    ok, code, _message, _record = gateway.GatewayHandler._verify(_stub(_signed()), b"")
    assert not ok and code == "InvalidAccessKeyId"


def test_an_anonymous_request_is_refused(monkeypatch):
    _gateway(monkeypatch)
    ok, code, _message, _record = gateway.GatewayHandler._verify(_stub({}), b"")
    assert not ok and code == "AccessDenied"


def test_an_iam_key_is_not_the_controls(monkeypatch):
    _gateway(monkeypatch, record={**RECORD, "control": False})
    ok, _code, _message, record = gateway.GatewayHandler._verify(_stub(_signed()), b"")
    assert ok and record["control"] is False
