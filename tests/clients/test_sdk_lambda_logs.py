"""The Lambda and CloudWatch Logs SDK clients: REST-JSON and JSON through botocore."""

from __future__ import annotations

import io
import json
import time
import uuid
import zipfile

import botocore.exceptions
import pytest

FUNCTION = "ops-sdk-lambda-client"
ROLE_NAME = "ops-sdk-lambda"
HANDLER = """
def handler(event, context):
    return {"echo": event.get("value", "")}
"""
TRUST = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"Service": "lambda.amazonaws.com"},
                "Action": "sts:AssumeRole",
            }
        ],
    }
)


def package():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("index.py", HANDLER)
    return buffer.getvalue()


def ensure_role(sdk):
    """A live emulator checks the role exists; in-process it is always admitted."""

    iam = sdk("iam")
    try:
        iam.create_role(RoleName=ROLE_NAME, AssumeRolePolicyDocument=TRUST)
    except iam.exceptions.EntityAlreadyExistsException:
        pass
    account = sdk("sts").get_caller_identity()["Account"]
    return f"arn:aws:iam::{account}:role/{ROLE_NAME}"


def test_the_lambda_client_runs_a_function_lifecycle(sdk):
    lambda_client = sdk("lambda")
    role = ensure_role(sdk)
    try:
        lambda_client.create_function(
            FunctionName=FUNCTION,
            Runtime="python3.12",
            Role=role,
            Handler="index.handler",
            Code={"ZipFile": package()},
        )
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceConflictException", error

    found = lambda_client.get_function(FunctionName=FUNCTION)
    assert found["Configuration"]["Runtime"] == "python3.12"
    assert found["Code"]["RepositoryType"] == "S3"
    signing = lambda_client.get_function_code_signing_config(FunctionName=FUNCTION)
    assert signing["FunctionName"] == FUNCTION

    invoked = lambda_client.invoke(
        FunctionName=FUNCTION, Payload=json.dumps({"value": "sdk"}).encode()
    )
    assert json.loads(invoked["Payload"].read()) == {"echo": "sdk"}

    published = lambda_client.publish_version(FunctionName=FUNCTION)
    assert published["Version"] != "$LATEST"

    alias = f"sdk-{uuid.uuid4().hex[:8]}"
    lambda_client.create_alias(
        FunctionName=FUNCTION, Name=alias, FunctionVersion=published["Version"]
    )
    assert lambda_client.get_alias(FunctionName=FUNCTION, Name=alias)["Name"] == alias

    lambda_client.put_function_concurrency(
        FunctionName=FUNCTION, ReservedConcurrentExecutions=2
    )
    assert lambda_client.get_function_concurrency(FunctionName=FUNCTION)[
        "ReservedConcurrentExecutions"
    ] == 2


def test_the_lambda_client_publishes_a_layer(sdk):
    lambda_client = sdk("lambda")
    layer = f"ops-sdk-layer-{uuid.uuid4().hex[:8]}"
    published = lambda_client.publish_layer_version(
        LayerName=layer,
        Content={"ZipFile": package()},
        CompatibleRuntimes=["python3.12"],
    )
    assert published["Version"] >= 1
    versions = lambda_client.list_layer_versions(LayerName=layer)["LayerVersions"]
    assert published["Version"] in [entry["Version"] for entry in versions]


def test_the_lambda_client_deletes_a_function(sdk):
    lambda_client = sdk("lambda")
    role = ensure_role(sdk)
    name = f"ops-sdk-lambda-delete-{uuid.uuid4().hex[:8]}"
    lambda_client.create_function(
        FunctionName=name,
        Runtime="python3.12",
        Role=role,
        Handler="index.handler",
        Code={"ZipFile": package()},
    )
    lambda_client.delete_function(FunctionName=name)
    with pytest.raises(botocore.exceptions.ClientError) as error:
        lambda_client.get_function(FunctionName=name)
    assert error.value.response["Error"]["Code"] == "ResourceNotFoundException"


def test_the_logs_client_writes_and_filters_events(sdk):
    logs = sdk("logs")
    group = "/ops/sdk/logs-client"
    try:
        logs.create_log_group(logGroupName=group)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceAlreadyExistsException", error

    logs.put_retention_policy(logGroupName=group, retentionInDays=7)
    try:
        logs.create_log_stream(logGroupName=group, logStreamName="one")
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceAlreadyExistsException", error

    start = int(time.time() * 1000)
    logs.put_log_events(
        logGroupName=group,
        logStreamName="one",
        logEvents=[
            {"timestamp": start, "message": "ERROR from the SDK"},
            {"timestamp": start + 1, "message": "INFO from the SDK"},
        ],
    )
    read = logs.get_log_events(
        logGroupName=group, logStreamName="one", startTime=start - 1000, limit=50
    )
    assert [event["message"] for event in read["events"]] == [
        "ERROR from the SDK",
        "INFO from the SDK",
    ]
    filtered = logs.filter_log_events(
        logGroupName=group, filterPattern="ERROR", startTime=start - 1000, limit=50
    )
    assert [event["message"] for event in filtered["events"]] == ["ERROR from the SDK"]
