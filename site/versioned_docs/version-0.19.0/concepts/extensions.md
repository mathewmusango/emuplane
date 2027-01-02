---
sidebar_position: 3
title: Beyond the emulator
---

The emulator answers AWS APIs. Emuplane adds what an emulator has no opinion
about: who is calling, which account a key belongs to, and which rules survive a
restart. This page lists those additions — its counterpart is
[Limits](../reference/limits.md), which lists what is deliberately *not* done.

Every entry names **where the rule lives**. When it says *control*, the emulator
knows nothing about it, so the rule is Emuplane's to keep and to document.

| What | Where | How it shows |
| --- | --- | --- |
| Accounts, users, sessions | control | sign-in, and the `emuplane-accounts` / `-users` / `-sessions` tables |
| **Account name, contact, colour and closure** | control | This AWS account (the Account menu entry) edits Emuplane's own record; the name defaults to *MiniStack Local Account*; each signed-in principal has its own display colour; **Close account** deletes the account, its IAM users, sessions and bucket-name claims at once (`POST /api/account/close`), and only the root (or an IAM user explicitly granted `account:CloseAccount`) may close |
| **AWS Organizations in the console** | control | an account starts with no organization: **Create an organization** records the organization the emulator's first `DescribeOrganization` returns on the account (`POST /api/organizations`) together with the root user's signup address as the management account's email, **Delete organization** clears that record (`POST /api/organizations/leave`), and **Close account** on the AWS accounts page calls the emulator's `CloseAccount` and then removes the account from the organization (`POST /api/organizations/accounts/close`); closing the management account is refused while the organization still lists ACTIVE member accounts |
| **A member account's root console sign-in** | control + console | AWS gives the management account no way into a member account's console. **AWS accounts › the selected member account › Reset root password** gives it an Emuplane root principal at the account's email, sets or generates a password and requires a reset on next sign-in (`POST /api/organizations/accounts/password`); the emulator's own account stays untouched. The action carries the console's `EM` superscript, which marks every control Emuplane adds on top of AWS |
| **Console sign-in profiles** | control | the IAM user window's Sign-in profile tab enables or disables console login, sets or generates a password, optionally emails it, and requires a reset on next sign-in; the emulator's own login profile stays separate |
| **MFA for root and IAM users** | control | one TOTP device per principal, enrolled from the IAM dashboard or a user window; the emulator's virtual MFA devices remain separately manageable |
| Access key → account | gateway | an issued `AKIA…` key resolves through IAM; a 12-digit key *is* the account |
| Anonymous requests | gateway | `ListBuckets` with no resolvable key is `403 AccessDenied`, not the emulator's default-principal list |
| Tenancy isolation | control API | a session cannot read or act on another account's resources |
| Region opt-in | gateway + control | `us-east-1` is always on; a catalogue region is added to the account on first use, and a region outside the catalogue is `403 AccessDenied` at the gateway |
| Bucket-name uniqueness | gateway | one `409 BucketAlreadyExists`, whichever account or region asks |
| Name provenance | gateway + control | `emuplane-owners` records the principal behind a resource; the gateway writes the S3 create |
| **MFA delete** | gateway | set and read on `PutBucketVersioning` / `GetBucketVersioning`; a version delete or a versioning change needs `x-amz-mfa`; the bucket cannot be deleted while it is on |
| **CloudFront response-headers policy readback** | gateway | present-but-empty `CustomHeadersConfig` / `RemoveHeadersConfig` blocks (`Quantity` 0) are omitted, so a Terraform apply reads back without drift; non-empty blocks are preserved |
| Control API and bearer token | control | the console and automation share one API; the token is minted inside the container |
| **The ECR registry** | gateway | `/v2/…` is served at the gateway: the tenant and region are the first two path segments (`<account>/<region>/<repository>`), and the Basic credential is the password `aws ecr get-login-password` issues |
| **Public data-plane pass-through** | gateway | API Gateway execute-api, Lambda Function URLs, AppSync GraphQL, ALB listeners, CloudFront viewers, OpenSearch Serverless collections and their host names reach the emulator unsigned; the emulator's own IAM, authorizer or API-key rules decide, and management API calls stay gated |
| **Returned service URLs** | gateway + console | SQS, ECR, API Gateway v2, Lambda, AppSync GraphQL, OpenSearch Serverless and ALB responses name the gateway's path forms; CloudFront `DomainName` stays the identity and the console shows the `/_emuplane/cloudfront/<label>/` viewer URL. The pattern is documented in [Service URLs](../reference/service-urls.md) |
| Bootstrap stack | control | `bootstrap/` applies the `emuplane` CloudFormation stack that creates the tables |
| **Default VPC internet route** | control | when an account is created, the default VPC's main route table gets the `0.0.0.0/0` internet gateway route AWS's default VPC has; the rest of the default VPC (CIDR, subnets, security group, network ACL, gateway) is the emulator's own |
| **Console delete prechecks and form validation** | console | deleting a VPC or its resources reads the dependants first and names them in the refusal; one internet gateway per VPC is checked before attaching; CIDR and IP fields the emulator leaves unvalidated are checked in the form; the security group description is optional (the emulator defaults it to the group name) |
| **Create VPC wizard** | console | *VPC only* and *VPC and more* (Availability Zones, public and private subnets, internet gateway, route tables, NAT gateways and the S3 gateway endpoint) run the emulator's own EC2 operations in order |
| **Metrics** | control + gateway | process-local Prometheus text at `/metrics` on the web, gateway and all-in-one images, optional OTLP/HTTP JSON push from the standard `OTEL_*` variables (chart `monitoring.endpoint` and the signal blocks), opt-in Bearer/Basic auth (`EP_METRICS_TOKEN`, chart `monitoring.metrics.pull`); for infra admins only, never exposed through the Gateway/Ingress; the `metrics` name is reserved |

