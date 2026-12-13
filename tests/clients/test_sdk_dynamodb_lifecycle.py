"""The DynamoDB SDK client: the table lifecycle my-portfolio's Terraform module drives."""

from __future__ import annotations

import time
import uuid

TABLE = f"ops-sdk-dynamodb-lifecycle-{uuid.uuid4().hex[:8]}"
INDEX = "page-date-index"


def wait_for_active(ddb, name, attempts=15):
    """Poll like the AWS provider does after create_table until the table reports ACTIVE."""

    described = ddb.describe_table(TableName=name)["Table"]
    for _ in range(attempts):
        if described["TableStatus"] == "ACTIVE":
            return described
        time.sleep(0.2)
        described = ddb.describe_table(TableName=name)["Table"]
    return described


def test_the_dynamodb_client_runs_the_terraform_table_lifecycle(sdk):
    ddb = sdk("dynamodb")
    created = ddb.create_table(
        TableName=TABLE,
        BillingMode="PAY_PER_REQUEST",
        AttributeDefinitions=[
            {"AttributeName": "date", "AttributeType": "S"},
            {"AttributeName": "sk", "AttributeType": "S"},
            {"AttributeName": "page", "AttributeType": "S"},
        ],
        KeySchema=[
            {"AttributeName": "date", "KeyType": "HASH"},
            {"AttributeName": "sk", "KeyType": "RANGE"},
        ],
        GlobalSecondaryIndexes=[
            {
                "IndexName": INDEX,
                "KeySchema": [
                    {"AttributeName": "page", "KeyType": "HASH"},
                    {"AttributeName": "date", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            }
        ],
        SSESpecification={"Enabled": True},
    )
    created_table = created["TableDescription"]
    assert created_table["TableStatus"] in {"ACTIVE", "CREATING"}

    created_sse = created_table["SSEDescription"]
    assert created_sse["Status"] == "ENABLED"
    assert created_sse["SSEType"] == "KMS"
    assert created_sse["KMSMasterKeyArn"].endswith("alias/aws/dynamodb")

    described = wait_for_active(ddb, TABLE)
    assert described["TableStatus"] == "ACTIVE"
    assert [index["IndexName"] for index in described["GlobalSecondaryIndexes"]] == [INDEX]
    assert described["KeySchema"] == [
        {"AttributeName": "date", "KeyType": "HASH"},
        {"AttributeName": "sk", "KeyType": "RANGE"},
    ]

    ddb.update_time_to_live(
        TableName=TABLE,
        TimeToLiveSpecification={"Enabled": True, "AttributeName": "ttl"},
    )
    ttl = ddb.describe_time_to_live(TableName=TABLE)["TimeToLiveDescription"]
    assert ttl["TimeToLiveStatus"] == "ENABLED"
    assert ttl["AttributeName"] == "ttl"

    backup_description = ddb.describe_continuous_backups(TableName=TABLE)
    backups = backup_description["ContinuousBackupsDescription"]
    assert backups["ContinuousBackupsStatus"] == "ENABLED"
    pitr = backups["PointInTimeRecoveryDescription"]
    assert pitr["PointInTimeRecoveryStatus"] == "DISABLED"

    table_arn = described["TableArn"]
    ddb.tag_resource(
        ResourceArn=table_arn, Tags=[{"Key": "project", "Value": "my-portfolio"}]
    )
    tags = ddb.list_tags_of_resource(ResourceArn=table_arn)["Tags"]
    assert tags == [{"Key": "project", "Value": "my-portfolio"}]
