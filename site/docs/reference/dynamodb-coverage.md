---
sidebar_position: 10
title: DynamoDB coverage
---

Every DynamoDB operation the emulator advertises, and what Emuplane does with it.
The console has the AWS-shaped pages: a dashboard, tables with a full create-table
flow, table tabs for settings, indexes, metrics, global tables, backups, exports
and streams, permissions and items, a PartiQL editor, top-level backups, exports
and imports, settings and the ElastiCache integration view. Every advertised
operation is a console action, and the emulator's unadvertised handlers are listed
below the table so the counts stay honest.

The table is generated from the emulator's own operation list; the console column
names the page or `/api/exec` action that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **27**
- Console actions (`/api/exec`, the create page): **27** (plus `batch-execute-statement`, `create-backup`, `delete-backup`, `delete-resource-policy`, `describe-backup`, `describe-contributor-insights`, `describe-export`, `describe-import`, `describe-limits`, `execute-statement`, `execute-transaction`, `export-table-to-point-in-time`, `get-resource-policy`, `import-table`, `list-backups`, `list-contributor-insights`, `list-exports`, `list-imports`, `put-resource-policy`, `restore-table-from-backup`, `restore-table-to-point-in-time`, `search-vectors`, `update-contributor-insights`)
- Operations with an emuplane test: **27**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **27**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **8** of **8**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (27/27) · CLI 🟢 Complete (27/27)

- Group: **Core** · operations: **27** · Console actions: **27**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateTable` | create-table | DynamoDB page › Create table | tests/control/test_dynamodb_console.py |
| `UpdateTable` | update-table | DynamoDB page › Table › Overview › Edit table; Indexes; Global tables; Exports and streams | tests/control/test_dynamodb_console.py |
| `DeleteTable` | delete-table | DynamoDB page › Tables › Actions › Delete table | tests/control/test_dynamodb_console.py |
| `DescribeTable` | describe-table | DynamoDB page › Table › Overview | tests/control/test_dynamodb_console.py |
| `ListTables` | list-tables | DynamoDB page › Tables | tests/control/test_dynamodb_console.py |
| `PutItem` | put-item | DynamoDB page › Table › Explore items › Create item | tests/control/test_dynamodb_console.py |
| `GetItem` | get-item | DynamoDB page › Table › Explore items › Get item | tests/control/test_dynamodb_console.py |
| `DeleteItem` | delete-item | DynamoDB page › Table › Explore items › Delete | tests/control/test_dynamodb_console.py |
| `UpdateItem` | update-item | DynamoDB page › Table › Explore items › Update item | tests/control/test_dynamodb_console.py |
| `Query` | query | DynamoDB page › Table › Explore items › Query | tests/control/test_dynamodb_console.py |
| `Scan` | scan | DynamoDB page › Table › Explore items › Scan | tests/control/test_dynamodb_console.py |
| `BatchWriteItem` | batch-write-item | DynamoDB page › Table › Explore items › Batch write | tests/control/test_dynamodb_console.py |
| `BatchGetItem` | batch-get-item | DynamoDB page › Table › Explore items › Batch get | tests/control/test_dynamodb_console.py |
| `TransactWriteItems` | transact-write-items | DynamoDB page › Table › Explore items › Transact write | tests/control/test_dynamodb_console.py |
| `TransactGetItems` | transact-get-items | DynamoDB page › Table › Explore items › Transact get | tests/control/test_dynamodb_console.py |
| `DescribeTimeToLive` | describe-ttl | DynamoDB page › Table › Overview | tests/control/test_dynamodb_console.py |
| `UpdateTimeToLive` | update-ttl | DynamoDB page › Table › Overview › Save TTL | tests/control/test_dynamodb_console.py |
| `DescribeContinuousBackups` | describe-pitr | DynamoDB page › Table › Overview | tests/control/test_dynamodb_console.py |
| `UpdateContinuousBackups` | update-pitr | DynamoDB page › Table › Overview › Save recovery | tests/control/test_dynamodb_console.py |
| `DescribeEndpoints` | describe-endpoints | DynamoDB page › Settings | tests/control/test_dynamodb_console.py |
| `TagResource` | tag-resource | DynamoDB page › Table › Overview › Manage tags | tests/control/test_dynamodb_console.py |
| `UntagResource` | untag-resource | DynamoDB page › Table › Overview › Remove | tests/control/test_dynamodb_console.py |
| `ListTagsOfResource` | list-tags | DynamoDB page › Table › Overview | tests/control/test_dynamodb_console.py |
| `EnableKinesisStreamingDestination` | enable-kinesis-streaming | DynamoDB page › Table › Exports and streams › Enable destination | tests/control/test_dynamodb_console.py |
| `DisableKinesisStreamingDestination` | disable-kinesis-streaming | DynamoDB page › Table › Exports and streams › Disable destination | tests/control/test_dynamodb_console.py |
| `DescribeKinesisStreamingDestination` | describe-kinesis-streaming | DynamoDB page › Table › Exports and streams | tests/control/test_dynamodb_console.py |
| `UpdateKinesisStreamingDestination` | update-kinesis-streaming | DynamoDB page › Table › Exports and streams › Update destination | tests/control/test_dynamodb_console.py |


### Implemented beyond the advertised row

| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `ExecuteStatement` | execute-statement | DynamoDB page › PartiQL editor › Run | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `BatchExecuteStatement` | batch-execute-statement | DynamoDB page › PartiQL editor › Run batch | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `ExecuteTransaction` | execute-transaction | DynamoDB page › PartiQL editor › Run transaction | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `UpdateContributorInsights` | update-contributor-insights | DynamoDB page › Table › Monitor › Enable Contributor Insights | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `DescribeContributorInsights` | describe-contributor-insights | DynamoDB page › Table › Monitor | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `ListContributorInsights` | list-contributor-insights | DynamoDB page › Table › Monitor; Settings | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `PutResourcePolicy` | put-resource-policy | DynamoDB page › Table › Permissions › Save policy | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `GetResourcePolicy` | get-resource-policy | DynamoDB page › Table › Permissions | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `DeleteResourcePolicy` | delete-resource-policy | DynamoDB page › Table › Permissions › Delete policy | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `ExportTableToPointInTime` | export-table-to-point-in-time | DynamoDB page › Exports to S3 › Export to S3; Table › Exports and streams | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `DescribeExport` | describe-export | DynamoDB page › Exports to S3 › View details | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `ListExports` | list-exports | DynamoDB page › Exports to S3 | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `ImportTable` | import-table | DynamoDB page › Imports from S3 › Import from S3 | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `DescribeImport` | describe-import | DynamoDB page › Imports from S3 › View details | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `ListImports` | list-imports | DynamoDB page › Imports from S3 | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `CreateBackup` | create-backup | DynamoDB page › Backups › Create backup; Table › Backups | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `DescribeBackup` | describe-backup | DynamoDB page › Backups › Details | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `DeleteBackup` | delete-backup | DynamoDB page › Backups › Delete | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `ListBackups` | list-backups | DynamoDB page › Backups | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `RestoreTableFromBackup` | restore-table-from-backup | DynamoDB page › Backups › Restore | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `RestoreTableToPointInTime` | restore-table-to-point-in-time | DynamoDB page › Backups › Restore to point in time; Table › Backups | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `DescribeLimits` | describe-limits | DynamoDB page › Settings | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |
| `SearchVectors` | search-vectors | DynamoDB page › Table › Explore items › Vector search | tests/control/test_dynamodb_console.py; tests/clients/test_sdk_dynamodb_operations.py |

<!-- coverage:end -->
