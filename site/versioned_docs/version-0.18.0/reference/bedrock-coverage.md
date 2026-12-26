---
sidebar_position: 82
title: Amazon Bedrock coverage
---

Every Amazon Bedrock control-plane operation the emulator advertises, and what
Emuplane does with it. All four Bedrock planes sign with the `bedrock` credential
scope and the path picks the plane, so the control plane here is the one behind
`/foundation-models`, `/inference-profiles`, `/guardrails`, `/custom-models`,
`/imported-models`, `/provisioned-model-throughput`, the job families,
`/marketplace-model/endpoints`, `/prompt-routers`, `/logging/modelinvocations`,
`/use-case-for-model-access` and the three tag paths. There is no console
action: every operation is made over the wire.

The foundation-model catalog, inference profiles, guardrail versions, custom and
imported models, provisioned throughput, the five job families (customization,
import, copy, invocation and evaluation), marketplace model endpoints, prompt
routers, the per-region logging configuration and the model-access use case are
deterministic records. A create answers an id or an ARN, a read returns the
record, and a delete is proven by the `404` that follows it; no model is trained
or served, so a job settles `InProgress` and a stop moves it to `Stopped`.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **66**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **66**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **31**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/66) · CLI 🔴 Not started (0/66)

- Group: **Core** · operations: **66** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `ListFoundationModels` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetFoundationModel` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetFoundationModelAvailability` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateFoundationModelAgreement` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeleteFoundationModelAgreement` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListFoundationModelAgreementOffers` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListInferenceProfiles` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateInferenceProfile` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetInferenceProfile` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeleteInferenceProfile` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListGuardrails` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateGuardrail` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetGuardrail` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `UpdateGuardrail` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeleteGuardrail` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateGuardrailVersion` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListCustomModels` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateCustomModel` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetCustomModel` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeleteCustomModel` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListImportedModels` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetImportedModel` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeleteImportedModel` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateProvisionedModelThroughput` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListProvisionedModelThroughputs` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetProvisionedModelThroughput` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `UpdateProvisionedModelThroughput` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeleteProvisionedModelThroughput` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateModelCustomizationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListModelCustomizationJobs` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `StopModelCustomizationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetModelCustomizationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateModelImportJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListModelImportJobs` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetModelImportJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateModelCopyJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListModelCopyJobs` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetModelCopyJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateModelInvocationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListModelInvocationJobs` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `StopModelInvocationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetModelInvocationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateEvaluationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListEvaluationJobs` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `BatchDeleteEvaluationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `StopEvaluationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetEvaluationJob` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreateMarketplaceModelEndpoint` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListMarketplaceModelEndpoints` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `RegisterMarketplaceModelEndpoint` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeregisterMarketplaceModelEndpoint` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetMarketplaceModelEndpoint` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeleteMarketplaceModelEndpoint` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `UpdateMarketplaceModelEndpoint` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `CreatePromptRouter` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListPromptRouters` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetPromptRouter` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeletePromptRouter` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetModelInvocationLoggingConfiguration` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `PutModelInvocationLoggingConfiguration` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `DeleteModelInvocationLoggingConfiguration` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `GetUseCaseForModelAccess` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `PutUseCaseForModelAccess` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_bedrock_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_bedrock_operations.py |

<!-- coverage:end -->
