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
    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "AllowCreateRepository",
                    "Effect": "Allow",
                    "Principal": {"AWS": "arn:aws:iam::111111111111:root"},
                    "Action": ["ecr:CreateRepository"],
                }
            ],
        }
    )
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


def test_the_cli_runs_the_kms_key_lifecycle(s3_endpoint):
    description = f"ops-cli-kms-{uuid.uuid4().hex[:8]}"
    created = json_of(
        cli(
            s3_endpoint,
            "kms",
            "create-key",
            "--description",
            description,
            "--output",
            "json",
        )
    )
    key = created["KeyMetadata"]["KeyId"]
    assert key in {
        entry["KeyId"]
        for entry in json_of(cli(s3_endpoint, "kms", "list-keys", "--output", "json"))[
            "Keys"
        ]
    }
    assert (
        json_of(
            cli(
                s3_endpoint,
                "kms",
                "describe-key",
                "--key-id",
                key,
                "--output",
                "json",
            )
        )["KeyMetadata"]["Description"]
        == description
    )

    alias = f"alias/ops-cli-{uuid.uuid4().hex[:8]}"
    assert (
        cli(
            s3_endpoint,
            "kms",
            "create-alias",
            "--alias-name",
            alias,
            "--target-key-id",
            key,
        ).returncode
        == 0
    )
    assert alias in {
        entry["AliasName"]
        for entry in json_of(cli(s3_endpoint, "kms", "list-aliases", "--output", "json"))[
            "Aliases"
        ]
    }
    assert (
        cli(
            s3_endpoint,
            "kms",
            "tag-resource",
            "--key-id",
            key,
            "--tags",
            "TagKey=env,TagValue=ops",
        ).returncode
        == 0
    )
    assert {"TagKey": "env", "TagValue": "ops"} in json_of(
        cli(
            s3_endpoint,
            "kms",
            "list-resource-tags",
            "--key-id",
            key,
            "--output",
            "json",
        )
    )["Tags"]
    assert (
        cli(
            s3_endpoint,
            "kms",
            "untag-resource",
            "--key-id",
            key,
            "--tag-keys",
            "env",
        ).returncode
        == 0
    )
    assert "Plaintext" in json_of(
        cli(
            s3_endpoint,
            "kms",
            "generate-random",
            "--number-of-bytes",
            "16",
            "--output",
            "json",
        )
    )
    assert cli(
        s3_endpoint, "kms", "disable-key", "--key-id", key
    ).returncode == 0
    assert cli(s3_endpoint, "kms", "enable-key", "--key-id", key).returncode == 0
    assert (
        cli(
            s3_endpoint,
            "kms",
            "schedule-key-deletion",
            "--key-id",
            key,
            "--pending-window-in-days",
            "7",
        ).returncode
        == 0
    )
    assert (
        cli(s3_endpoint, "kms", "cancel-key-deletion", "--key-id", key).returncode
        == 0
    )
    assert cli(s3_endpoint, "kms", "enable-key", "--key-id", key).returncode == 0


def test_the_cli_runs_the_acm_certificate_lifecycle(s3_endpoint):
    name = f"ops-cli-acm-{uuid.uuid4().hex[:8]}.emuplane.test"
    arn = json_of(
        cli(
            s3_endpoint,
            "acm",
            "request-certificate",
            "--domain-name",
            name,
            "--output",
            "json",
        )
    )["CertificateArn"]
    described = json_of(
        cli(
            s3_endpoint,
            "acm",
            "describe-certificate",
            "--certificate-arn",
            arn,
            "--output",
            "json",
        )
    )["Certificate"]
    assert described["DomainName"] == name
    assert arn in {
        item["CertificateArn"]
        for item in json_of(
            cli(s3_endpoint, "acm", "list-certificates", "--output", "json")
        )["CertificateSummaryList"]
    }
    assert (
        cli(
            s3_endpoint,
            "acm",
            "add-tags-to-certificate",
            "--certificate-arn",
            arn,
            "--tags",
            "Key=env,Value=ops",
        ).returncode
        == 0
    )
    assert {"Key": "env", "Value": "ops"} in json_of(
        cli(
            s3_endpoint,
            "acm",
            "list-tags-for-certificate",
            "--certificate-arn",
            arn,
            "--output",
            "json",
        )
    )["Tags"]
    assert (
        cli(
            s3_endpoint,
            "acm",
            "remove-tags-from-certificate",
            "--certificate-arn",
            arn,
            "--tags",
            "Key=env",
        ).returncode
        == 0
    )
    assert json_of(
        cli(
            s3_endpoint,
            "acm",
            "get-certificate",
            "--certificate-arn",
            arn,
            "--output",
            "json",
        )
    )["Certificate"].startswith("-----BEGIN CERTIFICATE-----")


