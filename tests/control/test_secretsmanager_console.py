"""The Secrets Manager console actions: /api/exec on one side, the signed JSON wire on the other.

Every console action is exercised here: a secret created, read, updated, versioned,
tagged, rotated, replicated, given a resource policy, deleted and restored from the
console is checked through the emulator's Secrets Manager JSON protocol, and the reads
hold too. Read and tag cases reuse a stable secret; delete and version cases create a
secret of their own so a second sweep never collides.
"""

from __future__ import annotations

import json
import uuid

import pytest
import signed
from conftest import ACCOUNT, api, requires

REGION = "us-east-1"
SECOND_REGION = "us-west-2"
TARGET = "secretsmanager."
HEADERS = {"Content-Type": "application/x-amz-json-1.0"}


def wire(endpoint, action, region=REGION, **params):
    headers = dict(HEADERS, **{"X-Amz-Target": TARGET + action})
    return signed.request(
        endpoint, "secretsmanager", ACCOUNT, region, "POST", "/", json.dumps(params), headers
    )


def wire_ok(endpoint, action, region=REGION, **params):
    status, body = wire(endpoint, action, region=region, **params)
    assert status == 200, f"{action} answered {status}: {body[:400]}"
    return json.loads(body or "{}")


def exec_action(console, operation, region=REGION, **params):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": region,
            "service": "secretsmanager",
            "operation": operation,
            "params": params,
        },
    )


def action(console, operation, region=REGION, **params):
    status, payload = exec_action(console, operation, region=region, **params)
    assert status == 200, payload
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def refused(console, operation, region=REGION, **params):
    status, payload = exec_action(console, operation, region=region, **params)
    assert status == 400, (status, payload)
    assert not payload["ok"], payload
    return payload


def secret(console, name, value="console-secret", **extra):
    """The ARN of a stable secret: created once, reused by later sweeps."""
    status, payload = exec_action(
        console, "create-secret", Name=name, SecretString=value, **extra
    )
    if status == 200 and payload.get("ok"):
        return json.loads(payload["body"] or "{}")["ARN"]
    text = json.dumps(payload)
    assert "ResourceExists" in text, text[:400]
    listed = action(console, "list-secrets", IncludePlannedDeletion=True)["SecretList"]
    return next(item["ARN"] for item in listed if item["Name"] == name)


def policy_text(label):
    return json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Effect": "Allow",
                    "Principal": {"AWS": f"arn:aws:iam::{ACCOUNT}:root"},
                    "Action": "secretsmanager:GetSecretValue",
                    "Resource": "*",
                    "Condition": {
                        "StringEquals": {"secretsmanager:ResourceTag/console": label}
                    },
                }
            ],
        }
    )


def replicated(console, name, value):
    """A replicated secret, or a skip when the account has only one enabled Region."""
    arn = secret(console, name, value)
    status, payload = exec_action(
        console,
        "replicate-secret-to-regions",
        SecretId=arn,
        AddReplicaRegions=json.dumps([{"Region": SECOND_REGION}]),
        ForceOverwriteReplicaSecret=True,
    )
    if status == 200 and payload.get("ok"):
        return arn, json.loads(payload["body"] or "{}")
    text = json.dumps(payload)
    assert "InvalidParameterException" in text, text[:400]
    pytest.skip("needs a second enabled region")


def test_every_secrets_manager_page_is_a_console_route(control):
    assert control.is_console_route("/secretsmanager/home")
    assert control.is_console_route("/secretsmanager/create")
    assert control.is_console_route(
        "/secretsmanager/secrets/arn%3Aaws%3Asecretsmanager%3Aus-east-1%3A111111111111%3Asecret%2Fconsole"
    )
    assert not control.is_console_route("/api/browse")


def test_create_secret_from_the_console_is_read_back_on_the_wire(console, s3_endpoint):
    name = f"console-sm-created-{uuid.uuid4().hex[:8]}"
    created = action(
        console,
        "create-secret",
        Name=name,
        Description="created by the console test",
        SecretString=json.dumps({"username": "jdoe", "password": "not-a-real-password"}),
        Tags="team=platform, env=dev",
    )
    arn = created["ARN"]
    described = wire_ok(s3_endpoint, "DescribeSecret", SecretId=arn)
    assert described["Name"] == name
    assert described["Description"] == "created by the console test"
    assert {"Key": "team", "Value": "platform"} in described["Tags"]
    got = wire_ok(s3_endpoint, "GetSecretValue", SecretId=arn)
    assert json.loads(got["SecretString"]) == {
        "username": "jdoe",
        "password": "not-a-real-password",
    }
    listed = action(console, "list-secrets")["SecretList"]
    assert arn in [item["ARN"] for item in listed]


def test_console_list_filters_secrets_by_name(console):
    arn = secret(console, "console-sm-listed", "listed")
    found = action(
        console,
        "list-secrets",
        Filters=json.dumps([{"Key": "name", "Values": ["console-sm-listed"]}]),
    )["SecretList"]
    assert arn in [item["ARN"] for item in found]
    missing = action(
        console,
        "list-secrets",
        Filters=json.dumps([{"Key": "name", "Values": ["no-such-console-secret"]}]),
    )["SecretList"]
    assert arn not in [item["ARN"] for item in missing]


