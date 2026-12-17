---
sidebar_position: 21
title: AppSync coverage
---

Every AppSync control-plane operation the emulator advertises, and what Emuplane
does with it: GraphQL APIs, API keys, data sources, resolvers, functions, types,
schema, environment variables, caching, code evaluation and tags, plus the Event
API and channel-namespace management calls. There is no console action.

The row also names `HTTP Publish` and `WebSocket subscribe/publish`; those are
data-plane behaviours, not callable operations, so they are not counted here.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **55**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **55**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **21**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/55) · CLI 🔴 Not started (0/55)

- Group: **Extended** · operations: **55** · Console actions: **0**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateGraphQLApi` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetGraphQLApi` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListGraphQLApis` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateGraphQLApi` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteGraphQLApi` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateApiKey` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateApiKey` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteApiKey` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListApiKeys` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateDataSource` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetDataSource` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListDataSources` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateDataSource` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteDataSource` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateResolver` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetResolver` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListResolvers` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateResolver` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteResolver` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateFunction` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetFunction` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListFunctions` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateFunction` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteFunction` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateType` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetType` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListTypes` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateType` | N/A | not yet | tests/control/test_appsync_operations.py |
| `StartSchemaCreation` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetSchemaCreationStatus` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetIntrospectionSchema` | N/A | not yet | tests/control/test_appsync_operations.py |
| `PutGraphqlApiEnvironmentVariables` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetGraphqlApiEnvironmentVariables` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateApiCache` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetApiCache` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateApiCache` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteApiCache` | N/A | not yet | tests/control/test_appsync_operations.py |
| `FlushApiCache` | N/A | not yet | tests/control/test_appsync_operations.py |
| `EvaluateCode` | N/A | not yet | tests/control/test_appsync_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateApi` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetApi` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListApis` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateApi` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteApi` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateChannelNamespace` | N/A | not yet | tests/control/test_appsync_operations.py |
| `GetChannelNamespace` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListChannelNamespaces` | N/A | not yet | tests/control/test_appsync_operations.py |
| `UpdateChannelNamespace` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteChannelNamespace` | N/A | not yet | tests/control/test_appsync_operations.py |
| `CreateApiKey` | N/A | not yet | tests/control/test_appsync_operations.py |
| `ListApiKeys` | N/A | not yet | tests/control/test_appsync_operations.py |
| `DeleteApiKey` | N/A | not yet | tests/control/test_appsync_operations.py |

<!-- coverage:end -->
