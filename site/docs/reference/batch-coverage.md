---
sidebar_position: 51
title: AWS Batch coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **10**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **10**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **5**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/10) · CLI 🔴 Not started (0/10)

- Group: **Infrastructure** · operations: **10** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateComputeEnvironment` | N/A | not yet | tests/control/test_batch_operations.py |
| `UpdateComputeEnvironment` | N/A | not yet | tests/control/test_batch_operations.py |
| `DescribeComputeEnvironments` | N/A | not yet | tests/control/test_batch_operations.py |
| `CreateJobQueue` | N/A | not yet | tests/control/test_batch_operations.py |
| `DescribeJobQueues` | N/A | not yet | tests/control/test_batch_operations.py |
| `RegisterJobDefinition` | N/A | not yet | tests/control/test_batch_operations.py |
| `DescribeJobDefinitions` | N/A | not yet | tests/control/test_batch_operations.py |
| `SubmitJob` | N/A | not yet | tests/control/test_batch_operations.py |
| `DescribeJobs` | N/A | not yet | tests/control/test_batch_operations.py |
| `ListJobs` | N/A | not yet | tests/control/test_batch_operations.py |

<!-- coverage:end -->
