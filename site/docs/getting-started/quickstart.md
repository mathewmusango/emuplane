---
sidebar_position: 1
title: Quickstart
---

The all-in-one image runs as one container: the gateway and the console are two
servers in the same image, and the state they own lives in the emulator's DynamoDB.
The emulator itself is yours to run — MiniStack is the reference; another emulator
that speaks the same API would work, but nothing else is verified.

## What you need

- **An emulator** reachable from the Emuplane container, **with authentication
  enabled**. MiniStack on port `4566` is the reference setup, and it needs
  `AUTH=true`: the control probes it with an unknown key and refuses to start if
  the emulator answers, because an emulator that skips signatures enforces no key
  and no policy, so a front door in front of it would be decoration. The bundled
  stack sets it in `docker-compose.all.yml`; an emulator of your own needs it
  passed the same way.
- **A container runtime** with compose: podman or docker.
- **Three settings, two of them required** — `EP_CONSOLE_URL` and
  `EP_GATEWAY_URL`, the addresses a browser and a client use, and
  `EP_BACKEND_URL`, which names the emulator as the container sees it:

```bash title=".env"
EP_BACKEND_URL=http://ministack:4566
EP_CONSOLE_URL=http://localhost:4570/console
EP_GATEWAY_URL=http://localhost:4570
```

The control refuses to start without the two addresses; `EP_BACKEND_URL` is the one
that has to name the emulator correctly. The backend's name and version are read
from the emulator itself, and Emuplane's own version comes from the image, so
neither is a setting to get wrong.

## Pull it

The image is published to the GitHub Container Registry: [ghcr.io/mathewmusango/emuplane](https://github.com/mathewmusango/emuplane/pkgs/container/emuplane). Every release tags its image twice — the version as written and with a `v` in front — and both point at the same digest, so a tag copied from the release page works as written.

```bash
docker pull ghcr.io/mathewmusango/emuplane:latest     # the newest release
```

The compose files pin the current version, so bringing the stack up never changes
the image under you; `latest` is there for a quick look at the newest release.

## Start it

The whole stack — MiniStack, its first-setup job and the control — fits in one
file:

```bash
cp .env.all.example .env.all
docker compose --env-file .env.all -f docker-compose.all.yml up -d
```

The emulator is internal to that network and never published; the console answers
on `http://localhost:4570/console` and the gateway — the emulator's own root — on
`http://localhost:4570`.

Already running an emulator? The container has to be able to **reach** it, and
`EP_BACKEND_URL` names it the way the container sees it:

- **It runs as a container.** Put it on a network this stack joins and name it:
  `EP_BACKEND_URL=http://ministack:4566`.
- **It runs on the host.** It must listen on more than loopback — publishing
  `127.0.0.1:4566` is not reachable from a container. Then use
  `http://host.containers.internal:4566` on Podman, or
  `http://host.docker.internal:4566` on Docker Desktop (Docker on Linux needs an
  `extra_hosts` entry of your own).

```bash
cp .env.example .env      # set EP_BACKEND_URL
docker compose up -d
```

Either way, the compose `depends_on` runs the `bootstrap` service to completion
before the control starts. Bootstrap applies
`bootstrap/template.yml` as the `emuplane` stack — the DynamoDB tables Emuplane
keeps its own accounts and sessions in — and is idempotent. **The control refuses
to serve if those tables are missing**, rather than starting and failing on the
first login.

By hand, the same thing — name the file you are using:

```bash
docker compose --env-file .env.all -f docker-compose.all.yml run --rm bootstrap
docker compose --env-file .env.all -f docker-compose.all.yml up -d emuplane
```

With the default `docker-compose.yml`, drop both flags.

One port is published on loopback only, and the path says which half answers:

| Path | What it is |
| --- | --- |
| `/console` | The console |
| `/api` | The control API |
| everything else | The emulator, as the gateway serves it |

The role split (`docker-compose.roles.yml`) publishes the console on `4570` and the
gateway on `4571` instead.

## The first account

Nothing is seeded, so open [localhost:4570/console/signup](http://localhost:4570/console/signup) and
create the first root user. That account owns everything until you add more.

![The sign-in screen: root user or IAM user](/img/sign-in.png)

<figure>
  <figcaption>The sign-in screens mirror the AWS ones: user type, credentials,
  then MFA.</figcaption>
</figure>

## Your first bucket

1. **Sign in** at `/login` with the root user you just made.
2. The **region menu** at the top switches between the regions the account has
   enabled; `us-east-1` always is. **Manage regions** at the bottom of that menu
   opens the full list — switch one on there and it joins the menu.
3. **S3 → Create bucket**. Give it a name and leave the defaults.
4. Open the bucket. Its **Objects** tab is empty because the bucket is.

## Prove it from outside the console

Mint an access key for the account in the console (**the account menu → Security
credentials**), then point the AWS CLI at the gateway:

```bash
export AWS_ENDPOINT_URL=http://localhost:4570
export AWS_ACCESS_KEY_ID=<the key id from the console>
export AWS_SECRET_ACCESS_KEY=<the secret, shown once>

aws s3 ls
aws s3 cp ./README.md s3://<your-bucket>/README.md
```

The gateway resolves the account from the key, adds a catalogue region the first
time a call names it, refuses one outside the catalogue, and forwards the request.
The object you uploaded is now in the console's Objects tab.

## Where next

- [Accessing it: the console and the CLI](/docs/getting-started/access)
- [Deployment: Docker or Podman](../deployment/index.md)
- [The console, page by page](/docs/getting-started/console)
- [Accounts, regions and keys](/docs/concepts/tenancy)
- [What the gateway enforces](/docs/concepts/architecture)
