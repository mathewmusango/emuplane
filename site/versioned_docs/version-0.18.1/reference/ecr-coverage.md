---
sidebar_position: 59
title: Amazon ECR coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **26**
- Console actions (`/api/exec`, the create page): **19** (plus `create-pull-through-cache-rule`, `create-repository-creation-template`, `delete-pull-through-cache-rule`, `delete-registry-policy`, `delete-repository-creation-template`, `describe-pull-through-cache-rules`, `describe-repository-creation-templates`, `get-registry-policy`, `put-registry-policy`, `update-pull-through-cache-rule`, `update-repository-creation-template`, `validate-pull-through-cache-rule`)
- Operations with an emuplane test: **26**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **19**
- Operations that are not console actions: **7**
- GET operations (Get/List/Head/Describe) shown in the console: **7** of **9**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (19/19) · CLI 🟢 Complete (26/26)

- Group: **Infrastructure** · operations: **26** · Console actions: **19**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateRepository` | create-repository | ECR page › Create private repository | tests/control/test_ecr_operations.py |
| `DescribeRepositories` | describe-repositories | ECR page › Private repositories | tests/control/test_ecr_operations.py |
| `DeleteRepository` | delete-repository | ECR page › Repositories › Actions › Delete | tests/control/test_ecr_operations.py |
| `ListImages` | list-images | ECR page › Repository › Images | tests/control/test_ecr_operations.py |
| `DescribeImages` | describe-images | ECR page › Repository › Images | tests/control/test_ecr_operations.py |
| `PutImage` | N/A | a docker push, not a console action | tests/control/test_ecr_operations.py |
| `BatchGetImage` | batch-get-image | ECR page › Repository › Images › Details | tests/control/test_ecr_operations.py |
| `BatchDeleteImage` | batch-delete-image | ECR page › Repository › Images › Delete | tests/control/test_ecr_operations.py |
| `GetAuthorizationToken` | N/A | the CLI's login password; the page shows the commands instead | tests/control/test_ecr_operations.py |
| `GetRepositoryPolicy` | get-repository-policy | ECR page › Repository › Permissions | tests/control/test_ecr_operations.py |
| `SetRepositoryPolicy` | set-repository-policy | ECR page › Repository › Permissions › Edit JSON | tests/control/test_ecr_operations.py |
| `DeleteRepositoryPolicy` | delete-repository-policy | ECR page › Repository › Permissions › Delete | tests/control/test_ecr_operations.py |
| `PutLifecyclePolicy` | put-lifecycle-policy | ECR page › Repository › Lifecycle policy › Create rule | tests/control/test_ecr_operations.py |
| `GetLifecyclePolicy` | get-lifecycle-policy | ECR page › Repository › Lifecycle policy | tests/control/test_ecr_operations.py |
| `DeleteLifecyclePolicy` | delete-lifecycle-policy | ECR page › Repository › Lifecycle policy › Delete | tests/control/test_ecr_operations.py |
| `ListTagsForResource` | list-tags | ECR page › Repository › Repository tags | tests/control/test_ecr_operations.py |
| `TagResource` | tag-resource | ECR page › Repository › Repository tags › Edit | tests/control/test_ecr_operations.py |
| `UntagResource` | untag-resource | ECR page › Repository › Repository tags › Edit | tests/control/test_ecr_operations.py |
| `PutImageTagMutability` | put-image-tag-mutability | ECR page › Repository › Summary › Edit | tests/control/test_ecr_operations.py |
| `PutImageScanningConfiguration` | put-image-scanning-configuration | ECR page › Repository › Summary › Edit | tests/control/test_ecr_operations.py |
| `DescribeRegistry` | describe-registry | ECR page › Features & Settings › Registry | tests/control/test_ecr_operations.py |
| `GetDownloadUrlForLayer` | N/A | the docker client's layer fetch | tests/control/test_ecr_operations.py |
| `BatchCheckLayerAvailability` | N/A | the docker client checks its layers | tests/control/test_ecr_operations.py |
| `InitiateLayerUpload` | N/A | the docker push's first step | tests/control/test_ecr_operations.py |
| `UploadLayerPart` | N/A | the docker push's second step | tests/control/test_ecr_operations.py |
| `CompleteLayerUpload` | N/A | the docker push's third step | tests/control/test_ecr_operations.py |


### Implemented beyond the advertised row

| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `GetRegistryPolicy` | get-registry-policy | Features & Settings › Permissions | tests/control/test_ecr_console.py |
| `PutRegistryPolicy` | put-registry-policy | Features & Settings › Permissions › Save policy | tests/control/test_ecr_console.py |
| `DeleteRegistryPolicy` | delete-registry-policy | Features & Settings › Permissions › Delete policy | tests/control/test_ecr_console.py |
| `DescribePullThroughCacheRules` | describe-pull-through-cache-rules | Features & Settings › Pull through cache | tests/control/test_ecr_console.py |
| `CreatePullThroughCacheRule` | create-pull-through-cache-rule | Features & Settings › Pull through cache › Create rule | tests/control/test_ecr_console.py |
| `UpdatePullThroughCacheRule` | update-pull-through-cache-rule | Features & Settings › Pull through cache › Edit | tests/control/test_ecr_console.py |
| `DeletePullThroughCacheRule` | delete-pull-through-cache-rule | Features & Settings › Pull through cache › Delete | tests/control/test_ecr_console.py |
| `ValidatePullThroughCacheRule` | validate-pull-through-cache-rule | Features & Settings › Pull through cache › Validate | tests/control/test_ecr_console.py |
| `DescribeRepositoryCreationTemplates` | describe-repository-creation-templates | Features & Settings › Repository creation templates | tests/control/test_ecr_console.py |
| `CreateRepositoryCreationTemplate` | create-repository-creation-template | Features & Settings › Repository creation templates › Create template | tests/control/test_ecr_console.py |
| `UpdateRepositoryCreationTemplate` | update-repository-creation-template | Features & Settings › Repository creation templates › Edit | tests/control/test_ecr_console.py |
| `DeleteRepositoryCreationTemplate` | delete-repository-creation-template | Features & Settings › Repository creation templates › Delete | tests/control/test_ecr_console.py |

<!-- coverage:end -->
