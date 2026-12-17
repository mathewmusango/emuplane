---
sidebar_position: 2
title: The console, page by page
---

The console is the reason Emuplane exists: every claim it makes is backed by a
read the console can actually perform. A page that cannot read something says so
instead of showing an empty table.

<Figure
  src="/img/console/console-home.png"
  alt="The console home page: recently visited services, the welcome panel, usage and the two endpoints"
  caption="Home: the account's work — recently visited services, the welcome panel, usage and the two endpoints."
/>

## The frame

The bar across the top stays fixed while the page scrolls below it, so the region, search and account menu are always in reach. `Alt+S` focuses the service search.

| Part | What it does |
| --- | --- |
| **Region menu** (top bar) | Sets the region every page acts in, and follows into the URL, so a page you can see is a page you can bookmark. |
| **Navigation** | Services down the side, and only those with a page behind them: S3 and its sub-pages (including S3 Tables and S3 Files), IAM's, ECR's, DynamoDB's, Lambda's, CloudWatch Logs', CloudWatch Metrics' and ElastiCache's own console sections, and the resource list every other service opens. Every entry has an icon, so **Collapse navigation** turns the sidebar into an icon rail that keeps every service one click away; the collapsed state follows you between pages. A name with nothing behind it is not offered. The request inspector has no entry; its page is `/console/traffic`. |
| **Account menu** | The signed-in account's ID, name, colour and alias, **Icon size** (Small, Medium, Large) for the console's service icons, the **Service documentation** switch, links to Account, Organization (the About page) and Security credentials, multi-session switching, and Sign out. |

**Service documentation** is a preference, not a page feature. The panel at the top of a service's pages points at that service's guide and coverage page; its own dismiss hides it for that service only. The account menu's **Service documentation** switch turns every guide off and on at once, and **All services** and the **Service catalogue** carry the same switch in their header. A guide dismissed on its own page stays dismissed when the global switch is turned back on.

<Figure
  src="/img/console/console-rail.png"
  alt="The console with its navigation collapsed to an icon rail beside the S3 page"
  caption="The navigation rail: collapsing the sidebar keeps every service's icon on screen, and the state follows you between pages."
/>

<Figure
  src="/img/console/account-menu.png"
  alt="The account menu: account details, Icon size Small/Medium/Large and the Service documentation switch"
  caption="The account menu carries the console's own preferences: Icon size and the Service documentation switch."
/>

## The menu is a short list, not an inventory

The emulator answers far more services than the menu shows, and that is deliberate.
An entry is a promise that something is behind it, so two things earn one: an
**official mark**, and a **page** — the generic resource list, or purpose-built
pages of its own. A name that opens a
page which redirects straight back to All services is worse than no name at all, so
the services Emuplane has not built for are reachable over the wire only. The
[coverage pages](../reference/index.md) record what each of them answers.

That leaves eighteen entries. Each opens a **resource list** the console reads —
buckets, instances, queues, functions, users, repositories, log groups, and so on,
one *kind* per row. Actions belong to the services that have been built for: S3 and its
children S3 Tables and S3 Files, IAM, ECR, DynamoDB, Lambda, CloudWatch Logs,
CloudWatch Metrics and ElastiCache carry their own, and every other page stays
read-only until its own actions land. S3 Tables and S3 Files open their own S3 pages
(Table Buckets and File Systems). A function opens on its configuration, versions, aliases,
triggers, tags and a test event; a log group opens on its streams and a bounded
window of events.

**All services** also links to the **Service catalogue**, a read-only audit of every
service the emulator advertises. Each row names the emulator's group and marks the
surfaces the console carries it on — console actions, the generic resource browse,
an official mark, a dedicated test module and a coverage page — with a link to that
page. It changes nothing about the menu: it is the inventory the short list is drawn
from, and the place to check whether a service the menu leaves out has a page or a
test before asking for one.

<Figure
  src="/img/services-menu.png"
  alt="All services: the eighteen entries, each with an official mark, and the compact service documentation switch in the header"
  caption="Eighteen entries, grouped by kind. Each one has an official mark and a page behind it; a service the emulator answers but Emuplane has not built for is not offered here."
/>

```mermaid
flowchart TB
  nav["Navigation"] --> svc["Service page"]
  svc --> browse["Resource list: what the emulator holds"]
  svc --> actions["The service's own actions, once its page is built"]
  browse --> reader["signed read, as the signed-in principal"]
  actions --> exec["the AWS call, as the signed-in principal"]
```

