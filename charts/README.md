# Kubernetes charts

The four role images as a workload: MiniStack, the first-setup Job, the gateway and the
console. It is plain Kubernetes and runs on any conformant cluster; the Argo CD installs
are one way to keep it there. The per-component install values live in
[`install/kubernetes/`](../install/kubernetes/).

The same workload ships in two shapes: the four role images as microservices, or the
full image that serves the console and the gateway in one process. MiniStack can live in
its own namespace with a `docker:dind` sidecar when the cluster has no Docker API.

## Layout

| Folder | What it is |
| --- | --- |
| `helm/emuplane/` | the umbrella chart: ConfigMap, Secret, wiring and the all-in-one Deployment |
| `helm/<component>/` | one chart per component, each installable on its own |
| `install/emuplane/` | the control plane: `argo-cd/` and `helm/` |
| `install/ministack/` | the emulator alone: `argo-cd/` and `helm/` |
| `install/bootstrap/` | the first-setup Job alone: `argo-cd/` and `helm/` |
| `install/gateway/` | the gateway alone: `argo-cd/` and `helm/` |
| `install/web/` | the console alone: `argo-cd/` and `helm/` |

### The charts

`helm/emuplane` is the whole workload. The all-in-one Deployment lives in the umbrella
itself; each role is its own chart at `helm/<component>/`, so it can be installed alone:

| Chart | What it is |
| --- | --- |
| `helm/ministack` | the emulator and its volume |
| `helm/emuplane-bootstrap` | the first-setup Job |
| `helm/emuplane-gateway` | the gateway |
| `helm/emuplane-web` | the console |

The umbrella names the role charts as `file://` dependencies, so a checkout builds them
once before it renders: `helm dependency build charts/emuplane` (writes
gitignored `.tgz` files under `charts/`). Argo CD runs that build itself when a render
needs it.

Each component creates `<release>-config` and `<release>-secrets` from its own values
when its `configMapName`/`secretName` is empty. In the umbrella,
`global.configMapName`/`global.secretName` name the shared pair for every component;
left empty, that pair is `<release>-config`/`<release>-secrets`, and a component's own key
overrides it for that workload. A standalone chart needs no shared object, and two
releases cannot claim the same one.

`global.microservices.enabled=true` swaps the all-in-one image for the three role
charts; the umbrella passes the wiring (`backendUrl`, `clientUrl`) and owns the shared
objects. MiniStack and the bootstrap Job run in both shapes.

## Before you apply

- the four images exist on GHCR (they start at the first four-image release; every file
  here pins that release)
- a default StorageClass for the MiniStack volume
- the mail settings in the Secret, to send password-reset links (empty disables mail)
- `EP_CONSOLE_URL` / `EP_GATEWAY_URL` set to the addresses a Gateway or Ingress
  publishes; the defaults say `localhost`

## Apply

```bash
# the control plane (the all-in-one image by default)
helm dependency build charts/emuplane
helm install emuplane charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack:4566

# the role-image split (gateway + web instead of the all-in-one)
helm install emuplane charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true \
  --set global.backendUrl=http://ministack:4566

# the emulator, its own release (same namespace above, or `ministack` below)
helm install ministack charts/ministack \
  --namespace emuplane --create-namespace \
  -f install/kubernetes/ministack/helm/values.yaml

# with Argo CD: the control's Application, then point destination at your target
# cluster (a private override; see below)
kubectl apply -f install/kubernetes/emuplane/argo-cd/application.yaml

# with Argo CD: the emulator, in its own cluster or namespace
kubectl apply -f install/kubernetes/ministack/argo-cd/application.yaml
```

Helm and the Argo CD installs are the two ways in; there is no committed manifest
copy, so the charts are the only workload source.

Two Applications ship, one per install: `emuplane` in the control's namespace at
`baseline`, `ministack` in `ministack` at `privileged`. The control carries the chart's
shape switch (`microservices: true` is the role images, `false` the all-in-one image) and
`global.backendUrl`; the emulator runs the `ministack` chart with dind and a headless
Service. An `Application/emuplane` from the 0.13.0 manifests has the same name and is
replaced in place by `kubectl apply`.

### From the chart repository

The charts are published with the docs site:

```bash
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm repo update
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

The umbrella does not include the emulator: **one Helm release is one namespace**, and
the emulator is its own chart. Install `ministack` as a second release — in the control's
namespace (address `http://ministack:4566`) or in its own, `ministack`
(`http://ministack.ministack.svc.cluster.local:4566`) — and name it with
`global.backendUrl`; the chart refuses to render without an address.

`emuplane-bootstrap`, `emuplane-gateway`, `emuplane-web` and `ministack` are installable
on their own; a published chart bundles its dependencies.

MiniStack is a **StatefulSet** (one pod, `volumeClaimTemplates`); there is no Deployment
path. Storage is a new volume via `persistence.storageClass` or an existing PVC
via `persistence.existingClaim`.

To let MiniStack start ECS/EKS/DocumentDB/RDS containers, give it a Docker API:
`dind.enabled=true` adds a privileged `docker:dind` sidecar behind a shared socket. Without
it the pod has no API and those services stay records. The daemon must also reach the
registry: allow egress on 443, or the images never pull and the services stay records with
no error. `install/ministack/helm/values.yaml` carries that rule. The chart also takes
`extraEnv`/`extraEnvFrom`, `image.pullPolicy`/`imagePullSecrets`, `appArmorProfile`
(empty by default, so the field is omitted and both a `baseline` namespace and an
AppArmor-less node accept it; set `RuntimeDefault` where AppArmor is enforced), the
scheduling fields, and the NetworkPolicy rule lists.

