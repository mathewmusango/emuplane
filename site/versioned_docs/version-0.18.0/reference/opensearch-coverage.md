---
sidebar_position: 50
title: Amazon OpenSearch Service coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **13**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **13**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **8**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/13) · CLI 🔴 Not started (0/13)

- Group: **Infrastructure** · operations: **13** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateDomain` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `DescribeDomain` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `DescribeDomains` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `DeleteDomain` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `ListDomainNames` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `UpdateDomainConfig` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `DescribeDomainConfig` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `DescribeDomainChangeProgress` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `ListVersions` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `GetCompatibleVersions` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `AddTags` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `ListTags` | N/A | not yet | tests/control/test_opensearch_operations.py |
| `RemoveTags` | N/A | not yet | tests/control/test_opensearch_operations.py |

<!-- coverage:end -->
