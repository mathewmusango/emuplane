"""Lambda Web Functions on the wire: all 20 advertised operations, REST-JSON.

Signed with the `lambda-web` credential scope and routed on method + path under
`/2025-03-07/` by the emulator's Lambda service. A revision references a zip
object in S3 and an IAM role that trusts `lambda.amazonaws.com`, so the tests
create a bucket, an object and a role under their own scopes. Only the control
plane is exercised: no revision's node process is started.
"""

from __future__ import annotations

import io
import json
import zipfile
from urllib.parse import urlencode

import signed
from conftest import ACCOUNT, requires

REGION = "us-east-1"
JSON_TYPE = {"Content-Type": "application/json"}
FORM = {"Content-Type": "application/x-www-form-urlencoded"}

BUCKET = "ops-lambda-web-code"
CODE_KEY = "code/web-function.zip"
ROLE_NAME = "ops-lambda-web-role"
ROLE_ARN = f"arn:aws:iam::{ACCOUNT}:role/{ROLE_NAME}"
FUNCTION = "ops-lambda-web-function"
ENDPOINT_NAME = "ops-lambda-web-endpoint"
CREATED_ENDPOINT = "ops-lambda-web-endpoint-created"
DELETE_FUNCTION = "ops-lambda-web-fn-delete"
DELETE_ENDPOINT_FUNCTION = "ops-lambda-web-fn-endpoint-delete"
DELETE_ENDPOINT = "ops-lambda-web-ep-delete"
DELETE_REVISION_FUNCTION = "ops-lambda-web-fn-revision-delete"
POLICY = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "AllowOps",
                "Effect": "Allow",
                "Principal": {"Service": "lambda.amazonaws.com"},
                "Action": "lambda:InvokeFunction",
            }
        ],
    }
)

_STATE: dict = {}


def call(endpoint, method: str, path: str, payload: dict | None = None):
    body = json.dumps(payload or {})
    return signed.request(endpoint, "lambda-web", ACCOUNT, REGION, method, path, body, JSON_TYPE)


def ok(endpoint, method: str, path: str, payload: dict | None = None) -> dict:
    status, text = call(endpoint, method, path, payload)
    assert 200 <= status < 300, f"{method} {path} answered {status}: {text[:500]}"
    return json.loads(text) if text.strip() else {}


def package() -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr(
            "index.mjs",
            "export default { fetch() { return new Response('ok'); } };\n",
        )
    return buffer.getvalue()


def ensure_code(endpoint) -> None:
    if "code" in _STATE:
        return
    status, text = signed.request(endpoint, "s3", ACCOUNT, REGION, "PUT", f"/{BUCKET}", "")
    assert status in (200, 409), f"CreateBucket answered {status}: {text[:300]}"
    status, text = signed.request(
        endpoint, "s3", ACCOUNT, REGION, "PUT", f"/{BUCKET}/{CODE_KEY}", package()
    )
    assert status == 200, f"PutObject answered {status}: {text[:300]}"
    _STATE["code"] = True


