"""The Lambda console actions: each one answers, and the signed client reads the same state.

The console surface is `/api/exec`; the wire surface is the emulator's REST protocol, so a
change made from the page is proven by a client call and the other way round.
"""

from __future__ import annotations

import base64
import io
import json
import zipfile
from urllib.parse import urlencode

import signed
from conftest import ACCOUNT, api, at_least, requires

REGION = "us-east-1"
ROLE_NAME = "ops-lambda-console"
ROLE = f"arn:aws:iam::{ACCOUNT}:role/{ROLE_NAME}"
FORM = {"Content-Type": "application/x-www-form-urlencoded"}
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
HANDLER = """
def handler(event, context):
    return {"echo": event.get("value", "")}
"""


def wire(endpoint, method, path, body=""):
    headers = {"Content-Type": "application/json"} if body else None
    status, text = signed.request(
        endpoint, "lambda", ACCOUNT, REGION, method, path, body, headers
    )
    return status, json.loads(text or "{}")


def ensure_role(endpoint):
    body = urlencode(
        {
            "Action": "CreateRole",
            "Version": "2010-05-08",
            "RoleName": ROLE_NAME,
            "AssumeRolePolicyDocument": TRUST,
        }
    )
    status, text = signed.request(endpoint, "iam", ACCOUNT, REGION, "POST", "/", body, FORM)
    assert status == 200 or "EntityAlreadyExists" in text, text[:300]


def package():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("index.py", HANDLER)
    return base64.b64encode(buffer.getvalue()).decode()


def create_function(endpoint, name):
    """A function of this test's own; a lab sweep re-runs against the one it left behind."""
    ensure_role(endpoint)
    status, answer = wire(
        endpoint,
        "POST",
        "/2015-03-31/functions",
        json.dumps(
            {
                "FunctionName": name,
                "Runtime": "python3.12",
                "Role": ROLE,
                "Handler": "index.handler",
                "Code": {"ZipFile": package()},
            }
        ),
    )
    assert status in (200, 201, 409), answer
    return name


def function_arn(name):
    return f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:{name}"


def exec_action(console, operation, **params):
    status, payload = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "lambda",
            "operation": operation,
            "params": params,
        },
    )
    assert status == 200, payload
    return payload


def action(console, operation, **params):
    payload = exec_action(console, operation, **params)
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def test_list_functions_includes_a_function_created_on_the_wire(s3_endpoint, console):
    create_function(s3_endpoint, "ops-console-lambda-list")
    listed = action(console, "list-functions")["Functions"]
    assert "ops-console-lambda-list" in [entry["FunctionName"] for entry in listed]


def test_get_configuration_names_the_runtime(s3_endpoint, console):
    create_function(s3_endpoint, "ops-console-lambda-config")
    config = action(console, "get-configuration", FunctionName="ops-console-lambda-config")
    assert config["Runtime"] == "python3.12"
    assert config["Handler"] == "index.handler"


def test_get_function_returns_configuration_and_code(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-fetch")
    found = action(console, "get-function", FunctionName=name)
    assert found["Configuration"]["Runtime"] == "python3.12"
    assert found["Code"]["RepositoryType"] == "S3"
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}")
    assert status == 200, answer
    assert answer["Configuration"]["FunctionName"] == name


def test_invoke_returns_the_handler_result(s3_endpoint, console):
    create_function(s3_endpoint, "ops-console-lambda-invoke")
    payload = exec_action(
        console,
        "invoke-function",
        FunctionName="ops-console-lambda-invoke",
        Payload=json.dumps({"value": "run"}),
    )
    assert payload["ok"], payload
    assert json.loads(payload["body"]) == {"echo": "run"}


