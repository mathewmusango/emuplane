"""The DynamoDB SDK client across every operation the emulator supports.

The wire tests sign with the control's own helper; this module drives the same
operations through botocore, so a request shape or response the console relies on
is proven with the client a user actually holds.
"""

from __future__ import annotations

import json
import os
import re
import time
import uuid
from pathlib import Path

import botocore.exceptions

ROOT = Path(__file__).resolve().parent.parent.parent
EMULATOR = Path(os.environ.get("EP_EMULATOR_SRC") or ROOT.parent / "ministack-src")


def at_least(version):
    project = EMULATOR / "pyproject.toml"
    if not project.is_file():
        return False
    found = re.search(r'^version = "([^"]+)"', project.read_text(encoding="utf-8"), re.MULTILINE)
    if not found:
        return False
    have = found.group(1)
    return tuple(int(part) for part in re.findall(r"\d+", have)[:3]) >= tuple(
        int(part) for part in re.findall(r"\d+", version)[:3]
    )


def name(prefix: str) -> str:
    return f"ops-sdk-ddb-{prefix}-{uuid.uuid4().hex[:8]}"


def make_table(ddb, prefix: str, **extra) -> str:
    table = name(prefix)
    params = {
        "TableName": table,
        "BillingMode": "PAY_PER_REQUEST",
        "KeySchema": [{"AttributeName": "id", "KeyType": "HASH"}],
        "AttributeDefinitions": [{"AttributeName": "id", "AttributeType": "S"}],
    }
    params.update(extra)
    ddb.create_table(**params)
    return table


