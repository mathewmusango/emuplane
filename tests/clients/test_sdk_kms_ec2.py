"""The KMS and EC2 SDK clients: JSON and Query through botocore.

These are the two calls Terraform's AWS provider makes on its own: KMS
`DescribeKey` for the managed `alias/aws/dynamodb` key when a table asks for
server-side encryption, and EC2 `DescribeAvailabilityZones` for the VPC module's
`aws_availability_zones` data source.
"""

from __future__ import annotations

import uuid


def test_the_kms_client_creates_and_resolves_a_key(sdk):
    kms = sdk("kms")
    created = kms.create_key(Description=f"ops-sdk-kms-{uuid.uuid4().hex[:8]}")
    metadata = created["KeyMetadata"]

    key_id = metadata["KeyId"]
    uuid.UUID(key_id)  # the emulator hands out a uuid, not a bare alias
    assert metadata["KeyState"] == "Enabled"
    assert metadata["KeyManager"] == "CUSTOMER"
    assert metadata["Arn"].endswith(f"key/{key_id}")

    alias = f"alias/ops-sdk-kms-{uuid.uuid4().hex[:8]}"
    kms.create_alias(AliasName=alias, TargetKeyId=key_id)
    resolved = kms.describe_key(KeyId=alias)["KeyMetadata"]
    assert resolved["KeyId"] == key_id
    assert resolved["KeyState"] == "Enabled"


def test_the_aws_managed_dynamodb_alias_is_answered(sdk):
    kms = sdk("kms")
    # Terraform tolerates a typed 404 here; what matters is a prompt typed answer
    # rather than a hang or a 500 from an alias the emulator does not synthesize.
    try:
        answered = kms.describe_key(KeyId="alias/aws/dynamodb")
    except kms.exceptions.NotFoundException:
        return
    assert answered["KeyMetadata"]["KeyId"]


def test_the_ec2_client_lists_availability_zones(sdk):
    ec2 = sdk("ec2")
    zones = ec2.describe_availability_zones(
        Filters=[{"Name": "state", "Values": ["available"]}]
    )["AvailabilityZones"]

    assert zones
    for zone in zones:
        assert zone["State"] == "available"
        assert zone["RegionName"] == "us-east-1"
        assert zone["ZoneName"].startswith("us-east-1")
