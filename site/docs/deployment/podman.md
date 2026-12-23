---
sidebar_position: 3
title: Running Podman
---

Rootless Podman publishes the loopback port as Docker does, and the image's
healthcheck runs unprivileged. On an SELinux host a bind mount needs the `:Z` label.

```bash
cp .env.all.example .env.all
podman-compose --env-file .env.all -f docker-compose.all.yml up -d
```

The first-setup job runs once before the console serves; it is idempotent. Stop with
`podman-compose --env-file .env.all -f docker-compose.all.yml down`; named volumes
keep the emulator's data.

## Metrics

The control serves Prometheus text at `http://localhost:4570/metrics`. Set
`EP_METRICS_TOKEN` in `.env.all` to require a Bearer or Basic token (empty leaves it open).
Set `OTEL_EXPORTER_OTLP_ENDPOINT`
(with `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`) to push OTLP/HTTP JSON to a collector;
[Configuration](../reference/configuration.md#opentelemetry-metrics-traces-and-logs) lists every variable,
and the metrics paths stay available without a collector.

## Authentication

Start the emulator with **`AUTH=true`**: the compose file sets it, and the control
refuses to front an emulator that answers an unknown access key
(`EP_REQUIRE_AUTH=0` overrides).

## Services that start containers (optional)

The same five as on Docker: ECS tasks, EKS's k3s node, DocumentDB's
`documentdb-local` container, an RDS instance's database, and the database behind
the RDS Data API's batch and transaction calls.

**1. Enable the user socket:**

```bash
systemctl --user enable --now podman.socket
ls -l /run/user/$(id -u)/podman/podman.sock
```

**2. Mount it where the client looks.** Inside the container the socket belongs at
`/var/run/docker.sock`, the client's default, so no `DOCKER_HOST` is needed:

```bash
DOCKER_SOCKET=/run/user/$(id -u)/podman/podman.sock \
  podman-compose --env-file .env.all -f docker-compose.socket.yml up -d
```

Standalone:

```bash
podman run -d --name ministack \
  -p 4566:4566 \
  -e AUTH=true \
  -v /run/user/$(id -u)/podman/podman.sock:/var/run/docker.sock \
  ministackorg/ministack:1.6.1-full
```

`DOCKER_HOST` is needed only when something else already occupies
`/var/run/docker.sock` inside the image.

Two boundaries come with the mount: a container the emulator starts cannot bind
mount a path that exists only inside the emulator container (keep data on named
volumes), and the socket is root on the host — mount it only into an image you trust.

## EKS needs the cpuset controller

k3s needs `cpuset`, which a rootless session does not delegate to user units by
default; it exits with `failed to find cpuset cgroup (v2)`. Delegate once:

```ini
# /etc/systemd/system/user@.service.d/delegate.conf
[Service]
Delegate=cpu cpuset io memory pids
```

```bash
sudo systemctl daemon-reload
# log out and back in so user@$UID.service restarts
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers
```

After a fresh session the emulator sees `cpuset`. That is as far as **rootless**
Podman goes here: the in-container kubelet still needs `KubeletInUserNamespace`, a
nested overlay snapshotter and its own `kubepods` cgroup, so no API server comes up
and the returned kubeconfig is not expected to work. A **rootful Podman** or rootful
Docker daemon starts a real API server. See
[Limits](../reference/limits.md#eks-on-rootless-podman).
