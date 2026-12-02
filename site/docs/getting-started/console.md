---
sidebar_position: 2
title: The console, page by page
---

The console is the reason Emuplane exists: every claim it makes is backed by a
read the console can actually perform. A page that cannot read something says so
instead of showing an empty table.

![The console home page: recently visited services, the welcome panel, usage and the two endpoints](/img/console/console-home.png)

<figure>
  <figcaption>Console Home is a grid of widgets, every one of them a read: the
  services this account has opened, the account's resource counts, and the
  addresses to point a CLI at. The instance's own readings — versions, backend,
  emulator reachability and uptime — live on <b>About</b>, not here.</figcaption>
</figure>

## The frame

- **Region menu** (top bar) — sets the region every page acts in, and follows
  into the URL, so a page you can see is a page you can bookmark.
- **Navigation** — services down the side, and only those with a page behind them:
  S3 and its sub-pages, IAM's and ECR's own console sections, and the resource list
  every other service opens. A name with nothing behind it is not offered. The
  request inspector has no entry; its page is `/traffic`.
- **Account menu** — the signed-in account's ID, name and alias, links to Account,
  Organization (the About page) and Security credentials, multi-session switching,
  and Sign out.

Signing out is a real session revocation, and a wrong password is answered as a
wrong password rather than as "your session expired".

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
one *kind* per row. Actions belong to the service that has been built for: S3, IAM
and ECR carry their own, and every other page stays read-only until its own actions
land. S3 Tables and S3 Files are children of S3 with pages of their own.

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
account itself — its name and ARN, the emulator's contact block, and the regions it
answers — read from the account API rather than from Emuplane's own records. Access
keys have their own page, **Security credentials**, in the account menu.

**About** is the instance's own page: the Emuplane and backend versions, the API
version, whether the emulator answers and which version it reports, how many services
are answering, how long the control plane has been up, and the addresses it serves.
Home deliberately carries none of that — it is about the account's work, not about
the process serving it.

![The Account page: Account details, Contact information and the emulator's regions](/img/console/account.png)

<figure>
  <figcaption>Billing and Cost Management › Account: four account operations, shown
  as they answer. The account name and contact details are the emulator's, and
  read-only.</figcaption>
</figure>

## Request inspector

The console's own traffic page answers the question a failed Terraform apply leaves
open: what did the client actually send, what came back, and how long did it take.
`/traffic` lists what the **gateway** saw, newest first — time, method, service,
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

ECR is the third purpose-built section, laid out as AWS's own is: a *Private
registry* sidebar with **Repositories** and **Registry**, a repositories table with
search, *View push commands*, *Actions › Delete* and *Create repository*, and a
create page in the same three blocks AWS uses — general settings, image tag
settings and encryption.

| Page | What it is |
| --- | --- |
| **Private repositories** | Every repository `DescribeRepositories` answers, with its URI and creation time. |
| **Create private repository** | The name (with the registry's own URI prefix), tag mutability and scan-on-push. |
| **Repository** | Tabs, in the console's order: Summary, Images, Lifecycle policy, Permissions, Repository tags. |
| **Registry** | The registry id, its URI and whether replication is configured. |

[ECR coverage](/docs/reference/ecr-coverage) records the 19 operations the
console reaches; the seven it does not are the docker client's own push, pull and
layer upload, and `GetAuthorizationToken`, whose password the page shows as push
commands.

Summary is the repository as it is — ARN, URI, mutability, encryption, scan
setting — with *Edit* for the two settings ECR lets change. Lifecycle policy
builds a rule from a form (priority, tag status and filters, match criteria, action)
and writes the policy JSON the emulator stores; Repository tags edits one key and
value at a time rather than a JSON document.

Image sizes are the control's own reading, not the emulator's: an image's
`imageSizeInBytes` there is the manifest document's length, so the control sums each
image's config and layers from the manifests the repository holds.
`EP_IMAGE_SIZE_CACHE_SECONDS` reuses that reading for a large repository and is off
by default, so a push shows its size on the next page load. The page links to the
console guide, the registry guide and the coverage page from the bottom of the
repository list.

The registry address the pages show is the **gateway's** own host with the tenant in
the path — `<gateway host>/<account>/<region>/<repository>` — because the gateway serves
the registry protocol too: a `docker push` names its account and region there, the
gateway checks both, and the request is recorded by the request inspector like any
other. The account is a path segment rather than a hostname prefix, so one name and one
certificate serve every account. [The registry](../guides/registry.md) covers the
address, the login and what a client needs.

## IAM

IAM is the second purpose-built section. Its sidebar is the AWS one: a dashboard,
the five identity lists, account settings, the credential report and the API
explorer for everything the pages do not draw.

![The IAM dashboard: security recommendations for the signed-in identity, the account card with the IAM users' sign-in URL, the resource counts and the virtual MFA devices](/img/console/iam-dashboard.png)

| Page | What it is |
| --- | --- |
| **IAM users** | Every IAM user the emulator holds, with groups, MFA and whether it can sign in to this console; create, delete and set a password. |
| **Roles** | Each role's trusted entity and path, with create and delete. |
| **Policies** | AWS-managed and customer-managed policies, attachment counts and descriptions. |
| **Groups / Identity providers** | Members and attached policies; OIDC and SAML providers by type. |
| **Account settings** | The emulator's password policy and its account alias (the sign-in URL carries it). |
| **Credential report** | Generated and downloaded as the CSV the emulator answers. |

![The IAM users page: the users the emulator holds, a console sign-in column, and MFA per user](/img/console/iam-users.png)

![The Roles page: a service role, a service-linked role, a cross-account trust, an OIDC trust and two instance-profile roles, each with its path](/img/console/iam-roles.png)

[IAM coverage](/docs/reference/iam-coverage) records every advertised operation,
which of them the console reaches, and the test that exercises it.

## Where the console is deliberately plain

A page never invents a control the backend cannot carry. Directory buckets,
Storage Lens and S3 Metrics are absent rather than empty; a failed read is an error
alert, not a zero-row table.
