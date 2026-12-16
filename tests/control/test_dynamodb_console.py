"""The DynamoDB console actions: each one answers, and the signed client reads the same state.

The console surface is `/api/exec`; the wire surface is the emulator's own JSON protocol, so a
write made from the page is proven by a client call and the other way round.
"""

from __future__ import annotations

import json
import uuid

import signed
from conftest import ACCOUNT, api, at_least

REGION = "us-east-1"
TARGET = "DynamoDB_20120810."
HEADERS = {"Content-Type": "application/x-amz-json-1.0"}


def wire(endpoint, action, **params):
    headers = dict(HEADERS, **{"X-Amz-Target": TARGET + action})
    status, text = signed.request(
        endpoint, "dynamodb", ACCOUNT, REGION, "POST", "/", json.dumps(params), headers
    )
    return status, json.loads(text or "{}")


def exec_action(console, operation, **params):
    status, payload = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "dynamodb",
            "operation": operation,
            "params": params,
        },
    )
    assert status == 200, payload
    return payload


def action(console, operation, **params):
    payload = exec_action(console, operation, **params)
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def create(console, name):
    """A table of this test's own; a lab sweep re-runs against the one an earlier sweep left."""
    payload = exec_action(console, "create-table", TableName=name, PartitionKey="id")
    if not payload["ok"]:
        assert "ResourceInUseException" in (payload.get("body") or ""), payload
    return name


def test_create_table_is_read_back_by_the_signed_client(s3_endpoint, console):
    create(console, "ops-console-ddb-create")
    status, answer = wire(s3_endpoint, "DescribeTable", TableName="ops-console-ddb-create")
    assert status == 200, answer
    assert answer["Table"]["TableName"] == "ops-console-ddb-create"


def test_describe_table_answers_the_key_schema(console):
    create(console, "ops-console-ddb-describe")
    table = action(console, "describe-table", TableName="ops-console-ddb-describe")["Table"]
    assert table["KeySchema"] == [{"AttributeName": "id", "KeyType": "HASH"}]
    assert table["BillingModeSummary"]["BillingMode"] == "PAY_PER_REQUEST"


def test_put_item_is_read_back_by_get_item(s3_endpoint, console):
    create(console, "ops-console-ddb-item")
    action(
        console,
        "put-item",
        TableName="ops-console-ddb-item",
        ItemJson=json.dumps({"id": "one", "value": "kept"}),
    )
    found = action(
        console, "get-item", TableName="ops-console-ddb-item", KeyJson='{"id": "one"}'
    )["Item"]
    assert found["value"] == {"S": "kept"}
    # The same item through the wire is the second surface.
    status, answer = wire(
        s3_endpoint, "GetItem", TableName="ops-console-ddb-item", Key={"id": {"S": "one"}}
    )
    assert status == 200, answer
    assert answer["Item"]["value"] == {"S": "kept"}


def test_query_returns_only_the_partition_it_asked_for(console):
    create(console, "ops-console-ddb-query")
    for item_id, payload in (("one", "first"), ("two", "second")):
        action(
            console,
            "put-item",
            TableName="ops-console-ddb-query",
            ItemJson=json.dumps({"id": item_id, "payload": payload}),
        )
    answer = action(
        console, "query", TableName="ops-console-ddb-query", KeyJson='{"id": "one"}'
    )
    assert answer["Count"] == 1
    assert answer["Items"] == [{"id": {"S": "one"}, "payload": {"S": "first"}}]


def test_update_item_sets_an_attribute_read_back_by_get(s3_endpoint, console):
    create(console, "ops-console-ddb-update")
    action(
        console,
        "put-item",
        TableName="ops-console-ddb-update",
        ItemJson=json.dumps({"id": "one", "value": "first"}),
    )
    changed = action(
        console,
        "update-item",
        TableName="ops-console-ddb-update",
        KeyJson='{"id": "one"}',
        AttributesJson='{"value": "second"}',
    )["Attributes"]
    assert changed["value"] == {"S": "second"}
    status, answer = wire(
        s3_endpoint, "GetItem", TableName="ops-console-ddb-update", Key={"id": {"S": "one"}}
    )
    assert status == 200, answer
    assert answer["Item"]["value"] == {"S": "second"}


