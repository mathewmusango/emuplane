---
sidebar_position: 38
title: Drift Detection coverage
---

Every CloudFormation drift operation the emulator advertises, and what Emuplane
does with it. Detection completes synchronously: it compares the properties the
template set with the service's current record, and records `DriftInformation` on
the stack and on each checked resource. The console's CloudFormation page › Stack
› Drift tab runs the check and lists the resources, and a resource's detail modal
checks that resource on its own.

The README row also describes property-level drift for a set of resource types
and assigns `NOT_CHECKED` to every other type; those are behaviour notes rather
than operations, so this page lists only the four callable operations. A resource
type that does not support drift is refused by `DetectStackResourceDrift` and is
absent from `DescribeStackResourceDrifts`, which lists only what was checked.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **4**
- Console actions (`/api/exec`, the create page): **24**
- Operations with an emuplane test: **4**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **4**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **2** of **2**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (4/4) · CLI 🟢 Complete (4/4)

- Group: **CloudFormation** · operations: **4** · Console actions: **24**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `DetectStackDrift` | detect-stack-drift | CloudFormation page › Stack › Drift › Detect drift | tests/control/test_drift_detection_operations.py |
| `DescribeStackDriftDetectionStatus` | describe-stack-drift-detection-status | CloudFormation page › Stack › Drift › detection status | tests/control/test_drift_detection_operations.py |
| `DetectStackResourceDrift` | detect-stack-resource-drift | CloudFormation page › Stack › Resources › resource detail › Detect drift | tests/control/test_drift_detection_operations.py |
| `DescribeStackResourceDrifts` | describe-stack-resource-drifts | CloudFormation page › Stack › Drift | tests/control/test_drift_detection_operations.py |

<!-- coverage:end -->
