<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/public/emuplane-banner-dark.png">
    <img src="web/public/emuplane-banner.png" alt="Emuplane — the console, control API and gateway for AWS-compatible emulators" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://mathewmusango.github.io/emuplane/"><img src="https://img.shields.io/badge/documentation-emuplane-blue" alt="Documentation"></a>
  <a href="https://github.com/mathewmusango/emuplane/pkgs/container/emuplane"><img src="https://img.shields.io/badge/ghcr.io-emuplane-blue?logo=github" alt="ghcr.io"></a>
  <a href="https://artifacthub.io/packages/search?repo=emuplane"><img src="https://img.shields.io/endpoint?url=https://artifacthub.io/badge/repository/emuplane" alt="Artifact Hub"></a>
  <a href="https://www.bestpractices.dev/projects/16933"><img src="https://www.bestpractices.dev/projects/16933/badge" alt="OpenSSF Best Practices"></a>
  <a href="https://securityscorecards.dev/viewer/?uri=github.com/mathewmusango/emuplane"><img src="https://api.securityscorecards.dev/projects/github.com/mathewmusango/emuplane/badge" alt="OpenSSF Scorecard"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/compatibility.yml"><img src="https://mathewmusango.github.io/emuplane/badges/mini-stack.svg" alt="MiniStack: the supported releases"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/tests.yml"><img src="https://mathewmusango.github.io/emuplane/badges/python.svg" alt="python: the tested interpreters"></a>
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="License">
</p>

<p align="center">
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/checks.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/checks.yml?label=Checks" alt="Checks"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/tests.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/tests.yml?label=Tests" alt="Tests"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/stack-smoke.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/stack-smoke.yml?label=Compose" alt="Compose smoke"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/role-smoke.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/role-smoke.yml?label=Role%20smoke" alt="Role smoke"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/docs.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/docs.yml?label=Docs&amp;branch=main" alt="Docs"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/security.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/security.yml?label=Security" alt="Security"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/kubesec.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/kubesec.yml?label=Kubesec" alt="Kubesec"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/kubeconform.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/kubeconform.yml?label=Kubeconform" alt="Kubeconform"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/codeql.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/codeql.yml?label=CodeQL" alt="CodeQL"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/semgrep.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/semgrep.yml?label=Semgrep" alt="Semgrep"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/trivy.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/trivy.yml?label=Trivy" alt="Trivy"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/zap.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/zap.yml?label=ZAP" alt="ZAP"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/zizmor.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathewmusango/emuplane/zizmor.yml?label=Zizmor" alt="Zizmor"></a>
  <a href="https://github.com/mathewmusango/emuplane/actions/workflows/dependabot/dependabot-updates"><img src="https://github.com/mathewmusango/emuplane/actions/workflows/dependabot/dependabot-updates/badge.svg" alt="Dependabot Updates"></a>
</p>

---