def test_delete_item_removes_the_item_it_created(s3_endpoint, console):
    create(console, "ops-console-ddb-deleted")
    # A signed client writes it, so the delete has a target the console did not create.
    status, answer = wire(
        s3_endpoint,
        "PutItem",
        TableName="ops-console-ddb-deleted",
        Item={"id": {"S": "doomed"}},
    )
    assert status == 200, answer
    removed = action(
        console,
        "delete-item",
        TableName="ops-console-ddb-deleted",
        KeyJson='{"id": "doomed"}',
    )["Attributes"]
    assert removed == {"id": {"S": "doomed"}}
    gone = action(
        console, "get-item", TableName="ops-console-ddb-deleted", KeyJson='{"id": "doomed"}'
    )
    assert "Item" not in gone


def test_batch_write_item_puts_and_deletes(s3_endpoint, console):
    create(console, "ops-console-ddb-batch")
    action(
        console,
        "put-item",
        TableName="ops-console-ddb-batch",
        ItemJson=json.dumps({"id": "stale", "payload": "superseded"}),
    )
    answer = action(
        console,
        "batch-write-item",
        TableName="ops-console-ddb-batch",
        ItemsJson=json.dumps([{"id": "fresh", "payload": "kept"}]),
        DeleteKeysJson=json.dumps([{"id": "stale"}]),
    )
    assert answer["UnprocessedItems"] == {}
    status, fresh = wire(
        s3_endpoint, "GetItem", TableName="ops-console-ddb-batch", Key={"id": {"S": "fresh"}}
    )
    assert status == 200 and fresh["Item"]["payload"] == {"S": "kept"}
    status, stale = wire(
        s3_endpoint, "GetItem", TableName="ops-console-ddb-batch", Key={"id": {"S": "stale"}}
    )
    assert status == 200 and "Item" not in stale


def test_ttl_is_read_back_by_describe(console):
    create(console, "ops-console-ddb-ttl")
    action(
        console,
        "update-ttl",
        TableName="ops-console-ddb-ttl",
        AttributeName="expires_at",
        Enabled="true",
    )
    described = action(console, "describe-ttl", TableName="ops-console-ddb-ttl")[
        "TimeToLiveDescription"
    ]
    assert described["TimeToLiveStatus"] == "ENABLED"
    assert described["AttributeName"] == "expires_at"


def test_point_in_time_recovery_is_read_back_by_describe(console):
    create(console, "ops-console-ddb-pitr")
    action(console, "update-pitr", TableName="ops-console-ddb-pitr", Enabled="true")
    recovery = action(console, "describe-pitr", TableName="ops-console-ddb-pitr")[
        "ContinuousBackupsDescription"
    ]["PointInTimeRecoveryDescription"]
    assert recovery["PointInTimeRecoveryStatus"] == "ENABLED"


def test_tags_are_read_back_and_removed(console):
    create(console, "ops-console-ddb-tags")
    action(console, "tag-resource", TableName="ops-console-ddb-tags", TagsJson='{"team": "ops"}')
    tags = action(console, "list-tags", TableName="ops-console-ddb-tags")["Tags"]
    assert {"Key": "team", "Value": "ops"} in tags
    action(console, "untag-resource", TableName="ops-console-ddb-tags", TagKeys="team")
    assert action(console, "list-tags", TableName="ops-console-ddb-tags")["Tags"] == []


def test_delete_table_removes_the_table_it_created(s3_endpoint, console):
    create(console, "ops-console-ddb-drop")
    action(console, "delete-table", TableName="ops-console-ddb-drop")
    status, answer = wire(s3_endpoint, "DescribeTable", TableName="ops-console-ddb-drop")
    assert status == 400, answer
    assert "ResourceNotFoundException" in json.dumps(answer)


# --- DynamoDB operations brought onto the console surface ---

KINESIS_TARGET = "Kinesis_20131202."
KINESIS_STREAM = "ops-console-ddb-stream"


