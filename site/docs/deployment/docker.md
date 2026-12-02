---
sidebar_position: 2
title: Running Docker
---

```bash
cp .env.all.example .env.all
docker compose --env-file .env.all -f docker-compose.all.yml up -d
```

The console answers on `127.0.0.1:4570`, the gateway on `127.0.0.1:4571`.
With `EP_GATEWAY_AUTH=on`, the gateway verifies every SigV4 signature it receives and the
control signs with a per-account key instead of the root marker; an IAM user's request is
forwarded untouched so the emulator still enforces its policies. It is off in this release
while the images move together.
`docker compose down` stops it; the named volumes keep the emulator's data.

## The roles as separate services

The all-in-one image runs the console and the gateway in one process. The release also
publishes one image per role, and `docker-compose.roles.yml` runs the parts as four
services — the emulator, its first-setup job, the gateway on `4571` and the console on
`4570` — the shape a Kubernetes deployment uses:

```bash
docker compose -f docker-compose.roles.yml up -d
```

Each role image carries its role in the command (`--role gateway`, `--role web`), the
same switch `EP_ROLE` sets. The console's own calls, the store included, go through the
gateway; the gateway talks to the emulator it fronts. It reads the same environment as
`.env.all.example` and runs on its defaults without one. More moving parts means more
hops, so use the all-in-one unless you are splitting the roles on purpose.

Start the emulator with `AUTH=true`. The control checks it: a `ListBuckets` signed with an
unknown access key that the emulator answers stops the gateway with a message, so the deployment cannot end up with
an open front door behind a closed one. `EP_REQUIRE_AUTH=0` is the explicit override.

## Services that start containers (optional)

Five things need the Docker API, because they run a sibling container rather than
a record:

| Service | The container |
| --- | --- |
| ECS | the task |
| EKS | the k3s node |
| DocumentDB | MongoDB |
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
