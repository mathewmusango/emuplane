---
sidebar_position: 4
title: Limits
---

What this control plane does not do, by area. Every entry was measured. The
counterpart page is [Beyond the emulator](../concepts/extensions.md): what Emuplane
adds on top of the emulator.

## The gateway

- **Request and response bodies are buffered** — no streaming. Fine for state files
  and API payloads, not multi-gigabyte object transfers.
- **Service URLs returned by the emulator are rewritten to the gateway's address.**
  SQS `QueueUrl`/`QueueUrls`, ECR `repositoryUri`/`proxyEndpoint`/`downloadUrl`,
  API Gateway v2 `apiEndpoint`, Lambda `FunctionUrl`, AppSync `uris.GRAPHQL`,
  OpenSearch Serverless `collectionEndpoint`/`dashboardEndpoint` and ALB `DNSName`
  name the gateway's path forms when a response passes through the gateway; a client
  reaching the emulator directly still sees the emulator's own endpoints. The
  gateway's URLs follow one pattern, `/_emuplane/<service>/…` ([Service URLs](service-urls.md)).
  CloudFront
  `DomainName` is the distribution's identity and stays unchanged; the console shows
  the gateway's `/_emuplane/cloudfront/<label>/` viewer URL beside it.
- **Public data-plane requests pass the gateway without a management-plane signature.**
  The emulator's own IAM, authorizer or API-key rules decide them: API Gateway
  execute-api, Lambda Function URLs, AppSync GraphQL, ALB listeners, CloudFront
  viewers, OpenSearch Serverless collections and their host names are forwarded
  unsigned. Anonymous management API calls are still refused.
- **WebSocket upgrades are not proxied.** AppSync Realtime, API Gateway WebSocket
  APIs, IoT and ALB WebSocket listeners need a socket upgrade the gateway does not
  tunnel; their HTTPS paths remain reachable.
- **CloudFront and OpenSearch Serverless have no emulator path form**, so the gateway
  maps `/_emuplane/cloudfront/<label>/…` to `<label>.cloudfront.net` and
  `/_emuplane/aoss/<collection>/<region>/…` to the collection's host. S3 virtual-hosted
  addressing (`bucket.<gateway host>`) is not parsed; use path-style, as below.
- **A 12-digit account-id access key is the account's root marker, not a verified
  credential.** With `EP_GATEWAY_AUTH=on` (the compose and Helm default) the gateway
  verifies SigV4 and refuses it with `InvalidAccessKeyId`; only issued `AKIA…` keys and
  gateway-issued STS sessions authenticate. With `EP_GATEWAY_AUTH=off` the gateway
  forwards the marker as the account's root, and MiniStack accepts it with any secret.
  The control's own tokens authenticate the console, not AWS.
- **An anonymous `ListBuckets` is refused** with `403 AccessDenied`: `ListBuckets` is
  account-scoped, so the emulator's bucket-scoped anonymous gate never sees it.
- **Temporary STS credentials are remembered by the gateway process that issued them.** The
  `ASIA…` key, secret and session token are cached from the STS response so the next
  signature verifies at the gateway; a request through another gateway replica, or after
  that process restarts, is refused as an unknown key until a new session is issued.
  Unsigned `AssumeRoleWithWebIdentity` and `AssumeRoleWithSAML` pass straight to the emulator,
  whose trust policy decides them.
- **Anything the gateway enforces, it enforces only there** — tenancy, region
  enablement and MFA delete are not enforced for a client reaching the emulator
  directly. The shipped composition publishes no emulator port for that reason; a lab
  that publishes `4566` reopens the hole.
- **A CloudFront response-headers policy reads back without its empty header blocks
  only through the gateway.** MiniStack writes `CustomHeadersConfig` and
  `RemoveHeadersConfig` with `Quantity` 0 even when the policy sets neither, so the
  gateway omits them to match AWS; a client that reaches the emulator directly still
  sees the empty blocks.
- **ECR image size is computed from manifests.** The emulator's `imageSizeInBytes` is
  the manifest document's own length, so the control sums config and layer sizes. A
  layer the registry already holds writes `"size": 0`; a docker-format push writes
  zeros for every layer. The repository is read as a whole, and a layer nothing sizes
  is shown as `—`. `EP_IMAGE_SIZE_CACHE_SECONDS` caches the answer; off by default.
- **ECR scanning is a setting, not a service.** The emulator stores
  `imageScanningConfiguration.scanOnPush` and implements neither `StartImageScan` nor
  `DescribeImageScanFindings`, and carries no scan status, so the page shows the
  setting only.
- **The registry credential is an authentication step, not a control.** Docker and
  Podman send the Basic password `aws ecr get-login-password` issues, which is one
  constant for every account — enough to tell a logged-in client from an anonymous
  one, not one account from another. The tenant is the first path segment. Per-account
  registry tokens are not implemented.
- **The registry address is Emuplane's, not AWS's.** AWS names the tenant and region
  in the hostname (`<account>.dkr.ecr.<region>.amazonaws.com/<repo>`); Emuplane puts
  them in the path: `<gateway host>/<account>/<region>/<repository>`. A `repositoryUri`
  returned through the gateway is rewritten to that form; a value copied from an
  emulator reached directly still names AWS and is not answered.
- **A registry path naming no account is refused**, so a client cannot push to
  `/v2/<repo>` into the default account.
- **The request inspector holds the last 500 requests in memory only.** It is the
  gateway's own record: emulator internal calls and clients bypassing the gateway are
  absent, a restart starts empty, and a request appears when it finishes. Header
  values, query values and bodies are never kept — only names and sizes. A signed-in
  session sees its own account's traffic; only the deployment's bearer token sees
  every account. In the split deployment the console reads the gateway's record over
  the internal `/_emuplane/traffic` route, authenticated with the deployment's
  control token; each gateway replica keeps its own 500, so a scaled gateway
  shows whichever replica answered the console.

## Metrics

- **Metrics are process-local and unauthenticated by default.** Each web and gateway replica
  counts only the requests it served; a restart starts the counters at zero. Every HTTP
  role (the web, gateway and all-in-one images) serves the Prometheus text view at
  `/metrics` and carries no credential, account id, path or body; the bootstrap image runs
  no server. The name `metrics` is reserved like `api` and `console`. Metrics are for infra
  admins: the pods answer only `/metrics`, the chart never routes it through the Gateway or
  Ingress, and auth is opt-in (`EP_METRICS_TOKEN` or `EP_METRICS_TOKEN_FILE` requires a Bearer
  or Basic token).
- **Metrics, logs and traces are emitted; traces are beta and carry no emulator spans.** The OTLP
  exporters speak OTLP/HTTP JSON only and do nothing unless an endpoint is set. Metrics push
  every `OTEL_METRIC_EXPORT_INTERVAL`; logs stay one JSON line on stdout (set
  `EP_LOG_STDOUT=off` to suppress stdout while OTLP export continues) and also batch to
  `/v1/logs`; traces export server spans for console and gateway requests, a client span
  for the call the gateway and the control make to the emulator (W3C `traceparent` is
  parsed and carried across the console-to-gateway call and to the emulator), and one span
  for the bootstrap Job's provisioning run, which flushes before the job exits. A span
  names a method, path, status, service, account, region and operation — never a header,
  cookie or access key. The console's browser spans are off unless
  `EP_OTEL_BROWSER_ENDPOINT` names an OTLP/HTTP traces endpoint, which the console reads
  from `/api/meta`; the browser then posts one span per control API call through that
  endpoint, so a collector that answers the console's origin is required. Queues are
  bounded, drops are silent and export failures never block a request. Sampling follows
  `OTEL_TRACES_SAMPLER`/`OTEL_TRACES_SAMPLER_ARG` (default `parentbased_always_on`). No
  collector is shipped; a collector outside the pod needs an egress rule from
  `networkPolicy`.
