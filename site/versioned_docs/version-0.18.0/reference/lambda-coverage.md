---
sidebar_position: 7
title: Lambda coverage
---

Every Lambda operation the emulator advertises, and what Emuplane does with it.
The console is laid out as AWS's Lambda console: a Functions dashboard with
account resources, a Create function page, one function's Code, Test, Monitor,
Configuration, Aliases and Versions tabs, the Configuration sub-navigation, and
a layer catalogue with per-version details, permissions and delete.

Every advertised operation has a console action and a GUI path. The emulator also
answers operations its README row omits — `GetAccountSettings`, the 2026-07-09
`PutResourcePolicy`/`GetResourcePolicy`/`DeleteResourcePolicy` operations,
`GetFunctionCodeSigningConfig` and the attach/detach pair,
`GetFunctionRecursionConfig`/`PutFunctionRecursionConfig`, the provisioned
concurrency trio and `InvokeWithResponseStream` — and each is exposed as a
console action and listed below the table. The emulator has no
runtime-management configuration operation, so the console offers none.

The table is generated from the emulator's own operation list; the console column
names the action or page that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **57**
- Console actions (`/api/exec`, the create page): **57** (plus `delete-code-signing-config`, `delete-provisioned-concurrency`, `delete-resource-policy`, `get-account-settings`, `get-code-signing-config`, `get-provisioned-concurrency`, `get-recursion-config`, `get-resource-policy`, `invoke-with-response-stream`, `put-code-signing-config`, `put-provisioned-concurrency`, `put-recursion-config`, `put-resource-policy`)
- Operations with an emuplane test: **57**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **57**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **24** of **24**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (57/57) · CLI 🟢 Complete (57/57)

