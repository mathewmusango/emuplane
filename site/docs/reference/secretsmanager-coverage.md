---
sidebar_position: 13
title: Secrets Manager coverage
---

Every Secrets Manager operation the emulator advertises, and what Emuplane does
with it. The console page is read-only today; list, create, put and delete are
catalogue actions reachable through `/api/exec`, while updates, versions, restore,
rotation, replication, tags and resource policies are reachable over the wire and
are exercised by the API tests.

The table is generated from the emulator's own operation list; the console column
names the page or `/api/exec` action that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **22**
- Console actions (`/api/exec`, the create page): **4**
- Operations with an emuplane test: **22**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **18**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **6**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/4) · CLI 🟢 Complete (22/22)

- Group: **Core** · operations: **22** · Console actions: **4**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateSecret` | create-secret | not yet | tests/control/test_secretsmanager_operations.py |
| `GetSecretValue` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `ListSecrets` | list-secrets | not yet | tests/control/test_secretsmanager_operations.py |
| `DeleteSecret` | delete-secret | not yet | tests/control/test_secretsmanager_operations.py |
| `UpdateSecret` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `DescribeSecret` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `PutSecretValue` | put-secret-value | not yet | tests/control/test_secretsmanager_operations.py |
| `UpdateSecretVersionStage` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `RestoreSecret` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `RotateSecret` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `CancelRotateSecret` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `GetRandomPassword` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `ListSecretVersionIds` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `ReplicateSecretToRegions` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `RemoveRegionsFromReplication` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `StopReplicationToReplica` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `TagResource` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `UntagResource` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `PutResourcePolicy` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `GetResourcePolicy` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `DeleteResourcePolicy` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |
| `ValidateResourcePolicy` | N/A | not a console action | tests/control/test_secretsmanager_operations.py |

<!-- coverage:end -->
