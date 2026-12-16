"""The CloudWatch Metrics console actions: /api/exec on one side, the signed wire on the other.

Every console action is exercised here. A write made from the page is read back through
the emulator's JSON protocol signed with the `monitoring` credential scope, and the
reverse holds too.
"""

from __future__ import annotations

import json
import time

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"
TARGET = "GraniteServiceVersion20100801."
HEADERS = {"Content-Type": "application/x-amz-json-1.1"}
NS = "Ops/ConsoleMetrics"


def wire(endpoint, action, **params):
    headers = dict(HEADERS, **{"X-Amz-Target": TARGET + action})
    status, text = signed.request(
        endpoint, "monitoring", ACCOUNT, REGION, "POST", "/", json.dumps(params), headers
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
            "service": "monitoring",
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


def publish(console, name="ConsoleMetric", value="5", namespace=NS):
    action(
        console,
        "put-metric-data",
        Namespace=namespace,
        MetricName=name,
        Value=value,
        Unit="Count",
        Dimensions="Env=console",
    )
    return name


def ensure_alarm(console, name, metric="ConsoleMetric", namespace=NS):
    action(
        console,
        "put-metric-alarm",
        AlarmName=name,
        AlarmDescription="console alarm",
        Namespace=namespace,
        MetricName=metric,
        Statistic="Sum",
        Period="60",
        EvaluationPeriods="1",
        Threshold="10",
        ComparisonOperator="GreaterThanThreshold",
        Dimensions="Env=console",
    )
    return name


def window():
    now = int(time.time())
    return str(now - 3600), str(now + 3600)


def test_put_metric_data_is_read_back_by_the_signed_client(s3_endpoint, console):
    publish(console, "ConsolePublished")
    status, answer = wire(s3_endpoint, "ListMetrics", Namespace=NS)
    assert status == 200, answer
    names = [metric["MetricName"] for metric in answer["Metrics"]]
    assert "ConsolePublished" in names


def test_list_metrics_reads_a_metric_published_on_the_wire(s3_endpoint, console):
    status, answer = wire(
        s3_endpoint,
        "PutMetricData",
        Namespace=NS,
        MetricData=[
            {
                "MetricName": "WirePublished",
                "Value": 3.0,
                "Unit": "Count",
                "Dimensions": [{"Name": "Env", "Value": "console"}],
                "Timestamp": int(time.time()),
            }
        ],
    )
    assert status == 200, answer
    listed = action(console, "list-metrics", Namespace=NS, MetricName="WirePublished")
    assert "WirePublished" in [metric["MetricName"] for metric in listed["Metrics"]]


def test_get_metric_statistics_aggregates_the_published_point(console):
    publish(console, "ConsoleStatistics", value="7")
    start, end = window()
    answer = action(
        console,
        "get-metric-statistics",
        Namespace=NS,
        MetricName="ConsoleStatistics",
        Dimensions="Env=console",
        StartTime=start,
        EndTime=end,
        Period="60",
        Statistics="Sum,Average",
    )
    assert answer["Label"] == "ConsoleStatistics"
    assert sum(point["Sum"] for point in answer["Datapoints"]) >= 7.0


def test_get_metric_data_answers_a_complete_series(console):
    publish(console, "ConsoleSeries", value="4")
    start, end = window()
    queries = [
        {
            "Id": "m1",
            "MetricStat": {
                "Metric": {
                    "Namespace": NS,
                    "MetricName": "ConsoleSeries",
                    "Dimensions": [{"Name": "Env", "Value": "console"}],
                },
                "Period": 60,
                "Stat": "Sum",
            },
        }
    ]
    answer = action(
        console,
        "get-metric-data",
        QueriesJson=json.dumps(queries),
        StartTime=start,
        EndTime=end,
    )
    result = answer["MetricDataResults"][0]
    assert result["Id"] == "m1"
    assert result["StatusCode"] == "Complete"
    assert sum(result["Values"]) >= 4.0


def test_put_metric_alarm_is_read_back_by_describe_alarms(s3_endpoint, console):
    ensure_alarm(console, "ops-console-alarm-put")
    listed = action(
        console,
        "describe-alarms",
        AlarmNames="ops-console-alarm-put",
        AlarmTypes="MetricAlarm",
    )
    assert "ops-console-alarm-put" in [item["AlarmName"] for item in listed["MetricAlarms"]]
    status, answer = wire(
        s3_endpoint,
        "DescribeAlarms",
        AlarmNames=["ops-console-alarm-put"],
        AlarmTypes=["MetricAlarm"],
    )
    assert status == 200, answer
    assert "ops-console-alarm-put" in [item["AlarmName"] for item in answer["MetricAlarms"]]


def test_describe_alarms_reads_an_alarm_created_on_the_wire(s3_endpoint, console):
    status, answer = wire(
        s3_endpoint,
        "PutMetricAlarm",
        AlarmName="ops-console-alarm-wire",
        Namespace=NS,
        MetricName="ConsoleMetric",
        Statistic="Average",
        Period=60,
        EvaluationPeriods=1,
        Threshold=2.0,
        ComparisonOperator="GreaterThanThreshold",
    )
    assert status == 200, answer
    listed = action(console, "describe-alarms", AlarmNamePrefix="ops-console-alarm-wire")
    assert "ops-console-alarm-wire" in [
        item["AlarmName"] for item in listed["MetricAlarms"]
    ]


def test_describe_alarms_for_metric_finds_the_console_alarm(console):
    ensure_alarm(console, "ops-console-alarm-metric")
    answer = action(
        console,
        "describe-alarms-for-metric",
        Namespace=NS,
        MetricName="ConsoleMetric",
    )
    assert "ops-console-alarm-metric" in [
        item["AlarmName"] for item in answer["MetricAlarms"]
    ]


def test_put_composite_alarm_is_read_back_by_describe_alarms(console):
    ensure_alarm(console, "ops-console-composite-child")
    action(
        console,
        "put-composite-alarm",
        AlarmName="ops-console-composite",
        AlarmRule='ALARM("ops-console-composite-child")',
        AlarmDescription="combines the child",
    )
    listed = action(
        console,
        "describe-alarms",
        AlarmNames="ops-console-composite",
        AlarmTypes="CompositeAlarm",
    )
    found = next(
        item for item in listed["CompositeAlarms"] if item["AlarmName"] == "ops-console-composite"
    )
    assert found["AlarmRule"] == 'ALARM("ops-console-composite-child")'


def test_describe_alarm_history_records_a_state_change(console):
    ensure_alarm(console, "ops-console-alarm-history")
    action(
        console,
        "set-alarm-state",
        AlarmName="ops-console-alarm-history",
        StateValue="ALARM",
        StateReason="console history",
    )
    answer = action(
        console,
        "describe-alarm-history",
        AlarmName="ops-console-alarm-history",
        AlarmTypes="MetricAlarm",
    )
    assert answer["AlarmHistoryItems"]
    assert {item["AlarmName"] for item in answer["AlarmHistoryItems"]} == {
        "ops-console-alarm-history"
    }


def test_set_alarm_state_is_read_back_by_describe_alarms(s3_endpoint, console):
    ensure_alarm(console, "ops-console-alarm-state")
    action(
        console,
        "set-alarm-state",
        AlarmName="ops-console-alarm-state",
        StateValue="ALARM",
        StateReason="console set state",
    )
    listed = action(
        console,
        "describe-alarms",
        AlarmNames="ops-console-alarm-state",
        AlarmTypes="MetricAlarm",
    )
    assert listed["MetricAlarms"][0]["StateValue"] == "ALARM"
    status, answer = wire(
        s3_endpoint,
        "DescribeAlarms",
        AlarmNames=["ops-console-alarm-state"],
        AlarmTypes=["MetricAlarm"],
    )
    assert status == 200 and answer["MetricAlarms"][0]["StateValue"] == "ALARM"


def test_enable_and_disable_alarm_actions_round_trip(console):
    ensure_alarm(console, "ops-console-alarm-actions")
    action(console, "disable-alarm-actions", AlarmNames="ops-console-alarm-actions")
    listed = action(
        console,
        "describe-alarms",
        AlarmNames="ops-console-alarm-actions",
        AlarmTypes="MetricAlarm",
    )
    assert listed["MetricAlarms"][0]["ActionsEnabled"] is False
    action(console, "enable-alarm-actions", AlarmNames="ops-console-alarm-actions")
    listed = action(
        console,
        "describe-alarms",
        AlarmNames="ops-console-alarm-actions",
        AlarmTypes="MetricAlarm",
    )
    assert listed["MetricAlarms"][0]["ActionsEnabled"] is True


def test_delete_alarms_removes_the_alarm_it_created(s3_endpoint, console):
    ensure_alarm(console, "ops-console-alarm-delete")
    action(console, "delete-alarms", AlarmNames="ops-console-alarm-delete")
    listed = action(
        console,
        "describe-alarms",
        AlarmNames="ops-console-alarm-delete",
        AlarmTypes="MetricAlarm",
    )
    assert "ops-console-alarm-delete" not in [
        item["AlarmName"] for item in listed["MetricAlarms"]
    ]
    status, answer = wire(
        s3_endpoint,
        "DescribeAlarms",
        AlarmNames=["ops-console-alarm-delete"],
        AlarmTypes=["MetricAlarm"],
    )
    assert status == 200 and answer["MetricAlarms"] == []


def test_tags_are_read_back_and_removed(console):
    name = ensure_alarm(console, "ops-console-alarm-tags")
    arn = f"arn:aws:cloudwatch:{REGION}:{ACCOUNT}:alarm:{name}"
    action(console, "tag-resource", ResourceARN=arn, Tags="team=console, env=lab")
    listed = action(console, "list-tags-for-resource", ResourceARN=arn)
    assert {"Key": "team", "Value": "console"} in listed["Tags"]
    assert {"Key": "env", "Value": "lab"} in listed["Tags"]
    action(console, "untag-resource", ResourceARN=arn, TagKeys="env")
    listed = action(console, "list-tags-for-resource", ResourceARN=arn)
    assert "env" not in {tag["Key"] for tag in listed["Tags"]}


def test_put_dashboard_is_read_back_by_get_dashboard(console):
    body = '{"widgets": [{"type": "metric"}]}'
    action(console, "put-dashboard", DashboardName="ops-console-dashboard", DashboardBody=body)
    found = action(console, "get-dashboard", DashboardName="ops-console-dashboard")
    assert found["DashboardName"] == "ops-console-dashboard"
    assert found["DashboardBody"] == body
    assert found["DashboardArn"].endswith("dashboard/ops-console-dashboard")


def test_list_dashboards_includes_the_console_dashboard(console):
    action(
        console,
        "put-dashboard",
        DashboardName="ops-console-dashboard-list",
        DashboardBody='{"widgets": []}',
    )
    listed = action(console, "list-dashboards", DashboardNamePrefix="ops-console-dashboard")
    assert "ops-console-dashboard-list" in [
        entry["DashboardName"] for entry in listed["DashboardEntries"]
    ]


def test_delete_dashboards_removes_the_dashboard_it_created(s3_endpoint, console):
    action(
        console,
        "put-dashboard",
        DashboardName="ops-console-dashboard-delete",
        DashboardBody='{"widgets": []}',
    )
    action(console, "delete-dashboards", DashboardNames="ops-console-dashboard-delete")
    status, answer = wire(s3_endpoint, "ListDashboards", DashboardNamePrefix="ops-console-dashboard")
    assert status == 200, answer
    assert "ops-console-dashboard-delete" not in [
        entry["DashboardName"] for entry in answer["DashboardEntries"]
    ]


def test_the_monitoring_console_route_and_browse_work(control, console):
    assert control.is_console_route("/monitoring/home")
    assert control.is_console_route("/monitoring/alarms")
    assert "monitoring" in control.BROWSE_SERVICES
    ensure_alarm(console, "ops-console-browse-alarm")
    action(
        console,
        "put-dashboard",
        DashboardName="ops-console-browse-dashboard",
        DashboardBody='{"widgets": []}',
    )
    status, payload = api(
        console,
        "GET",
        f"/api/browse?account={ACCOUNT}&region={REGION}&service=monitoring",
    )
    assert status == 200, payload
    kinds = {row["name"]: row["kind"] for row in payload["resources"]}
    assert kinds["ops-console-browse-alarm"] == "alarm"
    assert kinds["ops-console-browse-dashboard"] == "dashboard"
