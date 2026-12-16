"""The CloudWatch Metrics SDK client: every emulated operation through botocore."""

from __future__ import annotations

import json
import time
import uuid

import botocore.exceptions
import pytest

NS = "Ops/SdkMetrics"


def name(prefix):
    return f"ops-sdk-cw-{prefix}-{uuid.uuid4().hex[:8]}"


def window():
    now = time.time()
    return now - 3600, now + 3600


def test_the_cloudwatch_client_publishes_and_lists_metrics(sdk):
    cloudwatch = sdk("cloudwatch")
    metric = name("metric")
    cloudwatch.put_metric_data(
        Namespace=NS,
        MetricData=[
            {
                "MetricName": metric,
                "Value": 5.0,
                "Unit": "Count",
                "Dimensions": [{"Name": "Env", "Value": "sdk"}],
                "Timestamp": time.time(),
            }
        ],
    )
    listed = cloudwatch.list_metrics(Namespace=NS, MetricName=metric)
    assert metric in [entry["MetricName"] for entry in listed["Metrics"]]


def test_the_cloudwatch_client_reads_statistics_and_metric_data(sdk):
    cloudwatch = sdk("cloudwatch")
    metric = name("series")
    cloudwatch.put_metric_data(
        Namespace=NS,
        MetricData=[
            {
                "MetricName": metric,
                "Value": 7.0,
                "Unit": "Count",
                "Dimensions": [{"Name": "Env", "Value": "sdk"}],
                "Timestamp": time.time(),
            }
        ],
    )
    start, end = window()
    statistics = cloudwatch.get_metric_statistics(
        Namespace=NS,
        MetricName=metric,
        Dimensions=[{"Name": "Env", "Value": "sdk"}],
        StartTime=start,
        EndTime=end,
        Period=60,
        Statistics=["Sum", "Average"],
    )
    assert statistics["Label"] == metric
    assert sum(point["Sum"] for point in statistics["Datapoints"]) >= 7.0

    series = cloudwatch.get_metric_data(
        MetricDataQueries=[
            {
                "Id": "m1",
                "MetricStat": {
                    "Metric": {
                        "Namespace": NS,
                        "MetricName": metric,
                        "Dimensions": [{"Name": "Env", "Value": "sdk"}],
                    },
                    "Period": 60,
                    "Stat": "Sum",
                },
            }
        ],
        StartTime=start,
        EndTime=end,
    )
    result = series["MetricDataResults"][0]
    assert result["Id"] == "m1"
    assert result["StatusCode"] == "Complete"
    assert sum(result["Values"]) >= 7.0


