"""The AWS CLI, against the same endpoint the SDK tests use.

The CLI is botocore underneath, but it is the surface the documentation promises, so it
gets its own check where a CLI is installed. A machine without it skips rather than
pretending the commands were run.
"""

from __future__ import annotations

import os
import shutil
import subprocess

import pytest

AWS = shutil.which("aws")

pytestmark = pytest.mark.skipif(AWS is None, reason="the AWS CLI is not installed")

BUCKET = "ops-cli-s3-client"


def cli(endpoint, *args):
    environment = dict(
        os.environ,
        AWS_ACCESS_KEY_ID="EMUPLANETESTKEY",
        AWS_SECRET_ACCESS_KEY="emuplane-test-secret",
        AWS_DEFAULT_REGION="us-east-1",
        AWS_EC2_METADATA_DISABLED="true",
    )
    return subprocess.run(
        [AWS, "--endpoint-url", endpoint, *args],
        capture_output=True,
        text=True,
        env=environment,
        timeout=60,
    )


def test_the_cli_creates_a_bucket_and_lists_it(s3_endpoint):
    created = cli(s3_endpoint, "s3api", "create-bucket", "--bucket", BUCKET)
    assert created.returncode == 0 or "BucketAlreadyOwnedByYou" in created.stderr, created.stderr

    listed = cli(s3_endpoint, "s3api", "list-buckets")
    assert listed.returncode == 0, listed.stderr
    assert BUCKET in listed.stdout
