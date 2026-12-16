"""The AWS CLI, against the same endpoint the SDK tests use.

The CLI is botocore underneath, but it is the surface the documentation promises, so it
gets its own check where a CLI is installed. A machine without it skips rather than
pretending the commands were run.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import uuid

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
        bool(_container_wrapper(AWS)),
        reason="the host's aws wrapper runs in a container and cannot receive the endpoint/key",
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


def json_of(result):
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_the_cli_runs_the_ecr_registry_policy(s3_endpoint):
    policy = json.dumps({"Version": "2012-10-17", "Statement": []})
    saved = json_of(
        cli(
            s3_endpoint,
            "ecr",
            "put-registry-policy",
            "--policy-text",
            policy,
            "--output",
            "json",
        )
    )
    assert saved["policyText"] == policy
    assert json_of(cli(s3_endpoint, "ecr", "get-registry-policy", "--output", "json"))[
        "policyText"
    ] == policy
    assert cli(s3_endpoint, "ecr", "delete-registry-policy").returncode == 0


def test_the_cli_runs_the_ecr_pull_through_cache_and_template_lifecycles(s3_endpoint):
    prefix = f"cli{int(time.time()) % 100000}"
    created = json_of(
        cli(
            s3_endpoint,
            "ecr",
            "create-pull-through-cache-rule",
            "--ecr-repository-prefix",
            prefix,
            "--upstream-registry-url",
            "quay.io",
            "--output",
            "json",
        )
    )
    assert created["ecrRepositoryPrefix"] == prefix
    described = json_of(
        cli(
            s3_endpoint,
            "ecr",
            "describe-pull-through-cache-rules",
            "--ecr-repository-prefixes",
            prefix,
            "--output",
            "json",
        )
    )
    assert prefix in {
        rule["ecrRepositoryPrefix"] for rule in described["pullThroughCacheRules"]
    }
    assert cli(
        s3_endpoint,
        "ecr",
        "validate-pull-through-cache-rule",
        "--ecr-repository-prefix",
        prefix,
    ).returncode == 0
    assert (
        cli(
            s3_endpoint,
            "ecr",
            "delete-pull-through-cache-rule",
            "--ecr-repository-prefix",
            prefix,
        ).returncode
        == 0
    )

    template = f"cli-{uuid.uuid4().hex[:8]}"
    assert json_of(
        cli(
            s3_endpoint,
            "ecr",
            "create-repository-creation-template",
            "--prefix",
            template,
            "--applied-for",
            "REPLICATION",
            "--description",
            "cli template",
            "--output",
            "json",
        )
    )["repositoryCreationTemplate"]["prefix"] == template
    assert json_of(
        cli(
            s3_endpoint,
            "ecr",
            "describe-repository-creation-templates",
            "--prefixes",
            template,
            "--output",
            "json",
        )
    )["repositoryCreationTemplates"][0]["prefix"] == template
    assert json_of(
        cli(
            s3_endpoint,
            "ecr",
            "update-repository-creation-template",
            "--prefix",
            template,
            "--description",
            "cli updated",
            "--output",
            "json",
        )
    )["repositoryCreationTemplate"]["description"] == "cli updated"
    assert (
        cli(
            s3_endpoint,
            "ecr",
            "delete-repository-creation-template",
            "--prefix",
            template,
        ).returncode
        == 0
    )


def test_the_cli_runs_the_s3_tables_and_files_children(s3_endpoint):
    bucket = f"cli-tables-{uuid.uuid4().hex[:8]}"
    created = json_of(
        cli(
            s3_endpoint,
            "s3tables",
            "create-table-bucket",
            "--name",
            bucket,
            "--output",
            "json",
        )
    )
    arn = created["arn"]
    assert json_of(
        cli(
            s3_endpoint,
            "s3tables",
            "get-table-bucket",
            "--table-bucket-arn",
            arn,
            "--output",
            "json",
        )
    )["name"] == bucket
    assert bucket in {
        item["name"]
        for item in json_of(
            cli(s3_endpoint, "s3tables", "list-table-buckets", "--output", "json")
        )["tableBuckets"]
    }
    assert cli(
        s3_endpoint,
        "s3tables",
        "create-namespace",
        "--table-bucket-arn",
        arn,
        "--namespace",
        "cli_ns",
    ).returncode == 0
    assert cli(
        s3_endpoint,
        "s3tables",
        "create-table",
        "--table-bucket-arn",
        arn,
        "--namespace",
        "cli_ns",
        "--name",
        "events",
        "--format",
        "ICEBERG",
    ).returncode == 0
    assert "events" in {
        item["name"]
        for item in json_of(
            cli(
                s3_endpoint,
                "s3tables",
                "list-tables",
                "--table-bucket-arn",
                arn,
                "--namespace",
                "cli_ns",
                "--output",
                "json",
            )
        )["tables"]
    }

    files_bucket = f"cli-files-{uuid.uuid4().hex[:8]}"
    files = json_of(
        cli(
            s3_endpoint,
            "s3files",
            "create-file-system",
            "--bucket",
            files_bucket,
            "--role-arn",
            "arn:aws:iam::111111111111:role/s3files",
            "--output",
            "json",
        )
    )
    files_id = files["fileSystemId"]
    assert json_of(
        cli(
            s3_endpoint,
            "s3files",
            "get-file-system",
            "--file-system-id",
            files_id,
            "--output",
            "json",
        )
    )["fileSystemId"] == files_id
    assert files_id in {
        item["fileSystemId"]
        for item in json_of(
            cli(s3_endpoint, "s3files", "list-file-systems", "--output", "json")
        )["fileSystems"]
    }