- **Health probes and the metrics scrape are not counted,** nor is the split console's
  internal `/_emuplane/traffic` read.
- **Server diagnostics follow a stdout gate and a debug level.** `EP_LOG_STDOUT=off`
  silences the server's stdout lines; `EP_DEBUG=true` or `EP_LOG_LEVEL=debug` adds verbose
  debug events.

## The console menu

- **Only a service with an official mark and a page behind it is offered.** The
  emulator answers far more than the twenty-three menu entries; everything else is
  reachable over the wire only. The [coverage pages](index.md) record what
  each service answers.
- **A generic service page's resource table is read-only.** Dedicated action controls
  belong to S3 (and S3 Tables/S3 Files), IAM, ECR, DynamoDB, Lambda, CloudWatch,
  ElastiCache, ACM, KMS, CloudFront, API Gateway, Route 53,
  Secrets Manager, EC2 and VPC; other services' catalogue entries are reachable
  through `/api/exec` only.
- **The ECR page covers private repositories and their images** — repositories,
  images, policies, tags, scan on push and the registry. The docker client's push,
  pull and layer upload are over the wire only, and so is the public registry.

## CloudShell

The terminal runs a PTY in the console pod as the container user with a minimal environment and no service secrets. Sessions are process-local (a second console replica needs a new session), end after one hour or 15 idle minutes, and are capped at two per sign-in and sixteen per process; a new session ends that sign-in's oldest one, so a closed tab never blocks the next. The STS credentials are not renewed, so the session ends when they expire. The session survives navigating to other console pages while the browser stays open and is shown in the footer or opened as a panel from the footer on any page; it is not shared between browser tabs or restored after a reload or a console restart, and each session starts in a fresh temporary directory that is removed when it ends. File upload and download are limited to plain file names in that home directory and 64 MB per file. The `web` image carries the AWS CLI, `curl`, `bash` and `jq`; the `gateway` and `bootstrap` images do not. A new tab opened on `/console/shell/full` starts its own session rather than sharing the panel's.

## The EC2 and VPC consoles

- **VPC is the EC2 API's network surface under its own menu.** The VPC dashboard
  and its pages (VPCs, subnets, route tables, gateways, network ACLs, security
  groups, elastic IPs, endpoints, prefix lists, flow logs, VPN gateways, Transit
  Gateways and Verified Access) run the `ec2` operations; the console keeps the
  coverage page under [EC2](ec2-coverage.md). VPC encryption control, Block public
  access and console experiments are not emulated, so the Settings page lists the
  Zones only.
- **Instances are metadata-only by default.** A launch records the instance, its
  tags and its configuration, and `DescribeInstances` reads it back; only
  `RegisterImage` with a container image location starts a real container (a real
  Docker box) behind the instance. The console's Launch instance form sends the AMI,
  instance type, key pair, subnet, security groups, IAM instance profile, user data
  and tags the emulator accepts; termination protection, EBS optimisation and other
  launch-only fields stay on the wire. The emulator's `RunInstances` does not create
  a network interface, so the console creates and attaches a primary network interface
  for an instance it launches; a client launching directly gets no interface of its own.
- **Network interfaces are guarded by the console.** The emulator's
  `DetachNetworkInterface` accepts any attachment, including an instance's primary or
  only interface and one attached to a running instance, and does not stop an attached
  interface being attached elsewhere. The Network interfaces page disables detach for a
  primary, only or running-instance interface and disables attach and delete for an
  attached one; a client calling the API directly can still bypass those checks.
- **Connect opens a standalone page, and the browser shell needs a guest.** The
  console's Connect button opens a new tab outside the console shell with the instance's
  connection details and an SSH command. For an instance backed by a container (an AMI
  registered with a container image reference), the page also offers a browser shell over
  SSM Run Command (`send-command` / `get-command-invocation`), one command per invocation.
  Metadata-only instances have no guest OS, SSH daemon or serial console, so the page says
  so. Instance public and private addresses are placeholders and are not routed or
  reachable from outside the deployment.
- **Network interfaces belong to the launch, not to the emulator.** `RunInstances` in
  MiniStack records the instance without an interface. The console creates and attaches a
  primary interface for instances it launches, and fills in a missing primary interface when
  an instance detail page is opened; an instance created directly through the API still has
  none until one is created and attached.
- **Destructive confirmations require typed wording.** Delete, terminate, deregister and
  detach confirmations in the EC2/VPC pages require typing `delete` or `confirm` in the
  confirmation box before the action button enables.
- **A new VPC provisions its defaults.** `CreateVpc` creates the default route table,
  network ACL and security group, which the VPC page shows and the route-table and
  network-ACL pages act on. `CreateVpc` does not create a subnet; add one from the
  Subnets page.
- **A new account starts with the emulator's default VPC.** On the first EC2 call
  for an account and Region the emulator creates a default VPC (`172.31.0.0/16`),
  its three default subnets, default security group, default network ACL, main
  route table and an attached internet gateway. Its main route table carries only
  the local route; Emuplane adds the `0.0.0.0/0` internet gateway route when the
  account is created (see [Extensions](../concepts/extensions.md)).
- **Internet gateways: one per VPC is a console rule.** The emulator refuses to
  attach one internet gateway to two VPCs (`Resource.AlreadyAssociated`) but does
  not refuse a second internet gateway on the same VPC; AWS allows one. The
  Internet gateways page prechecks the VPC's existing gateway and names it.
- **Elastic IP addresses are placeholders.** `AllocateAddress` mints an AWS-shaped
  `52.x` address; nothing routes it and no traffic reaches it from outside the lab.
  Allocation, association, release and tags work as API objects only.
- **Flow logs are records, not delivery.** `CreateFlowLogs` stores an `ACTIVE`
  flow log record and never delivers entries to CloudWatch Logs or S3; the page
  shows the record's details and says so.
- **Some CIDR and IP fields are stored as sent.** The emulator validates a VPC
  CIDR block's format (`InvalidParameterValue`) and a subnet range outside the VPC
  (`InvalidSubnet.Range`), but `CreateSubnet` treats a malformed CIDR as inside the
  VPC and accepts it; route destinations, network ACL CIDR blocks,
  customer-gateway IP addresses and prefix-list entries are also accepted
  unvalidated. The console validates the fields it owns.
- **VPN connections and prefix lists are records.** Gateways, customer gateways,
  VPN connections with their static routes, and prefix lists are created, listed,
  changed where the API allows and deleted; no tunnel is established and no route is
  evaluated. AWS's `ModifyVpnConnection` is not routed by the emulator, so the
  console edits a connection's routes rather than its tunnel options.
- **EC2 and VPC calls are not authorised against IAM policies.** The emulator
  evaluates no IAM policy for EC2 and VPC operations: a call signed for the
  account succeeds whatever the principal's policies say.
