---
sidebar_position: 3
title: S3 Files coverage
---

Every S3 Files operation the emulator advertises, and what Emuplane does with it.
This is a separate service from S3 — file systems, mount targets, access points and
policies — so it gets its own page rather than being folded into the S3 ledger.
The console has its own pages under S3: File Systems lists and creates file
systems, and a file system's Overview, Mount targets and Access points carry its
policy, synchronization configuration, tags and both child resources.

The table is generated from the emulator's own operation list; the console column
says what the UI does today, and a dash under *Emuplane test* means nothing in this
repository exercises the operation yet.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **21**
- Console actions (`/api/exec`, the create page): **21**
- Operations with an emuplane test: **21**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **21**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **9** of **9**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (21/21) · CLI 🟢 Complete (21/21)

- Group: **Infrastructure** · operations: **21** · Console actions: **21**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateFileSystem` | create-file-system | S3 page › File Systems › Create file system | tests/s3/test_s3files_operations.py (create file system is read back by get and list) |
| `GetFileSystem` | get-file-system | S3 page › File Systems › File system › Overview | tests/s3/test_s3files_operations.py (create file system is read back by get and list) |
| `ListFileSystems` | list-file-systems | S3 page › File Systems | tests/s3/test_children.py (listing parsed) |
| `DeleteFileSystem` | delete-file-system | S3 page › File Systems › File system › Delete | tests/s3/test_s3files_operations.py (delete file system removes the file system it created) |
| `CreateMountTarget` | create-mount-target | S3 page › File system › Mount targets › Create mount target | tests/s3/test_s3files_operations.py (mount target lifecycle) |
| `GetMountTarget` | get-mount-target | S3 page › File system › Mount targets › Details | tests/s3/test_s3files_operations.py (mount target lifecycle) |
| `ListMountTargets` | list-mount-targets | S3 page › File system › Mount targets | tests/s3/test_s3files_operations.py (mount target lifecycle) |
| `UpdateMountTarget` | update-mount-target | S3 page › File system › Mount targets › Edit | tests/s3/test_s3files_operations.py (mount target lifecycle) |
| `DeleteMountTarget` | delete-mount-target | S3 page › File system › Mount targets › Delete | tests/s3/test_s3files_operations.py (mount target lifecycle) |
| `CreateAccessPoint` | create-access-point | S3 page › File system › Access points › Create access point | tests/s3/test_s3files_operations.py (access point lifecycle) |
| `GetAccessPoint` | get-access-point | S3 page › File system › Access points › Details | tests/s3/test_s3files_operations.py (access point lifecycle) |
| `ListAccessPoints` | list-access-points | S3 page › File system › Access points | tests/s3/test_s3files_operations.py (access point lifecycle) |
| `DeleteAccessPoint` | delete-access-point | S3 page › File system › Access points › Delete | tests/s3/test_s3files_operations.py (access point lifecycle) |
| `GetFileSystemPolicy` | get-file-system-policy | S3 page › File system › Overview | tests/s3/test_s3files_operations.py (file system policy is put read and deleted) |
| `PutFileSystemPolicy` | put-file-system-policy | S3 page › File system › Overview › Edit policy | tests/s3/test_s3files_operations.py (file system policy is put read and deleted) |
| `DeleteFileSystemPolicy` | delete-file-system-policy | S3 page › File system › Overview › Edit policy (empty) | tests/s3/test_s3files_operations.py (file system policy is put read and deleted) |
| `GetSynchronizationConfiguration` | get-synchronization-configuration | S3 page › File system › Overview | tests/s3/test_s3files_operations.py (synchronization configuration is put and read) |
| `PutSynchronizationConfiguration` | put-synchronization-configuration | S3 page › File system › Overview › Edit synchronization | tests/s3/test_s3files_operations.py (synchronization configuration is put and read) |
| `TagResource` | tag-resource | S3 page › File system › Overview › Add tags | tests/s3/test_s3files_operations.py (tags are tagged listed and untagged) |
| `UntagResource` | untag-resource | S3 page › File system › Overview › Tags › Remove | tests/s3/test_s3files_operations.py (tags are tagged listed and untagged) |
| `ListTagsForResource` | list-tags-for-resource | S3 page › File system › Overview › Tags | tests/s3/test_s3files_operations.py (tags are tagged listed and untagged) |

<!-- coverage:end -->
