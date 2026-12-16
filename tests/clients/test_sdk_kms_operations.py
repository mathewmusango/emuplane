"""The KMS SDK client: all 41 advertised operations through botocore.

Keys are found by description so a second sweep meets the key the first one made.
Destructive calls finish by restoring the key to the state the other tests expect.
"""

from __future__ import annotations

import json
import os
import time

import botocore.exceptions
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

SYMMETRIC = "ops-sdk-kms-symmetric"
RSA_SIGN = "ops-sdk-kms-rsa-sign"
HMAC = "ops-sdk-kms-hmac"
LIFECYCLE = "ops-sdk-kms-lifecycle"
SCHEDULED = "ops-sdk-kms-schedule"
CANCELLED = "ops-sdk-kms-cancel"
MULTI_REGION = "ops-sdk-kms-mrk"
EXTERNAL = "ops-sdk-kms-external"
ALIAS = "alias/ops-sdk-kms-alias"
GRANTEE = "arn:aws:iam::111111111111:role/ops-sdk-kms"
POLICY = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "Enable IAM User Permissions",
                "Effect": "Allow",
                "Principal": {"AWS": "arn:aws:iam::111111111111:root"},
                "Action": "kms:*",
                "Resource": "*",
            }
        ],
    }
)


def find_key(kms, description):
    for entry in kms.list_keys()["Keys"]:
        if kms.describe_key(KeyId=entry["KeyId"])["KeyMetadata"].get(
            "Description"
        ) == description:
            return entry["KeyId"]
    return None


def ensure_key(kms, description, **create):
    found = find_key(kms, description)
    if found:
        if kms.describe_key(KeyId=found)["KeyMetadata"]["KeyState"] == "Disabled":
            kms.enable_key(KeyId=found)
        return found
    return kms.create_key(Description=description, **create)["KeyMetadata"]["KeyId"]


def symmetric(kms):
    return ensure_key(kms, SYMMETRIC)


def signing(kms):
    return ensure_key(kms, RSA_SIGN, KeySpec="RSA_2048", KeyUsage="SIGN_VERIFY")


def mac(kms):
    return ensure_key(kms, HMAC, KeySpec="HMAC_256", KeyUsage="GENERATE_VERIFY_MAC")


def lifecycle(kms):
    return ensure_key(kms, LIFECYCLE)


def external(kms):
    found = find_key(kms, EXTERNAL)
    if found:
        return found
    return kms.create_key(Description=EXTERNAL, Origin="EXTERNAL")["KeyMetadata"][
        "KeyId"
    ]


def ensure_alias(kms, target=None):
    target = target or symmetric(kms)
    try:
        kms.create_alias(AliasName=ALIAS, TargetKeyId=target)
    except botocore.exceptions.ClientError as error:
        assert "already exists" in str(error), error


def ensure_grant(kms, name):
    key = lifecycle(kms)
    created = kms.create_grant(
        KeyId=key,
        GranteePrincipal=GRANTEE,
        Operations=["Encrypt", "Decrypt"],
        Name=name,
    )
    return key, created["GrantId"], created["GrantToken"]


def test_the_kms_sdk_runs_create_list_describe_and_public_key(sdk):
    kms = sdk("kms")
    description = f"ops-sdk-kms-created-{time.time_ns()}"
    metadata = kms.create_key(Description=description)["KeyMetadata"]
    key_id = metadata["KeyId"]
    assert metadata["Enabled"] is True
    assert metadata["KeySpec"] == "SYMMETRIC_DEFAULT"
    assert metadata["Description"] == description
    assert key_id in [entry["KeyId"] for entry in kms.list_keys()["Keys"]]
    described = kms.describe_key(KeyId=key_id)["KeyMetadata"]
    assert described["KeyUsage"] == "ENCRYPT_DECRYPT"
    assert described["KeyState"] == "Enabled"

    public = kms.get_public_key(KeyId=signing(kms))
    assert public["KeyUsage"] == "SIGN_VERIFY"
    assert public["KeySpec"] == "RSA_2048"
    assert public["PublicKey"]


def test_the_kms_sdk_replicates_a_multi_region_key(sdk):
    kms = sdk("kms")
    replica_client = sdk("kms", region_name="us-west-2")
    key_id = ensure_key(kms, MULTI_REGION, MultiRegion=True)
    try:
        kms.replicate_key(KeyId=key_id, ReplicaRegion="us-west-2")
    except botocore.exceptions.ClientError as error:
        assert "already exists" in str(error), error
    replica = replica_client.describe_key(KeyId=key_id)["KeyMetadata"]
    assert replica["KeyId"] == key_id
    assert ":us-west-2:" in replica["Arn"]


