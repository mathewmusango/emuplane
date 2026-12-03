# Kubernetes

The four role images as a workload: MiniStack, the first-setup Job, the gateway and the
console. It is plain Kubernetes and runs on any conformant cluster; the Argo CD
ApplicationSet is one way to keep it there.

The same workload ships in two shapes: the four role images as microservices, or the
full image that serves the console and the gateway in one process. MiniStack can live in
its own namespace with a `docker:dind` sidecar when the cluster has no Docker API.

## Layout

| Folder | What it is |
| --- | --- |
| `manifest/` | plain YAML, one folder per component; `shared/` holds the Namespace, ConfigMap, Secret and bootstrap Job |
| `kustomize/base/` | a `microservices` base and a `full` base over `manifest/` |
| `kustomize/overlays/` | `local` (microservices) and `full` |
| `helm/emuplane/` | the umbrella chart: ConfigMap, Secret, wiring and the all-in-one Deployment |
| `helm/<component>/` | one chart per component, each installable on its own |
| `argo-cd/` | one ApplicationSet: the control plane and the emulator, in their own namespaces |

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
once before it renders: `helm dependency build kubernetes/helm/emuplane` (writes
gitignored `.tgz` files under `charts/`). Argo CD runs that build itself when a render
needs it.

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
# plain manifests, microservices
kubectl apply -R -f kubernetes/manifest/shared -f kubernetes/manifest/microservices

# plain manifests, full (the all-in-one image, MiniStack still separate)
kubectl apply -R -f kubernetes/manifest/shared \
  -f kubernetes/manifest/microservices/ministack -f kubernetes/manifest/full

# the chart (the all-in-one `full` image by default)
helm dependency build kubernetes/helm/emuplane
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace

# the role-image split (gateway + web instead of the all-in-one)
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true

# one component on its own
helm install ministack kubernetes/helm/ministack \
  --namespace emuplane-mini --create-namespace

# kustomize (the bases read the manifests two directories up)
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/local | kubectl apply -f -
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/full | kubectl apply -f -

# with Argo CD: apply the ApplicationSet to the cluster that runs Argo CD, then point
# destination at your target cluster (a private override; see below)
kubectl apply -f kubernetes/argo-cd/applicationset.yaml
```

The ApplicationSet renders the control plane and the emulator as separate Applications.
The control carries the chart's shape switch (`microservices: true` is the role images,
`false` the all-in-one image); the emulator is the `ministack` chart in its own
`emuplane-emulator` namespace, with dind and a headless Service. An Application applied from the 0.13.0
manifests is not owned by the set: strip its finalizer and delete it first, or the delete
cascades to the workloads.

### From the chart repository

The charts are published with the docs site:

```bash
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm repo update
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace
```

`emuplane-bootstrap`, `emuplane-gateway`, `emuplane-web` and `ministack` are installable
on their own; a published chart bundles its dependencies.

MiniStack is a **StatefulSet** (one pod, `volumeClaimTemplates`); there is no Deployment
path. Storage is a new volume via `ministack.persistence.storageClass` or an existing PVC
via `ministack.persistence.existingClaim`.

To let MiniStack start ECS/EKS/DocumentDB/RDS containers, give it a Docker API:
`dind.enabled=true` adds a privileged `docker:dind` sidecar behind a shared socket. Without
it the pod has no API and those services stay records. The chart also takes
`extraEnv`/`extraEnvFrom`, `image.pullPolicy`/`imagePullSecrets`, the scheduling fields,
`networkPolicy.allowedNamespaces` (a name, or `{name, matchLabels}` to require pod labels),
and the `networkPolicy.ingress`/`egress` rule lists (the component chart's `ingress` is
empty; the umbrella supplies the bundled peers). Workloads carry
`emuplane.io/role-<role>`; the all-in-one pod carries `role-gateway` and `role-console`,
so one peer covers both. With policies on, an `allowedNamespaces` entry
(`{name, matchLabels, ports: 4566}`) admits the control namespace, and
`global.backendNamespace` makes the control egress cross the namespace. Every empty value
in a chart's `values.yaml` has a YAML example below it.

```bash
kubectl create namespace emuplane-emulator
kubectl label namespace emuplane-emulator pod-security.kubernetes.io/enforce=privileged
helm install emuplane-emulator emuplane/ministack --namespace emuplane-emulator \
  --set dind.enabled=true --set service.headless=true \
  --set host=ministack.emuplane-emulator.svc.cluster.local
