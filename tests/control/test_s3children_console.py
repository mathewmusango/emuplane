"""The S3 Tables and S3 Files console actions: /api/exec on one side, the signed REST call on the other."""

from __future__ import annotations

import json
import time

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"


def console_action(console, service, operation, **params):
    status, payload = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": service,
            "operation": operation,
            "params": params,
        },
    )
    assert status == 200, payload
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def wire(endpoint, service, method, path, body=None):
    payload = json.dumps(body) if body is not None else ""
    headers = {"Content-Type": "application/json"} if body is not None else None
    status, text = signed.request(
        endpoint, service, ACCOUNT, REGION, method, path, payload, headers
    )
    assert 200 <= status < 300, f"{method} {path}: {status} {text[:300]}"
    return json.loads(text) if text.strip() else {}


def test_the_console_runs_the_s3_tables_lifecycle(console, s3_endpoint):
    from urllib.parse import quote

    name = f"ops-console-tables-{int(time.time()) % 100000}"
    created = console_action(console, "s3tables", "create-table-bucket", name=name)
    arn = created["arn"]
    assert wire(s3_endpoint, "s3tables", "GET", f"/buckets/{quote(arn, safe='')}")["name"] == name
    listed = console_action(console, "s3tables", "list-table-buckets")
    assert name in {item["name"] for item in listed["tableBuckets"]}

    console_action(console, "s3tables", "create-namespace", tableBucketARN=arn, namespace="ops_console")
    namespaces = console_action(console, "s3tables", "list-namespaces", tableBucketARN=arn)
    assert "ops_console" in {item["namespace"][0] for item in namespaces["namespaces"]}

    console_action(
        console,
        "s3tables",
        "create-table",
        tableBucketARN=arn,
        namespace="ops_console",
        name="events",
    )
    tables = console_action(
        console, "s3tables", "list-tables", tableBucketARN=arn, namespace="ops_console"
    )
    assert "events" in {item["name"] for item in tables["tables"]}
    read = console_action(
        console,
        "s3tables",
        "get-table",
        tableBucketARN=arn,
        namespace="ops_console",
        name="events",
    )
    assert read["name"] == "events"

    console_action(
        console,
        "s3tables",
        "put-table-bucket-encryption",
        tableBucketARN=arn,
        sseAlgorithm="AES256",
    )
    assert (
        console_action(
            console, "s3tables", "get-table-bucket-encryption", tableBucketARN=arn
        )["encryptionConfiguration"]["sseAlgorithm"]
        == "AES256"
    )
    console_action(console, "s3tables", "tag-resource", resourceArn=arn, tags="team=ops")
    assert console_action(console, "s3tables", "list-tags-for-resource", resourceArn=arn)["tags"] == {
        "team": "ops"
    }
    console_action(console, "s3tables", "untag-resource", resourceArn=arn, tagKeys="team")
    assert console_action(console, "s3tables", "list-tags-for-resource", resourceArn=arn)["tags"] == {}


def test_the_console_runs_the_s3_files_lifecycle(console, s3_endpoint):
    created = console_action(
        console,
        "s3files",
        "create-file-system",
        bucket="console-files-bucket",
        roleArn=f"arn:aws:iam::{ACCOUNT}:role/s3files",
        name="console-files",
    )
    fs_id = created["fileSystemId"]
    assert (
        wire(s3_endpoint, "s3files", "GET", f"/file-systems/{fs_id}")["fileSystemId"] == fs_id
    )
    listed = console_action(console, "s3files", "list-file-systems")
    assert fs_id in {item["fileSystemId"] for item in listed["fileSystems"]}

    mount = console_action(
        console,
        "s3files",
        "create-mount-target",
        fileSystemId=fs_id,
        subnetId="subnet-0123456789abcdef0",
        securityGroups="sg-0123456789abcdef0",
    )
    assert mount["fileSystemId"] == fs_id
    update = console_action(
        console,
        "s3files",
        "update-mount-target",
        mountTargetId=mount["mountTargetId"],
        securityGroups="sg-0123456789abcdef1",
    )
    assert update["securityGroups"] == ["sg-0123456789abcdef1"]
    mounts = console_action(
        console, "s3files", "list-mount-targets", fileSystemId=fs_id
    )["mountTargets"]
    assert mount["mountTargetId"] in {item["mountTargetId"] for item in mounts}
    console_action(
        console, "s3files", "delete-mount-target", mountTargetId=mount["mountTargetId"]
    )

    point = console_action(
        console,
        "s3files",
        "create-access-point",
        fileSystemId=fs_id,
        name="console-point",
    )
    points = console_action(
        console, "s3files", "list-access-points", fileSystemId=fs_id
    )["accessPoints"]
    assert point["accessPointId"] in {item["accessPointId"] for item in points}
    console_action(
        console, "s3files", "delete-access-point", accessPointId=point["accessPointId"]
    )

    policy = json.dumps({"Version": "2012-10-17", "Statement": []})
    console_action(
        console, "s3files", "put-file-system-policy", fileSystemId=fs_id, policy=policy
    )
    assert (
        console_action(console, "s3files", "get-file-system-policy", fileSystemId=fs_id)[
            "policy"
        ]
        == policy
    )
    console_action(console, "s3files", "delete-file-system-policy", fileSystemId=fs_id)

    console_action(
        console,
        "s3files",
        "put-synchronization-configuration",
        fileSystemId=fs_id,
        expirationDataRulesJson=json.dumps([{"daysAfterLastAccess": 30}]),
        importDataRulesJson=json.dumps([{"trigger": "onFileCreated"}]),
    )
    sync = console_action(
        console, "s3files", "get-synchronization-configuration", fileSystemId=fs_id
    )
    assert sync["expirationDataRules"] == [{"daysAfterLastAccess": 30}]
    console_action(console, "s3files", "tag-resource", resourceId=fs_id, tags="env=lab")
    tags = console_action(
        console, "s3files", "list-tags-for-resource", resourceId=fs_id
    )["tags"]
    assert {"key": "env", "value": "lab"} in tags
    console_action(console, "s3files", "untag-resource", resourceId=fs_id, tagKeys="env")
    assert "env" not in {
        tag["key"]
        for tag in console_action(
            console, "s3files", "list-tags-for-resource", resourceId=fs_id
        )["tags"]
    }


def test_the_s3_files_delete_action_removes_only_its_own_file_system(console):
    created = console_action(
        console,
        "s3files",
        "create-file-system",
        bucket="console-files-doomed",
        roleArn=f"arn:aws:iam::{ACCOUNT}:role/s3files",
    )
    console_action(
        console, "s3files", "delete-file-system", fileSystemId=created["fileSystemId"]
    )
    status, payload = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "s3files",
            "operation": "get-file-system",
            "params": {"fileSystemId": created["fileSystemId"]},
        },
    )
    assert status == 400 and not payload["ok"], payload
