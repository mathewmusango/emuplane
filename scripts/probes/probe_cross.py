"""Probe: cross-account S3 against the second lab account (114532751938)."""

import json
import re
import sys
from pathlib import Path
from urllib.parse import urlencode

HERE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(HERE / "control"))
sys.path.insert(0, str(HERE / "tests" / "control"))
import signed  # noqa: E402
from sigv4 import call, tag  # noqa: E402

ACCOUNT1 = "146311215059"
ACCOUNT2 = "114532751938"
REGION = "us-east-1"
BUCKET = "iam-matrix-lab"
EMULATOR = "http://127.0.0.1:4566"
GATEWAY = "127.0.0.1:4571"
USER2 = "xreader"


def iam(account, action, **params):
    body = urlencode({"Action": action, "Version": "2010-05-08", **params})
    status, text = signed.request(EMULATOR, "iam", account, REGION, "POST", "/", body)
    return status, text.decode("utf-8", "replace") if isinstance(text, bytes) else text


print("CreateUser:", iam(ACCOUNT2, "CreateUser", UserName=USER2)[0])
policy = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": ["s3:GetObject"],
                "Resource": [f"arn:aws:s3:::{BUCKET}/*"],
            }
        ],
    }
)
print("PutUserPolicy:", iam(ACCOUNT2, "PutUserPolicy", UserName=USER2, PolicyName="read", PolicyDocument=policy)[0])
status, body = iam(ACCOUNT2, "ListAccessKeys", UserName=USER2)
CACHE = HERE / "qa" / "probe" / "cross-key.json"
cached = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.is_file() else {}
if cached.get("key"):
    key, secret = cached["key"], cached["secret"]
else:
    # A secret is answered once, so retire the old keys and mint one this probe can keep.
    for old in re.findall(r"<AccessKeyId>([^<]+)</AccessKeyId>", body):
        iam(ACCOUNT2, "DeleteAccessKey", UserName=USER2, AccessKeyId=old)
    status, body = iam(ACCOUNT2, "CreateAccessKey", UserName=USER2)
    key, secret = tag(body, "AccessKeyId"), tag(body, "SecretAccessKey")
    CACHE.write_text(json.dumps({"key": key, "secret": secret}) + "\n", encoding="utf-8")
print("key:", key)

print("cross GET before policy:", call(GATEWAY, key, secret, "GET", f"/{BUCKET}/hello.txt")[0])

bucket_policy = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"AWS": f"arn:aws:iam::{ACCOUNT2}:user/{USER2}"},
                "Action": "s3:GetObject",
                "Resource": f"arn:aws:s3:::{BUCKET}/*",
            }
        ],
    }
)
print(
    "PutBucketPolicy:",
    signed.request(EMULATOR, "s3", ACCOUNT1, REGION, "PUT", f"/{BUCKET}?policy", bucket_policy)[0],
)
print("cross GET with policy:", call(GATEWAY, key, secret, "GET", f"/{BUCKET}/hello.txt"))
print("cross PUT with policy:", call(GATEWAY, key, secret, "PUT", f"/{BUCKET}/x.txt", body=b"x"))
print("direct emulator GET:", call("127.0.0.1:4566", key, secret, "GET", f"/{BUCKET}/hello.txt"))

root_policy = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"AWS": f"arn:aws:iam::{ACCOUNT2}:root"},
                "Action": "s3:GetObject",
                "Resource": f"arn:aws:s3:::{BUCKET}/*",
            }
        ],
    }
)
print(
    "PutBucketPolicy root:",
    signed.request(EMULATOR, "s3", ACCOUNT1, REGION, "PUT", f"/{BUCKET}?policy", root_policy)[0],
)
print("cross GET root policy:", call(GATEWAY, key, secret, "GET", f"/{BUCKET}/hello.txt"))