def test_describe_and_get_secret_value_from_the_console(console, s3_endpoint):
    arn = secret(console, "console-sm-read", "read-back")
    described = action(console, "describe-secret", SecretId=arn)
    assert described["ARN"] == arn
    assert described["Name"] == "console-sm-read"
    got = action(console, "get-secret-value", SecretId=arn)
    assert got["SecretString"] == "read-back"
    assert "AWSCURRENT" in got["VersionStages"]
    wire_got = wire_ok(s3_endpoint, "GetSecretValue", SecretId=arn)
    assert wire_got["SecretString"] == "read-back"


def test_put_secret_value_and_update_secret_from_the_console(console, s3_endpoint):
    arn = secret(console, "console-sm-updated", "before")
    action(console, "put-secret-value", SecretId=arn, SecretString="after-put")
    assert wire_ok(s3_endpoint, "GetSecretValue", SecretId=arn)["SecretString"] == "after-put"
    action(
        console,
        "update-secret",
        SecretId=arn,
        Description="updated by the console",
        SecretString="after-update",
    )
    assert wire_ok(s3_endpoint, "GetSecretValue", SecretId=arn)["SecretString"] == "after-update"
    assert (
        wire_ok(s3_endpoint, "DescribeSecret", SecretId=arn)["Description"]
        == "updated by the console"
    )


def test_console_create_secret_supports_a_binary_value(console, s3_endpoint):
    name = f"console-sm-binary-{uuid.uuid4().hex[:8]}"
    created = action(
        console,
        "create-secret",
        Name=name,
        SecretBinary="aGVsbG8gY29uc29sZQ==",
    )
    got = wire_ok(s3_endpoint, "GetSecretValue", SecretId=created["ARN"])
    assert got["SecretBinary"] == "aGVsbG8gY29uc29sZQ=="
    assert "SecretString" not in got


def test_list_secret_version_ids_and_update_stage_from_the_console(console, s3_endpoint):
    name = f"console-sm-stage-{uuid.uuid4().hex[:8]}"
    arn = secret(console, name, "first")
    current = action(console, "get-secret-value", SecretId=arn)["VersionId"]
    stage = f"CONSOLE{uuid.uuid4().hex[:6].upper()}"
    labelled = action(
        console,
        "put-secret-value",
        SecretId=arn,
        SecretString="second",
        ClientRequestToken=f"console-stage-{uuid.uuid4().hex[:8]}",
        VersionStages=stage,
    )["VersionId"]
    versions = action(console, "list-secret-version-ids", SecretId=arn)["Versions"]
    assert labelled in [item["VersionId"] for item in versions]

    action(
        console,
        "update-secret-version-stage",
        SecretId=arn,
        VersionStage=stage,
        MoveToVersionId=current,
        RemoveFromVersionId=labelled,
    )
    stages = {
        item["VersionId"]: item["VersionStages"]
        for item in wire_ok(s3_endpoint, "ListSecretVersionIds", SecretId=arn)["Versions"]
    }
    assert stage in stages[current]
    assert stage not in stages.get(labelled, [])

    action(
        console,
        "update-secret-version-stage",
        SecretId=arn,
        VersionStage=stage,
        RemoveFromVersionId=current,
    )
    stages = {
        item["VersionId"]: item["VersionStages"]
        for item in action(console, "list-secret-version-ids", SecretId=arn)["Versions"]
    }
    assert stage not in stages[current]


def test_get_random_password_from_the_console(console):
    answer = action(
        console,
        "get-random-password",
        PasswordLength="24",
        ExcludePunctuation=True,
    )
    password = answer["RandomPassword"]
    assert len(password) == 24
    assert password.isalnum()


def test_delete_and_restore_secret_from_the_console(console, s3_endpoint):
    name = f"console-sm-delete-{uuid.uuid4().hex[:8]}"
    arn = secret(console, name, "restorable")
    action(console, "delete-secret", SecretId=arn, RecoveryWindowInDays="7")
    status, body = wire(s3_endpoint, "GetSecretValue", SecretId=arn)
    assert status == 400, body[:300]
    assert "InvalidRequestException" in body
    assert "DeletedDate" in wire_ok(s3_endpoint, "DescribeSecret", SecretId=arn)
    listed = action(console, "list-secrets", IncludePlannedDeletion=True)["SecretList"]
    assert arn in [item["ARN"] for item in listed]

    action(console, "restore-secret", SecretId=arn)
    assert "DeletedDate" not in wire_ok(s3_endpoint, "DescribeSecret", SecretId=arn)
    assert wire_ok(s3_endpoint, "GetSecretValue", SecretId=arn)["SecretString"] == "restorable"


def test_force_delete_secret_from_the_console(console, s3_endpoint):
    name = f"console-sm-force-{uuid.uuid4().hex[:8]}"
    arn = secret(console, name, "gone")
    action(console, "delete-secret", SecretId=arn, ForceDeleteWithoutRecovery=True)
    status, body = wire(s3_endpoint, "GetSecretValue", SecretId=arn)
    assert status == 400, body[:300]
    assert "ResourceNotFoundException" in body


