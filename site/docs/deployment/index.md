---
title: Deployment
sidebar_position: 0
---

How Emuplane is deployed: the containers, the compose files, the endpoints it
publishes, and how to move between releases without losing the emulator's data.

## Install it

Emuplane runs in two shapes — the all-in-one image, or Microservice mode (one image per
role). Pick a runtime:

| Runtime | Page |
| --- | --- |
| Docker | [Running Docker](docker.md) — the compose files and the socket that lets the emulator start containers |
| Podman | [Running Podman](podman.md) — the same on a rootless host, the user socket and the cgroup delegation EKS needs |
| Kubernetes | [Running Kubernetes](kubernetes.md) — Helm and Argo CD, the role workloads, and the emulator in its own namespace |

Then [Upgrading](upgrading.md) for moving a running instance to a new tag.
