---
sidebar_position: 20
title: API Gateway v2 coverage
---

Every API Gateway v2 operation the emulator advertises, and what Emuplane does
with it. There is no console action: HTTP and WebSocket APIs, routes,
integrations, responses, stages, deployments, authorizers, domain names and
mappings are driven over the wire. The `@connections` trio needs a real upgraded
socket for a connection id to exist at all, so its tests live in
`test_apigateway_ws_operations.py`, run against a lab and skip in the HTTP-only
in-process stand-in.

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
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **22**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/55) · CLI 🔴 Not started (0/55)

- Group: **Core** · operations: **55** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateApi` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetApi` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetApis` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateApi` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteApi` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateRoute` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetRoute` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetRoutes` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateRoute` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteRoute` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateIntegration` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetIntegration` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetIntegrations` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateIntegration` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteIntegration` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateRouteResponse` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetRouteResponse` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetRouteResponses` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateRouteResponse` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteRouteResponse` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateIntegrationResponse` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetIntegrationResponse` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetIntegrationResponses` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateIntegrationResponse` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteIntegrationResponse` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateStage` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetStage` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetStages` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateStage` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteStage` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateDeployment` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetDeployment` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetDeployments` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteDeployment` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateAuthorizer` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetAuthorizer` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetAuthorizers` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateAuthorizer` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteAuthorizer` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateDomainName` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetDomainName` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetDomainNames` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateDomainName` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteDomainName` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `CreateApiMapping` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetApiMapping` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetApiMappings` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UpdateApiMapping` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `DeleteApiMapping` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `GetTags` | N/A | not yet | tests/control/test_apigateway_v2_operations.py |
| `PostToConnection` | N/A | not yet | tests/control/test_apigateway_ws_operations.py |
| `GetConnection` | N/A | not yet | tests/control/test_apigateway_ws_operations.py |
| `DeleteConnection` | N/A | not yet | tests/control/test_apigateway_ws_operations.py |

<!-- coverage:end -->
