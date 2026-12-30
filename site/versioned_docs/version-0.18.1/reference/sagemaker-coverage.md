---
sidebar_position: 92
title: SageMaker Feature Store coverage
---

Every SageMaker Feature Store operation the emulator advertises, and what Emuplane does
with it. The control plane is JSON 1.1 with `X-Amz-Target: SageMaker.<Action>`; records
use the REST-JSON paths under `/FeatureGroup/...`, `/BatchGetRecord` and
`/BatchWriteRecord`. Both sign with the `sagemaker` credential scope. There is no
console action.

Feature groups carry the service's validation messages for names, storage types,
reserved feature names, event time types and missing roles. The online store keeps the
newest event time, returns `ExpiresAt` on request and supports `SoftDelete` and
`HardDelete`; the offline store configuration is kept but no records are written to S3.
The table is generated from the emulator's own operation list; every row names the
test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **17**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **17**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **6**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/17) · CLI 🔴 Not started (0/17)

- Group: **Extended** · operations: **17** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `AddTags` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `CreateFeatureGroup` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `DeleteFeatureGroup` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `DeleteTags` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `DescribeFeatureGroup` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `DescribeFeatureMetadata` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `ListFeatureGroups` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `ListTags` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `UpdateFeatureGroup` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `UpdateFeatureMetadata` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `BatchGetRecord` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `BatchWriteRecord` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `DeleteRecord` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `GetRecord` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `ListRecords` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `PutRecord` | N/A | not yet | tests/control/test_sagemaker_operations.py |
| `UpdateRecord` | N/A | not yet | tests/control/test_sagemaker_operations.py |

<!-- coverage:end -->