## Account and About

**Account** and **About** sit under every service list, on every page. Account is the
account itself — Emuplane's own record of its name, contact block and colour, the
regions it answers, and the **Close account** action. The name defaults to
*MiniStack Local Account* and is not taken from the sign-up details; the account root
edits it, the contact fields and the colour in place. The page is a compact two-column
layout: Account details, Account display settings and AWS Regions on the left; Session,
Contact information and Sign-up on the right. Closing suspends the account at once and
schedules its deletion after `EP_ACCOUNT_CLOSE_DAYS` (60 by default). Access keys have
their own page, **Security credentials**, in the account menu.

**About** is the instance's own page: the Emuplane and backend versions, the API
version, whether the emulator answers and which version it reports, how many services
are answering, how long the control plane has been up, and the addresses it serves.
Home deliberately carries none of that — it is about the account's work, not about
the process serving it.

<Figure
  src="/img/console/account.png"
  alt="The Account page: Account details, Contact information and the emulator's regions"
  caption="Billing and Cost Management › Account: the name, contact block and colour are Emuplane's and editable by the account root; the regions are the account's opt-in list, and Close account schedules the deletion."
/>

## Request inspector

The console's own traffic page answers the question a failed Terraform apply leaves
open: what did the client actually send, what came back, and how long did it take.
`/console/traffic` lists what the **gateway** saw, newest first — time, method, service,
operation, status, duration and path — with filters for service and status and a
**Live tail** that polls for new entries.

One **Details** button opens the request's shape: its header names, its query
parameter names, the number of request and response bytes, the region, the resolved
account and the emulator's request id. Header and query **values** are never stored, so
`Authorization`, `Cookie` and `X-Amz-Security-Token` appear as
`SigV4 (redacted)`, `Cookie (redacted)` and `X-Amz-Security-Token (redacted)`. A
credential cannot leak through a page that never received one.

The last 500 requests are held in memory. A signed-in session reads its own
account's traffic; the deployment's bearer token is the one caller that reads every
account. The emulator's own internal calls never pass the gateway, so they are not
in the list.

## Built-out service pages

Ten services have purpose-built pages and actions of their own; every other entry in
the menu opens the generic resource list.