## MFA delete, worked through

MFA delete is the clearest example of the split, because the emulator implements
the *field* and not the *rule*.

1. `PutBucketVersioning` accepts `<MfaDelete>` and answers `200`.
2. `GetBucketVersioning` never returns it, and no delete is ever refused.
3. So the **gateway** keeps the flag on the bucket's claim: it persists it on a
   successful `PutBucketVersioning` and injects `<MfaDelete>` into a
   `GetBucketVersioning` response, so a client reads back what it set.
4. A version delete or a versioning change without `x-amz-mfa` is `403`, and
   `DeleteBucket` is refused while the flag is on.
5. Enabling it **enables versioning in the same call**, because MFA delete only
   exists on a versioned bucket.
6. The console uses the same calls, signed as the signed-in principal.

The two caveats — the code is not checked, and the gateway is the only place it
is enforced — are on the [Limits](../reference/limits.md#mfa-delete) page.

A test in `tests/control/test_parity.py` pins step 1 and 2 against the emulator
itself. If MiniStack ever returns `MfaDelete`, that test fails: the right move is
then to delete the control's flag, not to keep two answers.

CloudFront response-headers policies are normalised in the same place: MiniStack
writes `CustomHeadersConfig` and `RemoveHeadersConfig` with `Quantity` 0 even
when the policy sets neither, so the gateway omits an empty block and leaves a
non-empty one intact. `test_ministack_writes_empty_response_headers_policy_blocks`
in `tests/control/test_parity.py` pins the premise.

Public data-plane URLs are the same kind of addition: the emulator returns its own
host names, so the gateway rewrites the destination fields (`QueueUrl`, `repositoryUri`,
`apiEndpoint`, `FunctionUrl`, `uris.GRAPHQL`, OpenSearch Serverless endpoints, ALB
`DNSName`) to the deployment's path forms. Every gateway path lives under
`/_emuplane/<service>/…` and maps to the emulator route it names; the emulator's own
`_aws`, `_alb` and GraphQL paths stay accepted as aliases ([Service URLs](../reference/service-urls.md)).
The console computes the same forms from `meta.gateway` for the API Gateway stage
URLs and the CloudFront viewer URL; `tests/control/test_gateway_public_urls.py` and
`tests/web/apigateway.test.jsx` pin both sides.

## The rule for adding one

An addition is only worth keeping if it is **stated where it is enforced** and
**documented where a user will look**:

- the rule lives in exactly one component (gateway or control), never duplicated
  in both;
- the console labels the answer's source when it is not the emulator's;
- a page here says what it adds, and a line in [Limits](../reference/limits.md)
  says what it costs;
- a parity test pins the emulator behaviour the addition stands on.

Everything else the console shows is the emulator's own answer, read back rather
than cached — including the parts that look like convenience, such as folder
listings, `Load more objects` paging, creation dates and versioning state.
