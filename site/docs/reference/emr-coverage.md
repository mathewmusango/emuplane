---
sidebar_position: 60
title: Amazon EMR coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **22**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **22**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **8**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/22) · CLI 🔴 Not started (0/22)

- Group: **Infrastructure** · operations: **22** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `RunJobFlow` | N/A | not yet | tests/control/test_emr_operations.py |
| `DescribeCluster` | N/A | not yet | tests/control/test_emr_operations.py |
| `ListClusters` | N/A | not yet | tests/control/test_emr_operations.py |
| `TerminateJobFlows` | N/A | not yet | tests/control/test_emr_operations.py |
| `ModifyCluster` | N/A | not yet | tests/control/test_emr_operations.py |
| `SetTerminationProtection` | N/A | not yet | tests/control/test_emr_operations.py |
| `SetVisibleToAllUsers` | N/A | not yet | tests/control/test_emr_operations.py |
| `AddJobFlowSteps` | N/A | not yet | tests/control/test_emr_operations.py |
| `DescribeStep` | N/A | not yet | tests/control/test_emr_operations.py |
| `ListSteps` | N/A | not yet | tests/control/test_emr_operations.py |
| `CancelSteps` | N/A | not yet | tests/control/test_emr_operations.py |
| `AddInstanceFleet` | N/A | not yet | tests/control/test_emr_operations.py |
| `ListInstanceFleets` | N/A | not yet | tests/control/test_emr_operations.py |
| `ModifyInstanceFleet` | N/A | not yet | tests/control/test_emr_operations.py |
| `AddInstanceGroups` | N/A | not yet | tests/control/test_emr_operations.py |
| `ListInstanceGroups` | N/A | not yet | tests/control/test_emr_operations.py |
| `ModifyInstanceGroups` | N/A | not yet | tests/control/test_emr_operations.py |
| `ListBootstrapActions` | N/A | not yet | tests/control/test_emr_operations.py |
| `AddTags` | N/A | not yet | tests/control/test_emr_operations.py |
| `RemoveTags` | N/A | not yet | tests/control/test_emr_operations.py |
| `GetBlockPublicAccessConfiguration` | N/A | not yet | tests/control/test_emr_operations.py |
| `PutBlockPublicAccessConfiguration` | N/A | not yet | tests/control/test_emr_operations.py |

<!-- coverage:end -->
