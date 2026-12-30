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
git clone --depth 1 --branch v1.6.2 https://github.com/ministackorg/ministack /tmp/ministack
EP_EMULATOR_SRC=/tmp/ministack python3 -m pytest tests
```

## Every supported release

<!-- versions:begin -->

MiniStack **1.5.46** through **1.6.2**, 5 releases, 236 operation(s) added across the window. Newest first.

### 1.6.2 — current

**Added:** **Application Auto Scaling** — `ListTagsForResource`; **Auto Scaling** — `SetInstanceProtection`; **Cognito** — `AdminGetUserAuthFactors`, `GetUserAuthFactors`, `ListWebAuthnCredentials`.

**Behaviour:** Cognito GetUserAuthFactors, AdminGetUserAuthFactors and ListWebAuthnCredentials return ConfiguredUserAuthFactors (PASSWORD, EMAIL_OTP for an email attribute, SOFTWARE_TOKEN once a TOTP code is verified) with the MFA settings and an empty Credentials list; Cognito VerifySoftwareToken with an access token no longer enables TOTP: SOFTWARE_TOKEN stays off until SetUserMFAPreference; Auto Scaling SetInstanceProtection sets ProtectedFromScaleIn on the named instances, and scale-in keeps protected instances until their protection is removed; Application Auto Scaling ListTagsForResource returns the target's tags and an unknown ARN answers ResourceNotFoundException Scalable Target not found; ECS a task with a taskRoleArn gets an STS session for its role (assumed-role/&lt;role&gt;/&lt;task id&gt;) at 169.254.170.2 through AWS_CONTAINER_CREDENTIALS_RELATIVE_URI for awsvpc and bridge tasks and AWS_CONTAINER_CREDENTIALS_FULL_URI for host tasks, and /v2/credentials/&lt;id&gt; answers 404 for an unregistered id; Lambda SnapStart versions carry no LastUpdateStatus until Active, a failing init ends the version Failed with FunctionError on the Docker executor, an Active function omits empty state reason fields, and code Docker Desktop refused to bind-mount is copied in; SQS CreateQueue and SetQueueAttributes refuse a RedrivePolicy the dead-letter queue's byQueue RedriveAllowPolicy does not allow with InvalidParameterValueException; Step Functions an events:putEvents task whose role has no allowing policy fails under AUTH=true with EventBridge.AmazonEventBridgeException and Catch and Retry apply; EventBridge sends an event for a bus or Step Functions target whose role is denied to the target's dead-letter queue with ERROR_CODE NO_PERMISSIONS under AUTH=true; AppConfig GetLatestConfiguration answers 400 BadRequestException while a hosted deployment's KMS key is Disabled or PendingDeletion; ELBv2 RegisterTargets refuses a second target on a lambda target group with TooManyTargets; IAM under AUTH=true a REST service derives the checked action from the method and path, ignoring an Action parameter or X-Amz-Target header; MWAA removes the Airflow container, volumes and host port when the environment is deleted or reset during the start; TLS certificates under USE_SSL=1 are 0644 so other users' containers can trust them, while server.key stays 0600.

### 1.6.1 — supported

**Added:** **CodeDeploy** — `GetApplication`, `GetDeployment`, `GetDeploymentGroup`, `ListDeploymentGroups`, `ListDeployments`; **Glue** — `DeletePartitionIndex`.

**Behaviour:** CodeDeploy applications and deployment groups come from CloudFormation AWS::CodeDeploy::Application and AWS::CodeDeploy::DeploymentGroup, and an AWS::Lambda::Alias with a CodeDeployLambdaAliasUpdate update policy shifts the alias's traffic through a recorded AllAtOnce, Canary or Linear deployment, with traffic hooks not run; Glue CreateTable creates the PartitionIndexes it names, refusing more than 3 indexes, a repeated name or a key that is not a partition key; Glue CreatePartitionIndex answers EntityNotFoundException for a missing database or table, InvalidInputException for a key that is not a partition key, ResourceNumberLimitExceededException for a fourth index and AlreadyExistsException for a repeated name, and GetPartitionIndexes types each key from the table's partition keys; ELBv2 target groups list the load balancer whose rules or default actions forward to them and drop it once nothing forwards, and DeleteLoadBalancer deletes its listeners and rules; ELBv2 an ip target that is one of a Network Load Balancer's addresses goes through that load balancer's listener on the target's port; Step Functions applies a definition's top-level TimeoutSeconds: a Standard execution ends TIMED_OUT with States.Timeout; SNS GetSubscriptionAttributes, SetSubscriptionAttributes and Unsubscribe on a gone subscription of another account's topic answer 404 NotFound or succeed under the caller's identity policy, with the message Subscription does not exist; EC2 DescribeInstances filters private-ip-address, ip-address, network-interface.addresses.private-ip-address, instance-id, private-dns-name, dns-name, vpc-id, subnet-id, availability-zone, key-name, architecture and instance-state-code with * and ? wildcards; EC2 a stopped instance releases its public address and a start assigns a new one unless an Elastic IP is associated, a terminated instance reports no addresses, subnet or vpc, and DNS names carry the region outside us-east-1; DynamoDB TransactWriteItems refuses an empty ExpressionAttributeValues or ExpressionAttributeNames with ValidationException and writes nothing; S3 sets s3:if-none-match, s3:if-match and s3:ObjectCreationOperation condition keys under AUTH=true, and PutObject with If-Match is checked as s3:GetObject; ECR runs a held image by inflating layers in chunks to temporary files and streaming the docker load archive from disk; S3 Tables s3.endpoint in /iceberg/v1/config and LoadTable comes from the request's Host; SES SendEmail carries ses:FromAddress, ses:FromDisplayName, ses:Recipients, ses:FeedbackAddress and ses:ApiVersion, and a v2 Raw send is authorized as ses:SendRawEmail; SES CreateEmailIdentityPolicy, GetEmailIdentityPolicies, UpdateEmailIdentityPolicy and DeleteEmailIdentityPolicy answer instead of unknown routes; SES tenant calls are authorized on the tenant's ARN, and SendEmail refuses an unknown configuration set or tenant with NotFoundException; Cognito managed login sets the cognito session cookie, and /oauth2/token refresh gives the pre token generation trigger the user's attributes and groups; Lambda validates MemorySize on create and update (128 to 10240, 10241 to 32768 refused) and gives a Docker function container its MemorySize as its memory limit; Athena reads a GLUE catalog with another account's catalog-id from that account's Glue catalog, and a table's data from the account owning its LOCATION bucket.

### 1.6.0 — supported

**Added:** **Amplify Gen 3** — `AcceptForkPullRequestDeployment`, `CancelGradualRollout`, `CreateApp`, `CreateDeployment`, `CreateDomainAssociation`, `CreateEnvironment`, `CreateIntegrationConfiguration`, `CreateIntegrationConnection`, `CreateNetworkConnector`, `CreateSourceUpload`, `DeleteAlias`, `DeleteApp`, `DeleteBackendFromApp`, `DeleteBranch`, `DeleteDeployment`, `DeleteDomainAssociation`, `DeleteEnvironment`, `DeleteEnvironmentVariables`, `DeleteGitConnection`, `DeleteIdentityProviderConfig`, `DeleteIntegrationConfiguration`, `DeleteIntegrationConnection`, `DeleteNetworkConnector`, `DeleteSourceUpload`, `DisableAccessControl`, `EnableAccessControl`, `GetAccessControl`, `GetAlias`, `GetApiKey`, `GetApp`, `GetBranch`, `GetDeployment`, `GetDomainAssociation`, `GetDomainConnectUrl`, `GetEnvironment`, `GetEnvironmentsForNetworkConnector`, `GetFile`, `GetFolder`, `GetIdentityProviderConfig`, `GetIntegrationConfiguration`, `GetIntegrationConnection`, `GetNetworkConnector`, `GetRestoreWindow`, `GetSourceUpload`, `ListAccessControls`, `ListAliases`, `ListApiKeys`, `ListApps`, `ListBranches`, `ListDeploymentsForApp`, `ListDeploymentsForEnvironment`, `ListDomainAssociationsForAccount`, `ListDomainAssociationsForApp`, `ListEnvironmentVariables`, `ListEnvironments`, `ListGitBranches`, `ListGitConnections`, `ListIntegrationConfigurations`, `ListIntegrationConnections`, `ListIntegrationTypes`, `ListNetworkConnectors`, `ListPlanViolations`, `ListRepositories`, `ListSourceUploads`, `ListTagsForResource`, `PutEnvironmentVariables`, `PutIdentityProviderConfig`, `ResetCache`, `RestoreBranch`, `ResumeBackend`, `RevokeApiKey`, `RotateIdentityProviderSecret`, `StartAuthorizationFlow`, `StartCacheRevalidation`, `TagResource`, `UntagResource`, `UpdateAccessControl`, `UpdateAliasRouting`, `UpdateApp`, `UpdateDomainAssociation`, `UpdateEnvironment`, `UpdateIntegrationConfiguration`, `UpdateNetworkConnector`; **Application Auto Scaling** — `DeleteScalingPolicy`, `DeregisterScalableTarget`, `DescribeScalableTargets`, `DescribeScalingPolicies`, `PutScalingPolicy`, `RegisterScalableTarget`; **ECS** — `AssociateGatewayWithCluster`, `CreateExpressGatewayService`, `CreateGateway`, `DeleteExpressGatewayService`, `DeleteGateway`, `DescribeExpressGatewayService`, `DescribeGateway`, `DescribeGatewayResources`, `DescribeGatewayRoute`, `DisassociateGatewayFromCluster`, `ListGatewayClusterAssociations`, `ListGatewayRoutes`, `ListGateways`, `UpdateExpressGatewayService`, `UpdateGateway`; **EventBridge Schemas** — `CreateRegistry`, `CreateSchema`, `DeleteRegistry`, `DeleteSchema`, `DeleteSchemaVersion`, `DescribeRegistry`, `DescribeSchema`, `ListRegistries`, `ListSchemaVersions`, `ListSchemas`, `ListTagsForResource`, `TagResource`, `UntagResource`, `UpdateRegistry`, `UpdateSchema`; **Glue** — `CreateCatalog`, `DeleteCatalog`, `GetCatalog`, `GetCatalogs`, `UpdateCatalog`; **Lambda Web Functions** — `CreateWebFunction`, `CreateWebFunctionEndpoint`, `CreateWebFunctionRevision`, `DeleteResourcePolicy`, `DeleteWebFunction`, `DeleteWebFunctionEndpoint`, `DeleteWebFunctionRevision`, `GetResourcePolicy`, `GetWebAccountSettings`, `GetWebFunction`, `GetWebFunctionEndpoint`, `GetWebFunctionRevision`, `ListTags`, `ListWebFunctionEndpoints`, `ListWebFunctionRevisions`, `ListWebFunctions`, `PutResourcePolicy`, `TagResource`, `UntagResource`, `UpdateWebFunctionEndpoint`; **S3** — `DeleteBucketIntelligentTieringConfiguration`, `GetBucketIntelligentTieringConfiguration`, `ListBucketIntelligentTieringConfigurations`, `PutBucketIntelligentTieringConfiguration`; **SES** — `CreateConfigurationSetEventDestination`, `DeleteConfigurationSetEventDestination`, `PutConfigurationSetDeliveryOptions`, `UpdateConfigurationSetEventDestination`; **SageMaker Feature Store** — `AddTags`, `BatchGetRecord`, `BatchWriteRecord`, `CreateFeatureGroup`, `DeleteFeatureGroup`, `DeleteRecord`, `DeleteTags`, `DescribeFeatureGroup`, `DescribeFeatureMetadata`, `GetRecord`, `ListFeatureGroups`, `ListRecords`, `ListTags`, `PutRecord`, `UpdateFeatureGroup`, `UpdateFeatureMetadata`, `UpdateRecord`; **VPC Lattice** — `BatchUpdateRule`, `CreateAccessLogSubscription`, `CreateListener`, `CreateRule`, `CreateService`, `CreateServiceNetwork`, `CreateServiceNetworkServiceAssociation`, `CreateServiceNetworkVpcAssociation`, `CreateTargetGroup`, `DeleteAccessLogSubscription`, `DeleteAuthPolicy`, `DeleteListener`, `DeleteResourcePolicy`, `DeleteRule`, `DeleteService`, `DeleteServiceNetwork`, `DeleteServiceNetworkServiceAssociation`, `DeleteServiceNetworkVpcAssociation`, `DeleteTargetGroup`, `DeregisterTargets`, `GetAccessLogSubscription`, `GetAuthPolicy`, `GetListener`, `GetResourcePolicy`, `GetRule`, `GetService`, `GetServiceNetwork`, `GetServiceNetworkServiceAssociation`, `GetServiceNetworkVpcAssociation`, `GetTargetGroup`, `ListAccessLogSubscriptions`, `ListListeners`, `ListRules`, `ListServiceNetworkServiceAssociations`, `ListServiceNetworkVpcAssociations`, `ListServiceNetworks`, `ListServices`, `ListTagsForResource`, `ListTargetGroups`, `ListTargets`, `PutAuthPolicy`, `PutResourcePolicy`, `RegisterTargets`, `TagResource`, `UntagResource`, `UpdateAccessLogSubscription`, `UpdateListener`, `UpdateRule`, `UpdateService`, `UpdateServiceNetwork`, `UpdateServiceNetworkVpcAssociation`, `UpdateTargetGroup`.

**Behaviour:** ECS StopTask reports each container's exitCode: none for a container that never ran, 137 when killed after stopTimeout, or its own code; ECS awsvpc tasks run their containers in a pause container's network stack, so localhost reaches a sibling and the task IP is the pause container's; ECS task metadata serves Limits and Networks, and DescribeTasks containers carry networkInterfaces; ECS task containers run as the user their container definition names; Lambda durable functions: a DurableConfig without Enabled is durable, an Event invoke answers 202 with X-Amz-Durable-Execution-Arn, retries, replay and Runtime.ExitError follow AWS; ECR PutImage of an identical manifest on an immutable repository answers ImageAlreadyExistsException, and DescribeImages fails on an imageIds entry that matches no image; EventBridge enforces the SQS queue policy of a target (NO_PERMISSIONS to the dead-letter queue) and PutRule refuses a pattern over 2048 characters; EventBridge Scheduler CreateSchedule refuses an at() time with Z or fractional seconds; The Resource Groups Tagging API lists Secrets Manager secrets and their tags; Athena answers in the protocol of the request (REST-JSON or JSON 1.1) and names unknown operations as AWS does; Athena runs a query in a workgroup with ManagedQueryResultsConfiguration and no output location, refusing both that and ResultConfiguration together; Athena GetQueryResults renders timestamps, maps, rows, varbinary, intervals, decimals and ColumnInfo as AWS does; RDS PostgreSQL IAM authentication requires TLS; S3 a replicated SSE-KMS object is encrypted with the rule's ReplicaKmsKeyID, and a key KMS refuses turns the source FAILED; SNS Subscribe matches Protocol case-insensitively and answers InvalidParameter for an unknown protocol; ELBv2 CreateRule and SetRulePriorities refuse a priority another rule on the listener holds with PriorityInUse; The full image runs Node.js 24, not Debian's Node.js 20.

### 1.5.47 — supported

**Added:** **Lambda** — `DeleteResourcePolicy`, `GetResourcePolicy`, `PutResourcePolicy`.

**Behaviour:** Athena answers botocore's REST-JSON routes by translating them to the JSON handlers; RDS instances, clusters and read replicas report RDS_HOST when it is set; DynamoDB ARNs, UpdateExpression list indexes and paths, page boundaries, transactions, streams, resource policies and point-in-time restores; S3 multipart uploads carry the requested checksum type and ListParts reports the checksums; CloudFormation nested-stack updates, and Ref of a Secrets Manager secret resolves to its ARN; IAM aws:PrincipalIsAWSService applies to service deliveries; Lambda GetPolicy answers ResourceNotFoundException once its last statement is removed; SQS and SNS policy conditions and cross-account subscription reads.

### 1.5.46 — floor

The chain starts here: every release above is described as a delta from this one.

**Added:** **SQS** — `ListDeadLetterSourceQueues`.

**Behaviour:** Secrets Manager CreateSecret without a value enforces the KMS key state; RDS RemoveFromGlobalCluster answers InvalidParameterValue for a cluster missing in another region; Athena reports a missing workgroup as InvalidRequestException with INVALID_INPUT; EventBridge PutEvents fails entries while the bus key is disabled; Lambda SQS event source batching gathers to BatchSize, the window or 6 MB; Lambda Kinesis partial batch failures retry from the lowest sequence number and bisect a batch; Lambda event source BatchSize is validated, and SQS over 10 needs a batching window; Lambda SQS mappings reject a visibility timeout below the function timeout; S3 ListParts always sends NextPartNumberMarker; S3 CompleteMultipartUpload keeps the ACL given to CreateMultipartUpload; SES v2 SendEmail is authorised against the sender identity and sandbox recipients.

<!-- versions:end -->

## Reporting a gap

If a release inside the window answers something no page describes, the
documentation is what is wrong. File an issue naming the emulator version and the
operation, and the delta entry is added to `compatibility.json` before the page is
edited — so the matrix, the ledger and this table move together.

`python3 scripts/release/compatibility.py --check` validates the chain: a version out of
order, a delta naming an undeclared service, or an operation that is both added
and removed in one window fails the gate.
