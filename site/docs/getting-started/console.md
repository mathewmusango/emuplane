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
| **Navigation** | Services down the side, and only those with a page behind them: S3 and its sub-pages (including S3 Tables and S3 Files), IAM's, ECR's, DynamoDB's, Lambda's, CloudWatch Logs', CloudWatch Metrics', ElastiCache's, ACM's, CloudFront's, API Gateway's and Route 53's own console sections, and the resource list every other service opens. Every entry has an icon, so **Collapse navigation** turns the sidebar into an icon rail that keeps every service one click away; the collapsed state follows you between pages. A name with nothing behind it is not offered. |
| **Account menu** | The signed-in account's ID, name, colour and alias, **Icon size** (Small, Medium, Large) for the console's service icons, the **Service documentation** switch, links to Account, Organization (the About page) and Security credentials, multi-session switching, and Sign out. |
| **Footer** (bottom bar) | A persistent bar pinned below the scrolling content area, carrying the **Request inspector** (`/console/traffic`) and **CloudShell** (`/console/shell`) entries and the running version. |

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

That leaves nineteen entries. Each opens a **resource list** the console reads —
buckets, instances, queues, functions, users, repositories, log groups, and so on,
one *kind* per row. Actions belong to the services that have been built for: S3 and its
children S3 Tables and S3 Files, IAM, ECR, DynamoDB, Lambda, CloudWatch Logs,
CloudWatch Metrics, ElastiCache, ACM, CloudFront, API Gateway and Route 53 carry their own, and every other page stays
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
  alt="All services: the nineteen entries, each with an official mark, and the compact service documentation switch in the header"
  caption="Nineteen entries, grouped by kind. Each one has an official mark and a page behind it; a service the emulator answers but Emuplane has not built for is not offered here."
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
The footer's **Request inspector** entry opens `/console/traffic`, which lists what
the **gateway** saw, newest first — time, method, service, operation, status, duration
and path — with filters for service and status and a **Live tail** that polls for new
entries.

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

## CloudShell

