"""The Secrets Manager SDK client: the console's full operation set through botocore.

The wire tests sign with the control's own helper; this module drives the same
operations through botocore, so the request and response shapes the console relies
on are proven with the client a user actually holds. `CancelRotateSecret` arrived in
1.5.45, above the window floor, and is skipped on an emulator that predates it.
"""

from __future__ import annotations

import json
import os
import re
import uuid
from pathlib import Path

import botocore.exceptions
import pytest

ACCOUNT = "111111111111"
ROOT = Path(__file__).resolve().parent.parent.parent
EMULATOR = Path(os.environ.get("EP_EMULATOR_SRC") or ROOT.parent / "ministack-src")


def supports(service, operation):
    project = EMULATOR / "pyproject.toml"
    if not project.is_file():
        return False
    found = re.search(r'^version = "([^"]+)"', project.read_text(encoding="utf-8"), re.MULTILINE)
    if not found:
        return False
    import sys

    sys.path.insert(0, str(ROOT / "control"))
    from compatibility import load  # noqa: PLC0415

    return load().supports(service, operation, found.group(1))


def secret(sm, name, value="from-the-sdk", **extra):
    """A stable secret: created once, then reused by later sweeps."""
    try:
        return sm.create_secret(Name=name, SecretString=value, **extra)["ARN"]
    except sm.exceptions.ResourceExistsException:
        for page in sm.get_paginator("list_secrets").paginate():
            for item in page["SecretList"]:
                if item["Name"] == name:
                    return item["ARN"]
        raise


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
                    "Condition": {"StringEquals": {"secretsmanager:ResourceTag/sdk": label}},
                }
            ],
        }
    )


def replicated_pair(sm, sdk, name, value):
    arn = secret(sm, name, value)
    try:
        sm.replicate_secret_to_regions(
            SecretId=arn,
            AddReplicaRegions=[{"Region": "us-west-2"}],
            ForceOverwriteReplicaSecret=True,
        )
    except botocore.exceptions.ClientError as error:
        assert "InvalidParameterException" in error.response["Error"]["Code"]
        pytest.skip("needs a second enabled region")
    return arn, sdk("secretsmanager", region_name="us-west-2")


def test_the_secrets_manager_sdk_runs_the_console_lifecycle(sdk):
    sm = sdk("secretsmanager")
    name = f"ops-sdk-sm-life-{uuid.uuid4().hex[:8]}"
    created = sm.create_secret(
        Name=name,
        Description="created through botocore",
        SecretString=json.dumps({"username": "jdoe", "password": "sdk-password"}),
        Tags=[{"Key": "origin", "Value": "sdk"}],
    )
    arn = created["ARN"]
    described = sm.describe_secret(SecretId=arn)
    assert described["Name"] == name
    assert {"Key": "origin", "Value": "sdk"} in described["Tags"]
    assert (
        json.loads(sm.get_secret_value(SecretId=arn)["SecretString"])["username"] == "jdoe"
    )
    assert arn in [
        item["ARN"]
        for page in sm.get_paginator("list_secrets").paginate()
        for item in page["SecretList"]
    ]

    sm.put_secret_value(SecretId=arn, SecretString="second")
    assert sm.get_secret_value(SecretId=arn)["SecretString"] == "second"
    sm.update_secret(SecretId=arn, Description="updated through botocore", SecretString="third")
    assert sm.describe_secret(SecretId=arn)["Description"] == "updated through botocore"
    assert sm.get_secret_value(SecretId=arn)["SecretString"] == "third"

    sm.delete_secret(SecretId=arn, RecoveryWindowInDays=7)
    assert "DeletedDate" in sm.describe_secret(SecretId=arn)
    with pytest.raises(botocore.exceptions.ClientError):
        sm.get_secret_value(SecretId=arn)
    sm.restore_secret(SecretId=arn)
    assert "DeletedDate" not in sm.describe_secret(SecretId=arn)
    assert sm.get_secret_value(SecretId=arn)["SecretString"] == "third"

    sm.delete_secret(SecretId=arn, ForceDeleteWithoutRecovery=True)
    with pytest.raises(sm.exceptions.ResourceNotFoundException):
        sm.describe_secret(SecretId=arn)


def test_the_secrets_manager_sdk_puts_versions_and_moves_a_stage(sdk):
    sm = sdk("secretsmanager")
    name = f"ops-sdk-sm-ver-{uuid.uuid4().hex[:8]}"
    arn = secret(sm, name, "first")
    current = sm.get_secret_value(SecretId=arn)["VersionId"]
    stage = f"SDK{uuid.uuid4().hex[:6].upper()}"
    labelled = sm.put_secret_value(
        SecretId=arn,
        SecretString="second",
        ClientRequestToken=f"sdk-version-{uuid.uuid4().hex}",
        VersionStages=[stage],
    )["VersionId"]
    versions = sm.list_secret_version_ids(SecretId=arn)["Versions"]
    assert labelled in [item["VersionId"] for item in versions]

    sm.update_secret_version_stage(
        SecretId=arn,
        VersionStage=stage,
        MoveToVersionId=current,
        RemoveFromVersionId=labelled,
    )
    stages = {
        item["VersionId"]: item["VersionStages"]
        for item in sm.list_secret_version_ids(SecretId=arn)["Versions"]
    }
    assert stage in stages[current]
    assert stage not in stages.get(labelled, [])
    sm.update_secret_version_stage(
        SecretId=arn, VersionStage=stage, RemoveFromVersionId=current
    )


