"""The API Gateway console actions: each answers through `/api/exec`, and a signed
client sees the same state through the emulator's gateway REST protocol.

The console surface is `/api/exec`; the wire surface is the emulator's REST API
(v1 `/restapis`, v2 `/v2/apis`), signed with the control's SigV4 helper. A write
made from the console is proven by a signed client call and the other way round.
"""

from __future__ import annotations

import json
import secrets

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"
JSON = {"Content-Type": "application/json"}
RUN = secrets.token_hex(4)

METRICS_API = "my-portfolio-prod-metrics-api"
FUNCTION = f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:metrics-writer"
FUNCTION_TWO = f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:metrics-reader"


def console_call(console, operation, **params):
    status, payload = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "apigateway",
            "operation": operation,
            "params": params,
        },
    )
    assert status in (200, 400), payload
    return payload


def action(console, operation, **params):
    payload = console_call(console, operation, **params)
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def refused(console, operation, **params):
    return console_call(console, operation, **params)


def call(endpoint, method, path, body=""):
    if isinstance(body, (dict, list)):
        body = json.dumps(body)
    return signed.request(
        endpoint, "apigateway", ACCOUNT, REGION, method, path, body, JSON if body else None
    )


def ok(endpoint, method, path, body=""):
    status, text = call(endpoint, method, path, body)
    assert status in (200, 201, 202, 204), f"{method} {path} answered {status}: {text[:400]}"
    return json.loads(text) if text.strip() else {}


def v2_arn(api_id):
    return f"arn:aws:apigateway:{REGION}::/apis/{api_id}"


def v1_arn(api_id):
    return f"arn:aws:apigateway:{REGION}::/restapis/{api_id}"


def test_apigateway_deep_links_are_console_routes(control):
    assert control.is_console_route("/apigateway/home")
    assert control.is_console_route("/apigateway/apis/53apeemw4c")
    assert not control.is_console_route("/api/exec")


