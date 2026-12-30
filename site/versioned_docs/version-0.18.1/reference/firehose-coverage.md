---
sidebar_position: 47
title: Data Firehose coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **12**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **12**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **3**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/12) · CLI 🔴 Not started (0/12)

- Group: **Infrastructure** · operations: **12** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateDeliveryStream` | N/A | not yet | tests/control/test_firehose_operations.py |
| `DeleteDeliveryStream` | N/A | not yet | tests/control/test_firehose_operations.py |
| `DescribeDeliveryStream` | N/A | not yet | tests/control/test_firehose_operations.py |
| `ListDeliveryStreams` | N/A | not yet | tests/control/test_firehose_operations.py |
| `PutRecord` | N/A | not yet | tests/control/test_firehose_operations.py |
| `PutRecordBatch` | N/A | not yet | tests/control/test_firehose_operations.py |
| `UpdateDestination` | N/A | not yet | tests/control/test_firehose_operations.py |
| `TagDeliveryStream` | N/A | not yet | tests/control/test_firehose_operations.py |
| `UntagDeliveryStream` | N/A | not yet | tests/control/test_firehose_operations.py |
| `ListTagsForDeliveryStream` | N/A | not yet | tests/control/test_firehose_operations.py |
| `StartDeliveryStreamEncryption` | N/A | not yet | tests/control/test_firehose_operations.py |
| `StopDeliveryStreamEncryption` | N/A | not yet | tests/control/test_firehose_operations.py |

<!-- coverage:end -->