def unique(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def kinesis(endpoint, action, **params):
    headers = dict(HEADERS, **{"X-Amz-Target": KINESIS_TARGET + action})
    status, text = signed.request(
        endpoint, "kinesis", ACCOUNT, REGION, "POST", "/", json.dumps(params), headers
    )
    return status, json.loads(text or "{}")


def kinesis_stream_arn(endpoint):
    status, answer = kinesis(
        endpoint, "CreateStream", StreamName=KINESIS_STREAM, ShardCount=1
    )
    assert status == 200 or "ResourceInUse" in json.dumps(answer), answer
    status, answer = kinesis(endpoint, "DescribeStream", StreamName=KINESIS_STREAM)
    assert status == 200, answer
    return answer["StreamDescription"]["StreamARN"]


def s3_put(endpoint, bucket, key, body):
    status, text = signed.request(endpoint, "s3", ACCOUNT, REGION, "PUT", f"/{bucket}")
    assert status in (200, 409), (status, text)
    status, text = signed.request(
        endpoint, "s3", ACCOUNT, REGION, "PUT", f"/{bucket}/{key}", body
    )
    assert 200 <= status < 300, (status, text)


def test_create_table_takes_every_create_option(console):
    name = unique("ops-console-ddb-full")
    action(
        console,
        "create-table",
        TableName=name,
        PartitionKey="id",
        PartitionKeyType="S",
        SortKey="sk",
        SortKeyType="S",
        BillingMode="PAY_PER_REQUEST",
        TableClass="STANDARD_INFREQUENT_ACCESS",
        DeletionProtection="true",
        SSEType="KMS",
        StreamEnabled="true",
        StreamViewType="NEW_AND_OLD_IMAGES",
        OnDemandMaxRead="10",
        OnDemandMaxWrite="20",
        WarmReadUnitsPerSecond="100",
        WarmWriteUnitsPerSecond="50",
        AttributeDefinitionsJson=json.dumps([{"AttributeName": "value", "AttributeType": "S"}]),
        GlobalSecondaryIndexesJson=json.dumps(
            [
                {
                    "IndexName": "by-value",
                    "KeySchema": [{"AttributeName": "value", "KeyType": "HASH"}],
                    "Projection": {"ProjectionType": "ALL"},
                }
            ]
        ),
        ResourcePolicy=json.dumps(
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
        ),
        TagsJson='{"team": "ops"}',
    )
    described = action(console, "describe-table", TableName=name)["Table"]
    assert described["TableClassSummary"]["TableClass"] == "STANDARD_INFREQUENT_ACCESS"
    assert described["DeletionProtectionEnabled"] is True
    assert described["SSEDescription"]["Status"] == "ENABLED"
    assert described["StreamSpecification"] == {
        "StreamEnabled": True,
        "StreamViewType": "NEW_AND_OLD_IMAGES",
    }
    assert described["OnDemandThroughput"] == {
        "MaxReadRequestUnits": 10,
        "MaxWriteRequestUnits": 20,
    }
    assert described["WarmThroughput"]["ReadUnitsPerSecond"] == 100
    assert described["WarmThroughput"]["WriteUnitsPerSecond"] == 50
    assert [index["IndexName"] for index in described["GlobalSecondaryIndexes"]] == ["by-value"]
    assert {"Key": "team", "Value": "ops"} in action(
        console, "list-tags", TableName=name
    )["Tags"]
    policy = action(console, "get-resource-policy", TableName=name)
    assert "dynamodb:GetItem" in policy["Policy"]


def test_update_table_changes_capacity_throughput_class_and_protection(console):
    name = unique("ops-console-ddb-update")
    action(
        console,
        "create-table",
        TableName=name,
        PartitionKey="id",
        BillingMode="PROVISIONED",
        ReadCapacityUnits="5",
        WriteCapacityUnits="5",
    )
    updated = action(
        console,
        "update-table",
        TableName=name,
        BillingMode="PAY_PER_REQUEST",
        TableClass="STANDARD_INFREQUENT_ACCESS",
        DeletionProtection="true",
        OnDemandMaxRead="25",
        OnDemandMaxWrite="15",
        WarmReadUnitsPerSecond="200",
        WarmWriteUnitsPerSecond="100",
    )["TableDescription"]
    assert updated["BillingModeSummary"]["BillingMode"] == "PAY_PER_REQUEST"
    assert updated["TableClassSummary"]["TableClass"] == "STANDARD_INFREQUENT_ACCESS"
    assert updated["DeletionProtectionEnabled"] is True
    assert updated["OnDemandThroughput"] == {
        "MaxReadRequestUnits": 25,
        "MaxWriteRequestUnits": 15,
    }
    assert updated["WarmThroughput"]["ReadUnitsPerSecond"] == 200
    assert updated["WarmThroughput"]["WriteUnitsPerSecond"] == 100


def test_update_table_creates_and_deletes_a_global_index(console):
    name = unique("ops-console-ddb-gsi")
    action(console, "create-table", TableName=name, PartitionKey="id")
    action(
        console,
        "update-table",
        TableName=name,
        AttributeDefinitionsJson=json.dumps([{"AttributeName": "value", "AttributeType": "S"}]),
        GlobalSecondaryIndexUpdatesJson=json.dumps(
            [
                {
                    "Create": {
                        "IndexName": "by-value",
                        "KeySchema": [{"AttributeName": "value", "KeyType": "HASH"}],
                        "Projection": {"ProjectionType": "ALL"},
                    }
                }
            ]
        ),
    )
    described = action(console, "describe-table", TableName=name)["Table"]
    assert [index["IndexName"] for index in described["GlobalSecondaryIndexes"]] == ["by-value"]
    action(
        console,
        "update-table",
        TableName=name,
        GlobalSecondaryIndexUpdatesJson=json.dumps([{"Delete": {"IndexName": "by-value"}}]),
    )
    described = action(console, "describe-table", TableName=name)["Table"]
    assert not described.get("GlobalSecondaryIndexes")


def test_batch_get_item_returns_the_keys_it_was_asked_for(console):
    name = unique("ops-console-ddb-batch-get")
    action(console, "create-table", TableName=name, PartitionKey="id")
    action(console, "put-item", TableName=name, ItemJson='{"id": "one", "value": "kept"}')
    answer = action(
        console,
        "batch-get-item",
        TableName=name,
        KeysJson=json.dumps([{"id": "one"}, {"id": "absent"}]),
    )
    items = answer["Responses"][name]
    assert [item["id"]["S"] for item in items] == ["one"]


def test_transactions_round_trip_through_console_actions(console):
    name = unique("ops-console-ddb-txn")
    action(console, "create-table", TableName=name, PartitionKey="id")
    action(
        console,
        "transact-write-items",
        TransactItemsJson=json.dumps(
            [
                {
                    "Put": {
                        "TableName": name,
                        "Item": {"id": {"S": "tx"}, "value": {"S": "kept"}},
                    }
                }
            ]
        ),
    )
    found = action(
        console,
        "transact-get-items",
        TransactItemsJson=json.dumps(
            [{"Get": {"TableName": name, "Key": {"id": {"S": "tx"}}}}]
        ),
    )["Responses"][0]["Item"]
    assert found["value"] == {"S": "kept"}


def test_describe_endpoints_and_limits_answer_from_the_console(console):
    endpoints = action(console, "describe-endpoints")["Endpoints"]
    assert endpoints and endpoints[0]["Address"]
    limits = action(console, "describe-limits")
    assert limits["TableMaxReadCapacityUnits"] > 0


def test_kinesis_streaming_destinations_are_managed_from_the_console(s3_endpoint, console):
    table = unique("ops-console-ddb-kinesis")
    action(console, "create-table", TableName=table, PartitionKey="id")
    arn = kinesis_stream_arn(s3_endpoint)
    action(
        console,
        "enable-kinesis-streaming",
        TableName=table,
        StreamArn=arn,
        Precision="MILLISECOND",
    )
    destinations = action(console, "describe-kinesis-streaming", TableName=table)[
        "KinesisDataStreamDestinations"
    ]
    assert [(d["StreamArn"], d["DestinationStatus"]) for d in destinations] == [(arn, "ACTIVE")]
    action(
        console,
        "update-kinesis-streaming",
        TableName=table,
        StreamArn=arn,
        Precision="MICROSECOND",
    )
    destinations = action(console, "describe-kinesis-streaming", TableName=table)[
        "KinesisDataStreamDestinations"
    ]
    assert destinations[0]["ApproximateCreationDateTimePrecision"] == "MICROSECOND"
    action(console, "disable-kinesis-streaming", TableName=table, StreamArn=arn)
    destinations = action(console, "describe-kinesis-streaming", TableName=table)[
        "KinesisDataStreamDestinations"
    ]
    assert destinations[0]["DestinationStatus"] == "DISABLED"


def test_partiql_statements_batch_and_transaction_through_the_console(s3_endpoint, console):
    table = unique("ops-console-ddb-partiql")
    action(console, "create-table", TableName=table, PartitionKey="id")
    action(console, "put-item", TableName=table, ItemJson='{"id": "one", "value": "kept"}')
    selected = action(
        console, "execute-statement", Statement=f'SELECT * FROM "{table}" WHERE id = ?',
        ParametersJson=json.dumps([{"S": "one"}]),
    )
    assert selected["Items"][0]["id"] == {"S": "one"}
    batched = action(
        console,
        "batch-execute-statement",
        StatementsJson=json.dumps(
            [
                {"Statement": f'SELECT * FROM "{table}" WHERE id = ?', "Parameters": [{"S": "one"}]},
                {"Statement": f'SELECT * FROM "{table}" WHERE id = ?', "Parameters": [{"S": "absent"}]},
            ]
        ),
    )
    assert len(batched["Responses"]) == 2
    action(
        console,
        "execute-transaction",
        TransactStatementsJson=json.dumps(
            [
                {
                    "Statement": f'INSERT INTO "{table}" VALUE {{\'id\': ?}}',
                    "Parameters": [{"S": "tx-row"}],
                }
            ]
        ),
    )
    status, answer = wire(s3_endpoint, "GetItem", TableName=table, Key={"id": {"S": "tx-row"}})
    assert status == 200, answer
    assert answer["Item"]["id"] == {"S": "tx-row"}


def test_contributor_insights_is_managed_and_listed_from_the_console(console):
    table = unique("ops-console-ddb-ci")
    action(console, "create-table", TableName=table, PartitionKey="id")
    action(console, "update-contributor-insights", TableName=table, Action="ENABLE")
    described = action(console, "describe-contributor-insights", TableName=table)
    assert described["ContributorInsightsStatus"] == "ENABLED"
    listed = action(console, "list-contributor-insights", TableName=table)
    assert any(row["TableName"] == table for row in listed["ContributorInsightsSummaries"])


def test_resource_policy_is_put_read_and_deleted_from_the_console(console):
    table = unique("ops-console-ddb-policy")
    action(console, "create-table", TableName=table, PartitionKey="id")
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
    saved = action(console, "put-resource-policy", TableName=table, Policy=policy)
    assert saved["RevisionId"]
    fetched = action(console, "get-resource-policy", TableName=table)
    assert "dynamodb:GetItem" in fetched["Policy"]
    action(
        console,
        "delete-resource-policy",
        TableName=table,
        ExpectedRevisionId=fetched["RevisionId"],
    )
    status, refused = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "dynamodb",
            "operation": "get-resource-policy",
            "params": {"TableName": table},
        },
    )
    assert status == 400 and not refused["ok"]


