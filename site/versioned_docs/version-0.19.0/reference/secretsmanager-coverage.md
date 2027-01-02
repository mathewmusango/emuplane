---
sidebar_position: 13
title: Secrets Manager coverage
---

Every Secrets Manager operation the emulator advertises, and what Emuplane does
with it. JSON 1.0 under the `secretsmanager` target prefix. The console has its
own pages: the secrets list, the Store a new secret wizard (database credentials,
other database, other type as key/value or plaintext, encryption key, optional
rotation), and a secret's Secret details, Secret value, Versions, Rotation,
Replication, Tags and Resource policy tabs. The operations below name the action
and console page that reach each one.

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
- Console actions (`/api/exec`, the create page): **22**
- Operations with an emuplane test: **22**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **22**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **6** of **6**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (22/22) · CLI 🟢 Complete (22/22)

- Group: **Core** · operations: **22** · Console actions: **22**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateSecret` | create-secret | Secrets Manager page › Store a new secret | tests/control/test_secretsmanager_operations.py |
| `GetSecretValue` | get-secret-value | Secrets Manager page › Secret › Secret value | tests/control/test_secretsmanager_operations.py |
| `ListSecrets` | list-secrets | Secrets Manager page › Secrets | tests/control/test_secretsmanager_operations.py |
| `DeleteSecret` | delete-secret | Secrets Manager page › Secret › Delete secret | tests/control/test_secretsmanager_operations.py |
| `UpdateSecret` | update-secret | Secrets Manager page › Secret › Secret details › Edit | tests/control/test_secretsmanager_operations.py |
| `DescribeSecret` | describe-secret | Secrets Manager page › Secret › Secret details | tests/control/test_secretsmanager_operations.py |
| `PutSecretValue` | put-secret-value | Secrets Manager page › Secret › Secret value › Edit; Versions › Put new version | tests/control/test_secretsmanager_operations.py |
| `UpdateSecretVersionStage` | update-secret-version-stage | Secrets Manager page › Secret › Versions › Edit staging labels | tests/control/test_secretsmanager_operations.py |
| `RestoreSecret` | restore-secret | Secrets Manager page › Secret › Restore secret | tests/control/test_secretsmanager_operations.py |
| `RotateSecret` | rotate-secret | Secrets Manager page › Secret › Rotation › Configure rotation | tests/control/test_secretsmanager_operations.py |
| `CancelRotateSecret` | cancel-rotate-secret | Secrets Manager page › Secret › Rotation › Cancel rotation | tests/control/test_secretsmanager_operations.py |
| `GetRandomPassword` | get-random-password | Secrets Manager page › Store a new secret › Generate password | tests/control/test_secretsmanager_operations.py |
| `ListSecretVersionIds` | list-secret-version-ids | Secrets Manager page › Secret › Versions | tests/control/test_secretsmanager_operations.py |
| `ReplicateSecretToRegions` | replicate-secret-to-regions | Secrets Manager page › Secret › Replication › Replicate secret to additional Regions | tests/control/test_secretsmanager_operations.py |
| `RemoveRegionsFromReplication` | remove-regions-from-replication | Secrets Manager page › Secret › Replication › Remove | tests/control/test_secretsmanager_operations.py |
| `StopReplicationToReplica` | stop-replication-to-replica | Secrets Manager page › Secret › Replication › Stop replication to replica | tests/control/test_secretsmanager_operations.py |
| `TagResource` | tag-resource | Secrets Manager page › Secret › Tags › Add tag | tests/control/test_secretsmanager_operations.py |
| `UntagResource` | untag-resource | Secrets Manager page › Secret › Tags › Remove | tests/control/test_secretsmanager_operations.py |
| `PutResourcePolicy` | put-resource-policy | Secrets Manager page › Secret › Resource policy › Save policy | tests/control/test_secretsmanager_operations.py |
| `GetResourcePolicy` | get-resource-policy | Secrets Manager page › Secret › Resource policy | tests/control/test_secretsmanager_operations.py |
| `DeleteResourcePolicy` | delete-resource-policy | Secrets Manager page › Secret › Resource policy › Delete policy | tests/control/test_secretsmanager_operations.py |
| `ValidateResourcePolicy` | validate-resource-policy | Secrets Manager page › Secret › Resource policy › Validate | tests/control/test_secretsmanager_operations.py |

<!-- coverage:end -->
