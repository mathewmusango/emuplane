---
sidebar_position: 2
title: Running Docker
---

```bash
cp .env.all.example .env.all
docker compose --env-file .env.all -f docker-compose.all.yml up -d
```

The first-setup job runs once, before the console serves: it creates the emulator's
control tables and is idempotent. The console answers on `127.0.0.1:4570/console`
and the gateway on `127.0.0.1:4570`. Stop with
`docker compose --env-file .env.all -f docker-compose.all.yml down`; named volumes
keep the emulator's data.

## Metrics

The control serves Prometheus text at `http://localhost:4570/metrics`. Set
`EP_METRICS_TOKEN` in `.env.all` to require a Bearer or Basic token (empty leaves it open).
Set `OTEL_EXPORTER_OTLP_ENDPOINT`
(with `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`) to push OTLP/HTTP JSON to a collector;
[Configuration](../reference/configuration.md#opentelemetry-metrics-traces-and-logs) lists every variable,
and the metrics paths stay available without a collector.

## Authentication

With `EP_GATEWAY_AUTH=on` (the compose default), the gateway verifies every SigV4
signature and the control signs with a per-account key instead of the root marker;
an IAM user's request is forwarded untouched so the emulator enforces its policies.
Set `EP_GATEWAY_AUTH=off` only for a bare, trusted install.

Start the emulator with **`AUTH=true`**. The control checks it: if a `ListBuckets`
signed with an unknown access key is answered, the control refuses to start rather
than front an emulator that enforces nothing. `EP_REQUIRE_AUTH=0` overrides.

## Services that start containers (optional)

Five services need the Docker API because they run a sibling container:

| Service | Container |
| --- | --- |
| ECS | the task |
| EKS | the k3s node |
| DocumentDB | the `documentdb-local` cluster container |
| RDS | the database instance |
| RDS Data API | the same database, for `BatchExecuteStatement` and the transaction calls |

`docker-compose.socket.yml` is the all-in-one file plus that mount:

```bash
docker compose --env-file .env.all -f docker-compose.socket.yml up -d
```

It mounts the socket at `/var/run/docker.sock`, the Docker client's default, so no
`DOCKER_HOST` is needed. If your daemon listens elsewhere, name it:
`DOCKER_SOCKET=/run/docker.sock docker compose …`.

The daemon the emulator reaches is the host's, so containers run beside the emulator:

- **A bind mount into such a container must name a host path.** A path that exists
  only inside the emulator container fails. Keep data on named volumes.
- **The socket is root on the host.** Mount it only into an image you trust, never
  on a multi-user box.

EKS needs nothing extra on a rootful Docker daemon: the cpuset controller, `/dev/kmsg`
and the cgroups k3s manages are already there. Rootless Podman is the harder case —
see [Running Podman](podman.md).