def test_exports_create_describe_and_list_through_the_console(console):
    table = unique("ops-console-ddb-export")
    action(console, "create-table", TableName=table, PartitionKey="id")
    exported = action(
        console,
        "export-table-to-point-in-time",
        TableName=table,
        S3Bucket="ops-console-export-bucket",
        S3Prefix="exports/",
        ExportFormat="DYNAMODB_JSON",
    )["ExportDescription"]
    arn = exported["ExportArn"]
    assert exported["ExportStatus"] == "IN_PROGRESS"
    described = action(console, "describe-export", ExportArn=arn)["ExportDescription"]
    assert described["ExportArn"] == arn
    listed = action(console, "list-exports", TableName=table)["ExportSummaries"]
    assert any(row["ExportArn"] == arn for row in listed)


def test_imports_create_describe_and_list_through_the_console(s3_endpoint, console):
    bucket = unique("ops-console-ddb-import-bucket")
    key = "import/items.json"
    table = unique("ops-console-ddb-import")
    s3_put(
        s3_endpoint,
        bucket,
        key,
        json.dumps({"Item": {"id": {"S": "imported"}, "value": {"S": "kept"}}}) + "\n",
    )
    imported = action(
        console,
        "import-table",
        TableName=table,
        PartitionKey="id",
        S3Bucket=bucket,
        S3KeyPrefix="import/",
        InputFormat="DYNAMODB_JSON",
    )["ImportTableDescription"]
    arn = imported["ImportArn"]
    assert imported["ImportStatus"] == "IN_PROGRESS"
    described = action(console, "describe-import", ImportArn=arn)["ImportTableDescription"]
    assert described["ImportArn"] == arn
    listed = action(console, "list-imports", TableName=table)["ImportSummaryList"]
    assert any(row["ImportArn"] == arn for row in listed)
    status, answer = wire(s3_endpoint, "DescribeTable", TableName=table)
    assert status == 200, answer
    assert answer["Table"]["TableName"] == table


