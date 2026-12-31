"""The KMS console actions: /api/exec on one side, the signed TrentService wire on the other.

Every console action is exercised once: keys, aliases, tags, policies, rotation,
imported material and grants are driven through the console and read back over the
signed JSON wire, and the reverse reads hold too. Keys without a unique name are
found by description so a second sweep reuses the key the first one made; destructive
cases mint their own keys and aliases.
"""

from __future__ import annotations

import base64
import json
import os
import uuid

import signed
from conftest import ACCOUNT, api
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

REGION = "us-east-1"
TARGET = "TrentService."
HEADERS = {"Content-Type": "application/x-amz-json-1.1"}


def wire(endpoint, action, region=REGION, **params):
    headers = dict(HEADERS, **{"X-Amz-Target": TARGET + action})
    return signed.request(
        endpoint, "kms", ACCOUNT, region, "POST", "/", json.dumps(params), headers
    )


def wire_ok(endpoint, action, region=REGION, **params):
    status, body = wire(endpoint, action, region=region, **params)
    assert status == 200, f"{action} answered {status}: {body[:400]}"
    return json.loads(body or "{}")


def exec_action(console, operation, **params):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "kms",
            "operation": operation,
            "params": params,
        },
    )


def action(console, operation, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 200, payload
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def refused(console, operation, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 400, (status, payload)
    assert not payload["ok"], payload
    return payload


def find_key(endpoint, description):
    for entry in wire_ok(endpoint, "ListKeys")["Keys"]:
        meta = wire_ok(endpoint, "DescribeKey", KeyId=entry["KeyId"])["KeyMetadata"]
        if meta.get("Description") == description:
            return meta["KeyId"]
    return None


def ensure_key(console, endpoint, description, **create):
    found = find_key(endpoint, description)
    if found:
        if wire_ok(endpoint, "DescribeKey", KeyId=found)["KeyMetadata"]["KeyState"] == "Disabled":
            action(console, "enable-key", KeyId=found)
        return found
    return action(console, "create-key", Description=description, **create)["KeyMetadata"][
        "KeyId"
    ]


def unique(prefix):
    return f"console-kms-{prefix}-{uuid.uuid4().hex[:8]}"


def test_every_kms_page_is_a_console_route(control):
    for path in (
        "/kms/home",
        "/kms/keys",
        "/kms/keys/2e200d85-2c33-421f-ab27-65e4330b3e47",
        "/kms/aws-managed",
        "/kms/shared",
        "/kms/custom-key-stores/cloudhsm",
        "/kms/custom-key-stores/external",
        "/kms/create",
    ):
        assert control.is_console_route(path), path
    assert not control.is_console_route("/api/browse")


def test_key_created_from_the_console_is_read_back_on_the_wire(console, s3_endpoint):
    description = unique("created")
    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Id": "console-kms-policy",
            "Statement": [
                {
                    "Sid": "Allow the account",
                    "Effect": "Allow",
                    "Principal": {"AWS": f"arn:aws:iam::{ACCOUNT}:root"},
                    "Action": "kms:*",
                    "Resource": "*",
                }
            ],
        }
    )
    created = action(
        console,
        "create-key",
        Description=description,
        KeyUsage="ENCRYPT_DECRYPT",
        KeySpec="SYMMETRIC_DEFAULT",
        Origin="AWS_KMS",
        Tags="origin=console, team=platform",
        Policy=policy,
    )["KeyMetadata"]
    key_id = created["KeyId"]
    assert created["Description"] == description
    assert created["KeySpec"] == "SYMMETRIC_DEFAULT"
    assert created["KeyState"] == "Enabled"

    described = wire_ok(s3_endpoint, "DescribeKey", KeyId=key_id)["KeyMetadata"]
    assert described["Description"] == description
    assert described["KeyManager"] == "CUSTOMER"
    listed = wire_ok(s3_endpoint, "ListKeys")["Keys"]
    assert key_id in [entry["KeyId"] for entry in listed]
    tags = wire_ok(s3_endpoint, "ListResourceTags", KeyId=key_id)["Tags"]
    assert {"TagKey": "origin", "TagValue": "console"} in tags
    assert {"TagKey": "team", "TagValue": "platform"} in tags
    assert wire_ok(s3_endpoint, "GetKeyPolicy", KeyId=key_id, PolicyName="default")["Policy"] == policy


