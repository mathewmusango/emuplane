---
sidebar_position: 3
title: The registry
---

The ECR pages show one address, and it is the only one a Docker or Podman client
should be given. This page says what that address is made of, and what a client needs.

Throughout, `emuplane.example.com` stands for your gateway's own host name — the one
`EP_GATEWAY_URL` points at.

## The address

```text
emuplane.example.com/111122223333/us-east-1/my-app
```

Three parts, in this order:

| Part | What it is |
| --- | --- |
| `emuplane.example.com` | the **gateway's** host — the same name clients sign against |
| `111122223333` | the **account**, as ECR names it |
| `us-east-1` | the **region**, so a client can name a repository the console cannot see |

The account and region travel in the **path**, not in the host. That is the one place
Emuplane differs from AWS, which puts them in the hostname
(`111122223333.dkr.ecr.us-east-1.amazonaws.com`). The trade is deliberate: one host
means one DNS record and one certificate for every account, instead of a wildcard per
region — and the two segments are exactly the two scopes the console shows.

The console builds the address from `EP_GATEWAY_URL`, so changing that one setting
changes the registry address, the push commands and the repository URIs together.
Nothing in the console or the docs names a deployment's domain, and a test keeps it
that way.

<Figure
  src="/img/console/ecr-repositories.png"
  alt="ECR Private repositories: the orders-api repository and its URI emuplane.example.com/111122223333/us-east-1/orders-api, with View push commands"
  caption="ECR › Repositories: the repository URI is the registry address."
/>

## Logging in

The login names the **host** alone — there is no account to log in to, and no setting
to make:

```bash
aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin emuplane.example.com
```

`aws ecr get-login-password` is an ECR API call, so it needs its own endpoint: point
the CLI at the gateway (`endpoint_url` in the profile, or `--endpoint-url`) and sign
with a key the emulator accepts — one minted on **Security credentials**.

```ini
# ~/.aws/config
[profile emuplane]
region = us-east-1
endpoint_url = https://emuplane.example.com
```

```bash
aws ecr get-login-password --profile emuplane \
  | docker login --username AWS --password-stdin emuplane.example.com
```

`GET /v2/` is the ping a client sends before it authenticates, and it names no tenant —
so the gateway judges that password against the accounts it holds. A wrong password
fails at the login, not at the first push.

## Pushing and pulling

```bash
docker build -t my-app .
docker tag my-app:latest emuplane.example.com/111122223333/us-east-1/my-app:latest
docker push emuplane.example.com/111122223333/us-east-1/my-app:latest
docker pull emuplane.example.com/111122223333/us-east-1/my-app:latest
```

The View push commands dialog prints the build, tag and push for a repository, with
`<tag>` left as a placeholder — the same dialog serves every tag. The account and region
are already in the address it prints.

**Certificates.** Because the host is the gateway's own name, a normal certificate for
that name is enough — no wildcard, and no verify flag. A lab that serves its own
certificate needs that CA trusted (`/etc/docker/certs.d/<host>/ca.crt` for Docker;
Podman reads the system store, or `--tls-verify=false` for a one-off).

## What the gateway does with the request

Before forwarding, it reads the account and region from the first two path segments,
refuses an account it does not know and a region outside the catalogue (a catalogue
region is added to the account on first use), and requires the Basic credential
`aws ecr get-login-password` issues. The request is then rewritten into the shape the
emulator reads and forwarded, and recorded by the request inspector, so a failed push
is a row in `/console/traffic` with its status and duration.

## What to read next

- [`limits.md`](../reference/limits.md) — the address is Emuplane's, not AWS's, and
  what the emulator itself reports is not a URL you can push to.
- [`console.md`](../getting-started/console.md) — the ECR pages themselves.
