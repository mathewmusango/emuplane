---
sidebar_position: 42
title: EFS coverage
---

Every EFS operation the emulator advertises, and what Emuplane does with it. The
service is REST/JSON under `/2015-02-01/*`, signed with the `elasticfilesystem`
credential scope. There is no console action.

A file system is idempotent on its `CreationToken`. Mount targets are records
checked against the EC2 subnet, security groups and zone. Replication creates
records and copies nothing, and a file system in a replication configuration
cannot be deleted until the configuration is removed.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **28**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **28**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **10**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/28) · CLI 🔴 Not started (0/28)

- Group: **Infrastructure** · operations: **28** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateFileSystem` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeFileSystems` | N/A | not yet | tests/control/test_efs_operations.py |
| `DeleteFileSystem` | N/A | not yet | tests/control/test_efs_operations.py |
| `UpdateFileSystem` | N/A | not yet | tests/control/test_efs_operations.py |
| `CreateMountTarget` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeMountTargets` | N/A | not yet | tests/control/test_efs_operations.py |
| `DeleteMountTarget` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeMountTargetSecurityGroups` | N/A | not yet | tests/control/test_efs_operations.py |
| `ModifyMountTargetSecurityGroups` | N/A | not yet | tests/control/test_efs_operations.py |
| `CreateAccessPoint` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeAccessPoints` | N/A | not yet | tests/control/test_efs_operations.py |
| `DeleteAccessPoint` | N/A | not yet | tests/control/test_efs_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_efs_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_efs_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_efs_operations.py |
| `PutLifecycleConfiguration` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeLifecycleConfiguration` | N/A | not yet | tests/control/test_efs_operations.py |
| `PutBackupPolicy` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeBackupPolicy` | N/A | not yet | tests/control/test_efs_operations.py |
| `PutFileSystemPolicy` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeFileSystemPolicy` | N/A | not yet | tests/control/test_efs_operations.py |
| `DeleteFileSystemPolicy` | N/A | not yet | tests/control/test_efs_operations.py |
| `UpdateFileSystemProtection` | N/A | not yet | tests/control/test_efs_operations.py |
| `CreateReplicationConfiguration` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeReplicationConfigurations` | N/A | not yet | tests/control/test_efs_operations.py |
| `DeleteReplicationConfiguration` | N/A | not yet | tests/control/test_efs_operations.py |
| `DescribeAccountPreferences` | N/A | not yet | tests/control/test_efs_operations.py |
| `PutAccountPreferences` | N/A | not yet | tests/control/test_efs_operations.py |

<!-- coverage:end -->
