---
sidebar_position: 78
title: Athena coverage
---

Every Athena operation the emulator advertises, and what Emuplane does with it.
Requests are JSON with an `X-Amz-Target` naming the action, signed with the
`athena` credential scope. There is no console action.

A query needs a result location, so the suite creates an S3 bucket and points
`ResultConfiguration.OutputLocation` at it; the emulator runs the statement with
DuckDB when it is installed and answers deterministic mock results otherwise, then
writes the CSV to S3. Databases and table metadata come from the Glue Data Catalog,
which the suite creates under the `glue` scope. A stable workgroup carries the read,
update and tag rows; delete actions make their own workgroup, named query, data
catalog or prepared statement.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **32**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **32**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **16**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/32) · CLI 🔴 Not started (0/32)

- Group: **Infrastructure** · operations: **32** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `StartQueryExecution` | N/A | not yet | tests/control/test_athena_operations.py |
| `GetQueryExecution` | N/A | not yet | tests/control/test_athena_operations.py |
| `GetQueryResults` | N/A | not yet | tests/control/test_athena_operations.py |
| `StopQueryExecution` | N/A | not yet | tests/control/test_athena_operations.py |
| `ListQueryExecutions` | N/A | not yet | tests/control/test_athena_operations.py |
| `BatchGetQueryExecution` | N/A | not yet | tests/control/test_athena_operations.py |
| `CreateWorkGroup` | N/A | not yet | tests/control/test_athena_operations.py |
| `DeleteWorkGroup` | N/A | not yet | tests/control/test_athena_operations.py |
| `GetWorkGroup` | N/A | not yet | tests/control/test_athena_operations.py |
| `ListWorkGroups` | N/A | not yet | tests/control/test_athena_operations.py |
| `UpdateWorkGroup` | N/A | not yet | tests/control/test_athena_operations.py |
| `CreateNamedQuery` | N/A | not yet | tests/control/test_athena_operations.py |
| `DeleteNamedQuery` | N/A | not yet | tests/control/test_athena_operations.py |
| `GetNamedQuery` | N/A | not yet | tests/control/test_athena_operations.py |
| `ListNamedQueries` | N/A | not yet | tests/control/test_athena_operations.py |
| `BatchGetNamedQuery` | N/A | not yet | tests/control/test_athena_operations.py |
| `CreateDataCatalog` | N/A | not yet | tests/control/test_athena_operations.py |
| `GetDataCatalog` | N/A | not yet | tests/control/test_athena_operations.py |
| `ListDataCatalogs` | N/A | not yet | tests/control/test_athena_operations.py |
| `DeleteDataCatalog` | N/A | not yet | tests/control/test_athena_operations.py |
| `UpdateDataCatalog` | N/A | not yet | tests/control/test_athena_operations.py |
| `CreatePreparedStatement` | N/A | not yet | tests/control/test_athena_operations.py |
| `GetPreparedStatement` | N/A | not yet | tests/control/test_athena_operations.py |
| `DeletePreparedStatement` | N/A | not yet | tests/control/test_athena_operations.py |
| `ListPreparedStatements` | N/A | not yet | tests/control/test_athena_operations.py |
| `GetDatabase` | N/A | not yet | tests/control/test_athena_operations.py |
| `ListDatabases` | N/A | not yet | tests/control/test_athena_operations.py |
| `GetTableMetadata` | N/A | not yet | tests/control/test_athena_operations.py |
| `ListTableMetadata` | N/A | not yet | tests/control/test_athena_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_athena_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_athena_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_athena_operations.py |

<!-- coverage:end -->
