---
sidebar_position: 61
title: Amazon MSK coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **17**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **17**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **10**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/17) · CLI 🔴 Not started (0/17)

- Group: **Core** · operations: **17** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateCluster` | N/A | not yet | tests/control/test_msk_operations.py |
| `ListClusters` | N/A | not yet | tests/control/test_msk_operations.py |
| `DescribeCluster` | N/A | not yet | tests/control/test_msk_operations.py |
| `DeleteCluster` | N/A | not yet | tests/control/test_msk_operations.py |
| `GetBootstrapBrokers` | N/A | not yet | tests/control/test_msk_operations.py |
| `ListNodes` | N/A | not yet | tests/control/test_msk_operations.py |
| `CreateConfiguration` | N/A | not yet | tests/control/test_msk_operations.py |
| `ListConfigurations` | N/A | not yet | tests/control/test_msk_operations.py |
| `DescribeConfiguration` | N/A | not yet | tests/control/test_msk_operations.py |
| `ListConfigurationRevisions` | N/A | not yet | tests/control/test_msk_operations.py |
| `DescribeConfigurationRevision` | N/A | not yet | tests/control/test_msk_operations.py |
| `BatchAssociateScramSecret` | N/A | not yet | tests/control/test_msk_operations.py |
| `BatchDisassociateScramSecret` | N/A | not yet | tests/control/test_msk_operations.py |
| `ListScramSecrets` | N/A | not yet | tests/control/test_msk_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_msk_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_msk_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_msk_operations.py |

<!-- coverage:end -->
