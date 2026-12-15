---
sidebar_position: 64
title: AWS Backup coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **21**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **21**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **10**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/21) · CLI 🔴 Not started (0/21)

- Group: **Core** · operations: **21** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateBackupVault` | N/A | not yet | tests/control/test_backup_operations.py |
| `DescribeBackupVault` | N/A | not yet | tests/control/test_backup_operations.py |
| `DeleteBackupVault` | N/A | not yet | tests/control/test_backup_operations.py |
| `ListBackupVaults` | N/A | not yet | tests/control/test_backup_operations.py |
| `CreateBackupPlan` | N/A | not yet | tests/control/test_backup_operations.py |
| `GetBackupPlan` | N/A | not yet | tests/control/test_backup_operations.py |
| `UpdateBackupPlan` | N/A | not yet | tests/control/test_backup_operations.py |
| `DeleteBackupPlan` | N/A | not yet | tests/control/test_backup_operations.py |
| `ListBackupPlans` | N/A | not yet | tests/control/test_backup_operations.py |
| `ListBackupPlanVersions` | N/A | not yet | tests/control/test_backup_operations.py |
| `CreateBackupSelection` | N/A | not yet | tests/control/test_backup_operations.py |
| `GetBackupSelection` | N/A | not yet | tests/control/test_backup_operations.py |
| `DeleteBackupSelection` | N/A | not yet | tests/control/test_backup_operations.py |
| `ListBackupSelections` | N/A | not yet | tests/control/test_backup_operations.py |
| `StartBackupJob` | N/A | not yet | tests/control/test_backup_operations.py |
| `StopBackupJob` | N/A | not yet | tests/control/test_backup_operations.py |
| `DescribeBackupJob` | N/A | not yet | tests/control/test_backup_operations.py |
| `ListBackupJobs` | N/A | not yet | tests/control/test_backup_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_backup_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_backup_operations.py |
| `ListTags` | N/A | not yet | tests/control/test_backup_operations.py |

<!-- coverage:end -->