def test_the_cli_runs_the_cloudcontrol_resource_lifecycle(s3_endpoint):
    bucket = f"ops-cli-cc-{uuid.uuid4().hex[:8]}"
    created = json_of(
        cli(
            s3_endpoint,
            "cloudcontrol",
            "create-resource",
            "--type-name",
            "AWS::S3::Bucket",
            "--desired-state",
            json.dumps({"BucketName": bucket}),
            "--output",
            "json",
        )
    )["ProgressEvent"]
    assert created["OperationStatus"] == "SUCCESS"
    token = created["RequestToken"]
    assert (
        json_of(
            cli(
                s3_endpoint,
                "cloudcontrol",
                "get-resource-request-status",
                "--request-token",
                token,
                "--output",
                "json",
            )
        )["ProgressEvent"]["Identifier"]
        == bucket
    )
    assert json.loads(
        json_of(
            cli(
                s3_endpoint,
                "cloudcontrol",
                "get-resource",
                "--type-name",
                "AWS::S3::Bucket",
                "--identifier",
                bucket,
                "--output",
                "json",
            )
        )["ResourceDescription"]["Properties"]
    )["BucketName"] == bucket
    assert bucket in {
        item["Identifier"]
        for item in json_of(
            cli(
                s3_endpoint,
                "cloudcontrol",
                "list-resources",
                "--type-name",
                "AWS::S3::Bucket",
                "--output",
                "json",
            )
        )["ResourceDescriptions"]
    }
    assert (
        cli(
            s3_endpoint,
            "cloudcontrol",
            "update-resource",
            "--type-name",
            "AWS::S3::Bucket",
            "--identifier",
            bucket,
            "--patch-document",
            json.dumps([{"op": "add", "path": "/Versioning", "value": "Enabled"}]),
        ).returncode
        == 0
    )
    assert (
        cli(
            s3_endpoint,
            "cloudcontrol",
            "delete-resource",
            "--type-name",
            "AWS::S3::Bucket",
            "--identifier",
            bucket,
        ).returncode
        == 0
    )


def test_the_cli_runs_the_cloudtrail_trail_lifecycle(s3_endpoint):
    name = f"ops-cli-trail-{uuid.uuid4().hex[:8]}"
    assert (
        cli(
            s3_endpoint,
            "cloudtrail",
            "create-trail",
            "--name",
            name,
            "--s3-bucket-name",
            "ops-cli-cloudtrail-bucket",
        ).returncode
        == 0
    )
    trail = json_of(
        cli(
            s3_endpoint,
            "cloudtrail",
            "get-trail",
            "--name",
            name,
            "--output",
            "json",
        )
    )["Trail"]
    assert trail["Name"] == name
    assert name in {
        item["Name"]
        for item in json_of(
            cli(s3_endpoint, "cloudtrail", "list-trails", "--output", "json")
        )["Trails"]
    }
    assert cli(
        s3_endpoint,
        "cloudtrail",
        "update-trail",
        "--name",
        name,
        "--s3-key-prefix",
        "ops/",
    ).returncode == 0
    assert cli(
        s3_endpoint, "cloudtrail", "start-logging", "--name", name
    ).returncode == 0
    assert json_of(
        cli(
            s3_endpoint,
            "cloudtrail",
            "get-trail-status",
            "--name",
            name,
            "--output",
            "json",
        )
    )["IsLogging"] is True
    assert cli(
        s3_endpoint, "cloudtrail", "stop-logging", "--name", name
    ).returncode == 0
    assert (
        cli(
            s3_endpoint,
            "cloudtrail",
            "add-tags",
            "--resource-id",
            trail["TrailARN"],
            "--tags-list",
            "Key=env,Value=ops",
        ).returncode
        == 0
    )
    assert {"Key": "env", "Value": "ops"} in json_of(
        cli(
            s3_endpoint,
            "cloudtrail",
            "list-tags",
            "--resource-id-list",
            trail["TrailARN"],
            "--output",
            "json",
        )
    )["ResourceTagList"][0]["TagsList"]
    assert cli(
        s3_endpoint, "cloudtrail", "delete-trail", "--name", name
    ).returncode == 0


def test_the_cli_runs_the_ebs_volume_and_snapshot_lifecycle(s3_endpoint):
    created = json_of(
        cli(
            s3_endpoint,
            "ec2",
            "create-volume",
            "--availability-zone",
            "us-east-1a",
            "--size",
            "8",
            "--volume-type",
            "gp3",
            "--output",
            "json",
        )
    )
    volume = created["VolumeId"]
    assert volume.startswith("vol-")
    assert json_of(
        cli(
            s3_endpoint,
            "ec2",
            "describe-volumes",
            "--volume-ids",
            volume,
            "--output",
            "json",
        )
    )["Volumes"][0]["VolumeId"] == volume
    assert json_of(
        cli(
            s3_endpoint,
            "ec2",
            "modify-volume",
            "--volume-id",
            volume,
            "--size",
            "16",
            "--output",
            "json",
        )
    )["VolumeModification"]["ModificationState"] == "completed"
    assert json_of(
        cli(
            s3_endpoint,
            "ec2",
            "describe-volumes-modifications",
            "--volume-ids",
            volume,
            "--output",
            "json",
        )
    )["VolumesModifications"][0]["VolumeId"] == volume
    snapshot = json_of(
        cli(
            s3_endpoint,
            "ec2",
            "create-snapshot",
            "--volume-id",
            volume,
            "--description",
            "ops cli snapshot",
            "--output",
            "json",
        )
    )["SnapshotId"]
    assert json_of(
        cli(
            s3_endpoint,
            "ec2",
            "describe-snapshots",
            "--snapshot-ids",
            snapshot,
            "--output",
            "json",
        )
    )["Snapshots"][0]["State"] == "completed"
    assert cli(
        s3_endpoint, "ec2", "delete-snapshot", "--snapshot-id", snapshot
    ).returncode == 0
    assert cli(
        s3_endpoint, "ec2", "delete-volume", "--volume-id", volume
    ).returncode == 0


