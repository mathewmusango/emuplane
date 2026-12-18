"""The gateway verifies SigV4 before it forwards, and knows whose key it is."""

from __future__ import annotations

import hashlib
import hmac
import types
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urlencode

import core.signed as signed
import gateway

SECRET = "s3cr3t-value"
RECORD = {"account": "123456789012", "secret": SECRET, "control": True}


def _gateway(monkeypatch, record=RECORD):
    state = {"record": record}
    monkeypatch.setattr(
        gateway,
        "ACCOUNTS",
        types.SimpleNamespace(
            credential_for_key=lambda key: state["record"] if key == "AKIAEXAMPLE" else {},
            _load=lambda: None,
        ),
    )
    monkeypatch.setattr(gateway, "_LAST_REFRESH", float("-inf"))
    return state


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


def test_a_key_minted_after_boot_is_accepted_after_one_refresh(monkeypatch):
    state = _gateway(monkeypatch, record={})

    def load():
        state["record"] = RECORD

    gateway.ACCOUNTS._load = load
    ok, code, message, record = gateway.GatewayHandler._verify(_stub(_signed()), b"")
    assert ok, (code, message)
    assert record["control"] is True


def test_an_anonymous_request_is_refused(monkeypatch):
    _gateway(monkeypatch)
    ok, code, _message, _record = gateway.GatewayHandler._verify(_stub({}), b"")
    assert not ok and code == "AccessDenied"


def test_an_iam_key_is_not_the_controls(monkeypatch):
    _gateway(monkeypatch, record={**RECORD, "control": False})
    ok, _code, _message, record = gateway.GatewayHandler._verify(_stub(_signed()), b"")
    assert ok and record["control"] is False


def _at(minutes: int):
    return datetime.now(timezone.utc) + timedelta(minutes=minutes)


def _signed_at(now):
    return signed.sign(
        "AKIAEXAMPLE", SECRET, "gateway:4571", "GET", "/", "x-id=ListBuckets",
        b"", "us-east-1", "s3", now,
    )


def test_a_stale_signature_is_refused(monkeypatch):
    _gateway(monkeypatch)
    ok, code, _message, _record = gateway.GatewayHandler._verify(
        _stub(_signed_at(_at(-16))), b""
    )
    assert not ok and code == "RequestTimeTooSkewed"


def test_a_future_signature_is_refused(monkeypatch):
    _gateway(monkeypatch)
    ok, code, _message, _record = gateway.GatewayHandler._verify(
        _stub(_signed_at(_at(16))), b""
    )
    assert not ok and code == "RequestTimeTooSkewed"


def test_a_signature_inside_the_clock_window_passes(monkeypatch):
    _gateway(monkeypatch)
    ok, code, message, _record = gateway.GatewayHandler._verify(
        _stub(_signed_at(_at(-14))), b""
    )
    assert ok, (code, message)


def test_a_date_outside_the_credential_scope_is_refused(monkeypatch):
    _gateway(monkeypatch)
    now = datetime.now(timezone.utc)
    headers = _signed_at(now)
    headers["Authorization"] = headers["Authorization"].replace(
        now.strftime("%Y%m%d"), (now - timedelta(days=1)).strftime("%Y%m%d"), 1
    )
    ok, code, message, _record = gateway.GatewayHandler._verify(_stub(headers), b"")
    assert not ok and code == "SignatureDoesNotMatch" and "scope" in message


def _presigned(now, expires):
    day = now.strftime("%Y%m%d")
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    scope = f"{day}/us-east-1/s3/aws4_request"
    params = {
        "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
        "X-Amz-Credential": f"AKIAEXAMPLE/{scope}",
        "X-Amz-Date": stamp,
        "X-Amz-Expires": str(expires),
        "X-Amz-SignedHeaders": "host",
    }
    query = urlencode(sorted(params.items()), quote_via=quote)
    canonical_request = "\n".join(
        [
            "GET",
            "/",
            query,
            "host:gateway:4571\n",
            "host",
            hashlib.sha256(b"").hexdigest(),
        ]
    )
    to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            stamp,
            scope,
            hashlib.sha256(canonical_request.encode()).hexdigest(),
        ]
    )
    key = signed.signing_key(SECRET, day, "us-east-1", "s3")
    signature = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
    return f"/?{query}&X-Amz-Signature={signature}"


def test_a_valid_presigned_url_passes(monkeypatch):
    _gateway(monkeypatch)
    path = _presigned(datetime.now(timezone.utc), 60)
    ok, code, message, record = gateway.GatewayHandler._verify(
        _stub({"host": "gateway:4571"}, path=path), b""
    )
    assert ok, (code, message)
    assert record["account"] == "123456789012"


def test_an_expired_presigned_url_is_refused(monkeypatch):
    _gateway(monkeypatch)
    path = _presigned(datetime.now(timezone.utc) - timedelta(seconds=120), 60)
    ok, code, message, _record = gateway.GatewayHandler._verify(
        _stub({"host": "gateway:4571"}, path=path), b""
    )
    assert not ok and code == "AccessDenied" and "expired" in message


def test_a_presigned_url_needs_a_valid_expiry(monkeypatch):
    _gateway(monkeypatch)
    for expires in (0, 7 * 24 * 60 * 60 + 1):
        path = _presigned(datetime.now(timezone.utc), expires)
        ok, code, _message, _record = gateway.GatewayHandler._verify(
            _stub({"host": "gateway:4571"}, path=path), b""
        )
        assert not ok and code == "AuthorizationQueryParametersError"
