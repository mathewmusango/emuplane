"""Probe a deployed emuplane gateway: sign as the account root and call a few operations.

Run against the port-forwarded service, e.g. `python3 qa/k8s/ops_probe.py 127.0.0.1:14571`.
MiniStack trusts an account-id access key by name, so any secret works (AUTH stays on).
"""

from __future__ import annotations

import http.client
import json
import sys
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tests" / "control"))
from sigv4 import headers  # noqa: E402

GATEWAY = sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1:14571"
HOST, _, PORT = GATEWAY.partition(":")
KEY = "111111111111"
SECRET = "local"


def send(method, path, service, *, region="us-east-1", target=None, body=b"", ctype=None):
    signed = headers(KEY, SECRET, GATEWAY, method, path, "", body, region, service)
    if target:
        signed["X-Amz-Target"] = target
    if ctype:
        signed["Content-Type"] = ctype
    conn = http.client.HTTPConnection(HOST, int(PORT), timeout=30)
    try:
        conn.request(method, path, body=body or None, headers=signed)
        resp = conn.getresponse()
        return resp.status, resp.read().decode("utf-8", "replace")
    finally:
        conn.close()


def jcall(service, target, payload, *, ctype="application/x-amz-json-1.1"):
    return send("POST", "/", service, target=target, body=json.dumps(payload).encode(), ctype=ctype)


def docdb(action, **params):
    body = urlencode({"Action": action, "Version": "2014-10-31", **params}).encode()
    return send("POST", "/", "rds", body=body, ctype="application/x-www-form-urlencoded")


def show(name, status, body, ok=(200,)):
    mark = "OK " if status in ok else "ERR"
    text = " ".join(body.split())[:150]
    print(f"[{mark}] {name}: {status} {text}")


def main():
    show("s3 ListBuckets", *send("GET", "/", "s3"))
    show("s3 CreateBucket demo", *send("PUT", "/demo-bucket", "s3"))
    show("s3 ListObjectsV2", *send("GET", "/demo-bucket?list-type=2", "s3"))

    show("dynamodb ListTables", *jcall(
        "dynamodb", "DynamoDB_20120810.ListTables", {}, ctype="application/x-amz-json-1.0"))

    show("ecs ListClusters", *jcall(
        "ecs", "AmazonEC2ContainerServiceV20141113.ListClusters", {}))
    show("ecs CreateCluster demo", *jcall(
        "ecs", "AmazonEC2ContainerServiceV20141113.CreateCluster", {"clusterName": "demo"}))

    show("eks ListClusters", *jcall("eks", "EKS.ListClusters", {}))

    show("docdb DescribeDBClusters", *docdb("DescribeDBClusters"))
    show("docdb CreateDBCluster demo", *docdb(
        "CreateDBCluster", DBClusterIdentifier="demo-docdb", Engine="docdb"))
    show("docdb DescribeDBClusters (after)", *docdb("DescribeDBClusters"))


if __name__ == "__main__":
    main()
