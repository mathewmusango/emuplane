---
sidebar_position: 34
title: DynamoDB Streams coverage
---

Every DynamoDB Streams operation the emulator advertises, and what Emuplane does
with it. The service reads the records the main DynamoDB service emits on every
write that changes an item. It signs with the `dynamodb` credential scope and is
told apart by the `DynamoDBStreams_20120810` target prefix. A table's Exports and
streams tab enables or disables a stream through UpdateTable, but reading records
has no console page: streams are read over the wire, so every row reads *not a
console action* rather than a gap.

A table gets one synthetic shard and no shard splitting. Iterator tokens are
opaque and expire after 15 minutes, `GetRecords` stops at 1,000 records or 1 MB,
and a disabled stream stays readable for 24 hours.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **4**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **4**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **4**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **4**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (0/0) · CLI 🟢 Complete (4/4)

- Group: **Core** · operations: **4** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `ListStreams` | N/A | not a console action (streams are read over the wire) | tests/control/test_dynamodb_streams_operations.py |
| `DescribeStream` | N/A | not a console action (streams are read over the wire) | tests/control/test_dynamodb_streams_operations.py |
| `GetShardIterator` | N/A | not a console action (streams are read over the wire) | tests/control/test_dynamodb_streams_operations.py |
| `GetRecords` | N/A | not a console action (streams are read over the wire) | tests/control/test_dynamodb_streams_operations.py |

<!-- coverage:end -->
