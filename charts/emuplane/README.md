# emuplane

[Emuplane](https://mathewmusango.github.io/emuplane/) is a console, control API and gateway
in front of an AWS-compatible emulator — [MiniStack](https://github.com/ministackorg/ministack)
today. This chart installs the control plane as the three workloads Kubernetes runs:
the bootstrap Job that creates Emuplane's own tables, the SigV4 gateway on :4571, and the
console on :4570, plus the shared ConfigMap and Secret they mount.

The emulator is the separate
[`ministack`](https://artifacthub.io/packages/helm/emuplane/ministack) chart. A Helm release
lives in one namespace, and the emulator's `docker:dind` sidecar needs `privileged`, so the
default is two releases.

This package is an official package on
[Artifact Hub](https://artifacthub.io/packages/helm/emuplane/emuplane).

## Prerequisites

- A Kubernetes cluster
- Helm 3
- The emulator reachable from the control namespace

## Usage

The chart is distributed as an [OCI Artifact](https://helm.sh/docs/topics/registries/) as
well as via a traditional [Helm repository](https://helm.sh/docs/topics/chart_repository/).

- OCI Artifact: `oci://ghcr.io/mathewmusango/charts/emuplane`
- Helm Repository: `https://mathewmusango.github.io/emuplane/charts` with chart `emuplane`

### Install

```console
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backend.host=ministack.ministack.svc.cluster.local:4566
```

Pin a version with `--version X.Y.Z`, or install from the Helm repository with
`helm repo add emuplane https://mathewmusango.github.io/emuplane/charts`.

`global.backend.host` is required; the chart has no emulator of its own. The shared
ConfigMap sets `EP_STORE_URL` to that address, so the console and the bootstrap Job read
their own tables directly instead of through the gateway.

### Workloads

The chart always renders the same three workloads — there is no all-in-one alternative:

- `emuplane-bootstrap` — a Job, sync-wave 1; its name carries a hash of its inputs, so a new
  release runs it again. Image: `ghcr.io/mathewmusango/emuplane/bootstrap`.
- `emuplane-gateway` — the Deployment on :4571. Image: `ghcr.io/mathewmusango/emuplane/gateway`.
- `emuplane-web` — the console on :4570, waiting for the gateway. Image:
  `ghcr.io/mathewmusango/emuplane/web`.

Each image is tagged with the chart's `appVersion`. Per-workload values live under `web:`,
`gateway:` and `bootstrap:`.

## Configuration

Every value, with an example beside each empty one, is in
[`values.yaml`](https://github.com/mathewmusango/emuplane/blob/main/charts/emuplane/values.yaml).
The reference is [Helm values](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes-values/).

To mount a ConfigMap you already manage, set `global.configMap.create: false` with its `name`;
the [Kubernetes guide](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
lists its keys. An inline `global.mail.password` creates `<release>-smtp-password`;
`global.mail.passwordSecret` mounts a password key you own, and `global.mail.existingSecret`
mounts a full mail Secret (for example `<release>-smtp`).
`global.tokens.api` and `global.tokens.control` are two independent credentials: each defaults
to `mode: auto` (the Job writes `<release>-api-token` / `<release>-control-token` once), or takes
`secretName`/`secretKey` when you would rather manage it.

### Metrics and OpenTelemetry

Each `emuplane-web` and `emuplane-gateway` pod serves Prometheus text at `/metrics` only.
Metrics belong to the cluster's infra admins and are never routed through the Gateway or
Ingress; scrapers such as Alloy and Prometheus use the pod-local `/metrics`, and the chart
ships no Collector or Operator. Set `monitoring.metrics.token` (creates
`<release>-metrics-token`) or `monitoring.metrics.tokenSecret` (+ `tokenKey`, default
`token`) to require a Bearer or Basic token; leave both empty for unauthenticated metrics.
The optional OTLP/HTTP JSON push (to a separate Collector on port `4318`, not gRPC `4317`)
is configured by `monitoring.otel`: `endpoint`, `metricsEndpoint`,
`protocol`, `metricsProtocol`, `serviceName`, `metricsExporter`, `sdkDisabled`, `headers`,
`resourceAttributes`, `exportIntervalMillis` and `timeoutMillis`. An empty endpoint starts no
exporter (the `/metrics` endpoint stays available); `monitoring.otel.sdkDisabled=true` disables it
explicitly. No collector is shipped — add its egress to the workload `networkPolicy` and keep
collector credentials in `extraEnvFrom`.

## Uninstall

```console
helm uninstall emuplane --namespace emuplane
```

The emulator's data lives in its own release and is not removed here.

## Documentation

- [Running Kubernetes](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
- [Source code](https://github.com/mathewmusango/emuplane)
- [Issues](https://github.com/mathewmusango/emuplane/issues)
