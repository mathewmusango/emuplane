---
sidebar_position: 20
title: API Gateway v2 coverage
---

Every API Gateway v2 operation the emulator advertises, and what Emuplane does
with it. The console has APIs (HTTP and WebSocket), a route list and editor,
integrations pointing at Lambda or an HTTP endpoint, stages with invoke URLs,
deployments, tags and a CORS editor. Authorizers are read-only; their writes, the
WebSocket response collections, custom domain names and the connection management
calls are driven over the wire. The `@connections` trio needs a real upgraded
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
- Console actions (`/api/exec`, the create page): **29** (plus `v2-delete-cors`)
- Operations with an emuplane test: **55**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **29**
- Operations that are not console actions: **3**
- Operations pending a console action: **23**
- GET operations (Get/List/Head/Describe) shown in the console: **13** of **22**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟡 In progress (29/52) · CLI 🟢 Complete (55/55)

- Group: **Core** · operations: **55** · Console actions: **29**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateApi` | v2-create-api | API Gateway page › APIs › Create API | tests/control/test_apigateway_v2_operations.py |
| `GetApi` | v2-get-api | API Gateway page › API › API details | tests/control/test_apigateway_v2_operations.py |
| `GetApis` | v2-get-apis | API Gateway page › APIs | tests/control/test_apigateway_v2_operations.py |
| `UpdateApi` | v2-update-api | API Gateway page › API › Edit, and CORS › Configure | tests/control/test_apigateway_v2_operations.py |
| `DeleteApi` | v2-delete-api | API Gateway page › API › Delete | tests/control/test_apigateway_v2_operations.py |
| `CreateRoute` | v2-create-route | API Gateway page › API › Routes › Create route | tests/control/test_apigateway_v2_operations.py |
| `GetRoute` | v2-get-route | API Gateway page › API › Routes | tests/control/test_apigateway_v2_operations.py |
| `GetRoutes` | v2-get-routes | API Gateway page › API › Routes | tests/control/test_apigateway_v2_operations.py |
| `UpdateRoute` | v2-update-route | API Gateway page › API › Routes › Edit | tests/control/test_apigateway_v2_operations.py |
| `DeleteRoute` | v2-delete-route | API Gateway page › API › Routes › Delete | tests/control/test_apigateway_v2_operations.py |
| `CreateIntegration` | v2-create-integration | API Gateway page › API › Integrations › Create integration | tests/control/test_apigateway_v2_operations.py |
| `GetIntegration` | v2-get-integration | API Gateway page › API › Integrations | tests/control/test_apigateway_v2_operations.py |
| `GetIntegrations` | v2-get-integrations | API Gateway page › API › Integrations | tests/control/test_apigateway_v2_operations.py |
| `UpdateIntegration` | v2-update-integration | API Gateway page › API › Integrations › Edit | tests/control/test_apigateway_v2_operations.py |
| `DeleteIntegration` | v2-delete-integration | API Gateway page › API › Integrations › Delete | tests/control/test_apigateway_v2_operations.py |
| `CreateRouteResponse` | N/A | WebSocket route responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetRouteResponse` | N/A | WebSocket route responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetRouteResponses` | N/A | WebSocket route responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `UpdateRouteResponse` | N/A | WebSocket route responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `DeleteRouteResponse` | N/A | WebSocket route responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `CreateIntegrationResponse` | N/A | WebSocket integration responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetIntegrationResponse` | N/A | WebSocket integration responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetIntegrationResponses` | N/A | WebSocket integration responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `UpdateIntegrationResponse` | N/A | WebSocket integration responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `DeleteIntegrationResponse` | N/A | WebSocket integration responses are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `CreateStage` | v2-create-stage | API Gateway page › API › Stages › Create stage | tests/control/test_apigateway_v2_operations.py |
| `GetStage` | v2-get-stage | API Gateway page › API › Stages | tests/control/test_apigateway_v2_operations.py |
| `GetStages` | v2-get-stages | API Gateway page › API › Stages | tests/control/test_apigateway_v2_operations.py |
| `UpdateStage` | v2-update-stage | API Gateway page › API › Stages › Edit | tests/control/test_apigateway_v2_operations.py |
| `DeleteStage` | v2-delete-stage | API Gateway page › API › Stages › Delete | tests/control/test_apigateway_v2_operations.py |
| `CreateDeployment` | v2-create-deployment | API Gateway page › API › Deployments › Create deployment | tests/control/test_apigateway_v2_operations.py |
| `GetDeployment` | v2-get-deployment | API Gateway page › API › Deployments | tests/control/test_apigateway_v2_operations.py |
| `GetDeployments` | v2-get-deployments | API Gateway page › API › Deployments | tests/control/test_apigateway_v2_operations.py |
| `DeleteDeployment` | v2-delete-deployment | API Gateway page › API › Deployments › Delete | tests/control/test_apigateway_v2_operations.py |
| `CreateAuthorizer` | N/A | authorizer writes are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetAuthorizer` | v2-get-authorizer | API Gateway page › API › Authorization | tests/control/test_apigateway_v2_operations.py |
| `GetAuthorizers` | v2-get-authorizers | API Gateway page › API › Authorization | tests/control/test_apigateway_v2_operations.py |
| `UpdateAuthorizer` | N/A | authorizer writes are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `DeleteAuthorizer` | N/A | authorizer writes are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `CreateDomainName` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetDomainName` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetDomainNames` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `UpdateDomainName` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `DeleteDomainName` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `CreateApiMapping` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetApiMapping` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `GetApiMappings` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `UpdateApiMapping` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `DeleteApiMapping` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v2_operations.py |
| `TagResource` | v2-tag-resource | API Gateway page › API › Tags › Add tags | tests/control/test_apigateway_v2_operations.py |
| `UntagResource` | v2-untag-resource | API Gateway page › API › Tags › Remove | tests/control/test_apigateway_v2_operations.py |
| `GetTags` | v2-get-tags | API Gateway page › API › Tags | tests/control/test_apigateway_v2_operations.py |
| `PostToConnection` | N/A | needs an upgraded WebSocket connection (lab only) | tests/control/test_apigateway_ws_operations.py |
| `GetConnection` | N/A | needs an upgraded WebSocket connection (lab only) | tests/control/test_apigateway_ws_operations.py |
| `DeleteConnection` | N/A | needs an upgraded WebSocket connection (lab only) | tests/control/test_apigateway_ws_operations.py |


### Implemented beyond the advertised row

| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `DeleteCorsConfiguration` | v2-delete-cors | API Gateway page › API › CORS › Clear | tests/control/test_apigateway_console.py |

<!-- coverage:end -->
