"""The gateway verifies SigV4 before it forwards, and knows whose key it is."""

from __future__ import annotations

import hashlib
import hmac
import os
import random
import string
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


# Bounded in CI; raise SIGV4_FUZZ_CASES for a local sweep.
FUZZ_CASES = int(os.environ.get("SIGV4_FUZZ_CASES", "40"))
ALNUM = string.ascii_letters + string.digits


def _rng(seed):
    return random.Random(seed)


def _query_pairs(rng, count=2):
    pairs = []
    for index in range(count):
        key = f"k{index}-" + "".join(rng.choices(ALNUM, k=4))
        value = "".join(rng.choices(ALNUM + "-_.", k=rng.randint(0, 10)))
        pairs.append((key, value))
    return pairs


def _canonical_query(pairs):
    return urlencode(sorted(pairs), quote_via=quote)


def _valid_authorization(rng):
    key = "AKIA" + "".join(rng.choices(string.ascii_uppercase + string.digits, k=16))
    day = f"202612{rng.randint(1, 28):02d}"
    region = rng.choice(["us-east-1", "us-west-2", "eu-west-1", "af-south-1"])
    service = rng.choice(["s3", "dynamodb", "iam", "sts", "sqs"])
    signature = "".join(rng.choices("0123456789abcdef", k=64))
    signed_headers = rng.choice(
        ["host", "host;x-amz-date", "host;x-amz-content-sha256;x-amz-date"]
    )
    return key, day, region, service, signature, signed_headers


def test_random_valid_authorization_headers_parse():
    rng = _rng(0x51A4)
    for _ in range(FUZZ_CASES):
        key, day, region, service, signature, signed_headers = _valid_authorization(rng)
        auth = (
            f"AWS4-HMAC-SHA256 Credential={key}/{day}/{region}/{service}/aws4_request, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        )
        cred = gateway.GatewayHandler._credential(_stub({"Authorization": auth}))
        assert cred == {
            "key": key,
            "day": day,
            "region": region,
            "service": service,
            "signature": signature,
            "signed_headers": signed_headers,
            "presigned": False,
        }


def test_random_junk_authorization_fails_closed():
    rng = _rng(0x1D)
    for _ in range(FUZZ_CASES):
        junk = "".join(rng.choices(string.printable, k=rng.randint(0, 160)))
        path = "/?" + urlencode(_query_pairs(rng, rng.randint(0, 3)), quote_via=quote)
        cred = gateway.GatewayHandler._credential(
            _stub({"Authorization": junk}, path=path)
        )
        assert isinstance(cred, dict)
        if cred:
            assert cred["key"] and cred["day"] and cred["signature"]
            assert set(cred) == {
                "key",
                "day",
                "region",
                "service",
                "signature",
                "signed_headers",
                "presigned",
            }
        params = {
            "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
            "X-Amz-Credential": junk.replace("/", ""),
            "X-Amz-Signature": "".join(
                rng.choices("0123456789abcdef", k=rng.randint(0, 64))
            ),
            "X-Amz-SignedHeaders": "host",
        }
        cred = gateway.GatewayHandler._credential(
            _stub({}, path="/?" + urlencode(params, quote_via=quote))
        )
        assert isinstance(cred, dict)


def test_random_signed_requests_verify_and_tampering_fails(monkeypatch):
    _gateway(monkeypatch)
    rng = _rng(0xC0FFEE)
    for _ in range(FUZZ_CASES):
        method = rng.choice(["GET", "POST", "PUT", "DELETE", "HEAD"])
        path = rng.choice(["/", "/bucket/key", "/bucket/prefix/a.txt"])
        query = _canonical_query(_query_pairs(rng, rng.randint(0, 3)))
        body = bytes(rng.randrange(256) for _ in range(rng.randint(0, 32)))
        service = rng.choice(["s3", "dynamodb"])
        region = rng.choice(["us-east-1", "us-west-2"])
        headers = signed.sign(
            "AKIAEXAMPLE",
            SECRET,
            "gateway:4571",
            method,
            path,
            query,
            body,
            region,
            service,
        )
        stub_path = path + (f"?{query}" if query else "")
        ok, code, message, record = gateway.GatewayHandler._verify(
            _stub(headers, path=stub_path, command=method), body
        )
        assert ok, (method, path, query, code, message)
        assert record["account"] == "123456789012"

        tampered = dict(headers)
        prefix, _, old_signature = tampered["Authorization"].rpartition("Signature=")
        new_signature = ("0" if old_signature[0] != "0" else "1") + old_signature[1:]
        tampered["Authorization"] = f"{prefix}Signature={new_signature}"
        ok, code, _message, _record = gateway.GatewayHandler._verify(
            _stub(tampered, path=stub_path, command=method), body
        )
        assert not ok and code == "SignatureDoesNotMatch"

        ok, code, _message, _record = gateway.GatewayHandler._verify(
            _stub(headers, path=stub_path, command=method), body + b"\x00"
        )
        assert not ok and code == "XAmzContentSHA256Mismatch"


def _presigned_path(rng, method, path, pairs, body=b""):
    now = datetime.now(timezone.utc)
    day = now.strftime("%Y%m%d")
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    region = "us-east-1"
    service = "s3"
    params = dict(pairs)
    params.update(
        {
            "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
            "X-Amz-Credential": f"AKIAEXAMPLE/{day}/{region}/{service}/aws4_request",
            "X-Amz-Date": stamp,
            "X-Amz-Expires": str(rng.randint(1, 604800)),
            "X-Amz-SignedHeaders": "host",
        }
    )
    canonical_query = urlencode(sorted(params.items()), quote_via=quote)
    canonical = "\n".join(
        [
            method,
            quote(path or "/"),
            canonical_query,
            "host:gateway:4571\n",
            "host",
            hashlib.sha256(body).hexdigest(),
        ]
    )
    scope = f"{day}/{region}/{service}/aws4_request"
    to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            stamp,
            scope,
            hashlib.sha256(canonical.encode()).hexdigest(),
        ]
    )
    key = signed.signing_key(SECRET, day, region, service)
    signature = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
    return f"{path or '/'}?{canonical_query}&X-Amz-Signature={signature}"


