"""The Signer SDK client: all 9 advertised operations through botocore."""

from __future__ import annotations

import json

import botocore.exceptions
from clients import path_style

PROFILE = "ops_sdk_signer_profile"
CREATED_PROFILE = "ops_sdk_signer_created"
CANCELLED_PROFILE = "ops_sdk_signer_cancelled"
PERMISSION_PROFILE = "ops_sdk_signer_perms"
STATEMENT = "ops_sdk_statement"
PLATFORM = "AWSLambda-SHA384-ECDSA"
BUCKET = "ops-sdk-signer-source"
KEY = "payload.txt"
DEST = "signed/"


def prepare_source(sdk):
    s3 = sdk("s3", config=path_style())
    try:
        s3.create_bucket(Bucket=BUCKET)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] in (
            "BucketAlreadyOwnedByYou",
            "BucketAlreadyExists",
        ), error
    s3.put_object(Bucket=BUCKET, Key=KEY, Body=b"Emuplane signs this payload.\n")


def ensure_profile(signer, name=PROFILE):
    try:
        signer.put_signing_profile(profileName=name, platformId=PLATFORM)
    except botocore.exceptions.ClientError as error:
        assert "ProfileAlreadyExists" in str(error), error


def ensure_job(sdk, signer, token="ops-sdk-signer-token"):
    prepare_source(sdk)
    ensure_profile(signer)
    started = signer.start_signing_job(
        profileName=PROFILE,
        clientRequestToken=token,
        source={"s3": {"bucketName": BUCKET, "key": KEY, "version": "null"}},
        destination={"s3": {"bucketName": BUCKET, "prefix": DEST}},
    )
    return started["jobId"]


def ensure_permission(sdk, signer):
    ensure_profile(signer, PERMISSION_PROFILE)
    account = sdk("sts").get_caller_identity()["Account"]
    try:
        signer.add_profile_permission(
            profileName=PERMISSION_PROFILE,
            statementId=STATEMENT,
            principal=account,
            action="signer:StartSigningJob",
        )
    except botocore.exceptions.ClientError as error:
        assert "already" in str(error), error


def test_the_signer_sdk_runs_the_profile_lifecycle(sdk):
    signer = sdk("signer")
    ensure_profile(signer, CREATED_PROFILE)
    profile = signer.get_signing_profile(profileName=CREATED_PROFILE)
    assert profile["profileName"] == CREATED_PROFILE
    assert profile["platformId"] == PLATFORM
    assert profile["status"] == "Active"
    assert profile["arn"].endswith(f"/signing-profiles/{CREATED_PROFILE}")
    assert profile["signatureValidityPeriod"] == {"type": "MONTHS", "value": 135}
    ensure_profile(signer, CANCELLED_PROFILE)
    signer.cancel_signing_profile(profileName=CANCELLED_PROFILE)
    assert (
        signer.get_signing_profile(profileName=CANCELLED_PROFILE)["status"]
        == "Canceled"
    )


def test_the_signer_sdk_starts_describes_and_lists_a_job(sdk):
    signer = sdk("signer")
    job_id = ensure_job(sdk, signer)
    job = signer.describe_signing_job(jobId=job_id)
    assert job["jobId"] == job_id
    assert job["profileName"] == PROFILE
    assert job["status"] == "Succeeded"
    assert job["signedObject"]["s3"]["key"] == f"{DEST}{job_id}"
    listed = signer.list_signing_jobs(maxResults=25)
    assert job_id in [entry["jobId"] for entry in listed["jobs"]]
    filtered = signer.list_signing_jobs(status="Succeeded", maxResults=25)
    assert job_id in [entry["jobId"] for entry in filtered["jobs"]]

    s3 = sdk("s3", config=path_style())
    receipt = s3.get_object(Bucket=BUCKET, Key=f"{DEST}{job_id}")["Body"].read()
    parsed = json.loads(receipt)
    assert parsed["jobId"] == job_id
    assert parsed["source"]["key"] == KEY


def test_the_signer_sdk_manages_profile_permissions(sdk):
    signer = sdk("signer")
    ensure_permission(sdk, signer)
    listed = signer.list_profile_permissions(profileName=PERMISSION_PROFILE)
    assert listed["revisionId"]
    assert [entry["statementId"] for entry in listed["permissions"]] == [STATEMENT]
    permission = listed["permissions"][0]
    assert permission["principal"] == sdk("sts").get_caller_identity()["Account"]
    assert permission["action"] == "signer:StartSigningJob"
    signer.remove_profile_permission(
        profileName=PERMISSION_PROFILE,
        statementId=STATEMENT,
        revisionId=listed["revisionId"],
    )
    try:
        signer.list_profile_permissions(profileName=PERMISSION_PROFILE)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceNotFoundException"
    else:
        raise AssertionError("the last permission statement was still listed")
