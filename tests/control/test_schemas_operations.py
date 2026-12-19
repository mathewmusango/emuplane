"""EventBridge Schemas on the wire: all 15 advertised operations, REST-JSON.

Signed with the `schemas` credential scope and routed on method + path under
`/v1/registries...` and `/tags/...`. Registries, schemas, versions and tags are
metadata records; nothing is executed. `JSONSchemaDraft4` and `OpenApi3` content
is validated against its specification.
"""

from __future__ import annotations

import json
import secrets

import signed
from conftest import ACCOUNT, requires

REGION = "us-east-1"
JSON_TYPE = {"Content-Type": "application/json"}
RUN = secrets.token_hex(3)

REGISTRY = "ops-schemas-registry"
REGISTRY_DOOMED = "ops-schemas-doomed"
SCHEMA = "ops-schema"
SCHEMA_DOOMED = "ops-schema-doomed"
OPENAPI_SCHEMA = "ops-openapi-schema"

SCHEMA_CONTENT = json.dumps({"type": "object", "properties": {"id": {"type": "string"}}})
OPENAPI_CONTENT = json.dumps(
    {
        "openapi": "3.0.0",
        "info": {"title": "ops schema", "version": "1.0.0"},
        "paths": {},
    }
)


def call(endpoint, method: str, path: str, payload: dict | None = None):
    body = json.dumps(payload or {})
    return signed.request(endpoint, "schemas", ACCOUNT, REGION, method, path, body, JSON_TYPE)


def ok(endpoint, method: str, path: str, payload: dict | None = None) -> dict:
    status, text = call(endpoint, method, path, payload)
    assert status in (200, 201, 204), f"{method} {path} answered {status}: {text[:500]}"
    return json.loads(text) if text.strip() else {}


def registry_path(name: str) -> str:
    return f"/v1/registries/name/{name}"


def schema_path(registry: str, name: str) -> str:
    return f"/v1/registries/name/{registry}/schemas/name/{name}"


def ensure_registry(endpoint, name: str = REGISTRY) -> dict:
    status, text = call(
        endpoint,
        "POST",
        registry_path(name),
        {
            "Description": "ops schemas registry",
            "tags": {"ops": "schemas"},
        },
    )
    assert status in (200, 201, 409), f"CreateRegistry answered {status}: {text[:500]}"
    if status == 409:
        return ok(endpoint, "GET", registry_path(name))
    return json.loads(text)


def ensure_schema(
    endpoint,
    registry: str = REGISTRY,
    name: str = SCHEMA,
    schema_type: str = "JSONSchemaDraft4",
    content: str | None = None,
) -> dict:
    if content is None:
        content = OPENAPI_CONTENT if schema_type == "OpenApi3" else SCHEMA_CONTENT
    status, text = call(
        endpoint,
        "POST",
        schema_path(registry, name),
        {"Content": content, "Type": schema_type, "Description": f"ops schema {name}"},
    )
    assert status in (200, 201, 409), f"CreateSchema answered {status}: {text[:500]}"
    if status == 409:
        return ok(endpoint, "GET", schema_path(registry, name))
    return json.loads(text)


def add_version(endpoint, registry: str = REGISTRY, name: str = SCHEMA) -> dict:
    content = json.dumps({"type": "object", "title": f"ops-{RUN}-{secrets.token_hex(4)}"})
    return ok(
        endpoint,
        "PUT",
        schema_path(registry, name),
        {"Content": content, "Type": "JSONSchemaDraft4"},
    )


# --- Registries -------------------------------------------------------------


def test_create_registry_answers_the_registry(endpoint):
    requires("schemas", "CreateRegistry")
    registry = ensure_registry(endpoint)
    assert registry["RegistryName"] == REGISTRY
    assert registry["RegistryArn"].endswith(f"registry/{REGISTRY}")
    assert registry["tags"].get("ops") == "schemas"


