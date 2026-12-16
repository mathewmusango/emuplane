"""The EBS SDK client: all 17 advertised operations through botocore's EC2 client."""

from __future__ import annotations

import time

import botocore.exceptions

REGION = "us-east-1"
AMI = "ami-12345678"


def tags(resource_type, name):
    return [{"ResourceType": resource_type, "Tags": [{"Key": "Name", "Value": name}]}]


def ensure_volume(ec2, name, **create):
    found = ec2.describe_volumes(
        Filters=[{"Name": "tag:Name", "Values": [name]}]
    )["Volumes"]
    if found:
        return found[0]["VolumeId"]
    created = ec2.create_volume(
        AvailabilityZone=f"{REGION}a",
        Size=8,
        VolumeType="gp3",
        TagSpecifications=tags("volume", name),
        **create,
    )
    return created["VolumeId"]


def ensure_instance(ec2, name="ops-sdk-ebs-instance"):
    found = ec2.describe_instances(
        Filters=[{"Name": "tag:Name", "Values": [name]}]
    )["Reservations"]
    if found:
        return found[0]["Instances"][0]["InstanceId"]
    created = ec2.run_instances(
        ImageId=AMI,
        InstanceType="t3.micro",
        MinCount=1,
        MaxCount=1,
        TagSpecifications=tags("instance", name),
    )
    return created["Instances"][0]["InstanceId"]


def ensure_snapshot(ec2, name="ops-sdk-ebs-snapshot"):
    found = ec2.describe_snapshots(
        Filters=[{"Name": "tag:Name", "Values": [name]}]
    )["Snapshots"]
    if found:
        return found[0]["SnapshotId"]
    volume = ensure_volume(ec2, "ops-sdk-ebs-snapshot-volume")
    created = ec2.create_snapshot(
        VolumeId=volume,
        Description=name,
        TagSpecifications=tags("snapshot", name),
    )
    return created["SnapshotId"]


def attached(ec2, volume_id):
    volume = ec2.describe_volumes(VolumeIds=[volume_id])["Volumes"][0]
    return volume["State"] == "in-use"


def test_the_ebs_sdk_creates_describes_modifies_and_deletes_a_volume(sdk):
    ec2 = sdk("ec2")
    created = ec2.create_volume(
        AvailabilityZone=f"{REGION}a",
        Size=8,
        VolumeType="gp3",
        TagSpecifications=tags("volume", f"ops-sdk-ebs-created-{time.time_ns()}"),
    )
    volume = created["VolumeId"]
    assert volume.startswith("vol-")
    assert created["State"] == "available"
    described = ec2.describe_volumes(VolumeIds=[volume])["Volumes"][0]
    assert described["Size"] == 8
    status = ec2.describe_volume_status(VolumeIds=[volume])["VolumeStatuses"][0]
    assert status["VolumeStatus"]["Status"] == "ok"

    modified = ec2.modify_volume(VolumeId=volume, Size=16, VolumeType="gp3")
    assert modified["VolumeModification"]["ModificationState"] == "completed"
    modifications = ec2.describe_volumes_modifications(VolumeIds=[volume])[
        "VolumesModifications"
    ]
    assert modifications[0]["VolumeId"] == volume

    ec2.enable_volume_io(VolumeId=volume)
    ec2.modify_volume_attribute(VolumeId=volume, AutoEnableIO={"Value": True})
    assert ec2.describe_volume_attribute(
        VolumeId=volume, Attribute="autoEnableIO"
    )["AutoEnableIO"]["Value"] is True

    ec2.delete_volume(VolumeId=volume)
    try:
        ec2.describe_volumes(VolumeIds=[volume])
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "InvalidVolume.NotFound"
    else:
        raise AssertionError("the deleted volume was still described")


def test_the_ebs_sdk_attaches_and_detaches_a_volume(sdk):
    ec2 = sdk("ec2")
    volume = ensure_volume(ec2, "ops-sdk-ebs-attach")
    instance = ensure_instance(ec2)
    attached_answer = ec2.attach_volume(
        VolumeId=volume, InstanceId=instance, Device="/dev/xvdf"
    )
    assert attached_answer["State"] == "attached"
    assert attached(ec2, volume)
    detached = ec2.detach_volume(VolumeId=volume)
    assert detached["State"] == "detached"
    assert not attached(ec2, volume)


def test_the_ebs_sdk_creates_copies_describes_and_tags_a_snapshot(sdk):
    ec2 = sdk("ec2")
    volume = ensure_volume(ec2, "ops-sdk-ebs-snapshot-volume")
    snapshot = ec2.create_snapshot(
        VolumeId=volume,
        Description=f"ops sdk snapshot {time.time_ns()}",
        TagSpecifications=tags("snapshot", f"ops-sdk-ebs-snap-{time.time_ns()}"),
    )["SnapshotId"]
    assert snapshot.startswith("snap-")
    described = ec2.describe_snapshots(SnapshotIds=[snapshot])["Snapshots"][0]
    assert described["State"] == "completed"
    assert described["Progress"] == "100%"

    copied = ec2.copy_snapshot(
        SourceSnapshotId=snapshot,
        SourceRegion=REGION,
        Description="ops sdk copy",
        TagSpecifications=tags("snapshot", f"ops-sdk-ebs-copy-{time.time_ns()}"),
    )["SnapshotId"]
    assert copied != snapshot
    same = ec2.describe_snapshots(SnapshotIds=[copied])["Snapshots"][0]
    assert same["State"] == "completed"

    ec2.modify_snapshot_attribute(
        SnapshotId=snapshot,
        Attribute="createVolumePermission",
        OperationType="add",
        GroupNames=["all"],
    )
    permissions = ec2.describe_snapshot_attribute(
        SnapshotId=snapshot, Attribute="createVolumePermission"
    )["CreateVolumePermissions"]
    assert any(entry.get("Group") == "all" for entry in permissions)
    ec2.modify_snapshot_attribute(
        SnapshotId=snapshot,
        Attribute="createVolumePermission",
        OperationType="remove",
        GroupNames=["all"],
    )

    ec2.delete_snapshot(SnapshotId=copied)
    try:
        ec2.describe_snapshots(SnapshotIds=[copied])
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "InvalidSnapshot.NotFound"
    else:
        raise AssertionError("the deleted snapshot was still described")