def test_hmac_and_multi_region_keys_created_from_the_console(console, s3_endpoint):
    hmac_description = unique("hmac")
    created = action(
        console,
        "create-key",
        Description=hmac_description,
        KeyUsage="GENERATE_VERIFY_MAC",
        KeySpec="HMAC_256",
    )["KeyMetadata"]
    assert created["KeySpec"] == "HMAC_256"
    assert created["KeyUsage"] == "GENERATE_VERIFY_MAC"

    mrk = action(
        console,
        "create-key",
        Description=unique("mrk"),
        KeyUsage="ENCRYPT_DECRYPT",
        KeySpec="SYMMETRIC_DEFAULT",
        MultiRegion="true",
    )["KeyMetadata"]
    assert mrk["KeyId"].startswith("mrk-")
    assert mrk["MultiRegion"] is True


def test_replicate_key_from_the_console_creates_a_replica(console, s3_endpoint):
    key = action(
        console,
        "create-key",
        Description=unique("replicate"),
        KeyUsage="ENCRYPT_DECRYPT",
        KeySpec="SYMMETRIC_DEFAULT",
        MultiRegion="true",
    )["KeyMetadata"]["KeyId"]
    reply = action(
        console, "replicate-key", KeyId=key, ReplicaRegion="us-west-2", Description="replica"
    )
    replica = reply["ReplicaKeyMetadata"]
    assert replica["KeyId"] == key
    assert ":us-west-2:" in replica["Arn"]
    assert wire_ok(s3_endpoint, "DescribeKey", region="us-west-2", KeyId=key)["KeyMetadata"][
        "KeyId"
    ] == key


def test_list_and_describe_keys_from_the_console(console, s3_endpoint):
    key = ensure_key(console, s3_endpoint, unique("list"), KeyUsage="ENCRYPT_DECRYPT")
    listed = action(console, "list-keys")
    assert key in [entry["KeyId"] for entry in listed["Keys"]]
    described = action(console, "describe-key", KeyId=key)["KeyMetadata"]
    assert described["KeyId"] == key


def test_get_public_key_from_the_console(console, s3_endpoint):
    description = "console-kms-signer"
    key = find_key(s3_endpoint, description)
    if not key:
        key = action(
            console,
            "create-key",
            Description=description,
            KeyUsage="SIGN_VERIFY",
            KeySpec="RSA_2048",
        )["KeyMetadata"]["KeyId"]
    answer = action(console, "get-public-key", KeyId=key)
    assert base64.b64decode(answer["PublicKey"])
    assert answer["KeySpec"] == "RSA_2048"


def test_update_description_and_tags_from_the_console(console, s3_endpoint):
    key = ensure_key(console, s3_endpoint, unique("tags"), KeyUsage="ENCRYPT_DECRYPT")
    new_description = f"updated-{uuid.uuid4().hex[:8]}"
    action(console, "update-key-description", KeyId=key, Description=new_description)
    assert wire_ok(s3_endpoint, "DescribeKey", KeyId=key)["KeyMetadata"]["Description"] == new_description
    action(console, "tag-resource", KeyId=key, Tags="env=console, team=platform")
    tags = action(console, "list-resource-tags", KeyId=key)["Tags"]
    assert {"TagKey": "env", "TagValue": "console"} in tags
    assert {"TagKey": "team", "TagValue": "platform"} in tags
    action(console, "untag-resource", KeyId=key, TagKeys="env")
    tags = wire_ok(s3_endpoint, "ListResourceTags", KeyId=key)["Tags"]
    assert "env" not in {tag["TagKey"] for tag in tags}


