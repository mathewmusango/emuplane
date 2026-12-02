"""The calls the control makes as an account's root: signed with a credential name and `Signature=local`, never a secret."""

from __future__ import annotations

import hashlib
import hmac
import http.client
from datetime import datetime, timezone
from urllib.parse import parse_qsl, quote, urlencode, urlsplit

# Signed, sized or inferred here; a caller may not supply them, and `Content-Type` stays the upload's.
RESERVED = ("host", "authorization", "content-length")
SIGNED_HEADERS = "host;x-amz-content-sha256;x-amz-date"


def _payload(body) -> bytes:
    return body if isinstance(body, bytes) else (body or "").encode()


def authorization(service: str, account: str, region: str) -> str:
    """The `Signature=local` header, for a caller that builds its own request."""
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return (
        f"AWS4-HMAC-SHA256 Credential={account}/{stamp}/{region}/{service}"
        "/aws4_request, SignedHeaders=host, Signature=local"
    )


def content_hash(data: bytes) -> str:
    """The SHA-256 a SigV4 payload and canonical request are hashed with."""
    return hashlib.sha256(data or b"").hexdigest()


def signature_hash(data: bytes) -> str:
    """The SHA-256 of the canonical request, as SigV4 names it."""
    return hashlib.sha256(data).hexdigest()


def canonical_query(query: str) -> str:
    """Sorted, encoded query pairs, the way SigV4 canonicalises them."""
    pairs = parse_qsl(query or "", keep_blank_values=True)
    if not pairs:
        return ""
    return urlencode(sorted(pairs), quote_via=quote)


def signing_key(secret: str, day: str, region: str, service: str) -> bytes:
    def digest(key: bytes, message: str) -> bytes:
        return hmac.new(key, message.encode(), hashlib.sha256).digest()

    key = digest(("AWS4" + secret).encode(), day)
    key = digest(key, region)
    key = digest(key, service)
    return digest(key, "aws4_request")


def sign(
    key: str,
    secret: str,
    host: str,
    method: str,
    path: str,
    query: str = "",
    body: bytes = b"",
    region: str = "us-east-1",
    service: str = "s3",
    now: datetime | None = None,
) -> dict[str, str]:
    """The headers for one SigV4 request, signed the way an SDK signs it."""
    stamp = now or datetime.now(timezone.utc)
    amz_date = stamp.strftime("%Y%m%dT%H%M%SZ")
    day = stamp.strftime("%Y%m%d")
    payload = content_hash(body or b"")
    canonical_headers = (
        f"host:{host}\nx-amz-content-sha256:{payload}\nx-amz-date:{amz_date}\n"
    )
    canonical_request = "\n".join(
        [
            method,
            quote(path or "/"),
            canonical_query(query),
            canonical_headers,
            SIGNED_HEADERS,
            payload,
        ]
    )
    scope = f"{day}/{region}/{service}/aws4_request"
    to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            scope,
            signature_hash(canonical_request.encode()),
        ]
    )
    signature = hmac.new(
        signing_key(secret, day, region, service), to_sign.encode(), hashlib.sha256
    ).hexdigest()
    return {
        "Host": host,
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload,
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={key}/{scope}, "
            f"SignedHeaders={SIGNED_HEADERS}, Signature={signature}"
        ),
    }


def _prepare(endpoint, service, account, region, method, path, body, extra_headers, secret=""):
    """The connection, payload and headers for one signed call."""
    url = urlsplit(endpoint)
    host = f"{url.hostname}:{url.port or 80}"
    data = _payload(body)
    if secret:
        split = urlsplit(path)
        headers = sign(
            account, secret, host, method, split.path or "/", split.query, data, region, service
        )
        headers["Content-Length"] = str(len(data))
    else:
        headers = {
            "Host": host,
            "Authorization": authorization(service, account, region),
            "x-amz-date": datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ"),
            "Content-Length": str(len(data)),
        }
    if data:
        if isinstance(body, bytes):
            headers.setdefault("Content-Type", "application/octet-stream")
        else:
            headers.setdefault(
                "Content-Type",
                "application/xml" if service == "s3" else "application/json",
            )
    for name, value in (extra_headers or {}).items():
        if name.lower() not in RESERVED:
            headers[name] = value
    return url, data, headers


def request_bytes(
    endpoint: str,
    service: str,
    account: str,
    region: str,
    method: str,
    path: str,
    body=b"",
    extra_headers: dict | None = None,
    secret: str = "",
) -> tuple[int, dict, bytes]:
    """One signed call, answered as `(status, headers, body bytes)`, headers lower-cased."""
    url, data, headers = _prepare(
        endpoint, service, account, region, method, path, body, extra_headers, secret
    )
    conn = http.client.HTTPConnection(url.hostname, url.port or 80, timeout=30)
    try:
        conn.request(method, path, body=data or None, headers=headers)
        response = conn.getresponse()
        return (
            response.status,
            {name.lower(): value for name, value in response.getheaders()},
            response.read(),
        )
    except OSError as exc:
        return 0, {}, str(exc).encode()
    finally:
        conn.close()


def request(
    endpoint: str,
    service: str,
    account: str,
    region: str,
    method: str,
    path: str,
    body="",
    extra_headers: dict | None = None,
    secret: str = "",
) -> tuple[int, str]:
    """One signed call, answered as `(status, body text)`; bytes go out as they are and the answer decodes leniently."""
    status, _headers, payload = request_bytes(
        endpoint, service, account, region, method, path, body, extra_headers, secret
    )
    return status, payload.decode(errors="replace")
