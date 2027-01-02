---
sidebar_position: 2
title: Troubleshooting
---

Each entry is a visible symptom and its usual cause, in the order a deployment fails:
console, container, sign-in, CLI, emulator. Quoted messages are the code's wording.

Commands use Docker Compose. On Podman replace `docker compose` with `podman-compose`;
on Kubernetes read `kubectl -n emuplane logs -l app.kubernetes.io/name=bootstrap` and
`kubectl -n emuplane logs deploy/emuplane`.

```mermaid
flowchart LR
  browser["Browser"] --> ep["Emuplane :4570"]
  cli["aws-cli / terraform"] --> ep
  ep -->|/console, /api| ctl["Console + control API"]
  ep -->|other paths| gw["Gateway"]
  ctl -->|signed reads| emu["Emulator"]
  gw --> emu
  boot["bootstrap job"] -->|tables| emu
```

## The console

**About says the backend is `unreachable`.** The control cannot reach the emulator;
the row carries the error. The usual cause is `EP_BACKEND_URL` naming `localhost`,
which inside a container is the container itself. Name the emulator as *the control*
sees it: the service name on a shared network, or `host.containers.internal` /
`host.docker.internal` for one on the host. `/health` is liveness only and answers
`200` while the emulator is down, so **a healthy container is not a working console**
— the About row and a read are the real checks. See
[Deployment](../deployment/index.md) and
[Configuration](../reference/configuration.md).

<Figure
  src="/img/console/about.png"
  alt="About Emuplane: the Emuplane version, the emulator reachable row with the MiniStack version, services answering, uptime, signed-in method and the endpoints"
  caption="About: the instance's own readings. The emulator row is the reachability check; `/health` alone does not prove it."
/>

**The page says "Console not built".** The control runs from a source checkout where
`web/dist` does not exist. Build it with `npm install && npm run build` in `web/` and
restart.

**The container starts and immediately stops.** Check `bootstrap`, not `emuplane`:
the control waits on `depends_on: … service_completed_successfully`, so a failed job
stops the control. `docker compose logs bootstrap` names the reason:

| Message | What it means |
| --- | --- |
| `cannot reach the emulator at <url>` | `EP_BACKEND_URL` is wrong for the container, or the emulator is not up yet |
| `stack emuplane is ROLLBACK_COMPLETE; delete it and re-run` | the stack is in a failed state; `docker compose run --rm bootstrap python /app/bootstrap/apply.py --delete`, then `up -d` |
| `N table(s) already exist without a stack owning them` | the tables predate the stack — CloudFormation will not adopt them. The control runs against them anyway; adopting them means dropping them |
| `the stack is up but these tables are missing: …` | the template and the emulator disagreed; read the stack's events |

**`address already in use` on `4570` or `4571`.** The ports are fixed — the monolith
on `4570`, the role split on `4570` and `4571`. Stop the other stack
(`docker compose down` in its directory).

## Sign-in