def test_publish_version_is_listed_by_both_surfaces(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-version")
    published = action(console, "publish-version", FunctionName=name)
    assert published["Version"] != "$LATEST"
    listed = action(console, "list-versions", FunctionName=name)["Versions"]
    assert published["Version"] in [entry["Version"] for entry in listed]
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/versions")
    assert status == 200, answer
    assert published["Version"] in [entry["Version"] for entry in answer["Versions"]]


def test_alias_create_update_delete_round_trip(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-alias")
    created = action(
        console, "create-alias", FunctionName=name, Name="live", FunctionVersion="$LATEST"
    )
    assert created["Name"] == "live"
    status, read = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/aliases/live")
    assert status == 200 and read["Name"] == "live"
    listed = action(console, "list-aliases", FunctionName=name)["Aliases"]
    assert "live" in [entry["Name"] for entry in listed]
    action(
        console,
        "update-alias",
        FunctionName=name,
        Name="live",
        FunctionVersion="$LATEST",
        Description="moved",
    )
    status, read = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/aliases/live")
    assert status == 200 and read["Description"] == "moved"
    action(console, "delete-alias", FunctionName=name, Name="live")
    status, _ = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/aliases/live")
    assert status == 404


def test_concurrency_round_trip(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-concurrency")
    action(console, "put-concurrency", FunctionName=name, ReservedConcurrentExecutions="4")
    assert action(console, "get-concurrency", FunctionName=name)[
        "ReservedConcurrentExecutions"
    ] == 4
    status, read = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/concurrency")
    assert status == 200 and read["ReservedConcurrentExecutions"] == 4
    action(console, "delete-concurrency", FunctionName=name)
    assert action(console, "get-concurrency", FunctionName=name) == {}


def test_function_url_round_trip(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-url")
    created = action(console, "create-function-url", FunctionName=name, AuthType="NONE")
    assert created["AuthType"] == "NONE"
    assert action(console, "get-function-url", FunctionName=name)["FunctionUrl"].startswith(
        "http"
    )
    status, read = wire(s3_endpoint, "GET", f"/2021-10-31/functions/{name}/url")
    assert status == 200 and read["AuthType"] == "NONE"
    action(console, "update-function-url", FunctionName=name, AuthType="AWS_IAM")
    status, read = wire(s3_endpoint, "GET", f"/2021-10-31/functions/{name}/url")
    assert status == 200 and read["AuthType"] == "AWS_IAM"
    action(console, "delete-function-url", FunctionName=name)
    status, _ = wire(s3_endpoint, "GET", f"/2021-10-31/functions/{name}/url")
    assert status == 404


def test_tags_are_read_back_and_removed(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-tags")
    action(console, "tag-resource", Resource=function_arn(name), Tags="team=ops")
    read = action(console, "list-tags", Resource=function_arn(name))["Tags"]
    assert read == {"team": "ops"}
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/tags/{function_arn(name)}")
    assert status == 200 and answer["Tags"] == {"team": "ops"}
    action(console, "untag-resource", Resource=function_arn(name), TagKeys="team")
    assert action(console, "list-tags", Resource=function_arn(name))["Tags"] == {}


def test_event_source_mapping_lifecycle(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-esm")
    queue = "ops-console-lambda-source"
    body = urlencode({"Action": "CreateQueue", "Version": "2012-11-05", "QueueName": queue})
    status, text = signed.request(s3_endpoint, "sqs", ACCOUNT, REGION, "POST", "/", body, FORM)
    assert status == 200, text[:300]
    source = f"arn:aws:sqs:{REGION}:{ACCOUNT}:{queue}"
    created = action(
        console,
        "create-event-source-mapping",
        FunctionName=name,
        EventSourceArn=source,
        BatchSize="10",
    )
    assert created["FunctionArn"] == function_arn(name)
    listed = action(console, "list-event-source-mappings", FunctionName=name)
    assert created["UUID"] in [entry["UUID"] for entry in listed["EventSourceMappings"]]
    status, read = wire(
        s3_endpoint, "GET", f"/2015-03-31/event-source-mappings/{created['UUID']}"
    )
    assert status == 200 and read["EventSourceArn"] == source
    action(console, "delete-event-source-mapping", UUID=created["UUID"])
    status, _ = wire(
        s3_endpoint, "GET", f"/2015-03-31/event-source-mappings/{created['UUID']}"
    )
    assert status == 404


def test_policy_add_and_remove(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-policy")
    action(
        console,
        "add-permission",
        FunctionName=name,
        StatementId="console-invoke",
        Action="lambda:InvokeFunction",
        Principal="*",
    )
    policy = action(console, "get-policy", FunctionName=name)
    assert "console-invoke" in policy["Policy"]
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/policy")
    assert status == 200 and "console-invoke" in answer["Policy"]
    action(console, "remove-permission", FunctionName=name, StatementId="console-invoke")
    status, _ = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/policy")
    # 1.5.47 answers ResourceNotFoundException once the last statement is gone.
    assert status == (404 if at_least("1.5.47") else 200)


def test_layer_publish_is_listed_by_both_surfaces(s3_endpoint, console):
    published = action(
        console,
        "publish-layer-version",
        LayerName="ops-console-lambda-layer",
        ZipFile=package(),
        CompatibleRuntimes="python3.12",
    )
    assert published["Version"] >= 1
    listed = action(console, "list-layers")["Layers"]
    assert "ops-console-lambda-layer" in [entry["LayerName"] for entry in listed]
    versions = action(console, "list-layer-versions", LayerName="ops-console-lambda-layer")
    assert published["Version"] in [entry["Version"] for entry in versions["LayerVersions"]]
    status, answer = wire(
        s3_endpoint, "GET", "/2015-03-31/layers/ops-console-lambda-layer/versions"
    )
    assert status == 200
    assert published["Version"] in [entry["Version"] for entry in answer["LayerVersions"]]


def test_code_signing_config_answers_the_function(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-signing")
    config = action(console, "get-code-signing-config", FunctionName=name)
    assert config["FunctionName"] == name
    assert config["CodeSigningConfigArn"] == ""
    status, answer = wire(
        s3_endpoint, "GET", f"/2015-03-31/functions/{name}/code-signing-config"
    )
    assert status == 200, answer
    assert answer["FunctionName"] == name
    assert answer["CodeSigningConfigArn"] == ""


def test_delete_function_from_the_console_removes_it_on_the_wire(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-delete")
    action(console, "delete-function", FunctionName=name)
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}")
    assert status == 404, answer


def queue(endpoint, name):
    """An SQS queue for an event source mapping; a re-run reads the existing one."""
    body = urlencode({"Action": "CreateQueue", "Version": "2012-11-05", "QueueName": name})
    status, text = signed.request(endpoint, "sqs", ACCOUNT, REGION, "POST", "/", body, FORM)
    assert status == 200, text[:300]
    return f"arn:aws:sqs:{REGION}:{ACCOUNT}:{name}"


def invoke_bytes(endpoint, name, payload):
    return signed.request_bytes(
        endpoint,
        "lambda",
        ACCOUNT,
        REGION,
        "POST",
        f"/2015-03-31/functions/{name}/invocations",
        json.dumps(payload),
    )


def durable_execution(endpoint, name):
    status, headers, body = invoke_bytes(endpoint, name, {"value": "durable"})
    assert status == 200, body[:300]
    arn = headers.get("x-amz-durable-execution-arn")
    token = headers.get("x-amz-durable-checkpoint-token")
    assert arn and token, headers
    return arn, token


def callback(console, arn, token):
    checkpoint = action(
        console,
        "checkpoint-durable-execution",
        DurableExecutionArn=arn,
        CheckpointToken=token,
        Updates=json.dumps(
            [
                {
                    "Id": "console-callback",
                    "Type": "CALLBACK",
                    "Action": "START",
                    "Name": "wait",
                    "CallbackOptions": {"TimeoutSeconds": 300, "HeartbeatTimeoutSeconds": 60},
                }
            ]
        ),
    )
    for entry in checkpoint["NewExecutionState"]["Operations"]:
        if entry["Id"] == "console-callback":
            return entry["CallbackDetails"]["CallbackId"], checkpoint["CheckpointToken"]
    raise AssertionError("no callback operation in the checkpoint answer")


def test_create_function_from_the_console_is_read_back_on_the_wire(s3_endpoint, console):
    name = "ops-console-lambda-create"
    created = action(
        console,
        "create-function",
        FunctionName=name,
        Role=ROLE,
        Runtime="python3.12",
        Handler="index.handler",
        ZipFile=package(),
        Description="created from the console",
        MemorySize="256",
        Timeout="12",
        Environment="TEAM=ops",
    )
    assert created["FunctionName"] == name
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}")
    assert status == 200, answer
    assert answer["Configuration"]["Description"] == "created from the console"
    assert answer["Configuration"]["MemorySize"] == 256
    assert answer["Configuration"]["Timeout"] == 12
    assert answer["Configuration"]["Environment"]["Variables"] == {"TEAM": "ops"}


def test_update_function_code_from_the_console_publishes_a_version(s3_endpoint, console):
    name = "ops-console-lambda-recode"
    create_function(s3_endpoint, name)
    updated = action(
        console, "update-function-code", FunctionName=name, ZipFile=package(), Publish="true"
    )
    assert updated["Version"] == "1"
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/configuration")
    assert status == 200, answer
    assert answer["Runtime"] == "python3.12"


def test_update_function_configuration_from_the_console_is_read_back(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-reconfigure")
    action(
        console,
        "update-function-configuration",
        FunctionName=name,
        Description="reconfigured",
        MemorySize="512",
        Timeout="20",
        Environment="TEAM=ops",
        TracingMode="Active",
    )
    config = action(console, "get-configuration", FunctionName=name)
    assert config["Description"] == "reconfigured"
    assert config["MemorySize"] == 512
    assert config["Timeout"] == 20
    assert config["Environment"]["Variables"] == {"TEAM": "ops"}
    assert config["TracingConfig"]["Mode"] == "Active"
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}")
    assert status == 200 and answer["Configuration"]["MemorySize"] == 512


def test_get_alias_answers_the_alias_the_console_created(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-get-alias")
    action(
        console, "create-alias", FunctionName=name, Name="live", FunctionVersion="$LATEST"
    )
    found = action(console, "get-alias", FunctionName=name, Name="live")
    assert found["Name"] == "live"
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/aliases/live")
    assert status == 200 and answer["AliasArn"].endswith(":live")


def test_event_source_mapping_get_and_update_from_the_console(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-esm-update")
    source = queue(s3_endpoint, "ops-console-lambda-esm-update")
    created = action(
        console,
        "create-event-source-mapping",
        FunctionName=name,
        EventSourceArn=source,
        BatchSize="10",
    )
    found = action(console, "get-event-source-mapping", UUID=created["UUID"])
    assert found["BatchSize"] == 10
    updated = action(
        console,
        "update-event-source-mapping",
        UUID=created["UUID"],
        BatchSize="5",
        Enabled="false",
    )
    assert updated["BatchSize"] == 5
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/event-source-mappings/{created['UUID']}")
    assert status == 200 and answer["BatchSize"] == 5


def test_list_function_urls_answers_the_url_created_from_the_console(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-url-list")
    action(console, "create-function-url", FunctionName=name, AuthType="NONE")
    listed = action(console, "list-function-urls", FunctionName=name)["FunctionUrlConfigs"]
    assert len(listed) == 1 and listed[0]["AuthType"] == "NONE"
    status, answer = wire(s3_endpoint, "GET", f"/2015-03-31/functions/{name}/urls")
    assert status == 200 and len(answer["FunctionUrlConfigs"]) == 1


def test_event_invoke_config_round_trip_from_the_console(s3_endpoint, console):
    requires("lambda", "UpdateFunctionEventInvokeConfig")
    name = create_function(s3_endpoint, "ops-console-lambda-invoke-config")
    action(
        console,
        "put-event-invoke-config",
        FunctionName=name,
        MaximumRetryAttempts="2",
        MaximumEventAgeInSeconds="120",
    )
    got = action(console, "get-event-invoke-config", FunctionName=name)
    assert got["MaximumRetryAttempts"] == 2
    assert got["MaximumEventAgeInSeconds"] == 120
    action(
        console,
        "update-event-invoke-config",
        FunctionName=name,
        MaximumRetryAttempts="1",
    )
    status, answer = wire(
        s3_endpoint, "GET", f"/2019-09-25/functions/{name}/event-invoke-config"
    )
    assert status == 200 and answer["MaximumRetryAttempts"] == 1
    listed = action(console, "list-event-invoke-configs", FunctionName=name)
    assert listed["FunctionEventInvokeConfigs"]
    action(console, "delete-event-invoke-config", FunctionName=name)
    status, _ = wire(s3_endpoint, "GET", f"/2019-09-25/functions/{name}/event-invoke-config")
    assert status == 404


def test_layer_version_permission_and_delete_from_the_console(s3_endpoint, console):
    published = action(
        console,
        "publish-layer-version",
        LayerName="ops-console-lambda-layer-detail",
        ZipFile=package(),
        CompatibleRuntimes="python3.12",
    )
    version = str(published["Version"])
    found = action(
        console,
        "get-layer-version",
        LayerName="ops-console-lambda-layer-detail",
        VersionNumber=version,
    )
    assert found["LayerVersionArn"] == published["LayerVersionArn"]
    by_arn = action(console, "get-layer-version-by-arn", Arn=published["LayerVersionArn"])
    assert by_arn["Version"] == published["Version"]
    added = action(
        console,
        "add-layer-version-permission",
        LayerName="ops-console-lambda-layer-detail",
        VersionNumber=version,
        StatementId="ops-public",
        Principal="*",
    )
    assert json.loads(added["Statement"])["Sid"] == "ops-public"
    policy = action(
        console,
        "get-layer-version-policy",
        LayerName="ops-console-lambda-layer-detail",
        VersionNumber=version,
    )
    assert json.loads(policy["Policy"])["Statement"][0]["Sid"] == "ops-public"
    status, answer = wire(
        s3_endpoint,
        "GET",
        f"/2015-03-31/layers/ops-console-lambda-layer-detail/versions/{version}/policy",
    )
    assert status == 200 and "ops-public" in answer["Policy"]
    action(
        console,
        "remove-layer-version-permission",
        LayerName="ops-console-lambda-layer-detail",
        VersionNumber=version,
        StatementId="ops-public",
    )
    status, _ = wire(
        s3_endpoint,
        "GET",
        f"/2015-03-31/layers/ops-console-lambda-layer-detail/versions/{version}/policy",
    )
    assert status == 404
    action(
        console,
        "delete-layer-version",
        LayerName="ops-console-lambda-layer-detail",
        VersionNumber=version,
    )
    status, _ = wire(
        s3_endpoint,
        "GET",
        f"/2015-03-31/layers/ops-console-lambda-layer-detail/versions/{version}",
    )
    assert status == 404


def test_account_settings_and_extras_from_the_console(s3_endpoint, console):
    settings = action(console, "get-account-settings")
    assert settings["AccountLimit"]["ConcurrentExecutions"] > 0
    assert "FunctionCount" in settings["AccountUsage"]
    status, answer = wire(s3_endpoint, "GET", "/2016-08-19/account-settings")
    assert status == 200 and "AccountLimit" in answer


def test_resource_policy_round_trip_from_the_console(s3_endpoint, console):
    requires("lambda", "PutResourcePolicy")
    name = create_function(s3_endpoint, "ops-console-lambda-resource-policy")
    arn = function_arn(name)
    document = json.dumps(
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
    put = action(console, "put-resource-policy", ResourceArn=arn, Policy=document)
    assert put["RevisionId"]
    got = action(console, "get-resource-policy", ResourceArn=arn)
    assert got["RevisionId"] == put["RevisionId"]
    assert json.loads(got["Policy"])["Statement"]
    status, answer = wire(s3_endpoint, "GET", f"/2026-07-09/resource-policy/{arn}")
    assert status == 200 and answer["RevisionId"] == put["RevisionId"]
    action(console, "delete-resource-policy", ResourceArn=arn)
    status, _ = wire(s3_endpoint, "GET", f"/2026-07-09/resource-policy/{arn}")
    assert status == 404


def test_code_signing_attach_and_detach_from_the_console(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-signing-config")
    arn = f"arn:aws:lambda:{REGION}:{ACCOUNT}:code-signing-config:csc-console"
    action(
        console,
        "put-code-signing-config",
        FunctionName=name,
        CodeSigningConfigArn=arn,
    )
    assert action(console, "get-code-signing-config", FunctionName=name)[
        "CodeSigningConfigArn"
    ] == arn
    status, answer = wire(
        s3_endpoint, "GET", f"/2015-03-31/functions/{name}/code-signing-config"
    )
    assert status == 200 and answer["CodeSigningConfigArn"] == arn
    action(console, "delete-code-signing-config", FunctionName=name)
    assert action(console, "get-code-signing-config", FunctionName=name)[
        "CodeSigningConfigArn"
    ] == ""


def test_recursion_config_round_trip_from_the_console(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-recursion")
    assert action(console, "get-recursion-config", FunctionName=name)[
        "RecursiveLoop"
    ] == "Terminate"
    action(console, "put-recursion-config", FunctionName=name, RecursiveLoop="Allow")
    status, answer = wire(
        s3_endpoint, "GET", f"/2024-08-31/functions/{name}/recursion-config"
    )
    assert status == 200 and answer["RecursiveLoop"] == "Allow"


def test_provisioned_concurrency_round_trip_from_the_console(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-provisioned")
    action(
        console,
        "put-provisioned-concurrency",
        FunctionName=name,
        Qualifier="$LATEST",
        ProvisionedConcurrentExecutions="2",
    )
    config = action(
        console, "get-provisioned-concurrency", FunctionName=name, Qualifier="$LATEST"
    )
    assert config["RequestedProvisionedConcurrentExecutions"] == 2
    status, answer = wire(
        s3_endpoint,
        "GET",
        f"/2019-09-30/functions/{name}/provisioned-concurrency?{urlencode({'Qualifier': '$LATEST'})}",
    )
    assert status == 200 and answer["Status"] == "READY"
    action(console, "delete-provisioned-concurrency", FunctionName=name, Qualifier="$LATEST")
    status, _ = wire(
        s3_endpoint,
        "GET",
        f"/2019-09-30/functions/{name}/provisioned-concurrency?{urlencode({'Qualifier': '$LATEST'})}",
    )
    assert status == 404


def test_invoke_with_response_stream_from_the_console(s3_endpoint, console):
    name = create_function(s3_endpoint, "ops-console-lambda-stream")
    payload = exec_action(
        console,
        "invoke-with-response-stream",
        FunctionName=name,
        Payload=json.dumps({"value": "streamed"}),
    )
    assert payload["ok"] and payload["status"] == 200
    assert "InvokeComplete" in payload["body"]


def test_durable_execution_lifecycle_from_the_console(s3_endpoint, console):
    name = "ops-console-lambda-durable"
    created = action(
        console,
        "create-function",
        FunctionName=name,
        Role=ROLE,
        Runtime="python3.12",
        Handler="index.handler",
        ZipFile=package(),
        Durable="true",
    )
    assert created["DurableConfig"]
    invoked = action(
        console, "invoke-function", FunctionName=name, Payload=json.dumps({"value": "d"})
    )
    assert isinstance(invoked, dict)
    listed = action(console, "list-durable-executions", FunctionName=name)
    assert listed["DurableExecutions"]
    arn = listed["DurableExecutions"][0]["DurableExecutionArn"]
    execution = action(console, "get-durable-execution", DurableExecutionArn=arn)
    assert execution["Status"] == "RUNNING"
    history = action(console, "get-durable-execution-history", DurableExecutionArn=arn)
    assert "ExecutionStarted" in [event["EventType"] for event in history["Events"]]
    action(
        console,
        "stop-durable-execution",
        DurableExecutionArn=arn,
        ErrorType="OpsStopped",
        ErrorMessage="stopped from the console",
    )
    assert action(console, "get-durable-execution", DurableExecutionArn=arn)["Status"] == "STOPPED"


def test_durable_state_checkpoint_and_callbacks_from_the_console(s3_endpoint, console):
    name = "ops-console-lambda-durable-callback"
    action(
        console,
        "update-function-configuration",
        FunctionName=create_function(s3_endpoint, name),
        Durable="true",
    )
    arn, token = durable_execution(s3_endpoint, name)
    state = action(
        console,
        "get-durable-execution-state",
        DurableExecutionArn=arn,
        CheckpointToken=token,
    )
    assert [entry["Type"] for entry in state["Operations"]] == ["EXECUTION"]

    ident, _ = callback(console, arn, token)
    succeeded = action(
        console,
        "send-durable-callback-success",
        CallbackId=ident,
        Result="done",
    )
    assert succeeded == {}
    history = action(console, "get-durable-execution-history", DurableExecutionArn=arn)
    assert "CallbackSucceeded" in [event["EventType"] for event in history["Events"]]

    failed_arn, failed_token = durable_execution(s3_endpoint, name)
    ident, _ = callback(console, failed_arn, failed_token)
    action(
        console,
        "send-durable-callback-failure",
        CallbackId=ident,
        ErrorType="OpsFailed",
        ErrorMessage="nope",
    )
    history = action(console, "get-durable-execution-history", DurableExecutionArn=failed_arn)
    assert "CallbackFailed" in [event["EventType"] for event in history["Events"]]

    beat_arn, beat_token = durable_execution(s3_endpoint, name)
    ident, beat_token = callback(console, beat_arn, beat_token)
    action(console, "send-durable-callback-heartbeat", CallbackId=ident)
    state = action(
        console,
        "get-durable-execution-state",
        DurableExecutionArn=beat_arn,
        CheckpointToken=beat_token,
    )
    callback_entry = next(
        entry for entry in state["Operations"] if entry.get("Id") == "console-callback"
    )
    assert callback_entry["Status"] == "STARTED"


def test_lambda_page_deep_links_are_console_routes(control):
    assert control.is_console_route("/lambda/home")
    assert control.is_console_route("/lambda/create")
    assert control.is_console_route("/lambda/functions/metrics-writer")
    assert control.is_console_route("/lambda/layers")
    assert control.is_console_route("/lambda/layers/shared-lib/versions/1")
    assert not control.is_console_route("/api/exec")
