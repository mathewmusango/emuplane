---
sidebar_position: 2
title: The console, page by page
---

Every claim the console makes is backed by a read it can perform. A page that cannot
read something says so instead of showing an empty table.

<Figure
  src="/img/console/console-home.png"
  alt="The console home page: recently visited services, the welcome panel, usage and the two endpoints"
  caption="Home: the account's work — recently visited services, the welcome panel, usage and the two endpoints."
/>

## The frame

The top bar stays fixed while the page scrolls, keeping the search, the CloudShell
icon, the theme switch, the region and the account menu in reach. `Alt+S` focuses
the service search.

**Icon size** is a slider, 80 % to 200 % in 2 % steps, and it sizes the service
marks — the official AWS icons — everywhere they appear: the services menu, All
services, the catalogue, the recently visited row and a service's own pages. The
console's own furniture does not move: the top bar, the navigation and every control
glyph keep their size, so nothing reflows when the marks grow. A double click on the
slider returns it to the default 112 %, and the value is remembered in this browser.

**Text size** is the same idea for type: 85 % to 140 % in 2 % steps, scaling
Cloudscape's type tokens and the root size the console's own rules read, so
tables, buttons and headings grow together.

The **Services menu** opens under the top bar as a category rail beside every
service. Typing starts a filter — Enter opens the first match, `Escape` clears it,
and a second `Escape` closes the menu — and its lower-right corner drags to size the
panel; a wider panel lays the list out in more than one column. The size is remembered
in this browser, **Reset size** in the header or a double click on the corner returns
it to the default.

| Part | What it does |
| --- | --- |
| **CloudShell icon** (top bar) | Opens the terminal panel docked at the bottom of any page — the panel the footer's **CloudShell** entry opens — and closes it again; a rule sets it apart from the theme switch, the region menu and the account menu beside it, as in the AWS console. |
| **Region menu** (top bar) | Sets the region every page acts in and follows into the URL, so a visible page is bookmarkable. |
| **Navigation** | Services down the side, only those with a page behind them: S3 and its sub-pages (including S3 Tables and S3 Files), IAM's, ECR's, DynamoDB's, Lambda's, CloudWatch's (overview, log groups, Logs Insights, log delivery, metrics, alarms and dashboards), ElastiCache's, ACM's, KMS's, CloudFront's, API Gateway's, Route 53's, Secrets Manager's, EC2's and VPC's sections, and the resource list every other service opens. **Collapse navigation** turns the sidebar into an icon rail; the state follows you between pages. |
| **Account menu** | Account ID, name, colour and alias, **Icon size**, the **Service documentation** switch, links to Account, Organization (About) and Security credentials, multi-session switching, **Sign out** for this session and, while more than one identity is signed in, **Sign out all** for every signed-in session of this user or of the account (account-wide is root only); signing out drops the identity from the switch list. |
| **Footer** (bottom bar) | A persistent bar pinned below the scrolling content area, carrying the **Request inspector** (`/console/traffic`), **CloudShell** (opens the terminal panel on any page; its full page is `/console/shell`) and **Take the tour** entries, and the copyright line with the running version and the not-affiliated-with-AWS note. |

**Service documentation** is a preference: the panel at the top of a service's pages
points at that service's guide and coverage page, and its own dismiss hides it for
that service only. The account menu's **Service documentation** switch turns every
guide off and on; **All services** and the **Service catalogue** carry the same switch
in their header. A guide dismissed on its own page stays dismissed when the global
switch is turned back on.

**Text fields suggest existing values.** A field whose label names a resource kind —
VPC ID, subnet, security group, key pair, AMI, instance, role, policy, bucket, table,
queue, topic, function, log group, secret, KMS key, certificate, parameter and so on —
is a text box with a dropdown listing the account's values for that kind, read from
`/api/browse`. Any value can still be typed; the dropdown is a shortcut, not a
restriction. Confirmation fields, free-form text and JSON document boxes stay plain
text boxes.

## Guided tour

A new visitor is walked through the frame — service menu, search, region, account
menu, CloudShell, the Request inspector and the replay entry — with a **Next** /
**Back** sequence over a spotlight on each part.

- **New installation** — the first console session runs the welcome tour once.
- **After an upgrade** — a tour introduced by the running version runs the first time
the console opens that version, so new features announce themselves without repeating
what was already seen.
- **Skip or close** — **Skip tour**, the close button or `Escape` cancels the guide.
- **Opt out** — **Don't show tours again** stops every automatic tour in this browser;
**Take the tour** in the footer still replays the welcome tour on demand.

The record lives in the browser, so each browser shows a tour once.

The welcome tour is seven steps, in this order:

| # | Step | Spotlights |
| --- | --- | --- |
| 1 | Service menu | The grid button in the top bar: "Open the grid to reach every service console this installation answers." |
| 2 | Search | The search box: type a service name to jump to it, Enter opens the first match. |
| 3 | Region | The region picker: the pages show the chosen region and every link carries it. |
| 4 | Account menu | The account ID, icon size, documentation switch and multi-session support. |
| 5 | CloudShell | The footer entry: a browser terminal signed as this account with short-lived credentials. |
| 6 | Request inspector | The footer entry: every request the console makes, with the operation it reached. |
| 7 | Take the tour again | The footer entry that replays this guide. |

An upgrade tour runs once when the console first opens the version that introduced it;
0.17.0's three steps point at CloudShell, the service menu (ACM, Route 53, CloudFront and
API Gateway now have pages) and the Request inspector.

<Figure
  src="/img/console/tour.png"
  alt="The welcome tour on Home: step 1 of 7, a card titled Service menu with Next, Skip tour and Don't show tours again, and the service menu button spotlit in the top bar"
  caption="The welcome tour: one card per step over a spotlight on the target."
/>

<Figure
  src="/img/console/console-rail.png"
  alt="The console with its navigation collapsed to an icon rail beside the S3 page"
  caption="The navigation rail: collapsing the sidebar keeps every service's icon on screen, and the state follows you between pages."
/>

<Figure
  src="/img/console/account-menu.png"
  alt="The account menu: account details, the Icon size slider with its percentage and the Service documentation switch"
  caption="The account menu carries the console's own preferences: Icon size, a slider that scales the service marks, and the Service documentation switch."
/>

## Home

Home is a grid of remembered widgets — **Recently visited**, **Welcome to
Emuplane**, **Usage** and **Endpoints** — and the address the instance serves.

- **Locked until you unlock it.** **Unlock layout** reveals the controls: a
  six-dot handle on each widget, a delete button with the widget-and-cross
  mark, **Add widgets** and **Reset to default layout**. **Lock layout** puts
  them away again, and a locked page offers nothing to move or delete with. The
  lock state is remembered in this browser.
- **Rearranging** drags a widget by its handle; where the pointer lands against
  another widget decides whether it takes the slot before or after it, and the
  rest reflow. The order lives in this browser, and **Reset to default layout**
  restores it along with any hidden widget.
- **Auto-refresh** beside **Refresh** repeats the same read on a preset timer —
  10 seconds, 30 seconds, a minute, 5 minutes — or **Custom (seconds)**, which
  reads as `Every ⟨seconds⟩ seconds` with a field you type into. Off is the
  default: nothing polls unless you ask.

## The menu is a short list, not an inventory

An entry is a promise that something is behind it, so two things earn one: an
**official mark** and a **page** — the generic resource list or purpose-built pages.
Services Emuplane has not built for are reachable over the wire only; the
[coverage pages](../reference/index.md) record what each one answers.

That leaves twenty-three entries. Each opens a **resource list** — buckets, instances,
queues, functions, users, repositories, log groups, and so on, one *kind* per row.
S3 (with S3 Tables and S3 Files), IAM, ECR, DynamoDB, Lambda, CloudWatch,
ElastiCache, ACM, KMS, CloudFront, API Gateway, Route 53, Secrets Manager, EC2 and VPC
carry their own actions; every other page stays read-only
until its actions land. S3 Tables and S3 Files open their
own S3 pages; a function opens on configuration, versions, aliases, triggers, tags
and a test event; CloudWatch is one menu entry with submenus: overview, log groups,
Logs Insights, log delivery, metrics, alarms and dashboards.

**All services** also links to the **Service catalogue**, a read-only audit of every
service the emulator advertises: each row names the emulator's group and marks the
surfaces the console carries it on — console actions, generic browse, official mark,
dedicated test module and coverage page. Behaviour rows the emulator documents under a
service, such as CloudFormation's templates, rollback or quotas, are not services and
are not listed; the group's coverage page names them. It changes nothing about the menu.

<Figure
  src="/img/services-menu.png"
  alt="All services: the twenty-three entries, each with an official mark, and the compact service documentation switch in the header"
  caption="Twenty-three entries, grouped by kind. Each one has an official mark and a page behind it; a service the emulator answers but Emuplane has not built for is not offered here."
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

**About** sits under every service list, on every page. The account lives in the
account menu (the chip in the top bar): **Account** opens AWS Organizations' **This AWS
account**, **AWS organization** opens the organization's **AWS accounts** (or the
Create an organization landing page when the account has none), and **Security
credentials** holds the access keys. The same This AWS account page is what the
**Account** entry in All services opens, and `/Account` redirects there.

