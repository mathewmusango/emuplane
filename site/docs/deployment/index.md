---
title: Deployment
sidebar_position: 0
---

How Emuplane runs in production: the containers, the compose files, the endpoints it
publishes, and how to move between releases without losing the emulator's data.

| Page | What it answers |
| --- | --- |
| [Running Docker](docker.md) | the all-in-one and the role compose files, the environment they read, and the socket that lets the emulator start containers |
| [Running Podman](podman.md) | the same on a rootless host: the user socket, the SELinux label, and the cgroup delegation EKS needs |
| [Running Kubernetes](kubernetes.md) | the four role images as four workloads: manifests, Kustomize, Helm and the Argo CD ApplicationSet for the lab's workload cluster |
| [Upgrading](upgrading.md) | moving a running instance to a new tag, and what a release changed |