- **Delete prechecks are the console's.** Before deleting a VPC, subnet, internet
  gateway, egress-only internet gateway, route table, network ACL, security group,
  DHCP option set or Transit Gateway the console reads its dependants and names
  them (subnets, non-default security groups, attached gateways, network
  interfaces, VPC endpoints, peering connections, NAT gateways, associations,
  Transit Gateway attachments). Verified Access instances, trust providers and
  groups are prechecked the same way against endpoints and attachments. The
  emulator's own delete checks are narrower (subnets, non-default security groups
  and an attached internet gateway for a VPC; Verified Access instances, trust
  providers and groups enforce their attachments server-side).
- **Spot requests and capacity reservations are read-only.** The emulator implements
  `DescribeSpotInstanceRequests` and `DescribeCapacityReservations` without their
  create or cancel counterparts, so the pages list what exists and say so in an alert
  at the top. The emulator implements `CreateFleet` and `DescribeFleets` without a
  delete or cancel action, so the Fleets page is hidden for now to avoid leaving
  records the console cannot clean up; `CreateFleet` remains reachable over the API.
- **Verified Access and Transit Gateways are control plane only.** Verified Access
  stores instances, trust providers, groups, endpoints, policies and logging
  configuration, but evaluates no access and parses no Cedar policy; Transit Gateway
  attachments, route tables, associations, propagations and routes are records with
  no data plane. Transit Gateway and `AssociateVpcCidrBlock` require emulator 1.5.44
  or later.
- **Two advertised EC2 operations are unrouted.** `DescribeInstanceMaintenanceOptions`
  and `DescribeInstanceAutoRecoveryAttribute` appear in the emulator's README but its
  dispatcher answers `InvalidAction`; they are marked blocked in the
  [EC2 coverage](ec2-coverage.md). `DescribeInstanceTopology`, `DescribeVpcClassicLink`
  and `DescribeVpcClassicLinkDnsSupport` are not console actions.
- **The console parses Query/XML in the browser.** `/api/exec` returns the emulator's
  XML verbatim, so each page parses the document into its tables and forms. A refusal
  is shown as an error alert rather than an empty table.

## The API Gateway console

- **The API list carries v2 HTTP and WebSocket APIs and v1 REST APIs.** A v2 API
  has Routes, Authorization, Integrations, CORS, Stages, Deployments and Tags tabs;
  a v1 REST API has Resources, Authorization, Stages, Deployments and Tags. The
  metrics stack's HTTP API shows its routes, each integration's Lambda function and
  the invoke URL for every stage.
- **Invoke URLs are the gateway's path forms.** A v2 or v1 stage's URL is
  `<gateway>/_emuplane/execute-api/<apiId>/<stage>` (the `$default` stage without the
  trailing stage), which the gateway forwards to the emulator's execute-api path.
- **Authorizers are read-only.** The Authorization tab lists v2 JWT/REQUEST and v1
  TOKEN/REQUEST authorizers and the routes or methods that use them; create, update
  and delete authorizers are over the wire.
- **v2 route responses, integration responses, custom domain names, API mappings
  and the `@connections` trio are over the wire only.** The response collections
  belong to WebSocket APIs, and a connection id needs a real upgraded socket.
- **v1 API keys, usage plans, client certificates, custom domain names, base path
  mappings, models, request validators, documentation parts and OpenAPI
  import/export are over the wire only.** The REST API page covers APIs, resources,
  methods and responses, integrations and responses, deployments, stages, tags and
  authorizers.
- **CORS is a v2 API-level configuration on the page.** The CORS tab reads
  `corsConfiguration`, writes it through `UpdateApi` and clears it with
  `DeleteCorsConfiguration`. A v1 REST API's CORS is assembled from its OPTIONS
  method, method response and MOCK integration through the Resources tab.
- **VPC links, AgentCore targets, API portals and documentation portals are not
  offered**; MiniStack implements none of them.

## The Lambda console

- **Code is replaced from a zip or image, not edited in a browser editor.** Update
  code takes a zip upload (base64 to `UpdateFunctionCode`) or an image URI; there is
  no source editor or Deploy/Test toolbar.
- **Publishing a layer takes a zip file.** The page reads the file as base64 and
  posts `PublishLayerVersion`; the emulator validates the archive.
- **Code signing attaches an existing configuration ARN.** The emulator implements
  `GetFunctionCodeSigningConfig`, `PutFunctionCodeSigningConfig` and
  `DeleteFunctionCodeSigningConfig`, but no Create/List configuration lifecycle, so
  there is no configuration catalogue. Runtime-management configuration is not
  implemented.
- **Monitor reads CloudWatch Metrics through `/api/exec`** (`list-metrics`,
  `get-metric-data`) and shows an empty state when the service does not answer.
  CloudWatch Logs is linked; X-Ray service map, Lambda Insights and Application
  Signals are not modelled and stay empty. CloudTrail data events are not covered.
- **RDS database connections, file systems and state machines are empty states.**
  The emulator does not model RDS Proxy database connections, does not mount EFS or
  S3 files (it round-trips `FileSystemConfigs` only), and has no Lambda-to-Step-
  Functions orchestration view.
- **Throttle is absent:** the emulator has no throttle API.
- **Durable executions are on the Monitor tab.** `ListDurableExecutionsByFunction`,
  `GetDurableExecution`, `GetDurableExecutionState`, `GetDurableExecutionHistory`,
  `CheckpointDurableExecution`, `StopDurableExecution` and the three callbacks are
  exposed. A read does not return the current checkpoint token, so state and
  checkpoint forms take the token the invocation or checkpoint returned.
- **Function URLs are shown at the gateway's path.** A returned `FunctionUrl` is
  rewritten to `<gateway>/_emuplane/lambda-url/<urlId>/`, which forwards to the function.
- **A response-stream invoke shows the framed stream** as one `PayloadChunk` followed
  by `InvokeComplete`, not progressively.

## The CloudWatch console

- **One service entry, with submenus.** Overview, Logs (log groups, Logs Insights, log
  delivery) and Metrics (all metrics, alarms, dashboards) sit under CloudWatch; the
  former `/logs` and `/monitoring` URLs still open the same pages.
- **The event view is a bounded read.** A stream opens on the **Log events** page:
  `GetLogEvents` (or `FilterLogEvents` with a pattern, filtered to the stream) reads
  one page in the chosen window (1m, 5m, 30m, 1h, 12h, Custom or all retained),
  ordered newest or oldest first; Refresh reads again and **Start tailing** polls
  every 3 seconds. `StartLiveTail`, which holds a connection open, is over the wire
  only.
- **A log group carries a retention setting.** Create log group sends
  `CreateLogGroup` and then `PutRetentionPolicy` for the chosen fixed value; the
  Actions menu applies a retention to the selected groups and a row's Retention menu
  sets or clears one with `DeleteRetentionPolicy`. The menu offers AWS's fixed
  retention values; the emulator stores any number it is given.
- **A log group's class and deletion protection are set at create.**
  `CreateLogGroup` takes `logGroupClass` and `deletionProtectionEnabled`, and
  `DescribeLogGroups` reads both back. The emulator has no
  `PutLogGroupDeletionProtection`, so the console does not offer editing either after
  a group exists.
- **The Actions menu lists every AWS action and greys the ones the emulator does not
  answer.** Delete, retention and the create wizards for metric and subscription
  filters act on the selected groups; deletion-protection edit, data protection,
  syslog, contributor insights, anomaly detection and S3 export stay visible but
  disabled. A metric filter wizard sends `PutMetricFilter` with the filter name,
  pattern, metric namespace/name/value, optional default value and unit, and the
  `@aws.account` / `@aws.region` dimensions.
