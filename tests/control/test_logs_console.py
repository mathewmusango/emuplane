"""The CloudWatch Logs console actions: each one answers, and the signed client agrees.

The console surface is `/api/exec`; the wire surface is the emulator's JSON protocol, so a
group or event written by one is read by the other.
"""

from __future__ import annotations

import json
import time
from pathlib import Path

import signed
from conftest import ACCOUNT, api

ROOT = Path(__file__).resolve().parent.parent.parent
REGION = "us-east-1"
TARGET = "Logs_20140328."
HEADERS = {"Content-Type": "application/x-amz-json-1.0"}


def wire(endpoint, action, **params):
    headers = dict(HEADERS, **{"X-Amz-Target": TARGET + action})
    status, text = signed.request(
        endpoint, "logs", ACCOUNT, REGION, "POST", "/", json.dumps(params), headers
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
            "service": "logs",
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


def group(console, name):
    """A group of this test's own; a lab sweep re-runs against the one it left behind."""
    payload = exec_action(console, "create-log-group", logGroupName=name)
    if not payload["ok"]:
        assert "ResourceAlreadyExists" in (payload.get("body") or ""), payload
    return name


def stream(endpoint, group_name, stream_name):
    status, answer = wire(
        endpoint, "CreateLogStream", logGroupName=group_name, logStreamName=stream_name
    )
    assert status in (200, 400), answer
    return stream_name


def put_events(endpoint, group_name, stream_name, *messages):
    start = int(time.time() * 1000)
    status, answer = wire(
        endpoint,
        "PutLogEvents",
        logGroupName=group_name,
        logStreamName=stream_name,
        logEvents=[
            {"timestamp": start + index, "message": message}
            for index, message in enumerate(messages)
        ],
    )
    assert status == 200, answer
    return start


def test_create_log_group_is_read_back_by_the_signed_client(s3_endpoint, console):
    group(console, "ops-console-logs-create")
    status, answer = wire(s3_endpoint, "DescribeLogGroups", logGroupNamePrefix="ops-console-logs-create")
    assert status == 200, answer
    assert "ops-console-logs-create" in [
        entry["logGroupName"] for entry in answer["logGroups"]
    ]


def test_create_log_group_takes_class_and_deletion_protection(s3_endpoint, console):
    payload = exec_action(
        console,
        "create-log-group",
        logGroupName="ops-console-logs-classed",
        logGroupClass="INFREQUENT_ACCESS",
        deletionProtectionEnabled=True,
    )
    assert payload["ok"] or "ResourceAlreadyExists" in (payload.get("body") or "")
    status, answer = wire(s3_endpoint, "DescribeLogGroups", logGroupNamePrefix="ops-console-logs-classed")
    assert status == 200, answer
    entry = next(
        item for item in answer["logGroups"] if item["logGroupName"] == "ops-console-logs-classed"
    )
    assert entry["logGroupClass"] == "INFREQUENT_ACCESS"
    assert entry["deletionProtectionEnabled"] is True


def test_list_streams_reads_the_stream_the_wire_created(s3_endpoint, console):
    name = group(console, "ops-console-logs-streams")
    stream(s3_endpoint, name, "first")
    listed = action(console, "describe-log-streams", logGroupName=name)["logStreams"]
    assert "first" in [entry["logStreamName"] for entry in listed]


def test_log_streams_create_and_delete_from_the_console(s3_endpoint, console):
    name = group(console, "ops-console-logs-streams-console")
    action(console, "create-log-stream", logGroupName=name, logStreamName="console-kept")
    action(console, "create-log-stream", logGroupName=name, logStreamName="console-doomed")
    status, answer = wire(s3_endpoint, "DescribeLogStreams", logGroupName=name)
    assert status == 200, answer
    assert "console-kept" in [entry["logStreamName"] for entry in answer["logStreams"]]

    action(console, "delete-log-stream", logGroupName=name, logStreamName="console-doomed")
    listed = action(console, "describe-log-streams", logGroupName=name)["logStreams"]
    names = [entry["logStreamName"] for entry in listed]
    assert "console-doomed" not in names
    assert "console-kept" in names


def test_events_written_on_the_wire_are_read_by_the_console(s3_endpoint, console):
    name = group(console, "ops-console-logs-events")
    stream(s3_endpoint, name, "one")
    start = put_events(s3_endpoint, name, "one", "ERROR first", "INFO second")
    read = action(
        console,
        "get-events",
        logGroupName=name,
        logStreamName="one",
        startTime=str(start - 1000),
        limit="50",
    )
    assert [event["message"] for event in read["events"]] == ["ERROR first", "INFO second"]


def test_filter_events_narrows_the_range_it_was_given(s3_endpoint, console):
    name = group(console, "ops-console-logs-filter")
    stream(s3_endpoint, name, "one")
    start = put_events(s3_endpoint, name, "one", "ERROR first", "INFO second")
    read = action(
        console,
        "filter-events",
        logGroupName=name,
        filterPattern="ERROR",
        startTime=str(start - 1000),
        endTime=str(start + 10_000),
        limit="50",
    )
    assert [event["message"] for event in read["events"]] == ["ERROR first"]


def test_filter_events_reads_only_the_named_streams(s3_endpoint, console):
    name = group(console, "ops-console-logs-stream-filter")
    stream(s3_endpoint, name, "one")
    stream(s3_endpoint, name, "two")
    start = put_events(s3_endpoint, name, "one", "ERROR from one")
    put_events(s3_endpoint, name, "two", "ERROR from two")
    read = action(
        console,
        "filter-events",
        logGroupName=name,
        filterPattern="ERROR",
        logStreamNames="one",
        startTime=str(start - 1000),
        endTime=str(start + 10_000),
        limit="50",
    )
    assert [event["message"] for event in read["events"]] == ["ERROR from one"]


def test_retention_is_read_back_and_cleared(s3_endpoint, console):
    name = group(console, "ops-console-logs-retention")
    action(console, "put-retention", logGroupName=name, retentionInDays="30")
    status, answer = wire(s3_endpoint, "DescribeLogGroups", logGroupNamePrefix=name)
    assert status == 200
    described = next(
        entry for entry in answer["logGroups"] if entry["logGroupName"] == name
    )
    assert described["retentionInDays"] == 30
    action(console, "delete-retention", logGroupName=name)
    status, answer = wire(s3_endpoint, "DescribeLogGroups", logGroupNamePrefix=name)
    described = next(
        entry for entry in answer["logGroups"] if entry["logGroupName"] == name
    )
    assert "retentionInDays" not in described


def test_delete_log_group_removes_the_group_it_created(s3_endpoint, console):
    name = group(console, "ops-console-logs-delete")
    action(console, "delete-log-group", logGroupName=name)
    status, answer = wire(s3_endpoint, "DescribeLogGroups", logGroupNamePrefix=name)
    assert status == 200
    assert name not in [entry["logGroupName"] for entry in answer["logGroups"]]


def test_metric_filters_round_trip_on_both_surfaces(s3_endpoint, console):
    name = group(console, "ops-console-logs-metric-filter")
    action(
        console,
        "put-metric-filter",
        logGroupName=name,
        filterName="errors",
        filterPattern="ERROR",
        metricNamespace="Ops/Logs",
        metricName="ErrorCount",
        metricValue="1",
        unit="Count",
        dimensions="@aws.account=111111111111,@aws.region=us-east-1",
        defaultValue="0",
    )
    listed = action(console, "describe-metric-filters", logGroupName=name)["metricFilters"]
    found = next(filter for filter in listed if filter["filterName"] == "errors")
    assert found["metricTransformations"][0]["metricName"] == "ErrorCount"
    assert found["metricTransformations"][0]["unit"] == "Count"
    assert found["metricTransformations"][0]["dimensions"][0] == {
        "key": "@aws.account",
        "value": "111111111111",
    }

    status, answer = wire(s3_endpoint, "DescribeMetricFilters", logGroupName=name)
    assert status == 200
    assert "errors" in [filter["filterName"] for filter in answer["metricFilters"]]

    action(console, "delete-metric-filter", logGroupName=name, filterName="errors")
    listed = action(console, "describe-metric-filters", logGroupName=name)["metricFilters"]
    assert "errors" not in [filter["filterName"] for filter in listed]


def test_subscription_filters_round_trip_on_both_surfaces(s3_endpoint, console):
    name = group(console, "ops-console-logs-subscription-filter")
    destination = f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:metrics-writer"
    action(
        console,
        "put-subscription-filter",
        logGroupName=name,
        filterName="to-lambda",
        destinationArn=destination,
        filterPattern="ERROR",
        distribution="ByLogStream",
    )
    listed = action(console, "describe-subscription-filters", logGroupName=name)[
        "subscriptionFilters"
    ]
    found = next(filter for filter in listed if filter["filterName"] == "to-lambda")
    assert found["destinationArn"] == destination

    status, answer = wire(s3_endpoint, "DescribeSubscriptionFilters", logGroupName=name)
    assert status == 200
    assert "to-lambda" in [filter["filterName"] for filter in answer["subscriptionFilters"]]

    action(console, "delete-subscription-filter", logGroupName=name, filterName="to-lambda")
    listed = action(console, "describe-subscription-filters", logGroupName=name)[
        "subscriptionFilters"
    ]
    assert "to-lambda" not in [filter["filterName"] for filter in listed]


def test_resource_tags_round_trip_on_both_surfaces(s3_endpoint, console):
    name = group(console, "ops-console-logs-tags")
    arn = f"arn:aws:logs:{REGION}:{ACCOUNT}:log-group:{name}"
    action(console, "tag-resource", resourceArn=arn, tags="team=ops, env=lab")
    status, answer = wire(s3_endpoint, "ListTagsForResource", resourceArn=arn)
    assert status == 200
    assert answer["tags"] == {"team": "ops", "env": "lab"}

    listed = action(console, "list-tags-for-resource", resourceArn=arn)["tags"]
    assert listed == {"team": "ops", "env": "lab"}
    action(console, "untag-resource", resourceArn=arn, tagKeys="env")
    assert action(console, "list-tags-for-resource", resourceArn=arn)["tags"] == {"team": "ops"}


def test_legacy_log_group_tags_round_trip(s3_endpoint, console):
    name = group(console, "ops-console-logs-legacy-tags")
    action(console, "tag-log-group", logGroupName=name, tags="team=ops")
    assert action(console, "list-tags-log-group", logGroupName=name)["tags"] == {"team": "ops"}
    action(console, "untag-log-group", logGroupName=name, tagKeys="team")
    assert action(console, "list-tags-log-group", logGroupName=name)["tags"] == {}
    status, answer = wire(s3_endpoint, "ListTagsForResource", resourceArn=f"arn:aws:logs:{REGION}:{ACCOUNT}:log-group:{name}")
    assert status == 200 and answer["tags"] == {}


def test_logs_insights_query_round_trip(s3_endpoint, console):
    name = group(console, "ops-console-logs-insights")
    stream(s3_endpoint, name, "one")
    start = put_events(s3_endpoint, name, "one", "ERROR first", "INFO second")
    now = int(time.time())
    started = action(
        console,
        "start-query",
        logGroupNames=name,
        queryString="fields @timestamp, @message | filter @message like /ERROR/",
        startTime=str(start // 1000 - 5),
        endTime=str(now + 5),
        limit="10",
    )
    query_id = started["queryId"]
    assert query_id
    results = action(console, "get-query-results", queryId=query_id, maxItems="10")
    assert results["status"] == "Complete"
    messages = [
        next(item["value"] for item in row if item["field"] == "@message")
        for row in results["results"]
    ]
    assert messages == ["ERROR first"]
    assert results["statistics"]["recordsMatched"] == 1
    assert action(console, "stop-query", queryId=query_id)["success"] is True


def test_destinations_round_trip(s3_endpoint, console):
    name = "ops-console-dest-1"
    action(
        console,
        "put-destination",
        destinationName=name,
        targetArn=f"arn:aws:kinesis:{REGION}:{ACCOUNT}:stream/ops",
        roleArn=f"arn:aws:iam::{ACCOUNT}:role/logs",
    )
    listed = action(console, "describe-destinations", destinationNamePrefix=name)["destinations"]
    assert name in [item["destinationName"] for item in listed]
    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Effect": "Allow",
                    "Principal": {"Service": "logs.amazonaws.com"},
                    "Action": "logs:PutLogEvents",
                    "Resource": "*",
                }
            ],
        }
    )
    action(console, "put-destination-policy", destinationName=name, accessPolicy=policy)
    listed = action(console, "describe-destinations", destinationNamePrefix=name)["destinations"]
    assert next(item for item in listed if item["destinationName"] == name)["accessPolicy"] == policy
    action(console, "delete-destination", destinationName=name)
    listed = action(console, "describe-destinations", destinationNamePrefix=name)["destinations"]
    assert name not in [item["destinationName"] for item in listed]


