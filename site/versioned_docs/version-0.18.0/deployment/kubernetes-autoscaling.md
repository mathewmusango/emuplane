---
sidebar_position: 7
title: Autoscaling
---

The `web` console and the `gateway` can scale horizontally. The all-in-one image, the
`bootstrap` Job and the emulator StatefulSet do not: the emulator keeps one identity and
one store PVC, and the monolith is one process with no HPA.

Defaults for every value are on [Helm values](kubernetes-values.md); this page covers the
behaviour behind them.

## Enable the HPA

```yaml
global:
  autoscaling:
    enabled: true
    minReplicas: 2
    targetCPUUtilizationPercentage: 70
web:
  autoscaling:
    maxReplicas: 5
gateway:
  autoscaling:
    maxReplicas: 4
```

`global.autoscaling` holds the defaults for both workloads; `web.autoscaling` and
`gateway.autoscaling` override any key (nested maps merge key by key, lists replace).
`enabled` removes `replicas` from the Deployment so an autoscaler owns the replica count.
With it off, the Deployment renders `replicaCount` (default `1`). `provider` chooses the
shape: `hpa` renders a `HorizontalPodAutoscaler` (`autoscaling/v2`) and `keda` renders a
KEDA `ScaledObject` (the KEDA operator and its CRDs must be installed separately).

| Value | Default | Effect |
| --- | --- | --- |
| `global.autoscaling.enabled` | `false` | The Deployment omits `replicas`; an autoscaler owns the count. |
| `global.autoscaling.provider` | `hpa` | `hpa` renders the chart HPA; `keda` renders a `ScaledObject` instead. |
| `global.autoscaling.minReplicas` | `1` | Scale floor (HPA `minReplicas` / KEDA `minReplicaCount`). |
| `global.autoscaling.maxReplicas` | `3` | Scale ceiling (HPA `maxReplicas` / KEDA `maxReplicaCount`). |
| `global.autoscaling.targetCPUUtilizationPercentage` | `80` | Target CPU utilisation of the container's CPU request (the default metric/trigger). |
| `global.autoscaling.metrics` | `[]` | Full `autoscaling/v2` metrics list (HPA); empty uses the CPU target above. |
| `global.autoscaling.behavior` | `{}` | HPA `spec.behavior`; under KEDA it is merged into `advanced.horizontalPodAutoscalerConfig.behavior`. |
| `global.autoscaling.keda.pollingInterval` / `cooldownPeriod` | `30` / `300` | KEDA ScaledObject polling and cooldown seconds. |
| `global.autoscaling.keda.triggers` | `[]` | KEDA triggers; empty renders a CPU utilisation trigger from `targetCPUUtilizationPercentage`. |
| `global.autoscaling.keda.insecureSkipVerify` | `false` | Inject `unsafeSsl: "true"` into Prometheus triggers and build the ClickHouse TLS auth; test clusters only. |
| `global.autoscaling.keda.caBundleSecret.name` / `.key` | `""` / `ca.crt` | CA Secret in the release namespace; builds the CA TriggerAuthentication and wins over `insecureSkipVerify`. |
| `global.autoscaling.keda.triggerAuths` | `[]` | Shared `TriggerAuthentication` resources (`name` + `spec`), rendered once in the release namespace. |
| `global.autoscaling.keda.fallback` | `{}` | Passed to the ScaledObject `spec.fallback` verbatim. |
| `global.autoscaling.keda.advanced` | `{}` | Passed to the ScaledObject `spec.advanced` verbatim. |

Every key above can be set per workload by repeating it under `web.autoscaling` or
`gateway.autoscaling`, except `triggerAuths`, which is shared from
`global.autoscaling.keda.triggerAuths` and rendered once.

The default target is CPU utilisation. A memory target is deliberately absent: Python retains
its RSS, so memory utilisation does not fall after a spike and an HPA on it would not scale
back down.

## Metrics: CPU and custom

A `Resource`/`Utilization` HPA (the default) needs two things:

