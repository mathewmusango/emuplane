---
sidebar_position: 65
title: Elastic Load Balancing v2 coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **32**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **32**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **9**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/32) · CLI 🔴 Not started (0/32)

- Group: **Core** · operations: **32** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateLoadBalancer` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeLoadBalancers` | N/A | not yet | tests/control/test_alb_operations.py |
| `DeleteLoadBalancer` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeLoadBalancerAttributes` | N/A | not yet | tests/control/test_alb_operations.py |
| `ModifyLoadBalancerAttributes` | N/A | not yet | tests/control/test_alb_operations.py |
| `CreateTargetGroup` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeTargetGroups` | N/A | not yet | tests/control/test_alb_operations.py |
| `ModifyTargetGroup` | N/A | not yet | tests/control/test_alb_operations.py |
| `DeleteTargetGroup` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeTargetGroupAttributes` | N/A | not yet | tests/control/test_alb_operations.py |
| `ModifyTargetGroupAttributes` | N/A | not yet | tests/control/test_alb_operations.py |
| `CreateListener` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeListeners` | N/A | not yet | tests/control/test_alb_operations.py |
| `ModifyListener` | N/A | not yet | tests/control/test_alb_operations.py |
| `DeleteListener` | N/A | not yet | tests/control/test_alb_operations.py |
| `CreateRule` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeRules` | N/A | not yet | tests/control/test_alb_operations.py |
| `ModifyRule` | N/A | not yet | tests/control/test_alb_operations.py |
| `DeleteRule` | N/A | not yet | tests/control/test_alb_operations.py |
| `SetRulePriorities` | N/A | not yet | tests/control/test_alb_operations.py |
| `SetSubnets` | N/A | not yet | tests/control/test_alb_operations.py |
| `SetIpAddressType` | N/A | not yet | tests/control/test_alb_operations.py |
| `SetSecurityGroups` | N/A | not yet | tests/control/test_alb_operations.py |
| `RegisterTargets` | N/A | not yet | tests/control/test_alb_operations.py |
| `DeregisterTargets` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeTargetHealth` | N/A | not yet | tests/control/test_alb_operations.py |
| `AddListenerCertificates` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeListenerCertificates` | N/A | not yet | tests/control/test_alb_operations.py |
| `RemoveListenerCertificates` | N/A | not yet | tests/control/test_alb_operations.py |
| `AddTags` | N/A | not yet | tests/control/test_alb_operations.py |
| `RemoveTags` | N/A | not yet | tests/control/test_alb_operations.py |
| `DescribeTags` | N/A | not yet | tests/control/test_alb_operations.py |

<!-- coverage:end -->
