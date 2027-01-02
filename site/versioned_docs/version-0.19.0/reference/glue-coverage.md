---
sidebar_position: 80
title: Glue coverage
---

Every Glue operation the emulator advertises, and what Emuplane does with it.
Requests are JSON with an `X-Amz-Target` naming the action, signed with the `glue`
credential scope; there is no console action.

The Data Catalog is the book of record: databases, tables, partitions, column
statistics and partition indexes. Crawlers, jobs, triggers, workflows,
connections, classifiers and security configurations are control-plane records — a
crawler finishes after five seconds, a Spark job without Docker succeeds at once,
and a shell job whose script resolves to a Python file really runs it, so the stop
test uploads a script that sleeps.

Table optimizers follow a real-AWS capture: creating one needs a storage location
and an Iceberg `metadata_location` parameter, and with `AUTH=true` the optimizer
role must allow `glue:GetTable` and the location's bucket, so the suite creates an
IAM role with that inline policy (the in-process stand-in skips the check). Delete
tests create their own resource; stable records are restored by their update tests.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **89**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **89**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **33**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/89) · CLI 🔴 Not started (0/89)

- Group: **Infrastructure** · operations: **89** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateDatabase` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteDatabase` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetDatabase` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetDatabases` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateDatabase` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateTable` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteTable` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetTable` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetTables` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateTable` | N/A | not yet | tests/control/test_glue_operations.py |
| `BatchDeleteTable` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreatePartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeletePartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetPartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetPartitions` | N/A | not yet | tests/control/test_glue_operations.py |
| `BatchCreatePartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `BatchGetPartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `BatchDeletePartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreatePartitionIndex` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetPartitionIndexes` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeletePartitionIndex` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetColumnStatisticsForTable` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateColumnStatisticsForTable` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteColumnStatisticsForTable` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetColumnStatisticsForPartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateColumnStatisticsForPartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteColumnStatisticsForPartition` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateConnection` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteConnection` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetConnection` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetConnections` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateCrawler` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteCrawler` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetCrawler` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetCrawlers` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateCrawler` | N/A | not yet | tests/control/test_glue_operations.py |
| `StartCrawler` | N/A | not yet | tests/control/test_glue_operations.py |
| `StopCrawler` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetCrawlerMetrics` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateJob` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteJob` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetJob` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetJobs` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateJob` | N/A | not yet | tests/control/test_glue_operations.py |
| `StartJobRun` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetJobRun` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetJobRuns` | N/A | not yet | tests/control/test_glue_operations.py |
| `BatchStopJobRun` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateTrigger` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetTrigger` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteTrigger` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateTrigger` | N/A | not yet | tests/control/test_glue_operations.py |
| `StartTrigger` | N/A | not yet | tests/control/test_glue_operations.py |
| `StopTrigger` | N/A | not yet | tests/control/test_glue_operations.py |
| `ListTriggers` | N/A | not yet | tests/control/test_glue_operations.py |
| `BatchGetTriggers` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetTriggers` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateWorkflow` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetWorkflow` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteWorkflow` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateWorkflow` | N/A | not yet | tests/control/test_glue_operations.py |
| `StartWorkflowRun` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateUserDefinedFunction` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateUserDefinedFunction` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteUserDefinedFunction` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetUserDefinedFunction` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetUserDefinedFunctions` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateSecurityConfiguration` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteSecurityConfiguration` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetSecurityConfiguration` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetSecurityConfigurations` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateClassifier` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetClassifier` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetClassifiers` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteClassifier` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateTableOptimizer` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetTableOptimizer` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateTableOptimizer` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteTableOptimizer` | N/A | not yet | tests/control/test_glue_operations.py |
| `BatchGetTableOptimizer` | N/A | not yet | tests/control/test_glue_operations.py |
| `ListTableOptimizerRuns` | N/A | not yet | tests/control/test_glue_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_glue_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetTags` | N/A | not yet | tests/control/test_glue_operations.py |
| `CreateCatalog` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetCatalog` | N/A | not yet | tests/control/test_glue_operations.py |
| `GetCatalogs` | N/A | not yet | tests/control/test_glue_operations.py |
| `UpdateCatalog` | N/A | not yet | tests/control/test_glue_operations.py |
| `DeleteCatalog` | N/A | not yet | tests/control/test_glue_operations.py |

<!-- coverage:end -->
