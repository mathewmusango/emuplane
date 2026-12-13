"""The CloudWatch Logs console actions: each one answers, and the signed client agrees.

The console surface is `/api/exec`; the wire surface is the emulator's JSON protocol, so a
group or event written by one is read by the other.
"""

from __future__ import annotations

import json
import time

import signed
from conftest import ACCOUNT, api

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


def test_list_streams_reads_the_stream_the_wire_created(s3_endpoint, console):
    name = group(console, "ops-console-logs-streams")
    stream(s3_endpoint, name, "first")
    listed = action(console, "describe-log-streams", logGroupName=name)["logStreams"]
    assert "first" in [entry["logStreamName"] for entry in listed]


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
