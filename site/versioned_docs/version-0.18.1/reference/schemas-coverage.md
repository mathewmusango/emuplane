---
title: EventBridge Schemas coverage
sidebar_position: 89
---

Every EventBridge Schemas operation the emulator advertises, and what Emuplane does
with it. The API is REST-JSON routed on method + path under `/v1/registries...` and
`/tags/...`, signed with the `schemas` credential scope. There is no console action.

Registries, schemas, versions and tags are metadata records, so the tests need no
backend. `JSONSchemaDraft4` and `OpenApi3` content is validated on create and update,
every content change adds a version, `DescribeSchema` serves any named version, and
the read-only `aws.events` registry is listed under `Scope=AWS`.

The table is generated from the emulator's own operation list; every row names the
test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **15**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **15**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **6**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/15) · CLI 🔴 Not started (0/15)

- Group: **Extended** · operations: **15** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateRegistry` | N/A | not yet | tests/control/test_schemas_operations.py |
| `CreateSchema` | N/A | not yet | tests/control/test_schemas_operations.py |
| `DeleteRegistry` | N/A | not yet | tests/control/test_schemas_operations.py |
| `DeleteSchema` | N/A | not yet | tests/control/test_schemas_operations.py |
| `DeleteSchemaVersion` | N/A | not yet | tests/control/test_schemas_operations.py |
| `DescribeRegistry` | N/A | not yet | tests/control/test_schemas_operations.py |
| `DescribeSchema` | N/A | not yet | tests/control/test_schemas_operations.py |
| `ListRegistries` | N/A | not yet | tests/control/test_schemas_operations.py |
| `ListSchemaVersions` | N/A | not yet | tests/control/test_schemas_operations.py |
| `ListSchemas` | N/A | not yet | tests/control/test_schemas_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_schemas_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_schemas_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_schemas_operations.py |
| `UpdateRegistry` | N/A | not yet | tests/control/test_schemas_operations.py |
| `UpdateSchema` | N/A | not yet | tests/control/test_schemas_operations.py |

<!-- coverage:end -->
