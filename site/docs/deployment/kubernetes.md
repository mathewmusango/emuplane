---
sidebar_position: 4
title: Running Kubernetes
---

The four role images run as four workloads: the emulator, its first-setup Job, the
gateway and the console. The repository carries plain manifests, Kustomize bases and
overlays, Helm charts (an umbrella and one per component), and an Argo CD
ApplicationSet whose one value picks the shape, so the same objects work with `kubectl`,
`helm` or a GitOps controller.

```mermaid
flowchart TD
  browser["browser"] --> web["web :4570"]
  client["aws cli · terraform"] --> gateway["gateway :4571"]
  web -- "store + data" --> gateway
  gateway --> ministack["ministack :4566"]
  bootstrap["bootstrap Job"] --> ministack
```

The console's own calls, the store included, go through the gateway; the gateway talks
to the emulator it fronts. That is the same routing the role compose file uses.

With `networkPolicy.enabled` on the components and `networkPolicy.defaultDeny=true`, the
namespace starts closed: the console and the gateway accept their ports, the gateway and
the bootstrap Job reach MiniStack, and MiniStack admits only those.

## Layout

| Folder | What it is |
| --- | --- |
| `kubernetes/manifest/` | plain YAML, one folder per component, with `shared/` for the Namespace, ConfigMap, Secret and bootstrap Job |
| `kubernetes/kustomize/` | a `microservices` base and a `full` base, each with an overlay |
| `kubernetes/helm/emuplane/` | the umbrella chart: shared objects and the wiring |
| `kubernetes/helm/<component>/` | one chart per component, each installable on its own |
| `kubernetes/argo-cd/` | an ApplicationSet: one Application, the shape as its one value |

## The charts

The umbrella is the whole workload; each component is a chart of its own at
`kubernetes/helm/<component>/`, so it can be installed alone. The umbrella names them as
`file://` dependencies, so a checkout has to build them once before it renders:
`helm dependency build kubernetes/helm/emuplane` writes the five `.tgz` files under
`charts/` (gitignored). Argo CD runs that build itself when a render needs it.

```mermaid
flowchart TD
  umbrella["emuplane: ConfigMap, Secret, wiring"]
  umbrella --> ministack["ministack: the emulator and its volume"]
  umbrella --> bootstrap["emuplane-bootstrap: the first-setup Job"]
  umbrella --> gateway["emuplane-gateway: the gateway"]
  umbrella --> web["emuplane-web: the console"]
  umbrella -. "global.microservices.enabled" .-> full["emuplane-full: console and gateway in one process"]
```

Setting `global.microservices.enabled=true` swaps the all-in-one image for the three
role charts. Each chart carries its own image tag, resources and storage, which is also
what the release plan bumps.

There is one shape switch: `global.microservices.enabled` (default `false`, the
all-in-one `full` image). Set it to `true` to render the gateway and web role images.
MiniStack and the bootstrap Job run in both shapes.

## Applying it

```bash
# plain manifests, microservices
kubectl apply -R -f kubernetes/manifest/shared -f kubernetes/manifest/microservices

# plain manifests, full (the all-in-one image, MiniStack still separate)
kubectl apply -R -f kubernetes/manifest/shared \
  -f kubernetes/manifest/microservices/ministack -f kubernetes/manifest/full

# the umbrella chart (the all-in-one `full` image by default), and the role split
helm dependency build kubernetes/helm/emuplane
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true

# one component on its own
helm install ministack kubernetes/helm/ministack \
  --namespace emuplane-mini --create-namespace

# kustomize, microservices and full
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/local | kubectl apply -f -
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/full | kubectl apply -f -
```

The images start at the first release that publishes them (the four-image release), and
every file here pins that release. `kubernetes/manifest/shared/10-bootstrap.yaml` is
shared by both shapes, and both kustomize bases include it.

Helm installs a chart into the release namespace, so the chart does not create one: name
it with `--namespace` (and `--create-namespace` on a fresh cluster). Installing without
those puts everything in `default`.

The `emuplane` Namespace enforces the Pod Security `baseline` profile. `restricted` is out
of reach while MiniStack runs as root; its own namespace is the way to get there.

### From the chart repository

The charts are published with this site, so no checkout is needed:

```bash
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm repo update

helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true
```

`emuplane` is the whole workload; `emuplane-bootstrap`, `emuplane-gateway`,
`emuplane-web` and `ministack` install one component each. A published chart bundles its
dependencies, so the repository fetch is the only one.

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
and skip `11-statefulset.yaml`; with Helm, `--set ministack.controller=Deployment`. The
`bootstrap` Job must stay enabled in both shapes: without it the control exits
`StoreNotProvisioned`. MiniStack storage is a new volume via
`ministack.persistence.storageClass` or an existing PVC via `ministack.persistence.existingClaim`.

To let MiniStack start ECS/EKS/DocumentDB/RDS containers, mount the node's Podman socket:
a plain manifest in `kubernetes/manifest/alternatives/ministack/11-statefulset-podman.yaml`,
or `--set ministack.podmanSocket.enabled=true` with Helm. The node must run Podman; a
containerd-only k3s node has no such socket, so those services stay records.

Each component ships its own Service, ServiceAccount, PodDisruptionBudget, HPA and
NetworkPolicy; the last three are off by default.

## Ordering

The `bootstrap` Job creates the control's own DynamoDB tables. It carries
`sync-wave: "1"` under Argo CD — after MiniStack (wave 0) and before the control
(wave 2) — and an init container that waits for MiniStack's health endpoint.
The gateway and the bootstrap Job wait on that endpoint; the console waits for the
gateway and reaches the emulator only through it, health included. With
`networkPolicy.enabled`, MiniStack accepts those two and nothing else.
Re-run the Job with `kubectl -n emuplane delete job bootstrap` and apply again.

With Argo CD, apply `argo-cd/applicationset.yaml` to the cluster that runs it and point
`destination` at your target cluster. The ApplicationSet renders one Application and
carries the chart's switch: `microservices: true` for the role images, `false` for the
all-in-one image. Both shapes write the same Namespace, ConfigMap and Secret, so a cluster
runs one shape.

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

## What does not work

The emulator starts sibling containers for ECS, EKS, DocumentDB, RDS and the RDS Data
API by talking to a Docker API. A pod has no such socket, so those five services do not
start containers on Kubernetes; everything else is a record. This is the same limitation
listed in [Limits](../reference/limits.md), and why the lab runs them on a VM with the
Podman socket mounted.

## Private overrides

Every file here is generic, so another user can import it. A cluster-specific override —
a destination, a host, a secret — goes in a gitignored file: a `*.local.yaml` or
`*.lab.yaml` beside the manifests, a `lab/` overlay under `kubernetes/kustomize/overlays/`,
a `values.local.yaml` in a chart, or an `application.local.yaml` beside the Argo CD
Application.