helm install emuplane emuplane/emuplane --namespace emuplane --create-namespace \
  --set ministack.enabled=false \
  --set global.backendUrl=http://ministack.emuplane-emulator.svc.cluster.local:4566
```

The headless Service resolves to the pod IP, so an emulated EKS cluster's dynamic port is
reachable from another pod; from a laptop, `kubectl -n emuplane-emulator port-forward
pod/ministack-0 <port>`. `dind.persistence.enabled` keeps the nested containers across a
restart; on an overlay-backed volume (k3s `local-path`) set `dind.storageDriver=vfs` or use
block storage.

The same chart works in another cluster: `--set service.type=LoadBalancer` (or a
NodePort/Ingress) and `--set global.backendUrl=http://<address>:4566` on the control, with
`ministack.enabled=false`. A headless Service is in-cluster only; a LoadBalancer exposes
4566, not the dynamic EKS ports. Every component chart renders on its own; the umbrella
disables one through a `Chart.yaml` condition, not a child `enabled` value.

### Exposure and storage

`exposure.type` selects how clients reach the console (:4570) and gateway (:4571):
`apigateway` (default, a Gateway API Gateway + two HTTPRoutes; `gateway` is an alias),
`ingress`, `loadbalancer`, or `none` (ClusterIP). Set `exposure.consoleHost`/`gatewayHost`
(and `tls`) or `exposure.loadBalancer.ip`; `consoleUrl`/`gatewayUrl` default to the
published address. With `none` — and with a LoadBalancer before it has an address —
they say `localhost` and assume a port-forward:

```bash
kubectl -n emuplane port-forward service/emuplane 4570 4571   # full image
kubectl -n emuplane port-forward service/web 4570 &           # role images
kubectl -n emuplane port-forward service/gateway 4571
```

The same localhost defaults are in the plain-manifest ConfigMap; edit
`EP_CONSOLE_URL`/`EP_GATEWAY_URL` there when clients reach the pods directly.

MiniStack storage: `ministack.persistence.storageClass` provisions a new volume, or
`ministack.persistence.existingClaim` reuses an existing PVC (Deployment or StatefulSet).

Each component ships its own Service, ServiceAccount, PodDisruptionBudget and
NetworkPolicy; the PDB and the NetworkPolicy are off by default
(`podDisruptionBudget.enabled`, `networkPolicy.enabled`). MiniStack keeps one pod and
has no HPA: a second replica would own a second copy of the emulator's state.

## Ordering

The `bootstrap` Job creates the control's own DynamoDB tables. It carries
`sync-wave: "1"` under Argo CD (after MiniStack, before the control) and an init
container that waits for MiniStack. Re-run it with
`kubectl -n emuplane delete job bootstrap` and apply again.

## Private overrides

Every committed file is generic, and every shape has a gitignored place for a
cluster-specific override, like `.env` and `compose.lab.yml`:

- manifest: a `*.local.yaml` or `*.lab.yaml` beside the manifests
- kustomize: an overlay under `kubernetes/kustomize/overlays/lab/`, or any `*.local.yaml`
- helm: `values.local.yaml` / `values.lab.yaml` in a chart
- argo-cd: `application.local.yaml` / `application.lab.yaml` beside the ApplicationSet
- credentials: any `*.kubeconfig`

## Limits

The emulator starts sibling containers for ECS, EKS, DocumentDB, RDS and the RDS Data
API by talking to a Docker API. A pod has no such socket, so **those five services do not
start containers here**; everything else is a record. This is the same limit
[`reference/limits.md`](../site/docs/reference/limits.md) records, and the reason the
lab runs the container-services on a VM with the Podman socket mounted.
