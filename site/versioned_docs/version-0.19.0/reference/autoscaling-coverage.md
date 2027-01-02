---
sidebar_position: 63
title: Amazon EC2 Auto Scaling coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **24**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **24**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **7**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/24) · CLI 🔴 Not started (0/24)

- Group: **Infrastructure** · operations: **24** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateAutoScalingGroup` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DescribeAutoScalingGroups` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `UpdateAutoScalingGroup` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DeleteAutoScalingGroup` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `SetDesiredCapacity` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `SetInstanceProtection` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DescribeAutoScalingInstances` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `CreateLaunchConfiguration` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DescribeLaunchConfigurations` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DeleteLaunchConfiguration` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `PutScalingPolicy` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DescribePolicies` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DeletePolicy` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `PutLifecycleHook` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DescribeLifecycleHooks` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DeleteLifecycleHook` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `CompleteLifecycleAction` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `RecordLifecycleActionHeartbeat` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `PutScheduledUpdateGroupAction` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DescribeScheduledActions` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DeleteScheduledAction` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `CreateOrUpdateTags` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DescribeTags` | N/A | not yet | tests/control/test_autoscaling_operations.py |
| `DeleteTags` | N/A | not yet | tests/control/test_autoscaling_operations.py |

<!-- coverage:end -->