def test_the_cloudwatch_client_runs_the_alarm_lifecycle(sdk):
    cloudwatch = sdk("cloudwatch")
    metric = name("alarm-metric")
    alarm = name("alarm")
    cloudwatch.put_metric_data(
        Namespace=NS,
        MetricData=[
            {
                "MetricName": metric,
                "Value": 12.0,
                "Unit": "Count",
                "Timestamp": time.time(),
            }
        ],
    )
    cloudwatch.put_metric_alarm(
        AlarmName=alarm,
        AlarmDescription="sdk alarm",
        Namespace=NS,
        MetricName=metric,
        Statistic="Sum",
        Period=60,
        EvaluationPeriods=1,
        Threshold=100.0,
        ComparisonOperator="GreaterThanThreshold",
    )
    described = cloudwatch.describe_alarms(AlarmNames=[alarm], AlarmTypes=["MetricAlarm"])
    found = next(item for item in described["MetricAlarms"] if item["AlarmName"] == alarm)
    assert found["Namespace"] == NS
    assert found["MetricName"] == metric

    for_metric = cloudwatch.describe_alarms_for_metric(Namespace=NS, MetricName=metric)
    assert alarm in [item["AlarmName"] for item in for_metric["MetricAlarms"]]

    cloudwatch.set_alarm_state(
        AlarmName=alarm, StateValue="ALARM", StateReason="sdk state change"
    )
    history = cloudwatch.describe_alarm_history(AlarmName=alarm, AlarmTypes=["MetricAlarm"])
    assert history["AlarmHistoryItems"]
    assert {item["AlarmName"] for item in history["AlarmHistoryItems"]} == {alarm}

    cloudwatch.disable_alarm_actions(AlarmNames=[alarm])
    described = cloudwatch.describe_alarms(AlarmNames=[alarm], AlarmTypes=["MetricAlarm"])
    assert described["MetricAlarms"][0]["ActionsEnabled"] is False
    cloudwatch.enable_alarm_actions(AlarmNames=[alarm])
    described = cloudwatch.describe_alarms(AlarmNames=[alarm], AlarmTypes=["MetricAlarm"])
    assert described["MetricAlarms"][0]["ActionsEnabled"] is True

    arn = found["AlarmArn"]
    cloudwatch.tag_resource(
        ResourceARN=arn, Tags=[{"Key": "team", "Value": "sdk"}, {"Key": "env", "Value": "lab"}]
    )
    tags = cloudwatch.list_tags_for_resource(ResourceARN=arn)["Tags"]
    assert {"Key": "team", "Value": "sdk"} in tags
    cloudwatch.untag_resource(ResourceARN=arn, TagKeys=["env"])
    tags = cloudwatch.list_tags_for_resource(ResourceARN=arn)["Tags"]
    assert "env" not in {tag["Key"] for tag in tags}

    cloudwatch.delete_alarms(AlarmNames=[alarm])
    gone = cloudwatch.describe_alarms(AlarmNames=[alarm], AlarmTypes=["MetricAlarm"])
    assert alarm not in [item["AlarmName"] for item in gone["MetricAlarms"]]


def test_the_cloudwatch_client_runs_composite_alarms(sdk):
    cloudwatch = sdk("cloudwatch")
    child = name("child")
    composite = name("composite")
    cloudwatch.put_metric_alarm(
        AlarmName=child,
        Namespace=NS,
        MetricName=name("composite-metric"),
        Statistic="Average",
        Period=60,
        EvaluationPeriods=1,
        Threshold=1.0,
        ComparisonOperator="GreaterThanThreshold",
    )
    cloudwatch.put_composite_alarm(
        AlarmName=composite,
        AlarmRule=f'ALARM("{child}")',
        AlarmDescription="sdk composite",
    )
    described = cloudwatch.describe_alarms(
        AlarmNames=[composite], AlarmTypes=["CompositeAlarm"]
    )
    found = next(
        item for item in described["CompositeAlarms"] if item["AlarmName"] == composite
    )
    assert found["AlarmRule"] == f'ALARM("{child}")'
    cloudwatch.delete_alarms(AlarmNames=[composite])
    gone = cloudwatch.describe_alarms(
        AlarmNames=[composite], AlarmTypes=["CompositeAlarm"]
    )
    assert composite not in [item["AlarmName"] for item in gone["CompositeAlarms"]]


def test_the_cloudwatch_client_runs_the_dashboard_lifecycle(sdk):
    cloudwatch = sdk("cloudwatch")
    dashboard = name("dashboard")
    body = json.dumps({"widgets": [{"type": "metric"}]})
    put = cloudwatch.put_dashboard(DashboardName=dashboard, DashboardBody=body)
    assert put["DashboardValidationMessages"] == []
    listed = cloudwatch.list_dashboards(DashboardNamePrefix=dashboard)
    assert dashboard in [
        entry["DashboardName"] for entry in listed["DashboardEntries"]
    ]
    found = cloudwatch.get_dashboard(DashboardName=dashboard)
    assert found["DashboardBody"] == body
    assert found["DashboardName"] == dashboard
    cloudwatch.delete_dashboards(DashboardNames=[dashboard])
    with pytest.raises(botocore.exceptions.ClientError) as error:
        cloudwatch.get_dashboard(DashboardName=dashboard)
    assert error.value.response["Error"]["Code"] == "ResourceNotFound"
