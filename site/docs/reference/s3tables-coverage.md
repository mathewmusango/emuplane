---
sidebar_position: 32
title: S3 Tables coverage
---

Every S3 Tables control-plane operation the emulator advertises, and what Emuplane
does with it. Tables are Iceberg-format; table buckets, namespaces and tables are
managed over REST/JSON, signed with the `s3tables` credential scope, and there is
no console action.

An unset encryption, storage class or maintenance configuration reads back as the
documented default rather than an empty answer, so a GET never has to be guarded.
The emulator also serves an Iceberg REST catalog at `/iceberg` so a Spark job can
create, load and commit tables; that is a data plane and is not counted here.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **39**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **39**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **18**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/39) · CLI 🔴 Not started (0/39)

- Group: **Infrastructure** · operations: **39** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateTableBucket` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `ListTableBuckets` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableBucket` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `DeleteTableBucket` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `CreateNamespace` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `ListNamespaces` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetNamespace` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `DeleteNamespace` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `CreateTable` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `ListTables` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTable` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `DeleteTable` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableMetadataLocation` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `UpdateTableMetadataLocation` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `RenameTable` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableBucketEncryption` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `PutTableBucketEncryption` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `DeleteTableBucketEncryption` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableBucketMaintenanceConfiguration` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `PutTableBucketMaintenanceConfiguration` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableBucketPolicy` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `PutTableBucketPolicy` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `DeleteTableBucketPolicy` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableBucketStorageClass` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `PutTableBucketStorageClass` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableBucketMetricsConfiguration` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `PutTableBucketMetricsConfiguration` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `DeleteTableBucketMetricsConfiguration` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableEncryption` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableStorageClass` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableMaintenanceConfiguration` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `PutTableMaintenanceConfiguration` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTableMaintenanceJobStatus` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `GetTablePolicy` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `PutTablePolicy` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `DeleteTablePolicy` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_s3tables_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_s3tables_operations.py |

<!-- coverage:end -->
