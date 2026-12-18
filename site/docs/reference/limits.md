---
sidebar_position: 4
title: Limits
---

What this control plane does not do, stated so it is not discovered at the worst
moment. Every entry here was measured, not guessed. The counterpart page is
[Beyond the emulator](../concepts/extensions.md): what Emuplane adds on top of the
emulator, and where each of those rules lives.

## The gateway

- **Request and response bodies are buffered** — no streaming. Fine for state
  files and API payloads, not for multi-gigabyte object transfers.
- **Responses that embed a node's own endpoint** (an API Gateway `execute-api`
  URL, for example) point at that node directly and bypass the gateway.
- **Account root keys are accepted with any secret, by design.** A 12-digit
  access key is that account's root; only issued `AKIA…` keys are verified by IAM.
  The control's own tokens authenticate the console, not AWS.
- **An anonymous `ListBuckets` is refused.** The gateway answers `403 AccessDenied`
  when no access key resolves: `ListBuckets` is account-scoped, so the emulator's
  anonymous gate — which is bucket-scoped — never sees it, and would answer with
  the default principal's list.
- **Anything the gateway enforces, it enforces only there** — tenancy, region
  enablement and MFA delete are not enforced for a client that reaches the
  emulator directly. The shipped composition publishes no emulator port for that
  reason; a lab that publishes `4566` reopens the hole.
- **An image's size on the page is computed from its manifests.** The emulator
  answers `imageSizeInBytes` as the manifest document's own length (a couple of
  kilobytes), so the control sums each image's config and layer sizes, which is what
  ECR reports. A push that shifts a layer the registry already holds writes
  `"size": 0` for it, and a docker-format push writes zeros for every layer — so
  the repository is read as a whole and a digest that reports a size in any of its
  manifests reports it everywhere. A layer nothing in the repository sizes is shown
  as `—` rather than guessed at. `EP_IMAGE_SIZE_CACHE_SECONDS` reuses the answer;
  off by default, so a push shows its size on the next page load.
- **ECR scanning is a setting here, not a service.** The emulator stores
  `imageScanningConfiguration.scanOnPush` and implements neither `StartImageScan`
  nor `DescribeImageScanFindings`, and its images carry no scan status, so the page
  shows the setting and offers neither results nor a manual scan. When the endpoint
  answers them, the Images tab gains *Scan* and a findings view.
- **The registry's credential is an authentication step, not a control.** Docker
  and Podman send the Basic password `aws ecr get-login-password` issues, which
  the emulator answers with one constant for every account — so the gateway can
  tell a logged-in client from an anonymous one, not one account from another.
  The tenant is the first path segment instead. Emuplane-issued, per-account
  registry tokens are the fix.
- **The registry address is Emuplane's, not AWS's.** Where AWS names the tenant and
  region in the hostname (`<account>.dkr.ecr.<region>.amazonaws.com/<repo>`), Emuplane
  puts them in the path: `<gateway host>/<account>/<region>/<repository>`. One host
  needs one DNS record and one certificate for every account, and the two segments are
  the two scopes the console shows. The cost is that a URI copied from the emulator's
  own `repositoryUri` (`…dkr.ecr…amazonaws.com/…`) is not an address this gateway
  answers — the console computes the address, so use the one the pages print.
- **A registry path that names no account is refused**, so a client cannot push to
  `/v2/<repo>` and land in the emulator's default account.
- **The request inspector holds the last 500 requests in memory, and nothing
  more.** It is the gateway's own record: the emulator's internal calls and any
  client that bypasses the gateway are absent, a restart starts it empty, and a
  request appears when it finishes, not while it runs. Header values, query
  values and bodies are never kept — only their names and sizes — so a token, a
  cookie or a signature cannot be read back from the page. A signed-in session
  sees its own account's traffic; only the deployment's bearer token sees every
  account.

## The console menu

- **Only a service with an official mark and a page behind it is offered.** The
  emulator answers far more than the nineteen entries in the menu; a name that
  opened a bare table, or redirected straight back to *All services*, promised a
  page that does not exist. Everything else is reachable over the wire only, and
  the [coverage pages](/docs/reference/) record what each service answers. A menu
  entry is a page plus a mark, never a line in a list.

- **A generic service page's resource table is read-only.** Dedicated action
  controls belong to a page built for the service (S3, IAM, ECR, DynamoDB, Lambda,
  CloudWatch Logs, CloudWatch Metrics, ElastiCache, ACM, CloudFront, API Gateway and Route 53 today); the other
  services' catalogue entries are reachable through `/api/exec` only.

- **The ECR page covers private repositories and their images.** Repositories,
  images, the repository policy, the lifecycle policy, tags, tag mutability, scan on
  push and the registry are on the pages; the docker client's own push, pull and
  layer upload are over the wire only, and so is the public registry.

## CloudShell

