---
sidebar_position: 6
title: Hardening
---

Both charts ship a hardened baseline; this page records what is on by default, what is opt-in, and the deviations that are deliberate. Every value is listed on [Helm values](kubernetes-values.md).

## On by default

The control chart (`emuplane`) renders:

- Pod context `runAsNonRoot: true`, `runAsUser`/`runAsGroup: 10001`, `seccompProfile: RuntimeDefault`.
- Container context `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, `capabilities.drop: [ALL]`.
- `automountServiceAccountToken: false` on every workload; the tokens Job is the one that needs a token and has its own minimal Role.
- Startup, readiness and liveness probes on the console, the gateway and the emulator.
- The standard `app.kubernetes.io/*` labels plus the role labels the NetworkPolicies select on.

The emulator chart (`ministack`) renders a pod `seccompProfile: RuntimeDefault`, the same `app.kubernetes.io/*` labels, `automountServiceAccountToken: false`, `enableServiceLinks: false` (the `gateway` Service would otherwise inject `GATEWAY_PORT`), and a `Retain` PV/PVC retention policy. Its dind sidecar is intentionally `privileged`.

## Opt-in

| Value | Default | Effect |
| --- | --- | --- |
| `global.appArmorProfile` / `ministack.appArmorProfile` | `RuntimeDefault` / `""` | Omitted when empty; a node without AppArmor rejects `RuntimeDefault`. |
| `global.hostUsers` | `false` | `hostUsers: false` on control pods; `ministack.hostUsers` is `true` (dind cannot run in a user namespace). |
| `podDisruptionBudget.enabled` | `false` | PDB per workload (`minAvailable`/`maxUnavailable`). |
| `global.autoscaling.enabled` / `global.autoscaling.provider` | `false` / `hpa` | HPA or KEDA ScaledObject for the `web` and `gateway` microservice workloads only; the monolith has no HPA. Per-workload overrides live under `web.autoscaling` / `gateway.autoscaling`. See [Autoscaling](kubernetes-autoscaling.md). |
| `topologySpreadConstraints` | `[]` | Spread across zones or nodes. |
| `nodeSelector`, `tolerations`, `affinity` | Linux node selector / empty | Placement escape hatches. |
| `image.digest` | `""` | Pins `repository@sha256:...` and renders the tag as a trailing comment. A rebuilt tag does not roll the workload until the digest changes. |
| `podSecurityContext` / `containerSecurityContext` | `{}` | Merged over the chart's defaults per workload. The emulator chart exposes `ministack.podSecurityContext` / `ministack.containerSecurityContext` for a rootless image or a read-only root. |
| `global.networkPolicy.enabled` / `ministack.networkPolicy.enabled` | `false` | Default-deny per workload; see [Cilium in production](cilium-production.md). |

## Deliberate deviations

- **The emulator image runs as root.** Upstream MiniStack creates a `ministack` user but starts without a `USER` instruction, so the chart does not set `runAsNonRoot`. Use `ministack.containerSecurityContext` with a rootless image; the chart mounts an emptyDir at `/tmp` and sets `PYTHONDONTWRITEBYTECODE=1` so a read-only root can be opted into.
- **dind is privileged.** It is the nested Docker daemon behind the container-backed emulated services, so the emulator belongs in its own namespace with `pod-security.kubernetes.io/enforce=privileged`; the control plane stays at `baseline`.
- **No backup schedule lives in the charts.** The emulator's whole store is its PVC; back that volume up with the platform's backup tooling and keep the `Retain` policy so deleting the claim does not delete the data.
- **Cluster admission policy is the operator's.** The charts ship a `values.schema.json` and the pull request runs `kubeconform` over every rendered shape; Kyverno or another admission policy belongs in the cluster, not in the product chart.

## Updating a pinned image

The version tags are release artifacts: a rebuild ships a new release, never a repushed tag. The release's `IMAGE-DIGEST` asset lists what each published tag resolves to. To move a digest pin, change `image.digest` in Git (the tag comment follows); the pod template changes and the rollout happens normally. `latest` is the only movable tag and is not meant for a pin. Upstream images (MiniStack, dind, Dockerfile base images) follow their own update path, with Dependabot or a release digest change proposing the new digest.
