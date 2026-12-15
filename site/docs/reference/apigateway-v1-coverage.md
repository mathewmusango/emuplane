---
sidebar_position: 19
title: API Gateway v1 coverage
---

Every API Gateway v1 (REST API) operation the emulator advertises, and what
Emuplane does with it. There is no console action: REST APIs, resources, methods,
integrations, deployments, stages, authorizers, keys, plans, domains and validators
are driven over the wire, and every advertised operation is exercised by the API
tests.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **87**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **87**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **33**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/87) · CLI 🔴 Not started (0/87)

- Group: **Core** · operations: **87** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateRestApi` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetRestApi` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetRestApis` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateRestApi` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteRestApi` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `PutRestApi` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateResource` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetResource` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetResources` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateResource` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteResource` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `PutMethod` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetMethod` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteMethod` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateMethod` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `PutMethodResponse` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetMethodResponse` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteMethodResponse` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `PutIntegration` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetIntegration` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteIntegration` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateIntegration` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `PutIntegrationResponse` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetIntegrationResponse` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteIntegrationResponse` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateDeployment` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetDeployment` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetDeployments` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateDeployment` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteDeployment` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateStage` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetStage` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetStages` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateStage` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteStage` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateAuthorizer` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetAuthorizer` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetAuthorizers` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateAuthorizer` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteAuthorizer` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateModel` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetModel` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetModels` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteModel` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateDocumentationPart` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetDocumentationPart` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetDocumentationParts` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateDocumentationPart` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteDocumentationPart` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateApiKey` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetApiKey` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetApiKeys` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateApiKey` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteApiKey` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateUsagePlan` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetUsagePlan` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetUsagePlans` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateUsagePlan` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteUsagePlan` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateUsagePlanKey` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetUsagePlanKeys` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteUsagePlanKey` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateDomainName` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetDomainName` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetDomainNames` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteDomainName` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateDomainNameAccessAssociation` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetDomainNameAccessAssociations` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteDomainNameAccessAssociation` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `RejectDomainNameAccessAssociation` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GenerateClientCertificate` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetClientCertificate` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetClientCertificates` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateClientCertificate` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteClientCertificate` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateBasePathMapping` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetBasePathMapping` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetBasePathMappings` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteBasePathMapping` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetTags` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `CreateRequestValidator` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetRequestValidators` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `GetRequestValidator` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `UpdateRequestValidator` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |
| `DeleteRequestValidator` | N/A | not yet | tests/control/test_apigateway_v1_operations.py |

<!-- coverage:end -->