The terminal runs a PTY in the console pod as the container user with a minimal environment and no service secrets. Sessions are process-local (a second console replica needs a new session), end after one hour or 15 idle minutes, and are capped at two per sign-in and sixteen per process. The STS credentials are not renewed, so the session ends when they expire. There is no file upload or download, multiple tabs or persistence between sessions: each session starts in a fresh temporary directory that is removed when it ends. The `web` image carries the AWS CLI; the `gateway` and `bootstrap` images do not.

## The API Gateway console

- **The API list carries v2 HTTP and WebSocket APIs and v1 REST APIs.** A v2 API
  has Routes, Authorization, Integrations, CORS, Stages, Deployments and Tags tabs;
  a v1 REST API has Resources, Authorization, Stages, Deployments and Tags. The
  metrics stack's HTTP API shows its routes, each integration's Lambda function and
  the invoke URL for every stage.

- **Invoke URLs are the endpoint's own.** A v2 stage's URL is the API's returned
  `apiEndpoint` plus the stage name (the node address noted above, not the
  gateway), and a v1 stage has no `invokeUrl` in its response, so the page shows the
  AWS-form `https://{apiId}.execute-api.{region}.amazonaws.com/{stage}`.

- **Authorizers are read-only.** The Authorization tab lists v2 JWT/REQUEST and v1
  TOKEN/REQUEST authorizers the emulator answers, and shows the routes or methods
  that use them; create, update and delete authorizers are driven over the wire.

- **v2 route responses, integration responses, custom domain names, API mappings
  and the `@connections` trio are over the wire only.** The response collections
  belong to WebSocket APIs, and a connection id needs a real upgraded socket (lab
  only). Domain names and API mappings are shared with v1 and have no console page.

- **v1 API keys, usage plans and keys, client certificates, custom domain names
  and base path mappings, models, request validators, documentation parts, domain
  name access associations and OpenAPI import/export are over the wire only.** The
  REST API page covers APIs, resources, methods and responses, integrations and
  responses, deployments, stages, tags and authorizers.

- **CORS is a v2 API-level configuration on the page.** The CORS tab reads
  `corsConfiguration`, writes it through `UpdateApi` and clears it with
  `DeleteCorsConfiguration`. A v1 REST API's CORS is assembled from its OPTIONS
  method, method response and MOCK integration through the Resources tab.

- **The console does not offer VPC links, AgentCore targets, API portals or
  documentation portals.** MiniStack implements none of them, so they are absent
  from the navigation rather than shown empty.

## The Lambda console

- **Code is replaced from a zip or image, not edited in a browser editor.** The
  Code tab reads the deployed package and offers **Update code** with a zip upload
  (sent as base64 to `UpdateFunctionCode`) or an image URI for container functions;
  the rich source editor and the Deploy/Test toolbar from AWS's console have no
  emulator counterpart.

- **Publishing a layer takes a zip file.** The page reads the chosen file as base64
  and posts `PublishLayerVersion`; the emulator validates that the archive is a
  readable zip, so the form offers a file picker, a description and compatible
  runtimes rather than a code editor.

- **Code signing attaches an existing configuration ARN, not a code-signing
  configuration lifecycle.** The emulator answers
  `GetFunctionCodeSigningConfig`, `PutFunctionCodeSigningConfig` and
  `DeleteFunctionCodeSigningConfig` on a function, but it implements no
  `CreateCodeSigningConfig`/`ListCodeSigningConfigs`, so the Configuration tab
  edits the attached ARN and detaches it; there is no configuration catalogue.
  Runtime-management configuration is not implemented by the emulator, so the
  console offers none.

- **The Monitor tab's CloudWatch metrics depend on the monitoring service.** It
  calls `/api/exec` with service `monitoring` (`list-metrics` and
  `get-metric-data`) and shows an empty state plus a note when the service does
  not answer; it never invents a chart. CloudWatch Logs is linked from the tab,
  while the X-Ray service map, Lambda Insights and Application Signals are not
  modelled by the emulator and stay empty. CloudTrail data events are not covered.

- **RDS database connections, file systems and state machines are honest empty
  states.** The emulator does not model RDS Proxy database connections, does not
  mount EFS or S3 files (it only round-trips `FileSystemConfigs`), and has no
  Lambda-to-Step-Functions orchestration view, so those Configuration sections
  explain the gap instead of offering create flows.

- **Throttle is absent from the menu.** AWS's function header has a Throttle
  action; the emulator has no throttle API, so the page offers no control that
  cannot run.

- **Durable executions are operated from the Monitor tab.** `ListDurableExecutionsByFunction`,
  `GetDurableExecution`, `GetDurableExecutionState`, `GetDurableExecutionHistory`,
  `CheckpointDurableExecution`, `StopDurableExecution` and the three callbacks are
  exposed. The AWS API does not list the current checkpoint token on a read, so
  the state and checkpoint forms take the token the invocation or checkpoint
  returned; the console cannot recover it on the operator's behalf.

- **A response-stream invoke shows the emulator's framed stream.** `InvokeWithResponseStream`
  returns the response as a single `PayloadChunk` followed by `InvokeComplete`; the
  Test tab displays that text rather than streaming chunks progressively.

