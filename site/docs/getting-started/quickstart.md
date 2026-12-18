---
sidebar_position: 1
title: Quickstart
---

The all-in-one image runs the gateway, the console and the first-setup job as one
container. Its state lives in the emulator's DynamoDB; the emulator is yours to run.
MiniStack is the reference backend — another emulator that speaks the same API should
work, but nothing else is verified.

## What you need

- **An emulator** reachable from the Emuplane container, running with **`AUTH=true`**.
  The control probes it with an unknown access key and refuses to start when it
  answers: an emulator that skips signatures enforces no key or policy.
  `docker-compose.all.yml` sets `AUTH=true`; set it the same way on your own emulator.
- **Docker or Podman with compose.**
- **Two URLs and a backend URL:**

```bash title=".env"
EP_BACKEND_URL=http://ministack:4566
EP_CONSOLE_URL=http://localhost:4570/console
EP_GATEWAY_URL=http://localhost:4570
```

`EP_CONSOLE_URL` and `EP_GATEWAY_URL` are the addresses a browser and a client use;
the control refuses to start without them. `EP_BACKEND_URL` is the emulator as the
container sees it. Emuplane's version is baked into the image, and the backend's name
and version are read from the emulator, so neither is a setting.

## Pull it

| Image | Contents |
| --- | --- |
| `ghcr.io/mathewmusango/emuplane` | everything: console, gateway and first-setup job |
| `ghcr.io/mathewmusango/emuplane/web` | console and control API |
| `ghcr.io/mathewmusango/emuplane/gateway` | the emulator's front door |
| `ghcr.io/mathewmusango/emuplane/bootstrap` | the first-setup job |

Each package is tagged `X.Y.Z` and `vX.Y.Z` (both point at the same digest) plus
its own `latest`. `docker-compose*.yml` pin the all-in-one version; the Helm charts
run the role images. See [Image and versions](../operations/image-and-versions.md).

```bash
docker pull ghcr.io/mathewmusango/emuplane:0.16.0   # or :latest for the newest release
```

## Start it

The whole stack — MiniStack, the first-setup job and the control — is one file:

```bash
cp .env.all.example .env.all
docker compose --env-file .env.all -f docker-compose.all.yml up -d
```

The emulator is internal to that network and **never published**. The console
answers on `http://localhost:4570/console`; the gateway answers on
`http://localhost:4570`.

Bringing your own emulator? It must be **reachable** from the control container:

- **Emulator in a container:** put it on a network this stack joins and set
  `EP_BACKEND_URL=http://ministack:4566`.
- **Emulator on the host:** it must listen beyond loopback — publishing
  `127.0.0.1:4566` is not reachable from a container. Use
  `http://host.containers.internal:4566` on Podman, or
  `http://host.docker.internal:4566` on Docker Desktop (Docker on Linux needs an
  `extra_hosts` entry).

```bash
cp .env.example .env      # set EP_BACKEND_URL
docker compose up -d
```

Compose runs the `bootstrap` service to completion before the control starts. It
applies `bootstrap/template.yml` as the `emuplane` CloudFormation stack — the
DynamoDB tables Emuplane keeps accounts and sessions in — and is idempotent. **The
control refuses to serve if those tables are missing.**

By hand, same image and flags:

```bash
docker compose --env-file .env.all -f docker-compose.all.yml run --rm bootstrap
docker compose --env-file .env.all -f docker-compose.all.yml up -d emuplane
```

With the default `docker-compose.yml`, drop the `--env-file` and `-f` flags.

The published port is loopback-only, and the path selects the server:

| Path | Served by |
| --- | --- |
| `/console` | The console |
| `/api` | The control API |
| everything else | The emulator, through the gateway |

## The first account

Nothing is seeded. Open
[localhost:4570/console/signup](http://localhost:4570/console/signup) and create the
first root user. That account owns the instance until you add more.

![The sign-in screen: root user or IAM user](/img/sign-in.png)

<figure>
  <figcaption>The sign-in screens mirror the AWS ones: user type, credentials,
  then MFA.</figcaption>
</figure>

## Your first bucket

1. **Sign in** at `/login` with the root user you just made.
2. The **region menu** switches the region every page acts in; `us-east-1` is always
   enabled. **Manage regions** at the bottom opens the full list.
3. **S3 → Create bucket**. Give it a name and keep the defaults.
4. Open the bucket — its **Objects** tab is empty because the bucket is.

## Prove it from outside the console

Mint an access key in **the account menu → Security credentials**, then point the
AWS CLI at the gateway:

```bash
export AWS_ENDPOINT_URL=http://localhost:4570
export AWS_ACCESS_KEY_ID=<the key id from the console>
export AWS_SECRET_ACCESS_KEY=<the secret, shown once>

aws s3 ls
aws s3 cp ./README.md s3://<your-bucket>/README.md
```

The gateway resolves the account from the key, enables a catalogue region the first
time a call names it, refuses a region outside the catalogue, and forwards the
request. The uploaded object appears in the console's Objects tab.

## Where next

- [Accessing it: the console and the CLI](/docs/getting-started/access)
- [Deployment: Docker or Podman](../deployment/index.md)
- [The console, page by page](/docs/getting-started/console)
- [Accounts, regions and keys](/docs/concepts/tenancy)
- [What the gateway enforces](/docs/concepts/architecture)
