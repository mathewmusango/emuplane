---
sidebar_position: 10
title: DynamoDB coverage
---

Every DynamoDB operation the emulator advertises, and what Emuplane does with it.
The console lists, creates, describes and deletes tables, explores and edits
items (get, put, update, delete, query, scan and batch write), and edits TTL,
point-in-time recovery and tags; batch reads, table updates, transactions and
Kinesis streaming destinations stay wire-only and are exercised by the API tests.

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
- Console actions (`/api/exec`, the create page): **18**
- Operations with an emuplane test: **27**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **18**
- Operations that are not console actions: **9**
- GET operations (Get/List/Head/Describe) shown in the console: **6** of **8**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (18/18) · CLI 🟢 Complete (27/27)

- Group: **Core** · operations: **27** · Console actions: **18**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateTable` | create-table | DynamoDB page › Create table | tests/control/test_dynamodb_console.py |
| `UpdateTable` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DeleteTable` | delete-table | DynamoDB page › Tables › Delete table | tests/control/test_dynamodb_console.py |
| `DescribeTable` | describe-table | DynamoDB page › Table › Settings | tests/control/test_dynamodb_console.py |
| `ListTables` | list-tables | DynamoDB page › Tables | tests/control/test_dynamodb_operations.py |
| `PutItem` | put-item | DynamoDB page › Table › Explore items › Put item | tests/control/test_dynamodb_console.py |
| `GetItem` | get-item | DynamoDB page › Table › Explore items › Get item | tests/control/test_dynamodb_console.py |
| `DeleteItem` | delete-item | DynamoDB page › Table › Explore items › Delete | tests/control/test_dynamodb_console.py |
| `UpdateItem` | update-item | DynamoDB page › Table › Explore items › Update item | tests/control/test_dynamodb_console.py |
| `Query` | query | DynamoDB page › Table › Explore items › Query | tests/control/test_dynamodb_console.py |
| `Scan` | scan | DynamoDB page › Table › Explore items › Scan | tests/control/test_dynamodb_operations.py |
| `BatchWriteItem` | batch-write-item | DynamoDB page › Table › Explore items › Batch write | tests/control/test_dynamodb_console.py |
| `BatchGetItem` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `TransactWriteItems` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `TransactGetItems` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DescribeTimeToLive` | describe-ttl | DynamoDB page › Table › Settings | tests/control/test_dynamodb_console.py |
| `UpdateTimeToLive` | update-ttl | DynamoDB page › Table › Settings › Save TTL | tests/control/test_dynamodb_console.py |
| `DescribeContinuousBackups` | describe-pitr | DynamoDB page › Table › Settings | tests/control/test_dynamodb_console.py |
| `UpdateContinuousBackups` | update-pitr | DynamoDB page › Table › Settings › Save recovery | tests/control/test_dynamodb_console.py |
| `DescribeEndpoints` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `TagResource` | tag-resource | DynamoDB page › Table › Settings › Add tag | tests/control/test_dynamodb_console.py |
| `UntagResource` | untag-resource | DynamoDB page › Table › Settings › Remove | tests/control/test_dynamodb_console.py |
| `ListTagsOfResource` | list-tags | DynamoDB page › Table › Settings | tests/control/test_dynamodb_console.py |
| `EnableKinesisStreamingDestination` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DisableKinesisStreamingDestination` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `DescribeKinesisStreamingDestination` | N/A | not a console action | tests/control/test_dynamodb_operations.py |
| `UpdateKinesisStreamingDestination` | N/A | not a console action | tests/control/test_dynamodb_operations.py |

<!-- coverage:end -->
