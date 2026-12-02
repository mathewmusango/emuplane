---
sidebar_position: 4
title: Running Kubernetes
---

The four role images run as four workloads: the emulator, its first-setup Job, the
gateway and the console. The repository carries plain manifests, Kustomize bases and
overlays, a Helm umbrella chart with one chart per component, and an Argo CD Application
for each shape, so the same objects work with `kubectl`, `helm` or a GitOps controller.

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
| `kubernetes/helm/emuplane/charts/` | one chart per component |
| `kubernetes/argo-cd/` | an Application per shape |

## The charts

The umbrella is the whole workload; each component is a chart of its own, so it can be
rendered or installed alone.

```mermaid
flowchart TD
  umbrella["emuplane: Namespace, ConfigMap, Secret, wiring"]
  umbrella --> ministack["charts/ministack: the emulator and its volume"]
  umbrella --> bootstrap["charts/bootstrap: the first-setup Job"]
  umbrella --> gateway["charts/gateway: the gateway"]
  umbrella --> web["charts/web: the console"]
  umbrella -. "global.microservices.enabled" .-> full["charts/full: console and gateway in one process"]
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
helm install emuplane kubernetes/helm/emuplane
helm install emuplane kubernetes/helm/emuplane \
  --set global.microservices.enabled=true

# one component on its own
helm template gateway kubernetes/helm/emuplane/charts/gateway

# kustomize, microservices and full
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/local | kubectl apply -f -
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/full | kubectl apply -f -
```

The images start at the first release that publishes them (the four-image release), and
every file here pins that release. `kubernetes/manifest/shared/10-bootstrap.yaml` is
shared by both shapes, and both kustomize bases include it.

The `emuplane` Namespace enforces the Pod Security `baseline` profile. `restricted` is out
of reach while MiniStack runs as root; its own namespace is the way to get there.

## Reaching the console and gateway

`exposure.type` selects how clients reach the console (:4570) and gateway (:4571):
`apigateway` (default; a Gateway API Gateway + two HTTPRoutes), `ingress`,
`loadbalancer`, or `none` (ClusterIP only). `gateway` is accepted as an alias for
`apigateway`. Set `exposure.consoleHost`/`gatewayHost` (and `tls`) or
`exposure.loadBalancer.ip`; `consoleUrl`/`gatewayUrl` default to the published address.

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

With Argo CD, apply `argo-cd/microservices/application.yaml` or
`argo-cd/full/application.yaml` to the cluster that runs it and point `destination` at
your target cluster. Both write the same Namespace, ConfigMap and Secret, so apply one or
the other, not both.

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
