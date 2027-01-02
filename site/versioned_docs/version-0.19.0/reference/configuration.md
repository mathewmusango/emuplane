---
sidebar_position: 3
title: Configuration
---

Emuplane's settings use the `EP_` prefix and nothing else; the optional
OpenTelemetry exporter uses the standard `OTEL_*` names below. The backend's own
settings keep their own names in the backend's `.env`; Emuplane never writes there.

## Two kinds of setting

That split is the porting contract:

- **Container settings** — read at runtime, and
  [`docker-compose.yml`](https://github.com/mathewmusango/emuplane/blob/main/docker-compose.yml)
  passes exactly this set; a deployment may supply only what it needs because every
  other key has a default.
- **Deployment settings** — image, network, container names and published ports.
  They never reach the container.

Two things a deployment used to state are read instead, because a wrong value there
is silent:

- **The backend** is whatever the emulator's own health route says it is —
  `/_ministack/health` is MiniStack's, and `/health` is what everything else answers —
  so `EP_BACKEND` is gone. An emulator that answers neither reads as `generic`.
- **The version** is baked into the image at build: the newest CHANGELOG entry for a
  release, `dev` for a source build. About reports it, and nothing in `.env` can say
  otherwise unless `EP_VERSION` overrides it deliberately.

## Container settings

| Key | Default | What it does |
| --- | --- | --- |
| `EP_BACKEND_URL` | `http://localhost:4566` | the emulator endpoint the gateway forwards to; the default is the single-host lab, and a container sets its own because `localhost` there is the container |
| `EP_BACKEND_TLS_VERIFY` | `off` | verify the emulator's TLS certificate. Off by default because MiniStack generates a self-signed certificate; set `on` when the emulator serves a trusted certificate |
| `EP_CONSOLE_URL` | `http://localhost:4570/console` | the console's address; set it to the proxy's address behind one. It already names the console's path, so reset links and redirects land on the console |
| `EP_GATEWAY_URL` | `http://localhost:4570` | the address clients sign against; the emulator owns `/`, so this carries no prefix. It is also where the console derives every client address from — the ECR registry host, the endpoints on Home and About |
| `EP_CONSOLE_PATH_PREFIX` | `/console` | the path the console and its assets are mounted under. `/api` stays the control API and every other path belongs to the emulator, so a bucket named `api`, `console`, `health`, `readyz`, `v2` or `metrics` can never be reached |
| `EP_GATEWAY_AUTH` | `on` | the gateway verifies SigV4 itself, the second auth layer after the emulator's `AUTH`; `off` forwards as the account root marker (a bare process defaults to off). The Helm chart hardcodes `on`; the compose files default it to `on` |
| `EP_CLIENT_URL` | `http://127.0.0.1:4570` | where the control sends its own emulator calls. It is the gateway, so the console's reads pass the same tenancy and region rules as a client's; a deployment that runs the gateway as its own container names it here. The console leaves `EP_STORE_URL` and `EP_BACKEND_URL` unset, so its store reads go through this URL too, signed with the control key derived from `EP_CONTROL_TOKEN` |
| `EP_STORE_ACCOUNT` | `111111111111` | account the control reads its own DynamoDB tables as |
| `EP_STORE_REGION` | `us-east-1` | region those tables live in |
| `EP_STORE_URL` | empty | where the control's own tables live; **empty means the gateway** (`EP_CLIENT_URL`), so the store takes the same path as every other read. The Helm chart sets it to the emulator for the gateway and the bootstrap Job, the only two workloads with a direct route; the console leaves it empty and goes through the gateway |
| `EP_API_TOKEN` | empty | the control API's bearer token, supplied by the deployment and hashed into the store at boot, so every request keeps checking one place; `EP_API_TOKEN_FILE` names a file to read instead, for a Docker or Podman `secrets:` mount. A set value wins over `--rotate`, which then refuses, and unsetting it leaves the stored digest in place |
| `EP_CONTROL_TOKEN` | empty | the secret the control's per-account signing keys are derived from (HMAC-SHA256), so a fresh store has a signing credential before any account row exists; `EP_CONTROL_TOKEN_FILE` names a file instead. The console signs with it and the gateway verifies, so a split install must give both processes the same value. A single process (`EP_ROLE=all`) generates one at startup when it is unset. An install that predates the split falls back to `EP_API_TOKEN` |
| `EP_POLL_SECONDS` | `10` | seconds between emulator health polls |
| `EP_SESSION_SECONDS` | `28800` | session lifetime, extended on activity |
| `EP_ACCOUNT_CLOSE_DAYS` | `60` | the deletion date an account suspended by an earlier release waits out (the sweep deletes it when the date passes); **Close account** in this release deletes at once. A Helm install sets `global.account.closeDays` |
| `EP_ROLE` | `all` | which half this process runs: `all` serves the console, the control API and the gateway on :4570, `web` the console only, `gateway` the gateway only (:4571). `--role` overrides it |
| `EP_STARTUP_WAIT_SECONDS` | `60` | how long the container waits for the emulator at startup before it exits with the store's message |
| `EP_IMAGE_SIZE_CACHE_SECONDS` | `0` | how long the control reuses the image sizes it read from a repository's manifests; **0 means no cache**, so a push shows its size on the next page load. A cached repository shows a new push once the entry expires |
| `EP_RECENT_LIMIT` | `5` | services under **Recently visited** |
| `EP_VERSION` | empty | overrides the version **About** reports. Leave it empty: the image is built with the newest CHANGELOG entry in `/app/VERSION` (a build may pass `--build-arg EP_VERSION=dev` to say it is a source build), so no deployment types it and none can go stale |
| `EP_DEBUG` / `EP_LOG_LEVEL` | empty (info) | verbose debug log events (`EP_DEBUG=true` or `EP_LOG_LEVEL=debug`) |
| `TZ` | `UTC` | zone the console renders timestamps in |

Mail is optional, for the password-reset link:

| Key | Default | What it does |
| --- | --- | --- |
| `EP_MAIL_HOST` | empty | relay for the reset mail; **empty means mail is off** and `/forgot` falls back to an administrator-issued link |
| `EP_MAIL_PORT` | `587` | relay port (`465` with `EP_MAIL_SECURITY=ssl`) |
| `EP_MAIL_SECURITY` | `starttls` | `starttls`, `ssl`, or `none` for a local relay |
| `EP_MAIL_USER` / `EP_MAIL_PASSWORD` | empty | relay credentials; the password is a secret and belongs in `.env` only |
| `EP_MAIL_FROM` | empty | From header |
| `EP_RESET_SECONDS` | `1800` | how long a reset link stays valid |

Every `EP_MAIL_*` key also accepts a `_FILE` suffix naming a file to read, which is how the
Helm chart mounts its Secret without putting a value in the environment.

## OpenTelemetry (metrics, traces and logs)

The web, gateway and all-in-one images expose process-local metrics at `/metrics` in
Prometheus text format and write one JSON log line per event to stdout; the bootstrap image
runs no server. The pods serve only
`/metrics`; it is for infra-admin scrapers, not system users, and the chart does not route it
through the Gateway or Ingress. Metrics, logs and server spans can also be pushed to an
OpenTelemetry collector as OTLP/HTTP JSON; no collector is shipped, and an empty endpoint
leaves the exporters off. Compose passes these from `.env`; the Helm chart sets the push
from `monitoring.endpoint` and the `monitoring.metrics.push` / `monitoring.logs.otlp` /
`monitoring.traces.otlp` blocks.

| Variable | Default | What it does |
| --- | --- | --- |
| `OTEL_SDK_DISABLED` | empty | `true` disables every OTLP exporter |
| `OTEL_METRICS_EXPORTER` / `OTEL_TRACES_EXPORTER` / `OTEL_LOGS_EXPORTER` | empty | `otlp` enables a signal's push; `none` leaves it off |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | empty | collector base URL (`http://collector:4318`); signals post to `<base>/v1/metrics`, `/v1/traces` or `/v1/logs` |
| `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` / `..._TRACES_ENDPOINT` / `..._LOGS_ENDPOINT` | empty | full signal URL, overriding the base endpoint |
| `OTEL_EXPORTER_OTLP_PROTOCOL` (or per-signal `..._METRICS_PROTOCOL` etc.) | `http/json` | OTLP/HTTP JSON is the supported protocol |
| `OTEL_SERVICE_NAME` | `emuplane` | `service.name` on every exported signal |
| `OTEL_RESOURCE_ATTRIBUTES` | empty | extra comma-separated `key=value` resource attributes |
| `OTEL_EXPORTER_OTLP_HEADERS` (or per-signal `..._METRICS_HEADERS` etc.) | empty | comma-separated `key=value` headers for the collector; keep secrets in a deployment secret |
| `OTEL_METRIC_EXPORT_INTERVAL` / `OTEL_BLRP_SCHEDULE_DELAY` / `OTEL_BSP_SCHEDULE_DELAY` | `60000` / `5000` / `5000` | milliseconds between metric, log and trace exports |
| `OTEL_TRACES_SAMPLER` / `OTEL_TRACES_SAMPLER_ARG` | `parentbased_always_on` / empty | sampler name and its ratio argument (`traceidratio`, `parentbased_traceidratio`, `always_on`, `always_off`) |
| `OTEL_EXPORTER_OTLP_TIMEOUT` (or per-signal `..._METRICS_TIMEOUT` etc.) | `10000` | milliseconds before one export is abandoned |
| `EP_OTEL_TLS_VERIFY` | `on` | verify HTTPS collector certificates; `off` skips checks (chart `monitoring.tlsVerify: false`) |
| `EP_OTEL_BROWSER_ENDPOINT` | empty | full OTLP/HTTP traces URL the console's browser exports to (for example `http://collector:4318/v1/traces`); empty leaves browser spans off. The console reads it from `/api/meta`, so the browser must be able to reach the collector |
| `OTEL_EXPORTER_OTLP_CERTIFICATE` | empty | path to a PEM CA certificate for the collector; `SSL_CERT_FILE` also works |
| `EP_METRICS_TOKEN` | empty | opt-in token protecting `/metrics`; clients send `Authorization: Bearer <token>` or HTTP Basic with the token as the password. Empty leaves them unauthenticated; `EP_METRICS_TOKEN_FILE` reads a mounted file instead |
| `EP_LOG_STDOUT` | empty (on) | `off`/`0`/`false` suppresses the server's stdout diagnostics; log levels and other settings keep working |

`/metrics` serves `emuplane_http_requests_total`,
`emuplane_http_request_duration_seconds`, `emuplane_http_in_flight_requests` and
`emuplane_info`, split by `surface`, `service`, `method` and `status`. It carries no
credential or account id. Auth is opt-in: setting `EP_METRICS_TOKEN` (or
`EP_METRICS_TOKEN_FILE`, or the chart's `monitoring.metrics.pull.token`/`tokenSecret`) requires the
token on `/metrics` and fails closed when a configured file cannot be read. OTLP/HTTP is on
`:4318` with `http/json`; `:4317` is the gRPC port this stdlib-only exporter does not speak.
Logs stay one JSON line on stdout and also batch to `/v1/logs` (bounded queue, dropped when
full, export failures never block a request). Traces are **beta**: server spans only, with W3C
`traceparent` propagation; there are no browser, emulator or bootstrap spans. Run a Collector
separately and send telemetry to it.

Two tokens have two jobs. `EP_API_TOKEN` is the control API's bearer token: at startup the
control hashes it into `settings/admin_token`, so the store stays the single source of truth
and only the digest is kept. `EP_CONTROL_TOKEN` is the *signing* secret: every control key the
console presents to the gateway is derived from it, so the two processes agree without storing
a key. Keep them apart — rotating the bearer token should not invalidate every derived gateway
key, and the control token is never hashed into the store.

`EP_API_TOKEN_FILE` and `EP_CONTROL_TOKEN_FILE` read either value from a file instead, which is
how a Docker or Podman `secrets:` mount and the Helm chart's token Secret arrive. **The setting
wins:** while either bearer setting is present, `python /app/api_token.py --rotate` refuses, and
rotation means changing the secret and restarting. Unsetting it does not revoke anything — the
stored digest stays until a new value or a rotation replaces it. A split install (`web` or
`gateway`) refuses to start when `EP_GATEWAY_AUTH` is on and no `EP_CONTROL_TOKEN` is set, because
the two processes could not verify each other's signatures.