def test_backups_create_describe_list_restore_and_delete_through_the_console(s3_endpoint, console):
    table = unique("ops-console-ddb-backup-src")
    action(console, "create-table", TableName=table, PartitionKey="id")
    action(console, "put-item", TableName=table, ItemJson='{"id": "one", "value": "kept"}')
    backup_name = unique("backup")
    created = action(
        console, "create-backup", TableName=table, BackupName=backup_name
    )["BackupDetails"]
    arn = created["BackupArn"]
    assert created["BackupStatus"] == "AVAILABLE"
    described = action(console, "describe-backup", BackupArn=arn)["BackupDescription"]
    assert described["BackupDetails"]["BackupArn"] == arn
    listed = action(console, "list-backups", TableName=table)["BackupSummaries"]
    assert any(row["BackupArn"] == arn for row in listed)
    restored_name = unique("ops-console-ddb-restored")
    restored = action(
        console,
        "restore-table-from-backup",
        BackupArn=arn,
        TargetTableName=restored_name,
    )["TableDescription"]
    assert restored["TableName"] == restored_name
    status, restored_item = wire(
        s3_endpoint, "GetItem", TableName=restored_name, Key={"id": {"S": "one"}}
    )
    assert status == 200, restored_item
    assert restored_item["Item"]["value"] == {"S": "kept"}
    deletable = action(
        console, "create-backup", TableName=table, BackupName=unique("deletable")
    )["BackupDetails"]["BackupArn"]
    deleted = action(console, "delete-backup", BackupArn=deletable)["BackupDescription"]
    if at_least("1.5.47"):
        assert deleted["BackupDetails"]["BackupStatus"] == "DELETED"


