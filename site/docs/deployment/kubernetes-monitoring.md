---
sidebar_position: 8
title: Monitoring
---

Every `emuplane-web` and `emuplane-gateway` pod serves process-local metrics at `/metrics`
in Prometheus text format; the web, gateway and all-in-one images expose only that path
(the bootstrap image runs no server). Metrics carry no credential, account id, path or
body. They are for the cluster's infra admins: the chart never routes `/metrics` through
the Gateway or Ingress. Because the emulator owns `/` on a public gateway, the gateway
role's `/metrics` is still answered there; protect it with the opt-in token below.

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
      enabled: true          # beta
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
| `monitoring.tlsVerify` | `true` | Verify HTTPS collector certificates; `false` sets `EP_OTEL_TLS_VERIFY=off` for a self-signed collector |
| `monitoring.serviceName` | `emuplane` | `OTEL_SERVICE_NAME` |
| `monitoring.headers` / `headersSecret` / `headersKey` | `""` / `""` / `OTEL_EXPORTER_OTLP_HEADERS` | shared inline `OTEL_EXPORTER_OTLP_HEADERS`, or a Secret key injected into both workloads |
| `<signal>.{push,otlp}.headers` / `headersSecret` / `headersKey` | `""` (inherit shared) | per-signal credentials (`OTEL_EXPORTER_OTLP_<SIGNAL>_HEADERS`); key defaults to `monitoring.headersKey` |
| `monitoring.resourceAttributes` | `""` | `OTEL_RESOURCE_ATTRIBUTES` |
| `monitoring.timeoutMillis` | `10000` | `OTEL_EXPORTER_OTLP_TIMEOUT` |
| `monitoring.sdkDisabled` | `false` | `OTEL_SDK_DISABLED`; renders every exporter `none` |

Pushed metrics are `emuplane.http.requests`, `emuplane.http.request.duration`,
`emuplane.http.in_flight_requests` and `emuplane.info`; log records come from the stdout JSON
lines (logger, request_id and fields as attributes) to `/v1/logs`; spans go to `/v1/traces`
with W3C `traceparent` through the console-to-gateway call, the gateway's and the control's
call to the emulator, and the bootstrap Job's provisioning run. Browser spans are opt-in on
top of that: set `EP_OTEL_BROWSER_ENDPOINT` (for example
`http://collector.observability.svc.cluster.local:4318/v1/traces`) through the console
workload's `extraEnv` and the browser posts one span per control API call to that URL, so
the collector must accept the console's origin. Stdout logging and `/metrics` stay
unchanged either way, so existing log
and scrape collectors keep working. See [Limits](../reference/limits.md#metrics).

With `global.networkPolicy.enabled`, add an egress rule from the workload to the collector:
see [NetworkPolicy](#networkpolicy).

## NetworkPolicy

The default-deny policies allow DNS egress and the internal peers only. Monitoring adds
two traffic paths, one for pull and one for push:

- **Pull** reaches the pod port (`4570` web, `4571` gateway). The default `ingress` rules
  open those ports from any source, so a scraper already reaches them; if you narrow
  those rules to a gateway/Ingress peer, add the scraper so Prometheus or an OTel Target
  Allocator can scrape.
- **Push** connects to the collector's OTLP/HTTP port `4318`. The default egress allows
  only DNS and the emulator, so this rule is required for any pushed signal (metrics,
  logs and traces share the port).

`networkPolicy.ingress` and `.egress` are lists: Helm merges maps, not lists, so a value
file or `--set` that names one replaces that whole list. Keep the default entries beside
the monitoring rule, as below, and mirror the block for `gateway` with port `4571` and its
existing emulator egress. Cilium's shape takes the same rules under
`networkPolicy.cilium.ingress`/`.egress` with `k8s:` label matches and `toPorts`; the
commented examples in `charts/emuplane/values.yaml` show both shapes.

```yaml
web:
  networkPolicy:
    ingress:
      - ports:
          - protocol: TCP
            port: 4570
      - from:
          - namespaceSelector:
              matchLabels:
                kubernetes.io/metadata.name: monitoring
            podSelector:
              matchLabels:
                app.kubernetes.io/name: prometheus
        ports:
          - protocol: TCP
            port: 4570
    egress:
      - to:
          - podSelector:
              matchLabels:
                emuplane.io/role-gateway: "true"
                app.kubernetes.io/part-of: emuplane
        ports:
          - protocol: TCP
            port: 4571
      - to:
          - namespaceSelector:
              matchLabels:
                kubernetes.io/metadata.name: observability
            podSelector:
              matchLabels:
                app: otel-collector
        ports:
          - protocol: TCP
            port: 4318
```

The selectors are examples: Prometheus commonly carries
`app.kubernetes.io/name: prometheus`, OTel Collector `app: otel-collector` and Alloy
`app.kubernetes.io/name: alloy`; match your deployment. The second ingress entry only
matters once you narrow the default rule — the default already opens the workload port to
any source. If the collector is outside the cluster, a pod selector cannot match it: use
an `ipBlock` (default provider) or `toCIDR`/`toFQDNs` (Cilium) for its address. The
bootstrap Job and the emulator do not scrape or push, so they need no monitoring rules.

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
`clickhouse` for ClickHouse, `otlphttp` for Tempo and Loki). The Collector's `prometheus`
exporter (commonly `:8889`) is a scrape endpoint, not a query API: Prometheus (or another
scraper) reads it, and Prometheus Adapter or KEDA queries that Prometheus. For the
scaling examples see [Autoscaling](kubernetes-autoscaling.md#keda).

### Alloy (OTLP receiver)

Grafana Alloy accepts the same OTLP/HTTP JSON on `4318`. This example receives metrics from
the control pods and remote-writes them to a Prometheus-compatible backend; wire `logs`
and `traces` to an `otelcol.exporter.otlphttp` of your choice when you send them.

```alloy
otelcol.receiver.otlp "emuplane" {
  http {
    endpoint = "0.0.0.0:4318"
  }
  output {
    metrics = [otelcol.exporter.prometheus.default.input]
  }
}

otelcol.exporter.prometheus "default" {
  forward_to = [prometheus.remote_write.default.receiver]
}

prometheus.remote_write "default" {
  endpoint {
    url = "https://prometheus.example.com/api/v1/push"
    // Authentication and TLS for the remote backend go here.
  }
}
```

If the collector or Alloy requires TLS or auth on the OTLP receiver, set
`monitoring.endpoint: https://...:4318` and send the credential with
`monitoring.headersSecret` (or a per-signal `headersSecret`); inline `monitoring.headers` is
for non-secret values. HTTPS is verified against the container's CA bundle; for a private
CA, mount it with `extraVolumes`/`extraVolumeMounts` and point
`OTEL_EXPORTER_OTLP_CERTIFICATE` (or `SSL_CERT_FILE`) at the file through `extraEnv`.
`monitoring.tlsVerify: false` skips verification for a self-signed collector; keep it for
a test cluster only. The chart's egress rule must still allow the collector's port; see
[NetworkPolicy](#networkpolicy).

```yaml
monitoring:
  endpoint: https://otel-collector.observability.svc.cluster.local:4318
web:
  extraVolumes:
    - name: collector-ca
      configMap:
        name: internal-root-ca
  extraVolumeMounts:
    - name: collector-ca
      mountPath: /etc/ssl/emuplane
      readOnly: true
  extraEnv:
    - name: OTEL_EXPORTER_OTLP_CERTIFICATE
      value: /etc/ssl/emuplane/ca.crt
# repeat the volumes/mount/env under gateway
```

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
