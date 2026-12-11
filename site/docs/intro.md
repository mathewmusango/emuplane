---
sidebar_position: 1
title: Emuplane
hide_title: true
---

<p align="center">
  <img className="banner-light" src={require('@site/static/img/banners/emuplane.png').default} alt="Emuplane — the console, control API and gateway for AWS-compatible emulators" width="100%" />
  <img className="banner-dark" src={require('@site/static/img/banners/emuplane-dark.png').default} alt="" width="100%" aria-hidden="true" />
</p>

Emuplane is a **console, control API and gateway in front of an emulator of the AWS APIs**.
It is the endpoint your tools sign their requests against — and where the parts of the
emulator a CLI cannot show you become readable: the accounts you sign in to, the regions
each account has enabled, the access keys you hand to a tool, and the pages where a
bucket, an object or an access point is read rather than inferred.

```mermaid
flowchart LR
  cli["Your tools<br/>aws-cli, terraform, SDKs"] -->|SigV4| ep["Emuplane<br/>:4570"]
  browser["Your browser"] -->|session cookie| ep
  ep -->|/console, /api| ctl["Console + control API"]
  ep -->|every other path| gw["Gateway"]
  gw -->|forwarded request| emu["Emulator<br/>MiniStack"]
```

One host serves the three namespaces on `:4570`; the Helm charts can split the
console and the gateway into their own services, and the gateway then keeps `:4571`.

## What it is

| Piece | What it does |
| --- | --- |
| **Gateway** | The SigV4 front door for your tools, and the only door to the emulator: it resolves the account from the access key, turns on a region the catalogue carries the first time it is used, refuses one outside it, and forwards the request. The console sends its service calls through it too, the same path a tool takes. |
| **Control plane** | Accounts, users, sessions, access keys, region enablement, and its own state — kept in the emulator's DynamoDB, so there is no separate database to run. |
| **Console** | A React + Cloudscape UI: a region menu, service pages, the S3 pages, the request inspector and the sign-in screens. |

Nothing is seeded. The first account is made at `/console/signup`, and the deployment's
credentials are two tokens: the API bearer token comes from `EP_API_TOKEN` (or a Secret) or is
minted once inside the container (`python /app/api_token.py`), and the gateway's signing key
comes from `EP_CONTROL_TOKEN` (or the chart's generated Secret).

![Console Home: recently visited services, the welcome panel, usage and the two endpoints](/img/console/console-home.png)

<figure>
  <figcaption>Not a mock-up of AWS: each panel is a call the control plane made as the
  account's root, with what the emulator answered. The instance's own readings —
  versions, backend health, uptime — are on <b>About</b>.</figcaption>
</figure>

## What it is not

- **Not an emulator.** The emulator is a separate project; Emuplane talks to it
  through one URL. [MiniStack](https://github.com/ministackorg/ministack) is the
  verified backend in this cycle (1.5.47-full). Another emulator that speaks the same
  protocol would point at the same URL; nothing else is verified. AWS's own local emulator,
  [AWS Emulator](https://docs.aws.amazon.com/emulator/), is a different product
  with a different model: Emuplane neither wraps it nor claims compatibility
  with it.
- **Not a proxy to real AWS.** It is a local lab: no credential leaves the box.
- **Not production infrastructure.** A control plane for a lab, sized to run
  beside the emulator — one host, or the role images on a small cluster.

## Where to go next

- [Quickstart](/docs/getting-started/quickstart) — two containers, one sign-in,
  one bucket.
- [Architecture](/docs/concepts/architecture) — what runs where, and which
  component owns which rule.
- [Beyond the emulator](concepts/extensions.md) — what Emuplane adds that the
  emulator has no opinion about, MFA delete included.
- [S3](/docs/guides/s3) — the pages, and what each one is allowed to claim.
- [Running Kubernetes](/docs/deployment/kubernetes) — manifests, Kustomize, the
  charts and an Argo CD Application, or install the published charts from
  `oci://ghcr.io/mathewmusango/charts`.
- [Coverage](/docs/reference/) — every service the emulator advertises, how many of
  its operations Emuplane tests, and a page for each one.
- [Control API](/docs/reference/control-api) — the routes the console calls, and
  how to call them yourself.