def test_delivery_sources_destinations_and_deliveries_round_trip(console):
    source = "ops-console-delivery-source"
    destination = "ops-console-delivery-destination"
    action(
        console,
        "put-delivery-source",
        name=source,
        resourceArn=f"arn:aws:appsync:{REGION}:{ACCOUNT}:apis/console",
        logType="APPSYNC",
    )
    listed = action(console, "describe-delivery-sources")["deliverySources"]
    assert source in [item["name"] for item in listed]
    fetched = action(console, "get-delivery-source", name=source)["deliverySource"]
    assert fetched["name"] == source and fetched["logType"] == "APPSYNC"

    action(
        console,
        "put-delivery-destination",
        name=destination,
        destinationResourceArn="arn:aws:s3:::ops-console-delivery-bucket",
        outputFormat="json",
    )
    listed = action(console, "describe-delivery-destinations")["deliveryDestinations"]
    dest = next(item for item in listed if item["name"] == destination)
    assert dest["deliveryDestinationType"] == "S3"
    fetched = action(console, "get-delivery-destination", name=destination)["deliveryDestination"]
    assert fetched["name"] == destination

    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Effect": "Allow",
                    "Principal": {"Service": "logs.amazonaws.com"},
                    "Action": "logs:PutLogEvents",
                    "Resource": "*",
                }
            ],
        }
    )
    action(
        console,
        "put-delivery-destination-policy",
        deliveryDestinationName=destination,
        policy=policy,
    )
    read_policy = action(
        console, "get-delivery-destination-policy", deliveryDestinationName=destination
    )["policy"]["deliveryDestinationPolicy"]
    assert read_policy == policy
    action(
        console, "delete-delivery-destination-policy", deliveryDestinationName=destination
    )

    delivery = action(
        console,
        "create-delivery",
        deliverySourceName=source,
        deliveryDestinationArn=dest["arn"],
        recordFields="eventId, eventName",
        fieldDelimiter=",",
    )["delivery"]
    assert delivery["deliverySourceName"] == source
    listed = action(console, "describe-deliveries")["deliveries"]
    assert delivery["id"] in [item["id"] for item in listed]
    assert action(console, "get-delivery", id=delivery["id"])["delivery"]["id"] == delivery["id"]

    action(console, "delete-delivery", id=delivery["id"])
    action(console, "delete-delivery-destination", name=destination)
    action(console, "delete-delivery-source", name=source)
    assert source not in [
        item["name"] for item in action(console, "describe-delivery-sources")["deliverySources"]
    ]
    assert destination not in [
        item["name"]
        for item in action(console, "describe-delivery-destinations")["deliveryDestinations"]
    ]