| Service | Pages | Guide | Coverage |
| --- | --- | --- | --- |
| **S3** | Buckets, bucket tabs and objects, access points | [S3](../guides/s3.md) | [S3 coverage](../reference/s3-coverage.md) |
| **IAM** | Dashboard and every identity list | [IAM](../guides/iam.md) | [IAM coverage](../reference/iam-coverage.md) |
| **ECR** | Private repositories, create, repository tabs and registry | [The registry](../guides/registry.md) | [ECR coverage](../reference/ecr-coverage.md) |
| **DynamoDB** | Dashboard, tables, create, table tabs, Explore items, PartiQL, backups, exports, imports, settings and integrations | — | [DynamoDB coverage](../reference/dynamodb-coverage.md) |
| **Lambda** | Dashboard, Create function, function tabs, layers and layer versions | — | [Lambda coverage](../reference/lambda-coverage.md) |
| **CloudWatch Logs** | Log groups, streams and events | — | [CloudWatch Logs coverage](../reference/logs-coverage.md) |
| **CloudWatch Metrics** | Metrics, alarms, composite alarms and dashboards | — | [CloudWatch Metrics coverage](../reference/cloudwatch-metrics-coverage.md) |
| **ElastiCache** | Caches, Create cache wizard, replication groups, serverless caches, snapshots, subnet and parameter groups, users, user groups, events | — | [ElastiCache coverage](../reference/elasticache-coverage.md) |
| **S3 Tables** | Table buckets, namespaces and tables | [S3](../guides/s3.md#s3-tables) | [S3 Tables coverage](../reference/s3tables-coverage.md) |
| **S3 Files** | File systems, mount targets and access points | [S3](../guides/s3.md#s3-files) | [S3 Files coverage](../reference/s3-files-coverage.md) |

### S3

<Figure
  src="/img/console/buckets.png"
  alt="The buckets page: every bucket in the account, each row carrying its own region"
  caption="S3 › Buckets: every bucket in the account, each row carrying its own region."
/>

Two pages carry the console's own shape rather than the emulator's:

| Page | What it is |
| --- | --- |
| **Buckets** | Every bucket across the account's enabled regions, each row carrying its own region. |
| **Bucket** | The console's tabs: Objects, Properties, Permissions, Management, File systems, Access Points. |
| **Object** | Content, Tags, Annotations, Object Lock — each read on its own. |
| **Access Points** | General purpose, Multi-Region and Object Lambda, each tab read from the region (or the one region) that serves it. |
| **Table Buckets** | S3 Tables: create and delete table buckets, and a bucket's Overview, Namespaces and Tables with encryption, storage class, maintenance, metrics, policy and tags. |
| **File Systems** | S3 Files: create and delete file systems, and a file system's Overview, Mount targets and Access points with its policy, synchronization configuration and tags. |

<Figure
  src="/img/console/bucket-objects.png"
  alt="One bucket's Objects tab: the folder listing, the selection toolbar and the folder's incomplete uploads"
  caption="A bucket's Objects tab: the folder listing, the selection toolbar and the folder's incomplete uploads."
/>

[S3](../guides/s3.md) covers what each of those does, with a screenshot of every
tab; [S3 coverage](../reference/s3-coverage.md) records which operations are
reachable and which are not.

### IAM

IAM is the second purpose-built section. Its sidebar is the AWS one: a dashboard,
Roles, Policies, IAM users, IAM user groups, Identity providers, Server
certificates, Account settings and the Credential report. Every identity row opens
its own window with tabs, and every advertised operation is reachable as a click.

<Figure
  src="/img/console/iam-dashboard.png"
  alt="The IAM dashboard: security recommendations for the signed-in identity, the account card with the IAM users' sign-in URL and the resource counts"
  caption="IAM dashboard: security recommendations for the signed-in identity, the account card with the IAM users' sign-in URL and the resource counts."
/>

| Page | What it is |
| --- | --- |
| **IAM users** | The users the emulator holds, each opening on Permissions, Access keys, MFA, Sign-in profile, Service credentials and Tags. |
| **IAM user groups** | Members and policies, with Users and Permissions tabs. |
| **Roles** | Trust policy, permissions, instance profiles, tags and service-linked roles; instance profiles have their own window. |
| **Policies** | Policy documents, versions, attached entities and tags, with a form builder beside JSON. |
| **Identity providers** | OIDC and SAML providers by type, added from a form or a JSON provider block. |
| **Server certificates** | Upload, rename, tag and delete. |
| **Account settings** | The emulator's password policy and its account alias (the sign-in URL carries it). |
| **Credential report** | The generated CSV, authorization details and service last-accessed reports. |

<Figure
  src="/img/console/iam-users.png"
  alt="The IAM users page: the users the emulator holds, a console sign-in column, and MFA per user"
  caption="IAM users: the users the emulator holds, a console sign-in column and MFA per user."
/>

<Figure
  src="/img/console/iam-roles.png"
  alt="The Roles page: each role's trusted entity and path"
  caption="IAM roles: each role's trusted entity and path."
/>

[IAM](../guides/iam.md) covers the dashboard, every identity window and its tabs
with a screenshot of each; [IAM coverage](../reference/iam-coverage.md) records all
98 advertised operations and its separate GUI and CLI journey statuses.

### ECR

ECR is the third purpose-built section, laid out as AWS's: a *Private registry*
sidebar with **Repositories** and **Features & Settings**, a searchable repositories
table with *View push commands*, *Actions › Delete* and *Create repository*, and a
create page in AWS's three blocks.

<Figure
  src="/img/console/ecr-repositories.png"
  alt="The private repositories page: each repository's URI, creation time, tag mutability and encryption"
  caption="ECR › Private registry › Repositories: each repository's URI, creation time, tag mutability and encryption."
/>

| Page | What it is |
| --- | --- |
| **Private repositories** | Every repository `DescribeRepositories` answers, with its URI and creation time. |
| **Create private repository** | Name, tag mutability and scan-on-push. |
| **Repository** | Summary, Images, Lifecycle policy, Permissions, Repository tags. |
| **Features & Settings** | Registry, Permissions (registry policy), Pull through cache rules and Repository creation templates. |

Summary edits the two settings ECR allows; lifecycle policy builds a rule from a form
and writes the stored JSON; tags edit one key and value at a time; an image's
**Details** window reads its manifest.

Image sizes are the control's own reading: the emulator's `imageSizeInBytes` is the
manifest's length, so the control sums each image's config and layers.
`EP_IMAGE_SIZE_CACHE_SECONDS` reuses that reading and is off by default.

The registry address is the **gateway's** host with the tenant in the path,
`<gateway host>/<account>/<region>/<repository>`, so one name and certificate serve
every account. [The registry](../guides/registry.md) covers the address and login;
[ECR coverage](../reference/ecr-coverage.md) records the advertised 26 operations —
the 19 the console reaches and the seven it does not (the docker client's push, pull
and layer upload, and `GetAuthorizationToken`, whose password the page shows as push
commands) — plus the twelve registry-policy, pull-through-cache and creation-template
operations implemented beyond the emulator's advertised row.

### DynamoDB

DynamoDB is the fourth purpose-built section, laid out as AWS's: a **Dashboard**
with the regional summary, alarms, favourite tables and a caches/integrations card;
a **Tables** list with capacity mode, index count, item count, total size, deletion
protection and table class read from `DescribeTable`; a full create-table flow; and a
table page whose tabs carry its settings, indexes, items, monitoring, global tables,
backups, exports and streams and permissions.

| Page | What it is |
| --- | --- |
| **Dashboard** | Regional summary, CloudWatch alarms, favourite tables and the integration entry points. |
| **Tables** | Every table `ListTables` answers, filtered and sortable. Select one and use **Actions** for details, Copy ARN or Delete table (typing the table name to confirm). |
| **Create table** | Table name, partition and sort keys, default or customised settings: table class, capacity mode, max and warm throughput, secondary and vector indexes, encryption, deletion protection, streams, resource-based policy and tags. |
| **Table › Overview** | General information, capacity and warm throughput, Edit table (capacity, throughput, class, encryption, deletion protection and streams), time to live, point-in-time recovery and tags. |
| **Table › Indexes** | Global and local secondary indexes with create and delete for GSIs, and vector indexes with create and delete. |
| **Table › Explore items** | Scan, query or vector search; table or index selector, projection, filter expression, limit and next-page cursor; get, create, update and delete items plus batch get/write and transaction reads and writes. |
| **Table › Monitor** | CloudWatch Metrics (`list-metrics`, `get-metric-data`, `get-metric-statistics`, `describe-alarms`) with honest empty states, and Contributor Insights enable/disable and listing. |
| **Table › Global tables** | Replicas with add and delete through `UpdateTable` replica updates. |
| **Table › Backups** | Create, describe, list, delete and restore a backup, and restore to a point in time. |
| **Table › Exports and streams** | Export to S3 with details, enable or disable the DynamoDB stream, and the Kinesis streaming destinations (enable, update precision, disable). |
| **Table › Permissions** | Read, save and delete the resource-based policy. |
| **Explore items** | The same item explorer as a top-level page with a table picker. |
| **PartiQL editor** | Run PartiQL statements, batches and transactions against a chosen table. |
| **Backups** | Every backup in the account, with create, describe, restore, delete and point-in-time restore. |
| **Exports to S3** | Every export job, with export creation and details. |
| **Imports from S3** | Every import job, with import creation and details. |
| **Settings** | Service endpoints, account limits and Contributor Insights summaries. |
| **Integrations** | The ElastiCache integration view (reads the cache clusters when the control plane offers them) and an honest note that DAX and zero-ETL integrations are not offered. |

Item forms take a flat JSON object: strings, numbers and booleans become `S`, `N` and
`BOOL`. Batch and transaction forms take DynamoDB's typed JSON, and the PartiQL editor
accepts parameters in the same typed form.
[DynamoDB coverage](../reference/dynamodb-coverage.md) records all 27 advertised
operations the console reaches plus the 23 emulator handlers beyond that row.

### Lambda

Lambda is laid out as AWS's console: a **Functions** dashboard with account
resources, a **Create function** page, one window per function with the AWS tabs,
and the layer catalogue with per-version detail.

| Page | What it is |
| --- | --- |
| **Functions** | The function list with description, package type, runtime and state, plus **Resources for the region** from `GetAccountSettings`. Search, select a row and use **Actions** (View details, Test, Copy ARN, Delete function), or **Create function**. |
| **Create function** | Author from scratch with a runtime, architecture, handler and zip upload, or a container image URI. Advanced settings cover description, memory, timeout, environment and durable execution. |
| **Function › Code** | Code properties (package size, SHA-256, storage mode, S3 or image location), **Update code** with a zip or image and optional publish, runtime settings edit, and the attached layers with an edit form. |
| **Function › Test** | Event name, saved events, JSON payload, invocation type (synchronous, asynchronous or response stream via `InvokeWithResponseStream`), and the response. |
| **Function › Monitor** | CloudWatch metrics through the monitoring service when it answers (graceful empty state otherwise), CloudWatch Logs link, placeholders for the unmodelled X-Ray service map, and a **Durable executions** panel with list, view, history, state, checkpoint, stop and the three callbacks. |
| **Function › Configuration** | The AWS sub-navigation: General configuration, Triggers, Permissions, Destinations, Function URL, Environment variables, Tags, VPC, RDS databases, Monitoring and operations tools, Concurrency and recursion detection, Asynchronous invocation, Code signing, File systems and State machines. |
| **Function › Aliases** | Create, edit (reading `GetAlias`) and delete aliases; the edit form can move an alias between versions. |
| **Function › Versions** | Publish new versions and delete a published version (`DeleteFunction` with `Qualifier`); aliases pointing at a version are shown against it. |
| **Layers** | The layer catalogue, **Publish layer version** with a zip upload, and **Find a layer version by ARN** (`GetLayerVersionByArn`). |
| **Layer** | One layer's versions, each version's details, permissions (list, add and remove) and delete. |

Every advertised Lambda operation has a console action and a page path; the
emulator's extra operations (account settings, resource-policy CRUD, code-signing
attach/detach, recursion config, provisioned concurrency and response-stream
invocation) are exposed too. The places the emulator has no backing for — RDS
database connections, file systems, state machines, X-Ray segments — render
honest empty states rather than forms that cannot work.
[Lambda coverage](../reference/lambda-coverage.md) records the advertised operations,
the extra operations and the GUI and CLI journey statuses.

### CloudWatch Logs

CloudWatch Logs lists log groups and opens each on its streams and events.

| Page | What it is |
| --- | --- |
| **Log groups** | Every log group `DescribeLogGroups` answers, with create, delete and retention. |
| **Log group** | Streams and a bounded event window, filtered by time range, limit and pattern. |

[CloudWatch Logs coverage](../reference/logs-coverage.md) records the advertised
operations and which of them the console reaches.

### CloudWatch Metrics

CloudWatch Metrics has a metrics explorer, an alarms section for metric and
composite alarms, and dashboards.

| Page | What it is |
| --- | --- |
| **Metrics** | Discover metrics with `ListMetrics`, query a series with `GetMetricData` or `GetMetricStatistics`, find alarms for a metric, and publish a datum with `PutMetricData`. |
| **Alarms** | Metric and composite alarms with create, history, set state, enable or disable actions, tags and delete. |
| **Dashboards** | List, view, create, edit and delete dashboards; the body is JSON. |

[CloudWatch Metrics coverage](../reference/cloudwatch-metrics-coverage.md) records
the advertised operations and which of them the console reaches.

### ElastiCache

ElastiCache has a **Caches** list, a **Create cache** wizard, replication groups,
serverless caches and the supporting groups, users, snapshots and events. The
create wizard chooses Valkey, Redis OSS or Memcached, serverless or a node-based
cluster, and Easy create or a cluster cache; it also creates a subnet group inline.
Restore from backup, DynamoDB caching, detailed monitoring and serverless snapshots
are disabled or omitted where the emulator cannot back them.

| Page | What it is |
| --- | --- |
| **Caches** | Every cache cluster `DescribeCacheClusters` answers, with reboot, delete and ARN copy. |
| **Create cache** | Engine and deployment option, name, engine version, node type, shards, replicas, subnet group, security, backup and usage limits, tags. |
| **Cache › Details / Tags / Snapshots** | Configuration, modify, reboot, delete, resource tags and snapshots created from the cluster. |
| **Replication groups** | Replication groups with create, modify, increase/decrease replica count, tags and delete. |
| **Serverless caches** | Serverless caches with modify, tags and delete. |
| **Subnet groups** | Create, modify and delete subnet groups using subnet IDs that exist in EC2. |
| **Parameter groups** | Create, modify or reset parameters, view `DescribeCacheParameters` and tags, delete. |
| **Users and user groups** | ACL users and groups with authentication-mode and membership changes. |
| **Snapshots and Events** | Snapshot create/delete and `DescribeEvents` with a source filter. |

[ElastiCache coverage](../reference/elasticache-coverage.md) records all 41 advertised
operations and which of them the console reaches.
## Where the console is deliberately plain

A page never invents a control the backend cannot carry. Directory buckets,
Storage Lens and S3 Metrics are absent rather than empty; a failed read is an error
alert, not a zero-row table.
