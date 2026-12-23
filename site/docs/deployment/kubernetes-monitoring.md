---
sidebar_position: 8
title: Monitoring
---

Every `emuplane-web` and `emuplane-gateway` pod serves process-local metrics at `/metrics`
in Prometheus text format; all three images expose only that path. Metrics carry no
credential, account id, path or body. They are for the cluster's infra admins: the chart
never routes `/metrics` through the Gateway or Ingress. Because the emulator owns `/` on a
public gateway, the gateway role's `/metrics` is still answered there; protect it with the
opt-in token below.

Monitoring is organised by signal, and each signal is independent:

| Signal | Transport | Values |
| --- | --- | --- |
| Metrics | **pull** (Prometheus scrapes `/metrics`) and/or **push** (OTLP/HTTP JSON) | `monitoring.metrics.pull.*` / `monitoring.metrics.push.*` |
| Logs | **stdout** JSON lines and/or **OTLP** push | `global.logs.stdout` (per-workload overrides) / `monitoring.logs.otlp.*` |
| Traces (beta) | **OTLP** push | `monitoring.traces.otlp.*` |

Stdout logging is not duplicated under `monitoring.logs`: `global.logs.stdout` and the
per-workload `web.logs.stdout` / `gateway.logs.stdout` own stdout, while
`monitoring.logs.otlp` owns OTLP export.

## Metrics: pull (scrape `/metrics`)

Prometheus or another scraper reads `/metrics` on port `4570` (web) or `4571` (gateway).
`monitoring.metrics.pull.method` picks one scrape shape:

- `annotations` — adds `prometheus.io/scrape`, `prometheus.io/path` and `prometheus.io/port`
  to both pods.
- `podMonitor` — renders one Prometheus Operator `PodMonitor` per workload (with `interval`,
  `scrapeTimeout` and `labels`), which the OpenTelemetry Operator's Target Allocator can
  also consume.
- `serviceMonitor` — renders one `ServiceMonitor` per workload with the same settings.
- empty — pull off (the default).

For other scrapers, add annotations through `web.podAnnotations` / `gateway.podAnnotations`.

Metrics auth is opt-in: setting `monitoring.metrics.pull.token` (creates
`<release>-metrics-token`) or `monitoring.metrics.pull.tokenSecret` (with `tokenKey`,
default `token`) mounts the Secret and sets `EP_METRICS_TOKEN_FILE`; clients send
`Authorization: Bearer <token>` or HTTP Basic with the token as the password. Leave both
empty for an unauthenticated endpoint. A `PodMonitor` or `ServiceMonitor` rendered by the
chart attaches that token as a Bearer credential when it is set.

```yaml
monitoring:
  metrics:
    pull:
      method: podMonitor
      labels:
        release: monitoring
      interval: 30s
      scrapeTimeout: 10s
```

## Metrics, logs and traces: push (OTLP/HTTP JSON)

`monitoring.endpoint` is the shared OTLP/HTTP base URL (`OTEL_EXPORTER_OTLP_ENDPOINT`): each
enabled signal derives `/v1/metrics`, `/v1/traces` or `/v1/logs` from it. No collector is
shipped and no endpoint leaves every exporter off. Deploy the OpenTelemetry Collector
separately (its Helm chart or the Operator); send container telemetry over OTLP/HTTP (port
`4318`), not gRPC `4317` — this stdlib-only exporter speaks OTLP/HTTP JSON.

Each signal block can also name its own full URL (`OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT`) for
a backend that lives at its own path, such as a Prometheus OTLP receiver at
`http://prometheus:9090/api/v1/otlp/v1/metrics`. Pushing is off until a signal's
`enabled: true` is set; enabling without a base or its own endpoint fails the render. The
shared base does not turn metrics push on while pull is the chosen metrics transport: the
chart renders `OTEL_METRICS_EXPORTER: none` so the control's exporter default cannot use it,
and pull keeps scraping `/metrics`.

```yaml
monitoring:
  endpoint: http://otel-collector.observability.svc.cluster.local:4318
  metrics:
    push:
      enabled: true
  logs:
    otlp:
      enabled: true
  traces:
    otlp:
      enabled: true          # beta: server spans only
      sampler: parentbased_traceidratio
      samplerArg: "0.1"
```

