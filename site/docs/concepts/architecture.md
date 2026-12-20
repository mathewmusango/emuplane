---
sidebar_position: 1
title: Architecture
---

Four processes matter, and two are Emuplane's: your tools, the gateway, the console
and control plane, and the emulator. The console reaches the emulator through the
same gateway, so no console read skips its rules.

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

1. **Which account?** The access key names one account; an unknown key is refused.
   A keyless request is forwarded only for S3, where the bucket policy decides.
2. **Is its region served?** A signing region outside the catalogue is
   `403 AccessDenied` at the gateway. A catalogue region is enabled for the account
   the first time it is used.
3. **Forward.** Everything else the emulator decides.

The gateway checks the request's shape, not the secret behind it: it routes on the
credential's account and region, and the emulator decides the rest. With `AUTH=true`
the emulator verifies every signature and trusts the root key Emuplane signs with.
`EP_GATEWAY_AUTH=on` makes the gateway verify SigV4 itself as a second layer; the
Helm charts and compose files set it on, and a bare process defaults to off. A root
key is trusted by name, so treat account ids as sensitive and **keep `:4566` off any
network you do not control**. The control's service calls take this path too, signed
as the signed-in principal; its own store reads go direct.

## Two ways in, one door

| | Console | A tool |
| --- | --- | --- |
| Address and proof | `:4570/console`, a session cookie | `:4570`, SigV4 with an access key (role split: gateway on `:4571`) |
| Identity at the gateway | the signed-in principal | the account the key names; an IAM user's policies are enforced by the emulator |
| Open without a credential | `/health`, `/readyz`, `/metrics` (opt-in auth with `EP_METRICS_TOKEN`), and `/console/signup` until sign-up is turned off | an S3 request its bucket policy allows; `ListBuckets` is refused at the gateway |

With `EP_GATEWAY_AUTH=on` (the deployment default), the gateway refuses an anonymous
call, an unknown key and a wrong signature before forwarding.

## The control plane owns the rest

Accounts, users, sessions, access keys, region enablement, registries and settings
live in the emulator's DynamoDB, one table per store, prefixed `emuplane-`:

| Table | Holds |
| --- | --- |
| `emuplane-accounts`, `emuplane-users` | accounts, enabled regions, root and IAM users |
| `emuplane-sessions`, `emuplane-resets` | live sessions and single-use reset links |
| `emuplane-owners`, `emuplane-settings` | resource-name claims, deployment settings, bearer token hash |
| `emuplane-buckets`, `emuplane-bucket_nodes` | the console's bucket and node registry |
| `emuplane-cells`, `emuplane-principals`, `emuplane-audit` | substrate records |

There is no database container, no data volume and nothing on the host: the console
is stateless, so replacing the container costs nothing. The `emuplane` CloudFormation
stack creates the tables; the `bootstrap` job applies and reconciles it on every up.
The control refuses to start on a missing table.

The console asks the emulator for the resource it is showing rather than rendering a
listing twice, so a failed read is an **error**, never an empty table, and a control
the backend cannot carry is **absent**, never disabled-looking.

Nothing in Emuplane talks to real AWS. There is no egress rule, no credential store
and no forwarding to a public endpoint; the only outbound call is optional
password-reset mail.

## Topology

```mermaid
flowchart LR
    client[AWS client / terraform] -->|gateway, /| control[emuplane]
    control -->|"every region, every account"| node[the emulator]
    browser[browser] -->|/console, /api| control
```

**There is exactly one emulator.** It is a single process in which each request
carries a region (from the SigV4 scope) and an account (from the access key), with
state partitioned by both. Regions and accounts are configuration, not containers.

| What | Where it comes from | Configured by |
| --- | --- | --- |
| Region | the SigV4 scope, else the backend's own region setting | per-account opt-in |
| Account | the access key, else the backend's account setting | the control's account store |
| State | partitioned per account and region for S3 | the emulator image |

The emulator is never published on the host: the gateway reaches it at
`EP_BACKEND_URL`, which on a shared compose network is the emulator's service name.

## What the gateway adds

- **One account-wide bucket-name registry:** `CreateBucket` is reserved atomically
  and recorded against the account; a second claim gets `409 BucketAlreadyExists`.
  A successful `DeleteBucket` releases the name. The registry is rebuilt from the
  emulator's `ListBuckets` at startup, on `POST /api/refresh`, and by the poller; an
  unreadable inventory is kept and marked stale.
- **The last 500 requests in memory** — method, path, service, operation, status,
  duration and sizes, with header and query values left out. The console's
  [Request inspector](../getting-started/console.md#request-inspector) reads it.
  In the all-in-one image the console reads it in-process; in the split deployment
  the console has no record of its own and reads the gateway's over the internal
  `/_emuplane/traffic` route, authenticated with the deployment's control token.
- **MFA delete end to end** through `PutBucketVersioning` / `GetBucketVersioning`
  (root-only, `x-amz-mfa`), enforced on version deletes and read back even though
  the emulator never answers it.
- **A `503 ServiceUnavailable`** when the emulator is down, instead of hanging.
