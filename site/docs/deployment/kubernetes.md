---
sidebar_position: 4
title: Running Kubernetes
---

Emuplane ships in two shapes: the all-in-one image as one workload, or the role images as
four — MiniStack, its first-setup Job, the gateway and the console. The repository
carries plain manifests, Kustomize bases and overlays, Helm charts (an umbrella and one per
component), and one Argo CD ApplicationSet whose one value picks the shape, so the same
objects work with `kubectl`, `helm` or a GitOps controller.

```mermaid
flowchart TD
  browser["browser"] --> web["web :4570"]
  client["aws cli · terraform"] --> gateway["gateway :4571"]
  web -- "store + data" --> gateway
  gateway --> ministack["ministack :4566"]
  bootstrap["bootstrap Job"] --> ministack
```

In the role shape the console's own calls, the store included, go through the gateway; the
gateway talks to the emulator it fronts. That is the same routing the role compose file
uses. The all-in-one image serves both ports from one process and reads its own tables
before its gateway binds.

With `networkPolicy.enabled` on the components and `networkPolicy.defaultDeny=true`, the
namespace starts closed: the console and the gateway accept their ports, the gateway and
the bootstrap Job reach MiniStack, and MiniStack admits only those.

## Layout

`manifest` and `kustomize` carry the two shapes as folders; Helm and the Argo CD
ApplicationSet carry them as one value, so neither set doubles.

| Folder | What it is |
| --- | --- |
| `kubernetes/manifest/` | plain YAML: `shared/` (Namespace, ConfigMap, Secret and bootstrap Job), `full/` (the all-in-one) and `microservices/` (MiniStack, gateway, console), plus `alternatives/` |
| `kubernetes/kustomize/` | `base/full` and `base/microservices` over the manifests, with `overlays/full` and `overlays/local` |
| `kubernetes/helm/` | the `emuplane` umbrella and one chart per component; the shape is `global.microservices.enabled`, not a folder |
| `kubernetes/argo-cd/` | `applicationset.yaml`: one Application, the shape as its one value |

## The shape and its defaults

`helm/emuplane` is the whole workload: each role is a chart of its own at
`kubernetes/helm/<component>/`, installable alone, and the all-in-one Deployment lives in
the umbrella itself. The umbrella carries the defaults that decide the deployment:

| Value | Default | What it does |
| --- | --- | --- |
| `global.microservices.enabled` | `false` | `false` renders the all-in-one Deployment; `true` renders the `gateway` and `web` role charts |
| `ministack.enabled` | `true` | MiniStack runs in both shapes |

Setting the shape to `true` suppresses the all-in-one Deployment and renders `gateway`
and `web`; MiniStack and the bootstrap Job run in both shapes. The umbrella passes the
wiring (`backendUrl`, `clientUrl`) and owns the shared objects. MiniStack has no namespace
value of its own: Helm puts it in the release namespace, and installing its chart with a
different `--namespace` is how you move it.

The umbrella names the role charts as `file://` dependencies, so a checkout has to
build them once before it renders: `helm dependency build kubernetes/helm/emuplane`
writes the four `.tgz` files under `charts/` (gitignored). Argo CD runs that build itself
when a render needs it; the published charts need no build.

```mermaid
flowchart TD
  umbrella["emuplane: ConfigMap, Secret, wiring"]
  umbrella -. "global.microservices.enabled=false, the default" .-> full["the all-in-one Deployment: console and gateway in one process"]
  umbrella --> ministack["ministack: the emulator and its volume"]
  umbrella --> bootstrap["emuplane-bootstrap: the first-setup Job"]
  umbrella -. "global.microservices.enabled=true" .-> gateway["emuplane-gateway: the gateway"]
  umbrella -. "global.microservices.enabled=true" .-> web["emuplane-web: the console"]
```

## Install it

The charts are published with the docs site, so a cluster needs no checkout:

```bash
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm repo update
```

### The whole workload