## The CloudWatch Logs console

- **The event view is a bounded read.** It asks `GetLogEvents` (or `FilterLogEvents`
  when a pattern is set) for one page inside the chosen window and refreshes on
  demand; `StartLiveTail` holds a connection open until the client disconnects, so it
  is over the wire only.

- **A stream is created by its writer.** The group page lists the streams that exist;
  `CreateLogStream` is not a console action, so a reader never invents one.

## The CloudWatch Metrics console

- **Metric math expressions are not offered.** The emulator answers a
  `GetMetricData` query that carries `Expression` with an `InternalError` and an
  `Unsupported` message, so the console builds metric-stat queries only.

- **Metrics, alarms, composite alarms and dashboards are held in memory** by the
  emulator. They survive as long as the emulator process (or its persistence
  snapshot), and an alarm is evaluated only against the data points already
  published to its metric.

- **A publish form sends one datum.** `PutMetricData` accepts a batch of metric data
  in the catalogue's JSON field, but the console's publish modal publishes a single
  metric name, value, unit, optional dimensions and timestamp; batch publishes stay
  over the wire.

- **Tags apply to an alarm's ARN.** `TagResource`, `UntagResource` and
  `ListTagsForResource` are offered on the alarm's Tags dialog; there is no tag
  surface for a dashboard or a metric.

- **A dashboard body is JSON, not a widget editor.** `PutDashboard` stores the body
  and returns no validation messages, so the console reads, edits and displays the
  JSON text rather than drawing a drag-and-drop widget builder.

- **Alarm actions are stored and SNS actions fire; other action types are not
  executed.** The emulator records the ARN lists the console sends, dispatches SNS
  topic notifications for state transitions, and stores other action types without
  running them. The console offers no alarm-action editor on composite alarms beyond
  the create form.

## The account page

- **The editable name, contact block and colour are Emuplane's record, not the
  emulator's.** `GetAccountInformation` and `GetContactInformation` return fixed values
  with no write path, so `aws account get-account-information` still shows MiniStack's
  stub (`MiniStack Local Account`, `1 Localhost Lane`). The console reads Emuplane's own
  account row instead; the two answers differ on purpose.

- **Closing an account is a console action.** It suspends the account (sign-in refused,
  sessions ended) and deletes it after `EP_ACCOUNT_CLOSE_DAYS` (60 by default). There is
  no AWS `CloseAccount` call behind it, and a platform administrator re-enables the
  account with `POST /api/accounts/<id>/disabled`. **Only the root may close it.** AWS
  itself allows only the root user; Emuplane adds one opt-in — an IAM user whose policy
  names `account:CloseAccount` (directly or through a group) may also close, while a `*`
  policy does not count, so the console's default admin policy is not enough.

- **The display name, email and password have no console page.** They are set at
  sign-up, and changing them is `POST /api/profile`; the Account page carries the
  account itself, not the person signed in to it.
- **Three cards from AWS's Account page are absent on purpose.** *IAM user and role
  access to Billing information*, *Reserved instance marketplace settings* and *Account
  contract information* have no operation behind them in the emulator, so the page would
  only be drawing switches that change nothing.

## The IAM console

- **The pages AWS draws for features the emulator does not implement are absent.**
  Access Analyzer (resource analysis, unused access, analyzer settings), the policy
  simulator, root access management, temporary delegation requests and multi-account
  access borrow DNS and organisations the emulator has no operations for. The IAM
  sidebar offers Dashboard, Roles, Policies, IAM users, IAM user groups, Identity
  providers, Server certificates, Account settings and the Credential report — every
  one a real read.

- **Every advertised IAM operation the console covers has a window or tab.** Roles,
  policies, groups, identity providers, instance profiles, users, permission
  boundaries, service-specific credentials, server certificates, tags, policy
  versions and the password policy are drawn as controls, not only listed; the
  emulator's login-profile operations stay on the wire (see below).

- **Alias sign-in URLs stop at a query parameter.** The dashboard links IAM users to
  `/login?account=<alias>`, and the form opens on the IAM step with the account filled
  in. `https://<alias>.emuplane.<domain>/login` needs wildcard DNS/TLS and a Host lookup
  the deployment does not do yet, so it is tracked as issue #285 rather than advertised.

- **MFA is Emuplane's own TOTP check, with no recovery path.** Enrolling a device
  stores its base32 secret on the principal in the accounts table, and signing in
  stops at a six-digit code before the session is minted. **One device per
  principal**: enrolling again replaces the stored secret rather than adding a
  second. Root MFA and IAM-user MFA are administered from the IAM dashboard and the
  user window's MFA tab, which asks for two consecutive codes when enrolling. The
  emulator's virtual MFA device operations run behind those console controls; its
  login profile and `ResyncMFADevice` are left to the wire and CLI. A pending
  challenge lives in memory only, so a
  control restart mid-sign-in asks for the password again. A lost authenticator has
  no recovery code — remove the device from a signed-in session, or clear
  `mfa_enabled`, `mfa_serial` and `mfa_secret` from the account row with the
  deployment's own tools.

