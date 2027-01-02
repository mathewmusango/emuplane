---
sidebar_position: 93
title: Application Auto Scaling coverage
---

Every Application Auto Scaling operation the emulator advertises, and what Emuplane
does with it. The API is JSON 1.1 addressed with the `AnyScaleFrontendService.<Action>`
target and signed with the `application-autoscaling` credential scope. There is no
console action.

Only an ECS service desired count (`ecs:service:DesiredCount`) is supported, so the
tests create an ECS cluster and service first through the `ecs` scope. Targets and
scaling policies are stored and read back, but nothing scales; a missing ECS service
and other service namespaces are refused as validation errors. Stable names carry the
read and update rows, while the delete actions make their own second target or policy.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **7**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **7**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **3**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/7) · CLI 🔴 Not started (0/7)

- Group: **Infrastructure** · operations: **7** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `RegisterScalableTarget` | N/A | not yet | tests/control/test_application_autoscaling_operations.py |
| `DescribeScalableTargets` | N/A | not yet | tests/control/test_application_autoscaling_operations.py |
| `DeregisterScalableTarget` | N/A | not yet | tests/control/test_application_autoscaling_operations.py |
| `PutScalingPolicy` | N/A | not yet | tests/control/test_application_autoscaling_operations.py |
| `DescribeScalingPolicies` | N/A | not yet | tests/control/test_application_autoscaling_operations.py |
| `DeleteScalingPolicy` | N/A | not yet | tests/control/test_application_autoscaling_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_application_autoscaling_operations.py |

<!-- coverage:end -->