def test_list_tables_and_create_table_with_every_option(sdk):
    ddb = sdk("dynamodb")
    table = name("full")
    ddb.create_table(
        TableName=table,
        BillingMode="PAY_PER_REQUEST",
        KeySchema=[
            {"AttributeName": "id", "KeyType": "HASH"},
            {"AttributeName": "sk", "KeyType": "RANGE"},
        ],
        AttributeDefinitions=[
            {"AttributeName": "id", "AttributeType": "S"},
            {"AttributeName": "sk", "AttributeType": "S"},
            {"AttributeName": "value", "AttributeType": "S"},
            {"AttributeName": "lsk", "AttributeType": "S"},
        ],
        GlobalSecondaryIndexes=[
            {
                "IndexName": "by-value",
                "KeySchema": [{"AttributeName": "value", "KeyType": "HASH"}],
                "Projection": {"ProjectionType": "ALL"},
            }
        ],
        LocalSecondaryIndexes=[
            {
                "IndexName": "by-lsk",
                "KeySchema": [
                    {"AttributeName": "id", "KeyType": "HASH"},
                    {"AttributeName": "lsk", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "KEYS_ONLY"},
            }
        ],
        StreamSpecification={"StreamEnabled": True, "StreamViewType": "NEW_AND_OLD_IMAGES"},
        SSESpecification={"Enabled": True, "SSEType": "KMS"},
        Tags=[{"Key": "team", "Value": "ops"}],
        TableClass="STANDARD_INFREQUENT_ACCESS",
        DeletionProtectionEnabled=True,
        OnDemandThroughput={"MaxReadRequestUnits": 20, "MaxWriteRequestUnits": 10},
        WarmThroughput={"ReadUnitsPerSecond": 100, "WriteUnitsPerSecond": 50},
        VectorIndexes=[
            {
                "IndexName": "by-embedding",
                "VectorAttribute": {"AttributeName": "embedding"},
                "Dimensions": 3,
                "DistanceFunction": "COSINE",
                "Projection": {"ProjectionType": "ALL"},
            }
        ],
    )
    assert table in ddb.list_tables()["TableNames"]
    described = ddb.describe_table(TableName=table)["Table"]
    assert described["TableStatus"] in {"ACTIVE", "CREATING"}
    assert described["TableClassSummary"]["TableClass"] == "STANDARD_INFREQUENT_ACCESS"
    assert described["DeletionProtectionEnabled"] is True
    assert described["SSEDescription"]["Status"] == "ENABLED"
    assert [index["IndexName"] for index in described["GlobalSecondaryIndexes"]] == ["by-value"]
    assert [index["IndexName"] for index in described["LocalSecondaryIndexes"]] == ["by-lsk"]
    assert described["StreamSpecification"]["StreamViewType"] == "NEW_AND_OLD_IMAGES"
    assert described["OnDemandThroughput"] == {
        "MaxReadRequestUnits": 20,
        "MaxWriteRequestUnits": 10,
    }
    assert described["WarmThroughput"]["ReadUnitsPerSecond"] == 100
    assert [index["IndexName"] for index in described["VectorIndexes"]] == ["by-embedding"]


def test_update_table_updates_settings_and_indexes(sdk):
    ddb = sdk("dynamodb")
    table = make_table(
        ddb,
        "update",
        VectorIndexes=[
            {
                "IndexName": "seed-index",
                "VectorAttribute": {"AttributeName": "seed_embedding"},
                "Dimensions": 3,
                "DistanceFunction": "COSINE",
                "Projection": {"ProjectionType": "ALL"},
            }
        ],
    )
    updated = ddb.update_table(
        TableName=table,
        TableClass="STANDARD_INFREQUENT_ACCESS",
        DeletionProtectionEnabled=True,
        OnDemandThroughput={"MaxReadRequestUnits": 30, "MaxWriteRequestUnits": 15},
        WarmThroughput={"ReadUnitsPerSecond": 200, "WriteUnitsPerSecond": 100},
        SSESpecification={"Enabled": True, "SSEType": "KMS"},
        StreamSpecification={"StreamEnabled": True, "StreamViewType": "NEW_IMAGE"},
        AttributeDefinitions=[{"AttributeName": "value", "AttributeType": "S"}],
        GlobalSecondaryIndexUpdates=[
            {
                "Create": {
                    "IndexName": "by-value",
                    "KeySchema": [{"AttributeName": "value", "KeyType": "HASH"}],
                    "Projection": {"ProjectionType": "ALL"},
                }
            }
        ],
    )["TableDescription"]
    assert updated["TableClassSummary"]["TableClass"] == "STANDARD_INFREQUENT_ACCESS"
    assert updated["DeletionProtectionEnabled"] is True
    assert updated["StreamSpecification"]["StreamViewType"] == "NEW_IMAGE"
    assert [index["IndexName"] for index in updated["GlobalSecondaryIndexes"]] == ["by-value"]

    ddb.update_table(
        TableName=table,
        GlobalSecondaryIndexUpdates=[{"Delete": {"IndexName": "by-value"}}],
    )
    assert not ddb.describe_table(TableName=table)["Table"].get("GlobalSecondaryIndexes")

    ddb.update_table(
        TableName=table,
        VectorIndexUpdates=[{"Delete": {"IndexName": "seed-index"}}],
    )
    assert not ddb.describe_table(TableName=table)["Table"].get("VectorIndexes")
    ddb.update_table(
        TableName=table,
        VectorIndexUpdates=[
            {
                "Create": {
                    "IndexName": "by-embedding",
                    "VectorAttribute": {"AttributeName": "embedding"},
                    "Dimensions": 3,
                    "DistanceFunction": "COSINE",
                    "Projection": {"ProjectionType": "ALL"},
                }
            }
        ],
    )
    tables = ddb.describe_table(TableName=table)["Table"]
    assert [index["IndexName"] for index in tables["VectorIndexes"]] == ["by-embedding"]


def test_delete_table_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "delete")
    ddb.delete_table(TableName=table)
    try:
        ddb.describe_table(TableName=table)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceNotFoundException"
    else:
        raise AssertionError("the deleted table was still described")


def test_item_lifecycle_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "items")
    ddb.put_item(TableName=table, Item={"id": {"S": "one"}, "value": {"S": "first"}})
    assert ddb.get_item(TableName=table, Key={"id": {"S": "one"}})["Item"]["value"] == {
        "S": "first"
    }
    changed = ddb.update_item(
        TableName=table,
        Key={"id": {"S": "one"}},
        UpdateExpression="SET #v = :v",
        ExpressionAttributeNames={"#v": "value"},
        ExpressionAttributeValues={":v": {"S": "second"}},
        ReturnValues="ALL_NEW",
    )
    assert changed["Attributes"]["value"] == {"S": "second"}
    removed = ddb.delete_item(
        TableName=table, Key={"id": {"S": "one"}}, ReturnValues="ALL_OLD"
    )
    assert removed["Attributes"]["value"] == {"S": "second"}
    assert "Item" not in ddb.get_item(TableName=table, Key={"id": {"S": "one"}})


