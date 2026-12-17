---
sidebar_position: 14
title: Kinesis coverage
---

Every Kinesis operation the emulator advertises, and what Emuplane does with it.
The console page is read-only today; create, delete and list are catalogue actions
reachable through `/api/exec`, while shards, records, retention, encryption,
monitoring, consumers, tags and resource policies are reachable over the wire and
are exercised by the API tests. `SubscribeToShard` answers an eventstream held
open for up to 300 s, so its test reads the opening messages and hangs up, which
is what a subscriber does at shutdown.

The table is generated from the emulator's own operation list; the console column
names the page or `/api/exec` action that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **30**
- Console actions (`/api/exec`, the create page): **3**
- Operations with an emuplane test: **30**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **27**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **10**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/3) · CLI 🟢 Complete (30/30)

- Group: **Extended** · operations: **30** · Console actions: **3**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateStream` | create-stream | not yet | tests/control/test_kinesis_operations.py |
| `DeleteStream` | delete-stream | not yet | tests/control/test_kinesis_operations.py |
| `DescribeStream` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `DescribeStreamSummary` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `ListStreams` | list-streams | not yet | tests/control/test_kinesis_operations.py |
| `ListShards` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `PutRecord` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `PutRecords` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `GetShardIterator` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `GetRecords` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `IncreaseStreamRetentionPeriod` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `DecreaseStreamRetentionPeriod` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `MergeShards` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `SplitShard` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `UpdateShardCount` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `StartStreamEncryption` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `StopStreamEncryption` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `EnableEnhancedMonitoring` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `DisableEnhancedMonitoring` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `RegisterStreamConsumer` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `DeregisterStreamConsumer` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `ListStreamConsumers` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `DescribeStreamConsumer` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `SubscribeToShard` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `AddTagsToStream` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `RemoveTagsFromStream` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `ListTagsForStream` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `PutResourcePolicy` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `GetResourcePolicy` | N/A | not a console action | tests/control/test_kinesis_operations.py |
| `DeleteResourcePolicy` | N/A | not a console action | tests/control/test_kinesis_operations.py |

<!-- coverage:end -->