- **A stream is created by its writer or from the console.** A log group's Log streams
  tab selects streams and deletes them, and **Create log stream** sends
  `CreateLogStream`; a writer still creates streams too.
- **Logs Insights answers the emulator's CWLI subset.** `fields`, chained `filter`,
  `sort @timestamp` and `limit`; `stop-query` marks a query cancelled after the
  emulator has already completed it synchronously.
- **The console tags by resource ARN.** The legacy log-group tag API
  (`TagLogGroup`, `UntagLogGroup`, `ListTagsLogGroup`) is over the wire only.
- **Delivery is control-plane only.** Destinations, delivery sources, delivery
  destinations, deliveries and resource policies are stored records; the emulator
  does not ship records to the destination.
- **Log anomalies are not offered.** The emulator does not implement the CloudWatch
  Logs anomaly-detector operations, so the Log anomalies entry is hidden from the
  Logs menu and the Anomaly detection tab from a log group; `/cloudwatch/log-anomalies`
  keeps the AWS table (Inspect, Anomaly, Priority, Log pattern, Anomaly log trend,
  Last/First detection time, Accurate?), the greyed **Create alarm** and **Actions**
  (Suppress/Unsuppress anomaly) controls and a **Create anomaly detector** button,
  and `/cloudwatch/log-anomalies/create` and
  `/cloudwatch/log-groups/:name/anomaly-detection/configuration` the configuration
  page, where **Activate anomaly detection** is disabled with the notice.
- **Transformers are not offered.** The emulator does not implement `PutTransformer`,
  `GetTransformer`, `DeleteTransformer` or `TestTransformer`, so the log group's
  Transformer tab and the Setup › Settings entry are hidden and
  `/cloudwatch/log-groups/:name/transformer`, `/cloudwatch/settings/logs/transformer-policies`
  and `/cloudwatch/settings/logs/transformer-create` show the AWS fields and
  processors (Grok
  and the other parsers, the string and JSON mutate processors, the transformation
  preview with **Load sample log**) with **Save** and **Test transformer** disabled
  and the notice.
- **Log Analytics is a Logs Insights front end.** The **Log Analytics** page runs
  `StartQuery`/`GetQueryResults`/`StopQuery` with the emulator's CWLI subset; its
  welcome-banner **Open playground**, **Saved queries**, **Schedules and alarms**,
  **Query History**, **Add stats to visualize**, **Analyze patterns**, **+ Top N** and
  **What's included** cards say the feature is not available in this emulator, and
  **Opt out (Logs Insights)** opens the Logs Insights page. The Data protection tab is
  hidden; `/cloudwatch/log-groups/:name/data-protection` keeps managed identifiers,
  custom identifiers and audit destinations (Details/Syntax) with **Activate data
  protection** disabled because `PutDataProtectionPolicy` is not implemented. The
  Contributor Insights and Field indexes tabs are hidden for the same reason.
- **CloudWatch RUM is not offered.** The emulator does not advertise the `rum`
  service, so no application-monitor page is in the menu.
- **Metric math is not offered.** The emulator answers a `GetMetricData` query with
  `Expression` with `InternalError`/`Unsupported`, so the console builds metric-stat
  queries only. Classic metrics greys **Add math**, **Graph with SQL** and **Graph
  search**; its **Browse** tab lists namespaces, drills into a namespace's metrics
  and graphs the checked selection through `GetMetricData` with the chosen Statistic
  and Period; **Graphed metrics**, **Options** and **Source** describe the graph and
  **Automatic dashboard** stays disabled.
- **Metrics Insights, Explorer, Streams and Query Studio are not offered.** The
  emulator does not implement Metrics Insights, the metric explorer, metric streams
  or PromQL/SQL metric queries, so the **Multi source query** tab and the
  **Query Studio**, **Explorer** and **Streams** entries are hidden. Their pages keep
  the AWS fields and sample queries with the notice and greyed run/Create controls:
  `/cloudwatch/explorer` (templates, fields and template chart cards),
  `/cloudwatch/streams` and `/cloudwatch/streams/create` (destination cards, resource
  roles, output format, metric selection, recommended statistics and stream name)
  and `/cloudwatch/query-studio`.
- **A dashboard renders the views its body names.** Metric widgets render as a line
  chart by default, bars for `view: "bar"`, a pie chart for `view: "pie"`, a number
  for `view: "singleValue"`, a gauge for `view: "gauge"` (with optional `max`), a
  table for `view: "table"`, and text widgets render their markdown/text; each
  metric query carries its `label`, `stat` and `period` into `GetMetricData`.
- **Switching roles is not offered.** The console session cannot assume an IAM role,
  so the account menu hides **Switch Role**; `/switch-role` still answers at its URL
  with the AWS form (Account ID, IAM role name, display name and display color with a
  colour swatch) and the notice, and the form's **Switch Role** stays disabled.
- **A CloudWatch dashboard is a page, not a pop-up.** Dashboards on
  `/cloudwatch/dashboards` open at `/cloudwatch/dashboards/:name` with time presets,
  a **Custom** absolute range, an **Auto-refresh** interval (off, 10s, 30s, 1m, 5m),
  Refresh, and the visual widget editor behind **Edit dashboard** and **Add widget**;
  the `/monitoring/dashboards` surface keeps its view modal.
- **A dashboard widget is one of the views the console draws.** The widget editor
  writes `metrics` queries, `view`, `title` and `width`; metric math, `expression`
  widgets, annotations, alarms on a widget, widget height and positioning are not
  offered by the editor, and a body that carries them still renders through its JSON.
- **Metrics, alarms, composite alarms and dashboards are held in memory** by the
  emulator (or its persistence snapshot), and an alarm is evaluated only against
  points already published to its metric.
- **A publish form sends one datum.** Batch publishes stay over the wire.
- **Tags apply to an alarm's ARN.** There is no tag surface for a dashboard or metric.
- **A dashboard body is JSON, not a widget editor.** `PutDashboard` stores the body
  and validates nothing, so the console edits JSON text.
- **Alarm actions are stored; SNS actions fire, other action types are not
  executed.** There is no alarm-action editor on composite alarms beyond the create
  form.

## The account page

- **The Account menu entry opens the same page as AWS Organizations' "This AWS account".**
  The two AWS services show the same account, so the console keeps one page for it:
  account details, the organization, display settings, primary and alternate contacts,
  regions and the session.
- **The editable name, contact block and colour are Emuplane's record.** The
  emulator returns fixed values with no write path, so `aws account
  get-account-information` still shows MiniStack's stub (`MiniStack Local Account`,
  `1 Localhost Lane`); the console reads Emuplane's own row.
- **Closing an account is Emuplane's action, and it nukes.** `POST /api/account/close`
  deletes the account, its IAM users, its principals, its sessions, its pending
  sign-in steps and its bucket-name claims at once (sign-in stops, the session is
  gone). The emulator's Account service advertises no `CloseAccount`, so there is no
  emulated equivalent — and nothing here is recoverable. What the emulator holds
  under the deleted account ID stays in the emulator and is unreachable: an account
  ID is random and never reissued. **Only the root may close it**, plus an IAM user
  whose policy names `account:CloseAccount` (directly or through a group; a `*`
  policy does not count).
- **A platform administrator can still suspend an account** with
  `POST /api/accounts/<id>/disabled` instead, and re-enable it the same way (which
  also reopens a suspended account). `EP_ACCOUNT_CLOSE_DAYS` (60 by default) now
  only sets the deletion date an account an earlier release suspended waits out.