def test_describe_registry_reads_it(endpoint):
    requires("schemas", "DescribeRegistry")
    registry = ensure_registry(endpoint)
    answer = ok(endpoint, "GET", registry_path(REGISTRY))
    assert answer["RegistryName"] == registry["RegistryName"]
    assert answer["RegistryArn"] == registry["RegistryArn"]
    assert isinstance(answer["tags"], dict)


def test_update_registry_sets_description(endpoint):
    requires("schemas", "UpdateRegistry")
    ensure_registry(endpoint)
    answer = ok(
        endpoint,
        "PUT",
        registry_path(REGISTRY),
        {"Description": "ops schemas registry updated"},
    )
    assert answer["RegistryName"] == REGISTRY
    assert answer["Description"] == "ops schemas registry updated"


def test_list_registries_lists_it(endpoint):
    requires("schemas", "ListRegistries")
    ensure_registry(endpoint)
    answer = ok(endpoint, "GET", "/v1/registries?scope=LOCAL")
    assert REGISTRY in {item["RegistryName"] for item in answer["Registries"]}


def test_list_registries_lists_aws_events(endpoint):
    requires("schemas", "ListRegistries")
    answer = ok(endpoint, "GET", "/v1/registries?scope=AWS")
    assert "aws.events" in {item["RegistryName"] for item in answer["Registries"]}


def test_delete_registry_removes_it(endpoint):
    requires("schemas", "DeleteRegistry")
    ensure_registry(endpoint, REGISTRY_DOOMED)
    ok(endpoint, "DELETE", registry_path(REGISTRY_DOOMED))
    status, _text = call(endpoint, "GET", registry_path(REGISTRY_DOOMED))
    assert status == 404


# --- Schemas ----------------------------------------------------------------


def test_create_schema_answers_the_schema(endpoint):
    requires("schemas", "CreateSchema")
    ensure_registry(endpoint)
    schema = ensure_schema(endpoint)
    assert schema["SchemaName"] == SCHEMA
    assert schema["Type"] == "JSONSchemaDraft4"
    assert schema["SchemaArn"].endswith(f"schema/{REGISTRY}/{SCHEMA}")
    assert int(schema["SchemaVersion"]) >= 1


def test_create_openapi_schema_answers_the_schema(endpoint):
    requires("schemas", "CreateSchema")
    ensure_registry(endpoint)
    ensure_schema(endpoint, name=OPENAPI_SCHEMA, schema_type="OpenApi3")
    answer = ok(endpoint, "GET", schema_path(REGISTRY, OPENAPI_SCHEMA))
    assert answer["Type"] == "OpenApi3"
    assert json.loads(answer["Content"])["openapi"].startswith("3.")


def test_create_schema_rejects_invalid_content(endpoint):
    requires("schemas", "CreateSchema")
    ensure_registry(endpoint)
    status, text = call(
        endpoint,
        "POST",
        schema_path(REGISTRY, "ops-schema-invalid"),
        {"Content": "{not json", "Type": "JSONSchemaDraft4"},
    )
    assert status == 400, f"invalid JSON content answered {status}: {text[:300]}"
    assert "Content is not valid JSON" in text
    status, text = call(
        endpoint,
        "POST",
        schema_path(REGISTRY, "ops-schema-openapi-invalid"),
        {
            "Content": json.dumps({"openapi": "3.0.0", "info": {"title": "ops"}}),
            "Type": "OpenApi3",
        },
    )
    assert status == 400, f"invalid OpenApi3 content answered {status}: {text[:300]}"
    assert "missing properties" in text


def test_describe_schema_serves_a_named_version(endpoint):
    requires("schemas", "DescribeSchema")
    ensure_registry(endpoint)
    before = ensure_schema(endpoint)
    named_version = before["SchemaVersion"]
    after = add_version(endpoint)
    assert int(after["SchemaVersion"]) > int(named_version)
    answer = ok(
        endpoint,
        "GET",
        f"{schema_path(REGISTRY, SCHEMA)}?schemaVersion={named_version}",
    )
    assert answer["SchemaVersion"] == named_version
    assert answer["Content"]