- a provider of `metrics.k8s.io` — normally [metrics-server](https://github.com/kubernetes-sigs/metrics-server),
  installed separately; the chart ships none;
- a CPU request on the container, because utilisation is a percentage of that request.
  Both workloads ship one by default (`web` 100m, `gateway` 50m).

```bash
kubectl -n emuplane top pods          # empty or "metrics not available" means no metrics-server
kubectl -n emuplane get hpa
```

Without metrics-server the HPA shows `<unknown>` for the current metric and does not scale.

For a signal CPU does not capture, `autoscaling.metrics` replaces the CPU target with any
`autoscaling/v2` metrics list. Emuplane's pods expose `/metrics` in Prometheus text format
(`emuplane_http_requests_total`, `emuplane_http_request_duration_seconds` and
`emuplane_http_in_flight_requests`; see [Metrics](../reference/limits.md#metrics)), protected
by the `monitoring.metrics.pull` token or Secret. Scrape the pods (`monitoring.metrics.pull`
annotations or a PodMonitor/ServiceMonitor) and expose a metric through Prometheus Adapter
or KEDA.

A Prometheus Adapter rule that turns the request counter into a per-pod rate:

```yaml
rules:
  - seriesQuery: 'emuplane_http_requests_total{namespace!="",pod!=""}'
    resources:
      overrides:
        namespace: {resource: namespace}
        pod: {resource: pod}
    name:
      matches: "^emuplane_http_requests_total$"
      as: "emuplane_http_requests_per_second"
    metricsQuery: 'sum(rate(<<.Series>>{<<.LabelMatchers>>}[2m])) by (<<.GroupBy>>)'
```

and the matching HPA values:

```yaml
gateway:
  autoscaling:
    enabled: true
    minReplicas: 2
    maxReplicas: 6
    metrics:
      - type: Pods
        pods:
          metric:
            name: emuplane_http_requests_per_second
          target:
            type: AverageValue
            averageValue: "50"
```

The counter is process-local and resets when a replica restarts; `rate()` over a window
longer than the scrape interval handles that. Keep the adapter's `pod` and `namespace`
labels as shown so `Pods` metrics resolve per replica. Add a CPU entry to the same list if
you want both targets — the HPA acts on whichever asks for more replicas. The
[Monitoring](kubernetes-monitoring.md) page shows the scrape endpoint and its token.

## Scaling behavior

`autoscaling.behavior` passes straight through to HPA `spec.behavior`: separate `scaleUp`
and `scaleDown` rules with `stabilizationWindowSeconds`, `policies` and `selectPolicy`. An
empty `{}` keeps Kubernetes defaults (fast scale-up, 300-second scale-down stabilization).
Under `provider: keda` it is merged into `advanced.horizontalPodAutoscalerConfig.behavior`.
`metrics` is HPA-only: under KEDA it is ignored in favour of `keda.triggers`, and
`targetCPUUtilizationPercentage` only feeds the default CPU trigger.

```yaml
web:
  autoscaling:
    behavior:
      scaleUp:
        stabilizationWindowSeconds: 30
        policies:
          - type: Pods
            value: 2
            periodSeconds: 60
      scaleDown:
        stabilizationWindowSeconds: 300
        selectPolicy: Min
        policies:
          - type: Percent
            value: 25
            periodSeconds: 60
```

## What replicas share

`web` replicas share sign-in state because sessions and pending sign-in steps live in the
control store (`sessions` and `resets`); a replica reads a session it has not seen with a
two-second cache, so a sign-out on one replica takes effect on another within two seconds.
See [Limits](../reference/limits.md#sign-in).

The gateway derives the control key for each account from the deployment's control token,
so every replica verifies the same key and the console can talk to whichever replica
answers. Issued access keys are re-read from the store at most every five seconds, so a
key minted on one replica becomes visible to the others within about five seconds.

These remain per replica and are the reason to size stateful work accordingly; each is
documented in [Limits](../reference/limits.md):

- temporary STS credentials are cached in the gateway replica that issued them
  ([The gateway](../reference/limits.md#the-gateway));
- the request inspector keeps the last 500 requests per gateway replica
  ([The gateway](../reference/limits.md#the-gateway));
- CloudShell terminal sessions are process-local to the console replica
  ([CloudShell](../reference/limits.md#cloudshell));
- metrics counters are process-local ([Metrics](../reference/limits.md#metrics)).

## Availability and rollouts

Both Deployments default to a `RollingUpdate` strategy with `maxUnavailable: 0` and
`maxSurge: 1`, so a rollout starts a new pod before removing an old one. Override
`web.strategy` / `gateway.strategy` to change it; set `type: Recreate` and drop
`rollingUpdate` to stop surging.

Pair the HPA with a PodDisruptionBudget and spread:

```yaml
web:
  autoscaling:
    enabled: true
    minReplicas: 2
  podDisruptionBudget:
    enabled: true
    minAvailable: 1
  topologySpreadConstraints:
    - maxSkew: 1
      topologyKey: kubernetes.io/hostname
      whenUnsatisfiable: ScheduleAnyway
      labelSelector:
        matchLabels:
          app.kubernetes.io/name: web
```

A PDB with `minAvailable: 1` cannot evict the only pod, so a drain waits while the HPA is at
one replica. Run at least two replicas before enabling it, or use `maxUnavailable` instead.

## KEDA

Set `provider: keda` (globally or per workload) to render a KEDA `ScaledObject` instead of
an HPA. The Deployment still omits `replicas`, no HPA is rendered, and the KEDA operator
and its CRDs are installed separately — the chart ships neither.

```yaml
global:
  autoscaling:
    enabled: true
    provider: keda
    minReplicas: 2
    maxReplicas: 6
gateway:
  autoscaling:
    keda:
      pollingInterval: 15
      triggers:
        - type: prometheus
          metadata:
            # A Prometheus-compatible query API, not the OTel Collector's scrape endpoint.
            serverAddress: http://prometheus.monitoring.svc:9090
            query: sum(rate(emuplane_http_requests_total{surface="gateway"}[2m]))
            threshold: "50"
```

An empty `triggers` list renders a `cpu` trigger from `targetCPUUtilizationPercentage`.
KEDA's CPU trigger needs metrics-server (the same prerequisite as the HPA) and a CPU
request on the container; the chart renders `ScaledObject`s only, never ScalingJobs.
`minReplicas: 0` scales to zero only when at least one trigger is not CPU or memory (for
example a `prometheus` trigger); a CPU-only ScaledObject is refused by the chart.
`advanced` is passed through, with `behavior` merged into
`advanced.horizontalPodAutoscalerConfig.behavior`. KEDA has no native OpenTelemetry scaler,
and its `prometheus` scaler queries the Prometheus HTTP API (`/api/v1/query`):
`serverAddress` must be a Prometheus-compatible query service (Prometheus, Mimir, Thanos,
VictoriaMetrics), never the OTel Collector's `/metrics` port `8889`, which only serves the
Prometheus exposition format. The shortest path is the pull side already documented here:
scrape the pods with `monitoring.metrics.pull` and point KEDA at that Prometheus. If you
standardise on an OTLP pipeline, have the Collector `prometheusremotewrite` into a
Prometheus-compatible backend (or scrape the Collector's `prometheus` exporter with
Prometheus), then point `serverAddress` at that backend's query API. `provider` can differ
per workload: `gateway.autoscaling.provider: keda` with the rest on `hpa` is valid.

### Local Alloy or Collector with a remote Prometheus

If Prometheus is remote and the cluster runs Alloy or an OpenTelemetry Collector, the local
collector is the receiver, not a query API. How KEDA reaches the metric depends on where the
query endpoint is:

1. **Remote Prometheus reachable from KEDA**: Alloy or the Collector remote-writes to it (or
   scrapes the pods and forwards there); KEDA points `serverAddress` at that Prometheus's
   HTTPS URL with `authModes` and a `TriggerAuthentication` when it needs TLS or auth.
2. **Remote Prometheus not reachable from KEDA**: run a local Prometheus, VictoriaMetrics or
   Mimir querier in the cluster as the query backend; Alloy or the Collector remote-writes to
   it (or to both); KEDA queries the local endpoint. Alloy and the Collector's `prometheus`
   exporter (`:8889`) are scrape endpoints only and cannot be `serverAddress`.
3. **No query backend**: stay on CPU or memory with metrics-server.

TLS or auth on the **collector** concerns emuplane's push, not KEDA: set
`monitoring.endpoint: https://...:4318` and `monitoring.headersSecret` (the OTLP/HTTP
header, e.g. `Authorization=Bearer <token>`) and keep the collector port in the
`networkPolicy` egress. KEDA's own auth is only for the Prometheus-compatible query API it
queries. Put the TriggerAuthentication and its Secret in the ScaledObject's namespace (the
release namespace, or use a ClusterTriggerAuthentication), and allow the KEDA operator's
own egress to the query URL; the chart's NetworkPolicies select only emuplane's pods.

```yaml
apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: keda-prometheus
  namespace: emuplane
spec:
  secretTargetRef:
    - parameter: bearerToken
      name: keda-prometheus
      key: bearerToken
    - parameter: ca
      name: keda-prometheus
      key: ca.crt
---
# Trigger in the ScaledObject:
#   authenticationRef: {name: keda-prometheus}
#   metadata:
#     serverAddress: https://prometheus.example.com
#     authModes: "bearer"
#     query: ...
#     threshold: "50"
```

`authModes` takes `bearer` (`bearerToken`), `basic` (`username`/`password`), `tls`
(`cert`/`key` and `ca`) or `custom` (`customAuthHeader`/`customAuthValue`), and can be
combined (`"tls,basic"`). `ca` is accepted without an auth mode too, for a private CA;
prefer it over `unsafeSsl: "true"`, which skips verification and belongs only in a test
cluster. Secret values follow the normal `data` base64 encoding. If Prometheus sits behind
an auth proxy, give KEDA a credential that still has query permission.

### Chart-managed TLS and auth

The chart can render the TriggerAuthentication resources and ClickHouse TLS Secret for you:

```yaml
global:
  autoscaling:
    enabled: true
    provider: keda
    keda:
      caBundleSecret:
        name: internal-root-ca
        key: ca.crt
      triggerAuths:
        - name: metrics-auth
          spec:
            secretTargetRef:
              - parameter: bearerToken
                name: keda-prometheus
                key: bearerToken
```

- `caBundleSecret` creates `emuplane-<workload>-prom-ca-auth` (the `ca` parameter) for a
  Prometheus trigger without an `authenticationRef`, and `emuplane-<workload>-ch-tls-auth`
  with `tls` + `ca` for a ClickHouse trigger without one (`tls: "true"` comes from the
  chart-generated `emuplane-<workload>-ch-tls` Secret). It wins over `insecureSkipVerify`.
- `insecureSkipVerify: true` injects `unsafeSsl: "true"` into Prometheus triggers and,
  for ClickHouse, generates the same Secret with `tls` + `unsafeSsl` and its auth. Use it
  only in a test cluster; prefer `caBundleSecret`.
- A trigger that already names its own `authenticationRef` is never rewritten. Add `ca`
  (or `tls`/`unsafeSsl` for ClickHouse) to that entry in `triggerAuths` yourself, because
  a KEDA trigger accepts only one `authenticationRef`.
- `triggerAuths` entries are rendered once in the release namespace. Reference one with
  `authenticationRef.name`; when Mimir is multi-tenant, set `customHeaders` in the trigger
  metadata:

```yaml
global:
  autoscaling:
    keda:
      triggers:
        - type: prometheus
          metadata:
            serverAddress: https://mimir.monitoring.svc/prometheus
            query: sum(rate(emuplane_http_requests_total{surface="gateway"}[2m]))
            threshold: "50"
            customHeaders: "X-Scope-OrgID=emuplane"
```

ClickHouse uses KEDA's own field names (`host`, `port` — `9440` with TLS — `database`,
`query`, `targetQueryValue`), with the password in a `triggerAuths` entry:

```yaml
global:
  autoscaling:
    provider: keda
    keda:
      triggerAuths:
        - name: clickhouse-auth
          spec:
            secretTargetRef:
              - parameter: password
                name: clickhouse-secret
                key: password
gateway:
  autoscaling:
    keda:
      triggers:
        - type: clickhouse
          authenticationRef:
            name: clickhouse-auth
          metadata:
            host: clickhouse.monitoring.svc.cluster.local
            port: "9000"
            database: otel
            query: >-
              SELECT count() / 120 FROM otel_metrics_sum
              WHERE MetricName = 'emuplane_http_requests_total'
                AND Attributes['surface'] = 'gateway'
                AND TimeUnix >= now() - INTERVAL 2 MINUTE
            targetQueryValue: "50"
```

Combining backends is the `advanced.scalingModifiers` formula; name each trigger and
reference the names:

```yaml
global:
  autoscaling:
    keda:
      triggers:
        - type: prometheus
          name: mimir_rps
          metadata:
            serverAddress: https://mimir.monitoring.svc/prometheus
            query: sum(rate(emuplane_http_requests_total{surface="gateway"}[2m]))
            threshold: "50"
        - type: clickhouse
          name: ch_rps
          metadata:
            host: clickhouse.monitoring.svc.cluster.local
            query: SELECT count() / 120 FROM otel_metrics_sum
            targetQueryValue: "50"
      advanced:
        scalingModifiers:
          formula: "max(mimir_rps, ch_rps)"
          target: "50"
          metricType: AverageValue
```

`fallback` is passed through to the ScaledObject as well. When you enable autoscaling in
an Argo CD Application, add `ignoreDifferences` for `/spec/replicas` so selfHeal does not
reset the scaled replica count; the chart already omits `replicas` from the Deployment
whenever autoscaling is enabled.

```yaml
ignoreDifferences:
  - group: apps
    kind: Deployment
    jsonPointers:
      - /spec/replicas
```

### Moving between HPA and KEDA

`provider` is the only switch, and the chart renders one autoscaler or the other, never both:
the chart HPA and the ScaledObject share the name `emuplane-<workload>`. A move is a values
change, plus removing the autoscaler you are leaving.

1. Install the KEDA operator and its CRDs before the ScaledObject is applied; a sync that
   applies the ScaledObject without them fails. In Argo CD, keep the operator in its own
   Application and sync it first (or give the ScaledObject a later `sync-wave`).
2. Change `provider` to `keda` and move the metric list from `autoscaling.metrics` to
   `autoscaling.keda.triggers`. `minReplicas`/`maxReplicas` become `minReplicaCount`/
   `maxReplicaCount`, `behavior` is merged into KEDA's HPA behaviour, and
   `targetCPUUtilizationPercentage` feeds the default CPU trigger when `triggers` is empty.
3. Helm removes the chart HPA in the same upgrade that renders the ScaledObject; with Argo
   CD pruning enabled the sync prunes it. `replicas` stays off the Deployment throughout, so
   the running replica count does not reset — the first sync leaves it exactly as it was.
4. KEDA creates its own `HorizontalPodAutoscaler` named `keda-hpa-emuplane-<workload>` and
   owns it. Do not edit or delete it, and do not leave another HPA targeting the Deployment:
   two autoscalers both write the Deployment's `scale` subresource.

Going back to the chart HPA is the same move reversed: set `provider: hpa`, move the
`triggers` back to `metrics`, and let the upgrade drop the ScaledObject (KEDA then deletes
its HPA). If KEDA itself is uninstalled while `ScaledObject`s still exist, deleting the
namespace can wait on their finalizer; KEDA's uninstall instructions clear it with
`kubectl patch scaledobject <name> -p '{"metadata":{"finalizers":null}}' --type=merge`.

## Troubleshooting

- **The HPA reports `<unknown>`** — metrics-server is missing, unready, or the container has
  no CPU request. Check `kubectl -n emuplane top pods` and the `v1.metrics.k8s.io` API
  service.
- **The HPA does not scale up despite load** — CPU is measured against `resources.requests.cpu`,
  not `limits.cpu`. A low request makes utilisation look high; a high request makes a busy
  pod look idle. Check `kubectl describe hpa` for the current vs target utilisation.
- **The HPA does not scale down** — the default scale-down stabilisation window is 300
  seconds; set `autoscaling.behavior.scaleDown.stabilizationWindowSeconds` to change it.
- **A node drain is stuck** — a PDB, or `maxUnavailable: 0` on a one-replica Deployment,
  leaves no pod to evict; scale to at least two replicas or relax the budget.
- **No metrics under Cilium** — metrics-server scrapes kubelet on port 10250. A host
  firewall or a cluster-wide default-deny policy must allow that path; the chart's
  NetworkPolicies only select Emuplane's own pods. `kubectl -n kube-system logs
  deploy/metrics-server` names the dropped address (`dial tcp <node>:10250: i/o timeout` or
  `connection refused`). With Cilium's kube-proxy replacement, also confirm
  `cilium-dbg status` reports the cluster healthy, and if node names do not resolve from the
  pod, add `--kubelet-preferred-address-types=InternalIP` to the metrics-server args.
- **The KEDA API service reports `FailedDiscoveryCheck`** — KEDA's metrics adapter backs
  `v1beta1.external.metrics.k8s.io`; `kubectl get apiservice
  v1beta1.external.metrics.k8s.io -o yaml` shows the condition and the address it tried.
  With Istio, sidecar injection in the KEDA namespace intercepts the metrics-apiserver's
  serving traffic: label the namespace `istio-injection=disabled` and reinstall KEDA there.
  Without a mesh, the control plane cannot reach the metrics-apiserver on 6443 — a
  default-deny policy in `kube-system`, a Cilium host firewall, a node proxy without the
  service IPs in `no_proxy`, or a managed-cluster node security group. KEDA's admission
  webhook listens on 9443 and must be reachable from the API server too: when it is not,
  applying a `ScaledObject` times out (`context deadline exceeded`) instead of scaling.
- **A `ScaledObject` shows `READY False` and nothing scales** — KEDA keeps the current
  replica count when a scaler's upstream call fails unless `fallback` is set. Check
  `kubectl -n emuplane get scaledobject` (READY/ACTIVE) and the operator logs, which name
  the trigger and the upstream error; a paused ScaledObject reads the same way as one whose
  metric never crossed the threshold.
- **The ScaledObject and the chart HPA are both on the Deployment** — a half-finished
  provider change leaves the old HPA in place (or a hand-made HPA still targets it) and the
  two autoscalers overwrite each other's replica count. Delete the leftover HPA and keep one
  owner; see *Moving between HPA and KEDA*.
- **A custom metric is missing** — the HPA reports no metrics returned. Confirm the
  adapter's API service (`v1beta1.custom.metrics.k8s.io`) is ready, Prometheus holds the
  series, and the adapter rule keeps the `namespace` and `pod` labels.
- **A service mesh sidecar changes the numbers** — the sidecar's CPU request and usage
  count toward the pod's utilisation; raise `resources.requests.cpu` accordingly.
- **The ScaledObject does nothing** — confirm KEDA's CRDs and operator are installed and,
  for CPU/memory triggers, metrics-server; `kubectl -n emuplane describe scaledobject <name>`
  and the operator logs show the trigger error, a missing `authenticationRef` or an
  incomplete trigger metadata field.
