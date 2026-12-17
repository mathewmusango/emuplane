---
sidebar_position: 11
title: Step Functions coverage
---

Every Step Functions operation the emulator advertises, and what Emuplane does
with it. The console page is read-only today; list, create and delete are catalogue
actions reachable through `/api/exec`, while executions, history, activities,
callbacks, tags and `TestState` are reachable over the wire and are exercised by
the API tests.

The table is generated from the emulator's own operation list; the console column
names the page or `/api/exec` action that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **24**
- Console actions (`/api/exec`, the create page): **3**
- Operations with an emuplane test: **24**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **21**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **10**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/3) · CLI 🟢 Complete (24/24)

- Group: **Core** · operations: **24** · Console actions: **3**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateStateMachine` | create-state-machine | not yet | tests/control/test_stepfunctions_operations.py |
| `DeleteStateMachine` | delete-state-machine | not yet | tests/control/test_stepfunctions_operations.py |
| `DescribeStateMachine` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `UpdateStateMachine` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `ListStateMachines` | list-state-machines | not yet | tests/control/test_stepfunctions_operations.py |
| `StartExecution` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `StartSyncExecution` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `StopExecution` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `DescribeExecution` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `DescribeStateMachineForExecution` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `ListExecutions` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `GetExecutionHistory` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `SendTaskSuccess` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `SendTaskFailure` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `SendTaskHeartbeat` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `CreateActivity` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `DeleteActivity` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `DescribeActivity` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `ListActivities` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `GetActivityTask` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `TestState` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `TagResource` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `UntagResource` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |
| `ListTagsForResource` | N/A | not a console action | tests/control/test_stepfunctions_operations.py |

<!-- coverage:end -->
