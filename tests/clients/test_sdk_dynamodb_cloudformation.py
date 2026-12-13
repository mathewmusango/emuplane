"""The DynamoDB and CloudFormation SDK clients: JSON and Query through botocore."""

from __future__ import annotations

import json

import botocore.exceptions

TABLE = "ops-sdk-dynamodb-client"
STACK = "ops-sdk-cloudformation-client"


def test_the_dynamodb_client_round_trips_an_item(sdk):
    ddb = sdk("dynamodb")
    try:
        ddb.create_table(
            TableName=TABLE,
            BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "id", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "id", "KeyType": "HASH"}],
        )
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceInUseException", error

    ddb.put_item(TableName=TABLE, Item={"id": {"S": "one"}, "value": {"S": "kept"}})
    found = ddb.get_item(
        TableName=TABLE, Key={"id": {"S": "one"}}, ConsistentRead=True
    )
    assert found["Item"]["value"] == {"S": "kept"}


def test_the_cloudformation_client_deploys_a_stack(sdk):
    cfn = sdk("cloudformation")
    template = json.dumps(
        {
            "AWSTemplateFormatVersion": "2010-09-09",
            "Resources": {"Queue": {"Type": "AWS::SQS::Queue"}},
        }
    )
    try:
        created = cfn.create_stack(StackName=STACK, TemplateBody=template)
        assert created["StackId"].startswith("arn:aws:cloudformation:")
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "AlreadyExistsException", error

    stacks = cfn.describe_stacks(StackName=STACK)["Stacks"]
    assert stacks[0]["StackName"] == STACK
