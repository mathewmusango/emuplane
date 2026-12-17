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
- Console actions (`/api/exec`, the create page): **8**
- Operations with an emuplane test: **51**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **8**
- Operations that are not console actions: **43**
- GET operations (Get/List/Head/Describe) shown in the console: **3** of **19**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (8/8) · CLI 🟢 Complete (51/51)

- Group: **Core** · operations: **51** · Console actions: **8**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateLogGroup` | create-log-group | CloudWatch Logs page › Create log group | tests/control/test_logs_operations.py |
| `DeleteLogGroup` | delete-log-group | CloudWatch Logs page › Log groups › Delete | tests/control/test_logs_operations.py |
| `DescribeLogGroups` | describe-log-groups | CloudWatch Logs page › Log groups | tests/control/test_logs_operations.py |
| `CreateLogStream` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteLogStream` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DescribeLogStreams` | describe-log-streams | CloudWatch Logs page › Log group › Streams | tests/control/test_logs_operations.py |
| `PutLogEvents` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetLogEvents` | get-events | CloudWatch Logs page › Log group › Events | tests/control/test_logs_operations.py |
| `FilterLogEvents` | filter-events | CloudWatch Logs page › Log group › Events › Filter pattern | tests/control/test_logs_operations.py |
| `GetLogRecord` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetLogGroupFields` | N/A | not a console action | tests/control/test_logs_operations.py |
| `StartLiveTail` | N/A | not a console action | tests/control/test_logs_operations.py |
| `PutRetentionPolicy` | put-retention | CloudWatch Logs page › Log groups › Retention › Save | tests/control/test_logs_operations.py |
| `DeleteRetentionPolicy` | delete-retention | CloudWatch Logs page › Log groups › Retention › Never expire | tests/control/test_logs_operations.py |
| `PutSubscriptionFilter` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteSubscriptionFilter` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DescribeSubscriptionFilters` | N/A | not a console action | tests/control/test_logs_operations.py |
| `PutMetricFilter` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteMetricFilter` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DescribeMetricFilters` | N/A | not a console action | tests/control/test_logs_operations.py |
| `TagLogGroup` | N/A | not a console action | tests/control/test_logs_operations.py |
| `UntagLogGroup` | N/A | not a console action | tests/control/test_logs_operations.py |
| `ListTagsLogGroup` | N/A | not a console action | tests/control/test_logs_operations.py |
| `TagResource` | N/A | not a console action | tests/control/test_logs_operations.py |
| `UntagResource` | N/A | not a console action | tests/control/test_logs_operations.py |
| `ListTagsForResource` | N/A | not a console action | tests/control/test_logs_operations.py |
| `StartQuery` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetQueryResults` | N/A | not a console action | tests/control/test_logs_operations.py |
| `StopQuery` | N/A | not a console action | tests/control/test_logs_operations.py |
| `PutDestination` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteDestination` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DescribeDestinations` | N/A | not a console action | tests/control/test_logs_operations.py |
| `PutDestinationPolicy` | N/A | not a console action | tests/control/test_logs_operations.py |
| `PutDeliverySource` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetDeliverySource` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteDeliverySource` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DescribeDeliverySources` | N/A | not a console action | tests/control/test_logs_operations.py |
| `PutDeliveryDestination` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetDeliveryDestination` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteDeliveryDestination` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DescribeDeliveryDestinations` | N/A | not a console action | tests/control/test_logs_operations.py |
| `PutDeliveryDestinationPolicy` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetDeliveryDestinationPolicy` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteDeliveryDestinationPolicy` | N/A | not a console action | tests/control/test_logs_operations.py |
| `CreateDelivery` | N/A | not a console action | tests/control/test_logs_operations.py |
| `GetDelivery` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteDelivery` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DescribeDeliveries` | N/A | not a console action | tests/control/test_logs_operations.py |
| `PutResourcePolicy` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DescribeResourcePolicies` | N/A | not a console action | tests/control/test_logs_operations.py |
| `DeleteResourcePolicy` | N/A | not a console action | tests/control/test_logs_operations.py |

<!-- coverage:end -->