`networkPolicy.ingress`/`egress` are the rules, and `networkPolicy.policyTypes`
(`[Ingress, Egress]` by default) says which directions are isolated; peers, ports and
`namespaceSelector`s all live in values. The umbrella has one `global.networkPolicy` —
the same shape a standalone component chart takes — rendered once per control workload
(full, gateway, web, bootstrap) with that workload's own pod selector; the components
carry no policy of their own. MiniStack keeps its own `networkPolicy`, because it
usually runs in another namespace. `networkPolicy.provider` picks the resource:
`default` renders a `networking.k8s.io/v1` `NetworkPolicy` (Cilium
enforces it natively), and `cilium` renders a `cilium.io/v2` `CiliumNetworkPolicy` from
`networkPolicy.cilium.ingress`/`egress` in Cilium's own shape (`fromEndpoints`,
`toPorts`, `toFQDNs`), passed verbatim rather than translated.
`networkPolicy.cilium.policyType` is `CiliumNetworkPolicy` or
`CiliumClusterwideNetworkPolicy` (cluster-scoped, so its name carries the release
namespace). An explicit empty list isolates that direction; an omitted key does not, so
`enabled: true` with empty rule lists is the default-deny. Workloads carry
`emuplane.io/role-<role>`; the all-in-one pod carries `role-gateway` and `role-console`,
so one peer covers both. A same-namespace peer
is a bare `podSelector`; the split install adds a `namespaceSelector` for `emuplane` on the
emulator and for `ministack` on the control's egress. Every empty value in a
chart's `values.yaml` has a YAML example below it.

```bash
kubectl create namespace ministack
kubectl label namespace ministack pod-security.kubernetes.io/enforce=privileged
helm install ministack emuplane/ministack --namespace ministack \
  --set dind.enabled=true --set service.headless=true \
  --set host=ministack.ministack.svc.cluster.local
helm install emuplane emuplane/emuplane --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

The headless Service resolves to the pod IP, so an emulated EKS cluster's dynamic port is
reachable from another pod; from a laptop, `kubectl -n ministack port-forward
pod/ministack-0 <port>`. `namespace.create=true` makes the emulator chart own and label
its namespace (add `--take-ownership` when it already exists). `dind.persistence.enabled`
keeps the nested containers across a restart; on an overlay-backed volume (k3s
`local-path`) set `dind.storageDriver=vfs` or use block storage.

The same chart works in another cluster: put your own routable Service or Ingress in
front of `ministack` (its Service is ClusterIP or headless) and
`--set global.backendUrl=http://<address>:4566` on the control. A headless Service is
in-cluster only; anything routable
serves 4566 and not the dynamic EKS ports. Every component chart renders on its own; the umbrella
disables one through a `Chart.yaml` condition, not a child `enabled` value.

### Exposure and storage

`exposure.type` selects how the console (:4570) and gateway (:4571) are published:
`ingress` (hosts on one Ingress) or `none` (ClusterIP only, the default). Set
`exposure.consoleHost`/`gatewayHost` (and `tls`) with `ingress`; `consoleUrl`/
`gatewayUrl` then default to the published address. Gateway API and LoadBalancer
exposure are parked until after the next release.
With `none` the URLs say `localhost` and assume a port-forward:

```bash
kubectl -n emuplane port-forward service/emuplane 4570 4571   # full image
kubectl -n emuplane port-forward service/emuplane-web 4570 &           # role images
kubectl -n emuplane port-forward service/emuplane-gateway 4571
```

The same localhost defaults are in the chart's ConfigMap; set `consoleUrl`/
`gatewayUrl` when clients reach the pods directly.

MiniStack storage: `persistence.storageClass` provisions a new volume, or
`persistence.existingClaim` reuses an existing PVC (Deployment or StatefulSet).

Each component ships its own Service, ServiceAccount and PodDisruptionBudget; the PDB is
off by default (`podDisruptionBudget.enabled`). The control workloads share one
`global.networkPolicy` (off by default), rendered once per workload, and MiniStack keeps
its own `networkPolicy`. MiniStack keeps one pod and
has no HPA: a second replica would own a second copy of the emulator's state.

## Ordering

The `emuplane-bootstrap` Job creates the control's own DynamoDB tables. Its name
carries a hash of the values that shape it (image tag, address, config, extra
env), so a new release creates a new Job and the bootstrap runs again — no manual
delete. Unchanged values keep the name, so Argo CD's periodic re-sync does not
re-run it. It carries `sync-wave: "1"` under Argo CD (before the control) and an
init container that waits for the emulator. Both tools replace the superseded Job —
Argo prunes it, Helm deletes it because it left the release manifest.

## Private overrides

Every committed file is generic, and every shape has a gitignored place for a
cluster-specific override, like `.env` and `compose.lab.yml`:

- helm: `values.local.yaml` / `values.lab.yaml` in a chart
- argo-cd: `application.local.yaml` / `application.lab.yaml` beside the Application
- credentials: any `*.kubeconfig`

## Limits

The emulator starts sibling containers for ECS, EKS, DocumentDB, RDS and the RDS Data
API by talking to a Docker API. A pod has no such socket, so **those five services do not
start containers here**; everything else is a record. This is the same limit
[`reference/limits.md`](../site/docs/reference/limits.md) records, and the reason the
lab runs the container-services on a VM with the Podman socket mounted.
