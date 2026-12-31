---
sidebar_position: 12
title: CloudWatch Logs coverage
---

Every CloudWatch Logs operation the emulator advertises, and what Emuplane does
with it. The console lists, creates and deletes log groups, sets and clears the
retention policy, opens a group's streams and reads a bounded tail of its events,
and filters a time range with a pattern; queries, destinations, deliveries,
subscription filters, metric filters and resource policies are reachable over the
wire and are exercised by the API tests.

The table is generated from the emulator's own operation list; the console column
names the page or `/api/exec` action that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **51**
- Console actions (`/api/exec`, the create page): **47**
- Operations with an emuplane test: **51**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **44**
- Operations that are not console actions: **7**
- GET operations (Get/List/Head/Describe) shown in the console: **16** of **19**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (44/44) · CLI 🟢 Complete (51/51)

- Group: **Core** · operations: **51** · Console actions: **47**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateLogGroup` | create-log-group | CloudWatch › Logs › Log groups › Create log group | tests/control/test_logs_operations.py |
| `DeleteLogGroup` | delete-log-group | CloudWatch › Logs › Log groups › Actions › Delete log group(s) | tests/control/test_logs_operations.py |
| `DescribeLogGroups` | describe-log-groups | CloudWatch › Logs › Log groups | tests/control/test_logs_operations.py |
| `CreateLogStream` | create-log-stream | CloudWatch › Logs › Log management › Log group › Log streams › Create log stream | tests/control/test_logs_operations.py |
| `DeleteLogStream` | delete-log-stream | CloudWatch › Logs › Log management › Log group › Log streams › Delete | tests/control/test_logs_operations.py |
| `DescribeLogStreams` | describe-log-streams | CloudWatch › Logs › Log group › Log streams | tests/control/test_logs_operations.py |
| `PutLogEvents` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetLogEvents` | get-events | CloudWatch › Logs › Log group › Events | tests/control/test_logs_operations.py |
| `FilterLogEvents` | filter-events | CloudWatch › Logs › Log group › Events › Filter pattern | tests/control/test_logs_operations.py |
| `GetLogRecord` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetLogGroupFields` | N/A | not a console action | tests/control/test_logs_operations.py |
| `StartLiveTail` | N/A | held eventstream; the console reads bounded pages | tests/control/test_logs_operations.py |
| `PutRetentionPolicy` | put-retention | CloudWatch › Logs › Log groups › Actions › Edit retention setting(s) | tests/control/test_logs_operations.py |
| `DeleteRetentionPolicy` | delete-retention | CloudWatch › Logs › Log groups › Actions › Edit retention setting(s) › Never expire | tests/control/test_logs_operations.py |
| `PutSubscriptionFilter` | put-subscription-filter | CloudWatch › Logs › Log groups › Actions › Create subscription filter | tests/control/test_logs_operations.py |
| `DeleteSubscriptionFilter` | delete-subscription-filter | CloudWatch › Logs › Log group › Subscription filters › Delete | tests/control/test_logs_operations.py |
| `DescribeSubscriptionFilters` | describe-subscription-filters | CloudWatch › Logs › Log group › Subscription filters | tests/control/test_logs_operations.py |
| `PutMetricFilter` | put-metric-filter | CloudWatch › Logs › Log group › Metric filters › Create metric filter | tests/control/test_logs_operations.py |
| `DeleteMetricFilter` | delete-metric-filter | CloudWatch › Logs › Log group › Metric filters › Delete | tests/control/test_logs_operations.py |
| `DescribeMetricFilters` | describe-metric-filters | CloudWatch › Logs › Log group › Metric filters | tests/control/test_logs_operations.py |
| `TagLogGroup` | tag-log-group | deprecated log-group tag API; the console tags by resource ARN | tests/control/test_logs_operations.py |
| `UntagLogGroup` | untag-log-group | deprecated log-group tag API; the console tags by resource ARN | tests/control/test_logs_operations.py |
| `ListTagsLogGroup` | list-tags-log-group | deprecated log-group tag API; the console tags by resource ARN | tests/control/test_logs_operations.py |
| `TagResource` | tag-resource | CloudWatch › Logs › Log group › Tags › Add tag | tests/control/test_logs_operations.py |
| `UntagResource` | untag-resource | CloudWatch › Logs › Log group › Tags › Remove | tests/control/test_logs_operations.py |
| `ListTagsForResource` | list-tags-for-resource | CloudWatch › Logs › Log group › Tags | tests/control/test_logs_operations.py |
| `StartQuery` | start-query | CloudWatch › Logs › Logs Insights › Run query | tests/control/test_logs_operations.py |
| `GetQueryResults` | get-query-results | CloudWatch › Logs › Logs Insights › Results | tests/control/test_logs_operations.py |
| `StopQuery` | stop-query | CloudWatch › Logs › Logs Insights › Stop query | tests/control/test_logs_operations.py |
| `PutDestination` | put-destination | CloudWatch › Logs › Log delivery › Destinations › Create destination | tests/control/test_logs_operations.py |
| `DeleteDestination` | delete-destination | CloudWatch › Logs › Log delivery › Destinations › Delete | tests/control/test_logs_operations.py |
| `DescribeDestinations` | describe-destinations | CloudWatch › Logs › Log delivery › Destinations | tests/control/test_logs_operations.py |
| `PutDestinationPolicy` | put-destination-policy | CloudWatch › Logs › Log delivery › Destinations › Policy › Save | tests/control/test_logs_operations.py |
| `PutDeliverySource` | put-delivery-source | CloudWatch › Logs › Log delivery › Delivery sources › Create delivery source | tests/control/test_logs_operations.py |
| `GetDeliverySource` | get-delivery-source | CloudWatch › Logs › Log delivery › Delivery sources › Details | tests/control/test_logs_operations.py |
| `DeleteDeliverySource` | delete-delivery-source | CloudWatch › Logs › Log delivery › Delivery sources › Delete | tests/control/test_logs_operations.py |
| `DescribeDeliverySources` | describe-delivery-sources | CloudWatch › Logs › Log delivery › Delivery sources | tests/control/test_logs_operations.py |
| `PutDeliveryDestination` | put-delivery-destination | CloudWatch › Logs › Log delivery › Delivery destinations › Create delivery destination | tests/control/test_logs_operations.py |
| `GetDeliveryDestination` | get-delivery-destination | CloudWatch › Logs › Log delivery › Delivery destinations › Details | tests/control/test_logs_operations.py |
| `DeleteDeliveryDestination` | delete-delivery-destination | CloudWatch › Logs › Log delivery › Delivery destinations › Delete | tests/control/test_logs_operations.py |
| `DescribeDeliveryDestinations` | describe-delivery-destinations | CloudWatch › Logs › Log delivery › Delivery destinations | tests/control/test_logs_operations.py |
| `PutDeliveryDestinationPolicy` | put-delivery-destination-policy | CloudWatch › Logs › Log delivery › Delivery destinations › Policy › Save | tests/control/test_logs_operations.py |
| `GetDeliveryDestinationPolicy` | get-delivery-destination-policy | CloudWatch › Logs › Log delivery › Delivery destinations › Policy | tests/control/test_logs_operations.py |
| `DeleteDeliveryDestinationPolicy` | delete-delivery-destination-policy | CloudWatch › Logs › Log delivery › Delivery destinations › Policy › Delete policy | tests/control/test_logs_operations.py |
| `CreateDelivery` | create-delivery | CloudWatch › Logs › Log delivery › Deliveries › Create delivery | tests/control/test_logs_operations.py |
| `GetDelivery` | get-delivery | CloudWatch › Logs › Log delivery › Deliveries › Details | tests/control/test_logs_operations.py |
| `DeleteDelivery` | delete-delivery | CloudWatch › Logs › Log delivery › Deliveries › Delete | tests/control/test_logs_operations.py |
| `DescribeDeliveries` | describe-deliveries | CloudWatch › Logs › Log delivery › Deliveries | tests/control/test_logs_operations.py |
| `PutResourcePolicy` | put-resource-policy | CloudWatch › Logs › Log delivery › Resource policies › Create resource policy | tests/control/test_logs_operations.py |
| `DescribeResourcePolicies` | describe-resource-policies | CloudWatch › Logs › Log delivery › Resource policies | tests/control/test_logs_operations.py |
| `DeleteResourcePolicy` | delete-resource-policy | CloudWatch › Logs › Log delivery › Resource policies › Delete | tests/control/test_logs_operations.py |

<!-- coverage:end -->
