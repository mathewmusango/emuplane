---
sidebar_position: 76
title: EventBridge coverage
---

Every EventBridge operation the emulator advertises, and what Emuplane does with it.
Requests are JSON with an `X-Amz-Target` naming the action, signed with the `events`
credential scope. There is no console action.

Buses, rules, targets, archives, connections, API destinations and global endpoints
are records. A rule's target is validated but not delivered to, so the tests need no
consumer. An archive stores the events a matching publish sends it, and a replay of
an archive with no matching events completes synchronously — the reachable
`CancelReplay` answer is therefore the “already completed” refusal. A global endpoint
is accepted only with an existing Route53 health check (created under the `route53`
scope) and two same-named buses in the primary and secondary regions; replication is
disabled in the test so no IAM role is needed. Stable names carry the read and update
rows; delete actions make their own resource.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **57**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **57**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **22**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/57) · CLI 🔴 Not started (0/57)

- Group: **Extended** · operations: **57** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateEventBus` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `UpdateEventBus` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeleteEventBus` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListEventBuses` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribeEventBus` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `PutRule` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeleteRule` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListRules` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribeRule` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `EnableRule` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DisableRule` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `PutTargets` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `RemoveTargets` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListTargetsByRule` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListRuleNamesByTarget` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `PutEvents` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `TestEventPattern` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `CreateArchive` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeleteArchive` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribeArchive` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `UpdateArchive` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListArchives` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `PutPermission` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `RemovePermission` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `CreateConnection` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribeConnection` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeleteConnection` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `UpdateConnection` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeauthorizeConnection` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListConnections` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `CreateApiDestination` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribeApiDestination` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeleteApiDestination` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `UpdateApiDestination` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListApiDestinations` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `StartReplay` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribeReplay` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListReplays` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `CancelReplay` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `CreateEndpoint` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeleteEndpoint` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribeEndpoint` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListEndpoints` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `UpdateEndpoint` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ActivateEventSource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeactivateEventSource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribeEventSource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `CreatePartnerEventSource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DeletePartnerEventSource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `DescribePartnerEventSource` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListPartnerEventSources` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListPartnerEventSourceAccounts` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `ListEventSources` | N/A | not yet | tests/control/test_eventbridge_operations.py |
| `PutPartnerEvents` | N/A | not yet | tests/control/test_eventbridge_operations.py |

<!-- coverage:end -->