The page is Emuplane's own record of the name, contact block and colour, the account's
organization, the regions the account answers and **Close account**. The name defaults
to *MiniStack Local Account* and is not taken from sign-up; the account root edits it
in place. **Close account** deletes the account and everything Emuplane holds for it at
once: its IAM users, principals, sessions, pending sign-in steps and bucket-name
claims. Regions open in a collapsible section: expand **Regions (N)** to select regions
and **Enable** or **Disable** them; **Default Regions** lists `us-east-1`, which cannot
be disabled.

**About** is the instance's own page: Emuplane and backend versions, the API version,
whether the emulator answers and its version, how many services answer, control-plane
uptime and the addresses served. Home deliberately carries none of that.

<Figure
  src="/img/console/account.png"
  alt="The Account page: Account details, Contact information and the emulator's regions"
  caption="Billing and Cost Management › Account: the name, contact block and colour are Emuplane's and editable by the account root; the regions are the account's opt-in list, and Close account schedules the deletion."
/>

## Request inspector

`/console/traffic` (the footer's **Request inspector**) lists what the **gateway** saw,
newest first — time, method, service, operation, status, duration and path — with
filters for service and status and a **Live tail** that polls for new entries.

**Details** opens the request's shape: header names, query parameter names, request
and response byte counts, region, resolved account and the emulator's request id.
Header and query **values** are never stored, so `Authorization`, `Cookie` and
`X-Amz-Security-Token` appear as `SigV4 (redacted)`, `Cookie (redacted)` and
`X-Amz-Security-Token (redacted)`. A credential cannot leak through a page that never
received one.

The last 500 requests are held in memory. A signed-in session reads its own
account's traffic; the deployment's bearer token is the one caller that reads every
account. In the split deployment the console reads that record from the gateway
itself, over the internal `/_emuplane/traffic` route authenticated with the control
token, so the inspector shows the calls the gateway forwarded rather than the console
process's own empty log. Each gateway replica keeps its own 500, so a scaled gateway
shows whichever replica answered. The emulator's own internal calls never pass the
gateway, so they are not in the list.

## CloudShell

The footer's **CloudShell** (also in the nine-dot service menu and on the All services
page, under Developer Tools) opens a docked terminal panel above the footer on any
console page,
signed as the current account and region, so work on a service page does not stop.
The panel spans the window from left to right; the two lines at its top edge drag its
height and the two thin lines at its left and right edges drag its width (arrow keys do
the same from the keyboard, and a double-click on a side handle returns it to full
width), and both are remembered in the browser. While the panel is docked the page keeps
trailing space equal to the panel's height, so its last rows can still be scrolled up
into view. **Open in new tab** opens the
terminal in `/console/shell/full`: full width between the top bar and the footer, with no
side navigation, stuck to the bottom; its header carries a **Restart session** button and
an **End session** button, never a close-tab button, because the terminal is a view of
the session rather than its owner;
**Minimize** returns it to the footer while the session keeps running. It mints a
one-hour STS session with `GetSessionToken` through the gateway, so the shell's AWS CLI
calls go through the same gateway, honour the account's policies and appear in the
Request inspector. The image carries the AWS CLI with `curl`, `bash` and `jq` for the
usual management scripts. The credentials live only in the shell process's environment;
the browser never receives them and the session ends on sign-out, expiry or **End**.

**Copy** (or Ctrl+Shift+C) copies the selection or the transcript, **Paste** (Ctrl+V,
Shift+Insert or the paste event) sends clipboard text to the shell, **Download
transcript** saves the output, and **Upload file** / **Download file** move files into
and out of the session's home directory.

## Built-out service pages

These services carry pages of their own, with actions and tabs; the rest of the menu
opens the read-only resource list.

