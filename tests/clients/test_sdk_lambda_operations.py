"""Every Lambda operation the console exposes, driven through a botocore client."""

from __future__ import annotations

import io
import json
import os
import re
import uuid
import zipfile
from pathlib import Path

import botocore.exceptions
import pytest

ROLE_NAME = "ops-sdk-lambda-operations"
ROOT = Path(__file__).resolve().parent.parent.parent
EMULATOR = Path(os.environ.get("EP_EMULATOR_SRC") or ROOT.parent / "ministack-src")


def supports(service, operation):
    project = EMULATOR / "pyproject.toml"
    if not project.is_file():
        return False
    found = re.search(r'^version = "([^"]+)"', project.read_text(encoding="utf-8"), re.MULTILINE)
    if not found:
        return False
    from compatibility import load

    return load().supports(service, operation, found.group(1))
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


def package(source=HANDLER):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("index.py", source)
    return buffer.getvalue()


def ensure_role(sdk):
    iam = sdk("iam")
    try:
        iam.create_role(RoleName=ROLE_NAME, AssumeRolePolicyDocument=TRUST)
    except iam.exceptions.EntityAlreadyExistsException:
        pass
    account = sdk("sts").get_caller_identity()["Account"]
    return f"arn:aws:iam::{account}:role/{ROLE_NAME}"


