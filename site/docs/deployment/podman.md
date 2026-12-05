---
sidebar_position: 3
title: Running Podman
---

<Tabs groupId="installation-shape" defaultValue="full">
  <TabItem value="full" label="One image">

Rootless Podman publishes the loopback ports exactly as Docker does, and the image's
healthcheck runs unprivileged. On an SELinux host a bind mount needs the `:Z` label — the
local dev overlay that mounts the console and control source adds it for you.

```bash
cp .env.all.example .env.all
podman-compose --env-file .env.all -f docker-compose.all.yml up -d
```

Stop it with `podman-compose --env-file .env.all -f docker-compose.all.yml down`; the
named volumes keep the emulator's data.

  </TabItem>
  <TabItem value="microservices" label="Microservices">

One image per role, four services — the emulator, its first-setup job, the gateway on
`4571` and the console on `4570`. It is the same file on both runtimes; only the compose
command changes. Nothing here is a bind mount, so SELinux needs no `:Z`.

```bash
cp .env.all.example .env.roles
podman-compose --env-file .env.roles -f docker-compose.roles.yml up -d
```

The console's own calls, the store included, go through the gateway; the gateway talks to
the emulator it fronts. The all-in-one stays the simpler choice unless you are splitting
the roles on purpose.

  </TabItem>
</Tabs>

## Authentication

Start the emulator with `AUTH=true`: the file sets it, and the control refuses to front
an emulator that answers an unknown access key (`EP_REQUIRE_AUTH=0` is the override).

## Services that start containers (optional)

The same five as on Docker — ECS tasks, EKS's k3s node, DocumentDB's
`documentdb-local` container, an RDS instance's database, and the database behind
the RDS Data API's batch and transactions. Everything else works without this step.

**1. Enable the user socket** — it exists only while the socket unit does:

```bash
systemctl --user enable --now podman.socket
ls -l /run/user/$(id -u)/podman/podman.sock
```

**2. Hand it to the emulator at the path the client looks for.** Inside the
container the socket belongs at `/var/run/docker.sock`, which is the Docker
client's default, so **no `DOCKER_HOST` is needed**. The repository ships
`docker-compose.socket.yml` — the all-in-one file plus that one mount — so one
file brings the whole stack up with the socket:

```bash
DOCKER_SOCKET=/run/user/$(id -u)/podman/podman.sock \
  podman-compose --env-file .env.all -f docker-compose.socket.yml up -d
```

With the role stack, the same mount is one override:

```yaml title="socket.override.yml"
services:
  ministack:
    volumes:
      - "${DOCKER_SOCKET:-/var/run/docker.sock}:/var/run/docker.sock"
```

```bash
DOCKER_SOCKET=/run/user/$(id -u)/podman/podman.sock \
  podman-compose --env-file .env.roles -f docker-compose.roles.yml \
  -f socket.override.yml up -d
```

Standalone, the same thing:

```bash
podman run -d --name ministack \
  -p 4566:4566 \
  -e AUTH=true \
  -v /run/user/$(id -u)/podman/podman.sock:/var/run/docker.sock \
  ministackorg/ministack:1.5.46-full
```

`DOCKER_HOST` earns its place only when something else already occupies
`/var/run/docker.sock` inside the image.

Podman's compatibility surface is not identical to Docker's in every corner;
[Podman Desktop documents which][compat]. The socket path, the API the client
speaks and the container it reaches are the parts this setup relies on.

Two boundaries come with the mount: a container the emulator starts cannot bind
mount a path that exists only inside the emulator container (keep data on named
volumes), and the socket is root on the host, so mount it only into an image you
trust.

## EKS needs the cpuset controller

k3s wants `cpuset`, and a rootless session does not delegate it to user units by
default: k3s exits with `failed to find cpuset cgroup (v2)` and the cluster stays
a control-plane record. Delegate the controllers once:

```ini
# /etc/systemd/system/user@.service.d/delegate.conf
[Service]
Delegate=cpu cpuset io memory pids
```

```bash
sudo systemctl daemon-reload
# log out and back in (or reboot) so user@$UID.service restarts
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers
```

After a fresh session the emulator container sees `cpuset` in its own
`cgroup.controllers`, and `CreateCluster` starts a k3s container that stays up.
That is as far as rootless Podman goes on this kind of host: the in-container
kubelet then needs `KubeletInUserNamespace`, a nested overlay snapshotter, and a
`kubepods` cgroup it can own, so no API server comes up and `kubectl` through the
returned kubeconfig is not expected to work. A rootful Docker daemon has none of
these constraints. What is and is not real in the record is on the
[Limits](../reference/limits.md#eks-on-rootless-podman) page.

[compat]: https://podman-desktop.io/docs/migrating-from-docker/managing-docker-compatibility
