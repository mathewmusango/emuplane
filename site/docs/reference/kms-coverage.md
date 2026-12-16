---
sidebar_position: 40
title: KMS coverage
---

Every KMS operation the emulator advertises, and what Emuplane does with it. The
service speaks JSON (`TrentService`), is signed with the `kms` credential scope,
and has no console action.

Symmetric encryption is an emulation — a key-derived pad, not AES — while
asymmetric signing, MACs and data key pairs use the real `cryptography`
primitives. Imported key material follows AWS's own wrap-and-import flow.
Multi-Region keys share their material between regions, grants are stored and
listed but not evaluated, and tags, policies, rotation and scheduled deletion are
key records.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **41**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **41**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **41**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **10**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (0/0) · CLI 🟢 Complete (41/41)

- Group: **Core** · operations: **41** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateKey` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `ReplicateKey` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `ListKeys` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `DescribeKey` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GetPublicKey` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `Sign` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `Verify` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `Encrypt` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `Decrypt` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GenerateMac` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `VerifyMac` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GenerateDataKey` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GenerateDataKeyWithoutPlaintext` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GenerateDataKeyPair` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GenerateDataKeyPairWithoutPlaintext` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GenerateRandom` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `CreateAlias` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `DeleteAlias` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `ListAliases` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `UpdateAlias` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `UpdateKeyDescription` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `EnableKeyRotation` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `DisableKeyRotation` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GetKeyRotationStatus` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GetKeyPolicy` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `PutKeyPolicy` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `ListKeyPolicies` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `EnableKey` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `DisableKey` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `ScheduleKeyDeletion` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `CancelKeyDeletion` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `TagResource` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `UntagResource` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `ListResourceTags` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `GetParametersForImport` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `ImportKeyMaterial` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `DeleteImportedKeyMaterial` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `CreateGrant` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `ListGrants` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `RevokeGrant` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |
| `RetireGrant` | N/A | not a console action (keys are managed from a client) | tests/control/test_kms_operations.py |

<!-- coverage:end -->