- **The display name, email and password have no console page.** They are set at
  sign-up; changing them is `POST /api/profile`.
- **Three AWS Account cards are absent:** IAM user and role access to Billing,
  Reserved instance marketplace settings, and Account contract information have no
  emulator operation.

## The IAM console

- **Pages for unimplemented features are absent:** Access Analyzer, the policy
  simulator, root access management, temporary delegation requests and multi-account
  access. The sidebar offers Dashboard, Roles, Policies, IAM users, IAM user groups,
  Identity providers, Server certificates, Account settings and the Credential report
  — all real reads.
- **Every advertised IAM operation the console covers has a window or tab.** Roles,
  policies, groups, identity providers, instance profiles, users, permission
  boundaries, service-specific credentials, server certificates, tags, policy
  versions and the password policy are controls, not only lists.
- **Alias sign-in URLs stop at a query parameter.** The dashboard links to
  `/login?account=<alias>`. `https://<alias>.emuplane.<domain>/login` needs wildcard
  DNS/TLS and a Host lookup the deployment does not do (issue #285).
- **MFA is Emuplane's own TOTP check, with no recovery path.** Enrolling stores a
  base32 secret on the principal; sign-in stops at a six-digit code before the
  session is minted. **One device per principal**; enrolling again replaces it, and a
  fresh enrolment clears the previous unfinished device. Root
  MFA and IAM-user MFA are administered from the IAM dashboard and the user window's
  MFA tab (two consecutive codes when enrolling). A pending challenge lives in the
  control store for five minutes, shared across web replicas and surviving a control
  restart. A lost authenticator has no
  recovery code — remove the device from a signed-in session, or clear
  `mfa_enabled`, `mfa_serial` and `mfa_secret` on the account row. The account is
  the boundary: any signed-in principal in it can manage that account's users'
  MFA, and a device assigned to another user answers `403`, as does another
  account. An unassigned device left behind by an interrupted enrolment can be
  removed with `DELETE /api/mfa?serial=<arn>`.
- **The emulator's login profile and `ResyncMFADevice` are CLI-only.** Enabling or
  disabling MFA manages the emulator's virtual MFA device behind the console
  controls; `GetLoginProfile`/`CreateLoginProfile`/`UpdateLoginProfile`/
  `DeleteLoginProfile` and `ResyncMFADevice` stay on the wire and AWS CLI.
- **Root MFA lives in the control store.** The emulator has no root IAM user, so the
  root's device and secret sit on the account record and are enforced by Emuplane's
  sign-in; the dashboard's Add/Remove MFA controls manage it.
- **The sign-in URL uses the emulator's IAM alias**, not Emuplane's account name, so
  the top bar and the sign-in link can differ. Editing or deleting it changes only
  the emulator's record.
- **A user created outside Emuplane has no console password.** One created by
  Terraform or the CLI has no console record, so *Set password* does not apply.
  Deleting it from the page still clears its keys, policies and groups first.
- **A console-created user carries the emulator's admin policy.** Creating a user
  pairs `CreateUser` with inline `ministack-admin` (`Allow *`). Narrow it from the
  user window's Permissions tab.
- **Console sign-in and the emulator's login profile are separate.** The Sign-in
  profile tab edits Emuplane's; the emulator's own `CreateLoginProfile` etc. stay on
  the wire and AWS CLI.

## The S3 console

- **S3 on Windows is still under development.** The console is exercised on Linux;
  controls may be unpolished there.
- **Uploads take one file at a time, up to 200 MiB.** A file of 8 MiB or less is one
  request; above that a multipart upload in 5 MiB parts. One request body over 25 MiB
  is refused with `413`.
- **No S3 Metrics, Storage Lens or directory buckets** — no emulator backend, so no
  page.
- **`WriteGetObjectResponse` is not a console action** — it needs an in-flight Object
  Lambda request's route token.
- **Versioning can be suspended, never disabled** — S3's own rule.
- **Bucket ABAC is not shown.** The endpoint answers no ABAC status
  (`GetBucketAbac`/`PutBucketAbac` do not exist) and evaluates `aws:ResourceTag/…`
  conditions directly. The switch returns when the endpoint answers an ABAC status.
- **The object ACL dialog acts on one version at a time.** It offers older versions
  beside *Current version*; a delete marker's own ACL is not reachable.
- **Accelerate, request payment and bucket location have no page.** They answer on
  the endpoint but would show nothing actionable: no accelerated endpoint exists,
  request payment bills nobody, and the region is already read from `HeadBucket`.
- **The Versions card lists the subtree, not one level.** `ListObjectVersions` uses
  the folder's prefix and no delimiter; the Objects tab still shows one level.
- **An Object Lambda configuration with a DTD is refused.** The control parses it
  with `defusedxml`, which rejects `<!DOCTYPE` or `<!ENTITY`; the console says *the
  configuration is not XML*. S3 Control's own documents never carry a DTD.
- **An incomplete upload can be aborted here, not completed.** The client that opened
  it holds the part list it will send; the console offers only the abort.
- **Coverage is the [S3 coverage](s3-coverage.md) page.** Nine operations the console
  drives are absent from the emulator's advertised S3 row although it answers them —
  `ListMultipartUploads`, `ListParts`, `GetObjectAcl`, `PutObjectAcl`, the three
  website operations and the two ownership-controls operations — so they are named
  there instead of as rows.
- **A table bucket is listed among the general-purpose buckets.** MiniStack creates a
  backing S3 bucket under the table bucket's name, so `ListBuckets` — the console's
  *General purpose buckets* and `aws s3 ls` — returns it; AWS keeps table buckets in a
  separate namespace and never lists them there. **S3 › Table Buckets**
  (`ListTableBuckets`) is the table-bucket inventory; the backing bucket is what the
  emulator uses for the table's data-plane writes.

## The DynamoDB console

- **Item forms take a flat JSON object**: strings, numbers and booleans become `S`,
  `N` and `BOOL`. Sets, maps, lists and binary values are wire-only; batch-get keys
  and transaction items use DynamoDB's typed JSON.
- **Explore items** offers a table or index selector, projection expression, filter
  expression with attribute values/names JSON, a limit and next-page cursor. The
  form's Query keys match with equality; a sort-key condition or full key-condition
  expression is available in the console action's optional expression fields.
- **An update writes `SET` only** — an omitted attribute is not removed; there is no
  `REMOVE`, `ADD` or `DELETE` clause.
- **Unsupported surfaces are not drawn:** DAX clusters, zero-ETL integrations
  (OpenSearch, Redshift, S3), bulk put items, reserved capacity, CloudTrail data
  events, auto-scaling activities, TTL preview and backup copy have no emulator
  operations.
- **Monitor reads CloudWatch Metrics through `/api/exec`** (`list-metrics`,
  `get-metric-data`, `get-metric-statistics`, `describe-alarms`); with no metrics it
  shows an empty state and still drives Contributor Insights.
- **The ElastiCache integration view reads cache clusters** when ElastiCache actions
  exist; the emulator has no cache-integration operation
  (`DescribeServiceIntegration`/`UpdateServiceIntegration`), so there is no attach.
- **Imports and exports are local emulation.** Export writes a manifest description;
  import reads `DYNAMODB_JSON` or CSV from the emulator's S3 store; ION fails with the
  emulator's message; imports run in the background (`IN_PROGRESS` → `COMPLETED` or
  `FAILED`).
- **A restore and a GSI or vector-index build are brief transitions.** The page reads
  the state the emulator answers.
