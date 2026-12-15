---
sidebar_position: 17
title: AmazonMQ coverage
---

Every AmazonMQ operation the emulator advertises, and what Emuplane does with it.
There is no console action: brokers, users and tags are managed over the wire, and
every advertised operation is exercised by the API tests. The emulator is
metadata-only — no broker runs a container.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **16**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **16**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **7**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/16) · CLI 🔴 Not started (0/16)

- Group: **Core** · operations: **16** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateBroker` | N/A | not yet | tests/control/test_mq_operations.py |
| `ListBrokers` | N/A | not yet | tests/control/test_mq_operations.py |
| `DescribeBrokers` | N/A | not yet | tests/control/test_mq_operations.py |
| `DeleteBrokers` | N/A | not yet | tests/control/test_mq_operations.py |
| `UpdateBroker` | N/A | not yet | tests/control/test_mq_operations.py |
| `RebootBroker` | N/A | not yet | tests/control/test_mq_operations.py |
| `DescribeBrokerEngineTypes` | N/A | not yet | tests/control/test_mq_operations.py |
| `DescribeBrokerInstanceOptions` | N/A | not yet | tests/control/test_mq_operations.py |
| `CreateTags` | N/A | not yet | tests/control/test_mq_operations.py |
| `ListTags` | N/A | not yet | tests/control/test_mq_operations.py |
| `DeleteTags` | N/A | not yet | tests/control/test_mq_operations.py |
| `CreateUser` | N/A | not yet | tests/control/test_mq_operations.py |
| `DeleteUser` | N/A | not yet | tests/control/test_mq_operations.py |
| `ListUsers` | N/A | not yet | tests/control/test_mq_operations.py |
| `UpdateUser` | N/A | not yet | tests/control/test_mq_operations.py |
| `DescribeUser` | N/A | not yet | tests/control/test_mq_operations.py |

<!-- coverage:end -->
