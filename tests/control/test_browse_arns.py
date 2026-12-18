"""Every browse row a picker offers carries the ARN the trigger and destination fields send."""

from __future__ import annotations

import base64
import io
import json
import zipfile

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"


def exec_action(console, service, operation, **params):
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
    return payload


def browse(console, service):
    status, body = api(
        console,
        "GET",
        f"/api/browse?account={ACCOUNT}&region={REGION}&service={service}",
    )
    assert status == 200, body
    return {row["name"]: row for row in body["resources"]}


def package():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("index.py", "def handler(event, context):\n    return {}\n")
    return base64.b64encode(buffer.getvalue()).decode()


def create_function(endpoint, name):
    status, text = signed.request(
        endpoint,
        "lambda",
        ACCOUNT,
        REGION,
        "POST",
        "/2015-03-31/functions",
        json.dumps(
            {
                "FunctionName": name,
                "Runtime": "python3.12",
                "Role": f"arn:aws:iam::{ACCOUNT}:role/browse-arns",
                "Handler": "index.handler",
                "Code": {"ZipFile": package()},
            }
        ),
        {"Content-Type": "application/json"},
    )
    assert status in (200, 201, 409), text[:400]


def create_event_bus(endpoint, name):
    status, text = signed.request(
        endpoint,
        "events",
        ACCOUNT,
        REGION,
        "POST",
        "/",
        json.dumps({"Name": name}),
        {
            "Content-Type": "application/x-amz-json-1.1",
            "X-Amz-Target": "AWSEvents.CreateEventBus",
        },
    )
    assert status == 200 or "AlreadyExist" in text, f"CreateEventBus answered {status}: {text[:400]}"


def test_browse_rows_carry_the_arns_the_lambda_pickers_use(console, s3_endpoint):
    queue = "browse-arns-queue"
    topic = "browse-arns-topic"
    stream = "browse-arns-stream"
    function = "browse-arns-function"
    bus = "browse-arns-bus"
    secret = "browse-arns-secret"

    exec_action(console, "sqs", "create-queue", QueueName=queue)
    exec_action(console, "sns", "create-topic", Name=topic)
    exec_action(console, "kinesis", "create-stream", StreamName=stream, ShardCount="1")
    exec_action(console, "secretsmanager", "create-secret", Name=secret, SecretString="value")
    create_function(s3_endpoint, function)
    create_event_bus(s3_endpoint, bus)

    queues = browse(console, "sqs")
    assert queues[queue]["detail"]["arn"] == f"arn:aws:sqs:{REGION}:{ACCOUNT}:{queue}"

    topics = browse(console, "sns")
    assert topics[topic]["detail"]["arn"].endswith(f":{topic}")

    functions = browse(console, "lambda")
    assert functions[function]["detail"]["arn"] == (
        f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:{function}"
    )

    streams = browse(console, "kinesis")
    assert streams[stream]["detail"]["arn"] == (
        f"arn:aws:kinesis:{REGION}:{ACCOUNT}:stream/{stream}"
    )

    buses = browse(console, "events")
    assert buses[bus]["kind"] == "event bus"
    assert buses[bus]["detail"]["arn"] == (
        f"arn:aws:events:{REGION}:{ACCOUNT}:event-bus/{bus}"
    )

    secrets = browse(console, "secretsmanager")
    assert secrets[secret]["kind"] == "secret"
    assert secrets[secret]["detail"]["arn"].startswith(
        f"arn:aws:secretsmanager:{REGION}:{ACCOUNT}:secret:{secret}"
    )
