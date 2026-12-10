---
sidebar_position: 2
title: Running Docker
---

<Tabs groupId="installation-shape" defaultValue="full">
  <TabItem value="full" label="One image">

The console and the gateway run in one process, on one port: the console and the
control API under `/console` and `/api`, the emulator on `/`.

```bash
cp .env.all.example .env.all
docker compose --env-file .env.all -f docker-compose.all.yml up -d
```

The first-setup job runs once, before the console serves: it creates the emulator's
store tables and is idempotent, so a restart does not repeat it. The console then answers
on `127.0.0.1:4570/console` and the gateway on `127.0.0.1:4570`. Stop it with
`docker compose --env-file .env.all -f docker-compose.all.yml down`; the named volumes
keep the emulator's data.

This is the default shape on Docker and Podman. The split-role images remain for the
Helm charts; there is no compose file that runs them.

  </TabItem>
</Tabs>

## Authentication

With `EP_GATEWAY_AUTH=on` (the compose default), the gateway verifies every SigV4
signature it receives and the control signs with a per-account key instead of the root
marker; an IAM user's request is forwarded untouched so the emulator still enforces its
policies. Set `EP_GATEWAY_AUTH=off` only for a bare, trusted install.

Start the emulator with `AUTH=true`. The control checks it: a `ListBuckets` signed with
an unknown access key that the emulator answers makes the control refuse to start, rather
than serve as the front door to an emulator that enforces nothing. `EP_REQUIRE_AUTH=0` is
the explicit override.

## Services that start containers (optional)

Five things need the Docker API, because they run a sibling container rather than
a record:

| Service | The container |
| --- | --- |
| ECS | the task |
| EKS | the k3s node |
| DocumentDB | the `documentdb-local` cluster container |
| RDS | the database instance |
| RDS Data API | the same database, for `BatchExecuteStatement` and the three transaction calls |

Everything else works without this step. `docker-compose.socket.yml` is the
all-in-one file plus that one mount, so it brings the whole stack up with the
socket:

```bash
docker compose --env-file .env.all -f docker-compose.socket.yml up -d
```

It mounts the runtime's socket at `/var/run/docker.sock` inside the emulator. On Docker that is where it already lives, so nothing else is needed —
and because it is the Docker client's default path, **no `DOCKER_HOST` is set**.
If your daemon listens somewhere else, name it:
`DOCKER_SOCKET=/run/docker.sock docker compose …`.

The daemon the emulator reaches is the host's, so it creates containers beside
the emulator rather than inside it. That has two consequences:

- **A bind mount into such a container must name a host path.** A path that exists
  only inside the emulator container fails. Keep data on named volumes; this is
  the same boundary [`act` documents][act-2393].
- **The socket is root on the host.** Mount it only into an image you trust, and
  not on a multi-user box.

EKS needs nothing extra on a rootful Docker daemon: the cpuset controller,
`/dev/kmsg` and the cgroups k3s's kubelet manages are already there. A rootless
Podman session is the harder case — see [Running Podman](podman.md).

[act-2393]: https://github.com/nektos/act/issues/2393
