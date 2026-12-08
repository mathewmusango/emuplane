"""Uploading a file from the operator's machine, and getting it back: bytes and content type kept."""

from __future__ import annotations

import base64
import http.client
import json
from urllib.parse import urlencode

from conftest import ACCOUNT, TOKEN, api

BUCKET = "api-upload-bucket"
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def _bucket(console) -> None:
    status, body = api(
        console,
        "POST",
        "/api/s3/buckets",
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "namespace": "global",
            "ownership": "BucketOwnerEnforced",
            "block_public_access": None,
            "versioning": False,
            "tags": [],
            "encryption": "AES256",
            "bucket_key": True,
            "object_lock": False,
            "bucket": BUCKET,
        },
    )
    assert status in (200, 400), body  # 400 when an earlier test made it


def _connection(host: str):
    name, _, port = host.partition(":")
    return http.client.HTTPConnection(name, int(port), timeout=30)


def upload(host: str, key: str, data: bytes, content_type: str = "application/octet-stream"):
    """POST a file body to the console, as the browser does."""
    path = "/api/s3/object-upload?" + urlencode(
        {"account": ACCOUNT, "region": "us-east-1", "bucket": BUCKET, "key": key}
    )
    connection = _connection(host)
    try:
        connection.request(
            "POST",
            path,
            body=data,
            headers={
                "Authorization": f"Bearer {TOKEN}",
                "Content-Type": content_type,
            },
        )
        response = connection.getresponse()
        return response.status, response.read().decode(errors="replace")
    finally:
        connection.close()


def part(host: str, key: str, upload_id: str, part_number: int, data: bytes):
    """POST one part body, as the browser does once a file is large enough."""
    path = "/api/s3/multipart-part?" + urlencode(
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "bucket": BUCKET,
            "key": key,
            "upload_id": upload_id,
            "part_number": part_number,
        }
    )
    connection = _connection(host)
    try:
        connection.request(
            "POST",
            path,
            body=data,
            headers={
                "Authorization": f"Bearer {TOKEN}",
                "Content-Type": "application/octet-stream",
            },
        )
        response = connection.getresponse()
        payload = response.read().decode(errors="replace")
        try:
            return response.status, json.loads(payload)
        except ValueError:
            return response.status, payload
    finally:
        connection.close()


def _create_upload(console, key: str):
    return api(
        console,
        "POST",
        "/api/s3/multipart-create",
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "bucket": BUCKET,
            "key": key,
            "content_type": "application/octet-stream",
        },
    )


def download(host: str, key: str, inline: bool = False):
    query = {"account": ACCOUNT, "region": "us-east-1", "bucket": BUCKET, "key": key}
    if inline:
        query["inline"] = "1"
    path = "/api/s3/object-download?" + urlencode(query)
    connection = _connection(host)
    try:
        connection.request("GET", path, headers={"Authorization": f"Bearer {TOKEN}"})
        response = connection.getresponse()
        return response.status, {k.lower(): v for k, v in response.getheaders()}, response.read()
    finally:
        connection.close()


def read(console, key: str):
    return api(
        console,
        "GET",
        f"/api/s3/object?account={ACCOUNT}&region=us-east-1&bucket={BUCKET}&key={key}",
    )


def test_a_file_upload_keeps_its_bytes_and_its_type(console):
    _bucket(console)
    status, body = upload(console, "pixel.png", PNG, "image/png")
    assert status == 200, body

    status, listed = api(
        console,
        "GET",
        f"/api/s3/objects?account={ACCOUNT}&region=us-east-1&bucket={BUCKET}",
    )
    assert status == 200, listed
    row = next(item for item in listed["objects"] if item["key"] == "pixel.png")
    assert row["size"] == str(len(PNG))

    status, read_back = read(console, "pixel.png")
    assert status == 200, read_back
    assert read_back["binary"] is True
    assert read_back["body"] is None
    assert read_back["content_type"] == "image/png"
    assert read_back["size"] == len(PNG)

    status, headers, data = download(console, "pixel.png")
    assert status == 200
    assert data == PNG
    assert headers["content-type"] == "image/png"
    assert "attachment" in headers["content-disposition"]
    assert "pixel.png" in headers["content-disposition"]


def test_an_inline_read_is_a_bare_file_in_its_own_tab(console):
    _bucket(console)
    status, body = upload(console, "pixel.png", PNG, "image/png")
    assert status == 200, body

    status, headers, data = download(console, "pixel.png", inline=True)
    assert status == 200
    assert data == PNG
    assert headers["content-type"] == "image/png"
    # No attachment, so the browser renders it; the sandbox keeps it off the console's origin.
    assert "content-disposition" not in headers
    assert headers["content-security-policy"] == "sandbox"
    assert headers["x-content-type-options"] == "nosniff"