def test_the_kms_sdk_signs_and_verifies(sdk):
    kms = sdk("kms")
    key = signing(kms)
    message = b"Emuplane signs this through botocore"
    answer = kms.sign(
        KeyId=key,
        Message=message,
        MessageType="RAW",
        SigningAlgorithm="RSASSA_PKCS1_V1_5_SHA_256",
    )
    assert answer["Signature"]
    verified = kms.verify(
        KeyId=key,
        Message=message,
        MessageType="RAW",
        Signature=answer["Signature"],
        SigningAlgorithm="RSASSA_PKCS1_V1_5_SHA_256",
    )
    assert verified["SignatureValid"] is True


def test_the_kms_sdk_encrypts_and_decrypts(sdk):
    kms = sdk("kms")
    key = symmetric(kms)
    plaintext = b"Emuplane encrypts this through botocore"
    context = {"ops": "yes"}
    encrypted = kms.encrypt(
        KeyId=key, Plaintext=plaintext, EncryptionContext=context
    )
    assert encrypted["EncryptionAlgorithm"] == "SYMMETRIC_DEFAULT"
    decrypted = kms.decrypt(
        KeyId=key,
        CiphertextBlob=encrypted["CiphertextBlob"],
        EncryptionContext=context,
    )
    assert decrypted["Plaintext"] == plaintext


def test_the_kms_sdk_generates_and_verifies_a_mac(sdk):
    kms = sdk("kms")
    key = mac(kms)
    message = b"Emuplane MACs this through botocore"
    generated = kms.generate_mac(
        KeyId=key, Message=message, MacAlgorithm="HMAC_SHA_256"
    )
    assert len(generated["Mac"]) == 32
    verified = kms.verify_mac(
        KeyId=key,
        Message=message,
        Mac=generated["Mac"],
        MacAlgorithm="HMAC_SHA_256",
    )
    assert verified["MacValid"] is True


def test_the_kms_sdk_generates_data_keys_pairs_and_random(sdk):
    kms = sdk("kms")
    key = symmetric(kms)
    with_plaintext = kms.generate_data_key(KeyId=key, KeySpec="AES_256")
    assert len(with_plaintext["Plaintext"]) == 32
    assert with_plaintext["CiphertextBlob"]
    without = kms.generate_data_key_without_plaintext(KeyId=key, KeySpec="AES_256")
    assert "Plaintext" not in without
    assert without["CiphertextBlob"]

    pair = kms.generate_data_key_pair(KeyId=key, KeyPairSpec="ECC_NIST_P256")
    assert pair["KeyPairSpec"] == "ECC_NIST_P256"
    assert pair["PublicKey"] and pair["PrivateKeyPlaintext"]
    assert pair["PrivateKeyCiphertextBlob"]
    pair_without = kms.generate_data_key_pair_without_plaintext(
        KeyId=key, KeyPairSpec="ECC_NIST_P256"
    )
    assert "PrivateKeyPlaintext" not in pair_without
    assert pair_without["PublicKey"]

    assert len(kms.generate_random(NumberOfBytes=32)["Plaintext"]) == 32


def test_the_kms_sdk_runs_the_alias_lifecycle(sdk):
    kms = sdk("kms")
    key = symmetric(kms)
    try:
        kms.delete_alias(AliasName=ALIAS)
    except botocore.exceptions.ClientError:
        pass
    kms.create_alias(AliasName=ALIAS, TargetKeyId=key)
    names = [entry["AliasName"] for entry in kms.list_aliases()["Aliases"]]
    assert ALIAS in names
    kms.update_alias(AliasName=ALIAS, TargetKeyId=signing(kms))
    aliases = kms.list_aliases()["Aliases"]
    assert (
        next(entry for entry in aliases if entry["AliasName"] == ALIAS)["TargetKeyId"]
        == signing(kms)
    )
    kms.update_alias(AliasName=ALIAS, TargetKeyId=key)
    kms.delete_alias(AliasName=ALIAS)
    names = [entry["AliasName"] for entry in kms.list_aliases()["Aliases"]]
    assert ALIAS not in names


def test_the_kms_sdk_updates_description_and_rotation(sdk):
    kms = sdk("kms")
    key = lifecycle(kms)
    kms.update_key_description(KeyId=key, Description="ops sdk updated description")
    assert (
        kms.describe_key(KeyId=key)["KeyMetadata"]["Description"]
        == "ops sdk updated description"
    )
    kms.update_key_description(KeyId=key, Description=LIFECYCLE)

    kms.enable_key_rotation(KeyId=key, RotationPeriodInDays=180)
    status = kms.get_key_rotation_status(KeyId=key)
    assert status["KeyRotationEnabled"] is True
    assert status["RotationPeriodInDays"] == 180
    kms.disable_key_rotation(KeyId=key)
    assert kms.get_key_rotation_status(KeyId=key)["KeyRotationEnabled"] is False
    kms.enable_key_rotation(KeyId=key)