- **The emulator's login profile and virtual MFA device resync are CLI-only.**
  Emuplane's console sign-in profile and MFA are the console's controls; enabling
  or disabling MFA creates, enables, deactivates and deletes the emulator's virtual
  MFA device for that principal behind the scenes, while the emulator's
  `GetLoginProfile`/`CreateLoginProfile`/`UpdateLoginProfile`/`DeleteLoginProfile`
  operations and `ResyncMFADevice` remain reachable over the wire and AWS CLI only.

- **Root MFA lives in the control store.** The emulator has no root IAM user to
  attach a device to, so the root's device and secret are kept on the account record
  and enforced by Emuplane's sign-in; the dashboard's *Add MFA* / *Remove MFA*
  controls manage that device.

- **The sign-in URL uses the emulator's IAM alias.** It is not Emuplane's account
  name, so an account can show one alias in the top bar and a different one in
  this link. Editing or deleting it changes only the emulator's record.

- **A user created outside Emuplane has no console password.** The IAM users page
  lists every IAM user the emulator holds; one made by Terraform or the CLI has no
  console record, so *Set password* does not apply and the row says so. Deleting it
  from the page still clears its keys, policies and groups first.

- **A console-created user carries the emulator's admin policy.** Creating a user
  pairs `CreateUser` with an inline `ministack-admin` policy (`Allow *`), the same
  pairing the console has always used when it issues a key. Narrowing a user's
  permissions is done from the user window's Permissions tab.

- **Console sign-in and the emulator's login profile are separate.** The Sign-in
  profile tab's console controls (enable/disable login, password, reset flag,
  email) are Emuplane's; the emulator's own `CreateLoginProfile` / `GetLoginProfile`
  / `UpdateLoginProfile` / `DeleteLoginProfile` operations stay on the wire and AWS
  CLI, with no console section.

## The S3 console

- **S3 on Windows is still under development.** The console is exercised on Linux;
  several S3 controls are unpolished on Windows and will change, so a page that
  looks wrong there is a report to make, not a behaviour to rely on.
- **Uploads take one file at a time, up to 200 MiB.** A file of 8 MiB or less is
  a single request; above that it is a multipart upload in 5 MiB parts, and one
  request body over 25 MiB is refused with `413`.
- **No S3 Metrics, Storage Lens or directory buckets** — the emulator has no
  backend for them, so there is no page to show.
- **`WriteGetObjectResponse` is not a console action.** It is the Lambda runtime's
  callback, and needs an in-flight Object Lambda request's route token.
- **Versioning can be suspended, never disabled.** That is S3's rule, not this
  console's: the card says *Suspended* because that is the state S3 reports.
- **Bucket ABAC is not shown at all.** The endpoint answers no ABAC status
  (`GetBucketAbac`/`PutBucketAbac` do not exist in its S3 router) and evaluates
  `aws:ResourceTag/…` conditions directly, so there is nothing to read and nothing
  to turn on. The console draws no panel rather than a card that explains its own
  uselessness; the control returns as a switch on the Properties tab once the
  endpoint answers an ABAC status.
- **The object ACL dialog acts on one version at a time.** `GetObjectAcl` and
  `PutObjectAcl` accept a `versionId`, and the dialog offers the key's older
  versions beside *Current version*. It does not show every grant on every version
  at once, and a delete marker's own ACL is not reachable.
- **Accelerate, request payment and bucket location have no page.** All three
  answer on the endpoint (measured on the lab), but none would change anything a
  user can see: there is no accelerated endpoint to point at, request payment
  bills nobody in an emulator, and the region is already read from `HeadBucket`.
- **The Versions card lists the subtree, not one level.** `ListObjectVersions` is
  asked with the folder's prefix and no delimiter, so every version beneath the
  folder is listed; the Objects tab beside it still shows one level at a time.
- **An Object Lambda configuration that declares a DTD is refused.** The control
  parses that document with `defusedxml`, which rejects a `<!DOCTYPE` or an
  `<!ENTITY` instead of expanding it, and the console says *the configuration is
  not XML*. S3 Control's own documents never carry a DTD.
- **An incomplete upload can be aborted here, not completed.** Completing it is the
  job of the client that opened it and holds the part list it will send; the console
  shows the parts S3 lists and offers only the abort.
- Coverage is the [S3 coverage](s3-coverage.md) page: an operation that is not
  listed there is not claimed. Nine operations the console drives are absent from
  the emulator's advertised S3 row although it answers them —
  `ListMultipartUploads`, `ListParts`, `GetObjectAcl`, `PutObjectAcl`, the three
  website operations and the two ownership-controls operations — so they are named
  on that page instead of as rows, and `tests/control/test_api.py` pins each
  against the emulator.

## The DynamoDB console

- Item forms take a **flat JSON object**: strings, numbers and booleans become `S`,
  `N` and `BOOL`. Sets, maps, lists and binary values are written over the wire only;
  batch-get keys and transaction items use DynamoDB's typed JSON.