def test_the_cli_runs_the_route53_zone_lifecycle(s3_endpoint):
    name = f"ops-cli-{uuid.uuid4().hex[:8]}.example.com."
    zone = json_of(
        cli(
            s3_endpoint,
            "route53",
            "create-hosted-zone",
            "--name",
            name,
            "--caller-reference",
            f"ops-cli-{uuid.uuid4().hex}",
            "--output",
            "json",
        )
    )["HostedZone"]["Id"].rsplit("/", 1)[-1]
    assert name in json_of(
        cli(
            s3_endpoint,
            "route53",
            "get-hosted-zone",
            "--id",
            zone,
            "--output",
            "json",
        )
    )["HostedZone"]["Name"]
    record = f"www.{name}"
    change = json_of(
        cli(
            s3_endpoint,
            "route53",
            "change-resource-record-sets",
            "--hosted-zone-id",
            zone,
            "--change-batch",
            json.dumps(
                {
                    "Changes": [
                        {
                            "Action": "UPSERT",
                            "ResourceRecordSet": {
                                "Name": record,
                                "Type": "A",
                                "TTL": 300,
                                "ResourceRecords": [{"Value": "192.0.2.20"}],
                            },
                        }
                    ]
                }
            ),
            "--output",
            "json",
        )
    )["ChangeInfo"]
    assert record in str(
        json_of(
            cli(
                s3_endpoint,
                "route53",
                "list-resource-record-sets",
                "--hosted-zone-id",
                zone,
                "--output",
                "json",
            )
        )
    )
    assert change["Id"]
    assert cli(
        s3_endpoint,
        "route53",
        "change-tags-for-resource",
        "--resource-type",
        "hostedzone",
        "--resource-id",
        zone,
        "--add-tags",
        "Key=env,Value=ops",
    ).returncode == 0
    assert {"Key": "env", "Value": "ops"} in json_of(
        cli(
            s3_endpoint,
            "route53",
            "list-tags-for-resource",
            "--resource-type",
            "hostedzone",
            "--resource-id",
            zone,
            "--output",
            "json",
        )
    )["ResourceTagSet"]["Tags"]
    cli(
        s3_endpoint,
        "route53",
        "change-resource-record-sets",
        "--hosted-zone-id",
        zone,
        "--change-batch",
        json.dumps(
            {
                "Changes": [
                    {
                        "Action": "DELETE",
                        "ResourceRecordSet": {
                            "Name": record,
                            "Type": "A",
                            "TTL": 300,
                            "ResourceRecords": [{"Value": "192.0.2.20"}],
                        },
                    }
                ]
            }
        ),
    )
    assert cli(
        s3_endpoint, "route53", "delete-hosted-zone", "--id", zone
    ).returncode == 0


def test_the_cli_runs_the_signer_profile_lifecycle(s3_endpoint):
    profile = f"ops_cli_signer_{uuid.uuid4().hex[:8]}"
    assert cli(
        s3_endpoint,
        "signer",
        "put-signing-profile",
        "--profile-name",
        profile,
        "--platform-id",
        "AWSLambda-SHA384-ECDSA",
    ).returncode == 0
    assert json_of(
        cli(
            s3_endpoint,
            "signer",
            "get-signing-profile",
            "--profile-name",
            profile,
            "--output",
            "json",
        )
    )["profileName"] == profile
    account = json_of(
        cli(s3_endpoint, "sts", "get-caller-identity", "--output", "json")
    )["Account"]
    statement = f"ops_cli_statement_{uuid.uuid4().hex[:8]}"
    assert cli(
        s3_endpoint,
        "signer",
        "add-profile-permission",
        "--profile-name",
        profile,
        "--statement-id",
        statement,
        "--principal",
        account,
        "--action",
        "signer:StartSigningJob",
    ).returncode == 0
    listed = json_of(
        cli(
            s3_endpoint,
            "signer",
            "list-profile-permissions",
            "--profile-name",
            profile,
            "--output",
            "json",
        )
    )
    assert statement in {
        permission["statementId"] for permission in listed["permissions"]
    }
    assert cli(
        s3_endpoint,
        "signer",
        "remove-profile-permission",
        "--profile-name",
        profile,
        "--statement-id",
        statement,
        "--revision-id",
        listed["revisionId"],
    ).returncode == 0
    assert cli(
        s3_endpoint,
        "signer",
        "cancel-signing-profile",
        "--profile-name",
        profile,
    ).returncode == 0
