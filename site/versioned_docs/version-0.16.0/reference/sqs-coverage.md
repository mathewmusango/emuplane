---
sidebar_position: 8
title: SQS coverage
---

Every SQS operation the emulator advertises, and what Emuplane does with it.
The console page is read-only today; create, delete, send, receive and purge are
catalogue actions reachable through `/api/exec`, while attributes, visibility,
batches and tags are reachable over the wire and are exercised by the API tests.

The table is generated from the emulator's own operation list; the console column
names the page or `/api/exec` action that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **21**
- Console actions (`/api/exec`, the create page): **5**
- Operations with an emuplane test: **21**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **16**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **6**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/5) · CLI 🟢 Complete (21/21)

- Group: **Core** · operations: **21** · Console actions: **5**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateQueue` | create-queue | not yet | tests/control/test_sqs_operations.py |
| `DeleteQueue` | delete-queue | not yet | tests/control/test_sqs_operations.py |
| `ListQueues` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `GetQueueUrl` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `GetQueueAttributes` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `SetQueueAttributes` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `PurgeQueue` | purge-queue | not yet | tests/control/test_sqs_operations.py |
| `SendMessage` | send-message | not yet | tests/control/test_sqs_operations.py |
| `ReceiveMessage` | receive-message | not yet | tests/control/test_sqs_operations.py |
| `DeleteMessage` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `ChangeMessageVisibility` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `ChangeMessageVisibilityBatch` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `SendMessageBatch` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `DeleteMessageBatch` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `TagQueue` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `UntagQueue` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `ListQueueTags` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `ListDeadLetterSourceQueues` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `StartMessageMoveTask` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `ListMessageMoveTasks` | N/A | not a console action | tests/control/test_sqs_operations.py |
| `CancelMessageMoveTask` | N/A | not a console action | tests/control/test_sqs_operations.py |

<!-- coverage:end -->