```bash
# the all-in-one image
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace

# the role images
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true
```

`--namespace` is the release namespace, and Helm installs a chart there; without it
everything lands in `default`. The published umbrella bundles its dependencies, so the
repository fetch is the only one.

### One microservice at a time

The component charts are published as well, so the role images can be installed
separately — MiniStack first, then the first-setup Job, the gateway and the console:

```bash
kubectl create namespace emuplane

# the shared ConfigMap and Secret are not part of a component chart
kubectl -n emuplane apply -f kubernetes/manifest/shared/01-config.yaml \
  -f kubernetes/manifest/shared/02-secret.yaml

helm install ministack emuplane/ministack --namespace emuplane
helm install bootstrap emuplane/emuplane-bootstrap --namespace emuplane
helm install gateway emuplane/emuplane-gateway --namespace emuplane
helm install web emuplane/emuplane-web --namespace emuplane
```

Each chart reads `configMapName`/`secretName` (default `emuplane-config` /
`emuplane-secrets`); create them once, from the manifests above or from
`.env.all.example` and your mail settings. Those shared objects are plain YAML in the
repository, so this step alone reads a checkout (or an equivalent pair you keep
yourself). The umbrella is what creates the exposure objects (Gateway, Ingress or
LoadBalancer); components installed alone leave their Services ClusterIP, so reach them
with `kubectl port-forward` or your own route. The bootstrap Job must run in both
shapes: without it the control exits `StoreNotProvisioned`.

## From a checkout

Plain manifests and Kustomize:

```bash
# plain manifests, microservices
kubectl apply -R -f kubernetes/manifest/shared -f kubernetes/manifest/microservices

# plain manifests, full (the all-in-one image, MiniStack still separate)
kubectl apply -R -f kubernetes/manifest/shared \
  -f kubernetes/manifest/microservices/ministack -f kubernetes/manifest/full

# kustomize, microservices and full
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/local | kubectl apply -f -
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/full | kubectl apply -f -
```

The manifests create the `emuplane` Namespace with the Pod Security `baseline` label.
`helm install --create-namespace` (and an Argo CD `CreateNamespace`) creates a bare
namespace, so label it yourself for the same admission. `restricted` is out of reach
while MiniStack runs as root.

The images start at the first release that publishes them (the four-image release), and
every file here pins that release. `kubernetes/manifest/shared/10-bootstrap.yaml` is
shared by both shapes, and both kustomize bases include it.

## Argo CD

One ApplicationSet ships. It renders one Application for the shape named by the chart's
own switch, so only one shape ever runs in the namespace:

```bash
kubectl apply -f kubernetes/argo-cd/applicationset.yaml
```

It points at the umbrella chart on `main`; `microservices: true` in its one list element
renders the role images and `false` the all-in-one image. Both install into the same
namespace and create the same ConfigMap and Secret, so a cluster runs one shape. Point
`destination` at your target cluster with a private override, and let Argo CD create the
namespace (`CreateNamespace=true`).

An Application applied from the 0.13.0 manifests is not owned by the ApplicationSet, so
Argo CD will not adopt it. Remove it first — strip its finalizer, or the delete cascades
to the workloads it manages:

```bash
kubectl -n argocd patch application emuplane --type=merge \
  -p '{"metadata":{"finalizers":null}}'
kubectl -n argocd delete application emuplane
kubectl apply -f kubernetes/argo-cd/applicationset.yaml
```

The delete orphans the resources; the ApplicationSet's first sync adopts them.

To run the components individually, register the chart repository in Argo CD and use one
Application per component chart:

```bash
argocd repo add https://mathewmusango.github.io/emuplane/charts --type helm --name emuplane
```

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: emuplane-gateway
  namespace: argocd