- **A scan is one page.** *Retrieve next page* appears while `LastEvaluatedKey` is
  returned; `Limit` is passed through.

## The CloudFront console

- **Distributions are enabled, disabled, commented and deleted, not created.** A full distribution needs the request-shaped `CreateDistribution` call with origins, behaviors and certificates; the console lists, reads and updates the lifecycle only. Creating, editing the full configuration or associating a WAF ACL is over the wire.
- **Origin request, response headers and cache policies can be created, edited and deleted.** The Policies page lists the managed and custom policies of all three kinds and shows each policy's configuration. AWS-managed policies are immutable and the console's Edit and Delete stay disabled for them, as the emulator refuses the change. The list-distributions-by-policy calls stay wire-only.
- **A response headers policy is edited by name and description in the console.** Its CORS, security, custom and remove-header settings are preserved on an update and stay editable through the API; a create from the console starts with no headers configuration.
- **CloudFront Functions: list, describe, read code and publish.** Creating, updating and deleting a function is wire-only. The emulator implements no `TestFunction`, so the console offers no test action and a client cannot call one either.
- **Invalidations take paths, one per line.** Cache-tag invalidations are not modelled by the emulator; paths are the only selection method.
- **Viewer-certificate fields are read-only.** Distributions using the default CloudFront certificate are pinned to TLSv1 by CloudFront, so the page shows the certificate and minimum protocol version without editing them.
- **A response headers policy reads back with its header blocks as saved.** The gateway omits the present-but-empty `CustomHeadersConfig` and `RemoveHeadersConfig` blocks the emulator writes, so the console shows only the headers that were set; a client that reaches the emulator directly still sees the empty blocks.
- **The distribution's viewer URL goes through the gateway.** The returned
  `DomainName` stays the distribution's identity; the page shows its gateway path
  form `<gateway>/_emuplane/cloudfront/<label>/` beside it.
- **Monitoring subscriptions, WAF association, public keys and key groups, VPC origins and SaaS Manager multi-tenant distributions are wire-only in this slice.**

## The ElastiCache console


- **Restore from backup is disabled.** The emulator cannot restore a cache cluster,
  replication group or serverless cache from a snapshot; serverless
  `SnapshotArnsToRestore` and delete with `FinalSnapshotName` are refused, so the
  console omits both.
- **Serverless snapshots are not implemented.**
- **DynamoDB caching is omitted** — no emulator fields or behaviour.
- **Detailed monitoring is disabled** — no monitoring configuration exposed.
- **Connectivity uses existing EC2 subnets by ID.** The form takes comma-separated
  subnet IDs that must exist in EC2 and share one VPC.
- **The default parameter group and built-in `default` user are protected.**
  Deleting either is refused; Redis user groups still need the `default` user.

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

## The Secrets Manager console

- **Managed external secrets are not available.** They need a third-party partner
  integration the emulator does not provide; the wizard shows the partner cards and
  refuses the step.
- **The RDS, DocumentDB and Redshift secret types store credentials without a
  database attachment.** The console exposes no database inventory to select from,
  so the wizard stores the `username` and `password` JSON and leaves rotation to a
  Lambda ARN on the secret's page.
- **The key/value `Base64` type stores the whole secret as `SecretBinary`.** The
  key/value JSON is encoded as a binary secret rather than a string when any row is
  marked Base64.

- **Replication needs a second enabled Region.** A Region the account does not have
  enabled is refused; stop replication from the replica's own Region to leave it a
  standalone secret.

## The KMS console

- **Customer and AWS managed keys are one list filtered by `KeyManager`.** The
  list calls `ListKeys` then `DescribeKey` per row for key type, key spec and key
  usage, and `ListAliases` for the aliases column. The AWS managed keys page
  describes `alias/aws/s3` first, because MiniStack creates that lazy key on
  first use; it is the only AWS managed key the emulator models. The page still
  lists AWS's six managed-key aliases (aws/s3, aws/rds, aws/lambda, aws/ebs,
  aws/dynamodb, aws/backup) and shows the five the emulator has no key for as
  **Not available**.
- **Key policies are authoritative JSON, and the default view is derived from
  them.** The default view reads administrators, users, other accounts and the
  key-deletion flag out of the statement principals and actions; editing saves
  the JSON through `PutKeyPolicy`. `ListKeyPolicies` supplies the policy names.
- **Imported key material is wrapped by the client.** The Import key material
  dialog calls `GetParametersForImport` for the wrapping public key and token,
  then `ImportKeyMaterial` with the base64 encrypted material the operator pastes
  in. `DeleteImportedKeyMaterial` returns the key to `PendingImport`.
- **On-demand rotation is disabled.** MiniStack implements `EnableKeyRotation`,
  `DisableKeyRotation` and `GetKeyRotationStatus`, but not `RotateKeyOnDemand`, so
  the page shows the automatic rotation settings and a disabled Rotate now
  button.
- **Custom key stores and shared keys are empty states.** MiniStack implements
  neither the custom key store operations nor AWS RAM resource shares, so the AWS
  CloudHSM and External key store pages and Keys shared with me report that the
  emulator does not model them.
- **Origins and key specs are the emulator's subset.** KMS-key and External
  origins are offered; CloudHSM and external key store origins, and the
  post-quantum ML-DSA/ML-KEM key specs, are not supported by MiniStack and are not
  offered. Rotation is not available for HMAC keys.
- **Grants are stored, listed and removable, not evaluated.** The Grants tab
  creates, lists, revokes and retires grants; the emulator records them without
  evaluating them for authorization.

## The CloudFormation console

- **Stacks deploy in the background, and the page follows the status.** `CreateStack`,
  `UpdateStack`, `DeleteStack` and `RollbackStack` answer before the deploy settles;
  the stack page re-reads the stack and its tabs while the status ends
  `_IN_PROGRESS`.
- **Create stack is a four-step wizard, and a step holds Next until its own fields are
  filled in.** An uploaded template file is read in the console: its text becomes
  `TemplateBody`, so the emulator never sees an S3 object for it. `Sync from Git` is not
  offered — the emulator has no Git-sync operations.
- **A `TemplateURL` is read path-style.** The emulator parses `/bucket/key` from the
  URL's path and reads the object from this account's S3; the host is ignored, and a
  virtual-hosted URL (the bucket in the host name) is refused as `Invalid TemplateURL`.
- **The Stacks list comes from `ListStacks` and a stack's detail from `DescribeStacks`.**
  The list shows each summary; description, outputs, parameters and tags are read on
  the stack page.
- **There is no `ListStackSets` operation, so Stack sets asks for a name and suggests
  the sets it can find.** A stack set is the one an `AWS::CloudFormation::StackSet`
  resource deployed; the page scans the account's stacks for that resource type and
  offers the names as you type, then reads the set and its instances by that name.
  `ListStackInstances` filters by account and Region only — the emulator refuses
  `Filters.*`.
- **The change set form creates `UPDATE` or `CREATE` sets.** A set with no changes ends
  `FAILED` and cannot be executed; only an `AVAILABLE` set offers Execute. `IMPORT`
  change sets and resource imports are wire-only.
- **Update stack edits parameters and tags as well as the template.** The modal opens
  with the stack's current parameters and tags filled in; `UsePreviousTemplate`
  re-sends the stored template, a changed value is a `Parameters` member and a tag is a
  `Tags` member. Removing every tag sends an empty `Tags` list, which clears them;
  omitting tags leaves them. An update that changes nothing is refused with
  `No updates are to be performed.`