def test_a_text_file_is_shown_in_the_page_and_downloadable(console):
    _bucket(console)
    status, body = upload(console, "notes/readme.txt", b"hello from a file\n", "text/plain")
    assert status == 200, body

    status, read_back = read(console, "notes/readme.txt")
    assert status == 200, read_back
    assert read_back["binary"] is False
    assert read_back["body"] == "hello from a file\n"

    status, headers, data = download(console, "notes/readme.txt")
    assert status == 200
    assert data == b"hello from a file\n"
    assert headers["content-type"].startswith("text/plain")


def test_an_upload_needs_a_key(console):
    _bucket(console)
    path = "/api/s3/object-upload?" + urlencode(
        {"account": ACCOUNT, "region": "us-east-1", "bucket": BUCKET}
    )
    connection = _connection(console)
    try:
        connection.request(
            "POST",
            path,
            body=b"x",
            headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "text/plain"},
        )
        response = connection.getresponse()
        assert response.status == 400
        assert "a bucket and a key are required" in response.read().decode()
    finally:
        connection.close()


def test_a_file_over_the_cap_is_refused(control, console, web_module, monkeypatch):
    _bucket(console)
    monkeypatch.setattr(web_module, "MAX_UPLOAD_BYTES", 8)
    status, body = upload(console, "too-big.bin", b"more than eight bytes")
    assert status == 413
    assert "uploads up to 8" in body


def test_a_multipart_upload_creates_parts_and_completes(console):
    _bucket(console)
    status, created = _create_upload(console, "large/blob.bin")
    assert status == 200, created
    upload_id = created["upload_id"]
    assert upload_id

    # 5 MiB is the minimum for every part but the last since 1.5.45.
    first_body = b"a" * (5 * 1024 * 1024)
    second_body = b"part-two"
    status, first = part(console, "large/blob.bin", upload_id, 1, first_body)
    assert status == 200, first
    assert first["etag"]
    status, second = part(console, "large/blob.bin", upload_id, 2, second_body)
    assert status == 200, second
    assert second["etag"]

    status, body = api(
        console,
        "POST",
        "/api/s3/multipart-complete",
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "bucket": BUCKET,
            "key": "large/blob.bin",
            "upload_id": upload_id,
            "parts": [
                {"part_number": 1, "etag": first["etag"]},
                {"part_number": 2, "etag": second["etag"]},
            ],
        },
    )
    assert status == 200, body

    # The JSON object view caps its preview at 20 KB; the download carries every byte.
    status, read_back = read(console, "large/blob.bin")
    assert status == 200, read_back
    assert read_back["truncated"] is True

    status, _headers, payload = download(console, "large/blob.bin")
    assert status == 200
    assert payload.startswith(b"a" * 16)
    assert payload.endswith(b"part-two")
    assert len(payload) == len(first_body) + len(second_body)


def test_a_multipart_upload_can_be_aborted(console):
    _bucket(console)
    status, created = _create_upload(console, "large/aborted.bin")
    assert status == 200, created
    upload_id = created["upload_id"]
    assert part(console, "large/aborted.bin", upload_id, 1, b"discard me")[0] == 200

    status, body = api(
        console,
        "POST",
        "/api/s3/multipart-abort",
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "bucket": BUCKET,
            "key": "large/aborted.bin",
            "upload_id": upload_id,
        },
    )
    assert status == 200, body
    assert read(console, "large/aborted.bin")[0] == 404


def test_the_multipart_writes_refuse_incomplete_requests(console):
    _bucket(console)
    status, body = api(
        console,
        "POST",
        "/api/s3/multipart-complete",
        {"account": ACCOUNT, "region": "us-east-1", "bucket": BUCKET, "key": "x.bin", "parts": []},
    )
    assert status == 400
    assert "upload id" in body["error"]

    status, body = _create_upload(console, "x.bin")
    assert status == 200, body
    status, answer = api(
        console,
        "POST",
        "/api/s3/multipart-complete",
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "bucket": BUCKET,
            "key": "x.bin",
            "upload_id": body["upload_id"],
            "parts": [],
        },
    )
    assert status == 400
    assert "no parts" in answer["error"]


def test_a_missing_object_cannot_be_downloaded(console):
    _bucket(console)
    status, _headers, data = download(console, "nothing-here.bin")
    assert status == 404
    assert b"NoSuchKey" in data or b"does not exist" in data


def test_a_content_type_is_never_forwarded_unchecked(control):
    assert control.safe_content_type("image/png") == "image/png"
    assert control.safe_content_type("text/plain; charset=utf-8") == "text/plain; charset=utf-8"
    # A header is not a place to trust: everything from the first CR/LF is dropped, not forwarded.
    assert control.safe_content_type("text/plain\r\nX-Evil: 1") == "text/plain"
    assert control.safe_content_type("") == "application/octet-stream"
    assert control.safe_content_type("   ") == "application/octet-stream"
