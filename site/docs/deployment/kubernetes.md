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
  gateway -- global.backend.host --> mini
  bootstrap -- global.backend.host --> mini
  web -- EP_CLIENT_URL --> gateway
```

Charts install from the OCI registry at `oci://ghcr.io/mathewmusango/charts`. The same
versions are also published to the Helm repository at
[mathewmusango.github.io/emuplane/charts](https://mathewmusango.github.io/emuplane/charts).
Pin a release with `--version X.Y.Z`.

```bash
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm repo update
```

OCI is the primary distribution. The Helm repository — the one behind the
[Artifact Hub](https://artifacthub.io/packages/search?repo=emuplane) listing (`emuplane` and
`ministack`) — is the fallback when OCI cannot be used. Each chart's README is its package
page, and the OCI copies carry the keyless cosign signature.

Every chart ships a `values.schema.json`, so `helm install` refuses a value whose type
contradicts the default instead of rendering a manifest the pod cannot use. The OCI
copies are signed keyless with cosign at release time:

```bash
cosign verify ghcr.io/mathewmusango/charts/emuplane:X.Y.Z \
  --certificate-identity-regexp 'https://github.com/mathewmusango/emuplane/.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Both distributions also carry Helm provenance: every `.tgz` has a matching `.tgz.prov`
signed with the chart-signing key, named by the chart's `artifacthub.io/signKey`. Verify a
downloaded package against the public key served beside the index:

```bash
curl -fsSLO https://mathewmusango.github.io/emuplane/charts/signing-key.asc
helm verify --keyring signing-key.asc emuplane-X.Y.Z.tgz
```

:::danger Before you install: AppArmor and user namespaces

- `global.appArmorProfile` defaults to `RuntimeDefault`. A node without AppArmor, or a cluster that does not support the pod-level AppArmor field, rejects the control pods. Set `global.appArmorProfile: ""` before installing or upgrading; the field is then omitted.
- `global.hostUsers` defaults to `false`. A cluster that does not enable user namespaces rejects the control pods. Set `global.hostUsers: true` before installing or upgrading; the field is then omitted.

See [AppArmor](#apparmor) and [User namespaces](#user-namespaces).

:::

## Install

Kubernetes runs the **Microservices** shape: the gateway, the console and the bootstrap Job
are three workloads in the one `emuplane` chart. There is no all-in-one alternative and no
separate component chart to install.

<Tabs groupId="k8s-component" defaultValue="emuplane">
  <TabItem value="emuplane" label="emuplane (control)">

<Tabs groupId="k8s-method" defaultValue="helm">
  <TabItem value="helm" label="Helm">

```bash
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backend.host=ministack.ministack.svc.cluster.local:4566
```

`global.backend.host` is required — the chart has no emulator. Use `ministack:4566`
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
`global.backend.host` at the emulator and pins the release tag.

  </TabItem>
</Tabs>

  </TabItem>
  <TabItem value="emulator" label="emulator (MiniStack)">

A one-replica **StatefulSet** with a PVC. The Service is headless by default, so an emulated
EKS cluster's dynamic port is reachable from another pod. `ministack.dind.enabled` adds a privileged
`docker:dind` sidecar for ECS, EKS, RDS, DocumentDB and ElastiCache; the namespace must be
`privileged`. The emulator authenticates every request (`ministack.auth.enabled`, default
`true`) because Emuplane's gateway fronts it; turn it off only for a bare install on a
trusted network.

<Tabs groupId="k8s-method" defaultValue="helm">
  <TabItem value="helm" label="Helm">

```bash
helm install ministack oci://ghcr.io/mathewmusango/charts/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set ministack.namespace.create=true \
  --set ministack.dind.enabled=true \
  --set ministack.terminationGracePeriodSeconds=60
```

`ministack.namespace.create` labels the namespace `privileged`; an existing namespace needs
`--take-ownership`. `exposure.host` (when exposure is enabled) is also `MINISTACK_HOST`;
otherwise it is `ministack.<namespace>.svc.cluster.local`.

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

### AppArmor

The control pods ask for the `RuntimeDefault` AppArmor profile. The pod-level
`securityContext.appArmorProfile` field needs a cluster that supports it (Kubernetes 1.30+,
with `AppArmorFields` enabled).

:::warning
A node without AppArmor, or a cluster that does not support the pod-level AppArmor field,
rejects the control pods. Set `global.appArmorProfile: ""` before installing or upgrading;
the field is then omitted.
:::

## The emulator's store

The emulator's whole state — tables, accounts, buckets and objects — is the
`data-ministack-0` PVC. A `helm upgrade` or an Argo CD sync restarts the pod, and the
emulator writes its state on shutdown and reads it back on start, so an upgrade keeps it.

A move to a different namespace does not: the PVC is namespace-scoped, so a new namespace
starts an empty store, and deleting the namespace or the PVC does the same. Copy
`/var/lib/ministack/state` (and `s3`, when objects matter) out of the old PVC first, or
expect to sign up again.

Whether the volume itself survives deleting the PVC is the StorageClass's `reclaimPolicy`.
The chart's own class is `Retain`; a cluster default class such as k3s `local-path` is
`Delete`. Set `ministack.persistence.createStorageClass: true` to create and use the chart's
`<release>-<namespace>-retain` class, or name an existing `Retain` class with
`ministack.persistence.storageClass`.

## Bring your own ConfigMap and mail credentials

The control chart generates `<release>-config` from the values and mounts it in every
workload. The emulator chart generates no ConfigMap; its settings live in values and
`extraEnv`. Mail credentials are separate: an inline password becomes
`<release>-smtp-password`, or you can name a Secret you own.

### emuplane (control)

#### Use a ConfigMap you already created

```yaml
global:
  configMap:
    name: emuplane-config
    create: false
```

With `create: false` the chart mounts the named ConfigMap and renders none of its own, so
a GitOps pipeline or an external secrets operator can own it. The ConfigMap carries the
non-secret settings, keyed by their environment names:

| Key | Example |
| --- | --- |
| `EP_BACKEND_URL` | `http://ministack:4566` |
| `EP_BACKEND_TLS_VERIFY` | `off` |
| `EP_STORE_URL` | `http://ministack:4566` |
| `EP_STORE_ACCOUNT` | `111111111111` |
| `EP_STORE_REGION` | `us-east-1` |
| `EP_CONSOLE_URL` | `https://emuplane.example.com/console` |
| `EP_GATEWAY_URL` | `https://emuplane.example.com` |
| `EP_CONSOLE_PATH_PREFIX` | `/console` |
| `EP_GATEWAY_AUTH` | `on` |
| `EP_STARTUP_WAIT_SECONDS` | `60` |
| `EP_POLL_SECONDS` | `10` |
| `TZ` | `UTC` |

The console overrides `EP_STORE_URL` and `EP_BACKEND_URL` to empty and sets `EP_CLIENT_URL`
to the gateway, so its own reads go through the gateway even when this ConfigMap is yours.

The ConfigMap carries the relay settings unless a full mail Secret is used:

| Key | Example |
| --- | --- |
| `EP_MAIL_HOST` | `smtp.example.com` |
| `EP_MAIL_PORT` | `587` |
| `EP_MAIL_SECURITY` | `starttls` |
| `EP_MAIL_USER` | `notices` |
| `EP_MAIL_FROM` | `emuplane@example.com` |

`global.backend.host` and the other values still shape the workloads the chart renders; the
ConfigMap only replaces the generated configuration.

#### Mail credentials and their Secrets

Mail has three modes, in priority order:

- `global.mail.existingSecret` mounts a Secret you own holding every `EP_MAIL_*` key, e.g.
  `<release>-smtp`, and leaves every mail key out of the ConfigMap.
- `global.mail.passwordSecret` mounts one key (`passwordKey`, default `password`) from a
  Secret you own, e.g. `<release>-smtp-password`, and keeps the other settings in the
  ConfigMap.
- An inline `global.mail.password` creates `<release>-smtp-password` with the password and
  mounts it the same way.

With `existingSecret`, the keys are the file names in the mount and the pods read them
through `EP_MAIL_HOST_FILE`, `EP_MAIL_PORT_FILE` and the rest, so the values never enter the
environment:

```yaml
global:
  mail:
    existingSecret: emuplane-smtp
```

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: emuplane-smtp
stringData:
  EP_MAIL_HOST: smtp.example.com
  EP_MAIL_PORT: "587"
  EP_MAIL_SECURITY: starttls
  EP_MAIL_USER: notices
  EP_MAIL_PASSWORD: a-password
  EP_MAIL_FROM: emuplane@example.com
```

With `passwordSecret`, the chart mounts that key as a file, points `EP_MAIL_PASSWORD_FILE` at
it, and keeps the other settings in the ConfigMap:

```yaml
global:
  mail:
    host: smtp.example.com
    user: notices
    passwordSecret: emuplane-smtp-password
    passwordKey: password
```

Set `existingSecret` or `passwordSecret`, not both: `existingSecret` replaces the whole mail
block when it is present.

#### Keep the two tokens

There are two independent tokens, and they do different jobs:

| Token | Used by | Lands in |
| --- | --- | --- |
| `api` | the control API's bearer auth | hashed into the store at boot |
| `control` | console signs, gateway verifies | never stored; keys are derived |

Each block has the same shape:

```yaml
global:
  tokens:
    api:
      mode: auto          # auto | manual
      keySize: 32         # bytes, when auto
      secretName: ""      # an existing Secret; selects manual
      secretKey: token    # the key inside it
    control:
      mode: auto
      keySize: 32
```

**`mode: auto` (default).** A Job runs at sync wave 1 and writes one Secret per token:
`<release>-api-token` and `<release>-control-token`, each with a single key, `token`, generated
at `keySize` bytes. Neither is a Helm object: the Job creates them once and only fills a missing
Secret, so an upgrade, a re-sync or a reinstall keeps the same token. Delete a Secret to rotate
that token. The Job carries its own labels, so the per-workload NetworkPolicies do not select
it; a namespace-wide default-deny must still allow the Kubernetes API server (Cilium:
`toEntities: [kube-apiserver]`). The chart grants one ServiceAccount `get`/`update` on the two
named Secrets and `create` on Secrets in the namespace (`create` cannot be scoped by name).

**`mode: manual`.** Setting `secretName` mounts a Secret you manage, read at `secretKey`
(default `token`). Supplying a Secret selects manual even if `mode` still says `auto`. A token
value is never written into the chart's ConfigMap — only the file path is. In a
split install both processes must read the same `control` Secret: two different values make each
verify the other's signature as `SignatureDoesNotMatch`.

```yaml
global:
  tokens:
    api:
      mode: manual
      secretName: emuplane-api-token
      secretKey: token
    control:
      mode: manual
      secretName: emuplane-control-token
      secretKey: token
```

### ministack (emulator)

The emulator chart generates **no ConfigMap and no Secret of its own**. Its values render
directly into the StatefulSet's environment, and `ministack.extraEnv` / `ministack.extraEnvFrom`
are the only ways to add anything else:

| Env | From values |
| --- | --- |
| `AUTH` | `ministack.auth.enabled` |
| `USE_SSL` | `ministack.ssl.enabled` (`1` when true) |
| `MINISTACK_HOST` | `exposure.host` when exposure is enabled, else `ministack.<namespace>.svc.cluster.local` |
| `MINISTACK_SSL_CERT` / `MINISTACK_SSL_KEY` | `ministack.ssl.secretName`, mounted at `/etc/ministack/tls/tls.crt` and `tls.key` |
| `GATEWAY_PORT` | fixed at `4566` — the emulator's listen port |

The rest are fixed or come from a single value: `PERSIST_STATE=1`, `STATE_DIR`, `S3_PERSIST=1`,
`S3_DATA_DIR`, `TZ` from `ministack.timezone`, and `DOCKER_HOST` with dind.

```yaml
ministack:
  extraEnv:
    - name: EXAMPLE_FLAG
      value: "1"
  extraEnvFrom:
    - configMapRef:
        name: extra
```

The StatefulSet sets `enableServiceLinks: false`, so a Service named `gateway` cannot inject
its own `GATEWAY_PORT` over the emulator's listen port.

## Reach the console and gateway

`exposure.type` is `none` (ClusterIP, the default), `loadBalancer` (both control Services
are LoadBalancers), `gateway` (a Gateway API Gateway + HTTPRoutes, Cilium by default), or
`ingress` (one Ingress, any controller).
Auth does not depend on it: the gateway verifies SigV4 (`EP_GATEWAY_AUTH=on`) and the
emulator authenticates (`AUTH=true`) whether reached over ClusterIP, a LoadBalancer, or a
Gateway.
With `none`:

```bash
kubectl -n emuplane port-forward service/emuplane-web 4570 &
kubectl -n emuplane port-forward service/emuplane-gateway 4571
```

With `loadBalancer`, both Services get their own provider address: **two addresses,
not one shared IP**. If you want one address for the console, `/api` and the gateway, use
`gateway`; a Service selects one set of pods, so two workloads cannot share one
LoadBalancer Service. An L2/BGP controller can share one IP across two Services when the
ports differ (MetalLB's `metallb.universe.tf/allow-shared-ip`, Cilium LB IPAM's
`lbipam.cilium.io/sharing-key`); a cloud LoadBalancer cannot, so `gateway` remains the
portable one-address path.

### One host, path-routed

`exposure.host` is the one public host. The emulator owns `/`, the console is served
under `exposure.console.pathPrefix` (default `/console`), and `/api` stays the control
API. Nothing is rewritten: the chart routes each prefix to the Service that answers it,
and a client signs the public path because the gateway sees it unchanged.

```yaml
exposure:
  type: gateway
  host: emuplane.example.com
  console:
    pathPrefix: /console
  gateway:
    create: true            # this release owns the Gateway
  tls:
    enabled: true
    secretName: emuplane-tls
    secretNamespace: ""     # cilium-secrets
```

The Secret must already exist in `secretNamespace`; the chart does not issue certificates.
A cross-namespace reference gets a generated Cilium/Gateway API `ReferenceGrant`.

**The certificate must also cover `*.<host>`.** S3 Control addresses an account as
`{account-id}.<host>`, so both routes (and the HTTP redirect) match the wildcard host.
A Secret naming only the bare host fails hostname verification before the request is
routed — the client's `404` never reaches the gateway. Issue the certificate with a
wildcard SAN (`*.<host>`, e.g. cert-manager DNS-01). Terraform needs no change: its
`endpoint` stays the bare host, and the account label is added by the SDK. The wildcard
route is `exposure.wildcard: true` by default; set it `false` when DNS or the certificate
covers only the bare host.

`exposure.gateway.create` is **false** by default. Set `create: true` to provision the
Gateway and routes, or set `parentRefs` to attach the routes to a Gateway you already run
(in this namespace or another) — `parentRefs` implies `create: false`, and setting neither
fails the render with a clear message:

```yaml
exposure:
  type: gateway
  host: emuplane.example.com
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

The console is `emuplane-web` on :4570 and the gateway is `emuplane-gateway` on :4571. The
`ministack` chart takes the same `exposure` block (`none`, `loadBalancer`, `gateway`,
`ingress`); because the emulator has no console, its path is `exposure.pathPrefix` rather
than `exposure.console.pathPrefix`, and `exposure.host` is its own hostname.

### Ingress, any controller

`exposure.type: ingress` renders one `networking.k8s.io/v1` Ingress on the same paths:
`/console` and `/api` to the console, `/` to the gateway. The `ministack` chart's Ingress
routes its one `exposure.pathPrefix` (default `/`) to the emulator. It is provider-neutral —
set `exposure.ingress.className` and put the controller-specific behaviour in
`exposure.ingress.annotations` (NGINX, Traefik, HAProxy, Contour, Kong, Cilium, Istio, Envoy,
AWS ALB, GCE, Azure). No rewrite annotation is needed, so a controller cannot break the
signed path.

```yaml
exposure:
  type: ingress
  host: emuplane.example.com
  ingress:
    className: nginx
    annotations:
      nginx.ingress.kubernetes.io/ssl-redirect: "true"
  tls:
    enabled: true
    secretName: emuplane-tls   # must be in the release namespace
```

An Ingress TLS Secret must live in the release namespace; `exposure.tls.secretNamespace` is
Gateway-only. The Ingress also carries a `*.<host>` rule to the gateway, for the same
S3 Control addressing, so the Secret must include that wildcard SAN as well.

## Pod-to-pod traffic

NetworkPolicy is segmentation, not encryption. Pod transit is encrypted by the CNI: with
Cilium, `enable-wireguard: true` and `encrypt-node: true` in `cilium-config`, and
`cilium-dbg status` reports `Encryption: Wireguard`. Multi-node clusters then encrypt the
node-to-node hops; on one node, same-node pod traffic stays local.

`global.networkPolicy.enabled` installs one policy per workload with a **default-deny**
posture: both directions are isolated, so a direction with no rule is denied. The baseline
allows DNS only; each workload adds what it needs — the console opens 4570 and calls the
gateway on 4571, the gateway opens 4571 and calls the emulator on 4566, and the bootstrap
Job takes no inbound traffic and calls only the emulator. The same defaults render in either
syntax: `provider: default` emits `networkPolicy.ingress`/`egress`, and `provider: cilium`
emits the parallel `networkPolicy.cilium.ingress`/`egress` (`k8s:` selectors, `toPorts`,
`toEndpoints`). Under `provider: cilium` the DNS rule is an L7 rule
(`rules.dns.matchPattern: "*"`): the proxy sees the query, so a `toFQDNs` egress rule —
an SMTP relay, for example — can match. A bare port-53 rule lets the query through but
never fills Cilium's FQDN cache, and the peer is dropped. When `global.mail.host` is set,
the console's policy opens that relay on `global.mail.port` automatically: a `toFQDNs`
rule under Cilium, and the same port under the default provider, which cannot match a
hostname. No mail host means no rule. The emulator chart owns the other half: its `ministack.networkPolicy.ingress`
defaults admit the control's gateway and bootstrap pods in the same namespace, in
both provider shapes. A split install adds the
emulator's `namespaceSelector` to the gateway's and the bootstrap Job's
egress and the control's namespace to the emulator's ingress. Extend the
baseline or a workload's rules to add traffic; commented examples sit beside the gateway
block in `values.yaml`.

- **In transit**: WireGuard (or IPsec) at the CNI is the cheapest layer and needs no app
  change. NetworkPolicy already gives the L3/L4 identity boundary; if you need workload mTLS,
  use a service mesh (Linkerd, Istio ambient) or app-level TLS.
- **At the edge**: the Gateway terminates TLS and `EP_GATEWAY_AUTH=on` verifies SigV4 at the
  gateway; clients never reach the control or the emulator directly.
- **Emulator TLS**: `ministack.ssl.enabled=true` sets `USE_SSL=1`, so MiniStack serves HTTPS
  (self-signed, or `MINISTACK_SSL_CERT`/`MINISTACK_SSL_KEY` from `ministack.ssl.secretName`,
  a `kubernetes.io/tls` Secret). Set `global.backend.ssl.enabled=true` and
  `global.backend.ssl.verify=true` (or `EP_BACKEND_URL=https://…` with `EP_BACKEND_TLS_VERIFY=on`)
  to reach it over HTTPS; in-cluster transit is already WireGuard. dind listens on a unix
  socket, not a TCP port, so `ssl` does not apply to it.
- **At rest**: the store lives on the emulator's PVC; that is the volume to encrypt.

## Ordering

The bootstrap Job creates the control's tables. Its name carries a hash of its inputs, so a
new release runs it once and unchanged values keep it; under Argo CD it is
`sync-wave: "1"`. It waits for the emulator's health endpoint, and the gateway waits for the
emulator and for the tables. The console reaches the emulator only through the gateway
([`EP_CLIENT_URL`](/docs/reference/configuration)), signed with the control key derived from
`EP_CONTROL_TOKEN`; only the gateway and the bootstrap Job hold a direct route. The token Job is
`sync-wave: "1"` too, so the Secret the console and the gateway mount exists before either pod
starts.

## User namespaces

The control pods run in their own user namespace (`global.hostUsers: false`), which keeps a
container's root separate from the node's.

:::warning
A cluster that does not enable user namespaces rejects the control pods. Set `global.hostUsers: true` before installing or upgrading; the field is then omitted.
:::

## What does not work

Without `ministack.dind.enabled` a pod has no Docker API, so ECS, EKS, DocumentDB, RDS and the RDS
Data API stay records. With dind they run, but an emulated EKS API server is reachable only
through the headless Service (another pod) or a `kubectl port-forward` (a laptop). See
[Limits](../reference/limits.md).
