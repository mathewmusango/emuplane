# Kubernetes charts

Helm charts for Emuplane — the console, control API and gateway in front of MiniStack.
Plain Kubernetes; install from the published repository or by Argo CD. The user guide is
[Running Kubernetes](../site/docs/deployment/kubernetes.md); the install values and
Applications live in [`install/kubernetes/`](../install/kubernetes/).

| Chart | What it is |
| --- | --- |
| [`emuplane`](emuplane/) | the control plane: shared ConfigMap/Secret, wiring, the all-in-one Deployment |
| [`emuplane-gateway`](emuplane-gateway/) | the gateway on :4571 |
| [`emuplane-web`](emuplane-web/) | the console on :4570 |
| [`emuplane-bootstrap`](emuplane-bootstrap/) | the first-setup Job that creates the control's tables |
| [`ministack`](ministack/) | the emulator and its volume |

The umbrella renders the role charts (Microservices, the Kubernetes standard) or the
all-in-one image (the single-process alternative); the bootstrap Job runs in both shapes.
The emulator is always a separate chart: **one Helm release is one namespace**, so it cannot live in
the umbrella.

## From the OCI registry

```bash
# the emulator, in its own namespace
helm install ministack oci://ghcr.io/mathewmusango/charts/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set namespace.create=true \
  -f install/kubernetes/ministack/helm/values.yaml

# the control plane, pointing at it (values from this repository)
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  -f install/kubernetes/emuplane/helm/values.yaml
```

Pin a release with `--version X.Y.Z`. The same versions are also in the Helm repository at
`https://mathewmusango.github.io/emuplane/charts` for `helm repo add`.

`global.backendUrl` is required — the chart has no emulator of its own. Both releases in
one namespace use `http://ministack:4566`; across namespaces,
`http://ministack.ministack.svc.cluster.local:4566`. `namespace.create` on the emulator
labels its namespace `privileged` for the dind sidecar; `--take-ownership` adopts an
existing one.

## Artifact Hub

`scripts/release/charts.py` copies [`artifacthub-repo.yml`](artifacthub-repo.yml) beside
the generated `index.yaml`, so Artifact Hub can verify the publisher. Each chart carries a
`README.md` for its package page. The repository is polled automatically after every docs
deploy; the packages of earlier releases are fetched into the same directory first, so an
index entry never outlives its `.tgz`.

Each chart is packaged with a `values.schema.json` derived from its `values.yaml`, so Helm
validates an install and Artifact Hub reports the values schema;
`scripts/release/chart_schema.py --check` fails when the two drift. The Helm values page's
tables are generated from the same `values.yaml` files by
`scripts/release/chart_docs.py --write`; `--check` fails on drift too. The OCI copies are
signed keyless with cosign at release time, which is what Artifact Hub reads for a signed
package. The HTTP index can also carry `helm package --sign` provenance files when
`HELM_SIGN_KEY` and `HELM_SIGN_KEYRING` are set, but that path needs a managed PGP key, so
it is not enabled yet; the cosign signature on the OCI copies is the default.

Each tagged release also pushes the five charts to `oci://ghcr.io/mathewmusango/charts/<chart>`.
The index stays the fallback and the single Artifact Hub listing until OCI has five stable
releases, then it is removed (#541).

## With Argo CD

One Application per install, in [`install/kubernetes/`](../install/kubernetes/):

| Application | Namespace | Admission |
| --- | --- | --- |
| [`emuplane`](../install/kubernetes/emuplane/argo-cd/application.yaml) | `emuplane` | `baseline` |
| [`ministack`](../install/kubernetes/ministack/argo-cd/application.yaml) | `ministack` | `privileged` |
| [`emuplane-bootstrap`](../install/kubernetes/bootstrap/argo-cd/application.yaml) | `emuplane` | `baseline` |
| [`emuplane-gateway`](../install/kubernetes/gateway/argo-cd/application.yaml) | `emuplane` | `baseline` |
| [`emuplane-web`](../install/kubernetes/web/argo-cd/application.yaml) | `emuplane` | `baseline` |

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
| `global.backendUrl` | `""` — required unless `global.backendHost` is set | emuplane |
| `global.backendHost` | `""` → `http://<host>` when `backendUrl` is empty | emuplane |
| `global.microservices.enabled` | `false` (all-in-one); `true` = Microservice mode | emuplane |
| `global.configMapName` / `global.secretName` | `""` → `<release>-config` / `<release>-secrets` | emuplane |
| `global.appArmorProfile` | `""` (the field is omitted) | all |
| `global.timezone` | `Africa/Nairobi` | emuplane |
| `global.store.account` / `global.store.region` | `111111111111` / `us-east-1` | emuplane |
| `global.mail.host` | `""` (mail off) | emuplane |
| `global.networkPolicy.enabled` | `false` | emuplane |
| `exposure.type` | `none` (`none`, `loadBalancer`, `gateway`; ClusterIP by default) | emuplane |
| `service.type` | `ClusterIP` (per control chart) | control charts |
| `autoscaling.enabled` | `false` | emuplane, emuplane-gateway, emuplane-web |
| `podDisruptionBudget.enabled` | `false` | control charts, ministack |
| `image.repository` / `image.tag` | the role image at the release | all |
| `dind.enabled` | `false` (container-backed services stay records) | ministack |
| `service.headless` | `true` (reaches the dynamic EKS ports) | ministack |
| `host` | `""` → `ministack.<release namespace>.svc.cluster.local` | ministack |
| `persistence.size` | `2Gi` | ministack |
| `job.backoffLimit` | `10` | emuplane-bootstrap |
| `clientUrl` | `http://emuplane-gateway:4571` | emuplane-web |

`networkPolicy.ingress` / `egress` are rule lists; `networkPolicy.provider: cilium`
renders a `CiliumNetworkPolicy` from the `networkPolicy.cilium.*` rules instead.

Every chart except `emuplane-bootstrap` carries the same `exposure` block: `none`,
`loadBalancer`, or `gateway`. With `parentRefs` set, the chart renders routes only and
attaches them to an existing Gateway in any namespace (the parent owns TLS); with no
`parentRefs` it creates its own Gateway (`<release>-gw`). The `gatewayClassName` is
provider-neutral (Cilium, NGINX, Traefik, Istio, Envoy Gateway, …) because the templates use
only standard Gateway API objects. With TLS enabled a chart-owned Gateway also renders an
HTTP listener and a 301 redirect route. LoadBalancer services keep `externalTrafficPolicy:
Cluster` — `Local` can drop with Cilium's L2 leader election.

## Ordering

`emuplane-bootstrap` provisions the control's tables. Its name carries a hash of its
inputs, so a new release creates a new Job and runs it once; unchanged values keep it.
Under Argo CD it is `sync-wave: "1"`, before the control.

## Limits

A pod has no Docker socket, so ECS, EKS, DocumentDB, RDS and the RDS Data API start no
containers unless `dind.enabled=true`; see [limits](../site/docs/reference/limits.md).
