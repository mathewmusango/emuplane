"""The DynamoDB console actions: each one answers, and the signed client reads the same state.

The console surface is `/api/exec`; the wire surface is the emulator's own JSON protocol, so a
write made from the page is proven by a client call and the other way round.
"""

from __future__ import annotations

import json

import signed
from conftest import ACCOUNT, api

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