def test_rotate_secret_from_the_console(console, s3_endpoint):
    arn = secret(console, "console-sm-rotating", "rotating")
    lambda_arn = f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:console-sm-rotate"
    action(
        console,
        "rotate-secret",
        SecretId=arn,
        RotationLambdaARN=lambda_arn,
        AutomaticallyAfterDays="30",
    )
    described = wire_ok(s3_endpoint, "DescribeSecret", SecretId=arn)
    assert described["RotationEnabled"] is True
    assert described["RotationLambdaARN"] == lambda_arn
    assert described["RotationRules"] == {"AutomaticallyAfterDays": 30}


def test_cancel_rotate_secret_from_the_console(console, s3_endpoint):
    requires("secretsmanager", "CancelRotateSecret")
    arn = secret(console, "console-sm-cancel-rotating", "cancel-rotating")
    action(
        console,
        "rotate-secret",
        SecretId=arn,
        RotationLambdaARN=f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:console-sm-cancel",
        AutomaticallyAfterDays="30",
    )
    action(console, "cancel-rotate-secret", SecretId=arn)
    assert wire_ok(s3_endpoint, "DescribeSecret", SecretId=arn)["RotationEnabled"] is False


def test_tags_from_the_console_are_read_back_on_the_wire(console, s3_endpoint):
    arn = secret(console, "console-sm-tagged", "tagged")
    action(
        console,
        "tag-resource",
        SecretId=arn,
        Tags="console=yes, owner=platform",
    )
    tags = {tag["Key"]: tag["Value"] for tag in wire_ok(s3_endpoint, "DescribeSecret", SecretId=arn)["Tags"]}
    assert tags["console"] == "yes"
    assert tags["owner"] == "platform"
    action(console, "untag-resource", SecretId=arn, TagKeys="console, owner")
    tags = {tag["Key"]: tag["Value"] for tag in wire_ok(s3_endpoint, "DescribeSecret", SecretId=arn)["Tags"]}
    assert "console" not in tags
    assert "owner" not in tags


def test_resource_policy_actions_from_the_console(console, s3_endpoint):
    arn = secret(console, "console-sm-policy", "policy")
    validated = action(
        console,
        "validate-resource-policy",
        SecretId=arn,
        ResourcePolicy=policy_text("validate"),
    )
    assert validated["PolicyValidationPassed"] is True
    assert validated["ValidationErrors"] == []

    action(console, "put-resource-policy", SecretId=arn, ResourcePolicy=policy_text("put"))
    got = wire_ok(s3_endpoint, "GetResourcePolicy", SecretId=arn)
    assert json.loads(got["ResourcePolicy"]) == json.loads(policy_text("put"))
    assert json.loads(action(console, "get-resource-policy", SecretId=arn)["ResourcePolicy"]) == json.loads(
        policy_text("put")
    )

    action(console, "delete-resource-policy", SecretId=arn)
    got = wire_ok(s3_endpoint, "GetResourcePolicy", SecretId=arn)
    assert "ResourcePolicy" not in got


def test_replication_actions_from_the_console(console, s3_endpoint):
    arn, replicated_to = replicated(console, "console-sm-replicated", "replicated")
    assert replicated_to["ARN"] == arn
    statuses = {item["Region"]: item["Status"] for item in replicated_to["ReplicationStatus"]}
    assert statuses[SECOND_REGION] == "InSync"
    replica = wire_ok(s3_endpoint, "DescribeSecret", region=SECOND_REGION, SecretId="console-sm-replicated")
    assert replica["PrimaryRegion"] == REGION

    after = action(
        console,
        "remove-regions-from-replication",
        SecretId=arn,
        RemoveReplicaRegions=SECOND_REGION,
    )
    assert SECOND_REGION not in {item["Region"] for item in after["ReplicationStatus"]}
    status, body = wire(
        s3_endpoint, "DescribeSecret", region=SECOND_REGION, SecretId="console-sm-replicated"
    )
    assert status == 400, body[:300]
    assert "ResourceNotFoundException" in body


def test_stop_replication_to_replica_from_the_console(console, s3_endpoint):
    name = "console-sm-replicas-stopped"
    _, _ = replicated(console, name, "stopped")
    replica = wire_ok(s3_endpoint, "DescribeSecret", region=SECOND_REGION, SecretId=name)
    stopped = action(
        console,
        "stop-replication-to-replica",
        region=SECOND_REGION,
        SecretId=replica["ARN"],
    )
    assert stopped["ARN"] == replica["ARN"]
    described = wire_ok(
        s3_endpoint, "DescribeSecret", region=SECOND_REGION, SecretId=replica["ARN"]
    )
    assert "PrimaryRegion" not in described
    assert (
        wire_ok(s3_endpoint, "GetSecretValue", region=SECOND_REGION, SecretId=replica["ARN"])[
            "SecretString"
        ]
        == "stopped"
    )


def test_missing_required_parameters_are_refused(console):
    payload = refused(console, "describe-secret")
    assert "missing parameter" in (payload.get("error") or "")