def test_random_presigned_urls_verify_and_tampering_fails(monkeypatch):
    _gateway(monkeypatch)
    rng = _rng(0xA11CE)
    for _ in range(FUZZ_CASES):
        method = rng.choice(["GET", "POST", "PUT"])
        path = rng.choice(["/", "/bucket/key", "/bucket/prefix/a.txt"])
        pairs = _query_pairs(rng, rng.randint(0, 3))
        full_path = _presigned_path(rng, method, path, pairs)
        stub = _stub({"host": "gateway:4571"}, path=full_path, command=method)
        ok, code, message, _record = gateway.GatewayHandler._verify(stub, b"")
        assert ok, (method, path, pairs, code, message)

        tampered = _stub(
            {"host": "gateway:4571"}, path=full_path + "&tampered=1", command=method
        )
        ok, code, _message, _record = gateway.GatewayHandler._verify(tampered, b"")
        assert not ok and code == "SignatureDoesNotMatch"


def test_canonical_query_is_sorted_and_idempotent():
    rng = _rng(0xBEEF)
    alphabet = ALNUM + "-_.~&=?+ "
    for _ in range(FUZZ_CASES):
        pairs = [
            (
                "".join(rng.choices(ALNUM, k=rng.randint(1, 8))),
                "".join(rng.choices(alphabet, k=rng.randint(0, 12))),
            )
            for _ in range(rng.randint(0, 5))
        ]
        raw = urlencode(pairs, quote_via=quote)
        canonical = signed.canonical_query(raw)
        assert canonical == urlencode(sorted(pairs), quote_via=quote)
        assert signed.canonical_query(canonical) == canonical


def test_random_junk_verify_calls_never_raise(monkeypatch):
    _gateway(monkeypatch)
    rng = _rng(0xBAD5EED)
    for _ in range(FUZZ_CASES):
        headers = {
            "Authorization": "".join(
                rng.choices(string.printable, k=rng.randint(0, 80))
            ),
            "x-amz-date": "".join(
                rng.choices(string.printable, k=rng.randint(0, 20))
            ),
            "x-amz-content-sha256": "".join(
                rng.choices(string.hexdigits, k=rng.randint(0, 64))
            ),
            "Host": "gateway:4571",
        }
        body = bytes(rng.randrange(256) for _ in range(rng.randint(0, 10)))
        path = "/?" + urlencode(_query_pairs(rng, rng.randint(0, 2)), quote_via=quote)
        ok, code, _message, _record = gateway.GatewayHandler._verify(
            _stub(headers, path=path), body
        )
        assert isinstance(ok, bool)
        assert isinstance(code, str)
        if not ok:
            assert code
