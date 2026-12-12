---
sidebar_position: 7
title: Lambda coverage
---

Every Lambda operation the emulator advertises, and what Emuplane does with it.
The console lists, inspects, invokes and deletes functions; versions, aliases,
layers, event sources, function URLs, concurrency and durable executions are
reachable over the wire and are exercised by the API tests.

The emulator also implements `PutResourcePolicy`, `GetResourcePolicy` and
`DeleteResourcePolicy` from 1.5.47, which its README row does not advertise; all
three are exercised on the wire by the same test file.

The table is generated from the emulator's own operation list; the console column
names the page or API explorer entry that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **57**
- Console actions (`/api/exec`, the create page): **4**
- Operations with an emuplane test: **57**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **53**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **24**
- Operations with no emuplane test: **0**

- Group: **Core** · operations: **57** · Console actions: **4**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateFunction` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteFunction` | delete-function | not yet | tests/control/test_lambda_operations.py |
| `GetFunction` | get-function | not yet | tests/control/test_lambda_operations.py |
| `GetFunctionConfiguration` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListFunctions` | list-functions | not yet | tests/control/test_lambda_operations.py |
| `Invoke` | invoke-function | not yet | tests/control/test_lambda_operations.py |
| `UpdateFunctionCode` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UpdateFunctionConfiguration` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `AddPermission` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `RemovePermission` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetPolicy` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListVersionsByFunction` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `PublishVersion` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `CreateAlias` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetAlias` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UpdateAlias` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteAlias` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListAliases` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `TagResource` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UntagResource` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListTags` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `CreateEventSourceMapping` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteEventSourceMapping` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetEventSourceMapping` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListEventSourceMappings` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UpdateEventSourceMapping` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `CreateFunctionUrlConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetFunctionUrlConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UpdateFunctionUrlConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteFunctionUrlConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListFunctionUrlConfigs` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `PutFunctionConcurrency` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetFunctionConcurrency` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteFunctionConcurrency` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `PutFunctionEventInvokeConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetFunctionEventInvokeConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UpdateFunctionEventInvokeConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteFunctionEventInvokeConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListFunctionEventInvokeConfigs` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `PublishLayerVersion` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetLayerVersion` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetLayerVersionByArn` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListLayerVersions` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteLayerVersion` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListLayers` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `AddLayerVersionPermission` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `RemoveLayerVersionPermission` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetLayerVersionPolicy` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `CheckpointDurableExecution` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetDurableExecution` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetDurableExecutionState` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetDurableExecutionHistory` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListDurableExecutionsByFunction` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `StopDurableExecution` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `SendDurableExecutionCallbackSuccess` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `SendDurableExecutionCallbackFailure` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `SendDurableExecutionCallbackHeartbeat` | N/A | not a console action | tests/control/test_lambda_operations.py |

<!-- coverage:end -->