| Value | Default | What it sets |
| --- | --- | --- |
| `monitoring.endpoint` | `""` | `OTEL_EXPORTER_OTLP_ENDPOINT`; base URL for every pushed signal |
| `monitoring.metrics.push.enabled` / `.endpoint` / `.intervalMillis` | `false` / `""` / `60000` | metrics exporter, full URL override, `OTEL_METRIC_EXPORT_INTERVAL` |
| `monitoring.logs.otlp.enabled` / `.endpoint` / `.intervalMillis` | `false` / `""` / `5000` | logs exporter, full URL override, `OTEL_BLRP_SCHEDULE_DELAY` |
| `monitoring.traces.otlp.enabled` / `.endpoint` / `.intervalMillis` | `false` / `""` / `5000` | traces exporter, full URL override, `OTEL_BSP_SCHEDULE_DELAY` |
| `monitoring.traces.otlp.sampler` / `.samplerArg` | `parentbased_always_on` / `""` | `OTEL_TRACES_SAMPLER` / `OTEL_TRACES_SAMPLER_ARG` |
| `monitoring.protocol` | `http/json` | `OTEL_EXPORTER_OTLP_PROTOCOL`; `http/json` is the supported protocol |
| `monitoring.serviceName` | `emuplane` | `OTEL_SERVICE_NAME` |
| `monitoring.headers` / `headersSecret` / `headersKey` | `""` / `""` / `OTEL_EXPORTER_OTLP_HEADERS` | shared inline `OTEL_EXPORTER_OTLP_HEADERS`, or a Secret key injected into both workloads |
| `<signal>.{push,otlp}.headers` / `headersSecret` / `headersKey` | `""` (inherit shared) | per-signal credentials (`OTEL_EXPORTER_OTLP_<SIGNAL>_HEADERS`); key defaults to `monitoring.headersKey` |
| `monitoring.resourceAttributes` | `""` | `OTEL_RESOURCE_ATTRIBUTES` |
| `monitoring.timeoutMillis` | `10000` | `OTEL_EXPORTER_OTLP_TIMEOUT` |
| `monitoring.sdkDisabled` | `false` | `OTEL_SDK_DISABLED`; renders every exporter `none` |

