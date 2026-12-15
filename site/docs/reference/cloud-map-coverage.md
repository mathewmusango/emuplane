---
sidebar_position: 58
title: AWS Cloud Map coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **29**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **29**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **10**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/29) · CLI 🔴 Not started (0/29)

- Group: **Infrastructure** · operations: **29** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateHttpNamespace` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `CreatePrivateDnsNamespace` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `CreatePublicDnsNamespace` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `GetNamespace` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `ListNamespaces` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `DeleteNamespace` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `UpdateHttpNamespace` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `UpdatePrivateDnsNamespace` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `UpdatePublicDnsNamespace` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `CreateService` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `GetService` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `ListServices` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `DeleteService` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `UpdateService` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `RegisterInstance` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `DeregisterInstance` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `DiscoverInstances` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `DiscoverInstancesRevision` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `ListInstances` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `GetInstancesHealthStatus` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `UpdateInstanceCustomHealthStatus` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `GetServiceAttributes` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `UpdateServiceAttributes` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `DeleteServiceAttributes` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `GetOperation` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `ListOperations` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_cloudmap_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_cloudmap_operations.py |

<!-- coverage:end -->
