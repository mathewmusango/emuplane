"""Probe a deployed emuplane gateway: sign as the account root and call a few operations.

Run against the port-forwarded service, e.g.
`python3 scripts/probes/k8s_ops_probe.py 127.0.0.1:14571`.
MiniStack trusts an account-id access key by name, so any secret works (AUTH stays on).

Through a Gateway or Ingress, pass the published address as a second argument:
`python3 scripts/probes/k8s_ops_probe.py 10.10.0.211:80 gateway.workload.com`.
The request goes to the first address and is signed for the second (the Host header),
which is how a virtual-host route reaches the gateway.

EKS is REST-JSON: `GET /clusters`, not `POST /` with an `X-Amz-Target`. Sending a
target is the reason an earlier run reported `No route for POST /` — the request
reached the EKS handler and its path router had nothing to match.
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
SIGNING_HOST = sys.argv[2] if len(sys.argv) > 2 else GATEWAY
HOST, _, PORT = GATEWAY.partition(":")
KEY = "111111111111"
SECRET = "local"


def send(method, path, service, *, region="us-east-1", target=None, body=b"", ctype=None):
    signed = headers(KEY, SECRET, SIGNING_HOST, method, path, "", body, region, service)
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
    return status, body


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

    show("eks ListClusters", *send("GET", "/clusters", "eks"))
    show("eks DescribeCluster demo", *send("GET", "/clusters/demo", "eks"), ok=(200, 404))

    show("docdb DescribeDBClusters", *docdb("DescribeDBClusters"))
    # A sweep re-runs against a persisted emulator, so an existing record is success.
    create_status, create_body = docdb(
        "CreateDBCluster", DBClusterIdentifier="demo-docdb", Engine="docdb")
    if create_status == 400 and "AlreadyExists" in create_body:
        show("docdb CreateDBCluster demo (exists)", create_status, create_body)
    else:
        show("docdb CreateDBCluster demo", create_status, create_body)
    show("docdb DescribeDBClusters (after)", *docdb("DescribeDBClusters"))


if __name__ == "__main__":
    main()