def ensure_role(endpoint) -> None:
    if "role" in _STATE:
        return
    trust = json.dumps(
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
    body = urlencode(
        {
            "Action": "CreateRole",
            "Version": "2010-05-08",
            "RoleName": ROLE_NAME,
            "AssumeRolePolicyDocument": trust,
        }
    )
    status, text = signed.request(endpoint, "iam", ACCOUNT, REGION, "POST", "/", body, FORM)
    assert status == 200 or "EntityAlreadyExists" in text, f"CreateRole answered {status}: {text[:300]}"
    _STATE["role"] = True


def revision_config(description: str | None = None) -> dict:
    config = {
        "buildConfig": {
            "runtimeConfig": {"runtime": "nodejs24.x"},
            "codeConfig": {"s3Object": {"bucket": BUCKET, "key": CODE_KEY}},
        },
        "serviceConfig": {
            "executionRoleArn": ROLE_ARN,
            "environmentVariables": {"APP_MODE": "ops"},
            "timeoutSeconds": 30,
            "maxConcurrencyPerEnvironment": 8,
        },
    }
    if description is not None:
        config["description"] = description
    return config


def endpoint_config(name: str) -> dict:
    return {
        "endpointName": name,
        "endpointType": "HomeRegion",
        "authType": "AWS_IAM",
        "autoDeploymentMode": "Disabled",
        "description": "ops lambda web endpoint",
    }


def create_function(endpoint, name: str, endpoint_name: str):
    ensure_code(endpoint)
    ensure_role(endpoint)
    payload = {
        "functionName": name,
        "revisionConfig": revision_config(),
        "endpointConfig": endpoint_config(endpoint_name),
        "tags": {"ops": "lambda-web"},
    }
    return call(endpoint, "PUT", "/2025-03-07/web-functions", payload)


def web_function(endpoint, name: str = FUNCTION, endpoint_name: str = ENDPOINT_NAME) -> dict:
    key = f"function:{name}"
    if key in _STATE:
        return _STATE[key]
    status, text = create_function(endpoint, name, endpoint_name)
    if status == 202:
        answer = json.loads(text)
        record = {
            "name": answer["functionName"],
            "arn": answer["functionArn"],
            "revisionId": answer["revision"]["revisionId"],
            "endpointName": answer["endpoint"]["endpointName"],
        }
    elif status == 409 and "ConflictException" in text:
        answer = ok(endpoint, "GET", f"/2025-03-07/web-functions/{name}")
        revisions = ok(endpoint, "POST", f"/2025-03-07/web-functions/{name}/list-revisions", {})
        endpoints = ok(endpoint, "POST", f"/2025-03-07/web-functions/{name}/list-endpoints", {})
        record = {
            "name": answer["functionName"],
            "arn": answer["functionArn"],
            "revisionId": revisions["revisions"][0]["revisionId"],
            "endpointName": endpoints["endpoints"][0]["endpointName"],
        }
    else:
        raise AssertionError(f"CreateWebFunction answered {status}: {text[:500]}")
    _STATE[key] = record
    return record


def ensure_function(endpoint) -> dict:
    return web_function(endpoint)


# --- Functions --------------------------------------------------------------


def test_create_web_function_answers_the_function(s3_endpoint):
    requires("lambda-web", "CreateWebFunction")
    function = ensure_function(s3_endpoint)
    assert function["name"] == FUNCTION
    assert function["arn"].endswith(f":web-function/{FUNCTION}")
    assert function["revisionId"].startswith("rev-")
    assert function["endpointName"] == ENDPOINT_NAME
    answer = ok(s3_endpoint, "GET", f"/2025-03-07/web-functions/{FUNCTION}")
    assert answer["functionName"] == FUNCTION
    assert answer["state"] == "Active"


def test_get_web_function_reads_it(s3_endpoint):
    requires("lambda-web", "GetWebFunction")
    function = ensure_function(s3_endpoint)
    answer = ok(s3_endpoint, "GET", f"/2025-03-07/web-functions/{FUNCTION}")
    assert answer["functionName"] == FUNCTION
    assert answer["functionArn"] == function["arn"]
    assert answer["state"] == "Active"


def test_list_web_functions_lists_it(s3_endpoint):
    requires("lambda-web", "ListWebFunctions")
    function = ensure_function(s3_endpoint)
    answer = ok(s3_endpoint, "POST", "/2025-03-07/web-functions", {})
    assert function["arn"] in {item["functionArn"] for item in answer["functions"]}


def test_delete_web_function_removes_it(s3_endpoint):
    requires("lambda-web", "DeleteWebFunction")
    status, text = create_function(s3_endpoint, DELETE_FUNCTION, "ops-lambda-web-ep-delete-fn")
    assert status == 202 or (status == 409 and "ConflictException" in text), text[:300]
    status, text = call(s3_endpoint, "DELETE", f"/2025-03-07/web-functions/{DELETE_FUNCTION}")
    assert status == 204, f"DeleteWebFunction answered {status}: {text[:300]}"
    status, _text = call(s3_endpoint, "GET", f"/2025-03-07/web-functions/{DELETE_FUNCTION}")
    assert status == 404


# --- Revisions --------------------------------------------------------------


def test_create_web_function_revision_answers_the_revision(s3_endpoint):
    requires("lambda-web", "CreateWebFunctionRevision")
    function = ensure_function(s3_endpoint)
    answer = ok(
        s3_endpoint,
        "POST",
        f"/2025-03-07/web-functions/{FUNCTION}/revisions",
        revision_config(description="ops revision"),
    )
    assert answer["revisionId"].startswith("rev-")
    assert answer["revisionId"] != function["revisionId"]
    assert answer["state"] == "Pending"
    read = ok(
        s3_endpoint,
        "GET",
        f"/2025-03-07/web-functions/{FUNCTION}/revisions/{answer['revisionId']}",
    )
    assert read["state"] == "Active"
    assert read["description"] == "ops revision"


def test_get_web_function_revision_reads_it(s3_endpoint):
    requires("lambda-web", "GetWebFunctionRevision")
    function = ensure_function(s3_endpoint)
    answer = ok(
        s3_endpoint,
        "GET",
        f"/2025-03-07/web-functions/{FUNCTION}/revisions/{function['revisionId']}",
    )
    assert answer["revisionId"] == function["revisionId"]
    assert answer["functionArn"] == function["arn"]
    assert answer["serviceConfig"]["executionRoleArn"] == ROLE_ARN
    assert answer["state"] == "Active"


def test_list_web_function_revisions_lists_them(s3_endpoint):
    requires("lambda-web", "ListWebFunctionRevisions")
    function = ensure_function(s3_endpoint)
    answer = ok(
        s3_endpoint, "POST", f"/2025-03-07/web-functions/{FUNCTION}/list-revisions", {}
    )
    assert function["revisionId"] in {item["revisionId"] for item in answer["revisions"]}


def test_delete_web_function_revision_removes_it(s3_endpoint):
    requires("lambda-web", "DeleteWebFunctionRevision")
    ensure_code(s3_endpoint)
    ensure_role(s3_endpoint)
    name = DELETE_REVISION_FUNCTION
    status, text = create_function(s3_endpoint, name, "ops-lambda-web-ep-revision-delete")
    assert status == 202 or (status == 409 and "ConflictException" in text), text[:300]
    answer = ok(
        s3_endpoint,
        "POST",
        f"/2025-03-07/web-functions/{name}/revisions",
        revision_config(description="ops delete revision"),
    )
    status, text = call(
        s3_endpoint,
        "DELETE",
        f"/2025-03-07/web-functions/{name}/revisions/{answer['revisionId']}",
    )
    assert status == 204, f"DeleteWebFunctionRevision answered {status}: {text[:300]}"
    status, _text = call(
        s3_endpoint,
        "GET",
        f"/2025-03-07/web-functions/{name}/revisions/{answer['revisionId']}",
    )
    assert status == 404


# --- Endpoints --------------------------------------------------------------


def test_create_web_function_endpoint_answers_the_endpoint(s3_endpoint):
    requires("lambda-web", "CreateWebFunctionEndpoint")
    function = ensure_function(s3_endpoint)
    payload = {
        "endpointName": CREATED_ENDPOINT,
        "endpointType": "HomeRegion",
        "authType": "AWS_IAM",
        "autoDeploymentMode": "Disabled",
        "revisionWeights": [{"revisionId": function["revisionId"], "weight": 100}],
        "description": "ops created endpoint",
    }
    status, text = call(
        s3_endpoint, "PUT", f"/2025-03-07/web-functions/{FUNCTION}/endpoints", payload
    )
    if status == 202:
        answer = json.loads(text)
    elif status == 409 and "ConflictException" in text:
        answer = ok(
            s3_endpoint,
            "GET",
            f"/2025-03-07/web-functions/{FUNCTION}/endpoints/{CREATED_ENDPOINT}",
        )
    else:
        raise AssertionError(f"CreateWebFunctionEndpoint answered {status}: {text[:500]}")
    assert answer["endpointName"] == CREATED_ENDPOINT
    assert answer["domainName"].endswith(f".x3y.lambda-web.{REGION}.on.aws")
    assert answer["revisionWeights"] == payload["revisionWeights"]


def test_get_web_function_endpoint_reads_it(s3_endpoint):
    requires("lambda-web", "GetWebFunctionEndpoint")
    function = ensure_function(s3_endpoint)
    answer = ok(
        s3_endpoint,
        "GET",
        f"/2025-03-07/web-functions/{FUNCTION}/endpoints/{function['endpointName']}",
    )
    assert answer["endpointName"] == ENDPOINT_NAME
    assert answer["functionArn"] == function["arn"]
    assert answer["endpointType"] == "HomeRegion"
    assert answer["state"] == "Active"


def test_update_web_function_endpoint_updates_it(s3_endpoint):
    requires("lambda-web", "UpdateWebFunctionEndpoint")
    function = ensure_function(s3_endpoint)
    payload = {
        "description": "ops updated endpoint",
        "scalingConfig": {"maxEnvironments": 4},
    }
    answer = ok(
        s3_endpoint,
        "PATCH",
        f"/2025-03-07/web-functions/{FUNCTION}/endpoints/{function['endpointName']}",
        payload,
    )
    assert answer["description"] == "ops updated endpoint"
    assert answer["scalingConfig"] == {"maxEnvironments": 4}
    assert answer["state"] == "Active"
    assert answer["updateStatus"] == "InProgress"
    read = ok(
        s3_endpoint,
        "GET",
        f"/2025-03-07/web-functions/{FUNCTION}/endpoints/{function['endpointName']}",
    )
    assert read["description"] == "ops updated endpoint"
    assert read["scalingConfig"] == {"maxEnvironments": 4}


def test_list_web_function_endpoints_lists_them(s3_endpoint):
    requires("lambda-web", "ListWebFunctionEndpoints")
    ensure_function(s3_endpoint)
    answer = ok(
        s3_endpoint, "POST", f"/2025-03-07/web-functions/{FUNCTION}/list-endpoints", {}
    )
    assert ENDPOINT_NAME in {item["endpointName"] for item in answer["endpoints"]}


def test_delete_web_function_endpoint_removes_it(s3_endpoint):
    requires("lambda-web", "DeleteWebFunctionEndpoint")
    name = DELETE_ENDPOINT_FUNCTION
    status, text = create_function(s3_endpoint, name, DELETE_ENDPOINT)
    assert status == 202 or (status == 409 and "ConflictException" in text), text[:300]
    status, text = call(
        s3_endpoint,
        "DELETE",
        f"/2025-03-07/web-functions/{name}/endpoints/{DELETE_ENDPOINT}",
    )
    assert status == 204, f"DeleteWebFunctionEndpoint answered {status}: {text[:300]}"
    status, _text = call(
        s3_endpoint,
        "GET",
        f"/2025-03-07/web-functions/{name}/endpoints/{DELETE_ENDPOINT}",
    )
    assert status == 404


# --- Tags, resource policies and account settings ---------------------------


def test_tag_resource_adds_tags(s3_endpoint):
    requires("lambda-web", "TagResource")
    function = ensure_function(s3_endpoint)
    path = f"/2025-03-07/tags/{function['arn']}"
    status, text = call(s3_endpoint, "POST", path, {"Tags": {"ops": "tagged"}})
    assert status == 204, f"TagResource answered {status}: {text[:300]}"
    answer = ok(s3_endpoint, "GET", path)
    assert answer["Tags"]["ops"] == "tagged"


def test_list_tags_reads_them(s3_endpoint):
    requires("lambda-web", "ListTags")
    function = ensure_function(s3_endpoint)
    path = f"/2025-03-07/tags/{function['arn']}"
    status, text = call(s3_endpoint, "POST", path, {"Tags": {"ops-list": "yes"}})
    assert status == 204, f"TagResource answered {status}: {text[:300]}"
    answer = ok(s3_endpoint, "GET", path)
    assert answer["Tags"]["ops-list"] == "yes"


def test_untag_resource_removes_tags(s3_endpoint):
    requires("lambda-web", "UntagResource")
    function = ensure_function(s3_endpoint)
    path = f"/2025-03-07/tags/{function['arn']}"
    status, text = call(s3_endpoint, "POST", path, {"Tags": {"ops-remove": "yes"}})
    assert status == 204, f"TagResource answered {status}: {text[:300]}"
    status, text = call(s3_endpoint, "DELETE", f"{path}?tagKeys=ops-remove")
    assert status == 204, f"UntagResource answered {status}: {text[:300]}"
    answer = ok(s3_endpoint, "GET", path)
    assert "ops-remove" not in answer["Tags"]


def test_put_resource_policy_answers_the_policy(s3_endpoint):
    requires("lambda-web", "PutResourcePolicy")
    function = ensure_function(s3_endpoint)
    answer = ok(
        s3_endpoint,
        "PUT",
        f"/2025-03-07/resource-policy/{function['arn']}",
        {"Policy": POLICY},
    )
    assert answer["Policy"] == POLICY
    assert len(answer["RevisionId"]) == 36


def test_get_resource_policy_reads_it(s3_endpoint):
    requires("lambda-web", "GetResourcePolicy")
    function = ensure_function(s3_endpoint)
    path = f"/2025-03-07/resource-policy/{function['arn']}"
    ok(s3_endpoint, "PUT", path, {"Policy": POLICY})
    answer = ok(s3_endpoint, "GET", path)
    assert answer["Policy"] == POLICY
    assert answer["RevisionId"]


def test_delete_resource_policy_removes_it(s3_endpoint):
    requires("lambda-web", "DeleteResourcePolicy")
    function = ensure_function(s3_endpoint)
    path = f"/2025-03-07/resource-policy/{function['arn']}"
    ok(s3_endpoint, "PUT", path, {"Policy": POLICY})
    status, text = call(s3_endpoint, "DELETE", path)
    assert status == 204, f"DeleteResourcePolicy answered {status}: {text[:300]}"
    status, _text = call(s3_endpoint, "GET", path)
    assert status == 404


def test_get_web_account_settings_answers_it(s3_endpoint):
    requires("lambda-web", "GetWebAccountSettings")
    ensure_function(s3_endpoint)
    answer = ok(s3_endpoint, "GET", "/2025-03-07/web-account-settings")
    assert answer["accountQuotas"]["maxTotalArmVCpus"] == 200
    assert answer["accountQuotas"]["maxRevisionsPerFunction"] == 50
    assert answer["accountUsage"]["functionCount"] >= 1
