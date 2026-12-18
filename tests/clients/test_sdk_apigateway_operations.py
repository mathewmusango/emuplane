"""The API Gateway SDK clients: the v2 HTTP API metrics stack and the v1 REST API surface.

The console's API Gateway pages drive these operations through /api/exec; this module is
the same promise through botocore, the client a Terraform module or a Lambda deployment
script holds.
"""

from __future__ import annotations

import uuid

REGION = "us-east-1"
ACCOUNT = "111111111111"


def unique(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def function_arn(name):
    return f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:{name}"


def test_the_v2_sdk_builds_the_metrics_http_api_and_reads_it_back(sdk):
    gateway = sdk("apigatewayv2")
    name = unique("ops-sdk-metrics-api")
    api = gateway.create_api(
        Name=name,
        ProtocolType="HTTP",
        Description="metrics stack",
        CorsConfiguration={
            "AllowOrigins": ["https://mathewmusango.github.io"],
            "AllowMethods": ["GET", "POST", "OPTIONS"],
            "AllowHeaders": ["content-type"],
            "MaxAge": 3600,
        },
        Tags={"project": "my-portfolio", "environment": "prod"},
    )
    api_id = api["ApiId"]
    assert api["Name"] == name
    assert api["CorsConfiguration"]["MaxAge"] == 3600
    assert api["Tags"]["project"] == "my-portfolio"
    assert api["ApiEndpoint"]

    writer = gateway.create_integration(
        ApiId=api_id,
        IntegrationType="AWS_PROXY",
        IntegrationUri=function_arn("metrics-writer"),
        PayloadFormatVersion="2.0",
        Description="metrics writer",
    )
    reader = gateway.create_integration(
        ApiId=api_id,
        IntegrationType="AWS_PROXY",
        IntegrationUri=function_arn("metrics-reader"),
        PayloadFormatVersion="2.0",
        Description="metrics reader",
    )
    assert writer["IntegrationUri"] == function_arn("metrics-writer")
    assert gateway.get_integration(
        ApiId=api_id, IntegrationId=writer["IntegrationId"]
    )["IntegrationUri"] == function_arn("metrics-writer")
    assert {writer["IntegrationId"], reader["IntegrationId"]} <= {
        item["IntegrationId"]
        for item in gateway.get_integrations(ApiId=api_id)["Items"]
    }

    for key, integration in (
        ("POST /event", writer),
        ("GET /views", reader),
        ("GET /summary", reader),
        ("GET /health", reader),
    ):
        route = gateway.create_route(
            ApiId=api_id,
            RouteKey=key,
            Target=f"integrations/{integration['IntegrationId']}",
        )
        assert route["RouteKey"] == key
        assert route["Target"] == f"integrations/{integration['IntegrationId']}"
    routes = gateway.get_routes(ApiId=api_id)["Items"]
    assert {
        "POST /event": "POST /event",
        "GET /views": "GET /views",
        "GET /summary": "GET /summary",
        "GET /health": "GET /health",
    }.items() <= {item["RouteKey"]: item["RouteKey"] for item in routes}.items()
    assert all(
        item["Target"].startswith("integrations/")
        for item in routes
        if item["RouteKey"] in {"POST /event", "GET /views", "GET /summary", "GET /health"}
    )

    stage = gateway.create_stage(ApiId=api_id, StageName="prod", AutoDeploy=True)
    assert stage["StageName"] == "prod"
    assert gateway.get_stage(ApiId=api_id, StageName="prod")["StageName"] == "prod"
    assert "prod" in {
        item["StageName"] for item in gateway.get_stages(ApiId=api_id)["Items"]
    }
    deployment = gateway.create_deployment(ApiId=api_id, Description="sdk deployment")
    assert deployment["DeploymentId"] in {
        item["DeploymentId"]
        for item in gateway.get_deployments(ApiId=api_id)["Items"]
    }

    authorizer = gateway.create_authorizer(
        ApiId=api_id,
        Name="sdk-jwt",
        AuthorizerType="JWT",
        IdentitySource=["$request.header.Authorization"],
        JwtConfiguration={"Issuer": "https://issuer.example.com", "Audience": ["metrics-client"]},
    )
    assert authorizer["AuthorizerId"] in {
        item["AuthorizerId"] for item in gateway.get_authorizers(ApiId=api_id)["Items"]
    }

    arn = f"arn:aws:apigateway:{REGION}::/apis/{api_id}"
    gateway.tag_resource(ResourceArn=arn, Tags={"owner": "platform"})
    assert gateway.get_tags(ResourceArn=arn)["Tags"]["owner"] == "platform"
    gateway.untag_resource(ResourceArn=arn, TagKeys=["owner"])
    assert "owner" not in gateway.get_tags(ResourceArn=arn)["Tags"]

    updated = gateway.update_api(ApiId=api_id, Description="updated metrics API")
    assert updated["Description"] == "updated metrics API"
    gateway.delete_cors_configuration(ApiId=api_id)
    assert "CorsConfiguration" not in gateway.get_api(ApiId=api_id)

    listed = gateway.get_apis()["Items"]
    assert api_id in {item["ApiId"] for item in listed}

    gone = gateway.create_api(Name=unique("ops-sdk-doomed"), ProtocolType="HTTP")
    gateway.delete_api(ApiId=gone["ApiId"])


def test_the_v1_sdk_builds_the_rest_api_surface(sdk):
    gateway = sdk("apigateway")
    name = unique("ops-sdk-rest-api")
    api = gateway.create_rest_api(name=name, description="sdk REST API", tags={"team": "ops"})
    api_id = api["id"]
    root_id = api["rootResourceId"]
    assert api["name"] == name
    assert gateway.get_rest_api(restApiId=api_id)["name"] == name
    assert api_id in {item["id"] for item in gateway.get_rest_apis()["items"]}

    gateway.update_rest_api(
        restApiId=api_id,
        patchOperations=[{"op": "replace", "path": "/description", "value": "updated REST API"}],
    )
    assert gateway.get_rest_api(restApiId=api_id)["description"] == "updated REST API"

    resource = gateway.create_resource(
        restApiId=api_id, parentId=root_id, pathPart="orders"
    )
    resource_id = resource["id"]
    assert resource["path"] == "/orders"
    assert gateway.get_resource(restApiId=api_id, resourceId=resource_id)["path"] == "/orders"
    assert resource_id in {
        item["id"] for item in gateway.get_resources(restApiId=api_id)["items"]
    }

    method = gateway.put_method(
        restApiId=api_id,
        resourceId=resource_id,
        httpMethod="GET",
        authorizationType="NONE",
    )
    assert method["httpMethod"] == "GET"
    assert gateway.get_method(
        restApiId=api_id, resourceId=resource_id, httpMethod="GET"
    )["authorizationType"] == "NONE"
    gateway.put_method_response(
        restApiId=api_id, resourceId=resource_id, httpMethod="GET", statusCode="200"
    )
    assert gateway.get_method_response(
        restApiId=api_id, resourceId=resource_id, httpMethod="GET", statusCode="200"
    )["statusCode"] == "200"

    integration = gateway.put_integration(
        restApiId=api_id,
        resourceId=resource_id,
        httpMethod="GET",
        type="AWS_PROXY",
        integrationHttpMethod="POST",
        uri=function_arn("orders-writer"),
    )
    assert integration["type"] == "AWS_PROXY"
    assert gateway.get_integration(
        restApiId=api_id, resourceId=resource_id, httpMethod="GET"
    )["uri"] == function_arn("orders-writer")
    gateway.put_integration_response(
        restApiId=api_id,
        resourceId=resource_id,
        httpMethod="GET",
        statusCode="200",
        selectionPattern="",
    )
    assert gateway.get_integration_response(
        restApiId=api_id, resourceId=resource_id, httpMethod="GET", statusCode="200"
    )["statusCode"] == "200"

    deployment = gateway.create_deployment(restApiId=api_id, description="sdk deployment")
    assert deployment["id"] in {
        item["id"] for item in gateway.get_deployments(restApiId=api_id)["items"]
    }
    stage = gateway.create_stage(
        restApiId=api_id, stageName="prod", deploymentId=deployment["id"]
    )
    assert stage["stageName"] == "prod"
    assert gateway.get_stage(restApiId=api_id, stageName="prod")["stageName"] == "prod"
    assert "prod" in {
        item["stageName"] for item in gateway.get_stages(restApiId=api_id)["item"]
    }

    authorizer = gateway.create_authorizer(
        restApiId=api_id,
        name="sdk-token-auth",
        type="TOKEN",
        identitySource="method.request.header.Authorization",
    )
    assert authorizer["id"] in {
        item["id"] for item in gateway.get_authorizers(restApiId=api_id)["items"]
    }

    gone = gateway.create_rest_api(name=unique("ops-sdk-rest-doomed"))
    gateway.delete_rest_api(restApiId=gone["id"])