`/console/shell` (the footer's **CloudShell**) opens a terminal in the console pod signed
as the current account and region. It mints a one-hour STS session with
`GetSessionToken` through the gateway, so the shell's AWS CLI calls go through the same
gateway, honour the account's policies and appear in the Request inspector. The
credentials live only in the shell process's environment; the browser never receives
them and the session ends on sign-out, expiry or **End session**.

## CloudShell

`/console/shell` (the footer's **CloudShell**) opens a terminal in the console pod signed
as the current account and region. It mints a one-hour STS session with
`GetSessionToken` through the gateway, so the shell's AWS CLI calls go through the same
gateway, honour the account's policies and appear in the Request inspector. The
credentials live only in the shell process's environment; the browser never receives
them and the session ends on sign-out, expiry or **End session**.

## Built-out service pages

Thirteen services carry pages of their own, with actions and tabs; the rest of the menu opens the read-only resource list. One screenshot per service below.

| Service | Guide | Coverage |
| --- | --- | --- |
| **S3**, **S3 Tables**, **S3 Files** | [S3](../guides/s3.md) | [S3](../reference/s3-coverage.md) · [S3 Tables](../reference/s3tables-coverage.md) · [S3 Files](../reference/s3-files-coverage.md) |
| **IAM** | [IAM](../guides/iam.md) | [IAM](../reference/iam-coverage.md) |
| **ECR** | [The registry](../guides/registry.md) | [ECR](../reference/ecr-coverage.md) |
| **DynamoDB** | — | [DynamoDB](../reference/dynamodb-coverage.md) |
| **Lambda** | — | [Lambda](../reference/lambda-coverage.md) |
| **CloudWatch Logs** | — | [CloudWatch Logs](../reference/logs-coverage.md) |
| **CloudWatch Metrics** | — | [CloudWatch Metrics](../reference/cloudwatch-metrics-coverage.md) |
| **ElastiCache** | — | [ElastiCache](../reference/elasticache-coverage.md) |
| **ACM** | — | [ACM](../reference/acm-coverage.md) |
| **CloudFront** | — | [CloudFront](../reference/cloudfront-coverage.md) |
| **API Gateway** | — | [API Gateway v1](../reference/apigateway-v1-coverage.md) · [API Gateway v2](../reference/apigateway-v2-coverage.md) |
| **Route 53** | [Route 53 and custom domains](../guides/route53.md) | [Route 53](../reference/route53-coverage.md) |

### S3

Buckets, objects and their tabs, access points, and the S3 Tables and S3 Files children.

<Figure
  src="/img/console/buckets.png"
  alt="The buckets page: every bucket in the account, each row carrying its own region"
  caption="S3 › Buckets."
/>

### S3 Tables

Table buckets, namespaces and tables.

<Figure
  src="/img/console/s3-table-buckets.png"
  alt="S3 Table Buckets: every table bucket in the account"
  caption="S3 › Table Buckets."
/>

### S3 Files

File systems, mount targets and access points.

<Figure
  src="/img/console/s3-file-systems.png"
  alt="S3 File Systems: every file system in the account"
  caption="S3 › File Systems."
/>

### IAM

Dashboard, users, groups, roles, policies, identity providers, server certificates and account settings.

<Figure
  src="/img/console/iam-dashboard.png"
  alt="The IAM dashboard: security recommendations, the account card and the resource counts"
  caption="IAM › Dashboard. Every identity opens on its own tabs."
/>

### ECR

Private repositories, the create page, repository tabs and Features & Settings.

<Figure
  src="/img/console/ecr-repositories.png"
  alt="ECR Private repositories: each repository's URI, creation time, tag mutability and encryption"
  caption="ECR › Private registry › Repositories."
/>

### DynamoDB

Tables, create, the table tabs — Overview, Indexes, Explore items, Monitor, Global tables, Backups, Exports and streams, Permissions — plus PartiQL, backups, imports, exports, settings and integrations.

<Figure
  src="/img/console/dynamodb.png"
  alt="DynamoDB Tables: a table with its partition and sort keys, status and capacity mode"
  caption="DynamoDB › Tables."
/>

### Lambda

Functions, Create function, the function tabs (Code, Test, Monitor, Configuration, Aliases, Versions) and the layer catalogue.

<Figure
  src="/img/console/lambda.png"
  alt="Lambda Functions: the function list and the region's account quotas"
  caption="Lambda › Functions."
/>

### CloudWatch Logs

Log groups, their streams and a bounded window of events.

<Figure
  src="/img/console/logs.png"
  alt="CloudWatch Logs: the log groups with their retention"
  caption="CloudWatch Logs › Log groups."
/>

### CloudWatch Metrics

Metrics discovery and queries, metric and composite alarms, and dashboards.

<Figure
  src="/img/console/monitoring.png"
  alt="CloudWatch Metrics: the metrics table with the namespace and metric filters"
  caption="CloudWatch Metrics › Metrics."
/>

### ElastiCache

Caches, the Create cache wizard, replication groups, serverless caches, snapshots, subnet and parameter groups, users, user groups and events.

<Figure
  src="/img/console/elasticache.png"
  alt="ElastiCache Caches: the cache list with engine, node type, status and endpoint"
  caption="ElastiCache › Caches."
/>

### ACM

Certificates, their validation state and SANs, the PEM body, tags, and the Request
certificate and Import certificate forms. A certificate's page carries Renew
certificate, Resend validation email, Update certificate options and Delete
certificate; the emulator issues synthetic PEMs and marks DNS validation successful
at creation.

### CloudFront

Distributions (enable, disable, comment, delete and a distribution's General, Origins, Behaviors, Invalidations and Tags tabs), the managed and custom origin request, response headers and cache policies (create, edit, delete and view details), CloudFront Functions (describe, read code and publish) and origin access controls (create, edit, delete).

### API Gateway

APIs (v2 HTTP and WebSocket, v1 REST), a route list and editor, integrations
pointing at Lambda or an HTTP endpoint, stages with their invoke URLs, deployments,
tags and a CORS editor; a REST API adds resources, methods, integrations and their
responses. Authorizers are read-only.

### Route 53

Hosted zones with a public/private create form, a zone's **Record sets**, **Hosted zone details** and **Tags** tabs, and a record editor whose fields follow the record type — including an **Alias record** toggle for A and AAAA that targets a CloudFront distribution or another AWS resource. Records can be created, edited and deleted, the zone description and tags are editable, and every change can be checked with `GetChange`. Health checks, private-zone VPC associations and lookup by name stay over the wire; see the [Route 53 guide](../guides/route53.md).

### Read-only resource lists

The other seven menu entries read the emulator's resources for the region: **Kinesis**, **SNS**, **SQS**, **Step Functions**, **EC2**, **SSM** and **Secrets Manager**. Each opens the same list — kind, name, region, detail — with search, refresh and ARN copy, and stays read-only until its own actions land.

<div className="doc-gallery">
<Figure src="/img/console/kinesis.png" alt="Kinesis resource list" caption="Kinesis." />
<Figure src="/img/console/sns.png" alt="SNS resource list" caption="SNS." />
<Figure src="/img/console/sqs.png" alt="SQS resource list" caption="SQS." />
<Figure src="/img/console/stepfunctions.png" alt="Step Functions resource list" caption="Step Functions." />
<Figure src="/img/console/ec2.png" alt="EC2 resource list" caption="EC2." />
<Figure src="/img/console/ssm.png" alt="SSM resource list" caption="SSM." />
<Figure src="/img/console/secretsmanager.png" alt="Secrets Manager resource list" caption="Secrets Manager." />
</div>

## Where the console is deliberately plain

A page never invents a control the backend cannot carry. Directory buckets,
Storage Lens and S3 Metrics are absent rather than empty; a failed read is an error
alert, not a zero-row table.
