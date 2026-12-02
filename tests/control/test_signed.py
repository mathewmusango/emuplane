"""The control's SigV4 signer, cross-checked against an independent recomputation."""

from __future__ import annotations

import hashlib
import hmac
from datetime import datetime, timezone
from urllib.parse import quote, urlencode

import core.signed as signed

NOW = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)


def _recompute(secret, host, method, path, query, body, region, service, amz_date):
    payload = hashlib.sha256(body).hexdigest()
    canonical_headers = (
        f"host:{host}\nx-amz-content-sha256:{payload}\nx-amz-date:{amz_date}\n"
    )
    canonical_request = "\n".join(
        [method, quote(path), query, canonical_headers, signed.SIGNED_HEADERS, payload]
    )
    scope = f"{amz_date[:8]}/{region}/{service}/aws4_request"
    to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            scope,
            hashlib.sha256(canonical_request.encode()).hexdigest(),
        ]
    )

    def digest(key: bytes, message: str) -> bytes:
        return hmac.new(key, message.encode(), hashlib.sha256).digest()

    key = digest(("AWS4" + secret).encode(), amz_date[:8])
    key = digest(key, region)
    key = digest(key, service)
    key = digest(key, "aws4_request")
    signature = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
    return (
        f"AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/{scope}, "
        f"SignedHeaders={signed.SIGNED_HEADERS}, Signature={signature}"
    )


def test_the_signature_is_what_an_independent_signer_computes():
    headers = signed.sign(
        "AKIAEXAMPLE", "s3cr3t", "gateway:4571", "GET", "/", "x-id=ListBuckets",
        b"", "us-east-1", "s3", NOW,
    )
    assert headers["x-amz-date"] == "20261202T120000Z"
    assert headers["Authorization"] == _recompute(
        "s3cr3t", "gateway:4571", "GET", "/", "x-id=ListBuckets", b"",
        "us-east-1", "s3", "20261202T120000Z",
    )


def test_the_body_and_the_service_change_the_signature():
    first = signed.sign("K", "S", "h:1", "POST", "/", "", b'{"a":1}', "us-east-1", "dynamodb", NOW)
    second = signed.sign("K", "S", "h:1", "POST", "/", "", b'{"a":2}', "us-east-1", "dynamodb", NOW)
    third = signed.sign("K", "S", "h:1", "POST", "/", "", b'{"a":1}', "us-east-1", "s3", NOW)
    assert first["Authorization"] != second["Authorization"]
    assert first["Authorization"] != third["Authorization"]
    assert first["x-amz-content-sha256"] != second["x-amz-content-sha256"]


def test_the_query_is_canonicalised():
    assert signed.canonical_query("b=2&a=1") == "a=1&b=2"
    assert signed.canonical_query("") == ""
    assert signed.canonical_query("prefix=a%20b") == urlencode({"prefix": "a b"}, quote_via=quote)
