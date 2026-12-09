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
    gateway["gateway Deployment :4571"]
    web["console Deployment :4570"]
    shared["shared ConfigMap + Secret"]
    shared --> gateway
    shared --> web
    bootstrap["bootstrap Job"]
  end
  subgraph emulator["ministack · namespace ministack · privileged"]
    mini["MiniStack StatefulSet + PVC"]
    dind["docker:dind (optional)"]
    mini -.-> dind
  end
  gateway -- backendUrl --> mini
  bootstrap -- backendUrl --> mini
  web -- clientUrl --> gateway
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

Kubernetes runs the **Microservices** shape: the gateway, the console and the bootstrap Job
are three workloads in the one `emuplane` chart. There is no all-in-one alternative and no
separate component chart to install.

<Tabs groupId="k8s-component" defaultValue="emuplane">
  <TabItem value="emuplane" label="emuplane (control)">

```bash
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

<Tabs groupId="k8s-method" defaultValue="helm">
  <TabItem value="helm" label="Helm">

`global.backendUrl` is required — the chart has no emulator. Use `http://ministack:4566`
when the emulator is in the same namespace. `--namespace` is the release namespace;
`--create-namespace` makes a bare one, so label it
`pod-security.kubernetes.io/enforce=baseline`. Override with `-f values.yaml`; every default
is on [Helm values](kubernetes-values.md).

  </TabItem>
  <TabItem value="argo-cd" label="Argo CD">

```bash
kubectl apply -f install/kubernetes/emuplane/argo-cd/application.yaml
```

The Application installs the three control workloads in `emuplane` at `baseline`, points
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

`exposure.type` is `none` (ClusterIP, the default), `loadBalancer` (both control Services
are LoadBalancers), or `gateway` (a Gateway API Gateway + HTTPRoutes, Cilium by default).
With `none`:

```bash
kubectl -n emuplane port-forward service/emuplane-web 4570 &
kubectl -n emuplane port-forward service/emuplane-gateway 4571
```

With `loadBalancer`, both Services get their own provider address: **two addresses,
not one shared IP**. If you want one address for the console, `/api` and the gateway, use
`gateway`; a Service selects one set of pods, so two workloads cannot share one
LoadBalancer Service.

### One host, path-routed

`exposure.host` is the one public host. The console and `/api` are served at `/`, the
gateway under `pathPrefix` (default `/gateway`); the gateway strips the prefix after
verifying the client's SigV4 signature.

```yaml
exposure:
  type: gateway
  host: emuplane.workload.com
  gateway:
    create: true            # this release owns the Gateway
    pathPrefix: /gateway
  tls:
    enabled: true
    secretName: emuplane-tls
    secretNamespace: ""     # cilium-secrets
```

The Secret must already exist in `secretNamespace`; the chart does not issue certificates.
A cross-namespace reference gets a generated Cilium/Gateway API `ReferenceGrant`.

`exposure.gateway.create` is **false** by default. Set `create: true` to provision the
Gateway and routes, or set `parentRefs` to attach the routes to a Gateway you already run
(in this namespace or another) — `parentRefs` implies `create: false`, and setting neither
fails the render with a clear message:

```yaml
exposure:
  type: gateway
  host: emuplane.workload.com
  gateway:
    parentRefs:
      - name: shared
        namespace: edge
        sectionName: https
```

The parent Gateway's `allowedRoutes` must permit this release namespace, and it owns TLS:
leave `exposure.tls.enabled=false`. `exposure.gateway.className` is the installed
GatewayClass and is provider-neutral — Cilium, NGINX, Traefik, Istio and Envoy Gateway all
work; the chart renders only standard `Gateway`, `HTTPRoute` and `ReferenceGrant` objects.

For a shared Gateway, set `allowedRoutes` once on the release that owns it. Prefer a
namespace `Selector` over `All`, and include the Gateway's own namespace when it also
serves routes there:

```yaml
  gateway:
    allowedRoutes:
      namespaces:
        from: Selector
        selector:
          matchExpressions:
            - key: kubernetes.io/metadata.name
              operator: In
              values: [emuplane, ministack]
```

Routes-only releases then set only `parentRefs` (use `sectionName: https` when the parent
also has an HTTP listener). Gateway names default to `<release>-gw`. When TLS is enabled
and the chart owns the Gateway, it also adds an HTTP listener on port 80 and a 301 redirect
route to HTTPS. Keep LoadBalancer `externalTrafficPolicy: Cluster` (the default); `Local`
can drop packets with Cilium's L2 leader election.

The console is `emuplane-web` on :4570 and the gateway is `emuplane-gateway` on :4571; the
`ministack` chart takes the same `exposure` block with `exposure.host` as its own hostname.

## Pod-to-pod traffic

NetworkPolicy is segmentation, not encryption. Pod transit is encrypted by the CNI: with
Cilium, `enable-wireguard: true` and `encrypt-node: true` in `cilium-config`, and
`cilium-dbg status` reports `Encryption: Wireguard`. Multi-node clusters then encrypt the
node-to-node hops; on one node, same-node pod traffic stays local.

- **In transit**: WireGuard (or IPsec) at the CNI is the cheapest layer and needs no app
  change. If you also need authenticated pod identities, enable Cilium mutual
  authentication (SPIFFE/SPIRE); NetworkPolicy already gives the L3/L4 identity boundary.
- **At the edge**: the Gateway terminates TLS and `EP_GATEWAY_AUTH=on` verifies SigV4 at the
  gateway; clients never reach the control or the emulator directly.
- **Emulator TLS**: `ministack.ssl.enabled=true` sets `USE_SSL=1`, so MiniStack serves HTTPS
  (self-signed, or `MINISTACK_SSL_CERT`/`MINISTACK_SSL_KEY` from `ministack.ssl.secretName`,
  a `kubernetes.io/tls` Secret). The control's clients do not speak HTTPS yet, so use this
  to expose the emulator outside the cluster; in-cluster transit is already WireGuard. dind
  listens on a unix socket, not a TCP port, so `ssl` does not apply to it.
- **At rest**: the store lives on the emulator's PVC; that is the volume to encrypt.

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
