"""Amplify Gen 3 on the wire: all 83 advertised operations, REST-JSON.

Signed with the `amplifygen3` credential scope and routed on method + path. The
emulator keeps apps, environments, variables, source uploads, deployments,
aliases, access control, identity providers, domains, integrations, network
connectors, backend branches and API keys, tags and git connections in memory.
Source uploads return a presigned PUT URL; the tests that need a deployment to
succeed upload a zip directly through the emulator's upload handler (`handle_upload_put`)
before creating the deployment, since the in-process HTTP stand-in only forwards
API requests. Deletes create their own app/environment/alias/etc.; shared reads
use one stable app and one backend app created on demand.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import time
import uuid
import zipfile
from urllib.parse import urlencode, urlsplit

import signed
from conftest import ACCOUNT, requires

REGION = "us-east-1"
JSON_TYPE = {"Content-Type": "application/json"}
FORM_TYPE = {"Content-Type": "application/x-www-form-urlencoded"}

ROLE = f"arn:aws:iam::{ACCOUNT}:role/ops-amplifygen3-exec"
CONNECTOR_ROLE_NAME = "ops-amplifygen3-connector-role"
CONNECTOR_ROLE_ARN = f"arn:aws:iam::{ACCOUNT}:role/{CONNECTOR_ROLE_NAME}"

MAIN_APP = "ops-amplifygen3-main"
BACKEND_APP = "ops-amplifygen3-backend"

DEFAULT_ENVS = [
    {
        "EnvironmentType": "PRODUCTION",
        "EnvironmentPermissionsConfig": {"ExecutionRoleArn": ROLE},
    },
    {
        "EnvironmentType": "PREVIEW",
        "EnvironmentPermissionsConfig": {
            "ExecutionRoleArn": ROLE,
            "PermissionMode": "SCOPED",
        },
    },
]

_STATE: dict = {}


# ---------------------------------------------------------------------------
# Wire helpers
# ---------------------------------------------------------------------------


def call(endpoint, method: str, path: str, payload: dict | None = None):
    body = json.dumps(payload or {})
    return signed.request(
        endpoint, "amplifygen3", ACCOUNT, REGION, method, path, body, JSON_TYPE
    )


def ok(endpoint, method: str, path: str, payload: dict | None = None, statuses=(200,)) -> dict:
    status, text = call(endpoint, method, path, payload)
    assert status in statuses, f"{method} {path} answered {status}: {text[:500]}"
    return json.loads(text) if text.strip() else {}


def rejected(
    endpoint,
    method: str,
    path: str,
    payload: dict | None = None,
    statuses=(400,),
    contains: str | None = None,
) -> str:
    status, text = call(endpoint, method, path, payload)
    assert status in statuses, f"{method} {path} answered {status}: {text[:500]}"
    if contains is not None:
        assert contains in text, f"{method} {path} answered {text[:500]}"
    return text


def _name(prefix: str) -> str:
    return f"ops-{prefix}-{uuid.uuid4().hex[:6]}"


def _zip(files: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return buf.getvalue()


def create_app(endpoint, name: str | None = None, configs=None, **extra) -> str:
    name = name or _name("app")
    body = {
        "AppName": name,
        "DefaultEnvironmentsConfiguration": DEFAULT_ENVS if configs is None else configs,
    }
    body.update(extra)
    ok(endpoint, "POST", "/apps", body)
    return name


def source_upload(endpoint, data: bytes | None = None, put: bool = False) -> dict:
    payload_bytes = data if data is not None else b""
    digest = base64.b64encode(hashlib.sha256(payload_bytes).digest()).decode()
    answer = ok(
        endpoint,
        "POST",
        "/source-uploads",
        {"ZipUpload": {"Digest": digest}},
    )
    if put:
        from ministack.services import amplifygen3 as emulator  # noqa: PLC0415

        path = urlsplit(answer["ZipUpload"]["UploadUrl"]).path
        status, _headers, body = emulator.handle_upload_put(
            "PUT",
            path,
            {"x-amz-checksum-sha256": digest, "Content-Type": "application/zip"},
            payload_bytes,
        )
        assert status == 200, f"upload PUT answered {status}: {body[:300]!r}"
    return answer


def ensure_main(endpoint) -> dict:
    if "main" not in _STATE:
        name = create_app(endpoint, MAIN_APP)
        upload = source_upload(endpoint, _zip({"index.html": "<html>main</html>"}), put=True)
        dep = ok(
            endpoint,
            "POST",
            f"/apps/{name}/environments/production/deployments",
            {
                "SourceConfig": {
                    "ManualUploadSource": {
                        "SourceUploadId": upload["SourceUploadId"],
                        "SourceType": "PREBUILT_ARTIFACT",
                    }
                }
            },
        )
        env = ok(endpoint, "GET", f"/apps/{name}/environments/production")
        app = ok(endpoint, "GET", f"/apps/{name}")
        _STATE["main"] = {
            "app": name,
            "app_arn": app["AppArn"],
            "env": "production",
            "env_arn": env["EnvironmentArn"],
            "dep": dep["DeploymentId"],
        }
    return _STATE["main"]


def ensure_backend(endpoint) -> dict:
    if "backend" not in _STATE:
        name = create_app(
            endpoint,
            BACKEND_APP,
            Backend={"MigrationsDirectory": "migrations"},
        )
        upload = source_upload(endpoint)
        dep = ok(
            endpoint,
            "POST",
            f"/apps/{name}/environments/production/deployments",
            {
                "SourceConfig": {
                    "ManualUploadSource": {
                        "SourceUploadId": upload["SourceUploadId"],
                        "SourceType": "PREBUILT_ARTIFACT",
                    }
                }
            },
        )
        branch = ok(
            endpoint, "GET", f"/apps/{name}/environments/production/branches"
        )["Branches"][0]
        query = urlencode({"branchArn": branch["BranchArn"]})
        key = ok(endpoint, "GET", f"/branches/api-keys?{query}")["ApiKeys"][0]
        _STATE["backend"] = {
            "app": name,
            "env": "production",
            "branch": branch["BranchName"],
            "branch_arn": branch["BranchArn"],
            "key_id": key["ApiKeyId"],
            "dep": dep["DeploymentId"],
        }
    return _STATE["backend"]


def wait_deployment(endpoint, app: str, env: str, dep_id: str, timeout: float = 15.0):
    deadline = time.time() + timeout
    seen: list[str] = []
    while time.time() < deadline:
        got = ok(
            endpoint,
            "GET",
            f"/apps/{app}/environments/{env}/deployments/{dep_id}",
        )
        seen.append(got["Status"])
        if got["Status"] in ("SUCCEEDED", "FAILED"):
            return got, seen
        time.sleep(0.15)
    raise AssertionError(f"deployment {dep_id} did not finish; saw {seen[-5:]}")


def create_domain(endpoint, app: str, domain: str | None = None) -> tuple[str, dict]:
    domain = domain or f"{uuid.uuid4().hex[:8]}.example.com"
    answer = ok(
        endpoint,
        "POST",
        f"/apps/{app}/domains",
        {"DomainName": domain, "DnsManagementType": "MANUAL"},
        statuses=(201,),
    )
    return domain, answer


def ensure_connector_role(endpoint) -> str:
    if "connector_role" not in _STATE:
        trust = json.dumps(
            {
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Effect": "Allow",
                        "Principal": {"Service": "amplifygen3.amazonaws.com"},
                        "Action": "sts:AssumeRole",
                    }
                ],
            }
        )
        body = urlencode(
            {
                "Action": "CreateRole",
                "Version": "2010-05-08",
                "RoleName": CONNECTOR_ROLE_NAME,
                "AssumeRolePolicyDocument": trust,
            }
        )
        status, text = signed.request(
            endpoint, "iam", ACCOUNT, REGION, "POST", "/", body, FORM_TYPE
        )
        assert status == 200 or "EntityAlreadyExists" in text, (
            f"CreateRole answered {status}: {text[:300]}"
        )
        _STATE["connector_role"] = CONNECTOR_ROLE_ARN
    return _STATE["connector_role"]


def create_connector(endpoint, name: str | None = None) -> tuple[str, dict]:
    role_arn = ensure_connector_role(endpoint)
    name = name or _name("nc")
    body = {
        "NetworkConnectorName": name,
        "SubnetIds": ["subnet-0123456789abcdef0"],
        "SecurityGroupIds": ["sg-0123456789abcdef0"],
        "NetworkConnectorRoleArn": role_arn,
    }
    return name, ok(endpoint, "POST", "/network-connectors", body)


def create_integration(endpoint, name: str | None = None, **extra) -> tuple[str, str]:
    name = name or _name("integ")
    body = {"IntegrationName": name, "IntegrationTypeId": "custom", **extra}
    answer = ok(endpoint, "POST", "/integration-configurations", body)
    return name, answer["IntegrationArn"]


def create_connection(endpoint, integration_arn: str, environment_arn: str) -> dict:
    return ok(
        endpoint,
        "POST",
        "/integration-connections",
        {"IntegrationArn": integration_arn, "EnvironmentArn": environment_arn},
    )


def enable_access(endpoint, app: str, env: str = "production") -> dict:
    return ok(
        endpoint,
        "POST",
        f"/apps/{app}/environments/{env}/access-control",
        {"Scope": "ALL_DEPLOYMENTS", "Rule": {"AnyAuthenticatedUser": {}}},
    )


# ---------------------------------------------------------------------------
# Apps
# ---------------------------------------------------------------------------


def test_create_app(endpoint):
    requires("amplifygen3", "CreateApp")
    name = _name("createapp")
    answer = ok(
        endpoint,
        "POST",
        "/apps",
        {"AppName": name, "DefaultEnvironmentsConfiguration": DEFAULT_ENVS},
    )
    assert answer["AppArn"].endswith(f":app/{name}")


def test_get_app(endpoint):
    requires("amplifygen3", "GetApp")
    main = ensure_main(endpoint)
    answer = ok(endpoint, "GET", f"/apps/{main['app']}")
    assert answer["AppName"] == main["app"]
    assert answer["AppArn"] == main["app_arn"]


def test_update_app(endpoint):
    requires("amplifygen3", "UpdateApp")
    name = create_app(endpoint)
    ok(
        endpoint,
        "PATCH",
        f"/apps/{name}",
        {"Web": {"BuildConfig": {"BuildCommand": "echo built", "OutputDirectory": "dist"}}},
    )
    got = ok(endpoint, "GET", f"/apps/{name}")
    assert got["Web"]["BuildConfig"]["BuildCommand"] == "echo built"


def test_delete_app(endpoint):
    requires("amplifygen3", "DeleteApp")
    name = create_app(endpoint)
    ok(endpoint, "DELETE", f"/apps/{name}")
    rejected(
        endpoint,
        "GET",
        f"/apps/{name}",
        statuses=(404,),
        contains="not found",
    )


def test_list_apps(endpoint):
    requires("amplifygen3", "ListApps")
    main = ensure_main(endpoint)
    answer = ok(endpoint, "GET", "/apps")
    assert main["app"] in {item["AppName"] for item in answer["Apps"]}


def test_accept_fork_pull_request_deployment(endpoint):
    requires("amplifygen3", "AcceptForkPullRequestDeployment")
    main = ensure_main(endpoint)
    answer = ok(
        endpoint,
        "POST",
        f"/apps/{main['app']}/fork-pr-authorizations",
        {
            "EnvironmentName": "production",
            "CommitSha": "0" * 40,
            "PullRequestNumber": "1",
        },
    )
    assert answer["Outcome"] == "ACCEPTED"


def test_resume_backend(endpoint):
    requires("amplifygen3", "ResumeBackend")
    name = create_app(endpoint, Backend={"Database": {}})
    rejected(
        endpoint,
        "POST",
        f"/apps/{name}/backend/resume",
        statuses=(409,),
        contains="PAUSED",
    )


def test_delete_backend_from_app(endpoint):
    requires("amplifygen3", "DeleteBackendFromApp")
    name = create_app(endpoint, Backend={"Database": {}})
    ok(endpoint, "DELETE", f"/apps/{name}/backend")
    assert "Backend" not in ok(endpoint, "GET", f"/apps/{name}")


# ---------------------------------------------------------------------------
# Environments
# ---------------------------------------------------------------------------


def test_create_environment(endpoint):
    requires("amplifygen3", "CreateEnvironment")
    name = create_app(endpoint, configs=[DEFAULT_ENVS[0]])
    answer = ok(
        endpoint,
        "POST",
        f"/apps/{name}/environments",
        {"EnvironmentName": "staging", "EnvironmentRoleArn": ROLE},
    )
    assert answer["EnvironmentArn"].endswith("/environment/staging")


def test_get_environment(endpoint):
    requires("amplifygen3", "GetEnvironment")
    main = ensure_main(endpoint)
    answer = ok(
        endpoint, "GET", f"/apps/{main['app']}/environments/production"
    )
    assert answer["EnvironmentName"] == "production"
    assert answer["Type"] == "PRODUCTION"
    assert answer["EnvironmentRoleArn"] == ROLE


def test_update_environment(endpoint):
    requires("amplifygen3", "UpdateEnvironment")
    name = create_app(endpoint)
    ok(
        endpoint,
        "PATCH",
        f"/apps/{name}/environments/production",
        {"Web": {"SkewProtectionConfig": {"Status": "DISABLED"}}},
    )
    got = ok(endpoint, "GET", f"/apps/{name}/environments/production")
    assert got["Web"]["SkewProtectionConfig"]["Status"] == "DISABLED"


def test_delete_environment(endpoint):
    requires("amplifygen3", "DeleteEnvironment")
    name = create_app(endpoint, configs=[DEFAULT_ENVS[0]])
    ok(
        endpoint,
        "POST",
        f"/apps/{name}/environments",
        {"EnvironmentName": "staging", "EnvironmentRoleArn": ROLE},
    )
    ok(endpoint, "DELETE", f"/apps/{name}/environments/staging")
    rejected(
        endpoint,
        "GET",
        f"/apps/{name}/environments/staging",
        statuses=(404,),
        contains="not found",
    )


def test_list_environments(endpoint):
    requires("amplifygen3", "ListEnvironments")
    main = ensure_main(endpoint)
    answer = ok(endpoint, "GET", f"/apps/{main['app']}/environments")
    names = {item["EnvironmentName"] for item in answer["Environments"]}
    assert {"preview", "production"} <= names


# ---------------------------------------------------------------------------
# Environment variables
# ---------------------------------------------------------------------------


def test_put_environment_variables(endpoint):
    requires("amplifygen3", "PutEnvironmentVariables")
    name = create_app(endpoint)
    ok(
        endpoint,
        "PUT",
        f"/apps/{name}/environments/production/environment-variables",
        {
            "EnvironmentVariables": [
                {"Key": "PLAIN", "Value": "v1", "Type": "PLAINTEXT", "Scope": "ALL"},
                {"Key": "SECRET", "Value": "s3cr3t", "Type": "SENSITIVE", "Scope": "BACKEND"},
            ]
        },
    )
    listed = ok(
        endpoint, "GET", f"/apps/{name}/environments/production/environment-variables"
    )["EnvironmentVariables"]
    by_key = {item["Key"]: item for item in listed}
    assert by_key["PLAIN"]["Value"] == "v1"
    assert "Value" not in by_key["SECRET"]


def test_delete_environment_variables(endpoint):
    requires("amplifygen3", "DeleteEnvironmentVariables")
    name = create_app(endpoint)
    ok(
        endpoint,
        "PUT",
        f"/apps/{name}/environments/production/environment-variables",
        {"EnvironmentVariables": [{"Key": "DOOMED", "Value": "x", "Type": "PLAINTEXT"}]},
    )
    ok(
        endpoint,
        "DELETE",
        f"/apps/{name}/environments/production/environment-variables?keys=DOOMED",
    )
    listed = ok(
        endpoint, "GET", f"/apps/{name}/environments/production/environment-variables"
    )["EnvironmentVariables"]
    assert "DOOMED" not in {item["Key"] for item in listed}


def test_list_environment_variables(endpoint):
    requires("amplifygen3", "ListEnvironmentVariables")
    name = create_app(endpoint)
    ok(
        endpoint,
        "PUT",
        f"/apps/{name}/environments/production/environment-variables",
        {"EnvironmentVariables": [{"Key": "LISTED", "Value": "yes", "Type": "PLAINTEXT"}]},
    )
    listed = ok(
        endpoint, "GET", f"/apps/{name}/environments/production/environment-variables"
    )["EnvironmentVariables"]
    assert "LISTED" in {item["Key"] for item in listed}


# ---------------------------------------------------------------------------
# Source uploads
# ---------------------------------------------------------------------------


def test_create_source_upload(endpoint):
    requires("amplifygen3", "CreateSourceUpload")
    answer = source_upload(endpoint)
    assert answer["SourceUploadId"]
    assert "/_aws/amplifygen3-upload/" in answer["ZipUpload"]["UploadUrl"]


def test_get_source_upload(endpoint):
    requires("amplifygen3", "GetSourceUpload")
    upload = source_upload(endpoint)
    answer = ok(endpoint, "GET", f"/source-uploads/{upload['SourceUploadId']}")
    assert answer["SourceUploadId"] == upload["SourceUploadId"]
    assert answer["SizeInBytes"] == 0


def test_delete_source_upload(endpoint):
    requires("amplifygen3", "DeleteSourceUpload")
    upload = source_upload(endpoint)
    ok(
        endpoint,
        "DELETE",
        f"/source-uploads/{upload['SourceUploadId']}",
        statuses=(204,),
    )
    rejected(
        endpoint,
        "GET",
        f"/source-uploads/{upload['SourceUploadId']}",
        statuses=(404,),
        contains="SourceUpload not found",
    )


def test_list_source_uploads(endpoint):
    requires("amplifygen3", "ListSourceUploads")
    upload = source_upload(endpoint)
    answer = ok(endpoint, "GET", "/source-uploads")
    assert upload["SourceUploadId"] in {
        item["SourceUploadId"] for item in answer["SourceUploads"]
    }


# ---------------------------------------------------------------------------
# Deployments and cache
# ---------------------------------------------------------------------------


def test_create_deployment(endpoint):
    requires("amplifygen3", "CreateDeployment")
    name = create_app(endpoint)
    upload = source_upload(
        endpoint, _zip({"index.html": "<html>v1</html>"}), put=True
    )
    answer = ok(
        endpoint,
        "POST",
        f"/apps/{name}/environments/production/deployments",
        {
            "SourceConfig": {
                "ManualUploadSource": {
                    "SourceUploadId": upload["SourceUploadId"],
                    "SourceType": "PREBUILT_ARTIFACT",
                }
            },
            "Description": "first",
        },
    )
    assert answer["Status"] == "QUEUED"
    assert len(answer["DeploymentId"]) == 10
    done, seen = wait_deployment(endpoint, name, "production", answer["DeploymentId"])
    assert done["Status"] == "SUCCEEDED"
    assert "IN_PROGRESS" in seen
    assert done["Steps"]["Build"]["Status"] == "SUCCEEDED"
    assert done["Steps"]["Deploy"]["Status"] == "SUCCEEDED"


def test_get_deployment(endpoint):
    requires("amplifygen3", "GetDeployment")
    main = ensure_main(endpoint)
    answer = ok(
        endpoint,
        "GET",
        f"/apps/{main['app']}/environments/production/deployments/{main['dep']}",
    )
    assert answer["DeploymentId"] == main["dep"]
    assert answer["EnvironmentName"] == "production"
    assert set(answer["Steps"]) == {"Build", "Deploy"}


def test_delete_deployment(endpoint):
    requires("amplifygen3", "DeleteDeployment")
    name = create_app(endpoint)
    upload = source_upload(endpoint)
    dep = ok(
        endpoint,
        "POST",
        f"/apps/{name}/environments/production/deployments",
        {
            "SourceConfig": {
                "ManualUploadSource": {
                    "SourceUploadId": upload["SourceUploadId"],
                    "SourceType": "PREBUILT_ARTIFACT",
                }
            }
        },
    )["DeploymentId"]
    ok(endpoint, "DELETE", f"/apps/{name}/environments/production/deployments/{dep}")
    rejected(
        endpoint,
        "GET",
        f"/apps/{name}/environments/production/deployments/{dep}",
        statuses=(404,),
        contains="not found",
    )


def test_list_deployments_for_app(endpoint):
    requires("amplifygen3", "ListDeploymentsForApp")
    main = ensure_main(endpoint)
    answer = ok(endpoint, "GET", f"/apps/{main['app']}/deployments")
    assert main["dep"] in {item["DeploymentId"] for item in answer["Deployments"]}


def test_list_deployments_for_environment(endpoint):
    requires("amplifygen3", "ListDeploymentsForEnvironment")
    main = ensure_main(endpoint)
    answer = ok(
        endpoint,
        "GET",
        f"/apps/{main['app']}/environments/production/deployments",
    )
    assert main["dep"] in {item["DeploymentId"] for item in answer["Deployments"]}


def test_reset_cache(endpoint):
    requires("amplifygen3", "ResetCache")
    main = ensure_main(endpoint)
    ok(
        endpoint,
        "POST",
        "/runtime/reset-cache",
        {
            "AppName": main["app"],
            "EnvironmentName": "production",
            "DeploymentId": main["dep"],
        },
        statuses=(202,),
    )


def test_start_cache_revalidation(endpoint):
    requires("amplifygen3", "StartCacheRevalidation")
    main = ensure_main(endpoint)
    ok(
        endpoint,
        "POST",
        "/runtime/start-cache-revalidation",
        {
            "AppName": main["app"],
            "EnvironmentName": "production",
            "DeploymentId": main["dep"],
        },
        statuses=(202,),
    )


# ---------------------------------------------------------------------------
# Aliases
# ---------------------------------------------------------------------------


def test_get_alias(endpoint):
    requires("amplifygen3", "GetAlias")
    main = ensure_main(endpoint)
    answer = ok(
        endpoint,
        "GET",
        f"/apps/{main['app']}/environments/production/aliases/production",
    )
    assert answer["AliasName"] == "production"
    assert answer["Type"] == "ENVIRONMENT"


def test_list_aliases(endpoint):
    requires("amplifygen3", "ListAliases")
    main = ensure_main(endpoint)
    answer = ok(
        endpoint,
        "GET",
        f"/apps/{main['app']}/environments/production/aliases",
    )
    assert "production" in {item["AliasName"] for item in answer["Aliases"]}


def test_update_alias_routing(endpoint):
    requires("amplifygen3", "UpdateAliasRouting")
    main = ensure_main(endpoint)
    ok(
        endpoint,
        "PATCH",
        f"/apps/{main['app']}/environments/production/aliases/production",
        {"RoutingConfig": [{"DeploymentId": main["dep"], "Weight": 100}]},
    )
    alias = ok(
        endpoint,
        "GET",
        f"/apps/{main['app']}/environments/production/aliases/production",
    )
    assert alias["RoutingConfig"][0]["DeploymentId"] == main["dep"]


def test_delete_alias(endpoint):
    requires("amplifygen3", "DeleteAlias")
    name = create_app(endpoint)
    upload = source_upload(endpoint)
    ok(
        endpoint,
        "POST",
        f"/apps/{name}/environments/production/deployments",
        {
            "SourceConfig": {
                "ManualUploadSource": {
                    "SourceUploadId": upload["SourceUploadId"],
                    "SourceType": "PREBUILT_ARTIFACT",
                }
            }
        },
    )
    ok(endpoint, "DELETE", f"/apps/{name}/environments/production/aliases/production")
    rejected(
        endpoint,
        "GET",
        f"/apps/{name}/environments/production/aliases/production",
        statuses=(404,),
        contains="Alias 'production' not found",
    )


def test_cancel_gradual_rollout(endpoint):
    requires("amplifygen3", "CancelGradualRollout")
    main = ensure_main(endpoint)
    rejected(
        endpoint,
        "POST",
        f"/apps/{main['app']}/environments/production/aliases/production/rollout/cancel",
        statuses=(400,),
        contains="no active gradual rollout",
    )


# ---------------------------------------------------------------------------
# Access control and identity provider
# ---------------------------------------------------------------------------


def test_enable_access_control(endpoint):
    requires("amplifygen3", "EnableAccessControl")
    name = create_app(endpoint)
    answer = enable_access(endpoint, name)
    assert answer["Status"] == "ENABLING"


def test_get_access_control(endpoint):
    requires("amplifygen3", "GetAccessControl")
    name = create_app(endpoint)
    enable_access(endpoint, name)
    time.sleep(0.3)
    answer = ok(
        endpoint,
        "GET",
        f"/apps/{name}/environments/production/access-control",
    )
    assert answer["ProviderType"] == "IAM_IDENTITY_CENTER"
    assert answer["Scope"] == "ALL_DEPLOYMENTS"
    assert answer["Status"] == "ENABLED"


def test_update_access_control(endpoint):
    requires("amplifygen3", "UpdateAccessControl")
    name = create_app(endpoint)
    enable_access(endpoint, name)
    answer = ok(
        endpoint,
        "PATCH",
        f"/apps/{name}/environments/production/access-control",
        {"Scope": "ALL_DEPLOYMENTS", "Rule": {"AnyAuthenticatedUser": {}}},
    )
    assert answer["Status"] == "UPDATING"


def test_disable_access_control(endpoint):
    requires("amplifygen3", "DisableAccessControl")
    name = create_app(endpoint)
    enable_access(endpoint, name)
    time.sleep(0.3)
    ok(endpoint, "DELETE", f"/apps/{name}/environments/production/access-control")
    rejected(
        endpoint,
        "GET",
        f"/apps/{name}/environments/production/access-control",
        statuses=(404,),
        contains="not enabled",
    )


def test_list_access_controls(endpoint):
    requires("amplifygen3", "ListAccessControls")
    name = create_app(endpoint)
    enable_access(endpoint, name)
    answer = ok(endpoint, "GET", f"/apps/{name}/access-controls")
    assert "production" in {
        item["EnvironmentName"] for item in answer["AccessControls"]
    }


def test_put_identity_provider_config(endpoint):
    requires("amplifygen3", "PutIdentityProviderConfig")
    name = create_app(endpoint)
    rejected(
        endpoint,
        "PUT",
        f"/apps/{name}/identity-provider-config",
        {
            "IdentityProviderName": "oidc",
            "IdentityProviderConfig": {
                "Oidc": {
                    "ClientId": "c",
                    "ClientSecret": "s",
                    "IssuerUrl": "https://issuer.example.com",
                }
            },
        },
        statuses=(400,),
        contains="Amplify Basic plan does not support access control",
    )


def test_get_identity_provider_config(endpoint):
    requires("amplifygen3", "GetIdentityProviderConfig")
    name = create_app(endpoint)
    enable_access(endpoint, name)
    answer = ok(endpoint, "GET", f"/apps/{name}/identity-provider-config")
    assert answer["IdentityProviderName"] == f"{name}-Team-IdentityProvider"


def test_rotate_identity_provider_secret(endpoint):
    requires("amplifygen3", "RotateIdentityProviderSecret")
    name = create_app(endpoint)
    enable_access(endpoint, name)
    rejected(
        endpoint,
        "PATCH",
        f"/apps/{name}/identity-provider-config/secret",
        {"ClientSecret": "new-secret"},
        statuses=(400,),
        contains="Cannot rotate secret for an IDC identity provider",
    )


def test_delete_identity_provider_config(endpoint):
    requires("amplifygen3", "DeleteIdentityProviderConfig")
    name = create_app(endpoint)
    enable_access(endpoint, name)
    time.sleep(0.3)
    ok(endpoint, "DELETE", f"/apps/{name}/environments/production/access-control")
    ok(endpoint, "DELETE", f"/apps/{name}/identity-provider-config")
    rejected(
        endpoint,
        "GET",
        f"/apps/{name}/identity-provider-config",
        statuses=(404,),
        contains="No identity provider configured",
    )


# ---------------------------------------------------------------------------
# Domains
# ---------------------------------------------------------------------------


def test_create_domain_association(endpoint):
    requires("amplifygen3", "CreateDomainAssociation")
    name = create_app(endpoint)
    domain, answer = create_domain(endpoint, name)
    assert answer["DomainStatus"] == "CREATING"
    assert answer["DomainAssociationArn"].endswith(f"/domain/{domain}")


def test_get_domain_association(endpoint):
    requires("amplifygen3", "GetDomainAssociation")
    name = create_app(endpoint)
    domain, _ = create_domain(endpoint, name)
    answer = ok(endpoint, "GET", f"/apps/{name}/domains/{domain}")
    assert answer["DomainName"] == domain


def test_update_domain_association(endpoint):
    requires("amplifygen3", "UpdateDomainAssociation")
    name = create_app(endpoint)
    domain, _ = create_domain(endpoint, name)
    answer = ok(
        endpoint,
        "PATCH",
        f"/apps/{name}/domains/{domain}",
        {"Routing": {"redirect": {"TargetUrl": f"https://{domain}", "StatusCode": "HTTP_301"}}},
        statuses=(202,),
    )
    assert answer["DomainStatus"] == "UPDATING"


def test_delete_domain_association(endpoint):
    requires("amplifygen3", "DeleteDomainAssociation")
    name = create_app(endpoint)
    domain, _ = create_domain(endpoint, name)
    answer = ok(
        endpoint,
        "DELETE",
        f"/apps/{name}/domains/{domain}",
        statuses=(202,),
    )
    assert answer["DomainStatus"] == "DELETING"
    rejected(
        endpoint,
        "GET",
        f"/apps/{name}/domains/{domain}",
        statuses=(404,),
        contains="not found",
    )


def test_get_domain_connect_url(endpoint):
    requires("amplifygen3", "GetDomainConnectUrl")
    main = ensure_main(endpoint)
    rejected(
        endpoint,
        "GET",
        f"/apps/{main['app']}/domains/ops.example.com/domain-connect",
        statuses=(400,),
        contains="Callback URL is not an approved origin",
    )


def test_list_domain_associations_for_app(endpoint):
    requires("amplifygen3", "ListDomainAssociationsForApp")
    name = create_app(endpoint)
    domain, _ = create_domain(endpoint, name)
    answer = ok(endpoint, "GET", f"/apps/{name}/domains")
    assert domain in {
        item["DomainName"] for item in answer["DomainAssociations"]
    }


def test_list_domain_associations_for_account(endpoint):
    requires("amplifygen3", "ListDomainAssociationsForAccount")
    name = create_app(endpoint)
    domain, _ = create_domain(endpoint, name)
    answer = ok(endpoint, "GET", "/domains")
    assert domain in {
        item["DomainName"] for item in answer["DomainAssociations"]
    }


# ---------------------------------------------------------------------------
# Integrations
# ---------------------------------------------------------------------------


def test_list_integration_types(endpoint):
    requires("amplifygen3", "ListIntegrationTypes")
    answer = ok(endpoint, "GET", "/integration-types")
    ids = [item["Id"] for item in answer["IntegrationTypes"]]
    assert {"aws:s3:bucket", "aws:dsql:cluster", "aws:bedrock:model", "custom"} <= set(ids)


def test_create_integration_configuration(endpoint):
    requires("amplifygen3", "CreateIntegrationConfiguration")
    name, arn = create_integration(
        endpoint,
        ResourceConfiguration={"S3": {"BucketArn": "arn:aws:s3:::ops-bucket"}},
        EnvironmentVariables=[{"Key": "BUCKET_NAME", "KeyOverride": "MY_BUCKET", "Type": "PLAINTEXT"}],
    )
    assert arn.endswith(f":integration-configuration/{name}")


def test_get_integration_configuration(endpoint):
    requires("amplifygen3", "GetIntegrationConfiguration")
    name, _ = create_integration(endpoint)
    answer = ok(endpoint, "GET", f"/integration-configurations/{name}")
    assert answer["IntegrationName"] == name
    assert answer["IntegrationTypeId"] == "custom"


def test_update_integration_configuration(endpoint):
    requires("amplifygen3", "UpdateIntegrationConfiguration")
    name, _ = create_integration(
        endpoint,
        EnvironmentVariables=[{"Key": "FOO", "Value": "one", "Type": "PLAINTEXT"}],
    )
    ok(
        endpoint,
        "PATCH",
        f"/integration-configurations/{name}",
        {"EnvironmentVariables": [{"Key": "FOO", "Value": "two", "Type": "PLAINTEXT"}]},
    )
    got = ok(endpoint, "GET", f"/integration-configurations/{name}")
    by_key = {item["Key"]: item for item in got["EnvironmentVariables"]}
    assert by_key["FOO"]["Value"] == "two"


def test_delete_integration_configuration(endpoint):
    requires("amplifygen3", "DeleteIntegrationConfiguration")
    name, _ = create_integration(endpoint)
    ok(endpoint, "DELETE", f"/integration-configurations/{name}")
    rejected(
        endpoint,
        "GET",
        f"/integration-configurations/{name}",
        statuses=(404,),
        contains="not found",
    )


def test_create_integration_connection(endpoint):
    requires("amplifygen3", "CreateIntegrationConnection")
    main = ensure_main(endpoint)
    name, arn = create_integration(endpoint)
    answer = create_connection(endpoint, arn, main["env_arn"])
    assert answer["ConnectionId"]
    assert answer["IntegrationName"] == name


def test_get_integration_connection(endpoint):
    requires("amplifygen3", "GetIntegrationConnection")
    main = ensure_main(endpoint)
    _, arn = create_integration(endpoint)
    cid = create_connection(endpoint, arn, main["env_arn"])["ConnectionId"]
    answer = ok(endpoint, "GET", f"/integration-connections/{cid}")
    assert answer["ConnectionId"] == cid
    assert answer["IntegrationArn"] == arn


def test_list_integration_connections(endpoint):
    requires("amplifygen3", "ListIntegrationConnections")
    main = ensure_main(endpoint)
    _, arn = create_integration(endpoint)
    cid = create_connection(endpoint, arn, main["env_arn"])["ConnectionId"]
    query = urlencode({"integrationArn": arn})
    answer = ok(endpoint, "GET", f"/integration-connections?{query}")
    assert cid in {item["ConnectionId"] for item in answer["IntegrationConnections"]}


def test_delete_integration_connection(endpoint):
    requires("amplifygen3", "DeleteIntegrationConnection")
    main = ensure_main(endpoint)
    _, arn = create_integration(endpoint)
    cid = create_connection(endpoint, arn, main["env_arn"])["ConnectionId"]
    ok(endpoint, "DELETE", f"/integration-connections/{cid}")
    rejected(
        endpoint,
        "GET",
        f"/integration-connections/{cid}",
        statuses=(404,),
        contains="not found",
    )


def test_list_integration_configurations(endpoint):
    requires("amplifygen3", "ListIntegrationConfigurations")
    name, _ = create_integration(endpoint)
    answer = ok(endpoint, "GET", "/integration-configurations")
    assert name in {item["IntegrationName"] for item in answer["IntegrationConfigurations"]}


# ---------------------------------------------------------------------------
# Network connectors
# ---------------------------------------------------------------------------


def test_create_network_connector(endpoint):
    requires("amplifygen3", "CreateNetworkConnector")
    _name_value, answer = create_connector(endpoint)
    assert answer["Status"] == "CREATING"


def test_get_network_connector(endpoint):
    requires("amplifygen3", "GetNetworkConnector")
    name, _ = create_connector(endpoint)
    answer = ok(endpoint, "GET", f"/network-connectors/{name}")
    assert answer["NetworkConnectorName"] == name
    assert answer["NetworkConnectorArn"].endswith(f":network-connector/{name}")


def test_update_network_connector(endpoint):
    requires("amplifygen3", "UpdateNetworkConnector")
    name, _ = create_connector(endpoint)
    answer = ok(
        endpoint,
        "PATCH",
        f"/network-connectors/{name}",
        {"SubnetIds": ["subnet-0aaaaaaaaaaaaaaaa"]},
    )
    assert answer["Status"] == "UPDATING"
    got = ok(endpoint, "GET", f"/network-connectors/{name}")
    assert got["SubnetIds"] == ["subnet-0aaaaaaaaaaaaaaaa"]


def test_delete_network_connector(endpoint):
    requires("amplifygen3", "DeleteNetworkConnector")
    name, _ = create_connector(endpoint)
    answer = ok(endpoint, "DELETE", f"/network-connectors/{name}")
    assert answer["Status"] == "DELETING"
    rejected(
        endpoint,
        "GET",
        f"/network-connectors/{name}",
        statuses=(404,),
        contains="not found",
    )


def test_list_network_connectors(endpoint):
    requires("amplifygen3", "ListNetworkConnectors")
    name, _ = create_connector(endpoint)
    answer = ok(endpoint, "GET", "/network-connectors")
    assert name in {item["NetworkConnectorName"] for item in answer["NetworkConnectors"]}


def test_get_environments_for_network_connector(endpoint):
    requires("amplifygen3", "GetEnvironmentsForNetworkConnector")
    name, _ = create_connector(endpoint)
    connector_arn = ok(endpoint, "GET", f"/network-connectors/{name}")["NetworkConnectorArn"]
    app = create_app(
        endpoint,
        configs=[
            {
                "EnvironmentType": "PRODUCTION",
                "EnvironmentNetworkConfig": {"BuildNetworkConnectorArn": connector_arn},
            }
        ],
    )
    answer = ok(endpoint, "GET", f"/network-connectors/{name}/environments")
    refs = answer["ConnectorReferences"]
    assert any(
        item["AppName"] == app
        and item["EnvironmentName"] == "production"
        and item["ConnectionTypes"] == ["BUILD"]
        for item in refs
    )


# ---------------------------------------------------------------------------
# Backend branches, API keys and restore
# ---------------------------------------------------------------------------


def test_get_branch(endpoint):
    requires("amplifygen3", "GetBranch")
    backend = ensure_backend(endpoint)
    answer = ok(
        endpoint,
        "GET",
        f"/apps/{backend['app']}/environments/{backend['env']}/branches/{backend['branch']}",
    )
    assert answer["BranchName"] == backend["branch"]
    assert answer["Backend"]["DatabaseConnection"]["Username"] == "amplify_admin"


def test_list_branches(endpoint):
    requires("amplifygen3", "ListBranches")
    backend = ensure_backend(endpoint)
    answer = ok(
        endpoint,
        "GET",
        f"/apps/{backend['app']}/environments/{backend['env']}/branches",
    )
    assert backend["branch"] in {
        item["BranchName"] for item in answer["Branches"]
    }


def test_delete_branch(endpoint):
    requires("amplifygen3", "DeleteBranch")
    name = create_app(endpoint, Backend={"Database": {}})
    upload = source_upload(endpoint)
    ok(
        endpoint,
        "POST",
        f"/apps/{name}/environments/production/deployments",
        {
            "SourceConfig": {
                "ManualUploadSource": {
                    "SourceUploadId": upload["SourceUploadId"],
                    "SourceType": "PREBUILT_ARTIFACT",
                }
            }
        },
    )
    branch = ok(
        endpoint, "GET", f"/apps/{name}/environments/production/branches"
    )["Branches"][0]["BranchName"]
    ok(endpoint, "DELETE", f"/apps/{name}/environments/production/branches/{branch}")
    rejected(
        endpoint,
        "GET",
        f"/apps/{name}/environments/production/branches/{branch}",
        statuses=(404,),
        contains="branch does not exist",
    )


def test_get_api_key(endpoint):
    requires("amplifygen3", "GetApiKey")
    backend = ensure_backend(endpoint)
    query = urlencode({"branchArn": backend["branch_arn"]})
    answer = ok(
        endpoint,
        "GET",
        f"/branches/api-keys/{backend['key_id']}?{query}",
    )
    assert answer["ApiKeyId"] == backend["key_id"]
    assert answer["ApiKey"].count(".") == 2


def test_list_api_keys(endpoint):
    requires("amplifygen3", "ListApiKeys")
    backend = ensure_backend(endpoint)
    query = urlencode({"branchArn": backend["branch_arn"]})
    answer = ok(endpoint, "GET", f"/branches/api-keys?{query}")
    assert backend["key_id"] in {
        item["ApiKeyId"] for item in answer["ApiKeys"]
    }


def test_revoke_api_key(endpoint):
    requires("amplifygen3", "RevokeApiKey")
    backend = ensure_backend(endpoint)
    query = urlencode({"branchArn": backend["branch_arn"]})
    answer = ok(
        endpoint,
        "POST",
        f"/branches/api-keys/{backend['key_id']}/revoke?{query}",
    )
    assert answer["ApiKeyId"] == backend["key_id"]
    assert answer["Status"] == "INACTIVE"


def test_get_restore_window(endpoint):
    requires("amplifygen3", "GetRestoreWindow")
    backend = ensure_backend(endpoint)
    query = urlencode({"branchArn": backend["branch_arn"]})
    rejected(
        endpoint,
        "GET",
        f"/branches/restore-window?{query}",
        statuses=(400,),
        contains="does not support point-in-time restore",
    )


def test_restore_branch(endpoint):
    requires("amplifygen3", "RestoreBranch")
    backend = ensure_backend(endpoint)
    rejected(
        endpoint,
        "POST",
        "/branches/restore",
        {"BranchArn": backend["branch_arn"], "RestoreToTime": 1700000000},
        statuses=(400,),
        contains="does not support point-in-time restore",
    )


# ---------------------------------------------------------------------------
# Tags
# ---------------------------------------------------------------------------


def test_tag_resource(endpoint):
    requires("amplifygen3", "TagResource")
    main = ensure_main(endpoint)
    ok(
        endpoint,
        "POST",
        f"/tags/{main['app_arn']}",
        {"Tags": {"ops-tag": "on"}},
    )
    tags = ok(endpoint, "GET", f"/tags/{main['app_arn']}")["Tags"]
    assert tags["ops-tag"] == "on"


def test_untag_resource(endpoint):
    requires("amplifygen3", "UntagResource")
    main = ensure_main(endpoint)
    ok(
        endpoint,
        "POST",
        f"/tags/{main['app_arn']}",
        {"Tags": {"ops-untag": "yes"}},
    )
    ok(endpoint, "DELETE", f"/tags/{main['app_arn']}?tagKeys=ops-untag")
    tags = ok(endpoint, "GET", f"/tags/{main['app_arn']}")["Tags"]
    assert "ops-untag" not in tags


def test_list_tags_for_resource(endpoint):
    requires("amplifygen3", "ListTagsForResource")
    main = ensure_main(endpoint)
    ok(
        endpoint,
        "POST",
        f"/tags/{main['app_arn']}",
        {"Tags": {"ops-listed": "yes"}},
    )
    answer = ok(endpoint, "GET", f"/tags/{main['app_arn']}")
    assert answer["Tags"]["ops-listed"] == "yes"


# ---------------------------------------------------------------------------
# Git connections and plan violations
# ---------------------------------------------------------------------------


def test_list_git_connections(endpoint):
    requires("amplifygen3", "ListGitConnections")
    answer = ok(endpoint, "GET", "/git-connections/connections")
    assert answer["GitConnections"] == []


def test_delete_git_connection(endpoint):
    requires("amplifygen3", "DeleteGitConnection")
    ok(
        endpoint,
        "DELETE",
        "/git-connections/connections?provider=GITHUB&owner=nope",
        statuses=(204,),
    )


def test_start_authorization_flow(endpoint):
    requires("amplifygen3", "StartAuthorizationFlow")
    rejected(
        endpoint,
        "POST",
        "/git-connections/authorization/start",
        {"Provider": "GITHUB", "RedirectUrl": "https://example.com/cb"},
        statuses=(400,),
        contains="redirectUrl is not in the allowed origins list",
    )


def test_list_repositories(endpoint):
    requires("amplifygen3", "ListRepositories")
    rejected(
        endpoint,
        "GET",
        "/git-connections/repositories?provider=GITHUB&owner=nope",
        statuses=(409,),
        contains="connection to your GitHub account is disconnected",
    )


def test_list_git_branches(endpoint):
    requires("amplifygen3", "ListGitBranches")
    rejected(
        endpoint,
        "GET",
        "/git-connections/git-branches?provider=GITHUB&owner=nope&repository=repo",
        statuses=(409,),
        contains="disconnected",
    )


def test_get_file(endpoint):
    requires("amplifygen3", "GetFile")
    rejected(
        endpoint,
        "GET",
        "/git-connections/file?provider=GITHUB&owner=nope&repository=repo&branch=main&path=README.md",
        statuses=(409,),
        contains="disconnected",
    )


def test_get_folder(endpoint):
    requires("amplifygen3", "GetFolder")
    rejected(
        endpoint,
        "GET",
        "/git-connections/folder?provider=GITHUB&owner=nope&repository=repo&branch=main&path=/",
        statuses=(409,),
        contains="disconnected",
    )


def test_list_plan_violations(endpoint):
    requires("amplifygen3", "ListPlanViolations")
    answer = ok(endpoint, "GET", "/violations")
    assert answer["Violations"] == []
