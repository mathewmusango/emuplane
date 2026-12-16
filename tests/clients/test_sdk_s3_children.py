"""The S3 Tables and S3 Files SDK clients on the same operations the console uses."""

from __future__ import annotations

import json
import uuid


def _name(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def test_the_sdk_runs_the_s3_tables_lifecycle(sdk):
    tables = sdk("s3tables")
    bucket = _name("ops-sdk-tables")
    created = tables.create_table_bucket(name=bucket)
    arn = created["arn"]
    read = tables.get_table_bucket(tableBucketARN=arn)
    assert read["name"] == bucket
    assert bucket in {
        item["name"] for item in tables.list_table_buckets()["tableBuckets"]
    }

    namespace = "ops_sdk"
    tables.create_namespace(tableBucketARN=arn, namespace=[namespace])
    assert namespace in {
        item["namespace"][0]
        for item in tables.list_namespaces(tableBucketARN=arn)["namespaces"]
    }
    table = "events"
    tables.create_table(
        tableBucketARN=arn, namespace=namespace, name=table, format="ICEBERG"
    )
    assert table in {
        item["name"]
        for item in tables.list_tables(tableBucketARN=arn, namespace=namespace)["tables"]
    }
    described = tables.get_table(tableBucketARN=arn, namespace=namespace, name=table)
    assert described["name"] == table
    assert described["tableARN"].endswith(f"/{namespace}/{table}")

    tables.put_table_bucket_encryption(
        tableBucketARN=arn,
        encryptionConfiguration={"sseAlgorithm": "AES256"},
    )
    assert (
        tables.get_table_bucket_encryption(tableBucketARN=arn)["encryptionConfiguration"][
            "sseAlgorithm"
        ]
        == "AES256"
    )
    tables.tag_resource(resourceArn=arn, tags={"team": "ops"})
    assert tables.list_tags_for_resource(resourceArn=arn)["tags"] == {"team": "ops"}
    tables.untag_resource(resourceArn=arn, tagKeys=["team"])
    assert tables.list_tags_for_resource(resourceArn=arn)["tags"] == {}


def test_the_sdk_runs_the_s3_files_lifecycle(sdk):
    files = sdk("s3files")
    created = files.create_file_system(
        bucket=_name("ops-sdk-files-bucket"),
        roleArn="arn:aws:iam::111111111111:role/s3files",
        tags=[{"key": "Name", "value": "ops-sdk-files"}],
    )
    fs_id = created["fileSystemId"]
    assert files.get_file_system(fileSystemId=fs_id)["fileSystemId"] == fs_id
    assert fs_id in {
        item["fileSystemId"] for item in files.list_file_systems()["fileSystems"]
    }

    mount = files.create_mount_target(
        fileSystemId=fs_id,
        subnetId="subnet-0123456789abcdef0",
        securityGroups=["sg-0123456789abcdef0"],
    )
    assert mount["fileSystemId"] == fs_id
    updated = files.update_mount_target(
        mountTargetId=mount["mountTargetId"],
        securityGroups=["sg-0123456789abcdef1"],
    )
    assert updated["securityGroups"] == ["sg-0123456789abcdef1"]
    assert mount["mountTargetId"] in {
        item["mountTargetId"]
        for item in files.list_mount_targets(fileSystemId=fs_id)["mountTargets"]
    }
    files.delete_mount_target(mountTargetId=mount["mountTargetId"])

    point = files.create_access_point(
        fileSystemId=fs_id,
        tags=[{"key": "Name", "value": "ops-sdk-point"}],
    )
    assert point["accessPointId"] in {
        item["accessPointId"]
        for item in files.list_access_points(fileSystemId=fs_id)["accessPoints"]
    }
    files.delete_access_point(accessPointId=point["accessPointId"])

    policy = json.dumps({"Version": "2012-10-17", "Statement": []})
    files.put_file_system_policy(fileSystemId=fs_id, policy=policy)
    assert files.get_file_system_policy(fileSystemId=fs_id)["policy"] == policy
    files.delete_file_system_policy(fileSystemId=fs_id)

    files.put_synchronization_configuration(
        fileSystemId=fs_id,
        expirationDataRules=[{"daysAfterLastAccess": 30}],
        importDataRules=[{"prefix": "logs/", "sizeLessThan": 1024, "trigger": "onFileCreated"}],
    )
    sync = files.get_synchronization_configuration(fileSystemId=fs_id)
    assert sync["expirationDataRules"] == [{"daysAfterLastAccess": 30}]
    files.tag_resource(resourceId=fs_id, tags=[{"key": "env", "value": "lab"}])
    assert {"key": "env", "value": "lab"} in files.list_tags_for_resource(
        resourceId=fs_id
    )["tags"]
    files.untag_resource(resourceId=fs_id, tagKeys=["env"])
    assert "env" not in {
        tag["key"] for tag in files.list_tags_for_resource(resourceId=fs_id)["tags"]
    }