Emuplane is not an emulator, and not a replacement for AWS. It is what you put in
front of an emulator like [MiniStack](https://github.com/ministackorg/ministack).

The console and the control API are the front door; accounts, logins and access
keys live in the emulator's DynamoDB, never on the host.

> [!NOTE]
> MiniStack is the only emulator this is tested against. Another one that speaks the
> same protocol points at the same `EP_BACKEND_URL`, but nothing else is verified.

```bash
cp .env.example .env    # EP_BACKEND_URL: the emulator as the container sees it
podman-compose up -d    # or: docker compose up -d
```

The container must reach that address: an emulator container on a shared network
(`http://ministack:4566`), or one on the host listening beyond loopback
(`http://host.containers.internal:4566` on Podman, `http://host.docker.internal:4566`
on Docker Desktop).

The image is `ghcr.io/mathewmusango/emuplane`, published per release:
`docker pull ghcr.io/mathewmusango/emuplane:latest` fetches the newest, and the
compose file names the pinned tag it runs. A release also publishes the role images
(`/web`, `/gateway`, `/bootstrap`) and the Helm charts at
`oci://ghcr.io/mathewmusango/charts`, or from the Helm repository at
`https://mathewmusango.github.io/emuplane/charts`.

Or bring the emulator along: `docker-compose.all.yml` with
`.env.all.example` runs MiniStack (`ministackorg/ministack:1.6.0-full`), the
first-setup job and the control as one stack; `docker-compose.socket.yml` is the same
stack with the container runtime's socket mounted into the emulator, for the services
that start sibling containers (ECS, RDS, DocumentDB, EKS).

`bootstrap` runs first and applies the CloudFormation stack that owns the control's
DynamoDB tables; the console then answers on `http://localhost:4570/console/`.

More: [Quickstart](https://mathewmusango.github.io/emuplane/docs/getting-started/quickstart)
— the emulator first, then the first account and the first bucket.

Nothing is seeded: create the first account at `/console/signup`.

## The console

Sign in, then the services the console has a page for are one click away. Everything
else the instance answers is reachable over the wire.

<p align="center">
  <img src="site/static/img/services-menu.png" alt="All services, after sign-in" width="620">
</p>

## Accessing it

| What | On the host | In the compose network | Behind a proxy |
| --- | --- | --- | --- |
| Console | `http://localhost:4570/console/` | `http://emuplane:4570/console/` | `EP_CONSOLE_URL` |
| Control API | `http://localhost:4570/api/…` | `http://emuplane:4570/api/…` | `EP_GATEWAY_URL/api/…` |
| AWS gateway (emulator) | `http://localhost:4570` | `http://emuplane:4570` | `EP_GATEWAY_URL` |
| Metrics (Prometheus, infra) | `http://localhost:4570/metrics` | `http://emuplane:4570/metrics` | scrape the pod/Service directly |

The compose file serves all three on `:4570`. The Helm charts can split the console
and the gateway into their own services, and the gateway then keeps `:4571`.

`/metrics` is Prometheus text on the console and gateway, unauthenticated by default; set
`EP_METRICS_TOKEN` (or `monitoring.metrics.token` in Helm) to require a Bearer or Basic token.
Set `OTEL_EXPORTER_OTLP_ENDPOINT` (or `monitoring.otel.endpoint` in Helm, OTLP/HTTP on 4318) to
push the same meters as OTLP/HTTP JSON. No collector is shipped.

```bash
export AWS_ENDPOINT_URL=http://localhost:4570
export AWS_ACCESS_KEY_ID=<the key id from the console>
export AWS_SECRET_ACCESS_KEY=<the secret, shown once>
aws s3 ls
```

The host ports bind `127.0.0.1` and the backend is never published — a client wants
the gateway, never the emulator. With `EP_GATEWAY_AUTH=on` (the compose default) the
gateway verifies an issued `AKIA…` key and refuses the 12-digit account id; with it
`off`, the account id is forwarded as the account's root marker.

More: [Accessing it](https://mathewmusango.github.io/emuplane/docs/getting-started/access)
— the per-command form, the region rule, and the two kinds of key.

## Documentation

| Page | What it covers |
| --- | --- |
| [Quickstart](https://mathewmusango.github.io/emuplane/docs/getting-started/quickstart) | two containers, one sign-in, one bucket |
| [The console](https://mathewmusango.github.io/emuplane/docs/getting-started/console) | the frame, the service pages, and what each one can read |
| [Access keys](https://mathewmusango.github.io/emuplane/docs/getting-started/access-keys) | minting a key and using it from the CLI |
| [Architecture](https://mathewmusango.github.io/emuplane/docs/concepts/architecture) | the gateway, the control plane and the emulator |
| [Extensions](https://mathewmusango.github.io/emuplane/docs/concepts/extensions) | what Emuplane adds beyond the emulator |
| [Deployment](https://mathewmusango.github.io/emuplane/docs/deployment) | Docker, Podman and Kubernetes |
| [Guides](https://mathewmusango.github.io/emuplane/docs/guides) | S3, IAM, the ECR registry, Route 53, Terraform and troubleshooting |
| [Control API](https://mathewmusango.github.io/emuplane/docs/reference/control-api) | every console route |
| [Configuration](https://mathewmusango.github.io/emuplane/docs/reference/configuration) | every `EP_` and `OTEL_*` setting |
| [Compatibility](https://mathewmusango.github.io/emuplane/docs/reference/compatibility) | the supported MiniStack releases |
| [Coverage](https://mathewmusango.github.io/emuplane/docs/coverage) | every service and operation, with its test |
| [Limits](https://mathewmusango.github.io/emuplane/docs/reference/limits) | what the gateway and the emulator deliberately do not do |
| [Releases](https://mathewmusango.github.io/emuplane/docs/operations/releases) | how releases are cut and what ships |
| [Contributing](https://mathewmusango.github.io/emuplane/contributing/) | how to report a bug or an idea, and what a pull request has to clear |

## Layout

| Path | What it is |
| --- | --- |
| [`control/`](control) | gateway, console pages, control API |
| [`web/`](web) | the React + Cloudscape console (its own README) |
| [`site/`](site) | the documentation site |
| [`charts/`](charts) | the Helm charts for the control and the emulator |
| [`install/`](install) | the Kubernetes manifests and the Argo CD installs |
| [`bootstrap/`](bootstrap) | the CloudFormation template and first-setup job for the control's tables |
| [`scripts/`](scripts) | the local checks, release tooling and coverage generators |
| [`docker-compose.yml`](docker-compose.yml), [`docker-compose.all.yml`](docker-compose.all.yml), [`docker-compose.socket.yml`](docker-compose.socket.yml) | the container contract and the all-in-one stacks |

## References

- [Issues](https://github.com/mathewmusango/emuplane/issues) — a bug or an idea
- [Discussions](https://github.com/mathewmusango/emuplane/discussions) — a question about how a rule is meant to behave
- [Releases](https://github.com/mathewmusango/emuplane/releases) — release notes, SBOM, checksums and the image digest
- [Changelog](https://mathewmusango.github.io/emuplane/changelog/) — what changed in every release
- [Container registry](https://github.com/mathewmusango/emuplane/pkgs/container/emuplane) — the all-in-one and role images
- [Helm charts](https://artifacthub.io/packages/search?repo=emuplane) — the control and emulator charts on Artifact Hub
- [Security policy](https://github.com/mathewmusango/emuplane/blob/main/.github/SECURITY.md) — how to report a vulnerability privately
- [MiniStack documentation](https://ministack.org/docs/)
- [MiniStack on GitHub](https://github.com/ministackorg/ministack)
- [StackPort (UI inspiration)](https://github.com/DaviReisVieira/stackport)
