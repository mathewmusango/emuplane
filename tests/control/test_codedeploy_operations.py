"""CodeDeploy on the wire: all 5 advertised operations, JSON 1.1.

The target prefix is `CodeDeploy_20141006`. Applications and deployment groups come from
CloudFormation (`AWS::CodeDeploy::Application`, `AWS::CodeDeploy::DeploymentGroup`), and an
`AWS::Lambda::Alias` with a `CodeDeployLambdaAliasUpdate` update policy records the deployment
that shifts the alias's traffic. Traffic hooks are not run.

A live emulator gets its records through CloudFormation, the only writer upstream. The in-process
stand-in cancels a stack's deploy before it settles, so it seeds the emulator's own records through
the functions the provisioners call; the wire calls under test are the same either way.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import secrets
import time
from urllib.parse import urlencode

import signed
from conftest import ACCOUNT, LIVE_ENDPOINT, requires

REGION = "us-east-1"
PREFIX = "CodeDeploy_20141006"
JSON_TYPE = {"Content-Type": "application/x-amz-json-1.1"}
FORM = {"Content-Type": "application/x-www-form-urlencoded"}
CFN_VERSION = "2010-05-15"
RUN = secrets.token_hex(3)
STACK = "ops-codedeploy-app"
GROUP = "ops-codedeploy-group"
ROLE_ARN = f"arn:aws:iam::{ACCOUNT}:role/ops-codedeploy-role"
TRUST = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"Service": ["lambda.amazonaws.com", "codedeploy.amazonaws.com"]},
                "Action": "sts:AssumeRole",
            }
        ],
    }
)


def call(endpoint, action: str, payload: dict | None = None):
    body = json.dumps(payload or {})
    headers = {"X-Amz-Target": f"{PREFIX}.{action}", **JSON_TYPE}
    return signed.request(endpoint, "codedeploy", ACCOUNT, REGION, "POST", "/", body, headers)


def ok(endpoint, action: str, payload: dict | None = None) -> dict:
    status, text = call(endpoint, action, payload)
    assert status == 200, f"{action} answered {status}: {text[:400]}"
    return json.loads(text or "{}")


def refused(endpoint, action: str, payload: dict | None = None) -> tuple[str, str]:
    status, text = call(endpoint, action, payload)
    assert status == 400, f"{action} answered {status}: {text[:400]}"
    error = json.loads(text)
    return error["__type"], error.get("message", "")


# ---------------------------------------------------------------------------
# CloudFormation fixtures
# ---------------------------------------------------------------------------


def cfn(endpoint, action: str, **params):
    body = urlencode({"Action": action, "Version": CFN_VERSION, **params})
    return signed.request(endpoint, "cloudformation", ACCOUNT, REGION, "POST", "/", body, FORM)


def xml_field(text: str, tag: str) -> str:
    match = re.search(rf"<{tag}>([^<]*)</{tag}>", text)
    assert match, f"no <{tag}> in {text[:500]}"
    return html.unescape(match.group(1))


def stack_outputs(text: str) -> dict[str, str]:
    block = re.search(r"<Outputs>(.*?)</Outputs>", text, re.S)
    if not block:
        return {}
    out = {}
    for member in re.findall(r"<member>(.*?)</member>", block.group(1), re.S):
        key = re.search(r"<OutputKey>([^<]*)</OutputKey>", member)
        value = re.search(r"<OutputValue>([^<]*)</OutputValue>", member)
        if key and value:
            out[html.unescape(key.group(1))] = html.unescape(value.group(1))
    return out


def settle(endpoint, name: str, terminal: tuple[str, ...], timeout: float = 40.0) -> tuple[str, dict]:
    deadline = time.monotonic() + timeout
    while True:
        status, text = cfn(endpoint, "DescribeStacks", StackName=name)
        assert status == 200, f"DescribeStacks answered {status}: {text[:400]}"
        state = xml_field(text, "StackStatus")
        if state in terminal:
            return state, stack_outputs(text)
        if state.endswith("FAILED") or state.endswith("ROLLBACK_COMPLETE"):
            reason = xml_field(text, "StackStatusReason") if "<StackStatusReason>" in text else ""
            raise AssertionError(f"{name} ended {state}: {reason}")
        assert time.monotonic() < deadline, f"{name} stayed {state}"


def app_template() -> str:
    return json.dumps(
        {
            "Resources": {
                "App": {"Type": "AWS::CodeDeploy::Application", "Properties": {"ComputePlatform": "Server"}},
                "Group": {
                    "Type": "AWS::CodeDeploy::DeploymentGroup",
                    "Properties": {
                        "ApplicationName": {"Ref": "App"},
                        "DeploymentGroupName": GROUP,
                        "ServiceRoleArn": ROLE_ARN,
                        "AutoRollbackConfiguration": {"Enabled": True, "Events": ["DEPLOYMENT_FAILURE"]},
                    },
                },
            },
            "Outputs": {"App": {"Value": {"Ref": "App"}}, "Group": {"Value": {"Ref": "Group"}}},
        }
    )


def ensure_app_stack(endpoint) -> dict[str, str]:
    status, text = cfn(endpoint, "DescribeStacks", StackName=STACK)
    if status == 200:
        return stack_outputs(text)
    status, text = cfn(endpoint, "CreateStack", StackName=STACK, TemplateBody=app_template())
    assert status == 200, f"CreateStack answered {status}: {text[:400]}"
    state, outputs = settle(endpoint, STACK, ("CREATE_COMPLETE",))
    assert state == "CREATE_COMPLETE"
    return outputs


def ensure_app(endpoint) -> dict[str, str]:
    """A Server application with one named deployment group, however the records are made."""
    if LIVE_ENDPOINT:
        return ensure_app_stack(endpoint)
    from ministack.core.responses import set_request_account_id, set_request_region  # noqa: PLC0415 - the records are account-scoped
    from ministack.services import codedeploy as emulator  # noqa: PLC0415 - the provisioner's own writer

    set_request_account_id(ACCOUNT)
    set_request_region(REGION)
    if f"ops-codedeploy-app-{RUN}" not in emulator._applications:
        emulator.create_application(f"ops-codedeploy-app-{RUN}", "Server")
        emulator.put_deployment_group(
            f"ops-codedeploy-app-{RUN}",
            GROUP,
            {
                "ServiceRoleArn": ROLE_ARN,
                "AutoRollbackConfiguration": {"Enabled": True, "Events": ["DEPLOYMENT_FAILURE"]},
            },
        )
    return {"App": f"ops-codedeploy-app-{RUN}", "Group": GROUP}


def alias_template(code: str) -> str:
    version = "FunctionVersion" + hashlib.md5(code.encode()).hexdigest()[:10]
    return json.dumps(
        {
            "Resources": {
                "Role": {
                    "Type": "AWS::IAM::Role",
                    "Properties": {"AssumeRolePolicyDocument": TRUST},
                },
                "Function": {
                    "Type": "AWS::Lambda::Function",
                    "Properties": {
                        "Code": {"ZipFile": code},
                        "Handler": "index.handler",
                        "Runtime": "python3.12",
                        "Role": {"Fn::GetAtt": ["Role", "Arn"]},
                    },
                },
                version: {
                    "Type": "AWS::Lambda::Version",
                    "DeletionPolicy": "Retain",
                    "Properties": {"FunctionName": {"Ref": "Function"}},
                },
                "Alias": {
                    "Type": "AWS::Lambda::Alias",
                    "UpdatePolicy": {
                        "CodeDeployLambdaAliasUpdate": {
                            "ApplicationName": {"Ref": "App"},
                            "DeploymentGroupName": {"Ref": "Group"},
                        }
                    },
                    "Properties": {
                        "Name": "live",
                        "FunctionName": {"Ref": "Function"},
                        "FunctionVersion": {"Fn::GetAtt": [version, "Version"]},
                    },
                },
                "App": {
                    "Type": "AWS::CodeDeploy::Application",
                    "Properties": {"ComputePlatform": "Lambda"},
                },
                "Group": {
                    "Type": "AWS::CodeDeploy::DeploymentGroup",
                    "Properties": {
                        "ApplicationName": {"Ref": "App"},
                        "DeploymentConfigName": "CodeDeployDefault.LambdaAllAtOnce",
                        "DeploymentStyle": {
                            "DeploymentType": "BLUE_GREEN",
                            "DeploymentOption": "WITH_TRAFFIC_CONTROL",
                        },
                        "ServiceRoleArn": {"Fn::GetAtt": ["Role", "Arn"]},
                    },
                },
            },
            "Outputs": {
                "App": {"Value": {"Ref": "App"}},
                "Group": {"Value": {"Ref": "Group"}},
                "Function": {"Value": {"Ref": "Function"}},
            },
        }
    )


def ensure_deployment(endpoint) -> tuple[str, str, str]:
    """One recorded Lambda deployment and the application and group it belongs to."""
    if LIVE_ENDPOINT:
        outputs, deployments = deploy_alias(endpoint)
        return deployments[0], outputs["App"], outputs["Group"]
    import asyncio  # noqa: PLC0415 - the emulator's shift is async

    from ministack.core.responses import set_request_account_id, set_request_region  # noqa: PLC0415 - the records are account-scoped
    from ministack.services import codedeploy as emulator  # noqa: PLC0415 - the provisioner's own writer

    set_request_account_id(ACCOUNT)
    set_request_region(REGION)
    app = f"ops-codedeploy-lambda-{RUN}"
    group = "ops-codedeploy-lambda-group"
    if app not in emulator._applications:
        emulator.create_application(app, "Lambda")
        emulator.put_deployment_group(
            app,
            group,
            {
                "DeploymentConfigName": "CodeDeployDefault.LambdaAllAtOnce",
                "DeploymentStyle": {
                    "DeploymentType": "BLUE_GREEN",
                    "DeploymentOption": "WITH_TRAFFIC_CONTROL",
                },
                "ServiceRoleArn": ROLE_ARN,
            },
        )
    existing = [record for record in emulator._deployments.values() if record["applicationName"] == app]
    if not existing:
        asyncio.run(
            emulator.shift_alias(
                {"ApplicationName": app, "DeploymentGroupName": group},
                "ops-codedeploy-function",
                "live",
                "1",
                "2",
                f"arn:aws:cloudformation:{REGION}:{ACCOUNT}:stack/{app}/ops",
                update_alias=lambda data: None,
            )
        )
    deployment = next(
        record for record in emulator._deployments.values() if record["applicationName"] == app
    )
    return deployment["deploymentId"], app, group


def deploy_alias(endpoint) -> tuple[dict[str, str], list[str]]:
    """A fresh stack whose alias update records an AllAtOnce CodeDeploy deployment."""
    name = f"ops-codedeploy-alias-{secrets.token_hex(4)}"
    status, text = cfn(
        endpoint,
        "CreateStack",
        StackName=name,
        TemplateBody=alias_template("def handler(event, context):\n    return 'v1'\n"),
    )
    assert status == 200, f"CreateStack answered {status}: {text[:400]}"
    _state, outputs = settle(endpoint, name, ("CREATE_COMPLETE",))
    assert ok(endpoint, "ListDeployments", {
        "applicationName": outputs["App"],
        "deploymentGroupName": outputs["Group"],
    })["deployments"] == []
    status, text = cfn(
        endpoint,
        "UpdateStack",
        StackName=name,
        TemplateBody=alias_template("def handler(event, context):\n    return 'v2'\n"),
    )
    assert status == 200, f"UpdateStack answered {status}: {text[:400]}"
    settle(endpoint, name, ("UPDATE_COMPLETE",))
    deployments = ok(
        endpoint,
        "ListDeployments",
        {"applicationName": outputs["App"], "deploymentGroupName": outputs["Group"]},
    )["deployments"]
    return outputs, deployments


# ---------------------------------------------------------------------------
# Operations
# ---------------------------------------------------------------------------


def test_get_application_reads_the_stack_application(endpoint):
    requires("codedeploy", "GetApplication")
    outputs = ensure_app(endpoint)
    application = ok(endpoint, "GetApplication", {"applicationName": outputs["App"]})["application"]
    assert application["applicationName"] == outputs["App"]
    assert application["computePlatform"] == "Server"
    assert application["linkedToGitHub"] is False


def test_list_deployment_groups_names_the_group(endpoint):
    requires("codedeploy", "ListDeploymentGroups")
    outputs = ensure_app(endpoint)
    answer = ok(endpoint, "ListDeploymentGroups", {"applicationName": outputs["App"]})
    assert answer["applicationName"] == outputs["App"]
    assert answer["deploymentGroups"] == [GROUP]


def test_get_deployment_group_reports_the_group(endpoint):
    requires("codedeploy", "GetDeploymentGroup")
    outputs = ensure_app(endpoint)
    group = ok(
        endpoint,
        "GetDeploymentGroup",
        {"applicationName": outputs["App"], "deploymentGroupName": GROUP},
    )["deploymentGroupInfo"]
    assert group["deploymentGroupName"] == GROUP
    assert group["deploymentConfigName"] == "CodeDeployDefault.OneAtATime"
    assert group["deploymentStyle"] == {
        "deploymentType": "IN_PLACE",
        "deploymentOption": "WITHOUT_TRAFFIC_CONTROL",
    }
    assert group["autoRollbackConfiguration"] == {"enabled": True, "events": ["DEPLOYMENT_FAILURE"]}
    assert group["computePlatform"] == "Server"


def test_list_deployments_lists_the_alias_deployment(endpoint):
    requires("codedeploy", "ListDeployments")
    deployment_id, app, group = ensure_deployment(endpoint)
    assert deployment_id.startswith("d-") and len(deployment_id) == 11
    listed = ok(
        endpoint,
        "ListDeployments",
        {"applicationName": app, "deploymentGroupName": group},
    )["deployments"]
    assert deployment_id in listed


def test_get_deployment_reads_the_alias_deployment(endpoint):
    requires("codedeploy", "GetDeployment")
    deployment_id, _app, _group = ensure_deployment(endpoint)
    info = ok(endpoint, "GetDeployment", {"deploymentId": deployment_id})["deploymentInfo"]
    assert info["deploymentId"] == deployment_id
    assert info["status"] == "Succeeded"
    assert info["deploymentConfigName"] == "CodeDeployDefault.LambdaAllAtOnce"
    assert info["computePlatform"] == "Lambda"
    assert info["revision"]["revisionType"] == "String"
    assert len(info["revision"]["string"]["sha256"]) == 64
    assert info["deploymentOverview"] == {
        "Pending": 0,
        "InProgress": 0,
        "Succeeded": 1,
        "Failed": 0,
        "Skipped": 0,
        "Ready": 0,
    }


def test_codedeploy_refusals(endpoint):
    requires("codedeploy", "GetDeployment")
    assert refused(endpoint, "GetApplication", {"applicationName": f"nope-{RUN}"}) == (
        "ApplicationDoesNotExistException",
        f"No application found for name: nope-{RUN}",
    )
    assert refused(endpoint, "ListDeploymentGroups", {"applicationName": f"nope-{RUN}"})[0] == (
        "ApplicationDoesNotExistException"
    )
    assert refused(endpoint, "GetDeployment", {"deploymentId": "nope"}) == (
        "InvalidDeploymentIdException",
        "Specified DeploymentId is not in the valid format: nope",
    )
    assert refused(endpoint, "GetDeployment", {"deploymentId": "d-ABCDEFGHI"}) == (
        "DeploymentDoesNotExistException",
        "The deployment d-ABCDEFGHI could not be found",
    )
    assert refused(endpoint, "ListDeployments", {"deploymentGroupName": "g"}) == (
        "ApplicationNameRequiredException",
        "Application name is missing",
    )