spec:
  project: default
  destination:
    server: https://kubernetes.default.svc
    namespace: emuplane
  source:
    repoURL: https://mathewmusango.github.io/emuplane/charts
    chart: emuplane-gateway
    targetRevision: 0.13.0
    helm:
      releaseName: gateway
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=true
```

Repeat it with `chart: ministack`, `chart: emuplane-bootstrap` and `chart: emuplane-web`;
`targetRevision` is the chart version the release publishes. Apply them in that order:
Argo CD orders resources inside an Application, not across Applications. No component
chart creates the shared ConfigMap and Secret, so apply
`kubernetes/manifest/shared/01-config.yaml` and `02-secret.yaml` first (or keep them in
their own Application).

## Reaching the console and gateway

`exposure.type` selects how clients reach the console (:4570) and gateway (:4571):
`apigateway` (default; a Gateway API Gateway + two HTTPRoutes), `ingress`,
`loadbalancer`, or `none` (ClusterIP only). `gateway` is accepted as an alias for
`apigateway`. Set `exposure.consoleHost`/`gatewayHost` (and `tls`) or
`exposure.loadBalancer.ip`; `consoleUrl`/`gatewayUrl` default to the published address.
`loadbalancer` with the role images needs one address per Service (`web-lb` and
`gateway-lb`), so let the provider allocate or use `apigateway`/`ingress`.

For `none` — and for a LoadBalancer before it has an address — the URLs say
`localhost` and assume a port-forward:

```bash
kubectl -n emuplane port-forward service/emuplane 4570 4571   # full image
kubectl -n emuplane port-forward service/web 4570 &           # role images
kubectl -n emuplane port-forward service/gateway 4571
```

MiniStack is a **StatefulSet by default** (one pod, `volumeClaimTemplates`). To use a
Deployment instead, apply `kubernetes/manifest/alternatives/ministack/{10-pvc,11-deployment}.yaml`
and skip `kubernetes/manifest/microservices/ministack/11-statefulset.yaml`; with Helm,
`--set ministack.controller=Deployment`. MiniStack storage is a new volume via
`ministack.persistence.storageClass` or an existing PVC via
`ministack.persistence.existingClaim`.

To let MiniStack start ECS/EKS/DocumentDB/RDS containers, mount the node's Podman socket:
a plain manifest in `kubernetes/manifest/alternatives/ministack/11-statefulset-podman.yaml`,
or `--set ministack.podmanSocket.enabled=true` with Helm. The node must run Podman; a
containerd-only k3s node has no such socket, so those services stay records.

Every workload ships a ServiceAccount and a NetworkPolicy; the console, gateway, full
image and MiniStack also ship a Service, a PodDisruptionBudget and an HPA. The PDB, the
HPA and the NetworkPolicy are off by default (`podDisruptionBudget.enabled`,
`autoscaling.enabled`, `networkPolicy.enabled`).

## Ordering

The `bootstrap` Job creates the control's own DynamoDB tables. It carries
`sync-wave: "1"` under Argo CD — after MiniStack (wave 0) and before the control
(wave 2) — and an init container that waits for MiniStack's health endpoint.
The gateway and the bootstrap Job wait on that endpoint; the console waits for the
gateway and reaches the emulator only through it, health included. With
`networkPolicy.enabled`, MiniStack accepts those two and nothing else.
Re-run the Job with `kubectl -n emuplane delete job bootstrap` and apply again.

## What does not work

The emulator starts sibling containers for ECS, EKS, DocumentDB, RDS and the RDS Data
API by talking to a Docker API. A pod has no such socket by default, so those five
services stay control-plane records unless you mount a node's Podman socket (above).
This is the same limitation listed in [Limits](../reference/limits.md), and why the lab
runs those services on a VM with the Podman socket mounted.

## Private overrides

Every file here is generic, so another user can import it. A cluster-specific override —
a destination, a host, a secret — goes in a gitignored file: a `*.local.yaml` or
`*.lab.yaml` beside the manifests, a `lab/` overlay under `kubernetes/kustomize/overlays/`,
a `values.local.yaml` in a chart, or an `application.local.yaml` beside the Argo CD
ApplicationSet.