def unique(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def create_function(client, role, name, **extra):
    options = {
        "FunctionName": name,
        "Runtime": "python3.12",
        "Role": role,
        "Handler": "index.handler",
        "Code": {"ZipFile": package()},
    }
    options.update(extra)
    return client.create_function(**options)


def create_durable_function(client, role, name):
    """A durable function: the pinned botocore model omits Enabled, which the emulator reads."""
    create_function(client, role, name)

    def inject(params=None, **_kwargs):
        body = json.loads(params["body"].decode())
        body.setdefault("DurableConfig", {})["Enabled"] = True
        data = json.dumps(body).encode()
        params["body"] = data
        params["headers"]["Content-Length"] = str(len(data))

    handler = client.meta.events.register(
        "before-call.lambda.UpdateFunctionConfiguration", inject
    )
    try:
        client.update_function_configuration(
            FunctionName=name, DurableConfig={"ExecutionTimeout": 900}
        )
    finally:
        client.meta.events.unregister(
            "before-call.lambda.UpdateFunctionConfiguration", handler
        )


def header(response, name):
    headers = response.get("ResponseMetadata", {}).get("HTTPHeaders", {})
    for key, value in headers.items():
        if key.lower() == name.lower():
            return value
    return None


def test_the_sdk_covers_function_lifecycle_and_extras(sdk):
    client = sdk("lambda")
    role = ensure_role(sdk)
    name = unique("ops-sdk-lambda-ops")
    created = create_function(
        client,
        role,
        name,
        Description="sdk lifecycle",
        MemorySize=256,
        Timeout=12,
        Environment={"Variables": {"TEAM": "ops"}},
    )
    assert created["FunctionName"] == name
    assert client.list_functions()["Functions"]
    found = client.get_function(FunctionName=name)
    assert found["Configuration"]["Description"] == "sdk lifecycle"
    config = client.get_function_configuration(FunctionName=name)
    assert config["MemorySize"] == 256

    updated_code = client.update_function_code(
        FunctionName=name, ZipFile=package(source=HANDLER + "\n# updated\n")
    )
    assert updated_code["FunctionName"] == name
    updated = client.update_function_configuration(
        FunctionName=name,
        Description="sdk updated",
        MemorySize=512,
        Timeout=20,
        Environment={"Variables": {"TEAM": "updated"}},
        TracingConfig={"Mode": "Active"},
    )
    assert updated["MemorySize"] == 512
    assert updated["Environment"]["Variables"] == {"TEAM": "updated"}

    invoked = client.invoke(
        FunctionName=name, Payload=json.dumps({"value": "sdk"}).encode()
    )
    assert json.loads(invoked["Payload"].read()) == {"echo": "sdk"}

    settings = client.get_account_settings()
    assert settings["AccountLimit"]["ConcurrentExecutions"] > 0

    csc = f"arn:aws:lambda:us-east-1:111111111111:code-signing-config:{unique('csc')}"
    attached = client.put_function_code_signing_config(
        FunctionName=name, CodeSigningConfigArn=csc
    )
    assert attached["CodeSigningConfigArn"] == csc
    assert client.get_function_code_signing_config(FunctionName=name)[
        "CodeSigningConfigArn"
    ] == csc
    client.delete_function_code_signing_config(FunctionName=name)
    assert client.get_function_code_signing_config(FunctionName=name)[
        "CodeSigningConfigArn"
    ] == ""

    assert client.get_function_recursion_config(FunctionName=name)[
        "RecursiveLoop"
    ] == "Terminate"
    client.put_function_recursion_config(FunctionName=name, RecursiveLoop="Allow")
    assert client.get_function_recursion_config(FunctionName=name)[
        "RecursiveLoop"
    ] == "Allow"

    client.put_function_concurrency(
        FunctionName=name, ReservedConcurrentExecutions=2
    )
    assert client.get_function_concurrency(FunctionName=name)[
        "ReservedConcurrentExecutions"
    ] == 2
    assert client.put_provisioned_concurrency_config(
        FunctionName=name,
        Qualifier="$LATEST",
        ProvisionedConcurrentExecutions=2,
    )["Status"] == "READY"
    assert client.get_provisioned_concurrency_config(
        FunctionName=name, Qualifier="$LATEST"
    )["RequestedProvisionedConcurrentExecutions"] == 2
    client.delete_provisioned_concurrency_config(
        FunctionName=name, Qualifier="$LATEST"
    )
    client.delete_function_concurrency(FunctionName=name)

    streamed = client.invoke_with_response_stream(
        FunctionName=name, Payload=json.dumps({"value": "stream"}).encode()
    )
    assert streamed["StatusCode"] == 200
    if streamed.get("EventStream"):
        assert next(iter(streamed["EventStream"])) is not None


def test_the_sdk_covers_versions_aliases_and_policies(sdk):
    client = sdk("lambda")
    role = ensure_role(sdk)
    name = unique("ops-sdk-lambda-versions")
    create_function(client, role, name)
    version = client.publish_version(FunctionName=name, Description="sdk version")
    assert version["Version"] != "$LATEST"
    listed = client.list_versions_by_function(FunctionName=name)["Versions"]
    assert version["Version"] in [entry["Version"] for entry in listed]

    alias = unique("sdk-alias")
    created = client.create_alias(
        FunctionName=name, Name=alias, FunctionVersion=version["Version"]
    )
    assert created["Name"] == alias
    assert client.get_alias(FunctionName=name, Name=alias)["Name"] == alias
    assert alias in [
        entry["Name"] for entry in client.list_aliases(FunctionName=name)["Aliases"]
    ]
    updated = client.update_alias(
        FunctionName=name,
        Name=alias,
        FunctionVersion="$LATEST",
        Description="moved",
    )
    assert updated["Description"] == "moved"
    client.delete_alias(FunctionName=name, Name=alias)

    arn = client.get_function_configuration(FunctionName=name)["FunctionArn"]
    client.tag_resource(Resource=arn, Tags={"team": "ops"})
    assert client.list_tags(Resource=arn)["Tags"] == {"team": "ops"}
    client.untag_resource(Resource=arn, TagKeys=["team"])
    assert client.list_tags(Resource=arn)["Tags"] == {}

    client.add_permission(
        FunctionName=name,
        StatementId="sdk-invoke",
        Action="lambda:InvokeFunction",
        Principal="*",
    )
    assert "sdk-invoke" in client.get_policy(FunctionName=name)["Policy"]
    client.remove_permission(FunctionName=name, StatementId="sdk-invoke")

    if supports("lambda", "PutResourcePolicy"):
        policy = json.dumps(
            {
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Effect": "Allow",
                        "Principal": {"Service": "sns.amazonaws.com"},
                        "Action": "lambda:InvokeFunction",
                        "Resource": arn,
                    }
                ],
            }
        )
        put = client.put_resource_policy(ResourceArn=arn, Policy=policy)
        assert put["RevisionId"]
        got = client.get_resource_policy(ResourceArn=arn)
        assert got["RevisionId"] == put["RevisionId"]
        client.delete_resource_policy(ResourceArn=arn)

    doomed = unique("ops-sdk-lambda-delete")
    create_function(client, role, doomed)
    client.delete_function(FunctionName=doomed)
    with pytest.raises(botocore.exceptions.ClientError) as error:
        client.get_function(FunctionName=doomed)
    assert error.value.response["Error"]["Code"] == "ResourceNotFoundException"

    versioned = unique("ops-sdk-lambda-delete-version")
    create_function(client, role, versioned)
    published = client.publish_version(FunctionName=versioned)["Version"]
    client.delete_function(FunctionName=versioned, Qualifier=published)
    with pytest.raises(botocore.exceptions.ClientError):
        client.get_function(FunctionName=versioned, Qualifier=published)


