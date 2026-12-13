"""The S3 SDK client: botocore's own signer and parser, against the emulator the CLI would reach."""

from __future__ import annotations

import botocore.exceptions

from clients import path_style

BUCKET = "ops-sdk-s3-client"


def client(sdk):
    return sdk("s3", config=path_style())


def test_an_sdk_client_creates_a_bucket_and_round_trips_an_object(sdk):
    s3 = client(sdk)
    try:
        s3.create_bucket(Bucket=BUCKET)
    except botocore.exceptions.ClientError as error:
        # A lab sweep re-runs against the bucket an earlier sweep deliberately left behind.
        assert error.response["Error"]["Code"] in (
            "BucketAlreadyOwnedByYou",
            "BucketAlreadyExists",
        ), error

    s3.put_object(Bucket=BUCKET, Key="folder/note.txt", Body=b"written by botocore")
    read = s3.get_object(Bucket=BUCKET, Key="folder/note.txt")["Body"].read()
    assert read == b"written by botocore"

    listed = s3.list_objects_v2(Bucket=BUCKET, Prefix="folder/")["Contents"]
    assert [entry["Key"] for entry in listed] == ["folder/note.txt"]


def test_the_sdk_reads_the_buckets_tags_back(sdk):
    s3 = client(sdk)
    s3.put_bucket_tagging(
        Bucket=BUCKET,
        Tagging={"TagSet": [{"Key": "client", "Value": "botocore"}]},
    )
    tags = s3.get_bucket_tagging(Bucket=BUCKET)["TagSet"]
    assert {"Key": "client", "Value": "botocore"} in tags
