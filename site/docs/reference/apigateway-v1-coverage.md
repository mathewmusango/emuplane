---
sidebar_position: 19
title: API Gateway v1 coverage
---

Every API Gateway v1 (REST API) operation the emulator advertises, and what
Emuplane does with it. The console has REST APIs, resources, methods and their
responses, per-method integrations and integration responses, deployments, stages,
tags and read-only authorizers. API keys, usage plans, custom domain names, client
certificates, models, request validators, documentation parts and OpenAPI import
are driven over the wire. Every advertised operation is exercised by the API tests.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **87**
- Console actions (`/api/exec`, the create page): **39**
- Operations with an emuplane test: **87**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **39**
- Operations that are not console actions: **0**
- Operations pending a console action: **48**
- GET operations (Get/List/Head/Describe) shown in the console: **15** of **33**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟡 In progress (39/87) · CLI 🟢 Complete (87/87)

- Group: **Core** · operations: **87** · Console actions: **39**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateRestApi` | v1-create-rest-api | API Gateway page › APIs › Create API | tests/control/test_apigateway_v1_operations.py |
| `GetRestApi` | v1-get-rest-api | API Gateway page › API › API details | tests/control/test_apigateway_v1_operations.py |
| `GetRestApis` | v1-get-rest-apis | API Gateway page › APIs | tests/control/test_apigateway_v1_operations.py |
| `UpdateRestApi` | v1-update-rest-api | API Gateway page › API › Edit | tests/control/test_apigateway_v1_operations.py |
| `DeleteRestApi` | v1-delete-rest-api | API Gateway page › API › Delete | tests/control/test_apigateway_v1_operations.py |
| `PutRestApi` | N/A | OpenAPI import is driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateResource` | v1-create-resource | API Gateway page › API › Resources › Create resource | tests/control/test_apigateway_v1_operations.py |
| `GetResource` | v1-get-resource | API Gateway page › API › Resources | tests/control/test_apigateway_v1_operations.py |
| `GetResources` | v1-get-resources | API Gateway page › API › Resources | tests/control/test_apigateway_v1_operations.py |
| `UpdateResource` | v1-update-resource | API Gateway page › API › Resources › Edit | tests/control/test_apigateway_v1_operations.py |
| `DeleteResource` | v1-delete-resource | API Gateway page › API › Resources › Delete | tests/control/test_apigateway_v1_operations.py |
| `PutMethod` | v1-put-method | API Gateway page › API › Resources › Add method | tests/control/test_apigateway_v1_operations.py |
| `GetMethod` | v1-get-method | API Gateway page › API › Resources › Method | tests/control/test_apigateway_v1_operations.py |
| `DeleteMethod` | v1-delete-method | API Gateway page › API › Resources › Method › Delete method | tests/control/test_apigateway_v1_operations.py |
| `UpdateMethod` | v1-update-method | API Gateway page › API › Resources › Method › Edit method | tests/control/test_apigateway_v1_operations.py |
| `PutMethodResponse` | v1-put-method-response | API Gateway page › API › Resources › Method › Method responses › Add method response | tests/control/test_apigateway_v1_operations.py |
| `GetMethodResponse` | v1-get-method-response | API Gateway page › API › Resources › Method › Method responses | tests/control/test_apigateway_v1_operations.py |
| `DeleteMethodResponse` | v1-delete-method-response | API Gateway page › API › Resources › Method › Method responses › Delete | tests/control/test_apigateway_v1_operations.py |
| `PutIntegration` | v1-put-integration | API Gateway page › API › Resources › Method › Set integration | tests/control/test_apigateway_v1_operations.py |
| `GetIntegration` | v1-get-integration | API Gateway page › API › Resources › Method › Integration | tests/control/test_apigateway_v1_operations.py |
| `DeleteIntegration` | v1-delete-integration | API Gateway page › API › Resources › Method › Integration › Delete integration | tests/control/test_apigateway_v1_operations.py |
| `UpdateIntegration` | v1-update-integration | API Gateway page › API › Resources › Method › Integration › Edit integration | tests/control/test_apigateway_v1_operations.py |
| `PutIntegrationResponse` | v1-put-integration-response | API Gateway page › API › Resources › Method › Integration responses › Add integration response | tests/control/test_apigateway_v1_operations.py |
| `GetIntegrationResponse` | v1-get-integration-response | API Gateway page › API › Resources › Method › Integration responses | tests/control/test_apigateway_v1_operations.py |
| `DeleteIntegrationResponse` | v1-delete-integration-response | API Gateway page › API › Resources › Method › Integration responses › Delete | tests/control/test_apigateway_v1_operations.py |
| `CreateDeployment` | v1-create-deployment | API Gateway page › API › Deployments › Create deployment | tests/control/test_apigateway_v1_operations.py |
| `GetDeployment` | v1-get-deployment | API Gateway page › API › Deployments | tests/control/test_apigateway_v1_operations.py |
| `GetDeployments` | v1-get-deployments | API Gateway page › API › Deployments | tests/control/test_apigateway_v1_operations.py |
| `UpdateDeployment` | v1-update-deployment | API Gateway page › API › Deployments › Edit | tests/control/test_apigateway_v1_operations.py |
| `DeleteDeployment` | v1-delete-deployment | API Gateway page › API › Deployments › Delete | tests/control/test_apigateway_v1_operations.py |
| `CreateStage` | v1-create-stage | API Gateway page › API › Stages › Create stage | tests/control/test_apigateway_v1_operations.py |
| `GetStage` | v1-get-stage | API Gateway page › API › Stages | tests/control/test_apigateway_v1_operations.py |
| `GetStages` | v1-get-stages | API Gateway page › API › Stages | tests/control/test_apigateway_v1_operations.py |
| `UpdateStage` | v1-update-stage | API Gateway page › API › Stages › Edit | tests/control/test_apigateway_v1_operations.py |
| `DeleteStage` | v1-delete-stage | API Gateway page › API › Stages › Delete | tests/control/test_apigateway_v1_operations.py |
| `CreateAuthorizer` | N/A | authorizer writes are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetAuthorizer` | v1-get-authorizer | API Gateway page › API › Authorization | tests/control/test_apigateway_v1_operations.py |
| `GetAuthorizers` | v1-get-authorizers | API Gateway page › API › Authorization | tests/control/test_apigateway_v1_operations.py |
| `UpdateAuthorizer` | N/A | authorizer writes are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteAuthorizer` | N/A | authorizer writes are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateModel` | N/A | models are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetModel` | N/A | models are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetModels` | N/A | models are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteModel` | N/A | models are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateDocumentationPart` | N/A | documentation parts are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetDocumentationPart` | N/A | documentation parts are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetDocumentationParts` | N/A | documentation parts are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `UpdateDocumentationPart` | N/A | documentation parts are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteDocumentationPart` | N/A | documentation parts are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateApiKey` | N/A | API keys are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetApiKey` | N/A | API keys are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetApiKeys` | N/A | API keys are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `UpdateApiKey` | N/A | API keys are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteApiKey` | N/A | API keys are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateUsagePlan` | N/A | usage plans are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetUsagePlan` | N/A | usage plans are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetUsagePlans` | N/A | usage plans are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `UpdateUsagePlan` | N/A | usage plans are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteUsagePlan` | N/A | usage plans are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateUsagePlanKey` | N/A | usage plan keys are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetUsagePlanKeys` | N/A | usage plan keys are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteUsagePlanKey` | N/A | usage plan keys are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateDomainName` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetDomainName` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetDomainNames` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteDomainName` | N/A | custom domain names are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateDomainNameAccessAssociation` | N/A | domain name access associations are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetDomainNameAccessAssociations` | N/A | domain name access associations are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteDomainNameAccessAssociation` | N/A | domain name access associations are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `RejectDomainNameAccessAssociation` | N/A | domain name access associations are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GenerateClientCertificate` | N/A | client certificates are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetClientCertificate` | N/A | client certificates are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetClientCertificates` | N/A | client certificates are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `UpdateClientCertificate` | N/A | client certificates are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteClientCertificate` | N/A | client certificates are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `CreateBasePathMapping` | N/A | base path mappings are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetBasePathMapping` | N/A | base path mappings are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetBasePathMappings` | N/A | base path mappings are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteBasePathMapping` | N/A | base path mappings are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `TagResource` | v1-tag-resource | API Gateway page › API › Tags › Add tags | tests/control/test_apigateway_v1_operations.py |
| `UntagResource` | v1-untag-resource | API Gateway page › API › Tags › Remove | tests/control/test_apigateway_v1_operations.py |
| `GetTags` | v1-get-tags | API Gateway page › API › Tags | tests/control/test_apigateway_v1_operations.py |
| `CreateRequestValidator` | N/A | request validators are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetRequestValidators` | N/A | request validators are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `GetRequestValidator` | N/A | request validators are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `UpdateRequestValidator` | N/A | request validators are driven over the wire | tests/control/test_apigateway_v1_operations.py |
| `DeleteRequestValidator` | N/A | request validators are driven over the wire | tests/control/test_apigateway_v1_operations.py |

<!-- coverage:end -->