def test_v2_metrics_api_lifecycle_on_both_surfaces(console, s3_endpoint):
    created = action(
        console,
        "v2-create-api",
        name=METRICS_API,
        protocolType="HTTP",
        description="metrics stack HTTP API",
        tags="project=my-portfolio, environment=prod",
    )
    api_id = created["apiId"]
    assert created["name"] == METRICS_API
    assert created["protocolType"] == "HTTP"
    assert created["tags"] == {"project": "my-portfolio", "environment": "prod"}

    assert ok(s3_endpoint, "GET", f"/v2/apis/{api_id}")["name"] == METRICS_API
    assert action(console, "v2-get-api", apiId=api_id)["name"] == METRICS_API
    listed = action(console, "v2-get-apis")
    assert api_id in {entry["apiId"] for entry in listed["items"]}
    assert api_id in {entry["apiId"] for entry in ok(s3_endpoint, "GET", "/v2/apis")["items"]}

    cors = {
        "allowOrigins": ["https://mathewmusango.github.io"],
        "allowMethods": ["GET", "POST", "OPTIONS"],
        "allowHeaders": ["content-type"],
        "maxAge": 3600,
    }
    updated = action(
        console,
        "v2-update-api",
        apiId=api_id,
        description="console updated",
        version="2",
        corsConfiguration=json.dumps(cors),
    )
    assert updated["description"] == "console updated"
    assert updated["version"] == "2"
    assert updated["corsConfiguration"]["allowOrigins"] == cors["allowOrigins"]
    wire_api = ok(s3_endpoint, "GET", f"/v2/apis/{api_id}")
    assert wire_api["description"] == "console updated"
    assert wire_api["corsConfiguration"]["maxAge"] == 3600

    integration = action(
        console,
        "v2-create-integration",
        apiId=api_id,
        integrationType="AWS_PROXY",
        integrationUri=FUNCTION,
        payloadFormatVersion="2.0",
        description="metrics writer",
    )
    integration_id = integration["integrationId"]
    assert integration["integrationUri"] == FUNCTION
    assert integration["integrationType"] == "AWS_PROXY"
    assert integration["payloadFormatVersion"] == "2.0"

    second = action(
        console,
        "v2-create-integration",
        apiId=api_id,
        integrationType="AWS_PROXY",
        integrationUri=FUNCTION_TWO,
        payloadFormatVersion="2.0",
        description="metrics reader",
    )
    second_id = second["integrationId"]

    assert (
        ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/integrations/{integration_id}")[
            "integrationUri"
        ]
        == FUNCTION
    )
    assert (
        action(console, "v2-get-integration", apiId=api_id, integrationId=integration_id)[
            "integrationUri"
        ]
        == FUNCTION
    )
    integrations = action(console, "v2-get-integrations", apiId=api_id)["items"]
    assert {integration_id, second_id} <= {entry["integrationId"] for entry in integrations}
    assert integration_id in {
        entry["integrationId"]
        for entry in ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/integrations")["items"]
    }

    changed = action(
        console,
        "v2-update-integration",
        apiId=api_id,
        integrationId=integration_id,
        description="metrics writer updated",
        timeoutInMillis="15000",
    )
    assert changed["description"] == "metrics writer updated"
    assert changed["timeoutInMillis"] == 15000
    wire_integration = ok(
        s3_endpoint, "GET", f"/v2/apis/{api_id}/integrations/{integration_id}"
    )
    assert wire_integration["description"] == "metrics writer updated"
    assert wire_integration["timeoutInMillis"] == 15000

    doomed_integration = action(
        console,
        "v2-create-integration",
        apiId=api_id,
        integrationType="MOCK",
        description="doomed integration",
    )
    action(
        console,
        "v2-delete-integration",
        apiId=api_id,
        integrationId=doomed_integration["integrationId"],
    )
    status, text = call(
        s3_endpoint,
        "GET",
        f"/v2/apis/{api_id}/integrations/{doomed_integration['integrationId']}",
    )
    assert status == 404, text[:400]

    wire_integration = ok(
        s3_endpoint,
        "POST",
        f"/v2/apis/{api_id}/integrations",
        {"integrationType": "MOCK", "description": "wire integration"},
    )
    assert (
        action(
            console,
            "v2-get-integration",
            apiId=api_id,
            integrationId=wire_integration["integrationId"],
        )["description"]
        == "wire integration"
    )
    ok(
        s3_endpoint,
        "DELETE",
        f"/v2/apis/{api_id}/integrations/{wire_integration['integrationId']}",
    )
    assert not refused(
        console,
        "v2-get-integration",
        apiId=api_id,
        integrationId=wire_integration["integrationId"],
    )["ok"]

    route_keys = ["POST /event", "GET /views", "GET /summary", "GET /health"]
    route_ids = {}
    for key in route_keys:
        route = action(
            console,
            "v2-create-route",
            apiId=api_id,
            routeKey=key,
            target=f"integrations/{integration_id}",
        )
        route_ids[key] = route["routeId"]
        assert route["routeKey"] == key
        assert route["target"] == f"integrations/{integration_id}"
    assert (
        ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/routes/{route_ids['POST /event']}")[
            "routeKey"
        ]
        == "POST /event"
    )
    assert (
        action(console, "v2-get-route", apiId=api_id, routeId=route_ids["GET /health"])[
            "routeKey"
        ]
        == "GET /health"
    )
    routes = action(console, "v2-get-routes", apiId=api_id)["items"]
    assert set(route_keys) <= {entry["routeKey"] for entry in routes}
    wire_routes = ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/routes")["items"]
    assert {
        entry["routeKey"]: entry["target"] for entry in wire_routes if entry["routeKey"] in route_keys
    } == {key: f"integrations/{integration_id}" for key in route_keys}
    wire_integration = ok(
        s3_endpoint, "GET", f"/v2/apis/{api_id}/integrations/{integration_id}"
    )
    assert wire_integration["integrationUri"] == FUNCTION

    doomed_route = action(
        console,
        "v2-create-route",
        apiId=api_id,
        routeKey="GET /doomed",
        target=f"integrations/{integration_id}",
    )
    updated_route = action(
        console,
        "v2-update-route",
        apiId=api_id,
        routeId=doomed_route["routeId"],
        routeKey="GET /doomed-updated",
    )
    assert updated_route["routeKey"] == "GET /doomed-updated"
    action(console, "v2-delete-route", apiId=api_id, routeId=doomed_route["routeId"])
    status, text = call(
        s3_endpoint, "GET", f"/v2/apis/{api_id}/routes/{doomed_route['routeId']}"
    )
    assert status == 404, text[:400]

    wire_route = ok(
        s3_endpoint,
        "POST",
        f"/v2/apis/{api_id}/routes",
        {"routeKey": "GET /wire", "target": f"integrations/{integration_id}"},
    )
    assert (
        action(console, "v2-get-route", apiId=api_id, routeId=wire_route["routeId"])[
            "routeKey"
        ]
        == "GET /wire"
    )
    ok(s3_endpoint, "DELETE", f"/v2/apis/{api_id}/routes/{wire_route['routeId']}")
    assert not refused(
        console, "v2-get-route", apiId=api_id, routeId=wire_route["routeId"]
    )["ok"]

    stage = action(
        console,
        "v2-create-stage",
        apiId=api_id,
        stageName="prod",
        autoDeploy="true",
        description="production stage",
        stageVariables=json.dumps({"env": "prod"}),
    )
    assert stage["stageName"] == "prod"
    assert stage["autoDeploy"] is True
    assert stage["stageVariables"] == {"env": "prod"}
    assert ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/stages/prod")["description"] == "production stage"
    assert action(console, "v2-get-stage", apiId=api_id, stageName="prod")["stageName"] == "prod"
    assert "prod" in {
        entry["stageName"]
        for entry in action(console, "v2-get-stages", apiId=api_id)["items"]
    }
    assert "prod" in {
        entry["stageName"]
        for entry in ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/stages")["items"]
    }
    updated_stage = action(
        console,
        "v2-update-stage",
        apiId=api_id,
        stageName="prod",
        description="updated stage",
        autoDeploy="false",
    )
    assert updated_stage["description"] == "updated stage"
    assert updated_stage["autoDeploy"] is False
    assert ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/stages/prod")["description"] == "updated stage"
    # The stage's invoke URL is the API endpoint plus the stage name.
    wire_api = ok(s3_endpoint, "GET", f"/v2/apis/{api_id}")
    assert wire_api["apiEndpoint"].startswith("http")
    assert wire_api["apiEndpoint"].endswith(f".execute-api.{REGION}.amazonaws.com") or ".execute-api." in wire_api["apiEndpoint"]

    doomed_stage = action(console, "v2-create-stage", apiId=api_id, stageName="doomed")
    action(console, "v2-delete-stage", apiId=api_id, stageName=doomed_stage["stageName"])
    assert call(s3_endpoint, "GET", f"/v2/apis/{api_id}/stages/doomed")[0] == 404

    wire_stage = ok(
        s3_endpoint, "POST", f"/v2/apis/{api_id}/stages", {"stageName": "wire-stage"}
    )
    assert (
        action(console, "v2-get-stage", apiId=api_id, stageName=wire_stage["stageName"])[
            "stageName"
        ]
        == "wire-stage"
    )
    ok(s3_endpoint, "DELETE", f"/v2/apis/{api_id}/stages/{wire_stage['stageName']}")
    assert not refused(
        console, "v2-get-stage", apiId=api_id, stageName=wire_stage["stageName"]
    )["ok"]

    deployment = action(
        console,
        "v2-create-deployment",
        apiId=api_id,
        description="console deployment",
    )
    deployment_id = deployment["deploymentId"]
    assert ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/deployments/{deployment_id}")[
        "description"
    ] == "console deployment"
    assert action(console, "v2-get-deployment", apiId=api_id, deploymentId=deployment_id)[
        "deploymentId"
    ] == deployment_id
    assert deployment_id in {
        entry["deploymentId"]
        for entry in action(console, "v2-get-deployments", apiId=api_id)["items"]
    }
    assert deployment_id in {
        entry["deploymentId"]
        for entry in ok(s3_endpoint, "GET", f"/v2/apis/{api_id}/deployments")["items"]
    }
    doomed_deployment = action(
        console, "v2-create-deployment", apiId=api_id, description="doomed"
    )
    action(
        console,
        "v2-delete-deployment",
        apiId=api_id,
        deploymentId=doomed_deployment["deploymentId"],
    )
    assert (
        call(
            s3_endpoint,
            "GET",
            f"/v2/apis/{api_id}/deployments/{doomed_deployment['deploymentId']}",
        )[0]
        == 404
    )
    wire_deployment = ok(
        s3_endpoint,
        "POST",
        f"/v2/apis/{api_id}/deployments",
        {"description": "wire deployment"},
    )
    assert action(
        console,
        "v2-get-deployment",
        apiId=api_id,
        deploymentId=wire_deployment["deploymentId"],
    )["description"] == "wire deployment"
    ok(
        s3_endpoint,
        "DELETE",
        f"/v2/apis/{api_id}/deployments/{wire_deployment['deploymentId']}",
    )
    assert not refused(
        console,
        "v2-get-deployment",
        apiId=api_id,
        deploymentId=wire_deployment["deploymentId"],
    )["ok"]

    authorizer = ok(
        s3_endpoint,
        "POST",
        f"/v2/apis/{api_id}/authorizers",
        {
            "name": "ops-jwt",
            "authorizerType": "JWT",
            "identitySource": ["$request.header.Authorization"],
            "issuer": "https://issuer.example.com",
            "audience": ["metrics-client"],
        },
    )
    assert authorizer["name"] == "ops-jwt"
    authorizers = action(console, "v2-get-authorizers", apiId=api_id)["items"]
    assert authorizer["authorizerId"] in {
        entry["authorizerId"] for entry in authorizers
    }
    assert action(
        console, "v2-get-authorizer", apiId=api_id, authorizerId=authorizer["authorizerId"]
    )["name"] == "ops-jwt"

    action(
        console,
        "v2-tag-resource",
        resourceArn=v2_arn(api_id),
        tags="owner=platform, env=prod",
    )
    wire_tags = ok(s3_endpoint, "GET", f"/v2/tags/{v2_arn(api_id)}")["tags"]
    assert wire_tags["owner"] == "platform"
    assert wire_tags["env"] == "prod"
    assert action(
        console, "v2-get-tags", resourceArn=v2_arn(api_id)
    )["tags"]["owner"] == "platform"
    action(console, "v2-untag-resource", resourceArn=v2_arn(api_id), tagKeys="env")
    assert "env" not in ok(s3_endpoint, "GET", f"/v2/tags/{v2_arn(api_id)}")["tags"]
    ok(s3_endpoint, "POST", f"/v2/tags/{v2_arn(api_id)}", {"tags": {"wire": "yes"}})
    assert action(console, "v2-get-tags", resourceArn=v2_arn(api_id))["tags"]["wire"] == "yes"

    action(console, "v2-delete-cors", apiId=api_id)
    assert "corsConfiguration" not in ok(s3_endpoint, "GET", f"/v2/apis/{api_id}")

    doomed = action(console, "v2-create-api", name=f"console-doomed-{RUN}", protocolType="HTTP")
    action(console, "v2-delete-api", apiId=doomed["apiId"])
    assert call(s3_endpoint, "GET", f"/v2/apis/{doomed['apiId']}")[0] == 404
    wire_doomed = ok(s3_endpoint, "POST", "/v2/apis", {"name": f"wire-doomed-{RUN}"})
    ok(s3_endpoint, "DELETE", f"/v2/apis/{wire_doomed['apiId']}")
    assert not refused(console, "v2-get-api", apiId=wire_doomed["apiId"])["ok"]


