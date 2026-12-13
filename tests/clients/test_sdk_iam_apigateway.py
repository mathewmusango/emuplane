"""The IAM and API Gateway v2 SDK clients: Query and REST-JSON through botocore.

This is the pair my-portfolio's Lambda and HTTP API modules drive: a Lambda role
with AWS-managed policies attached by ARN, and an HTTP API with an AWS_PROXY
integration, a route and the `$default` stage.
"""

from __future__ import annotations

import json
import uuid

BASIC_EXECUTION = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"


def test_the_iam_client_attaches_an_aws_managed_policy_to_a_role(sdk):
    iam = sdk("iam")
    role_name = f"ops-sdk-iam-{uuid.uuid4().hex[:8]}"
    created = iam.create_role(
        RoleName=role_name,
        AssumeRolePolicyDocument=json.dumps({"Version": "2012-10-17", "Statement": []}),
    )["Role"]

    assert created["RoleName"] == role_name
    assert created["Path"] == "/"
    assert created["Arn"].startswith("arn:aws:iam::")
    assert created["Arn"].endswith(f":role/{role_name}")

    iam.attach_role_policy(RoleName=role_name, PolicyArn=BASIC_EXECUTION)
    attached = iam.list_attached_role_policies(RoleName=role_name)["AttachedPolicies"]
    assert {
        "PolicyName": "AWSLambdaBasicExecutionRole",
        "PolicyArn": BASIC_EXECUTION,
    } in attached

    assert iam.get_role(RoleName=role_name)["Role"]["RoleName"] == role_name


def test_the_api_gateway_client_builds_an_http_api(sdk):
    gateway = sdk("apigatewayv2")
    api_name = f"ops-sdk-http-api-{uuid.uuid4().hex[:8]}"
    api = gateway.create_api(Name=api_name, ProtocolType="HTTP")

    assert api["Name"] == api_name
    assert api["ProtocolType"] == "HTTP"
    assert api["ApiEndpoint"]
    api_id = api["ApiId"]

    integration = gateway.create_integration(
        ApiId=api_id,
        IntegrationType="AWS_PROXY",
        IntegrationUri="arn:aws:lambda:us-east-1:000000000000:function:client-test",
        PayloadFormatVersion="2.0",
    )
    integration_id = integration["IntegrationId"]
    assert integration_id

    route = gateway.create_route(
        ApiId=api_id, RouteKey="GET /health", Target=f"integrations/{integration_id}"
    )
    assert route["RouteKey"] == "GET /health"

    stage = gateway.create_stage(ApiId=api_id, StageName="$default", AutoDeploy=True)
    assert stage["StageName"] == "$default"

    assert api_name in [item["Name"] for item in gateway.get_apis()["Items"]]

    routes = gateway.get_routes(ApiId=api_id)["Items"]
    assert "GET /health" in [item["RouteKey"] for item in routes]

    integrations = gateway.get_integrations(ApiId=api_id)["Items"]
    assert integration_id in [item["IntegrationId"] for item in integrations]
