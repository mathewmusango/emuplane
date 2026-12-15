---
sidebar_position: 46
title: AWS Budgets coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **16**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **16**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **5**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/16) · CLI 🔴 Not started (0/16)

- Group: **Core** · operations: **16** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateBudget` | N/A | not yet | tests/control/test_budgets_operations.py |
| `DescribeBudget` | N/A | not yet | tests/control/test_budgets_operations.py |
| `DescribeBudgets` | N/A | not yet | tests/control/test_budgets_operations.py |
| `UpdateBudget` | N/A | not yet | tests/control/test_budgets_operations.py |
| `DeleteBudget` | N/A | not yet | tests/control/test_budgets_operations.py |
| `CreateNotification` | N/A | not yet | tests/control/test_budgets_operations.py |
| `UpdateNotification` | N/A | not yet | tests/control/test_budgets_operations.py |
| `DeleteNotification` | N/A | not yet | tests/control/test_budgets_operations.py |
| `DescribeNotificationsForBudget` | N/A | not yet | tests/control/test_budgets_operations.py |
| `CreateSubscriber` | N/A | not yet | tests/control/test_budgets_operations.py |
| `UpdateSubscriber` | N/A | not yet | tests/control/test_budgets_operations.py |
| `DeleteSubscriber` | N/A | not yet | tests/control/test_budgets_operations.py |
| `DescribeSubscribersForNotification` | N/A | not yet | tests/control/test_budgets_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_budgets_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_budgets_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_budgets_operations.py |

<!-- coverage:end -->