- Explore items offers a table or index selector, a projection expression, a filter
  expression with attribute values/names JSON, a limit and the next-page cursor. The
  form's Query key inputs match the key attributes with equality; a sort-key condition
  or a full key-condition expression is available through the console action's
  optional expression fields, not the form.
- An update writes with `SET` only — an attribute left out of the form is not removed —
  and there is no `REMOVE`, `ADD` or `DELETE` clause.
- **Unsupported AWS DynamoDB surfaces are not drawn:** DAX clusters, zero-ETL
  integrations (OpenSearch, Redshift, S3), bulk put items, reserved capacity, CloudTrail
  data events, auto-scaling activities, TTL preview and backup copy have no emulator
  operations, so the console omits them rather than showing dead controls.
- **Monitor reads CloudWatch Metrics through `/api/exec`** (`list-metrics`,
  `get-metric-data`, `get-metric-statistics` and `describe-alarms`). When the monitoring
  catalogue is unavailable or publishes no metrics, the tab shows an honest empty state
  and still drives the DynamoDB Contributor Insights controls.
- **The ElastiCache integration view reads the cache clusters** when the control plane
  offers ElastiCache actions; the emulator has no DynamoDB cache-integration operation
  (`DescribeServiceIntegration`/`UpdateServiceIntegration`), so there is no attach or
  detach control and the page says so.
- **Imports and exports are local emulation.** Export writes a manifest description and
  import reads DYNAMODB_JSON or CSV from the emulator's S3 store; ION imports fail with
  the emulator's message, and the importer runs in the background, so a freshly listed
  import shows `IN_PROGRESS` before it becomes `COMPLETED` or `FAILED`.
- **A restore and a GSI or vector-index build are brief transitions.** The emulator
  reports `CREATING`/`UPDATING` for a few seconds; the page reads the state it answers
  rather than holding the request open.
- **A scan is one page.** The page offers *Retrieve next page* while the emulator returns
  a `LastEvaluatedKey`; the form's `Limit` is passed through as it is.

## The CloudFront console

