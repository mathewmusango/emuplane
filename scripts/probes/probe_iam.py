"""Probe: does MiniStack enforce an IAM user's policy on S3? Run against the live lab."""

import hashlib
import hmac
import http.client
import json
import sys
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import quote, urlencode

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "control"))
import signed  # noqa: E402

ACCOUNT = "146311215059"
REGION = "us-east-1"
EMULATOR = "http://127.0.0.1:4566"
GATEWAY_HOST, GATEWAY_PORT = "127.0.0.1", 4571


def iam(action, **params):
    body = urlencode({"Action": action, "Version": "2010-05-08", **params})
    return signed.request(EMULATOR, "iam", ACCOUNT, REGION, "POST", "/", body)


def sign(key, secret, method, path, query="", body=b""):
    stamp = datetime.now(timezone.utc)
    amz_date = stamp.strftime("%Y%m%dT%H%M%SZ")
    day = stamp.strftime("%Y%m%d")
    payload = hashlib.sha256(body).hexdigest()
    host = f"{GATEWAY_HOST}:{GATEWAY_PORT}"
    signed_headers = "host;x-amz-content-sha256;x-amz-date"
    canonical_headers = (
        f"host:{host}\nx-amz-content-sha256:{payload}\nx-amz-date:{amz_date}\n"
    )
    canonical_request = "\n".join(
        [method, quote(path or "/"), query, canonical_headers, signed_headers, payload]
    )
    scope = f"{day}/{REGION}/s3/aws4_request"
    to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            scope,
            hashlib.sha256(canonical_request.encode()).hexdigest(),
        ]
    )

    def h(key_bytes, msg):
        return hmac.new(key_bytes, msg.encode(), hashlib.sha256).digest()

    signing = h(("AWS4" + secret).encode(), day)
    signing = h(signing, REGION)
    signing = h(signing, "s3")
    signing = h(signing, "aws4_request")
    signature = hmac.new(signing, to_sign.encode(), hashlib.sha256).hexdigest()
    return {
        "Host": host,
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload,
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={key}/{scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        ),
    }


def call(key, secret, method, path, query="", body=b""):
    connection = http.client.HTTPConnection(GATEWAY_HOST, GATEWAY_PORT, timeout=15)
    try:
        connection.request(
            method,
            path + (f"?{query}" if query else ""),
            body=body or None,
            headers=sign(key, secret, method, path, query, body),
        )
        response = connection.getresponse()
        return response.status, response.read()[:160]
    finally:
        connection.close()


bucket = "iam-matrix-lab"
print("bucket:", signed.request(EMULATOR, "s3", ACCOUNT, REGION, "PUT", f"/{bucket}", "")[0])
print("object:", signed.request(EMULATOR, "s3", ACCOUNT, REGION, "PUT", f"/{bucket}/hello.txt", b"hi")[0])

name = "matrix-reader"
print("CreateUser:", iam("CreateUser", UserName=name)[0])
policy = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": ["s3:GetObject", "s3:ListBucket"],
                "Resource": [f"arn:aws:s3:::{bucket}", f"arn:aws:s3:::{bucket}/*"],
            }
        ],
    }
)
print(
    "PutUserPolicy:",
    iam("PutUserPolicy", UserName=name, PolicyName="readonly", PolicyDocument=policy)[0],
)
status, body = iam("CreateAccessKey", UserName=name)
print("CreateAccessKey:", status, body[:120])
text = body.decode() if isinstance(body, bytes) else str(body)
key = text.split("<AccessKeyId>")[1].split("</AccessKeyId>")[0]
secret = text.split("<SecretAccessKey>")[1].split("</SecretAccessKey>")[0]
print("key:", key)

print("as user GET object :", call(key, secret, "GET", f"/{bucket}/hello.txt"))
print("as user PUT object :", call(key, secret, "PUT", f"/{bucket}/other.txt", body=b"x"))
print("as user LIST       :", call(key, secret, "GET", f"/{bucket}", "list-type=2"))
print(
    "as root  GET object:",
    signed.request(EMULATOR, "s3", ACCOUNT, REGION, "GET", f"/{bucket}/hello.txt", "")[0],
)
