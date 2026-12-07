---
sidebar_position: 4
title: Running Kubernetes
---

Emuplane is **two Helm releases**: `emuplane` (control) and `ministack` (emulator). One
release is one namespace, so the emulator cannot be part of the control chart. Install them
in the same namespace or separate ones; the emulator's `docker:dind` sidecar needs
`privileged`, so the default is separate — control at `baseline`, emulator in `ministack`.

```mermaid
flowchart TD
  subgraph control["emuplane · namespace emuplane · baseline"]
    umbrella["umbrella chart: ConfigMap, Secret"]
    umbrella --> workload["all-in-one, or gateway + web"]
    umbrella --> bootstrap["bootstrap Job"]
  end
  subgraph emulator["ministack · namespace ministack · privileged"]
    mini["MiniStack StatefulSet + PVC"]
    dind["docker:dind (optional)"]
    mini -.-> dind
  end
  workload -- backendUrl --> mini
  bootstrap -- backendUrl --> mini
```

Charts install from the OCI registry at `oci://ghcr.io/mathewmusango/charts`. The same
versions are also published to the Helm repository at
`https://mathewmusango.github.io/emuplane/charts` if you prefer `helm repo add`. Pin a
release with `--version X.Y.Z`.

## Install

<Tabs groupId="k8s-component" defaultValue="emuplane">
  <TabItem value="emuplane" label="emuplane (control)">

<Tabs groupId="installation-shape" defaultValue="full">
  <TabItem value="full" label="One image">

The console and the gateway in one process (default):

```bash
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

  </TabItem>
  <TabItem value="microservices" label="Microservices">

The gateway and console role charts, plus the bootstrap Job:

```bash
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

Or install the components separately, after the emulator (see the emulator tab):

```bash
kubectl create namespace emuplane

helm install emuplane-bootstrap oci://ghcr.io/mathewmusango/charts/emuplane-bootstrap --namespace emuplane
helm install emuplane-gateway oci://ghcr.io/mathewmusango/charts/emuplane-gateway --namespace emuplane
helm install emuplane-web oci://ghcr.io/mathewmusango/charts/emuplane-web --namespace emuplane
```

  </TabItem>
</Tabs>

<Tabs groupId="k8s-method" defaultValue="helm">
  <TabItem value="helm" label="Helm">

`global.backendUrl` is required — the umbrella has no emulator. Use `http://ministack:4566`
when the emulator is in the same namespace. `--namespace` is the release namespace;
`--create-namespace` makes a bare one, so label it
`pod-security.kubernetes.io/enforce=baseline`. Override with `-f values.yaml`; every default
is on [Helm values](kubernetes-values.md).

  </TabItem>
  <TabItem value="argo-cd" label="Argo CD">

```bash
kubectl apply -f install/kubernetes/emuplane/argo-cd/application.yaml
```

The Application installs Microservice mode in `emuplane` at `baseline`, points
`global.backendUrl` at the emulator and pins the release tag.

  </TabItem>
</Tabs>

  </TabItem>
  <TabItem value="emulator" label="emulator (MiniStack)">

A one-replica **StatefulSet** with a PVC. The Service is headless by default, so an emulated
EKS cluster's dynamic port is reachable from another pod. `dind.enabled` adds a privileged
`docker:dind` sidecar for ECS, EKS, RDS, DocumentDB and ElastiCache; the namespace must be
`privileged`.

<Tabs groupId="k8s-method" defaultValue="helm">
  <TabItem value="helm" label="Helm">

```bash
helm install ministack oci://ghcr.io/mathewmusango/charts/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set namespace.create=true \
  --set dind.enabled=true \
  --set terminationGracePeriodSeconds=60
```

`namespace.create` labels the namespace `privileged`; an existing namespace needs
`--take-ownership`. `host` defaults to `ministack.<namespace>.svc.cluster.local`.

  </TabItem>
  <TabItem value="argo-cd" label="Argo CD">

```bash
kubectl apply -f install/kubernetes/ministack/argo-cd/application.yaml
```

The Application installs the chart in `ministack` with dind, a headless Service and the
`privileged` label, and pins the release tag.

  </TabItem>
</Tabs>

  </TabItem>
</Tabs>

## Reach the console and gateway

`exposure.type` is `none` (ClusterIP, the default) or `ingress` (one host per port). With
`none`:

```bash
kubectl -n emuplane port-forward service/emuplane 4570 4571    # one image
kubectl -n emuplane port-forward service/emuplane-web 4570 &   # Microservices
kubectl -n emuplane port-forward service/emuplane-gateway 4571
```

## Ordering

The bootstrap Job creates the control's tables. Its name carries a hash of its inputs, so a
new release runs it once and unchanged values keep it; under Argo CD it is
`sync-wave: "1"`. It waits for the emulator's health endpoint, the gateway waits for the
emulator, and the console reaches the emulator only through the gateway.

## What does not work

Without `dind.enabled` a pod has no Docker API, so ECS, EKS, DocumentDB, RDS and the RDS
Data API stay records. With dind they run, but an emulated EKS API server is reachable only
through the headless Service (another pod) or a `kubectl port-forward` (a laptop). See
[Limits](../reference/limits.md).