- **Distributions are enabled, disabled, commented and deleted, not created.** A full distribution needs the request-shaped `CreateDistribution` call with origins, behaviors and certificates; the console lists, reads and updates the lifecycle only. Creating, editing the full configuration or associating a WAF ACL is over the wire.
- **Origin request, response headers and cache policies can be created, edited and deleted.** The Policies page lists the managed and custom policies of all three kinds and shows each policy's configuration. AWS-managed policies are immutable and the console's Edit and Delete stay disabled for them, as the emulator refuses the change. The list-distributions-by-policy calls stay wire-only.
- **A response headers policy is edited by name and description in the console.** Its CORS, security, custom and remove-header settings are preserved on an update and stay editable through the API; a create from the console starts with no headers configuration.
- **CloudFront Functions: list, describe, read code and publish.** Creating, updating and deleting a function is wire-only. The emulator implements no `TestFunction`, so the console offers no test action and a client cannot call one either.
- **Invalidations take paths, one per line.** Cache-tag invalidations are not modelled by the emulator; paths are the only selection method.
- **Viewer-certificate fields are read-only.** Distributions using the default CloudFront certificate are pinned to TLSv1 by CloudFront, so the page shows the certificate and minimum protocol version without editing them.
- **A response headers policy can read back empty custom/remove header blocks.** The emulator answers `CustomHeadersConfig` and `RemoveHeadersConfig` even when they were not requested (tracked as #633); the console treats an empty block as no headers and does not assert the empty blocks.
- **Monitoring subscriptions, WAF association, public keys and key groups, VPC origins and SaaS Manager multi-tenant distributions are wire-only in this slice.**

## The ElastiCache console


- **Restore from backup is disabled.** The emulator cannot restore a cache cluster,
  replication group or serverless cache from a snapshot, so the Create cache wizard
  offers *New cache* only and shows *Restore from backup* disabled. A serverless
  `CreateServerlessCache` with `SnapshotArnsToRestore` is refused, and a serverless
  delete with `FinalSnapshotName` is refused; the console omits both.
- **Serverless snapshots are not implemented.** There are no serverless snapshot
  operations in the emulator and the wizard does not offer to create or restore one.
- **DynamoDB caching is omitted.** The emulator has no DynamoDB caching integration
  fields or behaviour, so the console does not show the integration toggle.
- **Detailed monitoring is disabled.** The emulator exposes no monitoring
  configuration on a cache, so the wizard shows standard monitoring only.
- **Connectivity uses existing EC2 subnets by ID.** The console has no VPC or subnet
  browser for ElastiCache: the form takes comma-separated subnet IDs that must exist
  in EC2 and share one VPC, because the emulator resolves them against EC2 when the
  subnet group is created.
- **The default parameter group and the built-in `default` user are protected.**
  Deleting a default parameter group or the built-in user is refused by the emulator
  and the refusal is shown in the console; Redis user groups still need the `default`
  user as a member.

## The Route 53 console

- **Hosted zones are account-scoped, not regional.** Route 53 is global in AWS and
  the emulator keys its zones by account, so the zone list is the same whichever
  region the top bar names. A private zone carries its VPCs from
  `CreateHostedZone`; the details tab shows them read-only.
- **Records are managed with simple and common routing policies.** The editor writes
  simple records plus weighted, latency, failover, multivalue, geolocation and
  CIDR-based routing; `GeoProximityLocation` and a record's health-check binding are
  preserved on edit and reachable through the `change-resource-record-sets` action's
  `RecordSetJson` field over the wire.
- **Health checks are wire-only.** `CreateHealthCheck`, `GetHealthCheck`,
  `UpdateHealthCheck`, `DeleteHealthCheck` and `ListHealthChecks` are implemented by
  the emulator but have no console page, so the console offers no health-check
  picker on a record.
- **Private-zone VPC associations and lookup by name are wire-only.**
  `AssociateVPCWithHostedZone`, `DisassociateVPCFromHostedZone`,
  `ListHostedZonesByVPC` and `ListHostedZonesByName` are not console actions; the
  console lists every zone with `ListHostedZones`.
- **The emulator's NS and SOA defaults are ordinary records.** The console lists and
  can delete them; a zone holding anything other than its default NS and SOA records
  refuses `DeleteHostedZone` with `HostedZoneNotEmpty`, and the page shows the
  refusal.
- **A change reports the emulator's `PENDING` then `INSYNC`.** `GetChange` flips a
  change to `INSYNC` on the first read after submission, so the page's **Check
  status** button shows that transition rather than polling a background timer.

## The ACM console

- **Certificates are records with a synthetic PEM.** `RequestCertificate` answers a
  placeholder certificate and marks every domain validation `SUCCESS` on DNS at
  creation; nothing is issued by a CA, and ACME and Private CA are not modelled, so
  the console offers neither.
- **The list describes each certificate to show type and expiry.** `ListCertificates`
  returns only the ARN, domain and status; the page calls `DescribeCertificate` per
  row for type, key algorithm and `NotAfter`.
- **ResendValidationEmail sends no mail and RenewCertificate is a no-op.** The
  console records the resend request and keeps the certificate `ISSUED` on renew.
- **An imported certificate is not re-keyed or renewed.** Import stores the PEM body,
  chain and private key (never returned by `GetCertificate`); the emulator refuses
  `UpdateCertificateOptions` on an imported certificate, so those controls are not
  offered.
- **`Export` cannot be changed after request.** `UpdateCertificateOptions` edits only
  `CertificateTransparencyLoggingPreference`; the emulator refuses an `Export` change,
  so the page offers only the logging preference.

## MFA delete

MFA delete is implemented and enforced at the gateway: it is set and read through
`PutBucketVersioning` / `GetBucketVersioning`, and a successful set is persisted on
the bucket's claim. The console uses the same calls as any client.

- **The code is not verified.** The guard asks for the `x-amz-mfa` header, not for a
  valid one — there is no enrolled root device.
- **It is enforced at the gateway only**, so a client that reaches the emulator
  directly is not guarded (see above).
- **A version delete or a versioning change needs the header; a bucket delete is
  refused outright** until the flag is off. That is stricter than AWS, which does not
  name `DeleteBucket` under MFA delete — deliberate, so the flag cannot be sidestepped
  by deleting the bucket.
- **It guards versions, not keys.** A plain `DeleteObject` still succeeds and
  writes a delete marker, exactly as S3 behaves.
- **The console signs as the signed-in principal**, so a restricted IAM user meets the
  same rules as a client; the guard itself only checks for the header.

## Sign-in

- **An email address is at most 254 characters, with one `@` and a dotted domain.**
  The console refuses anything longer, or without exactly one `@`, a local part and
  two or more non-empty labels on the domain, and answers `400` — the same answer
  for an address that does not look right and for one that is simply too long.
- **Signing in with MFA asks for a six-digit code after the password.**
  `/api/auth/mfa` verifies the TOTP code against the enrolled secret, allowing one
  30-second step either side for clock skew. The pending sign-in lives in memory
  for five minutes, so a control restart or an expired challenge asks for the
  password again. Enrolment and removal are on the IAM dashboard and the IAM user's
  MFA tab; there is no recovery code. The MFA delete guard still checks for
  `x-amz-mfa`'s presence rather than its code (see [MFA delete](#mfa-delete)).
- **Password reset takes an email address only.** The form needs no account type:
  an address belongs to one principal deployment-wide, so a link resolves to that
  root or IAM user unambiguously. The link is mailed to that address, so an IAM user
  created without one has no self-service reset, and an administrator mints the link
  instead.

- **A root password reset reopens a suspended account.** Resetting the root of a
  closed account cancels its scheduled deletion and returns it to `active`; an IAM
  user's reset never reopens the account.

## The emulator

- **Only MiniStack is tested**, currently pinned to `1.5.47-full`. The
  [supported window](compatibility.md) names every release that is tested; an
  older release is deprecated and a newer one is unproven, not broken. The backend
  profile table keeps `generic` and `ministack`; other emulators are unverified
  placeholders, not supported targets.
- **The emulator is a local lab.** Nothing here is a substitute for a real AWS
  account, and no credential leaves the host.
- **TLS verification to the emulator is off by default.** MiniStack's certificate is
  self-signed, so `EP_BACKEND_TLS_VERIFY` defaults to `off`; set it to `on` when the
  emulator serves a trusted certificate. In the Helm chart the same flag is
  `global.backend.ssl.verify`.
- **The store is the emulator's PVC and nothing else.** Accounts, tables, buckets and
  objects live under `/var/lib/ministack/state` and `/var/lib/ministack/s3`. An upgrade
  or a pod restart saves and reloads them, but the PVC is namespace-scoped: moving the
  emulator to a new namespace, or deleting the namespace or its PVC, starts an empty
  store with no migration.

### Operations MiniStack does not implement

Checked against its S3 dispatcher, not against its README. These have no handler:
most fall through to a plain bucket or object request, and the console therefore
has no page for them. They come back as console features the day the endpoint
answers them.

| Area | Missing |
| --- | --- |
| Bucket analytics, inventory, metrics, Intelligent-Tiering | the `…Configuration` family (`?analytics`, `?inventory`, `?metrics`, `?intelligent-tiering`) |
| Bucket policy status | `GetBucketPolicyStatus` (`?policyStatus`) |
| Bucket ABAC | `GetBucketAbac` / `PutBucketAbac` (`?abac`) |
| S3 Metadata | `Create`/`Get`/`DeleteBucketMetadataTableConfiguration` (`?metadataTable`) |
| S3 Express directory buckets | `CreateSession`, `ListDirectoryBuckets`, `RenameObject` |
| Object selection | `SelectObjectContent` (`?select`) |
| BitTorrent | `GetObjectTorrent` (`?torrent`) |
| Per-object encryption update | `UpdateObjectEncryption` (object-level `?encryption`) |
| S3 Control Batch Operations | `/v20180820/jobs` |
| S3 Storage Lens | no API surface at all |
| **MFA delete** | accepted on `PutBucketVersioning` and dropped — no read, no enforcement; Emuplane keeps it (see above) |

Everything else the console shows is answered by the emulator, including
`RestoreObject`, object attributes, object annotations, legal hold and retention,
replication, notifications, logging, website, accelerate, request payment,
ownership controls, access points, Multi-Region access points and Object Lambda.

**A missing operation rarely says so.** Only `SelectObjectContent` answers a clean
refusal (`405 MethodNotAllowed`). Every other unknown subresource **falls through
to the default operation**: a bucket GET is answered as a plain listing (`200`,
a `ListBucketResult`), and an object GET as the object's own bytes (`200`). So a
`200` is not evidence a feature exists — read the document, never the status. That
fall-through is why `?abac` and `?policyStatus` cannot be probed by asking once:
the console shows no panel for them because there is no document to read.

### Services that need a container

Some advertised operations are records that work without Docker, and some need a
container to mean anything. The coverage pages name which is which; this is the
list to check before wondering why a cluster is empty.

| Service | Works without Docker | Needs Docker |
| --- | --- | --- |
| EKS | every advertised operation: a cluster settles `ACTIVE` and its control plane answers | the k3s API server — rootless Podman does not give one (see [EKS on rootless Podman](#eks-on-rootless-podman)) |
| DocumentDB | every advertised operation: clusters and instances are records | the MongoDB container behind a cluster's endpoint |
| Managed Service for Apache Flink | every advertised operation, including start/stop status transitions | a Flink job actually running |
| Bedrock Agent | every advertised operation; ingestion reads the S3 source for real | nothing: agents, flows, prompts and ingestion are control-plane records |
| RDS Data API | `ExecuteStatement`, answered by the in-memory SQL stub | a database container for `BatchExecuteStatement` and the three transaction operations, which bind a real connection |
| ECS Task Metadata V4 | every route, once a token is registered | nothing for the routes themselves; the token comes from a task that is running |
| ECS Container Credentials | the one route | nothing: the emulator answers it for any container UUID and does not validate the token |

### How the container-facing routes are tested

`GET /v4/<token>` is only addressable with a token a running task received in
`ECS_CONTAINER_METADATA_URI_V4`, and a test process is never inside that container.
The suite registers the token through the emulator's own
`ecs_metadata.register_container` with the payloads `services/ecs.py` builds, then
calls the route over HTTP; on a lab the token belongs to the emulator's process, so
those tests skip there. `GET /v2/credentials/<uuid>` needs no token at all: the
emulator serves the task-role document for any UUID, so the test reads it and
asserts its shape.

`PostToConnection`, `GetConnection` and `DeleteConnection` are exercised against a
real upgraded socket on a lab only (`test_apigateway_ws_operations.py`): the
in-process stand-in is plain HTTP, so a connection id cannot exist there.

### EKS on rootless Podman

`CreateCluster` starts a real `rancher/k3s` container and the cluster settles
`ACTIVE`. Two things then stand between that container and an API server. First,
k3s wants the `cpuset` controller, which a rootless session does not delegate to
user units by default: it exits with `failed to find cpuset cgroup (v2)` and the
cluster stays a control-plane record. [Running Podman](../deployment/podman.md#eks-needs-the-cpuset-controller)
has the drop-in that delegates it. After that the in-container kubelet still needs
`KubeletInUserNamespace`, a nested overlay snapshotter and a `kubepods` cgroup it
can own, so no API server comes up and the returned kubeconfig is not expected to
work; a rootful Docker daemon has none of these constraints.

An exec against a container the emulator started fails as well when the
Docker-compatible API is Podman's: it creates containers with `oom_score_adj=200`,
and an exec session cannot lower that without `CAP_SYS_RESOURCE` in the initial
user namespace, so `crun` refuses. EKS reads the cluster certificate through such
an exec, which is why `certificateAuthority.data` can come back empty while the
cluster is genuinely running.

### EKS and the container-backed services on Kubernetes

MiniStack starts those containers through a Docker API. A pod has none, so with neither
`dind.enabled` nor a node Podman socket the five services stay control-plane records.
`dind.enabled=true` puts a privileged `docker:dind` sidecar in the emulator pod; that pod
must live in a namespace that admits `privileged`
(`pod-security.kubernetes.io/enforce=privileged`), which is why the shipped deployment
gives MiniStack its own `ministack` namespace and keeps the control plane at
`baseline`. The emulated EKS API server listens on a port MiniStack assigns at
`CreateCluster`, so the pod needs a headless Service for another pod to reach it; a laptop
needs `kubectl port-forward`. `dind.persistence.enabled` keeps `/var/lib/docker` across a
restart, but Docker comes back with the nested containers stopped — treat a surviving
cluster as unproven until a `DescribeCluster` and a `kubectl get nodes` say otherwise.

With `networkPolicy.enabled`, the bundled policies are namespace-scoped and admit only
port 4566 from the gateway and the bootstrap Job. A split deployment
(the control in `emuplane`, the emulator in `ministack`) needs a
`namespaceSelector` on both sides, and an EKS client needs the dynamic port admitted as
well; leave the policies off or extend them with those two rules.

### Bedrock Agent versions have no create route

MiniStack serves `ListAgentVersions`, `GetAgentVersion` and
`DeleteAgentVersion`, but nothing in its dispatcher creates a version record —
`PrepareAgent` promotes the draft and leaves `AgentVersion` at `DRAFT`. The three
operations are therefore exercised against a record seeded from the module's own
state store, and they only appear in a lab after a state restore. They are not
counted as blocked on the coverage page because each handler is genuinely tested;
the missing half is the emulator's create path.

### How the emulator decides an S3 authorisation

Measured against a two-account lab; the cells are
re-run by `tests/control/test_bucket_policies.py`.

- **Cross-account access is granted to the account ARN, not the user ARN.** A bucket
  policy whose `Principal` names `arn:aws:iam::<other>:user/x` is not matched;
  naming `arn:aws:iam::<other>:root` is.
- **Cross-account needs both sides:** the bucket policy *and* the caller's identity
  policy must allow. In the owner's account either one is enough — but a statement
  naming only the account delegates to identity policies, while one naming the user
  does not.
- **An explicit `Deny` wins**, in either policy, including over a same-account
  identity `Allow`.

## Addressing

One public host serves three namespaces: `/console` is the console, `/api` is the control
API, and every other path belongs to the emulator. Those names are therefore reserved —
a bucket called `api`, `console`, `health`, `readyz` or `v2` could never be reached, and
**the console's create page refuses them**. `v2` is the registry's prefix. The reservation
is enforced in the console and documented here; the emulator itself would still accept
the name from a client that creates buckets over the wire.

S3 buckets are region-scoped: `ListBuckets` answers per region, and a request
signed for the wrong region gets the `301` AWS returns.

Use **path-style** S3 addressing (`s3_use_path_style = true` in Terraform).
Virtual-hosted requests are parsed best-effort; presigned SigV4 credentials in the
query string are honoured.

### The account label in an S3 Control host

ECR is path-addressed because Emuplane defines the registry protocol:
`<host>/<account>/<region>/<repository>`. S3 Control is not ours to address. The AWS
SDK builds `https://{account-id}.<host>/v20180820/...` even when the endpoint is
overridden — its endpoint rules prepend the account to whatever host you configured,
and the Terraform provider has no path-style switch for S3 Control (`s3_use_path_style`
is the S3 client's). A one-host deployment therefore routes a wildcard host alongside the
bare one, and the certificate carries a `*.<host>` SAN. Terraform is unchanged: the
endpoint stays the bare host, and the account label is added by the client. A bucket-tag
read (`S3 Control/ListTagsForResource`) is the first call that exercises the wildcard
host.