def test_resource_policies_round_trip(console):
    name = "ops-console-resource-policy"
    document = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Effect": "Allow",
                    "Principal": {"Service": "logs.amazonaws.com"},
                    "Action": "logs:PutLogEvents",
                    "Resource": "*",
                }
            ],
        }
    )
    created = action(
        console, "put-resource-policy", policyName=name, policyDocument=document
    )
    assert created["resourcePolicy"]["policyName"] == name
    revision = created["revisionId"]
    listed = action(console, "describe-resource-policies", policyScope="ACCOUNT")[
        "resourcePolicies"
    ]
    assert name in [item["policyName"] for item in listed]
    action(
        console,
        "delete-resource-policy",
        policyName=name,
        expectedRevisionId=revision,
    )
    listed = action(console, "describe-resource-policies", policyScope="ACCOUNT")[
        "resourcePolicies"
    ]
    assert name not in [item["policyName"] for item in listed]


def test_the_logs_catalogue_and_ledger_agree(control):
    from console import CATALOGUE

    ids = {item["id"] for item in CATALOGUE["logs"]["operations"]}
    spec = json.loads(
        (ROOT / "coverage" / "logs.json").read_text(encoding="utf-8")
    )
    mapped = set((spec.get("action_operations") or {}).keys())
    assert ids == mapped
    gui = spec.get("gui") or {}
    not_console = spec.get("not_console") or {}
    for action_id, operations in (spec.get("action_operations") or {}).items():
        for operation in operations:
            assert operation in gui or operation in not_console, (action_id, operation)
    for path in (
        "/cloudwatch/home",
        "/cloudwatch/log-groups",
        "/cloudwatch/log-groups/example",
        "/cloudwatch/logs-insights",
        "/cloudwatch/log-delivery",
        "/cloudwatch/metrics",
        "/cloudwatch/alarms",
        "/cloudwatch/dashboards",
    ):
        assert control.is_console_route(path), path