- Group: **Core** · operations: **57** · Console actions: **57**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateFunction` | create-function | Lambda page › Create function | tests/control/test_lambda_console.py |
| `DeleteFunction` | delete-function | Lambda page › Functions › Actions › Delete function | tests/control/test_lambda_console.py |
| `GetFunction` | get-function | Lambda page › Function › Overview | tests/control/test_lambda_console.py |
| `GetFunctionConfiguration` | get-configuration | Lambda page › Function › Configuration | tests/control/test_lambda_console.py |
| `ListFunctions` | list-functions | Lambda page › Functions | tests/control/test_lambda_console.py |
| `Invoke` | invoke-function | Lambda page › Function › Test | tests/control/test_lambda_console.py |
| `UpdateFunctionCode` | update-function-code | Lambda page › Function › Code › Update code | tests/control/test_lambda_console.py |
| `UpdateFunctionConfiguration` | update-function-configuration | Lambda page › Function › Configuration › General configuration › Edit | tests/control/test_lambda_console.py |
| `AddPermission` | add-permission | Lambda page › Function › Configuration › Permissions › Add permission | tests/control/test_lambda_console.py |
| `RemovePermission` | remove-permission | Lambda page › Function › Configuration › Permissions › Remove statement | tests/control/test_lambda_console.py |
| `GetPolicy` | get-policy | Lambda page › Function › Configuration › Permissions | tests/control/test_lambda_console.py |
| `ListVersionsByFunction` | list-versions | Lambda page › Function › Versions | tests/control/test_lambda_console.py |
| `PublishVersion` | publish-version | Lambda page › Function › Versions › Publish new version | tests/control/test_lambda_console.py |
| `CreateAlias` | create-alias | Lambda page › Function › Aliases › Create alias | tests/control/test_lambda_console.py |
| `GetAlias` | get-alias | Lambda page › Function › Aliases › Edit | tests/control/test_lambda_console.py |
| `UpdateAlias` | update-alias | Lambda page › Function › Aliases › Edit › Save | tests/control/test_lambda_console.py |
| `DeleteAlias` | delete-alias | Lambda page › Function › Aliases › Delete | tests/control/test_lambda_console.py |
| `ListAliases` | list-aliases | Lambda page › Function › Aliases | tests/control/test_lambda_console.py |
| `TagResource` | tag-resource | Lambda page › Function › Configuration › Tags › Add tag | tests/control/test_lambda_console.py |
| `UntagResource` | untag-resource | Lambda page › Function › Configuration › Tags › Remove | tests/control/test_lambda_console.py |
| `ListTags` | list-tags | Lambda page › Function › Configuration › Tags | tests/control/test_lambda_console.py |
| `CreateEventSourceMapping` | create-event-source-mapping | Lambda page › Function › Configuration › Triggers › Add trigger | tests/control/test_lambda_console.py |
| `DeleteEventSourceMapping` | delete-event-source-mapping | Lambda page › Function › Configuration › Triggers › Delete | tests/control/test_lambda_console.py |
| `GetEventSourceMapping` | get-event-source-mapping | Lambda page › Function › Configuration › Triggers › Details | tests/control/test_lambda_console.py |
| `ListEventSourceMappings` | list-event-source-mappings | Lambda page › Function › Configuration › Triggers | tests/control/test_lambda_console.py |
| `UpdateEventSourceMapping` | update-event-source-mapping | Lambda page › Function › Configuration › Triggers › Edit | tests/control/test_lambda_console.py |
| `CreateFunctionUrlConfig` | create-function-url | Lambda page › Function › Configuration › Function URL › Create function URL | tests/control/test_lambda_console.py |
| `GetFunctionUrlConfig` | get-function-url | Lambda page › Function › Configuration › Function URL | tests/control/test_lambda_console.py |
| `UpdateFunctionUrlConfig` | update-function-url | Lambda page › Function › Configuration › Function URL › Edit | tests/control/test_lambda_console.py |
| `DeleteFunctionUrlConfig` | delete-function-url | Lambda page › Function › Configuration › Function URL › Delete | tests/control/test_lambda_console.py |
| `ListFunctionUrlConfigs` | list-function-urls | Lambda page › Function › Configuration › Function URL › Function URL configurations | tests/control/test_lambda_console.py |
| `PutFunctionConcurrency` | put-concurrency | Lambda page › Function › Configuration › Concurrency and recursion detection › Edit | tests/control/test_lambda_console.py |
| `GetFunctionConcurrency` | get-concurrency | Lambda page › Function › Configuration › Concurrency and recursion detection | tests/control/test_lambda_console.py |
| `DeleteFunctionConcurrency` | delete-concurrency | Lambda page › Function › Configuration › Concurrency and recursion detection › Remove | tests/control/test_lambda_console.py |
| `PutFunctionEventInvokeConfig` | put-event-invoke-config | Lambda page › Function › Configuration › Destinations › Add destination | tests/control/test_lambda_console.py |
| `GetFunctionEventInvokeConfig` | get-event-invoke-config | Lambda page › Function › Configuration › Asynchronous invocation | tests/control/test_lambda_console.py |
| `UpdateFunctionEventInvokeConfig` | update-event-invoke-config | Lambda page › Function › Configuration › Asynchronous invocation › Edit | tests/control/test_lambda_console.py |
| `DeleteFunctionEventInvokeConfig` | delete-event-invoke-config | Lambda page › Function › Configuration › Asynchronous invocation › Delete | tests/control/test_lambda_console.py |
| `ListFunctionEventInvokeConfigs` | list-event-invoke-configs | Lambda page › Function › Configuration › Asynchronous invocation › Configurations across qualifiers | tests/control/test_lambda_console.py |
| `PublishLayerVersion` | publish-layer-version | Lambda page › Layers › Publish layer version | tests/control/test_lambda_console.py |
| `GetLayerVersion` | get-layer-version | Lambda page › Layers › Layer › Layer version details | tests/control/test_lambda_console.py |
| `GetLayerVersionByArn` | get-layer-version-by-arn | Lambda page › Layers › Find a layer version by ARN | tests/control/test_lambda_console.py |
| `ListLayerVersions` | list-layer-versions | Lambda page › Layers › Layer | tests/control/test_lambda_console.py |
| `DeleteLayerVersion` | delete-layer-version | Lambda page › Layers › Layer › Delete version | tests/control/test_lambda_console.py |
| `ListLayers` | list-layers | Lambda page › Layers | tests/control/test_lambda_console.py |
| `AddLayerVersionPermission` | add-layer-version-permission | Lambda page › Layers › Layer › Permissions › Add permission | tests/control/test_lambda_console.py |
| `RemoveLayerVersionPermission` | remove-layer-version-permission | Lambda page › Layers › Layer › Permissions › Remove | tests/control/test_lambda_console.py |
| `GetLayerVersionPolicy` | get-layer-version-policy | Lambda page › Layers › Layer › Permissions | tests/control/test_lambda_console.py |
| `CheckpointDurableExecution` | checkpoint-durable-execution | Lambda page › Function › Monitor › Durable executions › Checkpoint | tests/control/test_lambda_console.py |
| `GetDurableExecution` | get-durable-execution | Lambda page › Function › Monitor › Durable executions › View | tests/control/test_lambda_console.py |
| `GetDurableExecutionState` | get-durable-execution-state | Lambda page › Function › Monitor › Durable executions › Execution state | tests/control/test_lambda_console.py |
| `GetDurableExecutionHistory` | get-durable-execution-history | Lambda page › Function › Monitor › Durable executions › View history | tests/control/test_lambda_console.py |
| `ListDurableExecutionsByFunction` | list-durable-executions | Lambda page › Function › Monitor › Durable executions | tests/control/test_lambda_console.py |
| `StopDurableExecution` | stop-durable-execution | Lambda page › Function › Monitor › Durable executions › Stop | tests/control/test_lambda_console.py |
| `SendDurableExecutionCallbackSuccess` | send-durable-callback-success | Lambda page › Function › Monitor › Durable executions › Send callback success | tests/control/test_lambda_console.py |
| `SendDurableExecutionCallbackFailure` | send-durable-callback-failure | Lambda page › Function › Monitor › Durable executions › Send callback failure | tests/control/test_lambda_console.py |
| `SendDurableExecutionCallbackHeartbeat` | send-durable-callback-heartbeat | Lambda page › Function › Monitor › Durable executions › Send callback heartbeat | tests/control/test_lambda_console.py |


### Implemented beyond the advertised row

| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `GetAccountSettings` | get-account-settings | Lambda page › Functions › Resources | tests/control/test_lambda_console.py |
| `GetFunctionCodeSigningConfig` | get-code-signing-config | Lambda page › Function › Configuration › Code signing | tests/control/test_lambda_console.py |
| `PutFunctionCodeSigningConfig` | put-code-signing-config | Lambda page › Function › Configuration › Code signing › Edit | tests/control/test_lambda_console.py |
| `DeleteFunctionCodeSigningConfig` | delete-code-signing-config | Lambda page › Function › Configuration › Code signing › Detach | tests/control/test_lambda_console.py |
| `GetResourcePolicy` | get-resource-policy | Lambda page › Function › Configuration › Permissions | tests/control/test_lambda_console.py |
| `PutResourcePolicy` | put-resource-policy | Lambda page › Function › Configuration › Permissions › Edit policy | tests/control/test_lambda_console.py |
| `DeleteResourcePolicy` | delete-resource-policy | Lambda page › Function › Configuration › Permissions › Delete policy | tests/control/test_lambda_console.py |
| `GetFunctionRecursionConfig` | get-recursion-config | Lambda page › Function › Configuration › Concurrency and recursion detection | tests/control/test_lambda_console.py |
| `PutFunctionRecursionConfig` | put-recursion-config | Lambda page › Function › Configuration › Concurrency and recursion detection › Edit | tests/control/test_lambda_console.py |
| `GetProvisionedConcurrencyConfig` | get-provisioned-concurrency | Lambda page › Function › Configuration › Concurrency and recursion detection | tests/control/test_lambda_console.py |
| `PutProvisionedConcurrencyConfig` | put-provisioned-concurrency | Lambda page › Function › Configuration › Concurrency and recursion detection › Add configuration | tests/control/test_lambda_console.py |
| `DeleteProvisionedConcurrencyConfig` | delete-provisioned-concurrency | Lambda page › Function › Configuration › Concurrency and recursion detection › Remove | tests/control/test_lambda_console.py |
| `InvokeWithResponseStream` | invoke-with-response-stream | Lambda page › Function › Test › Response stream | tests/control/test_lambda_console.py |

<!-- coverage:end -->
