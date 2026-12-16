"""The Cloud Control API SDK client: all 8 advertised operations through botocore."""

from __future__ import annotations

import json
import time

import botocore.exceptions

TYPE = "AWS::S3::Bucket"


def create(client, name, **props):
    return client.create_resource(
        TypeName=TYPE, DesiredState=json.dumps({"BucketName": name, **props})
    )["ProgressEvent"]["RequestToken"]


def ensure_bucket(client, name="ops-sdk-cc-bucket"):
    try:
        create(client, name)
    except botocore.exceptions.ClientError as error:
        assert "AlreadyExistsException" in str(error), error
    client.get_resource(TypeName=TYPE, Identifier=name)
    return name


def properties(client, name):
    described = client.get_resource(TypeName=TYPE, Identifier=name)
    return json.loads(described["ResourceDescription"]["Properties"])


def any_token(client):
    summaries = client.list_resource_requests(MaxResults=1)[
        "ResourceRequestStatusSummaries"
    ]
    if summaries:
        return summaries[0]["RequestToken"]
    return create(client, f"ops-sdk-cc-token-{time.time_ns()}")


def test_the_cloudcontrol_sdk_creates_gets_updates_and_lists(sdk):
    client = sdk("cloudcontrol")
    name = f"ops-sdk-cc-created-{time.time_ns()}"
    token = create(client, name)
    assert token
    event = client.get_resource_request_status(RequestToken=token)["ProgressEvent"]
    assert event["Operation"] == "CREATE"
    assert event["OperationStatus"] == "SUCCESS"
    assert event["Identifier"] == name
    assert properties(client, name)["BucketName"] == name

    patch = json.dumps([{"op": "add", "path": "/Versioning", "value": "Enabled"}])
    updated = client.update_resource(
        TypeName=TYPE, Identifier=name, PatchDocument=patch
    )["ProgressEvent"]
    assert updated["OperationStatus"] == "SUCCESS"
    assert properties(client, name)["Versioning"] == "Enabled"

    described = client.list_resources(TypeName=TYPE)["ResourceDescriptions"]
    assert name in {item["Identifier"] for item in described}


def test_the_cloudcontrol_sdk_deletes_a_resource(sdk):
    client = sdk("cloudcontrol")
    name = f"ops-sdk-cc-deleted-{time.time_ns()}"
    create(client, name)
    deleted = client.delete_resource(TypeName=TYPE, Identifier=name)["ProgressEvent"]
    assert deleted["OperationStatus"] == "SUCCESS"
    try:
        client.get_resource(TypeName=TYPE, Identifier=name)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceNotFoundException"
    else:
        raise AssertionError("the deleted resource was still described")


def test_the_cloudcontrol_sdk_lists_and_reads_resource_requests(sdk):
    client = sdk("cloudcontrol")
    ensure_bucket(client)
    token = any_token(client)
    summaries = client.list_resource_requests()["ResourceRequestStatusSummaries"]
    assert summaries
    assert {"Operation", "OperationStatus", "RequestToken"} <= set(summaries[0])
    event = client.get_resource_request_status(RequestToken=token)["ProgressEvent"]
    assert event["RequestToken"] == token
    assert event["OperationStatus"] in ("SUCCESS", "FAILED")


def test_the_cloudcontrol_sdk_cancels_only_an_in_progress_request(sdk):
    client = sdk("cloudcontrol")
    token = any_token(client)
    try:
        client.cancel_resource_request(RequestToken=token)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ConflictException"
        assert "Only IN_PROGRESS requests can be cancelled" in str(error)
    else:
        raise AssertionError("a terminal request was cancelled")