def test_restore_to_point_in_time_through_the_console(console):
    source = unique("ops-console-ddb-pitr-src")
    target = unique("ops-console-ddb-pitr-target")
    action(console, "create-table", TableName=source, PartitionKey="id")
    action(console, "update-pitr", TableName=source, Enabled="true")
    action(console, "put-item", TableName=source, ItemJson='{"id": "one", "value": "kept"}')
    restored = action(
        console,
        "restore-table-to-point-in-time",
        SourceTableName=source,
        TargetTableName=target,
        UseLatestRestorableTime=True,
    )["TableDescription"]
    assert restored["TableName"] == target


def test_search_vectors_through_the_console(s3_endpoint, console):
    table = unique("ops-console-ddb-vectors")
    action(
        console,
        "create-table",
        TableName=table,
        PartitionKey="id",
        VectorIndexesJson=json.dumps(
            [
                {
                    "IndexName": "by-embedding",
                    "VectorAttribute": {"AttributeName": "embedding"},
                    "Dimensions": 3,
                    "DistanceFunction": "COSINE",
                    "Projection": {"ProjectionType": "ALL"},
                }
            ]
        ),
    )
    status, answer = wire(
        s3_endpoint,
        "PutItem",
        TableName=table,
        Item={
            "id": {"S": "close"},
            "embedding": {"L": [{"N": "1"}, {"N": "0"}, {"N": "0"}]},
        },
    )
    assert status == 200, answer
    results = action(
        console,
        "search-vectors",
        TableName=table,
        IndexName="by-embedding",
        SearchVectorJson="[1, 0, 0]",
        TopK="5",
    )["SearchResults"]
    assert results and results[0]["Item"]["id"] == {"S": "close"}
