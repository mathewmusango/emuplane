---
sidebar_position: 7
title: Lambda coverage
---

Every Lambda operation the emulator advertises, and what Emuplane does with it.
The console lists, inspects, invokes and deletes functions, and carries the
lifecycle around them: configuration, versions and aliases, concurrency,
function URLs, resource policy, tags, layers, event source mappings and the
code-signing read. UpdateFunctionCode and UpdateFunctionConfiguration stay
wire-only because a package upload is not a console form, and durable
executions are reachable over the wire and exercised by the API tests.

The emulator also implements `PutResourcePolicy`, `GetResourcePolicy` and
`DeleteResourcePolicy` from 1.5.47, which its README row does not advertise; all
three are exercised on the wire by the same test file.

The emulator also implements `GetFunctionCodeSigningConfig`, which its README
row does not advertise: the console reads it for the Configuration tab's
code-signing value, `get-code-signing-config` is the 31st console action, and
`tests/control/test_lambda_console.py` covers it. The emulator has no
runtime-management configuration operation, so the console offers none.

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
- Console actions (`/api/exec`, the create page): **30** (plus `get-code-signing-config`)
- Operations with an emuplane test: **57**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **30**
- Operations that are not console actions: **27**
- GET operations (Get/List/Head/Describe) shown in the console: **12** of **24**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (30/30) · CLI 🟢 Complete (57/57)

- Group: **Core** · operations: **57** · Console actions: **30**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateFunction` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteFunction` | delete-function | Lambda page › Functions › Actions › Delete function | tests/control/test_lambda_operations.py |
| `GetFunction` | get-function | Lambda page › Function › Configuration | tests/control/test_lambda_operations.py |
| `GetFunctionConfiguration` | get-configuration | Lambda page › Function › Configuration | tests/control/test_lambda_operations.py |
| `ListFunctions` | list-functions | Lambda page › Functions | tests/control/test_lambda_operations.py |
| `Invoke` | invoke-function | Lambda page › Function › Test | tests/control/test_lambda_operations.py |
| `UpdateFunctionCode` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UpdateFunctionConfiguration` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `AddPermission` | add-permission | Lambda page › Function › Configuration › Add permission | tests/control/test_lambda_operations.py |
| `RemovePermission` | remove-permission | Lambda page › Function › Configuration › Remove statement | tests/control/test_lambda_operations.py |
| `GetPolicy` | get-policy | Lambda page › Function › Configuration | tests/control/test_lambda_operations.py |
| `ListVersionsByFunction` | list-versions | Lambda page › Function › Versions | tests/control/test_lambda_operations.py |
| `PublishVersion` | publish-version | Lambda page › Function › Versions › Publish version | tests/control/test_lambda_operations.py |
| `CreateAlias` | create-alias | Lambda page › Function › Aliases › Create alias | tests/control/test_lambda_operations.py |
| `GetAlias` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UpdateAlias` | update-alias | Lambda page › Function › Aliases › Edit | tests/control/test_lambda_operations.py |
| `DeleteAlias` | delete-alias | Lambda page › Function › Aliases › Delete | tests/control/test_lambda_operations.py |
| `ListAliases` | list-aliases | Lambda page › Function › Aliases | tests/control/test_lambda_operations.py |
| `TagResource` | tag-resource | Lambda page › Function › Tags › Add tag | tests/control/test_lambda_operations.py |
| `UntagResource` | untag-resource | Lambda page › Function › Tags › Remove | tests/control/test_lambda_operations.py |
| `ListTags` | list-tags | Lambda page › Function › Tags | tests/control/test_lambda_operations.py |
| `CreateEventSourceMapping` | create-event-source-mapping | Lambda page › Function › Triggers › Add trigger | tests/control/test_lambda_operations.py |
| `DeleteEventSourceMapping` | delete-event-source-mapping | Lambda page › Function › Triggers › Delete | tests/control/test_lambda_operations.py |
| `GetEventSourceMapping` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListEventSourceMappings` | list-event-source-mappings | Lambda page › Function › Triggers | tests/control/test_lambda_operations.py |
| `UpdateEventSourceMapping` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `CreateFunctionUrlConfig` | create-function-url | Lambda page › Function › Configuration › Create function URL | tests/control/test_lambda_operations.py |
| `GetFunctionUrlConfig` | get-function-url | Lambda page › Function › Configuration | tests/control/test_lambda_operations.py |
| `UpdateFunctionUrlConfig` | update-function-url | Lambda page › Function › Configuration › Edit function URL | tests/control/test_lambda_operations.py |
| `DeleteFunctionUrlConfig` | delete-function-url | Lambda page › Function › Configuration › Delete function URL | tests/control/test_lambda_operations.py |
| `ListFunctionUrlConfigs` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `PutFunctionConcurrency` | put-concurrency | Lambda page › Function › Configuration › Set concurrency | tests/control/test_lambda_operations.py |
| `GetFunctionConcurrency` | get-concurrency | Lambda page › Function › Configuration | tests/control/test_lambda_operations.py |
| `DeleteFunctionConcurrency` | delete-concurrency | Lambda page › Function › Configuration › Remove concurrency | tests/control/test_lambda_operations.py |
| `PutFunctionEventInvokeConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetFunctionEventInvokeConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `UpdateFunctionEventInvokeConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `DeleteFunctionEventInvokeConfig` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListFunctionEventInvokeConfigs` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `PublishLayerVersion` | publish-layer-version | Lambda page › Layers › Publish layer version | tests/control/test_lambda_operations.py |
| `GetLayerVersion` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `GetLayerVersionByArn` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListLayerVersions` | list-layer-versions | Lambda page › Layers › Layer versions | tests/control/test_lambda_operations.py |
| `DeleteLayerVersion` | N/A | not a console action | tests/control/test_lambda_operations.py |
| `ListLayers` | list-layers | Lambda page › Layers | tests/control/test_lambda_operations.py |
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


### Implemented beyond the advertised row

| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `GetFunctionCodeSigningConfig` | get-code-signing-config | Lambda page › Function › Configuration | tests/control/test_lambda_console.py |

<!-- coverage:end -->
