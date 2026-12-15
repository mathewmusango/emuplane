---
sidebar_position: 2
title: The console, page by page
---

The console is the reason Emuplane exists: every claim it makes is backed by a
read the console can actually perform. A page that cannot read something says so
instead of showing an empty table.

![The console home page: recently visited services, the welcome panel, usage and the two endpoints](/img/console/console-home.png)

## The frame

- **Region menu** (top bar) — sets the region every page acts in, and follows
  into the URL, so a page you can see is a page you can bookmark.
- **Navigation** — services down the side, and only those with a page behind them:
  S3 and its sub-pages, IAM's, ECR's, Lambda's and CloudWatch Logs' own console
  sections, and the resource list every other service opens. A name with nothing
  behind it is not offered. The
  request inspector has no entry; its page is `/console/traffic`.
- **Account menu** — the signed-in account's ID, name and alias, links to Account,
  Organization (the About page) and Security credentials, multi-session switching,
  and Sign out.

## The menu is a short list, not an inventory

The emulator answers far more services than the menu shows, and that is deliberate.
An entry is a promise that something is behind it, so two things earn one: an
**official mark**, and a **page** — the generic resource list, or purpose-built
pages of its own. A name that opens a
page which redirects straight back to All services is worse than no name at all, so
the services Emuplane has not built for are reachable over the wire only. The
[coverage pages](/docs/reference/) record what each of them answers.

That leaves fifteen entries. Each opens a **resource list** the console reads —
buckets, instances, queues, functions, users, repositories, log groups, and so on,
one *kind* per row. Actions belong to the service that has been built for: S3, IAM,
ECR, DynamoDB, Lambda and CloudWatch Logs carry their own, and every other page
stays read-only until its own actions land. S3 Tables and S3 Files are children of S3
with pages of their own. A function opens on its configuration, versions, aliases,
triggers, tags and a test event; a log group opens on its streams and a bounded
window of events.

**All services** also links to the **Service catalogue**, a read-only audit of every
service the emulator advertises. Each row names the emulator's group and marks the
surfaces the console carries it on — console actions, the generic resource browse,
an official mark, a dedicated test module and a coverage page — with a link to that
page. It changes nothing about the menu: it is the inventory the short list is drawn
from, and the place to check whether a service the menu leaves out has a page or a
test before asking for one.

![All services: the fifteen entries, each with an official mark](/img/services-menu.png)

<figure>
  <figcaption>Fifteen entries, grouped by kind. Each one has an official mark and a
  page behind it; a service the emulator answers but Emuplane has not built for is
  not offered here.</figcaption>
</figure>

```mermaid
flowchart TB
  nav["Navigation"] --> svc["Service page"]
  svc --> browse["Resource list: what the emulator holds"]
  svc --> actions["The service's own actions, once its page is built"]
  browse --> reader["signed read, as the account root"]
  actions --> exec["the AWS call, as the account root"]
```

## Account and About

**Account** and **About** sit under every service list, on every page. Account is the
account itself — Emuplane's own record of its name, contact block and colour, the
regions it answers, and the **Close account** action. The name defaults to
*MiniStack Local Account* and is not taken from the sign-up details; the account root
edits it, the contact fields and the colour in place. Closing suspends the account at
once and schedules its deletion after `EP_ACCOUNT_CLOSE_DAYS` (60 by default). Access
keys have their own page, **Security credentials**, in the account menu.

**About** is the instance's own page: the Emuplane and backend versions, the API
version, whether the emulator answers and which version it reports, how many services
are answering, how long the control plane has been up, and the addresses it serves.
Home deliberately carries none of that — it is about the account's work, not about
the process serving it.