def test_v1_rest_api_lifecycle_on_both_surfaces(console, s3_endpoint):
    created = action(
        console,
        "v1-create-rest-api",
        name=f"ops-console-rest-{RUN}",
        description="console REST API",
        tags="team=ops",
    )
    api_id = created["id"]
    root_id = created["rootResourceId"]
    assert created["name"] == f"ops-console-rest-{RUN}"
    assert ok(s3_endpoint, "GET", f"/restapis/{api_id}")["name"] == created["name"]
    assert action(console, "v1-get-rest-api", restApiId=api_id)["name"] == created["name"]
    assert api_id in {
        entry["id"] for entry in action(console, "v1-get-rest-apis")["item"]
    }
    assert api_id in {
        entry["id"] for entry in ok(s3_endpoint, "GET", "/restapis")["item"]
    }

    updated = action(
        console,
        "v1-update-rest-api",
        restApiId=api_id,
        name=f"ops-console-rest-updated-{RUN}",
        description="updated REST API",
    )
    assert updated["description"] == "updated REST API"
    assert ok(s3_endpoint, "GET", f"/restapis/{api_id}")["description"] == "updated REST API"
    patched = action(
        console,
        "v1-update-rest-api",
        restApiId=api_id,
        patchOperations=json.dumps(
            [{"op": "replace", "path": "/description", "value": "patched REST API"}]
        ),
    )
    assert patched["description"] == "patched REST API"
    assert ok(s3_endpoint, "GET", f"/restapis/{api_id}")["description"] == "patched REST API"

    resources = action(console, "v1-get-resources", restApiId=api_id)["item"]
    assert root_id in {entry["id"] for entry in resources}
    assert action(console, "v1-get-resource", restApiId=api_id, resourceId=root_id)[
        "path"
    ] == "/"
    resource = action(
        console,
        "v1-create-resource",
        restApiId=api_id,
        parentId=root_id,
        pathPart="orders",
    )
    resource_id = resource["id"]
    assert resource["path"] == "/orders"
    assert ok(
        s3_endpoint, "GET", f"/restapis/{api_id}/resources/{resource_id}"
    )["path"] == "/orders"
    assert "/orders" in {
        entry["path"]
        for entry in action(console, "v1-get-resources", restApiId=api_id)["item"]
    }
    assert resource_id in {
        entry["id"]
        for entry in ok(s3_endpoint, "GET", f"/restapis/{api_id}/resources")["item"]
    }
    edited = action(
        console,
        "v1-update-resource",
        restApiId=api_id,
        resourceId=resource_id,
        pathPart="items",
    )
    assert edited["path"] == "/items"
    assert ok(
        s3_endpoint, "GET", f"/restapis/{api_id}/resources/{resource_id}"
    )["path"] == "/items"

    doomed_resource = action(
        console,
        "v1-create-resource",
        restApiId=api_id,
        parentId=root_id,
        pathPart="doomed",
    )
    action(
        console,
        "v1-delete-resource",
        restApiId=api_id,
        resourceId=doomed_resource["id"],
    )
    assert call(
        s3_endpoint, "GET", f"/restapis/{api_id}/resources/{doomed_resource['id']}"
    )[0] == 404
    wire_resource = ok(
        s3_endpoint,
        "POST",
        f"/restapis/{api_id}/resources/{root_id}",
        {"pathPart": "wire-resource"},
    )
    assert action(
        console,
        "v1-get-resource",
        restApiId=api_id,
        resourceId=wire_resource["id"],
    )["path"] == "/wire-resource"
    ok(s3_endpoint, "DELETE", f"/restapis/{api_id}/resources/{wire_resource['id']}")
    assert not refused(
        console,
        "v1-get-resource",
        restApiId=api_id,
        resourceId=wire_resource["id"],
    )["ok"]

    method = action(
        console,
        "v1-put-method",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        authorizationType="NONE",
    )
    assert method["httpMethod"] == "GET"
    assert ok(
        s3_endpoint, "GET", f"/restapis/{api_id}/resources/{resource_id}/methods/GET"
    )["httpMethod"] == "GET"
    assert action(
        console,
        "v1-get-method",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
    )["authorizationType"] == "NONE"
    edited_method = action(
        console,
        "v1-update-method",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        authorizationType="AWS_IAM",
    )
    assert edited_method["authorizationType"] == "AWS_IAM"
    assert ok(
        s3_endpoint, "GET", f"/restapis/{api_id}/resources/{resource_id}/methods/GET"
    )["authorizationType"] == "AWS_IAM"

    doomed_method = action(
        console,
        "v1-put-method",
        restApiId=api_id,
        resourceId=resource_id,
        method="POST",
        authorizationType="NONE",
    )
    action(
        console,
        "v1-delete-method",
        restApiId=api_id,
        resourceId=resource_id,
        method=doomed_method["httpMethod"],
    )
    assert call(
        s3_endpoint, "GET", f"/restapis/{api_id}/resources/{resource_id}/methods/POST"
    )[0] == 404
    ok(
        s3_endpoint,
        "PUT",
        f"/restapis/{api_id}/resources/{resource_id}/methods/DELETE",
        {"authorizationType": "NONE"},
    )
    assert action(
        console,
        "v1-get-method",
        restApiId=api_id,
        resourceId=resource_id,
        method="DELETE",
    )["httpMethod"] == "DELETE"
    ok(
        s3_endpoint, "DELETE", f"/restapis/{api_id}/resources/{resource_id}/methods/DELETE"
    )
    assert not refused(
        console,
        "v1-get-method",
        restApiId=api_id,
        resourceId=resource_id,
        method="DELETE",
    )["ok"]

    response = action(
        console,
        "v1-put-method-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="200",
        responseParameters=json.dumps(
            {"method.response.header.Access-Control-Allow-Origin": "'*'"}
        ),
    )
    assert response["statusCode"] == "200"
    assert ok(
        s3_endpoint,
        "GET",
        f"/restapis/{api_id}/resources/{resource_id}/methods/GET/responses/200",
    )["statusCode"] == "200"
    assert action(
        console,
        "v1-get-method-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="200",
    )["statusCode"] == "200"
    doomed_response = action(
        console,
        "v1-put-method-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="404",
    )
    action(
        console,
        "v1-delete-method-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode=doomed_response["statusCode"],
    )
    assert call(
        s3_endpoint,
        "GET",
        f"/restapis/{api_id}/resources/{resource_id}/methods/GET/responses/404",
    )[0] == 404
    ok(
        s3_endpoint,
        "PUT",
        f"/restapis/{api_id}/resources/{resource_id}/methods/GET/responses/500",
        {},
    )
    assert action(
        console,
        "v1-get-method-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="500",
    )["statusCode"] == "500"
    action(
        console,
        "v1-delete-method-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="500",
    )
    assert not refused(
        console,
        "v1-get-method-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="500",
    )["ok"]

    integration = action(
        console,
        "v1-put-integration",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        type="AWS_PROXY",
        httpMethod="POST",
        uri=FUNCTION,
        connectionType="INTERNET",
    )
    assert integration["type"] == "AWS_PROXY"
    assert integration["uri"] == FUNCTION
    assert ok(
        s3_endpoint,
        "GET",
        f"/restapis/{api_id}/resources/{resource_id}/methods/GET/integration",
    )["uri"] == FUNCTION
    assert action(
        console,
        "v1-get-integration",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
    )["type"] == "AWS_PROXY"
    edited_integration = action(
        console,
        "v1-update-integration",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        uri=FUNCTION_TWO,
        httpMethod="POST",
    )
    assert edited_integration["uri"] == FUNCTION_TWO
    assert ok(
        s3_endpoint,
        "GET",
        f"/restapis/{api_id}/resources/{resource_id}/methods/GET/integration",
    )["uri"] == FUNCTION_TWO

    integration_response = action(
        console,
        "v1-put-integration-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="200",
        selectionPattern="",
    )
    assert integration_response["statusCode"] == "200"
    assert ok(
        s3_endpoint,
        "GET",
        f"/restapis/{api_id}/resources/{resource_id}/methods/GET/integration/responses/200",
    )["statusCode"] == "200"
    assert action(
        console,
        "v1-get-integration-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="200",
    )["statusCode"] == "200"
    doomed_integration_response = action(
        console,
        "v1-put-integration-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="404",
        selectionPattern=".*NotFound.*",
    )
    action(
        console,
        "v1-delete-integration-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode=doomed_integration_response["statusCode"],
    )
    assert call(
        s3_endpoint,
        "GET",
        f"/restapis/{api_id}/resources/{resource_id}/methods/GET/integration/responses/404",
    )[0] == 404
    ok(
        s3_endpoint,
        "PUT",
        f"/restapis/{api_id}/resources/{resource_id}/methods/GET/integration/responses/500",
        {"selectionPattern": ".*Error.*"},
    )
    assert action(
        console,
        "v1-get-integration-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="500",
    )["statusCode"] == "500"
    action(
        console,
        "v1-delete-integration-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="500",
    )
    assert not refused(
        console,
        "v1-get-integration-response",
        restApiId=api_id,
        resourceId=resource_id,
        method="GET",
        statusCode="500",
    )["ok"]

    doomed_integration_method = action(
        console,
        "v1-put-method",
        restApiId=api_id,
        resourceId=resource_id,
        method="PUT",
        authorizationType="NONE",
    )
    action(
        console,
        "v1-put-integration",
        restApiId=api_id,
        resourceId=resource_id,
        method=doomed_integration_method["httpMethod"],
        type="MOCK",
    )
    action(
        console,
        "v1-delete-integration",
        restApiId=api_id,
        resourceId=resource_id,
        method=doomed_integration_method["httpMethod"],
    )
    assert call(
        s3_endpoint,
        "GET",
        f"/restapis/{api_id}/resources/{resource_id}/methods/PUT/integration",
    )[0] == 404

    deployment = action(
        console,
        "v1-create-deployment",
        restApiId=api_id,
        description="console deployment",
    )
    deployment_id = deployment["id"]
    assert ok(s3_endpoint, "GET", f"/restapis/{api_id}/deployments/{deployment_id}")[
        "description"
    ] == "console deployment"
    assert action(
        console, "v1-get-deployment", restApiId=api_id, deploymentId=deployment_id
    )["id"] == deployment_id
    assert deployment_id in {
        entry["id"]
        for entry in action(console, "v1-get-deployments", restApiId=api_id)["item"]
    }
    assert deployment_id in {
        entry["id"]
        for entry in ok(s3_endpoint, "GET", f"/restapis/{api_id}/deployments")["item"]
    }
    edited_deployment = action(
        console,
        "v1-update-deployment",
        restApiId=api_id,
        deploymentId=deployment_id,
        description="updated deployment",
    )
    assert edited_deployment["description"] == "updated deployment"
    assert ok(s3_endpoint, "GET", f"/restapis/{api_id}/deployments/{deployment_id}")[
        "description"
    ] == "updated deployment"
    doomed_deployment = action(
        console, "v1-create-deployment", restApiId=api_id, description="doomed"
    )
    action(
        console,
        "v1-delete-deployment",
        restApiId=api_id,
        deploymentId=doomed_deployment["id"],
    )
    assert call(
        s3_endpoint, "GET", f"/restapis/{api_id}/deployments/{doomed_deployment['id']}"
    )[0] == 404
    wire_deployment = ok(
        s3_endpoint,
        "POST",
        f"/restapis/{api_id}/deployments",
        {"description": "wire deployment"},
    )
    assert action(
        console,
        "v1-get-deployment",
        restApiId=api_id,
        deploymentId=wire_deployment["id"],
    )["description"] == "wire deployment"
    ok(s3_endpoint, "DELETE", f"/restapis/{api_id}/deployments/{wire_deployment['id']}")
    assert not refused(
        console,
        "v1-get-deployment",
        restApiId=api_id,
        deploymentId=wire_deployment["id"],
    )["ok"]

    stage = action(
        console,
        "v1-create-stage",
        restApiId=api_id,
        stageName="prod",
        deploymentId=deployment_id,
        description="production stage",
        variables=json.dumps({"env": "prod"}),
    )
    assert stage["stageName"] == "prod"
    assert ok(s3_endpoint, "GET", f"/restapis/{api_id}/stages/prod")[
        "description"
    ] == "production stage"
    assert action(console, "v1-get-stage", restApiId=api_id, stageName="prod")[
        "stageName"
    ] == "prod"
    assert "prod" in {
        entry["stageName"]
        for entry in action(console, "v1-get-stages", restApiId=api_id)["item"]
    }
    assert "prod" in {
        entry["stageName"]
        for entry in ok(s3_endpoint, "GET", f"/restapis/{api_id}/stages")["item"]
    }
    edited_stage = action(
        console,
        "v1-update-stage",
        restApiId=api_id,
        stageName="prod",
        description="updated stage",
    )
    assert edited_stage["description"] == "updated stage"
    assert ok(s3_endpoint, "GET", f"/restapis/{api_id}/stages/prod")[
        "description"
    ] == "updated stage"
    doomed_stage = action(
        console, "v1-create-stage", restApiId=api_id, stageName="doomed"
    )
    action(console, "v1-delete-stage", restApiId=api_id, stageName=doomed_stage["stageName"])
    assert call(s3_endpoint, "GET", f"/restapis/{api_id}/stages/doomed")[0] == 404
    wire_stage = ok(
        s3_endpoint,
        "POST",
        f"/restapis/{api_id}/stages",
        {"stageName": "wire-stage", "deploymentId": deployment_id},
    )
    assert action(
        console, "v1-get-stage", restApiId=api_id, stageName=wire_stage["stageName"]
    )["stageName"] == "wire-stage"
    ok(s3_endpoint, "DELETE", f"/restapis/{api_id}/stages/{wire_stage['stageName']}")
    assert not refused(
        console, "v1-get-stage", restApiId=api_id, stageName=wire_stage["stageName"]
    )["ok"]

    authorizer = ok(
        s3_endpoint,
        "POST",
        f"/restapis/{api_id}/authorizers",
        {
            "name": "ops-v1-auth",
            "type": "TOKEN",
            "authorizerUri": f"arn:aws:apigateway:{REGION}:lambda:path/2015-03-31/functions/{FUNCTION}/invocations",
            "identitySource": "method.request.header.Authorization",
        },
    )
    assert authorizer["name"] == "ops-v1-auth"
    assert authorizer["id"] in {
        entry["id"]
        for entry in action(console, "v1-get-authorizers", restApiId=api_id)["item"]
    }
    assert action(
        console,
        "v1-get-authorizer",
        restApiId=api_id,
        authorizerId=authorizer["id"],
    )["name"] == "ops-v1-auth"

    action(
        console,
        "v1-tag-resource",
        resourceArn=v1_arn(api_id),
        tags="owner=platform, env=prod",
    )
    wire_tags = ok(s3_endpoint, "GET", f"/tags/{v1_arn(api_id)}")["tags"]
    assert wire_tags["owner"] == "platform"
    assert action(console, "v1-get-tags", resourceArn=v1_arn(api_id))["tags"]["env"] == "prod"
    action(console, "v1-untag-resource", resourceArn=v1_arn(api_id), tagKeys="env")
    assert "env" not in ok(s3_endpoint, "GET", f"/tags/{v1_arn(api_id)}")["tags"]
    ok(s3_endpoint, "PUT", f"/tags/{v1_arn(api_id)}", {"tags": {"wire": "yes"}})
    assert action(console, "v1-get-tags", resourceArn=v1_arn(api_id))["tags"]["wire"] == "yes"

    doomed = action(console, "v1-create-rest-api", name=f"console-doomed-rest-{RUN}")
    action(console, "v1-delete-rest-api", restApiId=doomed["id"])
    assert call(s3_endpoint, "GET", f"/restapis/{doomed['id']}")[0] == 404
    wire_doomed = ok(s3_endpoint, "POST", "/restapis", {"name": f"wire-doomed-rest-{RUN}"})
    ok(s3_endpoint, "DELETE", f"/restapis/{wire_doomed['id']}")
    assert not refused(console, "v1-get-rest-api", restApiId=wire_doomed["id"])["ok"]


