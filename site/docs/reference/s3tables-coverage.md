---
sidebar_position: 32
title: S3 Tables coverage
---

Every S3 Tables control-plane operation the emulator advertises, and what Emuplane
does with it. Tables are Iceberg-format; table buckets, namespaces and tables are
managed over REST/JSON, signed with the `s3tables` credential scope. The console
has its own pages under S3: Table Buckets lists and creates buckets, and a bucket's
Overview, Namespaces and Tables carry its encryption, storage class, maintenance,
metrics, policy and tags.

The emulator serves an Iceberg REST catalog at `/iceberg` so a Spark job can
create, load and commit tables; that is a data plane and is not counted here.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **39**
- Console actions (`/api/exec`, the create page): **39**
- Operations with an emuplane test: **39**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **38**
- Operations that are not console actions: **1**
- GET operations (Get/List/Head/Describe) shown in the console: **18** of **18**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (38/38) · CLI 🟢 Complete (39/39)

- Group: **Infrastructure** · operations: **39** · Console actions: **39**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateTableBucket` | create-table-bucket | S3 page › Table Buckets › Create table bucket | tests/control/test_s3tables_operations.py |
| `ListTableBuckets` | list-table-buckets | S3 page › Table Buckets | tests/control/test_s3tables_operations.py |
| `GetTableBucket` | get-table-bucket | S3 page › Table Buckets › Table bucket › Overview | tests/control/test_s3tables_operations.py |
| `DeleteTableBucket` | delete-table-bucket | S3 page › Table Buckets › Table bucket › Delete | tests/control/test_s3tables_operations.py |
| `CreateNamespace` | create-namespace | S3 page › Table bucket › Namespaces › Create namespace | tests/control/test_s3tables_operations.py |
| `ListNamespaces` | list-namespaces | S3 page › Table bucket › Namespaces | tests/control/test_s3tables_operations.py |
| `GetNamespace` | get-namespace | S3 page › Table bucket › Namespaces › Details | tests/control/test_s3tables_operations.py |
| `DeleteNamespace` | delete-namespace | S3 page › Table bucket › Namespaces › Delete | tests/control/test_s3tables_operations.py |
| `CreateTable` | create-table | S3 page › Table bucket › Namespaces › Create table | tests/control/test_s3tables_operations.py |
| `ListTables` | list-tables | S3 page › Table bucket › Namespaces › Tables | tests/control/test_s3tables_operations.py |
| `GetTable` | get-table | S3 page › Table bucket › Namespaces › Tables › Details | tests/control/test_s3tables_operations.py |
| `DeleteTable` | delete-table | S3 page › Table bucket › Namespaces › Tables › Delete | tests/control/test_s3tables_operations.py |
| `GetTableMetadataLocation` | get-table-metadata-location | S3 page › Table bucket › Namespaces › Tables › Details | tests/control/test_s3tables_operations.py |
| `UpdateTableMetadataLocation` | update-table-metadata-location | the Iceberg REST catalog's commit step; the console reads the metadata location | tests/control/test_s3tables_operations.py |
| `RenameTable` | rename-table | S3 page › Table bucket › Namespaces › Tables › Rename | tests/control/test_s3tables_operations.py |
| `GetTableBucketEncryption` | get-table-bucket-encryption | S3 page › Table bucket › Overview | tests/control/test_s3tables_operations.py |
| `PutTableBucketEncryption` | put-table-bucket-encryption | S3 page › Table bucket › Overview › Edit encryption | tests/control/test_s3tables_operations.py |
| `DeleteTableBucketEncryption` | delete-table-bucket-encryption | S3 page › Table bucket › Overview › Edit encryption › Reset to default | tests/control/test_s3tables_operations.py |
| `GetTableBucketMaintenanceConfiguration` | get-table-bucket-maintenance-configuration | S3 page › Table bucket › Overview | tests/control/test_s3tables_operations.py |
| `PutTableBucketMaintenanceConfiguration` | put-table-bucket-maintenance-configuration | S3 page › Table bucket › Overview › Edit maintenance | tests/control/test_s3tables_operations.py |
| `GetTableBucketPolicy` | get-table-bucket-policy | S3 page › Table bucket › Overview | tests/control/test_s3tables_operations.py |
| `PutTableBucketPolicy` | put-table-bucket-policy | S3 page › Table bucket › Overview › Edit policy | tests/control/test_s3tables_operations.py |
| `DeleteTableBucketPolicy` | delete-table-bucket-policy | S3 page › Table bucket › Overview › Edit policy (empty) | tests/control/test_s3tables_operations.py |
| `GetTableBucketStorageClass` | get-table-bucket-storage-class | S3 page › Table bucket › Overview | tests/control/test_s3tables_operations.py |
| `PutTableBucketStorageClass` | put-table-bucket-storage-class | S3 page › Table bucket › Overview › Edit storage class | tests/control/test_s3tables_operations.py |
| `GetTableBucketMetricsConfiguration` | get-table-bucket-metrics-configuration | S3 page › Table bucket › Overview | tests/control/test_s3tables_operations.py |
| `PutTableBucketMetricsConfiguration` | put-table-bucket-metrics-configuration | S3 page › Table bucket › Enable metrics | tests/control/test_s3tables_operations.py |
| `DeleteTableBucketMetricsConfiguration` | delete-table-bucket-metrics-configuration | S3 page › Table bucket › Disable metrics | tests/control/test_s3tables_operations.py |
| `GetTableEncryption` | get-table-encryption | S3 page › Table bucket › Namespaces › Tables › Details | tests/control/test_s3tables_operations.py |
| `GetTableStorageClass` | get-table-storage-class | S3 page › Table bucket › Namespaces › Tables › Details | tests/control/test_s3tables_operations.py |
| `GetTableMaintenanceConfiguration` | get-table-maintenance-configuration | S3 page › Table bucket › Namespaces › Tables › Details | tests/control/test_s3tables_operations.py |
| `PutTableMaintenanceConfiguration` | put-table-maintenance-configuration | S3 page › Table bucket › Namespaces › Tables › Details › Edit maintenance | tests/control/test_s3tables_operations.py |
| `GetTableMaintenanceJobStatus` | get-table-maintenance-job-status | S3 page › Table bucket › Namespaces › Tables › Details | tests/control/test_s3tables_operations.py |
| `GetTablePolicy` | get-table-policy | S3 page › Table bucket › Namespaces › Tables › Details | tests/control/test_s3tables_operations.py |
| `PutTablePolicy` | put-table-policy | S3 page › Table bucket › Namespaces › Tables › Details › Edit policy | tests/control/test_s3tables_operations.py |
| `DeleteTablePolicy` | delete-table-policy | S3 page › Table bucket › Namespaces › Tables › Details › Edit policy (empty) | tests/control/test_s3tables_operations.py |
| `TagResource` | tag-resource | S3 page › Table bucket › Overview › Edit tags | tests/control/test_s3tables_operations.py |
| `UntagResource` | untag-resource | S3 page › Table bucket › Overview › Tags › Remove | tests/control/test_s3tables_operations.py |
| `ListTagsForResource` | list-tags-for-resource | S3 page › Table bucket › Overview › Tags | tests/control/test_s3tables_operations.py |

<!-- coverage:end -->
