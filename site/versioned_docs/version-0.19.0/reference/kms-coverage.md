---
sidebar_position: 40
title: KMS coverage
---

Every KMS operation the emulator advertises, and what Emuplane does with it. The
service speaks JSON (`TrentService`), is signed with the `kms` credential scope,
and the console has its own KMS pages: the overview, customer managed keys, AWS
managed keys, keys shared with me, custom key store pages, the six-step Create key
wizard, and a key's key policy, cryptographic configuration, tags, key material
and rotations, aliases and grants. Every GUI-capable operation is a console action
and is exercised from the console path and over the signed wire.

Symmetric encryption is an emulation — a key-derived pad, not AES — while
asymmetric signing, MACs and data key pairs use the real `cryptography`
primitives. Imported key material follows AWS's own wrap-and-import flow.
Multi-Region keys share their material between regions, grants are stored and
listed but not evaluated, and tags, policies, rotation and scheduled deletion are
key records. Custom key stores and AWS RAM resource shares are not modelled, so
their pages stay empty and RotateKeyOnDemand is disabled.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **41**
- Console actions (`/api/exec`, the create page): **30**
- Operations with an emuplane test: **41**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **30**
- Operations that are not console actions: **11**
- GET operations (Get/List/Head/Describe) shown in the console: **10** of **10**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (30/30) · CLI 🟢 Complete (41/41)

- Group: **Core** · operations: **41** · Console actions: **30**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateKey` | create-key | KMS page › Customer managed keys › Create key | tests/control/test_kms_operations.py |
| `ReplicateKey` | replicate-key | KMS page › Key › Key actions › Replicate key | tests/control/test_kms_operations.py |
| `ListKeys` | list-keys | KMS page › Customer managed keys | tests/control/test_kms_operations.py |
| `DescribeKey` | describe-key | KMS page › Key › General configuration | tests/control/test_kms_operations.py |
| `GetPublicKey` | get-public-key | KMS page › Key › Cryptographic configuration › Public key | tests/control/test_kms_operations.py |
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
| `CreateAlias` | create-alias | KMS page › Key › Aliases › Create alias | tests/control/test_kms_operations.py |
| `DeleteAlias` | delete-alias | KMS page › Key › Aliases › Delete | tests/control/test_kms_operations.py |
| `ListAliases` | list-aliases | KMS page › Key › Aliases | tests/control/test_kms_operations.py |
| `UpdateAlias` | update-alias | KMS page › Key › Aliases › Edit | tests/control/test_kms_operations.py |
| `UpdateKeyDescription` | update-key-description | KMS page › Key › Edit | tests/control/test_kms_operations.py |
| `EnableKeyRotation` | enable-key-rotation | KMS page › Key › Key material and rotations › Edit | tests/control/test_kms_operations.py |
| `DisableKeyRotation` | disable-key-rotation | KMS page › Key › Key material and rotations › Edit | tests/control/test_kms_operations.py |
| `GetKeyRotationStatus` | get-key-rotation-status | KMS page › Key › Key material and rotations | tests/control/test_kms_operations.py |
| `GetKeyPolicy` | get-key-policy | KMS page › Key › Key policy | tests/control/test_kms_operations.py |
| `PutKeyPolicy` | put-key-policy | KMS page › Key › Key policy › Edit key policy | tests/control/test_kms_operations.py |
| `ListKeyPolicies` | list-key-policies | KMS page › Key › Key policy | tests/control/test_kms_operations.py |
| `EnableKey` | enable-key | KMS page › Key › Key actions › Enable | tests/control/test_kms_operations.py |
| `DisableKey` | disable-key | KMS page › Key › Key actions › Disable | tests/control/test_kms_operations.py |
| `ScheduleKeyDeletion` | schedule-key-deletion | KMS page › Key › Key actions › Schedule key deletion | tests/control/test_kms_operations.py |
| `CancelKeyDeletion` | cancel-key-deletion | KMS page › Key › Key actions › Cancel key deletion | tests/control/test_kms_operations.py |
| `TagResource` | tag-resource | KMS page › Key › Tags › Add tag | tests/control/test_kms_operations.py |
| `UntagResource` | untag-resource | KMS page › Key › Tags › Remove | tests/control/test_kms_operations.py |
| `ListResourceTags` | list-resource-tags | KMS page › Key › Tags | tests/control/test_kms_operations.py |
| `GetParametersForImport` | get-parameters-for-import | KMS page › Key › Key material and rotations › Import key material | tests/control/test_kms_operations.py |
| `ImportKeyMaterial` | import-key-material | KMS page › Key › Key material and rotations › Import key material | tests/control/test_kms_operations.py |
| `DeleteImportedKeyMaterial` | delete-imported-key-material | KMS page › Key › Key material and rotations › Delete current key material | tests/control/test_kms_operations.py |
| `CreateGrant` | create-grant | KMS page › Key › Grants › Create grant | tests/control/test_kms_operations.py |
| `ListGrants` | list-grants | KMS page › Key › Grants | tests/control/test_kms_operations.py |
| `RevokeGrant` | revoke-grant | KMS page › Key › Grants › Revoke | tests/control/test_kms_operations.py |
| `RetireGrant` | retire-grant | KMS page › Key › Grants › Retire | tests/control/test_kms_operations.py |

<!-- coverage:end -->
