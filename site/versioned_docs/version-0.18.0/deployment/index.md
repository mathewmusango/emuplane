---
title: Deployment
sidebar_position: 0
---

How Emuplane is deployed: the containers, the compose files, the endpoints it
publishes, and how to move between releases without losing the emulator's data.

## Install it

Emuplane runs as one image or as one image per role, depending on the runtime: Docker and
Podman offer both, Kubernetes always runs the three control workloads (the console, the
gateway and the bootstrap Job). Pick a runtime:

| Runtime | Page |
| --- | --- |
| Docker | [Running Docker](docker.md) — the compose files and the socket that lets the emulator start containers |
| Podman | [Running Podman](podman.md) — the same on a rootless host, the user socket and the cgroup delegation EKS needs |
| Kubernetes | [Running Kubernetes](kubernetes.md) — Helm and Argo CD, the three control workloads, and the emulator in its own namespace |

Then [Upgrading](upgrading.md) for moving a running instance to a new tag.
