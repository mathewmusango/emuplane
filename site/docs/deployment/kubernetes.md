---
sidebar_position: 4
title: Running Kubernetes
---

Emuplane ships in two shapes: the all-in-one image as one workload, or the role images as
four — MiniStack, its first-setup Job, the gateway and the console. The repository
carries Helm charts (an umbrella and one per component) and two Argo CD installs — the
whole workload, and the emulator on its own — so the same objects work with `helm` or a
GitOps controller.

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

With `global.networkPolicy.enabled` — one rule set for the control, rendered once per
workload — the namespace starts closed: the console and the gateway accept their ports,
the gateway and the bootstrap Job reach MiniStack, and MiniStack, which keeps its own
policy, admits only those. An empty rule list with `policyTypes` still set is a
default-deny for that workload.

## Layout

Helm carries the two shapes as one value, so the set does not double.

| Folder | What it is |
| --- | --- |
| `kubernetes/helm/` | the `emuplane` umbrella and one chart per component; the shape is `global.microservices.enabled`, not a folder |
| `kubernetes/install/emuplane/` | the control plane: `argo-cd/` and `helm/` |
| `kubernetes/install/ministack/` | the emulator alone: `argo-cd/` and `helm/` |
| `kubernetes/install/bootstrap/` | the first-setup Job alone: `argo-cd/` and `helm/` |
| `kubernetes/install/gateway/` | the gateway alone: `argo-cd/` and `helm/` |
| `kubernetes/install/web/` | the console alone: `argo-cd/` and `helm/` |

## The shape and its defaults

`helm/emuplane` is the whole workload: each role is a chart of its own at
`kubernetes/helm/<component>/`, installable alone, and the all-in-one Deployment lives in
the umbrella itself. The umbrella carries the defaults that decide the deployment:

| Value | Default | What it does |
| --- | --- | --- |
| `global.microservices.enabled` | `false` | `false` renders the all-in-one Deployment; `true` renders the `gateway` and `web` role charts |
| `global.backendUrl` | `""` | the emulator address every component uses; required when `global.emulator.enabled` is false, and empty otherwise means `http://ministack:4566` in the release namespace |
| `global.emulator.enabled` | `false` | the umbrella's dependency condition; `true` bundles the emulator in the release namespace, `false` leaves it to another namespace, cluster or install |
| `global.emulator.type` | `default` | which emulator a bundled install runs; `default` is MiniStack |

Setting the shape to `true` suppresses the all-in-one Deployment and renders `gateway`
and `web`; MiniStack and the bootstrap Job run in both shapes. The umbrella passes the
wiring (`global.backendUrl`, `clientUrl`) and owns the shared objects. MiniStack has no
namespace value of its own: Helm puts it in the release namespace, so moving it means
installing the `ministack` chart separately in its own namespace and pointing
`global.backendUrl` there. That is the only way to give the emulator a privileged
namespace without relaxing the control plane's admission. Every component chart renders
on its own; the umbrella disables one through a `condition:` in `Chart.yaml`, so a
standalone `helm install` of a component needs no `enabled` value.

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
# the all-in-one image, with the emulator bundled
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace \
  --set global.emulator.enabled=true

# the role images
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true \
  --set global.emulator.enabled=true
```

`--namespace` is the release namespace, and Helm installs a chart there; without it
everything lands in `default`. The published umbrella bundles its dependencies, so the
repository fetch is the only one. `--create-namespace` creates a bare namespace; label
it `pod-security.kubernetes.io/enforce=baseline` for the admission the Argo CD
ApplicationSet applies.

### One microservice at a time

The component charts are published as well, so the role images can be installed
separately — MiniStack first, then the first-setup Job, the gateway and the console:

```bash
kubectl create namespace emuplane

helm install ministack emuplane/ministack --namespace emuplane
helm install bootstrap emuplane/emuplane-bootstrap --namespace emuplane
helm install gateway emuplane/emuplane-gateway --namespace emuplane
helm install web emuplane/emuplane-web --namespace emuplane
```

Each component creates its own `<release>-config` and `<release>-secrets` from its
values (the bootstrap Job only needs a ConfigMap), so a standalone install needs no
shared object and two releases cannot claim the same one. To share one pair instead,
create it once from the umbrella's shared template and point each release at it:

```bash
helm template emuplane emuplane/emuplane --namespace emuplane \
  --show-only templates/shared.yaml.tpl | kubectl apply -n emuplane -f -
helm install gateway emuplane/emuplane-gateway --namespace emuplane \
  --set configMapName=emuplane-config --set secretName=emuplane-secrets
```

The umbrella is what creates the
exposure object (an Ingress); components installed alone leave their Services ClusterIP,
so reach them
with `kubectl port-forward` or your own route. The bootstrap Job must run in both
shapes: without it the control exits `StoreNotProvisioned`.

### The emulator in its own namespace

MiniStack can run separately, which is what the container-backed services need: the
`docker:dind` sidecar is privileged, and the control plane should stay at `baseline`.
Create a namespace that admits it, then install the emulator chart there:

```bash
kubectl create namespace ministack
kubectl label namespace ministack pod-security.kubernetes.io/enforce=privileged

