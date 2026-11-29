"""Docker Registry v2 at the gateway: the tenant is the first path segment, the credential is the login token.

The client address is `<host>/<account>/<region>/<repository>`, so one name and one
certificate serve every account. The gateway reads those two segments, checks the
account and region exactly as it does for a signed call, and puts the path and host
back into the shape the emulator reads.
"""

from __future__ import annotations

import base64
import http.client
import json

from conftest import ACCOUNT, api

REGION = "us-east-1"
TENANT = f"{ACCOUNT}/{REGION}"
MANIFEST = json.dumps(
    {
        "schemaVersion": 2,
        "mediaType": "application/vnd.docker.distribution.manifest.v2+json",
        "config": {"mediaType": "application/vnd.docker.container.image.v1+json", "size": 1},
        "layers": [],
    }
)


def registry(gateway, method, path, body=b"", host="gateway.test", password=""):
    """One client call, as a Docker client shapes it — one host, tenant in the path."""
    name, _, port = gateway.partition(":")
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    headers = {"Host": host, "Content-Type": "application/json"}
    if password:
        token = base64.b64encode(f"AWS:{password}".encode()).decode()
        headers["Authorization"] = f"Basic {token}"
    connection.request(method, path, body=body, headers=headers)
    response = connection.getresponse()
    payload = response.read()
    returned = dict(response.getheaders())
    connection.close()
    return response.status, returned, payload


def password(control):
    """The token the API issues; `control` has already loaded the control's environment."""
    return control.registry_password(ACCOUNT, REGION)


def login(gateway, control):
    return registry(gateway, "GET", "/v2/", password=password(control))


def console_action(console, operation: str, params: dict) -> dict:
    status, body = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "ecr",
            "operation": operation,
            "params": params,
        },
    )
    assert status == 200, body
    assert body["ok"], body
    return json.loads(body["body"] or "{}")


def ensure_repository(console, name: str) -> None:
    status, body = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "ecr",
            "operation": "create-repository",
            "params": {"repositoryName": name},
        },
    )
    assert status == 200, body
    assert body["ok"] or "AlreadyExists" in (body.get("error") or ""), body


def test_the_tenant_is_the_first_two_path_segments(control):
    assert control.registry_path_target(f"/v2/{ACCOUNT}/{REGION}/team/api/manifests/latest") == (
        ACCOUNT,
        REGION,
        "/v2/team/api/manifests/latest",
    )
    assert control.registry_path_target(f"/v2/{ACCOUNT}/{REGION}/_catalog") == (
        ACCOUNT,
        REGION,
        "/v2/_catalog",
    )
    # Anything else is not a tenant-shaped registry path: the account must be 12 digits.
    assert control.registry_path_target("/v2/team/api/manifests/latest") is None
    assert control.registry_path_target(f"/v2/12345/{REGION}/ops/manifests/latest") is None
    # A second segment that is not a region parses, and the region check refuses it by name.
    assert control.registry_path_target(f"/v2/{ACCOUNT}/team/manifests/latest") == (
        ACCOUNT,
        "team",
        "/v2/manifests/latest",
    )


def test_a_ping_without_a_credential_answers_a_challenge(gateway):
    status, headers, body = registry(gateway, "GET", "/v2/")
    assert status == 401, body
    assert headers["WWW-Authenticate"].startswith("Basic")
    assert json.loads(body)["errors"][0]["code"] == "UNAUTHORIZED"


def test_a_wrong_password_is_refused_at_the_login(gateway):
    """The ping names no tenant, so it judges the password against the accounts here."""
    status, _headers, body = registry(gateway, "GET", "/v2/", password="not-the-token")
    assert status == 401, body


def test_the_login_token_opens_the_registry(gateway, control):
    status, headers, body = login(gateway, control)
    assert status == 200, body
    assert headers.get("Docker-Distribution-API-Version") == "registry/2.0"


def test_a_path_without_a_tenant_is_refused(gateway, control):
    status, _headers, body = registry(
        gateway, "GET", "/v2/team/api/manifests/latest", password=password(control)
    )
    assert status == 400, body
    assert b"/v2/<account>/<region>/" in body


def test_an_unregistered_account_is_refused(gateway, control):
    status, _headers, body = registry(
        gateway,
        "GET",
        f"/v2/999999999999/{REGION}/ops/manifests/latest",
        password=password(control),
    )
    assert status == 403, body


def test_a_region_outside_the_catalogue_is_refused(gateway, control):
    status, _headers, body = registry(
        gateway,
        "GET",
        f"/v2/{ACCOUNT}/mars-north-1/ops/manifests/latest",
        password=password(control),
    )
    assert status == 403, body
    assert b"not enabled" in body


def test_the_tenant_segment_is_the_account_that_gets_the_image(gateway, console, control):
    """One host, two tenants: the path decides where an image lands."""
    ensure_repository(console, "ops-ecr-tenant")
    status, _headers, body = registry(
        gateway,
        "PUT",
        f"/v2/{TENANT}/ops-ecr-tenant/manifests/v1",
        MANIFEST.encode(),
        password=password(control),
    )
    assert status in (200, 201), body
    images = console_action(
        console, "describe-images", {"repositoryName": "ops-ecr-tenant"}
    )["imageDetails"]
    assert "v1" in images[0]["imageTags"]


def test_a_push_is_recorded_by_the_inspector(gateway, console, control):
    login(gateway, control)
    ensure_repository(console, "ops-ecr-traffic")
    registry(
        gateway,
        "PUT",
        f"/v2/{TENANT}/ops-ecr-traffic/manifests/v1",
        MANIFEST.encode(),
        password=password(control),
    )
    status, body = api(console, "GET", "/api/traffic?service=ecr")
    assert status == 200, body
    recorded = [entry for entry in body["entries"] if entry["path"].startswith("/v2/")]
    assert recorded, body["entries"]
    assert recorded[0]["account"] == ACCOUNT
    assert recorded[0]["region"] == REGION
