"""The CloudTrail SDK client: all 15 advertised operations through botocore."""

from __future__ import annotations

import time

import botocore.exceptions

TRAIL = "ops-sdk-trail"


def ensure_trail(client, name=TRAIL):
    try:
        client.create_trail(Name=name, S3BucketName="ops-sdk-cloudtrail-bucket")
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "TrailAlreadyExistsException", error
    return client.get_trail(Name=name)["Trail"]


def trail_arn(client, name=TRAIL):
    return ensure_trail(client, name)["TrailARN"]


def test_the_cloudtrail_sdk_creates_gets_updates_and_removes_a_trail(sdk):
    client = sdk("cloudtrail")
    name = f"ops-sdk-trail-created-{time.time_ns()}"
    created = client.create_trail(
        Name=name, S3BucketName="ops-sdk-cloudtrail-bucket"
    )
    assert created["Name"] == name
    trail = client.get_trail(Name=name)["Trail"]
    assert trail["HomeRegion"] == "us-east-1"
    client.update_trail(Name=name, S3KeyPrefix="ops/")
    assert client.get_trail(Name=name)["Trail"]["S3KeyPrefix"] == "ops/"

    names = [item["Name"] for item in client.describe_trails()["trailList"]]
    assert name in names
    listed = [item["Name"] for item in client.list_trails()["Trails"]]
    assert name in listed

    client.delete_trail(Name=name)
    try:
        client.get_trail(Name=name)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "TrailNotFoundException"
    else:
        raise AssertionError("the deleted trail was still returned")


def test_the_cloudtrail_sdk_turns_logging_on_and_off(sdk):
    client = sdk("cloudtrail")
    ensure_trail(client)
    assert isinstance(client.get_trail_status(Name=TRAIL)["IsLogging"], bool)
    client.start_logging(Name=TRAIL)
    assert client.get_trail_status(Name=TRAIL)["IsLogging"] is True
    client.stop_logging(Name=TRAIL)
    assert client.get_trail_status(Name=TRAIL)["IsLogging"] is False


def test_the_cloudtrail_sdk_reads_and_writes_event_selectors(sdk):
    client = sdk("cloudtrail")
    ensure_trail(client)
    selectors = [
        {
            "ReadWriteType": "All",
            "IncludeManagementEvents": True,
            "DataResources": [],
        }
    ]
    client.put_event_selectors(TrailName=TRAIL, EventSelectors=selectors)
    read = client.get_event_selectors(TrailName=TRAIL)["EventSelectors"]
    assert read[0]["ReadWriteType"] == "All"


def test_the_cloudtrail_sdk_adds_lists_and_removes_tags(sdk):
    client = sdk("cloudtrail")
    arn = trail_arn(client)
    client.add_tags(
        ResourceId=arn,
        TagsList=[
            {"Key": "env", "Value": "ops"},
            {"Key": "doomed", "Value": "yes"},
        ],
    )
    tags = client.list_tags(ResourceIdList=[arn])["ResourceTagList"][0]["TagsList"]
    assert {"Key": "env", "Value": "ops"} in tags
    client.remove_tags(ResourceId=arn, TagsList=[{"Key": "doomed"}])
    remaining = {
        tag["Key"]
        for tag in client.list_tags(ResourceIdList=[arn])["ResourceTagList"][0][
            "TagsList"
        ]
    }
    assert "doomed" not in remaining
    assert "env" in remaining


def test_the_cloudtrail_sdk_looks_up_events(sdk):
    client = sdk("cloudtrail")
    assert isinstance(client.lookup_events()["Events"], list)