def test_update_schema_adds_a_version(endpoint):
    requires("schemas", "UpdateSchema")
    ensure_registry(endpoint)
    before = ensure_schema(endpoint)
    after = add_version(endpoint)
    assert int(after["SchemaVersion"]) > int(before["SchemaVersion"])
    assert after["SchemaName"] == SCHEMA
    assert after["Type"] == "JSONSchemaDraft4"


def test_list_schemas_lists_it(endpoint):
    requires("schemas", "ListSchemas")
    ensure_registry(endpoint)
    ensure_schema(endpoint)
    answer = ok(endpoint, "GET", f"{registry_path(REGISTRY)}/schemas")
    listed = {item["SchemaName"]: item for item in answer["Schemas"]}
    assert SCHEMA in listed
    assert listed[SCHEMA]["VersionCount"] >= 1


def test_list_schema_versions_lists_them(endpoint):
    requires("schemas", "ListSchemaVersions")
    ensure_registry(endpoint)
    ensure_schema(endpoint)
    latest = add_version(endpoint)["SchemaVersion"]
    answer = ok(endpoint, "GET", f"{schema_path(REGISTRY, SCHEMA)}/versions")
    versions = {item["SchemaVersion"]: item for item in answer["SchemaVersions"]}
    assert latest in versions
    assert versions[latest]["Type"] == "JSONSchemaDraft4"


def test_delete_schema_version_removes_it(endpoint):
    requires("schemas", "DeleteSchemaVersion")
    ensure_registry(endpoint)
    ensure_schema(endpoint)
    version = add_version(endpoint)["SchemaVersion"]
    ok(endpoint, "DELETE", f"{schema_path(REGISTRY, SCHEMA)}/version/{version}")
    status, _text = call(
        endpoint,
        "GET",
        f"{schema_path(REGISTRY, SCHEMA)}?schemaVersion={version}",
    )
    assert status == 404
    answer = ok(endpoint, "GET", f"{schema_path(REGISTRY, SCHEMA)}/versions")
    assert version not in {item["SchemaVersion"] for item in answer["SchemaVersions"]}


def test_delete_schema_removes_it(endpoint):
    requires("schemas", "DeleteSchema")
    ensure_registry(endpoint)
    ensure_schema(endpoint, name=SCHEMA_DOOMED)
    ok(endpoint, "DELETE", schema_path(REGISTRY, SCHEMA_DOOMED))
    status, _text = call(endpoint, "GET", schema_path(REGISTRY, SCHEMA_DOOMED))
    assert status == 404


# --- Tags -------------------------------------------------------------------


def test_tag_resource_adds_tags(endpoint):
    requires("schemas", "TagResource")
    registry = ensure_registry(endpoint)
    ok(endpoint, "POST", f"/tags/{registry['RegistryArn']}", {"tags": {"ops": "schemas"}})
    answer = ok(endpoint, "GET", f"/tags/{registry['RegistryArn']}")
    assert answer["tags"]["ops"] == "schemas"


def test_list_tags_for_resource_reads_them(endpoint):
    requires("schemas", "ListTagsForResource")
    registry = ensure_registry(endpoint)
    ok(endpoint, "POST", f"/tags/{registry['RegistryArn']}", {"tags": {"ops-list": "schemas"}})
    answer = ok(endpoint, "GET", f"/tags/{registry['RegistryArn']}")
    assert answer["tags"]["ops-list"] == "schemas"


def test_untag_resource_removes_tags(endpoint):
    requires("schemas", "UntagResource")
    registry = ensure_registry(endpoint)
    ok(endpoint, "POST", f"/tags/{registry['RegistryArn']}", {"tags": {"ops-remove": "schemas"}})
    ok(endpoint, "DELETE", f"/tags/{registry['RegistryArn']}?tagKeys=ops-remove")
    answer = ok(endpoint, "GET", f"/tags/{registry['RegistryArn']}")
    assert "ops-remove" not in answer["tags"]