def test_enable_disable_and_schedule_deletion_from_the_console(console, s3_endpoint):
    key = ensure_key(console, s3_endpoint, unique("lifecycle"), KeyUsage="ENCRYPT_DECRYPT")
    action(console, "disable-key", KeyId=key)
    assert wire_ok(s3_endpoint, "DescribeKey", KeyId=key)["KeyMetadata"]["KeyState"] == "Disabled"
    action(console, "enable-key", KeyId=key)
    assert wire_ok(s3_endpoint, "DescribeKey", KeyId=key)["KeyMetadata"]["KeyState"] == "Enabled"
    scheduled = action(console, "schedule-key-deletion", KeyId=key, PendingWindowInDays="7")
    assert scheduled["KeyState"] == "PendingDeletion"
    metadata = wire_ok(s3_endpoint, "DescribeKey", KeyId=key)["KeyMetadata"]
    assert metadata["KeyState"] == "PendingDeletion"
    assert metadata["DeletionDate"]
    action(console, "cancel-key-deletion", KeyId=key)
    metadata = wire_ok(s3_endpoint, "DescribeKey", KeyId=key)["KeyMetadata"]
    assert metadata["KeyState"] == "Disabled"
    action(console, "enable-key", KeyId=key)


def test_key_rotation_from_the_console(console, s3_endpoint):
    key = ensure_key(console, s3_endpoint, unique("rotation"), KeyUsage="ENCRYPT_DECRYPT")
    action(console, "enable-key-rotation", KeyId=key, RotationPeriodInDays="180")
    status = action(console, "get-key-rotation-status", KeyId=key)
    assert status["KeyRotationEnabled"] is True
    assert status["RotationPeriodInDays"] == 180
    action(console, "disable-key-rotation", KeyId=key)
    status = wire_ok(s3_endpoint, "GetKeyRotationStatus", KeyId=key)
    assert status["KeyRotationEnabled"] is False


def test_key_policy_from_the_console(console, s3_endpoint):
    key = ensure_key(console, s3_endpoint, unique("policy"), KeyUsage="ENCRYPT_DECRYPT")
    names = action(console, "list-key-policies", KeyId=key)["PolicyNames"]
    assert "default" in names
    original = action(console, "get-key-policy", KeyId=key, PolicyName="default")["Policy"]
    replacement = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "Allow the console",
                    "Effect": "Allow",
                    "Principal": {"AWS": f"arn:aws:iam::{ACCOUNT}:root"},
                    "Action": "kms:*",
                    "Resource": "*",
                }
            ],
        }
    )
    action(console, "put-key-policy", KeyId=key, Policy=replacement, PolicyName="default")
    assert wire_ok(s3_endpoint, "GetKeyPolicy", KeyId=key, PolicyName="default")["Policy"] == replacement
    action(console, "put-key-policy", KeyId=key, Policy=original, PolicyName="default")


def test_aliases_from_the_console(console, s3_endpoint):
    key = ensure_key(console, s3_endpoint, unique("alias-target"), KeyUsage="ENCRYPT_DECRYPT")
    other = ensure_key(console, s3_endpoint, unique("alias-other"), KeyUsage="ENCRYPT_DECRYPT")
    bare = unique("alias")
    alias = f"alias/{bare}"
    action(console, "create-alias", AliasName=bare, TargetKeyId=key)
    aliases = action(console, "list-aliases", KeyId=key)["Aliases"]
    assert any(item["AliasName"] == alias for item in aliases)
    action(console, "update-alias", AliasName=alias, TargetKeyId=other)
    listed = wire_ok(s3_endpoint, "ListAliases")["Aliases"]
    moved = next(item for item in listed if item["AliasName"] == alias)
    assert moved["TargetKeyId"] == other
    action(console, "delete-alias", AliasName=alias)
    listed = wire_ok(s3_endpoint, "ListAliases")["Aliases"]
    assert alias not in [item["AliasName"] for item in listed]


