---
sidebar_position: 10
title: DynamoDB coverage
---

Every DynamoDB operation the emulator advertises, and what Emuplane does with it.
The console lists, creates, deletes, scans and puts items; queries, batches,
transactions, TTL, backups, tags and streaming destinations are reachable over the
wire and are exercised by the API tests.

The table is generated from the emulator's own operation list; the console column
names the page or API explorer entry that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **27**
- Console actions (`/api/exec`, the create page): **5**
- Operations with an emuplane test: **27**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **22**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **8**
- Operations with no emuplane test: **0**

- Group: **Core** · operations: **27** · Console actions: **5**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateTable` | create-table | not yet | tests/control/test_dynamodb_operations.py |
| `UpdateTable` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DeleteTable` | delete-table | not yet | tests/control/test_dynamodb_operations.py |
| `DescribeTable` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `ListTables` | list-tables | not yet | tests/control/test_dynamodb_operations.py |
| `PutItem` | put-item | not yet | tests/control/test_dynamodb_operations.py |
| `GetItem` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DeleteItem` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `UpdateItem` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `Query` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `Scan` | scan | not yet | tests/control/test_dynamodb_operations.py |
| `BatchWriteItem` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `BatchGetItem` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `TransactWriteItems` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `TransactGetItems` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DescribeTimeToLive` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `UpdateTimeToLive` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DescribeContinuousBackups` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `UpdateContinuousBackups` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DescribeEndpoints` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `TagResource` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `UntagResource` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `ListTagsOfResource` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `EnableKinesisStreamingDestination` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DisableKinesisStreamingDestination` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DescribeKinesisStreamingDestination` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `UpdateKinesisStreamingDestination` | N/A | not a console action | tests/control/test_dynamodb_operations.py |

<!-- coverage:end -->