| Service | Guide | Coverage |
| --- | --- | --- |
| **S3**, **S3 Tables**, **S3 Files** | [S3](../guides/s3.md) | [S3](../reference/s3-coverage.md) · [S3 Tables](../reference/s3tables-coverage.md) · [S3 Files](../reference/s3-files-coverage.md) |
| **IAM** | [IAM](../guides/iam.md) | [IAM](../reference/iam-coverage.md) |
| **ECR** | [The registry](../guides/registry.md) | [ECR](../reference/ecr-coverage.md) |
| **DynamoDB** | — | [DynamoDB](../reference/dynamodb-coverage.md) |
| **Lambda** | — | [Lambda](../reference/lambda-coverage.md) |
| **CloudWatch** | — | [CloudWatch Logs](../reference/logs-coverage.md) · [CloudWatch Metrics](../reference/cloudwatch-metrics-coverage.md) |
| **ElastiCache** | — | [ElastiCache](../reference/elasticache-coverage.md) |
| **ACM** | — | [ACM](../reference/acm-coverage.md) |
| **KMS** | — | [KMS](../reference/kms-coverage.md) |
| **CloudFront** | — | [CloudFront](../reference/cloudfront-coverage.md) |
| **API Gateway** | — | [API Gateway v1](../reference/apigateway-v1-coverage.md) · [API Gateway v2](../reference/apigateway-v2-coverage.md) |
| **Route 53** | [Route 53 and custom domains](../guides/route53.md) | [Route 53](../reference/route53-coverage.md) |
| **Secrets Manager** | — | [Secrets Manager](../reference/secretsmanager-coverage.md) |
| **CloudFormation** | — | [Stack Operations](../reference/stack-operations-coverage.md) · [Change Sets](../reference/change-sets-coverage.md) · [Drift Detection](../reference/drift-detection-coverage.md) · [Exports](../reference/exports-coverage.md) · [StackSets](../reference/stacksets-coverage.md) |
| **EC2** | — | [EC2](../reference/ec2-coverage.md) |
| **VPC** | — | [EC2](../reference/ec2-coverage.md) |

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

A user's **Sign-in profile** carries the email it signs in with and receives
password mail at; **Email address** and **Save email** change it. The root user's
email is the account's own and is edited from **This AWS account**. **Users** lists
the account's IAM users; the root user is not one of them.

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

Tables, create, the table tabs — Overview, Indexes, Explore items, Monitor, Global
tables, Backups, Exports and streams, Permissions — plus PartiQL, backups, imports,
exports, settings and integrations.

<Figure
  src="/img/console/dynamodb.png"
  alt="DynamoDB Tables: a table with its partition and sort keys, status and capacity mode"
  caption="DynamoDB › Tables."
/>

### Lambda

Functions, Create function, the function tabs (Code, Test, Monitor, Configuration,
Aliases, Versions) and the layer catalogue.

<Figure
  src="/img/console/lambda.png"
  alt="Lambda Functions: the function list and the region's account quotas"
  caption="Lambda › Functions."
/>

### CloudWatch

