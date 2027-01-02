---
sidebar_position: 49
title: EventBridge Scheduler coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **12**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **12**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **5**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/12) · CLI 🔴 Not started (0/12)

- Group: **Infrastructure** · operations: **12** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateSchedule` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `GetSchedule` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `UpdateSchedule` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `DeleteSchedule` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `ListSchedules` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `CreateScheduleGroup` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `GetScheduleGroup` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `DeleteScheduleGroup` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `ListScheduleGroups` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_scheduler_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_scheduler_operations.py |

<!-- coverage:end -->
