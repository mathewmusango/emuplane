# Podman

The same root compose files run under `podman-compose`, with the emulator's host
socket pointing at Podman's user socket instead of Docker's:

```bash
export DOCKER_SOCKET="$XDG_RUNTIME_DIR/podman/podman.sock"
podman-compose --env-file .env.all -f docker-compose.all.yml up -d
```

Rootless podman needs the cgroup delegation for an emulated EKS cluster
(`Delegate=cpu cpuset io memory pids` on `user@.service`); see the Podman page in
the docs. MiniStack on its own is `../ministack/podman/compose.yaml`.