![The Account page: Account details, Contact information and the emulator's regions](/img/console/account.png)

<figure>
  <figcaption>Billing and Cost Management › Account: the name, contact block and
  colour are Emuplane's and editable by the account root; the regions are the
  account's opt-in list, and **Close account** schedules the deletion.</figcaption>
</figure>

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

## S3

![The buckets page: every bucket in the account, each row carrying its own region](/img/console/buckets.png)

Two pages carry the console's own shape rather than the emulator's:

| Page | What it is |
| --- | --- |
| **Buckets** | Every bucket across the account's enabled regions, each row carrying its own region. |
| **Bucket** | The console's tabs: Objects, Properties, Permissions, Management, File systems, Access Points. |
| **Object** | Content, Tags, Annotations, Object Lock — each read on its own. |
| **Access Points** | General purpose, Multi-Region and Object Lambda, each tab read from the region (or the one region) that serves it. |

![One bucket's Objects tab: the folder listing, the selection toolbar and the folder's incomplete uploads](/img/console/bucket-objects.png)

[S3](/docs/guides/s3) covers what each of those does, with a screenshot of every
tab; [S3 coverage](/docs/reference/s3-coverage) records which operations are
reachable and which are not.

## ECR

ECR is the third purpose-built section, laid out as AWS's: a *Private registry*
sidebar with **Repositories** and **Registry**, a searchable repositories table with
*View push commands*, *Actions › Delete* and *Create repository*, and a create page in
AWS's three blocks.

![The private repositories page: each repository's URI, creation time, tag mutability and encryption](/img/console/ecr-repositories.png)

| Page | What it is |
| --- | --- |
| **Private repositories** | Every repository `DescribeRepositories` answers, with its URI and creation time. |
| **Create private repository** | Name, tag mutability and scan-on-push. |
| **Repository** | Summary, Images, Lifecycle policy, Permissions, Repository tags. |
| **Registry** | Registry id, URI and whether replication is configured. |

Summary edits the two settings ECR allows; lifecycle policy builds a rule from a form
and writes the stored JSON; tags edit one key and value at a time.

Image sizes are the control's own reading: the emulator's `imageSizeInBytes` is the
manifest's length, so the control sums each image's config and layers.
`EP_IMAGE_SIZE_CACHE_SECONDS` reuses that reading and is off by default.

The registry address is the **gateway's** host with the tenant in the path,
`<gateway host>/<account>/<region>/<repository>`, so one name and certificate serve
every account. [The registry](../guides/registry.md) covers the address and login;
[ECR coverage](/docs/reference/ecr-coverage) records the 19 operations the console
reaches and the seven it does not — the docker client's push, pull and layer upload,
and `GetAuthorizationToken`, whose password the page shows as push commands.

## DynamoDB

DynamoDB is the fourth purpose-built section, laid out as AWS's: a **Tables** list
with capacity mode, index count, item count and total size read from
`DescribeTable`; a create form; and a table page whose header carries
**Explore table items**.

| Page | What it is |
| --- | --- |
| **Tables** | Every table `ListTables` answers, described for its capacity mode, indexes, item count and size. |
| **Create table** | Name, partition key and an optional sort key, each with a type. |
| **Table › Settings** | General information, read/write capacity, time to live, point-in-time recovery and the table's tags. |
| **Table › Explore items** | Scan or query, get one item by key, and create, update, delete or batch-write items, with the columns named from the attributes each item carries. |
| **Table › Indexes** | Global and local secondary indexes with status, keys, projection, size and item count. |

Item forms take a flat JSON object: strings, numbers and booleans become `S`, `N` and
`BOOL`, and a query matches the key attributes it names. [DynamoDB coverage](/docs/reference/dynamodb-coverage)
records the 18 operations the console reaches and the nine it does not — the Kinesis
streaming destinations, `UpdateTable`, `DescribeEndpoints`, and the batch-read and
transaction calls.

## IAM

IAM is the second purpose-built section. Its sidebar is the AWS one: a dashboard,
Roles, Policies, IAM users, IAM user groups, Identity providers, Server
certificates, Account settings and the Credential report. Every identity row opens
its own window with tabs, and every advertised operation is reachable as a click.

![The IAM dashboard: security recommendations for the signed-in identity, the account card with the IAM users' sign-in URL and the resource counts](/img/console/iam-dashboard.png)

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

![The IAM users page: the users the emulator holds, a console sign-in column, and MFA per user](/img/console/iam-users.png)

![The Roles page: each role's trusted entity and path](/img/console/iam-roles.png)

[IAM](../guides/iam.md) covers the dashboard, every identity window and its tabs
with a screenshot of each; [IAM coverage](/docs/reference/iam-coverage) records all
98 advertised operations and its separate GUI and CLI journey statuses.

## Where the console is deliberately plain

A page never invents a control the backend cannot carry. Directory buckets,
Storage Lens and S3 Metrics are absent rather than empty; a failed read is an error
alert, not a zero-row table.
