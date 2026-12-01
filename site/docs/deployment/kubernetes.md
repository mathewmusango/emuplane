---
sidebar_position: 4
title: Running Kubernetes
---

The four role images run as four workloads: the emulator, its first-setup Job, the
gateway and the console. The repository carries plain manifests, a Kustomize base and
overlay, a Helm chart and an Argo CD Application, so the same objects work with
`kubectl`, `helm` or a GitOps controller.

```mermaid
flowchart TD
  browser["browser"] --> web["web :4570"]
  client["aws cli · terraform"] --> gateway["gateway :4571"]
  web -- "store + data" --> gateway
  gateway --> ministack["ministack :4566"]
  bootstrap["bootstrap Job"] --> ministack
```

The console's own calls, the store included, go through the gateway; the gateway talks
to the emulator it fronts. That is the same routing the role compose file uses.

## Layout

| Folder | What it is |
| --- | --- |
| `kubernetes/manifest/` | plain YAML, applied with `kubectl apply -f kubernetes/manifest/` |
| `kubernetes/kustomize/` | a base over the manifests and a `local` overlay |
| `kubernetes/helm/emuplane/` | the chart: images, URLs, mail and resources |
| `kubernetes/argo-cd/` | the Argo CD Application |

## Applying it

```bash
kubectl apply -f kubernetes/manifest/
helm install emuplane kubernetes/helm/emuplane
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/local | kubectl apply -f -
```

The images start at the first release that publishes them (the four-image release), and
every file here pins that release. Set `EP_CONSOLE_URL` and `EP_GATEWAY_URL` to the
addresses a Gateway or Ingress publishes — the defaults say `localhost` — and fill the
mail settings in the Secret to send reset links.

## Ordering

The `bootstrap` Job creates the control's own DynamoDB tables. Under Argo CD it carries
`sync-wave: "-1"` and runs before the Deployments; elsewhere the gateway and the console
keep restarting until the Job completes, then start cleanly. Re-run it with
`kubectl -n emuplane delete job bootstrap` and apply again. With Argo CD, apply
`argo-cd/application.yaml` to the cluster that runs it and point `destination` at your
target cluster.

## What does not work

The emulator starts sibling containers for ECS, EKS, DocumentDB, RDS and the RDS Data
API by talking to a Docker API. A pod has no such socket, so those five services do not
start containers on Kubernetes; everything else is a record. This is the same limitation
listed in [Limits](../reference/limits.md), and why the lab runs them on a VM with the
Podman socket mounted.

## Private overrides

Every file here is generic, so another user can import it. A cluster-specific override —
a destination, a host, a secret — goes in a gitignored file: a `*.local.yaml` or
`*.lab.yaml` beside the manifests, a `lab/` overlay under `kubernetes/kustomize/overlays/`,
a `values.local.yaml` in a chart, or an `application.local.yaml` beside the Argo CD
Application.
