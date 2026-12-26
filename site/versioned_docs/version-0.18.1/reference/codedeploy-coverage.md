---
sidebar_position: 94
title: CodeDeploy coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **5**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **5**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **5**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/5) · CLI 🔴 Not started (0/5)

- Group: **Infrastructure** · operations: **5** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `GetApplication` | N/A | not yet | tests/control/test_codedeploy_operations.py |
| `ListDeploymentGroups` | N/A | not yet | tests/control/test_codedeploy_operations.py |
| `GetDeploymentGroup` | N/A | not yet | tests/control/test_codedeploy_operations.py |
| `ListDeployments` | N/A | not yet | tests/control/test_codedeploy_operations.py |
| `GetDeployment` | N/A | not yet | tests/control/test_codedeploy_operations.py |

<!-- coverage:end -->