helm install ministack emuplane/ministack \
  --namespace ministack \
  --set dind.enabled=true \
  --set service.headless=true \
  --set host=ministack.ministack.svc.cluster.local \
  --set terminationGracePeriodSeconds=60
```

The namespace can come from the chart instead of `kubectl`: `namespace.create=true`
renders a `Namespace` (named by `namespace.name`, or the release namespace) labelled
`pod-security.kubernetes.io/enforce=privileged`; `namespace.podSecurityEnforce`
changes the level. Helm will not adopt a namespace it did not create, so keep the
two `kubectl` lines above, or install with `--create-namespace --take-ownership`
and `--set namespace.create=true`.

`service.headless` makes the Service resolve to the pod IP with no port list, so the
dynamic ports an emulated EKS cluster publishes are reachable from another pod. `host`
is the address MiniStack writes into the EKS cluster endpoints, so a client in the
cluster can use the kubeconfig it returns; from a laptop, forward the assigned port:
`kubectl -n ministack port-forward pod/ministack-0 <port>` (a headless Service
has no ClusterIP to forward).

Then install the control plane against it, with its own MiniStack disabled:

```bash
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true \
  --set global.emulator.enabled=false \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

`dind.persistence.enabled` keeps `/var/lib/docker` on a second volume, so the nested
containers survive a pod restart; without it they are recreated (MiniStack's own state
is already on its PVC). A volume backed by overlay (k3s `local-path`) needs
`dind.storageDriver=vfs`, or use a block-backed StorageClass. Raise `dind.resources` when
you run an emulated EKS cluster; the emulator's own requests are small, the nested k3s
container is not.

The same chart works in another cluster. The emulator's Service is ClusterIP (or
headless), so put your own routable Service or Ingress in front of it and point
`global.backendUrl` at the address it gets; the control in the other cluster needs no
local MiniStack (`global.emulator.enabled=false`). A headless Service is for dynamic ports
inside one cluster: anything routable serves 4566 only, so an emulated EKS API server does
not cross clusters without exposing its assigned port yourself.

## Argo CD

One ApplicationSet ships, rendering two Applications. `emuplane` in the `emuplane`
namespace is the control plane (`microservices: true`) with its own emulator disabled;
`ministack` in the `ministack` namespace runs the emulator chart with `dind.enabled`,
a headless Service and `host` set to that Service. Each element names the admission its
namespace needs (`pss: baseline` and `pss: privileged`), which `managedNamespaceMetadata`
applies when Argo creates the namespace.

```bash
kubectl apply -f kubernetes/install/emuplane/argo-cd/applicationset.yaml
```

It points at the charts at the release tag (not `main`) and sets `global.backendUrl` to
the emulator's Service, so the control reaches it across namespaces. It also enables the
single `global.networkPolicy` and supplies the cross-namespace peers (the emulator's
`ingress` admits the `emuplane` namespace on 4566; the control's `egress` names
`ministack`), so the policies only bite once `global.networkPolicy.enabled` is
on. `microservices: true` in the control's values renders
the role images and `false` the all-in-one image. Point `destination` at your target
cluster with a private override. `release-plan` moves `targetRevision` with each release.

The emulator's PVC is namespace-scoped, so the split starts a new store. An existing
`emuplane` Application keeps its PVC (`data-ministack-0`) in `emuplane` until you remove
it; copy anything you need before relying on the new emulator.

An Application applied from the 0.13.0 manifests is not owned by the ApplicationSet, so
Argo CD will not adopt it. Remove it first — strip its finalizer, or the delete cascades
to the workloads it manages:

```bash
kubectl -n argocd patch application emuplane --type=merge \
  -p '{"metadata":{"finalizers":null}}'
kubectl -n argocd delete application emuplane
kubectl apply -f kubernetes/install/emuplane/argo-cd/applicationset.yaml
```

The delete orphans the control's resources, and the ApplicationSet's first sync adopts
them. The emulator is a new install, not a moved one.

A second cluster can take the emulator alone, with no control plane:

```bash
kubectl apply -f kubernetes/install/ministack/argo-cd/application.yaml
```

That Application installs the `ministack` chart in `ministack` with dind, a
headless Service and the `privileged` namespace label. Point the control plane in the
first cluster at the Service this one publishes (`global.backendUrl`) and leave its own
`global.emulator.enabled=false`. The same values are in
`kubernetes/install/ministack/helm/values.yaml`, so a Helm install reproduces the
Application with `-f` and `--set namespace.create=true --take-ownership`; a Helm
without `--take-ownership` can label the namespace instead.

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
Argo CD orders resources inside an Application, not across Applications. Each chart
creates its own `<release>-config`/`<release>-secrets` by default. In the umbrella,
`global.configMapName`/`global.secretName` name the shared pair for every component
(empty renders `<release>-config`/`<release>-secrets`), and a component's own key
overrides it for that workload; the umbrella's pair is
`--show-only templates/shared.yaml.tpl`.

