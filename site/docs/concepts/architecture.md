---
sidebar_position: 1
title: Architecture
---

Four processes matter, and two are Emuplane's: your tools, the gateway, the console
and control plane, and the emulator. The console reaches the emulator through that same
gateway, so no console read skips its rules.

```mermaid
flowchart TB
  subgraph tools["Your tools"]
    awscli["aws-cli / SDK"]
    tf["terraform"]
  end

  subgraph ep["Emuplane"]
    gw["Gateway<br/>/ → emulator<br/>access key → account<br/>region served?<br/>forward"]
    ctl["Control :4570<br/>/console, /api<br/>sessions"]
  end

  subgraph backend["Emulator"]
    emu["AWS APIs :4566"]
    ddb["DynamoDB<br/>emuplane tables"]
  end

  awscli --> gw
  tf --> gw
  gw --> emu
  gw -->|accounts, sessions,<br/>keys, settings| ddb
  ctl -->|signed reads| gw
```

## The gateway owns one rule per request

1. **Which account?** The access key names one account, and an unknown key is
   refused. A request with no key is forwarded only for S3, where the bucket's
   policy decides.
2. **Is its region served?** A signing region outside the catalogue is
   `403 AccessDenied` at the gateway, before the emulator is asked. A region in the
   catalogue is switched on for the account the first time it is used.
3. **Forward.** Everything else the emulator decides.

The gateway checks the *shape* of the request, not the secret behind it: it routes
on the credential's account and region, and the emulator decides the rest. With
`AUTH=true` the emulator verifies every signature and trusts the root key Emuplane
signs with, so by default the gateway stays a router with an authorisation rule rather
than an authenticator; `EP_GATEWAY_AUTH=on` makes it verify SigV4 itself (next section).
The Helm charts set it to `on` for every workload, so a Kubernetes install is always
behind the verifier; the variable is a compose-only switch.
The control's service calls take this path too, signed as the signed-in principal, so a console action and a CLI action meet the same rules; the control's own store reads go direct.

## Two ways in, one door

The console and your tools reach that same gateway with different credentials.

| | Console | A tool |
| --- | --- | --- |
| Address and proof | `:4570/console`, a session cookie from the sign-in form | `:4570`, SigV4 with an access key (the role split serves the gateway on `:4571`) |
| Identity at the gateway | the signed-in principal: the account root for a root session, the IAM user's own key otherwise (the account-id marker when `EP_GATEWAY_AUTH=off`) | the account the key names; an IAM user's policies are enforced by the emulator |
| Privilege | the caller's policy, the same as a tool | what the key allows |
| Open without a credential | `/health`, `/readyz`, and `/console/signup` until the console's sign-up setting is turned off | an S3 request its bucket policy allows; `ListBuckets` is refused at the gateway, any other service by the emulator |

The tool path is anonymous until `EP_GATEWAY_AUTH=on`: then the gateway refuses an
anonymous call, an unknown key and a wrong signature before anything is forwarded. A
root-shaped key is trusted by name, so treat account ids as sensitive and keep `:4566`
off any network you do not control; the gateway is a router with an authorisation rule,
not a second authenticator.

## The control plane owns the rest

Logins and credentials are Emuplane state: accounts, their users, their sessions,
their access keys (a row on each user), region enablement, both registries and the
console's settings. All of it lives in the emulator's DynamoDB, one table per
store, prefixed `emuplane-`:

| Table | Holds |
| --- | --- |
| `emuplane-accounts` | accounts, their enabled regions, their root and IAM users |
| `emuplane-users` | the users of every account |
| `emuplane-sessions` | live sessions, keyed by a hash of the token |
| `emuplane-resets` | single-use password-reset links |
| `emuplane-owners` | which account claimed which resource name |
| `emuplane-settings` | deployment settings and the bearer token hash |
| `emuplane-buckets`, `emuplane-bucket_nodes` | the console's bucket and node registry |
| `emuplane-cells`, `emuplane-principals`, `emuplane-audit` | the substrate records |

There is no database container, no data volume and nothing on the host: the
console is stateless, so replacing the container costs nothing.

The tables are created by the `emuplane` CloudFormation stack, applied by the
`bootstrap` job (and reconciled on every up). The control refuses to start on a
missing table rather than serving and failing later, which is why `bootstrap` runs
first and why its failure is fatal.

## Why the console reads rather than trusts

The console asks the emulator for the resource it is about to show — an access
point's report, an object's own tags — rather than rendering a listing twice and
hoping. Two consequences follow, and both are deliberate:

- A read that fails is an **error**, never an empty table.
- A control the backend cannot carry is **absent**, never disabled-looking.

## Where the request path ends

Nothing in Emuplane talks to real AWS. There is no egress rule, no credential
store and no forwarding to a public endpoint; the only outbound call the code
makes is the optional password-reset mail.

## Topology

```mermaid
flowchart LR
    client[AWS client / terraform] -->|gateway, /| control[emuplane]
    control -->|"every region, every account"| node[the emulator]
    browser[browser] -->|/console, /api| control
```

**There is exactly one emulator, and that is the whole point.** The emulator is a
single process in which each request carries a region (from the SigV4 credential
scope) and an account (from the access key), with state partitioned by both.
Regions and accounts are *configuration*, not containers: adding a region or a
second account is a console action plus a client credential.

| What | Where it comes from | Configured by |
| --- | --- | --- |
| Region | the SigV4 scope (`.../us-west-1/s3/aws4_request`), else the backend's own region setting | the per-account opt-in, from the supported set |
| Account | the access key, else the backend's own account setting | the control's account store |
| State | partitioned per account and per region for S3 | the emulator image |

The emulator is never published on the host: the gateway reaches it at
`EP_BACKEND_URL`, which on a shared compose network is the emulator's service name.

## What the gateway adds

Beyond the region rule, the control keeps **one account-wide bucket-name
registry**, keyed by name, so a name cannot exist in two accounts or two regions —
AWS keeps S3 names unique partition-wide.

- `CreateBucket` is **reserved atomically** and recorded against the requesting
  account; a second claim gets `409 BucketAlreadyExists`, whichever account or
  region asks. The one exception is the owner re-creating a bucket in its own
  region: that request is forwarded so the emulator answers AWS's `200` or
  `BucketAlreadyOwnedByYou`.
- `DeleteBucket` on success releases the name.
- The registry is rebuilt from the emulator's `ListBuckets` at startup, on
  `POST /api/refresh`, and by the poller. An inventory that cannot be read is kept
  and marked stale rather than dropped.

It also keeps the **last 500 requests** in memory — method, path, resolved service
and operation, status, duration and sizes, with header and query *values* left out —
and that record is what the console's
[Request inspector](../getting-started/console.md#request-inspector) reads.

It owns **MFA delete** end to end: set and read through `PutBucketVersioning` /
`GetBucketVersioning` (root-only, `x-amz-mfa`), enforced on version deletes, and read
back even though the emulator never answers it. It also records the **owner audit**
row for an S3 create, named by the principal behind the key. The console does neither
itself: it is a client of the same calls.

If the emulator is down the gateway answers `503 ServiceUnavailable` instead of
hanging. A region the instance advertises is enabled on first use and recorded
against the account; a region it does not advertise is always refused.