- **Rollback stack is a stack operation, not a change-set action.** It is refused
  unless the stack is in `CREATE_FAILED` or `UPDATE_FAILED`.
- **Drift detection needs a settled stack.** It is refused while a stack is in any
  other status; a resource type that does not support drift is refused by
  `DetectStackResourceDrift` and is absent from the drift list.
- **The Stacks list shows Stack name, Status, Created time and Description.**
  `ListStacks` returns summaries, so the description is the template's
  `TemplateDescription`; drift status and the last update time live on the stack page.
  MiniStack 1.6.2 sends no `TemplateDescription` in a summary, so the Description column
  stays empty there while the stack page reads the description from `DescribeStacks`.
  `Filter status` groups the summaries in the console (Active, Failed, Rolled back, In
  progress, Deleted) and sends no `StackStatusFilter`; `View nested` hides the stacks
  that carry a `ParentId`.
- **The areas the emulator has no operations for stay hidden.** Stack refactors, IaC
  generator, Hooks (overview, invocation summary, controls), Registry (public and
  activated extensions, publisher) and Spotlight are absent from the sidebar and keep
  their page behind its URL with the AWS columns and a notice; they return when an
  emulator release implements the operations.
- **Template studio reads a body, a URL, or a deployed stack.** `ValidateTemplate` and
  `GetTemplateSummary` report the parameters, resource types, capabilities and
  declared transforms the emulator computes; SAM templates need the full emulator
  image.

## The AWS Organizations console

- **An account starts with no organization.** The emulator implements no
  `CreateOrganization` or `DeleteOrganization` and initialises its
  single-master-account organization on the first Organizations call, so the console
  keeps the record itself: **Create an organization** calls `DescribeOrganization`
  and records the organization on the account (`POST /api/organizations`), and
  **Delete organization** clears that record (`POST /api/organizations/leave`) so the
  account is standalone again. The emulator's own organization record is left in
  place and is unreachable once the account creates a new one. Until the record
  exists the Organizations pages stop at the landing page, and nothing in the
  console calls Organizations.
- **Invitations is shown only while the account has no organization.** The emulator
  implements no handshake operation (`ListHandshakesForAccount`,
  `ListHandshakesForOrganization`, `AcceptHandshake`, `DeclineHandshake`), so the
  page carries AWS's empty state and a note naming what is missing; a member
  account's menu leaves the entry out, as AWS's does.
- **Rename and Remove from organization stay greyed.** MiniStack has no
  `UpdateOrganizationalUnit` or `RemoveAccountFromOrganization`; the Actions menu
  items are disabled, and the page says why.
- **Close account on the AWS accounts page is Emuplane's, over the emulator's
  `CloseAccount`.** It acts on the selected member accounts only (never an
  organizational unit, never the management account): the emulator's `CloseAccount`
  marks each `SUSPENDED`, then Emuplane removes it from the organization
  (`POST /api/organizations/accounts/close`) — the account disappears from the tree
  and the list and cannot be closed again. The emulator has no
  `RemoveAccountFromOrganization`, so its own account record stays; nothing is
  recoverable. Closing *this* account, from the page header, is the account-page
  action above and deletes the account itself.
- **A policy type must be enabled before a policy of that type can be attached.**
  `SERVICE_CONTROL_POLICY` is always enabled on the root; every other type is enabled
  and disabled from its policy type page, and `AttachPolicy` refuses a policy whose
  type the root has disabled.
- **The emulator does not evaluate policies.** Service control, resource control,
  backup, tag and the rest are records this console creates, attaches, lists, tags and
  deletes; nothing enforces them on the wire.
- **A tree node's Actions cover the whole selection.** Create new targets the selected
  root or organizational unit (or the root when nothing is selected); Move acts on the
  selected accounts, reading each one's current parent with `ListParents`; Export
  account list writes the CSV from the account list the page already loaded.

## MFA delete

MFA delete is enforced at the gateway: set and read through `PutBucketVersioning` /
`GetBucketVersioning`, and a successful set is persisted on the bucket's claim. The
console uses the same calls as a client.

- **The code is not verified.** The guard checks for the `x-amz-mfa` header, not a
  valid one — there is no enrolled root device.
- **Enforced at the gateway only**, so a client reaching the emulator directly is not
  guarded (see above).
- **A version delete or versioning change needs the header; a bucket delete is
  refused outright** until the flag is off — stricter than AWS, so the flag cannot be
  sidestepped by deleting the bucket.
- **It guards versions, not keys.** A plain `DeleteObject` still succeeds and writes
  a delete marker, as S3 does.
- **The console signs as the signed-in principal**, so a restricted IAM user meets
  the same rules.

## Sign-in

- **An email address is at most 254 characters, with one `@` and a dotted domain.**
  Anything longer or malformed answers `400`.
- **MFA asks for a six-digit code after the password.** `/api/auth/mfa` verifies TOTP
  within one 30-second step either side. The pending sign-in lives in the control
  store for five minutes, shared across web replicas and surviving a control restart;
  expiry still asks for the password again. Enrolment and removal are on the IAM
  dashboard and the IAM user's MFA tab; there is no recovery code. The MFA delete
  guard checks only for `x-amz-mfa`'s presence.
- **Sessions are store-backed and shared across web replicas.** A web replica reads a
  session it has not seen from the control store and caches it for two seconds, so a
  sign-out on one replica takes effect on another within two seconds.
- **Multi-session pins each tab to its own identity.** Turning multi-session on gives
  the tab a session token in `sessionStorage`; requests send it in
  `X-Emuplane-Session` and the control prefers it over the shared cookie, so switching
  identity in one tab leaves the other tabs where they were. A tab opened before the
  feature is on pins itself on its next load to the identity it shows. Signing out of
  a pinned tab revokes only that tab's session (`/api/auth/logout`).
- **Password reset takes an email address only.** One address belongs to one
  principal deployment-wide, so a link resolves unambiguously. An IAM user without an
  email has no self-service reset; an administrator mints the link.
- **A root password reset reopens a suspended account.** It cancels scheduled
  deletion and returns it to `active`; an IAM-user reset never reopens the account.

## The emulator

- **Only MiniStack is tested**, pinned to `1.6.2-full`. The
  [supported window](compatibility.md) names every tested release; older is
  deprecated, newer is unproven. The backend profile table keeps `generic` and
  `ministack`; other emulators are unverified.
- **The emulator is a local lab.** Nothing here replaces a real AWS account, and no
  credential leaves the host.
- **CodeDeploy resources come from CloudFormation only.** The emulator answers the
  five CodeDeploy reads; an application and its deployment groups are created by
  `AWS::CodeDeploy::Application`, `AWS::CodeDeploy::DeploymentGroup` or a SAM
  `DeploymentPreference`, and a deployment is recorded when an `AWS::Lambda::Alias`
  with a `CodeDeployLambdaAliasUpdate` update policy moves versions. There is no
  create route for an application or a deployment, and traffic hooks are not run.
- **TLS verification to the emulator is off by default.** MiniStack's certificate is
  self-signed, so `EP_BACKEND_TLS_VERIFY` defaults to `off`; set it to `on` for a
  trusted certificate (chart: `global.backend.tls.insecure: false`).
- **The store is the emulator's PVC and nothing else.** Accounts, tables, buckets and
  objects live under `/var/lib/ministack/state` and `/var/lib/ministack/s3`. An
  upgrade or restart saves and reloads them, but the PVC is namespace-scoped: moving
  namespace or deleting the namespace or PVC starts an empty store with no migration.