def test_every_apigateway_catalogue_action_is_covered():
    from console import CATALOGUE

    expected = {
        "v2-get-apis", "v2-get-api", "v2-create-api", "v2-update-api", "v2-delete-api",
        "v2-delete-cors", "v2-get-routes", "v2-get-route", "v2-create-route",
        "v2-update-route", "v2-delete-route", "v2-get-integrations", "v2-get-integration",
        "v2-create-integration", "v2-update-integration", "v2-delete-integration",
        "v2-get-stages", "v2-get-stage", "v2-create-stage", "v2-update-stage",
        "v2-delete-stage", "v2-get-deployments", "v2-get-deployment", "v2-create-deployment",
        "v2-delete-deployment", "v2-get-authorizers", "v2-get-authorizer", "v2-get-tags",
        "v2-tag-resource", "v2-untag-resource",
        "v1-get-rest-apis", "v1-get-rest-api", "v1-create-rest-api", "v1-update-rest-api",
        "v1-delete-rest-api", "v1-get-resources", "v1-get-resource", "v1-create-resource",
        "v1-update-resource", "v1-delete-resource", "v1-put-method", "v1-get-method",
        "v1-update-method", "v1-delete-method", "v1-put-method-response",
        "v1-get-method-response", "v1-delete-method-response", "v1-put-integration",
        "v1-get-integration", "v1-update-integration", "v1-delete-integration",
        "v1-put-integration-response", "v1-get-integration-response",
        "v1-delete-integration-response", "v1-create-deployment", "v1-get-deployments",
        "v1-get-deployment", "v1-update-deployment", "v1-delete-deployment",
        "v1-create-stage", "v1-get-stages", "v1-get-stage", "v1-update-stage",
        "v1-delete-stage", "v1-get-authorizers", "v1-get-authorizer", "v1-get-tags",
        "v1-tag-resource", "v1-untag-resource",
    }
    ids = {item["id"] for item in CATALOGUE["apigateway"]["operations"]}
    assert ids == expected