## Reaching the console and gateway

`exposure.type` selects how clients reach the console (:4570) and gateway (:4571):
`ingress` (hosts on one Ingress) or `none` (ClusterIP only, the default). Set
`exposure.consoleHost`/`gatewayHost` (and `tls`) with `ingress`; `consoleUrl`/
`gatewayUrl` then default to the published address. Gateway API and LoadBalancer
exposure are parked until after the next release.

With `none` the URLs say `localhost` and assume a port-forward:

```bash
kubectl -n emuplane port-forward service/emuplane 4570 4571   # full image
kubectl -n emuplane port-forward service/web 4570 &           # role images
kubectl -n emuplane port-forward service/gateway 4571
```

MiniStack is a **StatefulSet** (one pod, `volumeClaimTemplates`); there is no Deployment
path. Storage is a new volume via `emulator-ministack.persistence.storageClass` or an existing PVC
via `emulator-ministack.persistence.existingClaim`.

To let MiniStack start ECS/EKS/DocumentDB/RDS containers, give it a Docker API:
`dind.enabled=true` adds a privileged `docker:dind` sidecar behind a shared socket (above).
Without it the pod has no API and those services stay records. The daemon also needs the
registry: allow egress on 443 (or set `MINISTACK_IMAGE_PREFIX` to an internal mirror and
allow that), otherwise the images never pull and the services stay records with no error.

The chart also takes the usual escape hatches: `extraEnv`/`extraEnvFrom` for MiniStack's
own variables (`USE_SSL`, `SMTP_HOST`, `LAMBDA_EXECUTOR`, `MINISTACK_IMAGE_PREFIX`, ...),
`image.pullPolicy`/`imagePullSecrets`, `appArmorProfile` (empty by default, so the field
is omitted and both a `baseline` namespace and an AppArmor-less node accept it; set
`RuntimeDefault` where AppArmor is enforced),
`nodeSelector`/`tolerations`/`affinity`/
`priorityClassName`, and the `networkPolicy.ingress`/`egress` rule lists plus
`networkPolicy.policyTypes` (both directions by default). `networkPolicy.provider` picks
the resource: `default` is a `networking.k8s.io/v1` `NetworkPolicy` (Cilium enforces it
natively), and `cilium` is a `cilium.io/v2` `CiliumNetworkPolicy` built from
`networkPolicy.cilium.ingress`/`egress` in Cilium's own shape (`fromEndpoints`,
`toPorts`, `toFQDNs`), passed verbatim. `networkPolicy.cilium.policyType` is
`CiliumNetworkPolicy` or `CiliumClusterwideNetworkPolicy` (cluster-scoped; the name then
carries the release namespace). The umbrella keeps one `global.networkPolicy`, the same
shape a standalone chart takes, and renders it once per control workload with that
workload's pod selector; the components carry no policy of their own, and MiniStack keeps
its own. Workloads carry
`emuplane.io/role-<role>` labels, and the all-in-one pod carries `role-gateway` **and**
`role-console`, so one `role-gateway` peer covers the gateway and the full image. With
policies on, the split adds a `namespaceSelector` peer on both sides (the emulator admits
`emuplane` on 4566; the control's egress names `ministack`), so the rules cross the
namespace.
Every empty value in a chart's `values.yaml` has a YAML example below it.

Every workload ships a ServiceAccount; the console, gateway, full
image and MiniStack also ship a Service and a PodDisruptionBudget. The PDB is off by
default (`podDisruptionBudget.enabled`), as is the shared `global.networkPolicy`.
MiniStack keeps one pod and has no HPA: a second replica would
own a second copy of the emulator's state.

## Ordering

The `bootstrap` Job creates the control's own DynamoDB tables. It carries
`sync-wave: "1"` under Argo CD — after MiniStack (wave 0) and before the control
(wave 2) — and an init container that waits for MiniStack's health endpoint.
The gateway and the bootstrap Job wait on that endpoint; the console waits for the
gateway and reaches the emulator only through it, health included. With
`global.networkPolicy.enabled`, MiniStack accepts those two and nothing else.
Re-run the Job with `kubectl -n emuplane delete job bootstrap` and apply again.

## What does not work

The emulator starts sibling containers for ECS, EKS, DocumentDB, RDS and the RDS Data
API by talking to a Docker API. Without `dind.enabled`, a pod has no such API, so those
five services stay control-plane records. With dind they run, but nested in a privileged
pod, and an emulated EKS cluster's API server is reachable only where the pod's dynamic
port is: another pod through the headless Service, or a `kubectl port-forward` from a
laptop. This is the same limitation listed in [Limits](../reference/limits.md); the lab
keeps the Podman socket on a VM for the container services it wants to run.

## Private overrides

Every file here is generic, so another user can import it. A cluster-specific override —
a destination, a host, a secret — goes in a gitignored file: a `*.local.yaml` or
`*.lab.yaml` beside the Argo CD manifest, or a `values.local.yaml` in a chart.
