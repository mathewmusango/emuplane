# Kubernetes

The four role images as a workload: MiniStack, the first-setup Job, the gateway and the
console. It is plain Kubernetes and runs on any conformant cluster; the Argo CD
Application is one way to keep it there.

The same workload ships in two shapes: the four role images as microservices, or the
full image that serves the console and the gateway in one process.

## Layout

| Folder | What it is |
| --- | --- |
| `manifest/` | plain YAML, one folder per component; `shared/` holds the Namespace, ConfigMap and Secret |
| `kustomize/base/` | a `microservices` base and a `full` base over `manifest/` |
| `kustomize/overlays/` | `local` (microservices) and `full` |
| `helm/emuplane/` | the umbrella chart: Namespace, ConfigMap, Secret and the wiring |
| `helm/emuplane/charts/` | one chart per component |
| `argo-cd/` | one Application per shape |

### The charts

`helm/emuplane` is the whole workload. Each component is its own chart under `charts/`,
so it can be rendered or installed alone:

| Chart | What it is |
| --- | --- |
| `charts/ministack` | the emulator and its volume |
| `charts/bootstrap` | the first-setup Job |
| `charts/gateway` | the gateway |
| `charts/web` | the console |
| `charts/full` | the console and the gateway in one process |

`full.enabled` swaps the all-in-one image in for the three role charts; the umbrella
passes the wiring (`backendUrl`, `clientUrl`) and owns the shared objects.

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
helm install emuplane kubernetes/helm/emuplane

# the role-image split (gateway + web instead of the all-in-one)
helm install emuplane kubernetes/helm/emuplane \
  --set microservices.enabled=true --set full.enabled=false

# one component on its own
helm template gateway kubernetes/helm/emuplane/charts/gateway

# kustomize (the bases read the manifests two directories up)
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/local | kubectl apply -f -
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/full | kubectl apply -f -

# with Argo CD: apply one Application to the cluster that runs Argo CD, then point
# destination at your target cluster (a private override; see below)
kubectl apply -f kubernetes/argo-cd/microservices/application.yaml
kubectl apply -f kubernetes/argo-cd/full/application.yaml
```

Both Applications write the same Namespace, ConfigMap and Secret, so apply one or the
other in a given cluster, not both.

MiniStack is a **StatefulSet by default** (one pod, `volumeClaimTemplates`). To use a
Deployment instead, apply `kubernetes/manifest/alternatives/ministack/{10-pvc,11-deployment}.yaml`
and skip `11-statefulset.yaml`; with Helm, `--set ministack.controller=Deployment`.

To let MiniStack start ECS/DocumentDB containers, mount the node's Podman socket with
`--set ministack.podmanSocket.enabled=true` (path `/run/user/1000/podman/podman.sock` →
`/var/run/docker.sock`). A node without the socket (kind, containerd-only) leaves it off:
the pod stays up but launches no sibling containers.

### Exposure and storage

`exposure.type` selects how clients reach the console (:4570) and gateway (:4571):
`gateway` (default, a Gateway API Gateway + two HTTPRoutes), `ingress`, `loadbalancer`, or
`none` (ClusterIP; use port-forward). Set `exposure.consoleHost`/`gatewayHost` (and `tls`)
or `exposure.loadBalancer.ip`; `consoleUrl`/`gatewayUrl` default to the published address.

MiniStack storage: `ministack.persistence.storageClass` provisions a new volume, or
`ministack.persistence.existingClaim` reuses an existing PVC (Deployment or StatefulSet).

Each component ships its own Service, ServiceAccount, PodDisruptionBudget, HPA and
NetworkPolicy files; the last three are off by default (`podDisruptionBudget.enabled`,
`autoscaling.enabled`, `networkPolicy.enabled`).

## Ordering

The `bootstrap` Job creates the control's own DynamoDB tables. Under Argo CD it carries
`sync-wave: "-1"` and runs before the Deployments; elsewhere the gateway and the console
retry (their pods restart) until the Job completes. Re-run it with
`kubectl -n emuplane delete job bootstrap` and apply again.

## Private overrides

Every committed file is generic, and every shape has a gitignored place for a
cluster-specific override, like `.env` and `compose.lab.yml`:

- manifest: a `*.local.yaml` or `*.lab.yaml` beside the manifests
- kustomize: an overlay under `kubernetes/kustomize/overlays/lab/`, or any `*.local.yaml`
- helm: `values.local.yaml` / `values.lab.yaml` in a chart
- argo-cd: `application.local.yaml` / `application.lab.yaml` beside the Application
- credentials: any `*.kubeconfig`

## Limits

The emulator starts sibling containers for ECS, EKS, DocumentDB, RDS and the RDS Data
API by talking to a Docker API. A pod has no such socket, so **those five services do not
start containers here**; everything else is a record. This is the same limit
[`reference/limits.md`](../site/docs/reference/limits.md) records, and the reason the
lab runs the container-services on a VM with the Podman socket mounted.
