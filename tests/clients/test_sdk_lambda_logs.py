"""The Lambda and CloudWatch Logs SDK clients: REST-JSON and JSON through botocore."""

from __future__ import annotations

import io
import json
import time
import zipfile

import botocore.exceptions

from clients import ACCOUNT

FUNCTION = "ops-sdk-lambda-client"
ROLE = f"arn:aws:iam::{ACCOUNT}:role/ops-sdk-lambda"
HANDLER = """
def handler(event, context):
    return {"echo": event.get("value", "")}
"""


def package():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("index.py", HANDLER)
    return buffer.getvalue()


def test_the_lambda_client_runs_a_function_lifecycle(sdk):
    lambda_client = sdk("lambda")
    try:
        lambda_client.create_function(
            FunctionName=FUNCTION,
            Runtime="python3.12",
            Role=ROLE,
            Handler="index.handler",
            Code={"ZipFile": package()},
        )
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceConflictException", error

    invoked = lambda_client.invoke(
        FunctionName=FUNCTION, Payload=json.dumps({"value": "sdk"}).encode()
    )
    assert json.loads(invoked["Payload"].read()) == {"echo": "sdk"}

    published = lambda_client.publish_version(FunctionName=FUNCTION)
    assert published["Version"] != "$LATEST"

    lambda_client.create_alias(
        FunctionName=FUNCTION, Name="sdk", FunctionVersion=published["Version"]
    )
    assert lambda_client.get_alias(FunctionName=FUNCTION, Name="sdk")["Name"] == "sdk"

    lambda_client.put_function_concurrency(
        FunctionName=FUNCTION, ReservedConcurrentExecutions=2
    )
    assert lambda_client.get_function_concurrency(FunctionName=FUNCTION)[
        "ReservedConcurrentExecutions"
    ] == 2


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
