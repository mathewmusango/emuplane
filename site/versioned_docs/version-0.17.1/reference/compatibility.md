---
sidebar_position: 2
title: Backward compatibility
description: The MiniStack releases Emuplane supports, and what changed between them.
---

Emuplane fronts the emulator rather than re-implementing it, so "does this work?"
depends on the MiniStack release underneath. This page is the support contract:
which releases are in scope, what *supported* means, and what each one changed.

## The window

Five MiniStack releases are supported — the newest five, with the image shipping
the newest of them — and the exact tags are generated below. The list is data,
not prose:
[`compatibility.json`](https://github.com/mathewmusango/emuplane/blob/main/compatibility.json)
carries the window, the ceiling and each release's delta from the one below it.
Three things read that file, so they cannot disagree:

- the **test matrix**: the floor and the ceiling on every push and pull request,
  and every release in the window nightly
  (`.github/workflows/compatibility.yml`);
- the **coverage pages**, which document the ceiling's operation set;
- this page, whose release table is generated from the same file.

| Position | Meaning | What Emuplane assumes |
| --- | --- | --- |
| The ceiling | the release the image carries | tested and documented in full |
| Between floor and ceiling | supported | tested; an operation the release lacks is skipped, not faked |
| Below the floor | deprecated | the chain answers as the floor, best effort |
| Above the ceiling | untested | the chain never hides an operation; the emulator decides |

Two consequences are worth stating plainly. An operation **arrives with a
release**, so a page that lists it is describing the ceiling unless the row says
otherwise; and a release **newer than the ceiling** is not treated as broken — it
is simply unproven, and the console shows what it reads rather than what the
window expects.

## What a delta records

Only four kinds of change are written down, because everything else is inherited:

| Field | Meaning |
| --- | --- |
| `added` | an operation the service gains |
| `advertised` | an operation its README starts listing |
| `removed` | an operation it stops routing |
| `changed` | behaviour that differs with no operation name moving |

`added` and `advertised` are separate because they move separately: Lambda
answered `ListFunctionEventInvokeConfigs` long before 1.5.45 listed it, and the
coverage page counts what is advertised while the suite tests what is routed.

The chain gates the suite. `tests/control/conftest.py` skips an operation whose
`added` version is newer than the emulator under test, which is why the same suite
is green on every release in the window with a different skip count: 3439 passed
on 1.5.44 and 3443 on 1.5.45. Behaviour changes cannot be gated that way — they
are asserted once, against the release that introduced them, and named per
version below.

## Choosing a release

Pin the ceiling: it is the only release whose operation set the coverage pages
document and the only one the image is built against. An older release inside the
window is a supported choice — the suite proves it — but expect the gaps its
delta names, and read the per-service coverage page before promising an operation.
Below the floor, upgrade rather than report a defect: nothing tests that path.

To run the suite against a release, point `EP_EMULATOR_SRC` at a checkout of the
tag:

```bash
git clone --depth 1 --branch v1.6.0 https://github.com/ministackorg/ministack /tmp/ministack
EP_EMULATOR_SRC=/tmp/ministack python3 -m pytest tests
```

## Every supported release

<!-- versions:begin -->

MiniStack **1.5.44** through **1.6.0**, 5 releases, 253 operation(s) added across the window. Newest first.

### 1.6.0 — current

**Added:** **Amplify Gen 3** — `AcceptForkPullRequestDeployment`, `CancelGradualRollout`, `CreateApp`, `CreateDeployment`, `CreateDomainAssociation`, `CreateEnvironment`, `CreateIntegrationConfiguration`, `CreateIntegrationConnection`, `CreateNetworkConnector`, `CreateSourceUpload`, `DeleteAlias`, `DeleteApp`, `DeleteBackendFromApp`, `DeleteBranch`, `DeleteDeployment`, `DeleteDomainAssociation`, `DeleteEnvironment`, `DeleteEnvironmentVariables`, `DeleteGitConnection`, `DeleteIdentityProviderConfig`, `DeleteIntegrationConfiguration`, `DeleteIntegrationConnection`, `DeleteNetworkConnector`, `DeleteSourceUpload`, `DisableAccessControl`, `EnableAccessControl`, `GetAccessControl`, `GetAlias`, `GetApiKey`, `GetApp`, `GetBranch`, `GetDeployment`, `GetDomainAssociation`, `GetDomainConnectUrl`, `GetEnvironment`, `GetEnvironmentsForNetworkConnector`, `GetFile`, `GetFolder`, `GetIdentityProviderConfig`, `GetIntegrationConfiguration`, `GetIntegrationConnection`, `GetNetworkConnector`, `GetRestoreWindow`, `GetSourceUpload`, `ListAccessControls`, `ListAliases`, `ListApiKeys`, `ListApps`, `ListBranches`, `ListDeploymentsForApp`, `ListDeploymentsForEnvironment`, `ListDomainAssociationsForAccount`, `ListDomainAssociationsForApp`, `ListEnvironmentVariables`, `ListEnvironments`, `ListGitBranches`, `ListGitConnections`, `ListIntegrationConfigurations`, `ListIntegrationConnections`, `ListIntegrationTypes`, `ListNetworkConnectors`, `ListPlanViolations`, `ListRepositories`, `ListSourceUploads`, `ListTagsForResource`, `PutEnvironmentVariables`, `PutIdentityProviderConfig`, `ResetCache`, `RestoreBranch`, `ResumeBackend`, `RevokeApiKey`, `RotateIdentityProviderSecret`, `StartAuthorizationFlow`, `StartCacheRevalidation`, `TagResource`, `UntagResource`, `UpdateAccessControl`, `UpdateAliasRouting`, `UpdateApp`, `UpdateDomainAssociation`, `UpdateEnvironment`, `UpdateIntegrationConfiguration`, `UpdateNetworkConnector`; **Application Auto Scaling** — `DeleteScalingPolicy`, `DeregisterScalableTarget`, `DescribeScalableTargets`, `DescribeScalingPolicies`, `PutScalingPolicy`, `RegisterScalableTarget`; **ECS** — `AssociateGatewayWithCluster`, `CreateExpressGatewayService`, `CreateGateway`, `DeleteExpressGatewayService`, `DeleteGateway`, `DescribeExpressGatewayService`, `DescribeGateway`, `DescribeGatewayResources`, `DescribeGatewayRoute`, `DisassociateGatewayFromCluster`, `ListGatewayClusterAssociations`, `ListGatewayRoutes`, `ListGateways`, `UpdateExpressGatewayService`, `UpdateGateway`; **EventBridge Schemas** — `CreateRegistry`, `CreateSchema`, `DeleteRegistry`, `DeleteSchema`, `DeleteSchemaVersion`, `DescribeRegistry`, `DescribeSchema`, `ListRegistries`, `ListSchemaVersions`, `ListSchemas`, `ListTagsForResource`, `TagResource`, `UntagResource`, `UpdateRegistry`, `UpdateSchema`; **Glue** — `CreateCatalog`, `DeleteCatalog`, `GetCatalog`, `GetCatalogs`, `UpdateCatalog`; **Lambda Web Functions** — `CreateWebFunction`, `CreateWebFunctionEndpoint`, `CreateWebFunctionRevision`, `DeleteResourcePolicy`, `DeleteWebFunction`, `DeleteWebFunctionEndpoint`, `DeleteWebFunctionRevision`, `GetResourcePolicy`, `GetWebAccountSettings`, `GetWebFunction`, `GetWebFunctionEndpoint`, `GetWebFunctionRevision`, `ListTags`, `ListWebFunctionEndpoints`, `ListWebFunctionRevisions`, `ListWebFunctions`, `PutResourcePolicy`, `TagResource`, `UntagResource`, `UpdateWebFunctionEndpoint`; **S3** — `DeleteBucketIntelligentTieringConfiguration`, `GetBucketIntelligentTieringConfiguration`, `ListBucketIntelligentTieringConfigurations`, `PutBucketIntelligentTieringConfiguration`; **SES** — `CreateConfigurationSetEventDestination`, `DeleteConfigurationSetEventDestination`, `PutConfigurationSetDeliveryOptions`, `UpdateConfigurationSetEventDestination`; **SageMaker Feature Store** — `AddTags`, `BatchGetRecord`, `BatchWriteRecord`, `CreateFeatureGroup`, `DeleteFeatureGroup`, `DeleteRecord`, `DeleteTags`, `DescribeFeatureGroup`, `DescribeFeatureMetadata`, `GetRecord`, `ListFeatureGroups`, `ListRecords`, `ListTags`, `PutRecord`, `UpdateFeatureGroup`, `UpdateFeatureMetadata`, `UpdateRecord`; **VPC Lattice** — `BatchUpdateRule`, `CreateAccessLogSubscription`, `CreateListener`, `CreateRule`, `CreateService`, `CreateServiceNetwork`, `CreateServiceNetworkServiceAssociation`, `CreateServiceNetworkVpcAssociation`, `CreateTargetGroup`, `DeleteAccessLogSubscription`, `DeleteAuthPolicy`, `DeleteListener`, `DeleteResourcePolicy`, `DeleteRule`, `DeleteService`, `DeleteServiceNetwork`, `DeleteServiceNetworkServiceAssociation`, `DeleteServiceNetworkVpcAssociation`, `DeleteTargetGroup`, `DeregisterTargets`, `GetAccessLogSubscription`, `GetAuthPolicy`, `GetListener`, `GetResourcePolicy`, `GetRule`, `GetService`, `GetServiceNetwork`, `GetServiceNetworkServiceAssociation`, `GetServiceNetworkVpcAssociation`, `GetTargetGroup`, `ListAccessLogSubscriptions`, `ListListeners`, `ListRules`, `ListServiceNetworkServiceAssociations`, `ListServiceNetworkVpcAssociations`, `ListServiceNetworks`, `ListServices`, `ListTagsForResource`, `ListTargetGroups`, `ListTargets`, `PutAuthPolicy`, `PutResourcePolicy`, `RegisterTargets`, `TagResource`, `UntagResource`, `UpdateAccessLogSubscription`, `UpdateListener`, `UpdateRule`, `UpdateService`, `UpdateServiceNetwork`, `UpdateServiceNetworkVpcAssociation`, `UpdateTargetGroup`.

**Behaviour:** ECS StopTask reports each container's exitCode: none for a container that never ran, 137 when killed after stopTimeout, or its own code; ECS awsvpc tasks run their containers in a pause container's network stack, so localhost reaches a sibling and the task IP is the pause container's; ECS task metadata serves Limits and Networks, and DescribeTasks containers carry networkInterfaces; ECS task containers run as the user their container definition names; Lambda durable functions: a DurableConfig without Enabled is durable, an Event invoke answers 202 with X-Amz-Durable-Execution-Arn, retries, replay and Runtime.ExitError follow AWS; ECR PutImage of an identical manifest on an immutable repository answers ImageAlreadyExistsException, and DescribeImages fails on an imageIds entry that matches no image; EventBridge enforces the SQS queue policy of a target (NO_PERMISSIONS to the dead-letter queue) and PutRule refuses a pattern over 2048 characters; EventBridge Scheduler CreateSchedule refuses an at() time with Z or fractional seconds; The Resource Groups Tagging API lists Secrets Manager secrets and their tags; Athena answers in the protocol of the request (REST-JSON or JSON 1.1) and names unknown operations as AWS does; Athena runs a query in a workgroup with ManagedQueryResultsConfiguration and no output location, refusing both that and ResultConfiguration together; Athena GetQueryResults renders timestamps, maps, rows, varbinary, intervals, decimals and ColumnInfo as AWS does; RDS PostgreSQL IAM authentication requires TLS; S3 a replicated SSE-KMS object is encrypted with the rule's ReplicaKmsKeyID, and a key KMS refuses turns the source FAILED; SNS Subscribe matches Protocol case-insensitively and answers InvalidParameter for an unknown protocol; ELBv2 CreateRule and SetRulePriorities refuse a priority another rule on the listener holds with PriorityInUse; The full image runs Node.js 24, not Debian's Node.js 20.

### 1.5.47 — supported

**Added:** **Lambda** — `DeleteResourcePolicy`, `GetResourcePolicy`, `PutResourcePolicy`.

**Behaviour:** Athena answers botocore's REST-JSON routes by translating them to the JSON handlers; RDS instances, clusters and read replicas report RDS_HOST when it is set; DynamoDB ARNs, UpdateExpression list indexes and paths, page boundaries, transactions, streams, resource policies and point-in-time restores; S3 multipart uploads carry the requested checksum type and ListParts reports the checksums; CloudFormation nested-stack updates, and Ref of a Secrets Manager secret resolves to its ARN; IAM aws:PrincipalIsAWSService applies to service deliveries; Lambda GetPolicy answers ResourceNotFoundException once its last statement is removed; SQS and SNS policy conditions and cross-account subscription reads.

### 1.5.46 — supported

**Added:** **SQS** — `ListDeadLetterSourceQueues`.

**Behaviour:** Secrets Manager CreateSecret without a value enforces the KMS key state; RDS RemoveFromGlobalCluster answers InvalidParameterValue for a cluster missing in another region; Athena reports a missing workgroup as InvalidRequestException with INVALID_INPUT; EventBridge PutEvents fails entries while the bus key is disabled; Lambda SQS event source batching gathers to BatchSize, the window or 6 MB; Lambda Kinesis partial batch failures retry from the lowest sequence number and bisect a batch; Lambda event source BatchSize is validated, and SQS over 10 needs a batching window; Lambda SQS mappings reject a visibility timeout below the function timeout; S3 ListParts always sends NextPartNumberMarker; S3 CompleteMultipartUpload keeps the ACL given to CreateMultipartUpload; SES v2 SendEmail is authorised against the sender identity and sandbox recipients.

### 1.5.45 — supported

**Added:** **Lambda** — `UpdateFunctionEventInvokeConfig`; **Secrets Manager** — `CancelRotateSecret`.

**Now advertised:** **Lambda** — `ListFunctionEventInvokeConfigs`.

**Behaviour:** Lambda EventInvokeConfig omits unset settings and names $LATEST; CompleteMultipartUpload refuses a part under 5 MiB that is not the last; ListObjectVersions resumes after a removed version marker; ListMultipartUploads honours Delimiter and its markers; Secrets Manager returns NextRotationDate and LastRotatedDate; AppSync validation errors carry AppSync's wording.

### 1.5.44 — floor

The chain starts here: every release above is described as a delta from this one.

**Added:** **EC2** — `AssociateTransitGatewayRouteTable`, `AssociateVpcCidrBlock`, `CreateTransitGateway`, `CreateTransitGatewayRoute`, `CreateTransitGatewayRouteTable`, `CreateTransitGatewayVpcAttachment`, `DeleteTransitGateway`, `DeleteTransitGatewayRoute`, `DeleteTransitGatewayRouteTable`, `DeleteTransitGatewayVpcAttachment`, `DescribeTransitGatewayAttachments`, `DescribeTransitGatewayRouteTables`, `DescribeTransitGatewayVpcAttachments`, `DescribeTransitGateways`, `DisableTransitGatewayRouteTablePropagation`, `DisassociateTransitGatewayRouteTable`, `DisassociateVpcCidrBlock`, `EnableTransitGatewayRouteTablePropagation`, `GetTransitGatewayRouteTableAssociations`, `GetTransitGatewayRouteTablePropagations`, `ModifyTransitGateway`, `ModifyTransitGatewayVpcAttachment`, `SearchTransitGatewayRoutes`; **SQS** — `CancelMessageMoveTask`, `ListMessageMoveTasks`, `StartMessageMoveTask`.

**Behaviour:** AppSync Events channel namespaces inherit the API's publish/subscribe auth modes; The router classifies Host headers at label boundaries; S3 Object Lock and CopyObject conditions follow AWS; SQS JSON errors carry com.amazonaws.sqs#&lt;Code&gt;; RDS Data API passes a literal % next to named parameters; CloudFront viewer functions can select origins and read cf.kvs().

<!-- versions:end -->

## Reporting a gap

If a release inside the window answers something no page describes, the
documentation is what is wrong. File an issue naming the emulator version and the
operation, and the delta entry is added to `compatibility.json` before the page is
edited — so the matrix, the ledger and this table move together.

`python3 scripts/release/compatibility.py --check` validates the chain: a version out of
order, a delta naming an undeclared service, or an operation that is both added
and removed in one window fails the gate.
