---
title: Deployment
sidebar_position: 0
---

How Emuplane is deployed: the containers, the compose files, the endpoints it
publishes, and how to move between releases without losing the emulator's data.

## Install it

Pick the shape — one image, or the role images — and then the runtime. The two tab
rows stay in step: the runtime you choose follows you when you switch shape.

<InstallationMatrix />

The pages below go deeper on each runtime.

| Page | What it answers |
| --- | --- |
| [Running Docker](docker.md) | the all-in-one and the role compose files, the environment they read, and the socket that lets the emulator start containers |
| [Running Podman](podman.md) | the same on a rootless host, the role services included: the user socket, the SELinux label, and the cgroup delegation EKS needs |
| [Running Kubernetes](kubernetes.md) | the role images as separate workloads — MiniStack, the first-setup Job, the gateway and the console — with plain manifests, Kustomize, Helm (including the published chart repository) and one Argo CD ApplicationSet that renders the control plane and the emulator in its own namespace |
| [Upgrading](upgrading.md) | moving a running instance to a new tag, and what a release changed |