Pushed metrics are `emuplane.http.requests`, `emuplane.http.request.duration`,
`emuplane.http.in_flight_requests` and `emuplane.info`; log records come from the stdout JSON
lines (logger, request_id and fields as attributes) to `/v1/logs`; server spans go to
`/v1/traces` with W3C `traceparent` through the console-to-gateway call (beta: no browser or
emulator spans). Stdout logging and `/metrics` stay unchanged either way, so existing log
and scrape collectors keep working. See [Limits](../reference/limits.md#metrics).

With `global.networkPolicy.enabled`, add an egress rule from the workload to the collector.

### Legacy values

The 0.17.0 shape still normalizes: `monitoring.metrics.token` / `tokenSecret` / `tokenKey` /
`scrapeAnnotations` / `podMonitor.*` map to `monitoring.metrics.pull`, and `monitoring.otel.*`
maps to the push signals. Mixing the legacy keys with the structured blocks in the same chart
fails the render; migrate to the signal blocks.

## Collectors and log shipping

The chart never installs or reconfigures a collector: an existing Collector, agent or
Prometheus stays as it is; point `monitoring.endpoint` at it or scrape the pods.

| Collector | How it connects |
| --- | --- |
| OpenTelemetry Collector / Operator / Grafana Alloy | OTLP/HTTP receiver on `4318` (metrics, traces, logs), or its Prometheus receiver/Target Allocator scraping `/metrics` and PodMonitors |
| Prometheus | Scrape `/metrics` (`annotations`, `podMonitor` or `serviceMonitor`), or its OTLP receiver for metrics |
| VictoriaMetrics (`vmagent` / operator) | Scrape `/metrics` with scrape configs or `VMPodScrape`; remote-write from the Collector |
| Mimir | Collector `prometheusremotewrite`; per-tenant `X-Scope-OrgID` goes in `headers` |
| Loki / Tempo | Collector `otlphttp` exporters; stdout logs also reach node agents unchanged |
| Fluent Bit / Vector / Promtail | Collect pod stdout; emuplane writes one JSON line per event, no change needed |
| ClickHouse | Collector `clickhouse` exporter for metrics, traces and logs |

## Set up a collector, ConfigMap and Secrets

A minimal collector that receives OTLP/HTTP JSON from the control pods and forwards it on:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: otel-collector
data:
  config.yaml: |
    receivers:
      otlp:
        protocols:
          http:
            endpoint: 0.0.0.0:4318
    exporters:
      prometheusremotewrite:
        endpoint: http://mimir.observability.svc.cluster.local:9009/api/v1/push
      otlphttp/tempo:
        endpoint: http://tempo.observability.svc.cluster.local:4318
      otlphttp/loki:
        endpoint: http://loki.observability.svc.cluster.local:3100/otlp
    service:
      pipelines:
        metrics:
          receivers: [otlp]
          exporters: [prometheusremotewrite]
        traces:
          receivers: [otlp]
          exporters: [otlphttp/tempo]
        logs:
          receivers: [otlp]
          exporters: [otlphttp/loki]
---
apiVersion: v1
kind: Service
metadata:
  name: otel-collector
spec:
  selector:
    app: otel-collector
  ports:
    - name: otlp-http
      port: 4318
      targetPort: 4318
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: otel-collector
spec:
  replicas: 1
  selector:
    matchLabels:
      app: otel-collector
  template:
    metadata:
      labels:
        app: otel-collector
    spec:
      containers:
        - name: collector
          image: otel/opentelemetry-collector-contrib:<version>
          args: ["--config=/etc/otel/config.yaml"]
          ports:
            - name: otlp-http
              containerPort: 4318
          volumeMounts:
            - name: config
              mountPath: /etc/otel
      volumes:
        - name: config
          configMap:
            name: otel-collector
```

Pin `<version>` to a contrib release that has your exporters, and replace the exporter
endpoints with your backends (`prometheusremotewrite` for Mimir or VictoriaMetrics,
`clickhouse` for ClickHouse, `otlphttp` for Tempo and Loki). The Collector's Prometheus
exporter (commonly `:8889`) is the KEDA/Prometheus Adapter source when scaling on OTel
metrics.

Collector credentials and the metrics scrape token belong in Secrets, never committed
values. The env-var names are the standard `OTEL_*` keys:

```bash
kubectl -n emuplane create secret generic otel-headers \
  --from-literal=OTEL_EXPORTER_OTLP_HEADERS='Authorization=Bearer <token>'
kubectl -n emuplane create secret generic emuplane-metrics-token \
  --from-literal=token='<scrape-token>'
```

```yaml
monitoring:
  endpoint: http://otel-collector.emuplane.svc.cluster.local:4318
  headersSecret: otel-headers
  headersKey: OTEL_EXPORTER_OTLP_HEADERS
  metrics:
    pull:
      method: podMonitor
      tokenSecret: emuplane-metrics-token
      tokenKey: token
    push:
      enabled: true
  logs:
    otlp:
      enabled: true
  traces:
    otlp:
      enabled: true
      sampler: parentbased_traceidratio
      samplerArg: "0.1"
```

`monitoring.headersSecret` injects the named Secret key as `OTEL_EXPORTER_OTLP_HEADERS` on
both workloads (the chart omits the inline key), so the credentials never enter values or
the ConfigMap. Each signal can override it with its own `headers`/`headersSecret` (for
example different auth for Tempo and Loki); an empty per-signal value inherits the shared
setting and the Secret key defaults to `monitoring.headersKey`. An inline `headers` works
for a non-secret value and cannot be combined with `headersSecret` at the same level.
`extraEnvFrom` remains available for any other env var. To own the
chart's ConfigMap instead, set `global.configMap.create: false` with
`global.configMap.name`; include the `EP_*` keys from the [Kubernetes guide](kubernetes.md)
and any `OTEL_*` keys you want, and keep tokens and the metrics auth token in Secrets (never
in the ConfigMap). An inline `monitoring.metrics.pull.token` creates
`<release>-metrics-token`; `tokenSecret` names one you manage. Prefer `tokenSecret` and
`headersSecret` in GitOps.

The `web` console and the `gateway` can scale horizontally; see
[Autoscaling](kubernetes-autoscaling.md) for the HPAs, the metrics-server prerequisite and
what replicas do and do not share.