One service entry with submenus. **Overview** tallies alarms by state and the account's
log groups, log data, metrics, namespaces and dashboards, with the newest log groups
and recent alarms. **Logs** holds **Log management** (the log groups) and
**Log analytics** (Logs Insights queries). The menu, the tabs and the panels the
emulator has no operation for are **hidden** rather than greyed, so nothing is
offered that cannot run; each of those pages still answers at its own URL with its
AWS fields, greyed controls and the not-available notice. **Log management** — **Create log group** opens a page for a name, retention, log
class, optional KMS key ARN, deletion protection and tags; rows select with
checkboxes, the header counter reads *selected/total*, and the **Actions** menu acts
on the selection (delete groups, edit retention, or open the create wizard for a
metric or subscription filter on one group). The filter matches a name and has an
**Exact match** option; **View in Logs Insights** carries the selected groups to a
query and **Start tailing** opens the newest stream's tail view. Each row shows its
log class, deletion protection, retention, stored bytes and metric filters, keeps
its own **Retention** menu, and a group opens on its details (log class, ARN,
creation time, retention, stored bytes, filter counts, KMS key, deletion
protection) with its own **Actions** menu (delete, edit retention, create metric or
subscription filter), **View in Logs Insights** and **Start tailing**. Its tabs are
**Log streams**, **Tags**, **Metric filters** and **Subscription filters**. The **Log streams** tab selects streams, creates one with
**Create log stream** and deletes the selection. A stream opens on the **Log events**
page: a filter pattern bar, 1m/5m/30m/1h/12h/Custom time presets, a UTC/local
timezone switch, a **Display** menu for the Timestamp and Message columns, a
newest/oldest order and a limit, and a **Start tailing** toggle that reads again
every 3 seconds; **No older events at this moment. Retry** re-reads. The **Metric
filters** tab selects rows (Delete on the selection), shows the metric details and
opens **Create metric filter** as a three-step wizard — Define pattern (filter
pattern suggestions, field selection criteria builder/editor, **Test pattern** over
typed or stream log data), Assign metric (filter name, metric namespace with
**Create new**, metric name, value, default value, unit and `@aws.account` /
`@aws.region` dimensions) and Review and create. The **Data protection** page
(`/cloudwatch/log-groups/:name/data-protection`) keeps its managed and custom data
identifiers, audit destinations and Details/Syntax with **Activate data protection**
disabled, and the **Anomaly detection configuration** page
(`/cloudwatch/log-groups/:name/anomaly-detection/configuration`) keeps its log
group, detector name, evaluation frequency, filter pattern and test, visibility
period and KMS key ARN. **Log analytics** opens the unified **Log Analytics** page: query tabs, a query
scope with log group chips, 5m/30m/1h/3h/12h/1d/1w/Custom time presets, a UTC/local
timezone switch, the query editor with **Run**, **Stop**, a **Live tail** toggle,
event tables and the welcome/Try a query cards; its welcome banner also links to the
older **Logs Insights** page. The anomaly table lives at `/cloudwatch/log-anomalies`
(Inspect, Anomaly, Priority, Log pattern, Anomaly log trend, Last/First detection
time, Accurate?), with greyed **Create alarm**/**Actions** and **Create anomaly
detector** opening the same configuration page. The transformer pages are
`/cloudwatch/log-groups/:name/transformer` (**Manage transformer**: Grok parser,
Source, Match, **Add processor** list of parsers and string/JSON mutate processors,
**Transformation preview** with **Load sample log**) and
`/cloudwatch/settings/logs/transformer-policies` (**Transformer policies** and
**Create transformer** with name, all-log-groups or prefix scope, parser/processors
and the preview panel). Log delivery
(destinations, delivery sources, delivery destinations, deliveries and account
resource policies) stays at `/cloudwatch/log-delivery` outside the menu. **Metrics**
holds **Classic metrics** (`/cloudwatch/metrics`: the empty/line graph
with an editable title, 1h/3h/12h/1d/3d/1w/Custom time presets, UTC/local timezone,
**Add math** and greyed dashboard/SQL/search controls, **Browse** with namespace
cards, per-namespace metric table with dimension columns, alarms and checkboxes,
**Add query** graphing the selection, **Graphed metrics** with Statistic/Period/Clear
graph and **Source** JSON), **Alarms** (metric and
composite) and **Dashboards** (a CloudWatch dashboard opens as its own page,
`/cloudwatch/dashboards/:name`, with 1h/3h/12h/1d/3d/1w time presets, a **Custom**
absolute range, an **Auto-refresh** interval, Refresh, Edit dashboard and **Add
widget**, rather than a pop-up). A dashboard's widgets
render as line charts, bars, pie charts, single values, gauges, tables and text when
the body names the matching `view`; width-24 widgets span the grid. When a CloudWatch page lists related services, only **AWS KMS** is offered
there. CloudWatch RUM is not offered: the emulator does not advertise the `rum`
service. The Query Studio (`/cloudwatch/query-studio`), Explorer
(`/cloudwatch/explorer`) and Streams (`/cloudwatch/streams`, `/cloudwatch/streams/create`)
pages answer at their URLs alone, with the AWS fields and the notice.

<Figure
  src="/img/console/cloudwatch-dashboard.png"
  alt="CloudWatch: a dashboard page with its time presets, auto-refresh, Edit dashboard and Add widget, and three widgets across the grid"
  caption="CloudWatch › Dashboards › a dashboard. Each widget is a card; a metric widget with no data says so."
/>

**Add widget** and **Edit dashboard** share one visual widget editor: **Widget
type** (Metric or Text), **Widget title**, **Widget view** (line, bar, pie, single
value, gauge or table), a **Gauge maximum** for a gauge, one row per metric query
with its namespace, metric name, dimensions as `Name=Value` pairs, statistic, period
and label, and a **Widget width** out of 24. A text widget takes its own text. The
editor lists the existing widgets with **Edit widget** and **Remove widget**, and the
body stays editable as JSON underneath. The dashboard page saves with
`PutDashboard` when a widget is saved, and the Dashboards list's create and edit
dialogues carry the same editor.

<Figure
  src="/img/console/cloudwatch-dashboard-editor.png"
  alt="CloudWatch: the widget editor with a widget title, view, metric rows and width"
  caption="CloudWatch › Dashboards › Edit dashboard › one widget in the visual editor."
/>

<Figure
  src="/img/console/logs.png"
  alt="CloudWatch: the log groups with their retention"
  caption="CloudWatch › Logs › Log groups."
/>

<Figure
  src="/img/console/monitoring.png"
  alt="CloudWatch: the metrics table with the namespace and metric filters"
  caption="CloudWatch › Metrics › Classic metrics."
/>

### ElastiCache

Caches, the Create cache wizard, replication groups, serverless caches, snapshots,
subnet and parameter groups, users, user groups and events.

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

<Figure
  src="/img/console/acm.png"
  alt="ACM Certificates: the account's certificates with status, type, key algorithm, expiry and ARN"
  caption="ACM › Certificates."
/>

<Figure
  src="/img/console/acm-certificate.png"
  alt="A certificate's page: its details and options, with Domains, Tags and Certificate body tabs"
  caption="ACM › Certificate."
/>

### KMS

The KMS overview, customer managed keys, AWS managed keys, keys shared with me,
custom key store pages, and the six-step Create key wizard. A key's page carries
the Key policy (default and JSON views, editable), Cryptographic configuration,
Tags, Key material and rotations (automatic rotation, imported material and the
wrap-and-import flow) and Aliases tabs, plus a Grants tab for grants. Key actions
enable, disable, schedule deletion, cancel deletion, delete imported material and
replicate a Multi-Region primary key. The emulator models only the aws/s3 AWS
managed key, and custom key stores and AWS RAM resource shares stay empty.

<Figure
  src="/img/console/kms.png"
  alt="KMS Customer managed keys: the orders key with its alias, key ID, Enabled status, symmetric key type, spec and usage, and Create key"
  caption="KMS › Customer managed keys."
/>

### CloudFront

Distributions (enable, disable, comment, delete, and General, Origins, Behaviors,
Invalidations and Tags tabs), origin request, response headers and cache policies
(create, edit, delete, view), CloudFront Functions (describe, read code, publish)
and origin access controls (create, edit, delete).

<Figure
  src="/img/console/cloudfront.png"
  alt="CloudFront Distributions: the distribution with its status, comment, domain name, origin and last modified time"
  caption="CloudFront › Distributions."
/>

<Figure
  src="/img/console/cloudfront-distribution.png"
  alt="A distribution's page: domain name, viewer URL through the gateway, status, settings and tabs"
  caption="CloudFront › Distribution."
/>

### API Gateway

APIs (v2 HTTP and WebSocket, v1 REST), a route list and editor, integrations
pointing at Lambda or an HTTP endpoint, stages with their invoke URLs, deployments,
tags and a CORS editor; a REST API adds resources, methods, integrations and their
responses. Authorizers are read-only.

<Figure
  src="/img/console/apigateway.png"
  alt="API Gateway APIs: the HTTP, WebSocket and REST APIs with their protocols and endpoints"
  caption="API Gateway › APIs."
/>

<Figure
  src="/img/console/apigateway-api.png"
  alt="An HTTP API's page: details, routes, authorization, integrations, CORS, stages, deployments and tags"
  caption="API Gateway › API."
/>

### Route 53

Hosted zones with a public/private create form, a zone's **Record sets**, **Hosted zone details** and **Tags** tabs, and a record editor whose fields follow the record type — including an **Alias record** toggle for A and AAAA that targets a CloudFront distribution or another AWS resource. Records can be created, edited and deleted, the zone description and tags are editable, and every change can be checked with `GetChange`. Health checks, private-zone VPC associations and lookup by name stay over the wire; see the [Route 53 guide](../guides/route53.md).

<Figure
  src="/img/console/route53.png"
  alt="Route 53 Hosted zones: each zone's domain name, type, record count, hosted zone ID, description and actions"
  caption="Route 53 › Hosted zones."
/>

<Figure
  src="/img/console/route53-hosted-zone.png"
  alt="A hosted zone on its Record sets tab: the default NS and SOA rows, and records created on the page, each with Edit and Delete"
  caption="Route 53 › Hosted zone › Record sets."
/>

### Secrets Manager

Secrets, the Store a new secret wizard and a secret's tabs. The wizard covers the
AWS secret types (RDS, DocumentDB, Redshift and other database credentials),
key/value or plaintext values, the encryption key and optional automatic rotation;
a secret opens on **Secret details**, **Secret value** (retrieve, edit and put a
version), **Versions** (put a version and move or remove staging labels),
**Rotation**, **Replication**, **Tags** and **Resource policy**. Managed external
secrets need a partner integration the emulator does not have; the RDS, DocumentDB
and Redshift types store their credentials without attaching a database because the
the console exposes no database inventory. See the [limits page](../reference/limits.md).

<Figure
  src="/img/console/secretsmanager.png"
  alt="Secrets Manager Secrets: the orders/db secret with its created-at time and the Create menu"
  caption="Secrets Manager › Secrets."
/>

### CloudFormation

Stacks and the stack lifecycle. **Stacks** lists every stack in the Region with its
status, created time and description, a `Filter status` select (Active, Failed, Rolled
back, In progress, Deleted) and a `View nested` toggle, and an overview whose four counts
— **Stacks**, **Failed**, **Rolled back**
and **In progress** — are the table's filters: the pressed count narrows the list,
and picking one moves the select with it. **Create stack** is a four-step wizard
with the step rail on the left and no service sidebar: **Step 1 Create stack** chooses the
template (an existing one, or one built in Template studio) and its source — an **Amazon
S3 URL**, an **uploaded file**, which the console reads into the stack's `TemplateBody`,
or the **Template body** itself; **Step 2 Specify stack details** takes the stack name
with its character counter, then parameters and tags as key and value rows with an add
icon and a remove icon on every row; **Step 3 Configure stack options** takes the
capabilities the template needs, the stack failure option and termination protection;
and **Step 4 Review and create** shows what the stack will carry before the create call.
Next holds until the step's own fields are filled in. An S3 URL is
read from this account's S3: the bucket and key in the path are the template, whatever
host the URL names. The Amazon S3 URL field suggests the account's S3 buckets and the
objects under the typed prefix, listing a bucket's or folder's children after a `/`,
with a refresh button for a bucket or object created elsewhere; S3 sits under Related
services below All services and opens in its own tab. A stack's page
shows **Overview** (identity, status, drift, termination protection, tags),
**Events**, **Resources** (with a resource detail modal and its own *Detect drift*),
**Parameters**, **Outputs**, **Template** (Original or Processed, with a copy button),
**Change sets** (list, create, describe, execute, delete) and **Drift** (detect the
whole stack, read the detection status and list each drifted resource with its
property differences). *Update stack* opens with the stack's current parameters and
tags filled in, so a value, a tag or the template can change — removing every tag
clears the stack's tags; *Rollback stack* and *Delete stack* open from the stack
header too. **Template studio** validates a template and reads its summary, and
**Exports** lists the values a stack publishes for `Fn::ImportValue` — an output in
the template declares an `Export` name, and creating or updating the stack publishes
it. **Stack sets** reads a set by the name an `AWS::CloudFormation::StackSet` resource
declares, suggesting the sets the account's stacks declared, and lists its stack
instances. A stack's page fixes the region, like a bucket's. The sidebar follows the AWS
console: **Stacks**, **StackSets**, **Exports** and **Template studio** are reachable, and
the areas the emulator answers no operations for (Stack refactors, IaC generator, Hooks,
Registry, Spotlight) stay hidden until an emulator release backs them — each keeps its
page behind its URL with the AWS columns and a notice naming what is missing. Selecting a
stack's row enables **Delete stack**, **Update stack** and **Stack actions**
(**Detect drift**). See the
[limits page](../reference/limits.md).

<Figure
  src="/img/console/cloudformation.png"
  alt="CloudFormation Stacks: the account's stacks with status, created time and description, with Delete stack, Update stack, Stack actions and Create stack"
  caption="CloudFormation › Stacks."
/>

<Figure
  src="/img/console/cloudformation-stack.png"
  alt="A stack's page: its stack info, tags and tabs"
  caption="CloudFormation › Stack."
/>

### EC2

The EC2 dashboard, instances and their detail tabs (Details, Status and alarms,
Monitoring, Security, Networking, Storage and Tags), the Launch instance form,
instance types, launch templates and versions, spot requests, capacity reservations,
AMIs with launch permissions, key pairs, placement groups, network interfaces,
security groups, Elastic IPs and settings. Launch and create forms choose live AMIs, instance types,
key pairs, security groups and IAM instance profiles from dropdowns, edit tags as
clickable chips, validate user data, and confirm destructive actions by typing
delete or confirm. Connect opens a standalone instance tab outside the console
shell and offers a browser shell over SSM Run Command for container-backed
instances; the EC2 tag editor and Fleets pages are hidden for now. Launching an
instance attaches a primary network interface, and an instance detail page fills
one in when it is missing. Instances are metadata-only by default; see the
[limits page](../reference/limits.md).

<Figure
  src="/img/console/ec2.png"
  alt="The EC2 dashboard: resource counts, the Availability Zones table and the instance list, with Launch instance"
  caption="EC2 › Dashboard."
/>

### VPC

The VPC dashboard and its resources: VPCs and their detail tabs (Details, CIDRs, Flow
logs, Tags and the DNS and CIDR actions), subnets (with a detail page, **Edit name**
and **Edit subnet settings**), route tables (routes, the **Edit subnet associations**
multi-select and gateway propagation), internet and egress-only internet gateways,
NAT gateways, network ACLs, peering connections, DHCP option sets (a form for the
standard options: domain name, DNS, NTP and NetBIOS servers, node type and IPv6
lease), endpoints, managed prefix lists, elastic IPs and flow logs (the details show
the record and note that no entries are delivered), with security groups and their
rules under Security. Customer gateways, virtual private gateways and Site-to-Site
VPN connections (a detail page lists the connection's gateways and static routes)
sit under VPN, with Transit Gateways, Verified Access and a Settings page whose Zones
tab lists the Availability Zones. Each resource
list opens its detail page from the first column, and tag editing is available on the
resource pages. Creating a VPC opens the wizard — *VPC only*, or *VPC and more* with Availability Zones, public
and private subnets, an internet gateway, route tables, NAT gateways and the S3
gateway endpoint. Deleting a VPC or its resources prechecks the dependants first and
names them in the refusal (Transit Gateways with attachments, and Verified Access
instances, trust providers and groups), one internet gateway per VPC is checked
before attaching, and CIDR and IP fields are validated in the form. These are the EC2
API's VPC operations; the resource list stays on the
[EC2 coverage](../reference/ec2-coverage.md) page. See the
[limits page](../reference/limits.md).

<Figure
  src="/img/console/vpc.png"
  alt="The VPC dashboard: resource counts per kind for the region (VPCs, subnets, route tables, internet gateways and the rest), with Create VPC"
  caption="VPC › Dashboard."
/>

### AWS Organizations

An account starts with no organization, so AWS Organizations opens on its landing
page: the **Create an organization** box, About, How it works and Pricing. **Create an
organization** asks for confirmation (it makes this account the management account) and
then records the organization on the account; the side menu then shows **This AWS
account**, **AWS accounts**, **Policies** and **Settings**, with **Invitations** only
while the account has no organization (its page carries AWS's empty state and a note
naming the handshake operations the emulator lacks).

**This AWS account** is the account page: Account details (name, ARN, ID and the root
user's email, with **Actions › Update account name** and **Actions › Update root user
email** — only the root session may change the root email), the **Organization** card (organization ID, ARN,
feature set, management account ID and email — the root user's signup address, and **View organization**; **Create an
Organization** while there is none), **Account display settings** (the account
colour), **Primary contact**, **Alternate contacts**, the collapsible **Regions** and
**Default Regions**, and the session and platform administrator's sign-up toggle under
**Other settings**. **AWS accounts** is the tree, headed by the organization ID: the root, its organizational units
and its accounts, with a filter that finds accounts by name, email or ID and an
organizational unit by its exact OU ID, a **Hierarchy** / **List** switch, and an
**Actions** menu that creates a new organizational unit, deletes the selected units,
moves the selected accounts, closes the selected accounts and exports the account list
as CSV. **Close account** acts on the selected member accounts only, asks for
confirmation saying that closing is Emuplane's action, calls the emulator's
`CloseAccount` for each and removes them from the organization; the management account
is refused while the organization still has member accounts. Selecting one node
opens its **Details** (from `DescribeAccount`, or `DescribeOrganizationalUnit` and
`ListParents`), the policies of one type attached to it (with **Attach policy** and
**Detach**) and its **Tags**; a member account also carries **Reset root password**, marked
with the `EM` superscript Emuplane uses for what it adds on top of AWS — it gives the
member account an Emuplane root sign-in at its account email, which AWS never offers from
the management account. **Add an AWS account** creates an account and reports the
`CreateAccountStatus` read back through `DescribeCreateAccountStatus`. **Policies**
lists the authorization and management policy types with their Enabled / Disabled
status; a policy type page lists its policies, creates and deletes customer managed
ones and enables or disables the type, and a policy's page carries its **Details**,
**Content** (editable through the policy editor, read-only for an AWS managed policy),
**Targets** (attach and detach) and **Tags**. **Settings** lists the organization
details and **Delete organization**, which asks for the organization ID and then makes
the account standalone again. The region selector reads **Global**. See the
[limits page](../reference/limits.md).

### Read-only resource lists

The other menu entries read the emulator's resources for the region: **Kinesis**,
**SNS**, **SQS**, **Step Functions** and **SSM**. Each
opens the same list — kind, name, region, detail — with search, refresh and ARN copy,
and stays read-only.

<div className="doc-gallery">
<Figure src="/img/console/kinesis.png" alt="Kinesis resource list" caption="Kinesis." />
<Figure src="/img/console/sns.png" alt="SNS resource list" caption="SNS." />
<Figure src="/img/console/sqs.png" alt="SQS resource list" caption="SQS." />
<Figure src="/img/console/stepfunctions.png" alt="Step Functions resource list" caption="Step Functions." />
<Figure src="/img/console/ssm.png" alt="SSM resource list" caption="SSM." />
</div>

## Where the console is deliberately plain

A page never invents a control the backend cannot carry. Directory buckets, Storage
Lens and S3 Metrics are absent rather than empty; a failed read is an error alert,
not a zero-row table.
