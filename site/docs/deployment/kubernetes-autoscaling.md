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
| `global.autoscaling.keda.advanced` | `{}` | Passed to the ScaledObject `spec.advanced` verbatim. |

Every key above can be set per workload by repeating it under `web.autoscaling` or
`gateway.autoscaling`.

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
Metrics and OpenTelemetry section of [Running Kubernetes](kubernetes.md#metrics-and-opentelemetry)
shows the scrape endpoint and its token.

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
`advanced.horizontalPodAutoscalerConfig.behavior`. KEDA has no native OpenTelemetry scaler:
scale on OTel metrics through its `prometheus` scaler, querying the OTel Collector's
Prometheus exporter (commonly port `8889`) or a Prometheus OTLP receiver. `provider` can
differ per workload: `gateway.autoscaling.provider: keda` with the rest on `hpa` is valid.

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
  NetworkPolicies only select Emuplane's own pods.
- **A custom metric is missing** — the HPA reports no metrics returned. Confirm the
  adapter's API service (`v1beta1.custom.metrics.k8s.io`) is ready, Prometheus holds the
  series, and the adapter rule keeps the `namespace` and `pod` labels.
- **A service mesh sidecar changes the numbers** — the sidecar's CPU request and usage
  count toward the pod's utilisation; raise `resources.requests.cpu` accordingly.
- **The ScaledObject does nothing** — confirm KEDA's CRDs and operator are installed and,
  for CPU/memory triggers, metrics-server; `kubectl -n emuplane describe scaledobject <name>`
  shows the trigger error.