def test_scan_and_query_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "read")
    ddb.put_item(TableName=table, Item={"id": {"S": "one"}, "value": {"S": "first"}})
    ddb.put_item(TableName=table, Item={"id": {"S": "two"}, "value": {"S": "second"}})
    scanned = ddb.scan(TableName=table)["Items"]
    assert len(scanned) == 2
    queried = ddb.query(
        TableName=table,
        KeyConditionExpression="id = :id",
        ExpressionAttributeValues={":id": {"S": "one"}},
    )["Items"]
    assert [item["id"]["S"] for item in queried] == ["one"]


def test_batch_write_and_batch_get_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "batch")
    ddb.batch_write_item(
        RequestItems={
            table: [
                {
                    "PutRequest": {
                        "Item": {"id": {"S": "one"}, "value": {"S": "first"}}
                    }
                },
                {
                    "PutRequest": {
                        "Item": {"id": {"S": "two"}, "value": {"S": "second"}}
                    }
                },
            ]
        }
    )
    found = ddb.batch_get_item(
        RequestItems={table: {"Keys": [{"id": {"S": "one"}}, {"id": {"S": "two"}}]}}
    )["Responses"][table]
    assert sorted(item["value"]["S"] for item in found) == ["first", "second"]


def test_transactions_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "transactions")
    ddb.transact_write_items(
        TransactItems=[
            {
                "Put": {
                    "TableName": table,
                    "Item": {"id": {"S": "tx"}, "value": {"S": "kept"}},
                }
            }
        ]
    )
    responses = ddb.transact_get_items(
        TransactItems=[{"Get": {"TableName": table, "Key": {"id": {"S": "tx"}}}}]
    )["Responses"]
    assert responses[0]["Item"]["value"] == {"S": "kept"}


def test_ttl_and_point_in_time_recovery_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "backups")
    ddb.update_time_to_live(
        TableName=table,
        TimeToLiveSpecification={"Enabled": True, "AttributeName": "expires_at"},
    )
    ttl = ddb.describe_time_to_live(TableName=table)["TimeToLiveDescription"]
    assert ttl["TimeToLiveStatus"] == "ENABLED"
    ddb.update_continuous_backups(
        TableName=table,
        PointInTimeRecoverySpecification={"PointInTimeRecoveryEnabled": True},
    )
    recovery = ddb.describe_continuous_backups(TableName=table)[
        "ContinuousBackupsDescription"
    ]["PointInTimeRecoveryDescription"]
    assert recovery["PointInTimeRecoveryStatus"] == "ENABLED"


def test_describe_endpoints_and_limits_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    assert ddb.describe_endpoints()["Endpoints"]
    limits = ddb.describe_limits()
    assert limits["AccountMaxReadCapacityUnits"] > 0
    assert limits["TableMaxWriteCapacityUnits"] > 0


def test_tags_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "tags")
    arn = ddb.describe_table(TableName=table)["Table"]["TableArn"]
    ddb.tag_resource(ResourceArn=arn, Tags=[{"Key": "team", "Value": "ops"}])
    assert ddb.list_tags_of_resource(ResourceArn=arn)["Tags"] == [
        {"Key": "team", "Value": "ops"}
    ]
    ddb.untag_resource(ResourceArn=arn, TagKeys=["team"])
    assert ddb.list_tags_of_resource(ResourceArn=arn)["Tags"] == []


