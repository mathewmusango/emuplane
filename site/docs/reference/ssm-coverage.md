---
sidebar_position: 15
title: SSM Parameter Store coverage
---

Every Parameter Store operation the emulator advertises, and what Emuplane does
with it. The console page is read-only today; describe, put, get and delete are
catalogue actions reachable through `/api/exec`, while hierarchy, history, labels,
tags, service settings, documents and automations are reachable over the wire and
are exercised by the API tests.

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
- Console actions (`/api/exec`, the create page): **4**
- Operations with an emuplane test: **24**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **20**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **12**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/4) · CLI 🟢 Complete (24/24)

- Group: **Extended** · operations: **24** · Console actions: **4**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `PutParameter` | put-parameter | not yet | tests/control/test_ssm_operations.py |
| `GetParameter` | get-parameter | not yet | tests/control/test_ssm_operations.py |
| `GetParameters` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `GetParametersByPath` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `DeleteParameter` | delete-parameter | not yet | tests/control/test_ssm_operations.py |
| `DeleteParameters` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `DescribeParameters` | describe-parameters | not yet | tests/control/test_ssm_operations.py |
| `GetParameterHistory` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `LabelParameterVersion` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `AddTagsToResource` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `RemoveTagsFromResource` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `ListTagsForResource` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `GetServiceSetting` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `UpdateServiceSetting` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `ResetServiceSetting` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `CreateDocument` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `DescribeDocument` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `GetDocument` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `ListDocuments` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `DeleteDocument` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `StartAutomationExecution` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `GetAutomationExecution` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `DescribeAutomationExecutions` | N/A | not a console action | tests/control/test_ssm_operations.py |
| `StopAutomationExecution` | N/A | not a console action | tests/control/test_ssm_operations.py |

<!-- coverage:end -->
