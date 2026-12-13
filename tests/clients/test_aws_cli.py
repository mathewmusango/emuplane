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


def _container_wrapper(path):
    """This host's `aws` is a podman wrapper: it does not forward credential env vars."""

    if not path:
        return False
    try:
        with open(path, encoding="utf-8", errors="ignore") as handle:
            head = handle.read()
    except OSError:
        return False
    return "podman run" in head or "docker run" in head


pytestmark = [
    pytest.mark.skipif(AWS is None, reason="the AWS CLI is not installed"),
    pytest.mark.skipif(
        bool(_container_wrapper(AWS) and os.environ.get("EP_LAB_EMULATOR")),
        reason="the host's aws wrapper runs in a container and cannot receive the lab key",
    ),
]

BUCKET = "ops-cli-s3-client"


def cli(endpoint, *args):
    environment = dict(
        os.environ,
        AWS_ACCESS_KEY_ID=os.environ.get("EP_LAB_ACCESS_KEY", "EMUPLANETESTKEY"),
        AWS_SECRET_ACCESS_KEY=os.environ.get(
            "EP_LAB_SECRET_KEY", "emuplane-test-secret"
        ),
        AWS_DEFAULT_REGION="us-east-1",
        AWS_EC2_METADATA_DISABLED="true",
    )
    if os.environ.get("EP_LAB_CA_BUNDLE"):
        environment["AWS_CA_BUNDLE"] = os.environ["EP_LAB_CA_BUNDLE"]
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