def test_kinesis_streaming_destinations_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    kinesis = sdk("kinesis")
    table = make_table(ddb, "kinesis")
    stream_name = name("stream")
    kinesis.create_stream(StreamName=stream_name, ShardCount=1)
    stream_arn = kinesis.describe_stream(StreamName=stream_name)["StreamDescription"][
        "StreamARN"
    ]
    ddb.enable_kinesis_streaming_destination(TableName=table, StreamArn=stream_arn)
    described = ddb.describe_kinesis_streaming_destination(TableName=table)[
        "KinesisDataStreamDestinations"
    ]
    assert [(row["StreamArn"], row["DestinationStatus"]) for row in described] == [
        (stream_arn, "ACTIVE")
    ]
    ddb.update_kinesis_streaming_destination(
        TableName=table,
        StreamArn=stream_arn,
        UpdateKinesisStreamingConfiguration={
            "ApproximateCreationDateTimePrecision": "MICROSECOND"
        },
    )
    described = ddb.describe_kinesis_streaming_destination(TableName=table)[
        "KinesisDataStreamDestinations"
    ]
    assert described[0]["ApproximateCreationDateTimePrecision"] == "MICROSECOND"
    ddb.disable_kinesis_streaming_destination(TableName=table, StreamArn=stream_arn)
    described = ddb.describe_kinesis_streaming_destination(TableName=table)[
        "KinesisDataStreamDestinations"
    ]
    assert described[0]["DestinationStatus"] == "DISABLED"


def test_partiql_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "partiql")
    ddb.put_item(TableName=table, Item={"id": {"S": "one"}, "value": {"S": "kept"}})
    selected = ddb.execute_statement(
        Statement=f'SELECT * FROM "{table}" WHERE id = ?',
        Parameters=[{"S": "one"}],
    )
    assert selected["Items"][0]["value"] == {"S": "kept"}
    batched = ddb.batch_execute_statement(
        Statements=[
            {
                "Statement": f'SELECT * FROM "{table}" WHERE id = ?',
                "Parameters": [{"S": "one"}],
            },
            {
                "Statement": f'SELECT * FROM "{table}" WHERE id = ?',
                "Parameters": [{"S": "absent"}],
            },
        ]
    )
    assert len(batched["Responses"]) == 2
    ddb.execute_transaction(
        TransactStatements=[
            {
                "Statement": f'INSERT INTO "{table}" VALUE {{\'id\': ?}}',
                "Parameters": [{"S": "tx-row"}],
            }
        ]
    )
    assert ddb.get_item(TableName=table, Key={"id": {"S": "tx-row"}})["Item"]["id"] == {
        "S": "tx-row"
    }


def test_contributor_insights_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "insights")
    ddb.update_contributor_insights(TableName=table, ContributorInsightsAction="ENABLE")
    assert (
        ddb.describe_contributor_insights(TableName=table)["ContributorInsightsStatus"]
        == "ENABLED"
    )
    listed = ddb.list_contributor_insights(TableName=table)[
        "ContributorInsightsSummaries"
    ]
    assert any(row["TableName"] == table for row in listed)


def test_resource_policy_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "policy")
    arn = ddb.describe_table(TableName=table)["Table"]["TableArn"]
    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Effect": "Allow",
                    "Principal": {"AWS": "*"},
                    "Action": "dynamodb:GetItem",
                    "Resource": "*",
                }
            ],
        }
    )
    ddb.put_resource_policy(ResourceArn=arn, Policy=policy)
    fetched = ddb.get_resource_policy(ResourceArn=arn)
    assert "dynamodb:GetItem" in fetched["Policy"]
    ddb.delete_resource_policy(
        ResourceArn=arn, ExpectedRevisionId=fetched["RevisionId"]
    )
    try:
        ddb.get_resource_policy(ResourceArn=arn)
    except botocore.exceptions.ClientError as error:
        assert "PolicyNotFoundException" in error.response["Error"]["Code"]
    else:
        raise AssertionError("the deleted policy was still returned")


