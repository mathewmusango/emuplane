---
sidebar_position: 56
title: AWS CloudTrail coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **15**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **15**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **15**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **6**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (0/0) · CLI 🟢 Complete (15/15)

- Group: **Core** · operations: **15** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `LookupEvents` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `CreateTrail` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `DeleteTrail` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `GetTrail` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `DescribeTrails` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `ListTrails` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `UpdateTrail` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `GetTrailStatus` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `StartLogging` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `StopLogging` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `PutEventSelectors` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `GetEventSelectors` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `AddTags` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `ListTags` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |
| `RemoveTags` | N/A | not a console action (trails are managed from a client) | tests/control/test_cloudtrail_operations.py |

<!-- coverage:end -->
