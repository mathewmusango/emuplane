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

- A Kubernetes cluster, 1.30 or newer (`kubeVersion: ">=1.30.0-0"`)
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
ConfigMap sets `EP_STORE_URL` to that address for the gateway and the bootstrap Job, the
two workloads with a direct route; the console leaves it empty and reads through the
gateway.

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

Monitoring is signal-oriented. **Metrics pull** (`monitoring.metrics.pull.method`:
`annotations`, `podMonitor` or `serviceMonitor`) scrapes `/metrics` from web and gateway;
metrics belong to the cluster's infra admins and are never routed through the Gateway or
Ingress. Set `monitoring.metrics.pull.token` (creates `<release>-metrics-token`) or
`tokenSecret` (+ `tokenKey`, default `token`) to require a Bearer or Basic token.

**Push** sends OTLP/HTTP JSON (to a Collector on `4318`, not gRPC `4317`): set
`monitoring.endpoint` (base URL; signals derive `/v1/<signal>`) or a signal's own endpoint,
then `monitoring.metrics.push.enabled`, `monitoring.logs.otlp.enabled` and
`monitoring.traces.otlp.enabled` (traces beta). Shared keys: `serviceName`, `protocol`,
`headers` (or `headersSecret`/`headersKey` for a Secret), `resourceAttributes`, `timeoutMillis`,
`sdkDisabled`; per-signal `intervalMillis`;
traces also take `sampler`/`samplerArg`. Log stdout stays on `global.logs.stdout` (with
per-workload overrides) and is not duplicated under `monitoring.logs`. No collector is
shipped — add its egress to the workload `networkPolicy` and keep credentials in `extraEnvFrom`.
Full setup: https://mathewmusango.github.io/emuplane/docs/main/deployment/kubernetes-monitoring/

## Uninstall

```console
helm uninstall emuplane --namespace emuplane
```

The emulator's data and the control tables live in the emulator release and are not
removed here. Finished bootstrap and token Jobs are removed with the release.

## Documentation

- [Running Kubernetes](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
- [Source code](https://github.com/mathewmusango/emuplane)
- [Issues](https://github.com/mathewmusango/emuplane/issues)