def test_the_sdk_covers_event_sources_and_urls(sdk):
    client = sdk("lambda")
    role = ensure_role(sdk)
    name = unique("ops-sdk-lambda-esm")
    create_function(client, role, name)
    sqs = sdk("sqs")
    queue_name = unique("ops-sdk-lambda-queue")
    sqs.create_queue(QueueName=queue_name)
    queue_arn = sqs.get_queue_url(QueueName=queue_name)["QueueUrl"]
    account = sdk("sts").get_caller_identity()["Account"]
    source = f"arn:aws:sqs:us-east-1:{account}:{queue_name}"
    assert queue_arn

    mapping = client.create_event_source_mapping(
        FunctionName=name, EventSourceArn=source, BatchSize=10
    )
    ident = mapping["UUID"]
    assert client.get_event_source_mapping(UUID=ident)["UUID"] == ident
    assert ident in [
        entry["UUID"]
        for entry in client.list_event_source_mappings(FunctionName=name)[
            "EventSourceMappings"
        ]
    ]
    updated = client.update_event_source_mapping(UUID=ident, BatchSize=5)
    assert updated["BatchSize"] == 5
    client.delete_event_source_mapping(UUID=ident)

    url = client.create_function_url_config(FunctionName=name, AuthType="NONE")
    assert url["FunctionUrl"].startswith("https://")
    assert client.get_function_url_config(FunctionName=name)["AuthType"] == "NONE"
    listed = client.list_function_url_configs(FunctionName=name)["FunctionUrlConfigs"]
    assert listed
    assert client.update_function_url_config(
        FunctionName=name, AuthType="AWS_IAM"
    )["AuthType"] == "AWS_IAM"
    client.delete_function_url_config(FunctionName=name)

    if supports("lambda", "UpdateFunctionEventInvokeConfig"):
        client.put_function_event_invoke_config(
            FunctionName=name,
            MaximumRetryAttempts=2,
            MaximumEventAgeInSeconds=120,
        )
        configured = client.get_function_event_invoke_config(FunctionName=name)
        assert configured["MaximumRetryAttempts"] == 2
        client.update_function_event_invoke_config(
            FunctionName=name, MaximumRetryAttempts=1
        )
        assert client.list_function_event_invoke_configs(FunctionName=name)[
            "FunctionEventInvokeConfigs"
        ]
        client.delete_function_event_invoke_config(FunctionName=name)


