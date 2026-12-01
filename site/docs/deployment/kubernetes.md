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

## Layout

| Folder | What it is |
| --- | --- |
| `kubernetes/manifest/` | plain YAML, one folder per component, with `shared/` for the Namespace, ConfigMap and Secret |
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
  umbrella -. "full.enabled" .-> full["charts/full: console and gateway in one process"]
```

`full.enabled` swaps the all-in-one image in for the three role charts. Each chart
carries its
own image tag, resources and storage, which is also what the release plan bumps.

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
  --set microservices.enabled=true --set full.enabled=false

# one component on its own
helm template gateway kubernetes/helm/emuplane/charts/gateway

# kustomize, microservices and full
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/local | kubectl apply -f -
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/full | kubectl apply -f -
```

The images start at the first release that publishes them (the four-image release), and
every file here pins that release. Set `EP_CONSOLE_URL` and `EP_GATEWAY_URL` to the
addresses a Gateway or Ingress publishes — the defaults say `localhost` — and fill the
mail settings in the Secret to send reset links.

MiniStack is a **StatefulSet by default** (one pod, `volumeClaimTemplates`). To use a
Deployment instead, apply `kubernetes/manifest/alternatives/ministack/{10-pvc,11-deployment}.yaml`
and skip `11-statefulset.yaml`; with Helm, `--set ministack.controller=Deployment`. The
`bootstrap` Job must stay enabled in both shapes: without it the control exits
`StoreNotProvisioned`. To let MiniStack start ECS/DocumentDB containers, mount the node's
Podman socket with `--set ministack.podmanSocket.enabled=true`.

`exposure.type` selects how clients reach the console and gateway: `gateway` (default, a
Gateway API Gateway + HTTPRoutes), `ingress`, `loadbalancer`, or `none` (port-forward).
Set `exposure.consoleHost`/`gatewayHost` or `exposure.loadBalancer.ip`; `consoleUrl` and
`gatewayUrl` default to the published address. MiniStack storage is a new volume via
`ministack.persistence.storageClass` or an existing PVC via `ministack.persistence.existingClaim`.
Each component ships its own Service, ServiceAccount, PodDisruptionBudget, HPA and
NetworkPolicy; the last three are off by default.

## Ordering

The `bootstrap` Job creates the control's own DynamoDB tables. Under Argo CD it carries
`sync-wave: "-1"` and runs before the Deployments; elsewhere the gateway and the console
keep restarting until the Job completes, then start cleanly. Re-run it with
`kubectl -n emuplane delete job bootstrap` and apply again.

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