def test_imported_key_material_cycle_from_the_console(console, s3_endpoint):
    description = unique("external")
    key = action(
        console,
        "create-key",
        Description=description,
        KeyUsage="ENCRYPT_DECRYPT",
        KeySpec="SYMMETRIC_DEFAULT",
        Origin="EXTERNAL",
    )["KeyMetadata"]["KeyId"]
    assert wire_ok(s3_endpoint, "DescribeKey", KeyId=key)["KeyMetadata"]["KeyState"] == "PendingImport"

    params = action(console, "get-parameters-for-import", KeyId=key)
    assert base64.b64decode(params["ImportToken"])
    public = serialization.load_der_public_key(base64.b64decode(params["PublicKey"]))
    material = os.urandom(32)
    wrapped = public.encrypt(
        material,
        padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    )
    action(
        console,
        "import-key-material",
        KeyId=key,
        ImportToken=params["ImportToken"],
        EncryptedKeyMaterial=base64.b64encode(wrapped).decode(),
        ExpirationModel="KEY_MATERIAL_DOES_NOT_EXPIRE",
    )
    metadata = wire_ok(s3_endpoint, "DescribeKey", KeyId=key)["KeyMetadata"]
    assert metadata["KeyState"] == "Enabled"
    assert metadata["Origin"] == "EXTERNAL"

    action(console, "delete-imported-key-material", KeyId=key)
    assert wire_ok(s3_endpoint, "DescribeKey", KeyId=key)["KeyMetadata"]["KeyState"] == "PendingImport"


def test_grants_from_the_console(console, s3_endpoint):
    key = ensure_key(console, s3_endpoint, unique("grants"), KeyUsage="ENCRYPT_DECRYPT")
    grantee = f"arn:aws:iam::{ACCOUNT}:role/console-kms"
    created = action(
        console,
        "create-grant",
        KeyId=key,
        GranteePrincipal=grantee,
        Operations="Encrypt, Decrypt",
        Name=f"console-{uuid.uuid4().hex[:8]}",
    )
    grant_id = created["GrantId"]
    assert grant_id
    listed = action(console, "list-grants", KeyId=key)["Grants"]
    assert grant_id in [item["GrantId"] for item in listed]
    action(console, "revoke-grant", KeyId=key, GrantId=grant_id)
    listed = wire_ok(s3_endpoint, "ListGrants", KeyId=key)["Grants"]
    assert grant_id not in [item["GrantId"] for item in listed]

    retired = action(
        console,
        "create-grant",
        KeyId=key,
        GranteePrincipal=grantee,
        Operations="Encrypt",
        Name=f"console-retire-{uuid.uuid4().hex[:8]}",
    )
    action(console, "retire-grant", KeyId=key, GrantId=retired["GrantId"])
    listed = wire_ok(s3_endpoint, "ListGrants", KeyId=key)["Grants"]
    assert retired["GrantId"] not in [item["GrantId"] for item in listed]


def test_kms_keys_are_browsable_with_their_aliases(control, console):
    assert "kms" in control.BROWSE_SERVICES
    suffix = uuid.uuid4().hex[:8]
    key = action(
        console, "create-key", Description=f"console-browse-{suffix}"
    )["KeyMetadata"]["KeyId"]
    alias = f"alias/console-browse-{suffix}"
    action(console, "create-alias", AliasName=alias, TargetKeyId=key)
    status, body = api(
        console,
        "GET",
        f"/api/browse?account={ACCOUNT}&region={REGION}&service=kms",
    )
    assert status == 200, body
    row = next((entry for entry in body["resources"] if entry["name"] == key), None)
    assert row is not None, body
    assert row["detail"]["arn"].endswith(f":key/{key}")
    assert alias in row["detail"]["aliases"]


def test_console_refuses_a_missing_required_parameter(console):
    payload = refused(console, "describe-key")
    assert "KeyId" in payload["error"]


def test_every_kms_catalogue_action_is_mapped_to_an_operation():
    from console import CATALOGUE

    from pathlib import Path

    coverage_path = Path(__file__).resolve().parents[2] / "coverage" / "kms.json"
    with coverage_path.open(encoding="utf-8") as handle:
        coverage = json.load(handle)
    mapped = coverage["action_operations"]
    for operation in CATALOGUE["kms"]["operations"]:
        assert operation["id"] in mapped, operation["id"]