def test_the_secrets_manager_sdk_tags_policies_and_passwords(sdk):
    sm = sdk("secretsmanager")
    arn = secret(sm, "ops-sdk-sm-tags", "tagged")
    sm.tag_resource(SecretId=arn, Tags=[{"Key": "sdk", "Value": "yes"}])
    assert {"Key": "sdk", "Value": "yes"} in sm.describe_secret(SecretId=arn)["Tags"]
    sm.untag_resource(SecretId=arn, TagKeys=["sdk"])
    assert "sdk" not in {tag["Key"] for tag in sm.describe_secret(SecretId=arn)["Tags"]}

    validated = sm.validate_resource_policy(ResourcePolicy=policy_text("validate"))
    assert validated["PolicyValidationPassed"] is True
    sm.put_resource_policy(SecretId=arn, ResourcePolicy=policy_text("put"))
    assert json.loads(sm.get_resource_policy(SecretId=arn)["ResourcePolicy"]) == json.loads(
        policy_text("put")
    )
    sm.delete_resource_policy(SecretId=arn)
    assert "ResourcePolicy" not in sm.get_resource_policy(SecretId=arn)

    password = sm.get_random_password(PasswordLength=24, ExcludePunctuation=True)[
        "RandomPassword"
    ]
    assert len(password) == 24 and password.isalnum()


def test_the_secrets_manager_sdk_rotates_a_secret(sdk):
    sm = sdk("secretsmanager")
    arn = secret(sm, "ops-sdk-sm-rotate", "rotating")
    lambda_arn = f"arn:aws:lambda:us-east-1:{ACCOUNT}:function:ops-sdk-sm-rotate"
    sm.rotate_secret(
        SecretId=arn,
        RotationLambdaARN=lambda_arn,
        RotationRules={"AutomaticallyAfterDays": 30},
    )
    described = sm.describe_secret(SecretId=arn)
    assert described["RotationEnabled"] is True
    assert described["RotationLambdaARN"] == lambda_arn
    assert described["RotationRules"] == {"AutomaticallyAfterDays": 30}


def test_the_secrets_manager_sdk_cancels_rotation_on_a_newer_emulator(sdk):
    if not supports("secretsmanager", "CancelRotateSecret"):
        pytest.skip("CancelRotateSecret arrived in 1.5.45, above the window floor")
    sm = sdk("secretsmanager")
    arn = secret(sm, "ops-sdk-sm-cancel-rotate", "cancel-rotating")
    sm.rotate_secret(
        SecretId=arn,
        RotationLambdaARN=f"arn:aws:lambda:us-east-1:{ACCOUNT}:function:ops-sdk-sm-cancel",
        RotationRules={"AutomaticallyAfterDays": 30},
    )
    sm.cancel_rotate_secret(SecretId=arn)
    assert sm.describe_secret(SecretId=arn)["RotationEnabled"] is False


def test_the_secrets_manager_sdk_creates_a_binary_secret(sdk):
    sm = sdk("secretsmanager")
    name = f"ops-sdk-sm-binary-{uuid.uuid4().hex[:8]}"
    created = sm.create_secret(Name=name, SecretBinary=b"binary from botocore")
    got = sm.get_secret_value(SecretId=created["ARN"])
    assert got["SecretBinary"] == b"binary from botocore"
    assert "SecretString" not in got


def test_the_secrets_manager_sdk_replicates_and_stops_a_replica(sdk):
    sm = sdk("secretsmanager")
    arn, west = replicated_pair(sm, sdk, "ops-sdk-sm-replicate", "replicated")
    statuses = {
        item["Region"]: item["Status"]
        for item in sm.describe_secret(SecretId=arn)["ReplicationStatus"]
    }
    assert statuses["us-west-2"] == "InSync"
    replica = west.describe_secret(SecretId="ops-sdk-sm-replicate")
    assert replica["PrimaryRegion"] == "us-east-1"
    assert west.get_secret_value(SecretId=replica["ARN"])["SecretString"] == "replicated"
    after = sm.remove_regions_from_replication(
        SecretId=arn, RemoveReplicaRegions=["us-west-2"]
    )
    assert "us-west-2" not in {item["Region"] for item in after["ReplicationStatus"]}

    _, stop_west = replicated_pair(sm, sdk, "ops-sdk-sm-replica-stopped", "stop-replicated")
    replica = stop_west.describe_secret(SecretId="ops-sdk-sm-replica-stopped")
    stopped = stop_west.stop_replication_to_replica(SecretId=replica["ARN"])
    assert stopped["ARN"] == replica["ARN"]
    assert "PrimaryRegion" not in stop_west.describe_secret(SecretId=replica["ARN"])