def test_the_kms_sdk_reads_and_writes_the_key_policy(sdk):
    kms = sdk("kms")
    key = lifecycle(kms)
    kms.put_key_policy(KeyId=key, PolicyName="default", Policy=POLICY)
    assert kms.get_key_policy(KeyId=key, PolicyName="default")["Policy"] == POLICY
    assert kms.list_key_policies(KeyId=key)["PolicyNames"] == ["default"]


def test_the_kms_sdk_enables_and_disables_a_key(sdk):
    kms = sdk("kms")
    key = lifecycle(kms)
    kms.disable_key(KeyId=key)
    disabled = kms.describe_key(KeyId=key)["KeyMetadata"]
    assert disabled["Enabled"] is False
    assert disabled["KeyState"] == "Disabled"
    kms.enable_key(KeyId=key)
    enabled = kms.describe_key(KeyId=key)["KeyMetadata"]
    assert enabled["Enabled"] is True
    assert enabled["KeyState"] == "Enabled"


def test_the_kms_sdk_schedules_and_cancels_deletion(sdk):
    kms = sdk("kms")
    for description in (SCHEDULED, CANCELLED):
        key = ensure_key(kms, description)
        scheduled = kms.schedule_key_deletion(KeyId=key, PendingWindowInDays=7)
        assert scheduled["KeyState"] == "PendingDeletion"
        cancelled = kms.cancel_key_deletion(KeyId=key)
        assert cancelled["KeyId"].endswith(key)
        assert kms.describe_key(KeyId=key)["KeyMetadata"]["KeyState"] == "Disabled"
        kms.enable_key(KeyId=key)


def test_the_kms_sdk_tags_and_untags_a_key(sdk):
    kms = sdk("kms")
    key = symmetric(kms)
    kms.tag_resource(
        KeyId=key, Tags=[{"TagKey": "env", "TagValue": "ops"}, {"TagKey": "doomed", "TagValue": "yes"}]
    )
    tags = kms.list_resource_tags(KeyId=key)["Tags"]
    assert {"TagKey": "env", "TagValue": "ops"} in tags
    kms.untag_resource(KeyId=key, TagKeys=["doomed"])
    remaining = {tag["TagKey"] for tag in kms.list_resource_tags(KeyId=key)["Tags"]}
    assert "doomed" not in remaining
    assert "env" in remaining


def test_the_kms_sdk_imports_and_deletes_key_material(sdk):
    kms = sdk("kms")
    key = external(kms)
    if kms.describe_key(KeyId=key)["KeyMetadata"]["KeyState"] == "Enabled":
        kms.delete_imported_key_material(KeyId=key)
    params = kms.get_parameters_for_import(
        KeyId=key,
        WrappingAlgorithm="RSAES_OAEP_SHA_256",
        WrappingKeySpec="RSA_2048",
    )
    assert params["ImportToken"]
    public = serialization.load_der_public_key(params["PublicKey"])
    wrapped = public.encrypt(
        os.urandom(32),
        padding.OAEP(
            mgf=padding.MGF1(hashes.SHA256()),
            algorithm=hashes.SHA256(),
            label=None,
        ),
    )
    kms.import_key_material(
        KeyId=key,
        ImportToken=params["ImportToken"],
        EncryptedKeyMaterial=wrapped,
        ExpirationModel="KEY_MATERIAL_DOES_NOT_EXPIRE",
    )
    assert kms.describe_key(KeyId=key)["KeyMetadata"]["KeyState"] == "Enabled"
    kms.delete_imported_key_material(KeyId=key)
    assert (
        kms.describe_key(KeyId=key)["KeyMetadata"]["KeyState"] == "PendingImport"
    )


def test_the_kms_sdk_creates_lists_and_revokes_a_grant(sdk):
    kms = sdk("kms")
    key, grant_id, _token = ensure_grant(kms, f"ops-sdk-list-{time.time_ns()}")
    grant_ids = [entry["GrantId"] for entry in kms.list_grants(KeyId=key)["Grants"]]
    assert grant_id in grant_ids
    kms.revoke_grant(KeyId=key, GrantId=grant_id)
    remaining = [entry["GrantId"] for entry in kms.list_grants(KeyId=key)["Grants"]]
    assert grant_id not in remaining


def test_the_kms_sdk_retires_a_grant_by_token(sdk):
    kms = sdk("kms")
    key, grant_id, token = ensure_grant(kms, f"ops-sdk-retire-{time.time_ns()}")
    kms.retire_grant(GrantToken=token)
    remaining = [entry["GrantId"] for entry in kms.list_grants(KeyId=key)["Grants"]]
    assert grant_id not in remaining