def test_backups_and_restores_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "backup-src")
    ddb.put_item(TableName=table, Item={"id": {"S": "one"}, "value": {"S": "kept"}})
    created = ddb.create_backup(
        TableName=table, BackupName=name("backup")
    )["BackupDetails"]
    backup_arn = created["BackupArn"]
    assert created["BackupStatus"] == "AVAILABLE"
    assert ddb.describe_backup(BackupArn=backup_arn)["BackupDescription"]["BackupDetails"][
        "BackupArn"
    ] == backup_arn
    assert any(
        row["BackupArn"] == backup_arn
        for row in ddb.list_backups(TableName=table)["BackupSummaries"]
    )
    target = name("restored")
    restored = ddb.restore_table_from_backup(
        BackupArn=backup_arn, TargetTableName=target
    )["TableDescription"]
    assert restored["TableName"] == target
    assert ddb.get_item(TableName=target, Key={"id": {"S": "one"}})["Item"]["value"] == {
        "S": "kept"
    }

    ddb.update_continuous_backups(
        TableName=table,
        PointInTimeRecoverySpecification={"PointInTimeRecoveryEnabled": True},
    )
    pitr_target = name("pitr")
    restored_pitr = ddb.restore_table_to_point_in_time(
        SourceTableName=table,
        TargetTableName=pitr_target,
        UseLatestRestorableTime=True,
    )["TableDescription"]
    assert restored_pitr["TableName"] == pitr_target

    deletable = ddb.create_backup(TableName=table, BackupName=name("deletable"))[
        "BackupDetails"
    ]["BackupArn"]
    deleted = ddb.delete_backup(BackupArn=deletable)["BackupDescription"]
    if at_least("1.5.47"):
        assert deleted["BackupDetails"]["BackupStatus"] == "DELETED"


def test_exports_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(ddb, "export")
    arn = ddb.describe_table(TableName=table)["Table"]["TableArn"]
    exported = ddb.export_table_to_point_in_time(
        TableArn=arn, S3Bucket="ops-sdk-export-bucket", S3Prefix="exports/"
    )["ExportDescription"]
    export_arn = exported["ExportArn"]
    assert exported["ExportStatus"] == "IN_PROGRESS"
    assert ddb.describe_export(ExportArn=export_arn)["ExportDescription"]["ExportArn"] == export_arn
    assert any(
        row["ExportArn"] == export_arn
        for row in ddb.list_exports(TableArn=arn)["ExportSummaries"]
    )


def test_imports_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    s3 = sdk("s3")
    bucket = name("import-bucket")
    s3.create_bucket(Bucket=bucket)
    s3.put_object(
        Bucket=bucket,
        Key="import/items.json",
        Body=json.dumps(
            {"Item": {"id": {"S": "imported"}, "value": {"S": "kept"}}}
        ),
    )
    table = name("import")
    imported = ddb.import_table(
        S3BucketSource={"S3Bucket": bucket, "S3KeyPrefix": "import/"},
        InputFormat="DYNAMODB_JSON",
        TableCreationParameters={
            "TableName": table,
            "BillingMode": "PAY_PER_REQUEST",
            "KeySchema": [{"AttributeName": "id", "KeyType": "HASH"}],
            "AttributeDefinitions": [{"AttributeName": "id", "AttributeType": "S"}],
        },
    )["ImportTableDescription"]
    import_arn = imported["ImportArn"]
    assert imported["ImportStatus"] == "IN_PROGRESS"
    assert ddb.describe_import(ImportArn=import_arn)["ImportTableDescription"][
        "ImportArn"
    ] == import_arn
    assert any(
        row["ImportArn"] == import_arn
        for row in ddb.list_imports(TableArn=imported["TableArn"])["ImportSummaryList"]
    )
    deadline = time.time() + 6
    status = "IN_PROGRESS"
    while time.time() < deadline and status == "IN_PROGRESS":
        status = ddb.describe_import(ImportArn=import_arn)["ImportTableDescription"][
            "ImportStatus"
        ]
        if status == "IN_PROGRESS":
            time.sleep(0.2)
    assert status == "COMPLETED", status


def test_search_vectors_through_the_sdk(sdk):
    ddb = sdk("dynamodb")
    table = make_table(
        ddb,
        "vectors",
        VectorIndexes=[
            {
                "IndexName": "by-embedding",
                "VectorAttribute": {"AttributeName": "embedding"},
                "Dimensions": 3,
                "DistanceFunction": "COSINE",
                "Projection": {"ProjectionType": "ALL"},
            }
        ],
    )
    ddb.put_item(
        TableName=table,
        Item={
            "id": {"S": "close"},
            "embedding": {"L": [{"N": "1"}, {"N": "0"}, {"N": "0"}]},
        },
    )
    results = ddb.search_vectors(
        TableName=table,
        IndexName="by-embedding",
        SearchVector=[{"N": "1"}, {"N": "0"}, {"N": "0"}],
        TopK=5,
    )["SearchResults"]
    assert results and results[0]["Item"]["id"] == {"S": "close"}
