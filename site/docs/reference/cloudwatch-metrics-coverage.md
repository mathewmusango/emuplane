---
sidebar_position: 33
title: CloudWatch Metrics coverage
---

Every CloudWatch Metrics operation the emulator advertises, and what Emuplane does
with it. The service is signed with the `monitoring` credential scope and answers
the JSON, CBOR and Query protocols. The console discovers and queries metrics,
publishes data points, lists and creates metric and composite alarms, sets state,
toggles actions, reads history and tags, and manages dashboards.

Metrics, alarms, composite alarms and dashboards are records held in memory; an
alarm is evaluated against the data points already published to its metric. Tags
apply to an alarm's ARN, so an alarm has to exist before it can be tagged.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **20**
- Console actions (`/api/exec`, the create page): **20**
- Operations with an emuplane test: **20**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **20**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **9** of **9**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (20/20) · CLI 🟢 Complete (20/20)

- Group: **Core** · operations: **20** · Console actions: **20**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `PutMetricData` | put-metric-data | CloudWatch Metrics page › Metrics › Publish metric | tests/control/test_cloudwatch_metrics_operations.py |
| `GetMetricStatistics` | get-metric-statistics | CloudWatch Metrics page › Metrics › Get metric statistics | tests/control/test_cloudwatch_metrics_operations.py |
| `GetMetricData` | get-metric-data | CloudWatch Metrics page › Metrics › Get metric data | tests/control/test_cloudwatch_metrics_operations.py |
| `ListMetrics` | list-metrics | CloudWatch Metrics page › Metrics | tests/control/test_cloudwatch_metrics_operations.py |
| `PutMetricAlarm` | put-metric-alarm | CloudWatch Metrics page › Alarms › Create alarm | tests/control/test_cloudwatch_metrics_operations.py |
| `PutCompositeAlarm` | put-composite-alarm | CloudWatch Metrics page › Alarms › Create composite alarm | tests/control/test_cloudwatch_metrics_operations.py |
| `DescribeAlarms` | describe-alarms | CloudWatch Metrics page › Alarms | tests/control/test_cloudwatch_metrics_operations.py |
| `DescribeAlarmsForMetric` | describe-alarms-for-metric | CloudWatch Metrics page › Metrics › Alarms for metric | tests/control/test_cloudwatch_metrics_operations.py |
| `DescribeAlarmHistory` | describe-alarm-history | CloudWatch Metrics page › Alarms › History | tests/control/test_cloudwatch_metrics_operations.py |
| `DeleteAlarms` | delete-alarms | CloudWatch Metrics page › Alarms › Delete | tests/control/test_cloudwatch_metrics_operations.py |
| `SetAlarmState` | set-alarm-state | CloudWatch Metrics page › Alarms › Set state | tests/control/test_cloudwatch_metrics_operations.py |
| `EnableAlarmActions` | enable-alarm-actions | CloudWatch Metrics page › Alarms › Enable actions | tests/control/test_cloudwatch_metrics_operations.py |
| `DisableAlarmActions` | disable-alarm-actions | CloudWatch Metrics page › Alarms › Disable actions | tests/control/test_cloudwatch_metrics_operations.py |
| `TagResource` | tag-resource | CloudWatch Metrics page › Alarms › Tags › Add tag | tests/control/test_cloudwatch_metrics_operations.py |
| `UntagResource` | untag-resource | CloudWatch Metrics page › Alarms › Tags › Remove | tests/control/test_cloudwatch_metrics_operations.py |
| `ListTagsForResource` | list-tags-for-resource | CloudWatch Metrics page › Alarms › Tags | tests/control/test_cloudwatch_metrics_operations.py |
| `PutDashboard` | put-dashboard | CloudWatch Metrics page › Dashboards › Create dashboard | tests/control/test_cloudwatch_metrics_operations.py |
| `GetDashboard` | get-dashboard | CloudWatch Metrics page › Dashboards › View | tests/control/test_cloudwatch_metrics_operations.py |
| `DeleteDashboards` | delete-dashboards | CloudWatch Metrics page › Dashboards › Delete | tests/control/test_cloudwatch_metrics_operations.py |
| `ListDashboards` | list-dashboards | CloudWatch Metrics page › Dashboards | tests/control/test_cloudwatch_metrics_operations.py |

<!-- coverage:end -->
