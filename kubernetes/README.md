# Kubernetes

The four role images as a workload: MiniStack, the first-setup Job, the gateway and the
console. It is plain Kubernetes and runs on any conformant cluster; the Argo CD
ApplicationSet is one way to keep it there.

The same workload ships in two shapes: the four role images as microservices, or the
full image that serves the console and the gateway in one process.

## Layout

| Folder | What it is |
| --- | --- |
| `manifest/` | plain YAML, one folder per component; `shared/` holds the Namespace, ConfigMap, Secret and bootstrap Job |
| `kustomize/base/` | a `microservices` base and a `full` base over `manifest/` |
| `kustomize/overlays/` | `local` (microservices) and `full` |
| `helm/emuplane/` | the umbrella chart: ConfigMap, Secret, wiring and the all-in-one Deployment |
| `helm/<component>/` | one chart per component, each installable on its own |
| `argo-cd/` | one ApplicationSet: one Application, the shape as its one value |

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

The ApplicationSet renders one Application and carries the chart's own switch: `true` is
the role images, `false` the all-in-one image. Both shapes write the same Namespace,
ConfigMap and Secret, so a cluster runs one shape. An Application applied from the 0.13.0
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

MiniStack is a **StatefulSet by default** (one pod, `volumeClaimTemplates`). To use a
Deployment instead, apply `kubernetes/manifest/alternatives/ministack/{10-pvc,11-deployment}.yaml`
and skip `11-statefulset.yaml`; with Helm, `--set ministack.controller=Deployment`.

To let MiniStack start ECS/EKS/DocumentDB/RDS containers, mount the node's Podman socket:
apply `kubernetes/manifest/alternatives/ministack/11-statefulset-podman.yaml` instead of
the default, or `--set ministack.podmanSocket.enabled=true` with Helm (path
`/run/user/1000/podman/podman.sock` → `/var/run/docker.sock`). The node must run Podman;
a containerd-only node (including this lab's k3s guests) has no such socket, so those
services stay control-plane records.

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

Each component ships its own Service, ServiceAccount, PodDisruptionBudget, HPA and
NetworkPolicy files; the last three are off by default (`podDisruptionBudget.enabled`,
`autoscaling.enabled`, `networkPolicy.enabled`).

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