**"An account with that name already exists. Choose another account name."** Nothing
is seeded, but accounts live in the emulator's DynamoDB, not the control container.
Sign in instead, or reset the store with
`docker compose run --rm bootstrap python /app/bootstrap/apply.py --drop-tables`,
which deletes **every** account, user, session, key and setting. See
[Architecture](../concepts/architecture.md#the-control-plane-owns-the-rest).

**"That email address already belongs to a principal. One address, one sign-in."**
Addresses are unique across the whole store, not per account.

**"That reset link has expired or was already used."** Links are single-use and live
for `EP_RESET_SECONDS` (default 1800). Request another.

**`/console/forgot` offers a link instead of mailing one.** `EP_MAIL_HOST` is empty,
so mail is off and the reset is an administrator-issued link. Set the relay in
[Configuration](../reference/configuration.md) to turn mail on.

**The sign-in screen rejects an MFA code.** The code is a six-digit TOTP, accepted
within one 30-second step either side. If the right code is refused, the pending
sign-in expired — it lives in the control store for five minutes — so sign in again;
if the device no longer matches, remove and re-enrol it from
the IAM dashboard or the IAM user's MFA tab. See
[Limits](../reference/limits.md#sign-in).

**A session ends sooner than expected.** `EP_SESSION_SECONDS` defaults to 28800 and
extends on activity. A wrong password is answered as a wrong password, not an expired
session.

## The CLI

Most answers come from the **gateway** before the emulator is consulted; the entries
that are not say so. Check `AWS_ENDPOINT_URL` first: it must be the gateway (`:4570`,
or `:4571` in the role split), not the console or emulator. The console's
[Request inspector](../getting-started/console.md#request-inspector)
(`/console/traffic`) lists what the gateway saw for the signed-in account.

**`403 AccessDenied` — "region `eu-west-1` is not enabled for this account".** The
account has not switched the region on: pick it in the console's region menu once. A
signed call naming a catalogue region adds it to the account; a region outside the
catalogue is refused at the gateway. See
[Architecture](../concepts/architecture.md#the-gateway-owns-one-rule-per-request).

**`403 AccessDenied` — "no access key to list buckets for".** `ListBuckets` is
account-scoped, so an anonymous request is refused at the gateway. Set
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. See
[Limits](../reference/limits.md#the-gateway).

**`503 ServiceUnavailable` — "no emulator is configured", or "… unreachable".** The
gateway has nothing to forward to; fix `EP_BACKEND_URL`.

**`409 BucketAlreadyExists` — "Bucket … already exists".** The account-wide name
registry refuses a name in two accounts or regions. Delete the bucket in the owning
account or choose another name.

**`301`, or a bucket missing from `aws s3 ls`.** Buckets are region-scoped and
`ListBuckets` answers per region; sign for the bucket's region. See
[Addressing](../reference/limits.md#addressing).

**Virtual-hosted-style requests behave oddly, or a Terraform plan retries for
minutes.** Use path-style (`s3_use_path_style = true` in the `provider "aws"`
block). Virtual-hosted requests are parsed best-effort, and without path style a
Terraform plan reads `{bucket}.<gateway-host>` and retries instead of failing.
Provider 6.67.0 ignores `AWS_S3_USE_PATH_STYLE`, so the block setting is the one
that takes effect; the S3 backend and `terraform_remote_state` need the same
path-style setting as their own flags. See [Terraform](terraform.md).

**`403 AccessDenied` — "MFA Delete is enabled on this bucket …".** A version delete
or versioning change needs an `x-amz-mfa` header; a bucket delete is refused outright
until the flag is off. Only the header's presence is checked. See
[MFA delete](../reference/limits.md#mfa-delete).

## The emulator

**A `200` is not evidence a feature exists.** An unknown subresource falls through to
the default operation: a bucket `GET` returns a plain listing and an object `GET`
returns the object's bytes, both `200`. Read the document, never the status. Only
`SelectObjectContent` refuses cleanly (`405 MethodNotAllowed`). See
[Limits](../reference/limits.md#the-emulator).

**`413` on an upload.** One request body over 25 MiB is refused; the console's own
uploads go multipart above 8 MiB and stop at 200 MiB per file. Use a client for
anything larger.

**"the configuration is not XML".** The control parses the Object Lambda document
with `defusedxml`, which rejects a `<!DOCTYPE` or `<!ENTITY`. S3 Control's own
documents never carry a DTD; drop it.

**The S3 pages look unpolished on Windows.** S3 on Windows is still under
development; treat it as a report, not a supported behaviour.

## What to collect before reporting

1. The **exact** message, quoted — the gateway's and bootstrap job's sentences are
   unique and indexed here.
2. `docker compose logs bootstrap emuplane` (Podman: `podman-compose logs`; Kubernetes:
   bootstrap Job log and control pod log in the control namespace).
3. The **Request inspector** row (`/console/traffic`): resolved operation, status and
   duration — which layer answered.
4. What **About** says about the backend (reachable, id) and version.
5. Whether the same call works **from the console** — separates a gateway fault from
   an emulator one.

Then open an [issue](https://github.com/mathewmusango/emuplane/issues/new/choose).