def test_the_sdk_covers_layers_and_permissions(sdk):
    client = sdk("lambda")
    layer = unique("ops-sdk-lambda-layer-ops")
    published = client.publish_layer_version(
        LayerName=layer,
        Content={"ZipFile": package()},
        CompatibleRuntimes=["python3.12"],
    )
    version = published["Version"]
    arn = published["LayerVersionArn"]
    assert client.get_layer_version(LayerName=layer, VersionNumber=version)[
        "LayerVersionArn"
    ] == arn
    assert client.get_layer_version_by_arn(Arn=arn)["Version"] == version
    assert version in [
        entry["Version"]
        for entry in client.list_layer_versions(LayerName=layer)["LayerVersions"]
    ]
    assert layer in [entry["LayerName"] for entry in client.list_layers()["Layers"]]
    client.add_layer_version_permission(
        LayerName=layer,
        VersionNumber=version,
        StatementId="sdk-public",
        Action="lambda:GetLayerVersion",
        Principal="*",
    )
    assert "sdk-public" in client.get_layer_version_policy(
        LayerName=layer, VersionNumber=version
    )["Policy"]
    client.remove_layer_version_permission(
        LayerName=layer, VersionNumber=version, StatementId="sdk-public"
    )
    client.delete_layer_version(LayerName=layer, VersionNumber=version)


def test_the_sdk_covers_durable_executions_and_callbacks(sdk):
    client = sdk("lambda")
    role = ensure_role(sdk)
    name = unique("ops-sdk-lambda-durable")
    create_durable_function(client, role, name)
    invoked = client.invoke(
        FunctionName=name, Payload=json.dumps({"value": "durable"}).encode()
    )
    arn = header(invoked, "x-amz-durable-execution-arn")
    token = header(invoked, "x-amz-durable-checkpoint-token")
    assert arn and token

    listed = client.list_durable_executions_by_function(
        FunctionName=name, Qualifier="$LATEST"
    )["DurableExecutions"]
    assert arn in [entry["DurableExecutionArn"] for entry in listed]
    execution = client.get_durable_execution(DurableExecutionArn=arn)
    assert execution["Status"] == "RUNNING"
    history = client.get_durable_execution_history(DurableExecutionArn=arn)
    assert "ExecutionStarted" in [event["EventType"] for event in history["Events"]]
    state = client.get_durable_execution_state(
        DurableExecutionArn=arn, CheckpointToken=token
    )
    assert state["Operations"]

    checkpoint = client.checkpoint_durable_execution(
        DurableExecutionArn=arn,
        CheckpointToken=token,
        Updates=[
            {
                "Id": "sdk-wait",
                "Type": "WAIT",
                "Action": "START",
                "Name": "wait",
                "WaitOptions": {"WaitSeconds": 60},
            }
        ],
    )
    assert checkpoint["CheckpointToken"] != token
    started = client.stop_durable_execution(DurableExecutionArn=arn)
    assert started["StopTimestamp"]
    assert client.get_durable_execution(DurableExecutionArn=arn)["Status"] == "STOPPED"

    callback_arn = unique("ops-sdk-lambda-callback")
    create_durable_function(client, role, callback_arn)
    for action in ("success", "failure", "heartbeat"):
        fresh = client.invoke(
            FunctionName=callback_arn, Payload=json.dumps({"value": action}).encode()
        )
        fresh_arn = header(fresh, "x-amz-durable-execution-arn")
        fresh_token = header(fresh, "x-amz-durable-checkpoint-token")
        started_callback = client.checkpoint_durable_execution(
            DurableExecutionArn=fresh_arn,
            CheckpointToken=fresh_token,
            Updates=[
                {
                    "Id": f"sdk-callback-{action}",
                    "Type": "CALLBACK",
                    "Action": "START",
                    "Name": "wait",
                    "CallbackOptions": {
                        "TimeoutSeconds": 300,
                        "HeartbeatTimeoutSeconds": 60,
                    },
                }
            ],
        )
        callback = next(
            entry
            for entry in started_callback["NewExecutionState"]["Operations"]
            if entry["Id"] == f"sdk-callback-{action}"
        )
        callback_id = callback["CallbackDetails"]["CallbackId"]
        if action == "success":
            client.send_durable_execution_callback_success(
                CallbackId=callback_id, Result=b"done"
            )
        elif action == "failure":
            client.send_durable_execution_callback_failure(
                CallbackId=callback_id,
                Error={"ErrorType": "OpsFailed", "ErrorMessage": "nope"},
            )
        else:
            client.send_durable_execution_callback_heartbeat(CallbackId=callback_id)
