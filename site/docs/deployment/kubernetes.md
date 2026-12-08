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
    umbrella --> workload["gateway + web (standard), or all-in-one"]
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

Every chart ships a `values.schema.json`, so `helm install` refuses a value whose type
contradicts the default instead of rendering a manifest the pod cannot use. The OCI
copies are signed keyless with cosign at release time:

```bash
cosign verify ghcr.io/mathewmusango/charts/emuplane:X.Y.Z \
  --certificate-identity-regexp 'https://github.com/mathewmusango/emuplane/.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

## Install

Kubernetes standardizes on **Microservices** (the gateway and console role charts); the
all-in-one image remains the single-process alternative. The exposure, auth and URL values
are the same in both shapes.

<Tabs groupId="k8s-component" defaultValue="emuplane">
  <TabItem value="emuplane" label="emuplane (control)">

<Tabs groupId="installation-shape" defaultValue="microservices">
  <TabItem value="microservices" label="Microservices (standard)">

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
  <TabItem value="full" label="One image (alternative)">

The console and the gateway in one process, for a small install:

```bash
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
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

`exposure.type` is `none` (ClusterIP, the default), `loadBalancer` (the all-in-one
Service is a LoadBalancer), or `gateway` (a Gateway API Gateway + HTTPRoutes, Cilium by
default). With `none`:

```bash
kubectl -n emuplane port-forward service/emuplane 4570 4571    # one image
kubectl -n emuplane port-forward service/emuplane-web 4570 &   # Microservices
kubectl -n emuplane port-forward service/emuplane-gateway 4571
```

With `loadBalancer` in Microservice mode, set `emuplane-web.service.type=LoadBalancer`
and `emuplane-gateway.service.type=LoadBalancer` as well. With `gateway`, both hostnames
are required; TLS defaults to a Secret in `cilium-secrets`, and the chart generates the
`ReferenceGrant` when that differs from the release namespace:

```yaml
exposure:
  type: gateway
  consoleHost: console.example.com
  gatewayHost: gateway.example.com
  tls:
    enabled: true
    secretName: emuplane-tls
    secretNamespace: ""       # cilium-secrets
```

The Secret must already exist in `secretNamespace`; the chart does not issue certificates.
A cross-namespace reference gets a generated Cilium/Gateway API `ReferenceGrant`.

`exposure.gateway.create=true` (the default) provisions the Gateway and the routes. To use a
Gateway you already run — in this namespace or another — set `parentRefs`; the chart then
renders the routes only (and `create` is implied false):

```yaml
exposure:
  type: gateway
  consoleHost: console.example.com
  gatewayHost: gateway.example.com
  gateway:
    parentRefs:
      - name: shared
        namespace: edge
```

The parent Gateway's `allowedRoutes` must permit this release namespace, and it owns TLS:
leave `exposure.tls.enabled=false`. `exposure.gateway.className` is the installed
GatewayClass and is provider-neutral — Cilium, NGINX, Traefik, Istio and Envoy Gateway all
work; the chart renders only standard `Gateway`, `HTTPRoute` and `ReferenceGrant` objects.

For a shared Gateway, set `allowedRoutes` once on the release that owns it:

```yaml
  gateway:
    allowedRoutes:
      namespaces:
        from: All
```

Routes-only releases then set only `parentRefs` (use `sectionName: https` when the parent
also has an HTTP listener). Gateway names default to `<release>-gw`. When TLS is enabled
and the chart owns the Gateway, it also adds an HTTP listener on port 80 and a 301 redirect
route to HTTPS; list any extra shared-Gateway hosts in `gateway.redirectHosts`. Keep
LoadBalancer `externalTrafficPolicy: Cluster` (the default); `Local` can drop packets with
Cilium's L2 leader election.

The standalone `emuplane-gateway`, `emuplane-web` and `ministack` charts take the same
`exposure` block with `exposure.host` as their own hostname.

One domain is enough: leave `gatewayHost` empty and set a path prefix. The console and
`/api` stay on `/`, the gateway is served at `/gateway`, and the gateway strips the prefix
after verifying the client's SigV4 signature before forwarding to the emulator:

```yaml
exposure:
  type: gateway
  consoleHost: emuplane.example.com
  gateway:
    pathPrefix: /gateway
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
