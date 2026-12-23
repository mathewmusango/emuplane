# Kubernetes charts

Helm charts for Emuplane — the console, control API and gateway in front of MiniStack.
Plain Kubernetes; install from the published repository or by Argo CD. The user guide is
[Running Kubernetes](../site/docs/deployment/kubernetes.md); the install values and
Applications live in [`install/kubernetes/`](../install/kubernetes/).

| Chart | What it is |
| --- | --- |
| [`emuplane`](emuplane/) | the control plane: the bootstrap Job, the gateway on :4571 and the console on :4570, plus their shared ConfigMap/Secret |
| [`ministack`](ministack/) | the emulator and its volume |

Kubernetes runs the microservices shape only. The three control workloads are templates in
the `emuplane` chart (there is no all-in-one Deployment and no component chart to install
separately). The emulator is always a separate chart: **one Helm release is one namespace**,
so it cannot live in the umbrella. Both charts declare `kubeVersion: ">=1.30.0-0"`; see
[Kubernetes versions](../site/docs/deployment/kubernetes.md#kubernetes-versions).

## From the OCI registry

```bash
# the emulator, in its own namespace
helm install ministack oci://ghcr.io/mathewmusango/charts/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set ministack.namespace.create=true \
  -f install/kubernetes/ministack/helm/values.yaml

# the control plane, pointing at it (values from this repository)
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  -f install/kubernetes/emuplane/helm/values.yaml
```

Pin a release with `--version X.Y.Z`. The same versions are also in the Helm repository at
`https://mathewmusango.github.io/emuplane/charts` for `helm repo add`.

`global.backend.host` is required — the chart has no emulator of its own. Both releases in
one namespace use `ministack:4566`; across namespaces,
`ministack.ministack.svc.cluster.local:4566`. `ministack.namespace.create` on the emulator
labels its namespace `privileged` for the dind sidecar; `--take-ownership` adopts an
existing one.

## Artifact Hub

`scripts/release/charts.py` copies [`artifacthub-repo.yml`](artifacthub-repo.yml) beside
the generated `index.yaml`, so Artifact Hub can verify the publisher. The `emuplane` package
carries the **official** flag on Artifact Hub
([listing](https://artifacthub.io/packages/helm/emuplane/emuplane), granted 2026-12-18);
`ministack` stays a community listing because it packages someone else's software. Each chart carries a
`README.md` for its package page. The repository is polled automatically after every docs
deploy; the packages of earlier releases are fetched into the same directory first, so an
index entry never outlives its `.tgz`. A chart this release retires is not carried forward,
so its package page disappears from the listing instead of pointing at nothing.

Each chart is packaged with a `values.schema.json` derived from its `values.yaml`, so Helm
validates an install and Artifact Hub reports the values schema;
`scripts/release/chart_schema.py --check` fails when the two drift. The Helm values page's
tables are generated from the same `values.yaml` files by
`scripts/release/chart_docs.py --write`; `--check` fails on drift too.

Every package is signed. The OCI copies carry the keyless cosign signature, and both the
OCI copies and the HTTP index carry a `helm package --sign` provenance file
(`<chart>-<version>.tgz.prov`) made with the chart-signing key; Artifact Hub reads the
provenance file for the badge. The public half is committed as
[`signing-key.asc`](signing-key.asc), served beside the index, and named by each chart's
`artifacthub.io/signKey`; the private half is the `CHART_SIGNING_KEY` repository secret
(with its passphrase in `CHART_SIGNING_PASSPHRASE`). A local build signs only when
`HELM_SIGN_KEYRING` points at the private key, so a fork publishes unsigned packages.

```bash
curl -fsSLO https://mathewmusango.github.io/emuplane/charts/signing-key.asc
helm verify --keyring signing-key.asc emuplane-X.Y.Z.tgz
```

`helm pull --verify --keyring signing-key.asc` does the same before an install. The
fingerprint Artifact Hub shows is in [`signing-key.fingerprint`](signing-key.fingerprint).

Each tagged release also pushes both charts to `oci://ghcr.io/mathewmusango/charts/<chart>`.
The index stays the fallback and the single Artifact Hub listing until OCI has five stable
releases, then it is removed.

## With Argo CD

One Application per install, in [`install/kubernetes/`](../install/kubernetes/):

| Application | Namespace | Admission |
| --- | --- | --- |
| [`emuplane`](../install/kubernetes/emuplane/argo-cd/application.yaml) | `emuplane` | `baseline` |
| [`ministack`](../install/kubernetes/ministack/argo-cd/application.yaml) | `ministack` | `privileged` |

```bash
kubectl apply -f install/kubernetes/emuplane/argo-cd/application.yaml
kubectl apply -f install/kubernetes/ministack/argo-cd/application.yaml
```

Each pins the release tag and owns its namespace through `managedNamespaceMetadata`, which
applies the admission the workloads need.

## Values

The full set, each empty value with an example, is in each chart's `values.yaml`. What a
deployment usually sets:

| Value | Default | Chart |
| --- | --- | --- |
| `global.backend.host` | `""` — required; a full URL is used as-is | emuplane |
| `global.backend.tls.enabled` / `global.backend.tls.insecure` | `false` / `true` | emuplane |
| `global.commonLabels` / `global.podLabels` | `{}` / `{}` | emuplane |
| `global.configMap.name` / `.create` | `""` → `<release>-config` / `true` | emuplane |
| `global.appArmorProfile` | `""` (the field is omitted) | all |
| `global.timezone` | `UTC` | emuplane |
| `global.store.account` / `global.store.region` | `111111111111` / `us-east-1` | emuplane |
| `global.mail.host` | `""` (mail off) | emuplane |
| `global.mail.password` | `""`; an inline password creates `<release>-smtp-password` | emuplane |
| `global.mail.passwordSecret` / `existingSecret` | `""`; your own Secret, e.g. `<release>-smtp-password` / `<release>-smtp` | emuplane |
| `global.networkPolicy.enabled` | `false` | emuplane |
| `monitoring.metrics.pull.method` | `""` (off; `annotations`, `podMonitor` or `serviceMonitor`) | emuplane |
| `monitoring.metrics.pull.token` / `tokenSecret` / `tokenKey` | `""` / `""` / `token` (opt-in `/metrics` auth) | emuplane |
| `monitoring.endpoint` / `metrics.push.enabled` / `logs.otlp.enabled` / `traces.otlp.enabled` | `""` / `false` / `false` / `false` (OTLP/HTTP JSON push; `/metrics` still served) | emuplane |
| `monitoring.serviceName` / `protocol` | `emuplane` / `http/json` | emuplane |
| `monitoring.traces.otlp.sampler` / `samplerArg` | `parentbased_always_on` / `""` (traces beta) | emuplane |
| `monitoring.headers` / `headersSecret` / `headersKey` | `""` / `""` / `OTEL_EXPORTER_OTLP_HEADERS` (shared, or per-signal `headers*` under each push block) | emuplane |
| `monitoring.resourceAttributes` / `timeoutMillis` / `sdkDisabled` | `""` / `10000` / `false` | emuplane |
| `monitoring.metrics.push.intervalMillis` / `logs.otlp.intervalMillis` / `traces.otlp.intervalMillis` | `60000` / `5000` / `5000` | emuplane |
| `ministack.auth.enabled` | `true` | ministack |
| `exposure.type` | `none` (`none`, `loadBalancer`, `gateway`, `ingress`; ClusterIP by default) | emuplane, ministack |
| `web.service.type` / `gateway.service.type` | `ClusterIP` | emuplane |
| `global.autoscaling.enabled` / `provider` | `false` / `hpa` (`hpa` or `keda`; per-workload overrides) | emuplane |
| `web.podDisruptionBudget.enabled` / `gateway.*` | `false` | emuplane, ministack |
| `web.image.repository` / `..tag` etc. | the role image at the release | emuplane |
| `ministack.dind.enabled` | `false` (container-backed services stay records) | ministack |
| `ministack.service.headless` | `true` (reaches the dynamic EKS ports) | ministack |
| `host` | `""` → `ministack.<release namespace>.svc.cluster.local` | ministack |
| `ministack.persistence.size` | `2Gi` | ministack |
| `bootstrap.job.backoffLimit` | `10` | emuplane |

`monitoring` is for the cluster's infra admins and is signal-oriented. **Metrics pull**
(`monitoring.metrics.pull.method`: `annotations`, `podMonitor` or `serviceMonitor`) scrapes the
pods' `/metrics` endpoint; the chart never routes `/metrics` through the Gateway or Ingress.
**Push** sends OTLP/HTTP JSON to `monitoring.endpoint` (base URL) or a signal's own full
endpoint: `monitoring.metrics.push.enabled`, `monitoring.logs.otlp.enabled` and
`monitoring.traces.otlp.enabled` (traces beta) add the standard `OTEL_*` variables to the
shared ConfigMap; `monitoring.sdkDisabled=true` keeps the exporters off explicitly. Log
stdout is not duplicated here: `global.logs.stdout` (with per-workload overrides) controls it.
No collector or Operator is shipped: add its address to the `web`/`gateway` `networkPolicy`
egress (and a scrape ingress if you narrow the default), and put collector credentials in
`headersSecret` (or `extraEnvFrom` for other env), never inline `monitoring.headers` in a
committed values file.
Setup guide: https://mathewmusango.github.io/emuplane/docs/main/deployment/kubernetes-monitoring/

`networkPolicy.ingress` / `egress` are rule lists, with the least-privilege defaults in
each workload's block. `global.networkPolicy` is the control's baseline (DNS egress,
default-deny); each control workload adds its own rules under `<workload>.networkPolicy`.
The emulator chart's single `ministack.networkPolicy` carries the control peers in its own
namespace, in both provider shapes (the gateway and bootstrap Job read the store directly;
the console goes through the gateway); a split install adds the `namespaceSelector`. `provider: default` renders them as a `NetworkPolicy`,
`provider: cilium` as the parallel `networkPolicy.cilium.*` rules in a
`CiliumNetworkPolicy`; both ship the same defaults.

`exposure` is the one block that publishes the control plane: `none`, `loadBalancer`,
`gateway`, or `ingress`. The emulator chart carries the same four types, using
`exposure.pathPrefix` (it has no console) for the Ingress or Gateway path. With `parentRefs` set, the chart renders routes only and attaches
them to an existing Gateway in any namespace (the parent owns TLS); with no `parentRefs` it
creates its own Gateway (`<release>-gw`). With `ingress`, one `networking.k8s.io/v1` Ingress
routes the same paths, configured by `exposure.ingress.className` and `annotations` — any
controller works. The `gatewayClassName` is provider-neutral (Cilium, NGINX,
Traefik, Istio, Envoy Gateway, …) because the templates use only standard Gateway API
objects. With TLS enabled a chart-owned Gateway also renders an HTTP listener and a 301
redirect route. LoadBalancer services keep `externalTrafficPolicy: Cluster` — `Local` can
drop with Cilium's L2 leader election.

## Ordering

The bootstrap Job provisions the control's tables. Its name carries a hash of its inputs, so
a new release creates a new Job and runs it once; unchanged values keep it. Under Argo CD it
is `sync-wave: "1"`, before the control.

## Limits

A pod has no Docker socket, so ECS, EKS, DocumentDB, RDS and the RDS Data API start no
containers unless `ministack.dind.enabled=true`; see [limits](../site/docs/reference/limits.md).