### Operations MiniStack does not implement

Checked against its S3 dispatcher, not its README. These have no handler; most fall
through to a plain bucket or object request. They come back as console features when
the endpoint answers them.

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
`RestoreObject`, object attributes and annotations, legal hold and retention,
replication, notifications, logging, website, accelerate, request payment,
ownership controls, access points, Multi-Region access points and Object Lambda.

**A missing operation rarely says so.** Only `SelectObjectContent` answers a clean
refusal (`405 MethodNotAllowed`). Every other unknown subresource **falls through to
the default operation**: a bucket GET returns a plain listing (`200`), an object GET
returns the object's bytes (`200`). A `200` is not evidence a feature exists — read
the document, never the status. That is also why `?abac` and `?policyStatus` cannot
be probed by asking once.

### Services that need a container

| Service | Works without Docker | Needs Docker |
| --- | --- | --- |
| EKS | every advertised operation: a cluster settles `ACTIVE` and answers | the k3s API server — rootless Podman does not give one (see [EKS on rootless Podman](#eks-on-rootless-podman)) |
| DocumentDB | every advertised operation: clusters and instances are records | the MongoDB container behind a cluster's endpoint |
| Managed Service for Apache Flink | every advertised operation, including status transitions | a Flink job actually running |
| Bedrock Agent | every advertised operation; ingestion reads the S3 source | nothing: agents, flows, prompts and ingestion are control-plane records |
| RDS Data API | `ExecuteStatement`, answered by the in-memory SQL stub | a database container for `BatchExecuteStatement` and the transaction calls |
| ECS Task Metadata V4 | every route, once a token is registered | nothing for the routes themselves; the token comes from a running task |
| ECS Container Credentials | the one route | nothing: the emulator answers it for any container UUID and does not validate the token |

### How the container-facing routes are tested

`GET /v4/<token>` needs a token a running task received in
`ECS_CONTAINER_METADATA_URI_V4`; the suite registers one through
`ecs_metadata.register_container` and calls the route over HTTP, and skips on a lab
where the token belongs to the emulator's process. `GET /v2/credentials/<uuid>`
needs no token: it answers for any UUID. `PostToConnection`, `GetConnection` and
`DeleteConnection` need a real upgraded socket and are exercised on a lab only.

### EKS on rootless Podman

`CreateCluster` starts a real `rancher/k3s` container and the cluster settles
`ACTIVE`. Two things stand between it and an API server. First, k3s wants the `cpuset`
controller, which rootless users do not delegate by default: it exits with `failed to
find cpuset cgroup (v2)` and the cluster stays a record.
[Running Podman](../deployment/podman.md#eks-needs-the-cpuset-controller) has the
drop-in. Then the in-container kubelet still needs `KubeletInUserNamespace`, a nested
overlay snapshotter and a `kubepods` cgroup it can own, so no API server comes up and
the returned kubeconfig is not expected to work; a rootful Docker daemon has none of
these constraints.

An exec against a container the emulator started fails when the Docker-compatible
API is Podman's: it creates containers with `oom_score_adj=200` and an exec session
cannot lower it without `CAP_SYS_RESOURCE` in the initial user namespace, so `crun`
refuses. EKS reads the cluster certificate through such an exec, so
`certificateAuthority.data` can come back empty while the cluster is running.

### EKS and the container-backed services on Kubernetes

MiniStack starts those containers through a Docker API. A pod has none, so with
neither `dind.enabled` nor a node Podman socket the five services stay records.
`dind.enabled=true` puts a privileged `docker:dind` sidecar in the emulator pod; that
pod must live in a namespace that admits `privileged`
(`pod-security.kubernetes.io/enforce=privileged`), which is why the shipped deployment
puts MiniStack in `ministack` and keeps the control at `baseline`. The emulated EKS
API server listens on a port MiniStack assigns at `CreateCluster`, so another pod needs
the headless Service and a laptop needs `kubectl port-forward`.
`dind.persistence.enabled` keeps `/var/lib/docker` across a restart, but Docker comes
back with nested containers stopped — treat a surviving cluster as unproven until a
`DescribeCluster` and `kubectl get nodes` say otherwise.

With `networkPolicy.enabled`, the bundled policies are namespace-scoped and the control
chart carries no rule for the emulator: the gateway's and bootstrap Job's egress is
DNS only until you add a peer (a `namespaceSelector` on an in-cluster emulator's
namespace, or an `ipBlock` for one elsewhere). The emulator's own policy and its
authentication are what admit the request; an EKS client needs the dynamic port
admitted as well; leave the policies off or extend them.

### The emulator image runs as root

The upstream MiniStack image creates a `ministack` user but starts without a `USER`
instruction, so the emulator container runs as UID 0 and cannot satisfy `runAsNonRoot`.
The control-plane chart's workloads run as 10001; the emulator chart exposes
`ministack.podSecurityContext` and `ministack.containerSecurityContext` for a rootless
image or a `readOnlyRootFilesystem` override (the chart mounts an emptyDir at `/tmp` and
sets `PYTHONDONTWRITEBYTECODE=1` so a read-only root can be opted into).

### Bedrock Agent versions have no create route

MiniStack serves `ListAgentVersions`, `GetAgentVersion` and `DeleteAgentVersion`, but
nothing creates a version record — `PrepareAgent` promotes the draft and leaves
`AgentVersion` at `DRAFT`. The three operations are tested against a seeded record
from the module's own state store, and appear in a lab only after a state restore.

### How the emulator decides an S3 authorisation

Measured against a two-account lab and re-run by
`tests/control/test_bucket_policies.py`:

- **Cross-account access is granted to the account ARN, not the user ARN.** A bucket
  policy naming `arn:aws:iam::<other>:user/x` is not matched; naming
  `arn:aws:iam::<other>:root` is.
- **Cross-account needs both sides:** the bucket policy *and* the caller's identity
  policy must allow. In the owner's account either one is enough — a statement naming
  only the account delegates to identity policies; one naming the user does not.
- **An explicit `Deny` wins**, in either policy, including over a same-account
  identity `Allow`.

## Addressing

One public host serves three namespaces: `/console` is the console, `/api` is the
control API, and every other path belongs to the emulator. Those names are reserved —
a bucket called `api`, `console`, `health`, `readyz`, `v2` or `metrics` could never be reached,
and **the console's create page refuses them**. The reservation is documented here;
the emulator itself would still accept the name from a client over the wire.

S3 buckets are region-scoped: `ListBuckets` answers per region, and a request signed
for the wrong region gets the `301` AWS returns.

Use **path-style** S3 addressing (`s3_use_path_style = true` in Terraform).
Virtual-hosted requests are parsed best-effort; presigned SigV4 credentials in the
query string are honoured.

### The account label in an S3 Control host

ECR is path-addressed because Emuplane defines the registry protocol:
`<host>/<account>/<region>/<repository>`. S3 Control is not ours to address. The AWS
SDK builds `https://{account-id}.<host>/v20180820/...` even with an endpoint override
— its rules prepend the account to the host — and the Terraform provider has no
path-style switch for S3 Control (`s3_use_path_style` is the S3 client's). A one-host
deployment routes a wildcard host alongside the bare one, and the certificate carries
a `*.<host>` SAN. Terraform stays unchanged: the endpoint is the bare host, and the
client adds the account label. A bucket-tag read
(`S3 Control/ListTagsForResource`) is the first call that exercises the wildcard host.
