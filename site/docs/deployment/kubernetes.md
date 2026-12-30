---
sidebar_position: 4
title: Running Kubernetes
---

Emuplane is **two Helm releases**: `emuplane` (control) and `ministack` (emulator).
One release is one namespace, so the emulator is not part of the control chart. Install
them in the same namespace or separate ones; the emulator's `docker:dind` sidecar needs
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
versions are published to the Helm repository at
[mathewmusango.github.io/emuplane/charts](https://mathewmusango.github.io/emuplane/charts)
and the [Artifact Hub](https://artifacthub.io/packages/search?repo=emuplane) listing,
where [`emuplane`](https://artifacthub.io/packages/helm/emuplane/emuplane) is an official
package (alongside the community `ministack` chart); OCI is primary. Both serve the same
signed package: the Helm repository copies the chart packages attached to the release.
Pin a release with `--version X.Y.Z`.

```bash
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm repo update
```

Every chart ships a `values.schema.json`, so `helm install` refuses a value whose type
contradicts the default. The OCI copies are signed keyless with cosign at release time:

```bash
cosign verify ghcr.io/mathewmusango/charts/emuplane:X.Y.Z \
  --certificate-identity-regexp 'https://github.com/mathewmusango/emuplane/.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Both distributions carry Helm provenance: every `.tgz` has a `.tgz.prov` signed with
the chart-signing key named by the chart's `artifacthub.io/signKey`. Verify against
the public key served beside the index:

```bash
curl -fsSLO https://mathewmusango.github.io/emuplane/charts/signing-key.asc
helm verify --keyring signing-key.asc emuplane-X.Y.Z.tgz
```

The control chart pulls the role packages `ghcr.io/mathewmusango/emuplane/web`,
`/gateway` and `/bootstrap` at the release tag; the all-in-one image
`ghcr.io/mathewmusango/emuplane` is what the compose files run. See
[Image and versions](../operations/image-and-versions.md).

:::danger Before you install: AppArmor and user namespaces

- `global.appArmorProfile` defaults to `RuntimeDefault`. A node without AppArmor, or a cluster that does not support the pod-level AppArmor field, rejects the control pods. Set `global.appArmorProfile: ""` before installing or upgrading; the field is then omitted.
- `global.hostUsers` defaults to `false`. A cluster that does not enable user namespaces rejects the control pods. Set `global.hostUsers: true` before installing or upgrading; the field is then omitted.

See [AppArmor](#apparmor) and [User namespaces](#user-namespaces).

:::

## Kubernetes versions

Both charts require Kubernetes 1.30 or newer: `kubeVersion: ">=1.30.0-0"` in each
`Chart.yaml`, so Helm refuses to install or upgrade below the floor. The floor is the
pod-level `securityContext.appArmorProfile` field added in 1.30, which the control chart
renders for the default `global.appArmorProfile: RuntimeDefault`; the emulator chart
declares the same floor so the two releases move together. No upper bound is declared;
the charts use stable APIs apart from the Gateway API CRDs that `exposure.type=gateway`
already requires.

## Install

Kubernetes runs the **Microservices** shape: the gateway, the console and the bootstrap
Job are three workloads in the `emuplane` chart. The chart has no emulator.

<Tabs groupId="k8s-component" defaultValue="emuplane">
  <TabItem value="emuplane" label="emuplane (control)">

<Tabs groupId="k8s-method" defaultValue="helm">
  <TabItem value="helm" label="Helm">

```bash
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backend.host=ministack.ministack.svc.cluster.local:4566
```

`global.backend.host` is required. Use `ministack:4566` when the emulator is in the
same namespace, and set `global.backend.namespace` when it is in another one — the
default-deny egress admits that namespace on the host's port. `--namespace` is the
release namespace; `--create-namespace` makes a bare one, so label it
`pod-security.kubernetes.io/enforce=baseline`. Override with `-f values.yaml`; every
default is on [Helm values](kubernetes-values.md).

  </TabItem>
  <TabItem value="argo-cd" label="Argo CD">

```bash
kubectl apply -f install/kubernetes/emuplane/argo-cd/application.yaml
```

The Application installs the three control workloads in `emuplane` at `baseline`,
points `global.backend.host` at the emulator and pins the release tag.

  </TabItem>
</Tabs>

  </TabItem>
  <TabItem value="emulator" label="emulator (MiniStack)">

A one-replica StatefulSet with a PVC. The Service is headless by default, so an
emulated EKS cluster's dynamic port is reachable from another pod.
`ministack.dind.enabled` adds a privileged `docker:dind` sidecar for ECS, EKS, RDS,
DocumentDB and ElastiCache; the namespace must be `privileged`. The sidecar clears a
stale dockerd/containerd pid left in the shared `/var/run` before starting, so a
container restart recovers. The emulator
authenticates every request (`ministack.auth.enabled`, default `true`) because
Emuplane fronts it; turn it off only for a bare install on a trusted network.

<Tabs groupId="k8s-method" defaultValue="helm">
  <TabItem value="helm" label="Helm">

```bash
helm install ministack oci://ghcr.io/mathewmusango/charts/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set ministack.namespace.create=true \
  --set ministack.dind.enabled=true \
  --set ministack.terminationGracePeriodSeconds=60
```

`ministack.namespace.create` labels the namespace `privileged`; an existing namespace
needs `--take-ownership`. `exposure.host` (when enabled) is also `MINISTACK_HOST`;
otherwise it is `ministack.<namespace>.svc.cluster.local`.

  </TabItem>
  <TabItem value="argo-cd" label="Argo CD">

```bash
kubectl apply -f install/kubernetes/ministack/argo-cd/application.yaml
```

The Application installs the chart in `ministack` with dind, a headless Service, the
`privileged` label and the pinned release tag.

  </TabItem>
</Tabs>

  </TabItem>
</Tabs>

### AppArmor

The control pods ask for `RuntimeDefault`. The pod-level
`securityContext.appArmorProfile` needs Kubernetes 1.30+ with `AppArmorFields`
enabled, which is why both charts declare `kubeVersion: ">=1.30.0-0"`
([Kubernetes versions](#kubernetes-versions)).

:::warning
A node without AppArmor, or a cluster that does not support the pod-level AppArmor
field, rejects the control pods. Set `global.appArmorProfile: ""` before installing or
upgrading; the field is then omitted.
:::

## Pin an image by digest

Both charts default to an immutable digest: the rendered image is `repository@sha256:...`
with the tag as a trailing comment, and a rebuilt tag does not roll a workload until the
digest changes. Every image in the chart (`web`, `gateway`, `bootstrap`, `ministack` and
`dind`) is pinned; release packaging writes each new release's digest from the published
image before the chart is pushed. The chart in the repository tree leaves the three
release digests empty until that packaging runs, which is why the generated values table
shows `""` for them; the published chart carries them. Leave `digest: ""` to fall back to
the tag-only reference, or override it with the digest from the release's `IMAGE-DIGEST`
asset.

```yaml
gateway:
  image:
    digest: "sha256:REPLACE_WITH_DIGEST"
```

## The emulator's store

The emulator's whole state — tables, accounts, buckets and objects — is the
`data-ministack-0` PVC. An upgrade or sync restarts the pod; the emulator writes its
state on shutdown and reads it back on start.

A move to a different namespace does not keep it: the PVC is namespace-scoped. Copy
`/var/lib/ministack/state` (and `s3`, when objects matter) out of the old PVC first.
Whether a deleted PVC's volume survives is the StorageClass's `reclaimPolicy`: the
chart's own class is `Retain`; k3s `local-path` is `Delete`. Set
`ministack.persistence.createStorageClass: true` to create and use the chart's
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

With `create: false` the chart mounts the named ConfigMap and renders none of its own,
so GitOps or an external secrets operator can own it. Key the non-secret settings by
environment name:

| Key | Example |
| --- | --- |
| `EP_BACKEND_URL` | `http://ministack:4566` |
| `EP_BACKEND_TLS_VERIFY` | `off` |
| `EP_STORE_URL` | `http://ministack:4566` |
| `EP_OTEL_TLS_VERIFY` | `on` |
| `EP_STORE_ACCOUNT` | `111111111111` |
| `EP_STORE_REGION` | `us-east-1` |
| `EP_CONSOLE_URL` | `https://emuplane.example.com/console` |
| `EP_GATEWAY_URL` | `https://emuplane.example.com` |
| `EP_CONSOLE_PATH_PREFIX` | `/console` |
| `EP_GATEWAY_AUTH` | `on` |
| `EP_STARTUP_WAIT_SECONDS` | `60` |
| `EP_POLL_SECONDS` | `10` |
| `TZ` | `UTC` |

When `monitoring.endpoint` is set (or `sdkDisabled` is true), the generated ConfigMap carries
the standard `OTEL_*` keys from the `monitoring` block; include the same keys in your own
ConfigMap when `create: false`. The optional metrics token is a Secret
(`monitoring.metrics.pull.tokenSecret` or inline `monitoring.metrics.pull.token`) mounted as
`EP_METRICS_TOKEN_FILE` on both control workloads; it is never a ConfigMap key.

The console overrides `EP_STORE_URL` and `EP_BACKEND_URL` to empty and sets
`EP_CLIENT_URL` to the gateway, so its reads go through the gateway even when this
ConfigMap is yours. The relay settings ride here unless a full mail Secret is used:
`EP_MAIL_HOST`, `EP_MAIL_PORT`, `EP_MAIL_SECURITY`, `EP_MAIL_USER`, `EP_MAIL_FROM`.

`global.backend.host` and the other values still shape the workloads; the ConfigMap
only replaces the generated configuration.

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
type: Opaque
stringData:
  EP_MAIL_HOST: smtp.example.com
  EP_MAIL_PORT: "587"
  EP_MAIL_SECURITY: starttls
  EP_MAIL_USER: notices
  EP_MAIL_PASSWORD: a-password
  EP_MAIL_FROM: emuplane@example.com
```

`Opaque` is the generic Secret type, not encryption; protect the Secret with RBAC and
encryption at rest. `stringData` is plaintext input that the API base64-encodes on write,
equivalent to `data:` with `b64enc` in a template. The chart's generated Secrets (the inline
mail password and the token Job's two Secrets) declare `type: Opaque` too.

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

**`mode: auto` (default).** A Job at sync wave 1 writes one Secret per token:
`<release>-api-token` and `<release>-control-token`, each with the single key `token`,
generated at `keySize` bytes. Neither is a Helm object: the Job creates them once and
fills only a missing Secret, so an upgrade or reinstall keeps the same token. Delete a
Secret to rotate it. The Job carries its own labels, so the per-workload NetworkPolicies
do not select it; a namespace-wide default-deny must still allow the Kubernetes API
server (Cilium: `toEntities: [kube-apiserver]`). The chart grants one ServiceAccount
`get`/`update` on the two named Secrets and `create` on Secrets in the namespace.

**`mode: manual`.** Setting `secretName` mounts a Secret you manage, read at
`secretKey` (default `token`). Supplying a Secret selects manual even if `mode` still
says `auto`. A token value is never written into the chart's ConfigMap — only the file
path is. In a split install both processes must read the same `control` Secret: two
values make each verify the other's signature as `SignatureDoesNotMatch`.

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

The emulator chart generates **no ConfigMap and no Secret of its own**. Its values
render directly into the StatefulSet's environment; `ministack.extraEnv`,
`ministack.extraEnvFrom`, `ministack.extraVolumes` and `ministack.extraVolumeMounts` are
the only ways to add more:

| Env | From values |
| --- | --- |
| `AUTH` | `ministack.auth.enabled` |
| `USE_SSL` | `ministack.ssl.enabled` (`1` when true) |
| `MINISTACK_HOST` | `exposure.host` when enabled, else `ministack.<namespace>.svc.cluster.local` |
| `MINISTACK_SSL_CERT` / `MINISTACK_SSL_KEY` | `ministack.ssl.secretName`, mounted at `/etc/ministack/tls/tls.crt` and `tls.key` |
| `GATEWAY_PORT` | fixed at `4566` — the emulator's listen port |

The rest are fixed or come from a single value: `PERSIST_STATE=1`, `STATE_DIR`,
`S3_PERSIST=1`, `S3_DATA_DIR`, `TZ` from `ministack.timezone`, and `DOCKER_HOST` with
dind.

```yaml
ministack:
  extraEnv:
    - name: EXAMPLE_FLAG
      value: "1"
  extraEnvFrom:
    - configMapRef:
        name: extra
  extraVolumes:
    - name: ca
      configMap:
        name: internal-root-ca
  extraVolumeMounts:
    - name: ca
      mountPath: /etc/ssl/emuplane
      readOnly: true
```

The StatefulSet sets `enableServiceLinks: false`, so a Service named `gateway` cannot
inject its own `GATEWAY_PORT` over the emulator's listen port.

## Workload values

`web`, `gateway` and `bootstrap` share most keys; every default is on
[Helm values](kubernetes-values.md). The secondary knobs:

| Values | Effect |
| --- | --- |
| `resources` | CPU/memory requests and limits; `web` defaults to 100m CPU requested, `gateway` 50m. The CPU request is the HPA denominator. |
| `strategy` | `RollingUpdate` with `maxUnavailable: 0` and `maxSurge: 1`; set `type: Recreate` and drop `rollingUpdate` to stop surging. |
| `terminationGracePeriodSeconds` / `preStopSleepSeconds` | Graceful shutdown; the preStop sleep lets the proxy or Ingress stop sending new connections first. |
| `podLabels` / `podAnnotations` | Merged over `global.podLabels`; use for scrape annotations, reloader, or pod metadata. |
| `extraEnv` / `extraEnvFrom` / `extraVolumes` / `extraVolumeMounts` | Extra env pairs, ConfigMap/Secret references, and volumes/mounts; put credentials in a Secret (`secretRef`), never `extraEnv`. |
| `serviceAccount.create` / `.name` / `.annotations` | Workload identity; `automountServiceAccountToken` is `false` by default. |
| `podDisruptionBudget.enabled` / `minAvailable` / `maxUnavailable` | Availability during drains; a PDB cannot evict the last replica. |
| `topologySpreadConstraints`, `nodeSelector`, `tolerations`, `affinity`, `priorityClassName` | Placement and scheduling; the hardening page lists the security contexts. |
| `service.type` / `.annotations` / `.externalTrafficPolicy` / `.loadBalancer*` | Per-workload Service exposure; see [Reach the console and gateway](#reach-the-console-and-gateway). |
| `replicaCount` | Used only when autoscaling is off; see [Autoscaling](kubernetes-autoscaling.md). |
| `bootstrap.job.backoffLimit` / `ttlSecondsAfterFinished` | First-run Job retries and cleanup; its name hashes its inputs (see [Ordering](#ordering)). |
| `global.store.account` / `.region`, `global.account.closeDays` | Default account and region for the bootstrap Job and control API; closing an account's expiry. |
| `global.startupWaitSeconds` / `global.pollSeconds` / `global.timezone` | Startup waits, emulator health polling interval, and pod timezone. |
| `global.commonLabels` / `global.podLabels` / `global.imagePullSecrets` | Release-wide labels and pull secrets. |
| `global.debug.enabled`, `web.debug.enabled`, `gateway.debug.enabled` | Verbose control log events (`EP_DEBUG=true`, `EP_LOG_LEVEL=debug`); workload values override `global.debug.enabled`. MiniStack uses `ministack.logLevel` (`LOG_LEVEL`). |
| `global.logs.stdout`, `web.logs.stdout`, `gateway.logs.stdout` | `false` renders `EP_LOG_STDOUT=off` on that workload; workload values override `global.logs.stdout`. OTLP log export still runs. |
| `monitoring.*` | Per-signal scraping and OTLP/HTTP JSON push; see [Monitoring](kubernetes-monitoring.md). |
| `exposure.*` | Domain, TLS, Gateway and Ingress shape (below). |
| `web.podSecurityContext`, `containerSecurityContext`, `global.appArmorProfile`, `global.hostUsers` | Hardening; see [Hardening](kubernetes-hardening.md). |

## Monitoring

Each `emuplane-web` and `emuplane-gateway` pod serves Prometheus metrics at `/metrics` and
writes one JSON log line per event to stdout. Both are for the cluster's infra admins; the
chart never routes `/metrics` through the Gateway or Ingress.

Monitoring is signal-oriented: `monitoring.metrics` (pull scrape and/or OTLP push),
`monitoring.logs.otlp` (OTLP log push; stdout stays `global.logs.stdout` with per-workload
overrides) and `monitoring.traces.otlp` (beta server spans). No collector or Operator is
shipped. See [Monitoring](kubernetes-monitoring.md) for values, the collector table, a
setup example and the [NetworkPolicy rules](kubernetes-monitoring.md#networkpolicy) for
scrape ingress and collector egress.

## Reach the console and gateway

`exposure.type` is `none` (ClusterIP, default), `loadBalancer` (both control Services
are LoadBalancers), `gateway` (Gateway API Gateway + HTTPRoutes, Cilium by default), or
`ingress` (one Ingress, any controller). Auth does not depend on it: the gateway
verifies SigV4 (`EP_GATEWAY_AUTH=on`) and the emulator authenticates (`AUTH=true`)
whatever the exposure.

With `none`:

```bash
kubectl -n emuplane port-forward service/emuplane-web 4570 &
kubectl -n emuplane port-forward service/emuplane-gateway 4571
```

With `loadBalancer`, both Services get their own provider address: **two addresses,
not one shared IP**. For one address across the console, `/api` and the gateway, use
`gateway`; a Service selects one set of pods, so two workloads cannot share one
LoadBalancer Service. An L2/BGP controller can share one IP when the ports differ
(MetalLB's `metallb.universe.tf/allow-shared-ip`, Cilium LB IPAM's
`lbipam.cilium.io/sharing-key`); a cloud LoadBalancer cannot.

### One host, path-routed

`exposure.host` is the one public host. The emulator owns `/`, the console is served
under `exposure.console.pathPrefix` (default `/console`), and `/api` is the control
API. Nothing is rewritten: the chart routes each prefix to the Service that answers
it, and a client signs the public path because the gateway sees it unchanged.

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

The Secret must already exist in `secretNamespace`; the chart does not issue
certificates. A cross-namespace reference gets a generated Cilium/Gateway API
`ReferenceGrant`.

**The certificate must also cover `*.<host>`.** S3 Control addresses an account as
`{account-id}.<host>`, so both routes and the HTTP redirect match the wildcard. A
Secret naming only the bare host fails hostname verification before the request is
routed. Issue a wildcard SAN (`*.<host>`, e.g. cert-manager DNS-01). Terraform stays
unchanged: its `endpoint` is the bare host, and the SDK adds the account label. The
wildcard route is `exposure.wildcard: true` by default; set it `false` when DNS or
the certificate covers only the bare host.

`exposure.gateway.create` is **false** by default. Set `create: true` to provision the
Gateway and routes, or set `parentRefs` to attach to an existing Gateway (same or
another namespace) — `parentRefs` implies `create: false`, and setting neither fails
the render:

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

The parent Gateway's `allowedRoutes` must permit this namespace and owns TLS: leave
`exposure.tls.enabled=false`. `exposure.gateway.className` is the GatewayClass and is
provider-neutral — Cilium, NGINX, Traefik, Istio and Envoy Gateway all work; the chart
renders standard `Gateway`, `HTTPRoute` and `ReferenceGrant` objects.

For a shared Gateway, set `allowedRoutes` once on the owning release. Prefer a
namespace `Selector` over `All`, and include the Gateway's own namespace:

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

Routes-only releases set only `parentRefs` (use `sectionName: https` when the parent
also has an HTTP listener). Gateway names default to `<release>-gw`. With TLS enabled
and the chart owning the Gateway, it adds an HTTP listener on port 80 and a 301
redirect route to HTTPS. Keep LoadBalancer `externalTrafficPolicy: Cluster`; `Local`
can drop packets with Cilium's L2 leader election.

The console is `emuplane-web` on :4570 and the gateway is `emuplane-gateway` on :4571.
The `ministack` chart takes the same `exposure` block (`none`, `loadBalancer`,
`gateway`, `ingress`); the emulator's path is `exposure.pathPrefix` rather than
`exposure.console.pathPrefix`, and `exposure.host` is its own hostname.

### Ingress, any controller

`exposure.type: ingress` renders one `networking.k8s.io/v1` Ingress on the same paths:
`/console` and `/api` to the console, `/` to the gateway. The `ministack` chart's
Ingress routes its one `exposure.pathPrefix` (default `/`) to the emulator. Set
`exposure.ingress.className` and put controller-specific behaviour in
`exposure.ingress.annotations` (NGINX, Traefik, HAProxy, Contour, Kong, Cilium, Istio,
Envoy, AWS ALB, GCE, Azure). No rewrite annotation is needed.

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

An Ingress TLS Secret must live in the release namespace;
`exposure.tls.secretNamespace` is Gateway-only. The Ingress also carries a `*.<host>`
rule to the gateway for S3 Control addressing, so include that wildcard SAN too.

## Pod-to-pod traffic

NetworkPolicy is segmentation, not encryption. Pod transit is encrypted by the CNI:
with Cilium, set `enable-wireguard: true` and `encrypt-node: true` in `cilium-config`;
`cilium-dbg status` reports `Encryption: Wireguard`. On one node, same-node pod
traffic stays local.

`global.networkPolicy.enabled` installs one policy per workload with a **default-deny**
posture: both directions are isolated; the baseline allows DNS only. The console opens
4570 and calls the gateway on 4571, the gateway opens 4571 and calls the emulator on
4566, and the bootstrap Job takes no inbound traffic and calls only the emulator.
`provider: default` emits `networkPolicy.ingress`/`egress`; `provider: cilium` emits
the parallel `networkPolicy.cilium.*` (`k8s:` selectors, `toPorts`, `toEndpoints`).
Under Cilium the DNS rule is an L7 rule (`rules.dns.matchPattern: "*"`), so a
`toFQDNs` egress rule — an SMTP relay, for example — can match; a bare port-53 rule
never fills Cilium's FQDN cache. When `global.mail.host` is set, the console policy
opens that relay on `global.mail.port` automatically (`toFQDNs` under Cilium, the same
port under the default provider); no mail host means no rule. The control chart's
gateway and bootstrap Job egress admits `global.backend.namespace` — the release's own
namespace when it is empty — on the port `global.backend.host` names, `4566` when it
names none; the peer is the namespace, never the emulator's pod labels. The emulator
chart's `ministack.networkPolicy.ingress` admits the control's gateway and bootstrap
pods in the same namespace in both provider shapes. A split install sets
`global.backend.namespace` to the emulator's namespace and adds the control's namespace
to the emulator's ingress. Monitoring adds scrape ingress and collector egress
on top of these defaults: see [NetworkPolicy](kubernetes-monitoring.md#networkpolicy).

- **In transit:** WireGuard (or IPsec) at the CNI; for workload mTLS use a service mesh
  (Linkerd, Istio ambient) or app-level TLS.
- **At the edge:** the Gateway terminates TLS and `EP_GATEWAY_AUTH=on` verifies SigV4;
  clients never reach the control or the emulator directly.
- **Emulator TLS:** `ministack.ssl.enabled=true` sets `USE_SSL=1`, so MiniStack serves
  HTTPS (self-signed, or `MINISTACK_SSL_CERT`/`MINISTACK_SSL_KEY` from
  `ministack.ssl.secretName`, a `kubernetes.io/tls` Secret). Set
  `global.backend.tls.enabled=true` and `global.backend.tls.insecure=false` (or
  `EP_BACKEND_URL=https://…` with `EP_BACKEND_TLS_VERIFY=on`) to reach it over HTTPS.
  dind listens on a unix socket, so `ssl` does not apply to it.
- **At rest:** the store lives on the emulator's PVC; encrypt that volume.

## Ordering

The bootstrap Job creates the control's tables. Its name carries a hash of its inputs,
so a new release runs it once and unchanged values keep it; under Argo CD it is
`sync-wave: "1"`. It waits for the emulator's health endpoint, and the gateway waits
for the emulator and the tables. The console reaches the emulator only through the
gateway ([`EP_CLIENT_URL`](../reference/configuration.md)), signed with the control key
derived from `EP_CONTROL_TOKEN`; only the gateway and the bootstrap Job hold a direct
route. The token Job is `sync-wave: "1"` too, so the Secret the console and gateway
mount exists before either pod starts.

The bootstrap Job is a regular release resource, not a Helm hook. It mounts the generated
ConfigMap and waits for tables the gateway needs: a `pre-install` hook would run before
that ConfigMap exists, and a `post-install` hook would wait on a gateway that cannot
become ready until the Job has created the tables. Helm therefore does not wait for the
Job — check its status and logs — while Argo CD's sync wave holds the control back until
it completes.

## Uninstall

Uninstall the control release first, then the emulator. Nothing needs deleting by hand,
and neither removal drops the emulator's store.

<Tabs groupId="k8s-method" defaultValue="helm">
  <TabItem value="helm" label="Helm">

```bash
helm uninstall emuplane --namespace emuplane
helm uninstall ministack --namespace ministack
```

`helm uninstall emuplane` removes the Deployments, Services, the bootstrap and token Jobs,
the shared ConfigMap/Secret, ServiceAccounts and RBAC, PDBs, autoscalers, NetworkPolicies,
any Gateway/Ingress the chart created and the release history. `helm uninstall ministack`
removes the StatefulSet, its Services and policies.

  </TabItem>
  <TabItem value="argo-cd" label="Argo CD">

```bash
kubectl delete -f install/kubernetes/emuplane/argo-cd/application.yaml
kubectl delete -f install/kubernetes/ministack/argo-cd/application.yaml
```

The Application's `resources-finalizer.argocd.argoproj.io` finalizer prunes what the
Application manages. `CreateNamespace` leaves the namespace itself behind.

  </TabItem>
</Tabs>

The emulator's whole store is its `data-ministack-0` PVC. The StatefulSet keeps the claim
(`ministack.persistence.retentionPolicy` defaults to `Retain`), so uninstalling the
emulator leaves the data on disk; the PV follows the StorageClass's `reclaimPolicy`
(`Retain` for the chart-created class, `Delete` for k3s `local-path` by default).
Deleting the PVC or the emulator's namespace discards it. The control tables are created
by the bootstrap Job and survive both removals; to reset them without touching the rest of
the store, run the bootstrap image with `--drop-tables` (`--delete` removes only the
CloudFormation stack). [Upgrading](upgrading.md#rolling-back) covers the rollback path.

Finished Jobs stay for inspection. The bootstrap Job's name hashes its inputs, so a new
release creates a new Job and the old one is pruned by Argo CD or removed with the
release; an unchanged release keeps it. `bootstrap.job.ttlSecondsAfterFinished` deletes a
completed Job after the given seconds under Helm, but under Argo CD auto-sync with
`selfHeal` a deleted Job is recreated from Git and runs again — leave it empty there.

## User namespaces

The control pods run in their own user namespace (`global.hostUsers: false`), keeping
a container's root separate from the node's.

:::warning
A cluster that does not enable user namespaces rejects the control pods. Set
`global.hostUsers: true` before installing or upgrading; the field is then omitted.
:::

## What does not work

Without `ministack.dind.enabled` a pod has no Docker API, so ECS, EKS, DocumentDB,
RDS and the RDS Data API stay records. With dind they run, but an emulated EKS API
server is reachable only through the headless Service (another pod) or a
`kubectl port-forward`. See [Limits](../reference/limits.md).
