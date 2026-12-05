---
sidebar_position: 5
title: Helm values
---

Defaults for every published chart. Override with `-f values.yaml` or `--set`; the
authoritative list is `helm show values <chart>`. In the umbrella, `global` sets a default
for every component and a component key wins when set. `""` is omitted or derived.

<Tabs groupId="k8s-values-chart" defaultValue="emuplane">
  <TabItem value="emuplane" label="emuplane">

### global

| Value | Default |
| --- | --- |
| `backendUrl` | `""` — **required** |
| `clientUrl` | `""` → `http://emuplane-gateway:4571` |
| `consoleUrl` / `gatewayUrl` | `""` → derived from `exposure` |
| `appArmorProfile` | `""` (the field is omitted) |
| `store.account` / `store.region` | `111111111111` / `us-east-1` |
| `startupWaitSeconds` / `pollSeconds` | `60` / `10` |
| `timezone` | `Africa/Nairobi` (IANA) |
| `mail.host` | `""` (mail off) |
| `mail.port` / `mail.security` | `"587"` / `starttls` |
| `mail.user` / `mail.password` / `mail.from` | `""` |
| `mail.passwordSecret` / `mail.passwordKey` | `""` / `password` |
| `networkPolicy.enabled` | `false` |
| `networkPolicy.provider` | `default` (`default` or `cilium`) |
| `networkPolicy.policyTypes` | `[Ingress, Egress]` |
| `networkPolicy.ingress` | ports 4570 and 4571 |
| `networkPolicy.egress` | emulator 4566 + DNS |
| `networkPolicy.cilium.policyType` | `CiliumNetworkPolicy` |
| `networkPolicy.cilium.ingress` / `egress` | `[]` / `[]` |
| `microservices.enabled` | `false` (all-in-one); `true` = Microservice mode |
| `configMapName` / `secretName` | `""` → `<release>-config` / `<release>-secrets` |

### exposure

| Value | Default |
| --- | --- |
| `type` | `none` (`none` or `ingress`) |
| `className` | `""` |
| `consoleHost` / `gatewayHost` | `""` |
| `tls.enabled` / `tls.secretName` | `false` / `""` |

### emuplane (all-in-one)

| Value | Default |
| --- | --- |
| `backendUrl` | `""` → `global.backendUrl` |
| `appArmorProfile` | `""` |
| `image.repository` / `image.tag` | `ghcr.io/mathewmusango/emuplane` / `0.14.0` |
| `resources` | requests 100m/128Mi, limits 500m/256Mi |
| `serviceAccount.create` / `name` / `annotations` | `true` / `""` → release name / `{}` |
| `podDisruptionBudget.enabled` / `minAvailable` | `false` / `1` |
| `autoscaling.enabled` / `minReplicas` / `maxReplicas` | `false` / `1` / `3` |
| `autoscaling.targetCPUUtilizationPercentage` | `80` |
| `podAnnotations` | `{}` |

The umbrella also nests the `emuplane-web`, `emuplane-gateway` and `emuplane-bootstrap`
sections; their keys are the standalone charts on the other tabs.

  </TabItem>
  <TabItem value="emuplane-web" label="emuplane-web">

| Value | Default |
| --- | --- |
| `backendUrl` | `http://ministack.ministack.svc.cluster.local:4566` |
| `clientUrl` | `http://emuplane-gateway:4571` |
| `consoleUrl` / `gatewayUrl` | `http://localhost:4570` / `http://localhost:4571` |
| `store.account` / `store.region` | `111111111111` / `us-east-1` |
| `startupWaitSeconds` / `pollSeconds` | `60` / `10` |
| `timezone` | `Africa/Nairobi` |
| `mail.host` / `mail.port` / `mail.security` | `""` / `"587"` / `starttls` |
| `mail.user` / `mail.password` / `mail.from` | `""` |
| `mail.passwordSecret` / `mail.passwordKey` | `""` / `password` |
| `configMapName` / `secretName` | `""` → `<release>-config` / `<release>-secrets` |
| `podAnnotations` | `{}` |
| `appArmorProfile` | `""` |
| `image.repository` / `image.tag` | `ghcr.io/mathewmusango/emuplane` / `0.14.0-web` |
| `resources` | requests 100m/128Mi, limits 500m/256Mi |
| `serviceAccount.create` / `name` / `annotations` | `true` / `""` → release name / `{}` |
| `podDisruptionBudget.enabled` / `minAvailable` | `false` / `1` |
| `autoscaling.enabled` / `minReplicas` / `maxReplicas` | `false` / `1` / `3` |
| `autoscaling.targetCPUUtilizationPercentage` | `80` |
| `networkPolicy.enabled` / `provider` / `policyTypes` | `false` / `default` / `[Ingress, Egress]` |
| `networkPolicy.ingress` / `egress` | port 4570 / DNS |
| `networkPolicy.cilium.policyType` | `CiliumNetworkPolicy` |
| `networkPolicy.cilium.ingress` / `egress` | `[]` / `[]` |

  </TabItem>
  <TabItem value="emuplane-gateway" label="emuplane-gateway">

| Value | Default |
| --- | --- |
| `backendUrl` | `http://ministack.ministack.svc.cluster.local:4566` |
| `consoleUrl` / `gatewayUrl` | `http://localhost:4570` / `http://localhost:4571` |
| `store.account` / `store.region` | `111111111111` / `us-east-1` |
| `startupWaitSeconds` / `pollSeconds` | `60` / `10` |
| `timezone` | `Africa/Nairobi` |
| `mail.host` / `mail.port` / `mail.security` | `""` / `"587"` / `starttls` |
| `mail.user` / `mail.password` / `mail.from` | `""` |
| `mail.passwordSecret` / `mail.passwordKey` | `""` / `password` |
| `configMapName` / `secretName` | `""` → `<release>-config` / `<release>-secrets` |
| `podAnnotations` | `{}` |
| `appArmorProfile` | `""` |
| `image.repository` / `image.tag` | `ghcr.io/mathewmusango/emuplane` / `0.14.0-gateway` |
| `resources` | requests 50m/64Mi, limits 500m/256Mi |
| `serviceAccount.create` / `name` / `annotations` | `true` / `""` → release name / `{}` |
| `podDisruptionBudget.enabled` / `minAvailable` | `false` / `1` |
| `autoscaling.enabled` / `minReplicas` / `maxReplicas` | `false` / `1` / `3` |
| `autoscaling.targetCPUUtilizationPercentage` | `80` |
| `networkPolicy.enabled` / `provider` / `policyTypes` | `false` / `default` / `[Ingress, Egress]` |
| `networkPolicy.ingress` / `egress` | port 4571 / DNS |
| `networkPolicy.cilium.policyType` | `CiliumNetworkPolicy` |
| `networkPolicy.cilium.ingress` / `egress` | `[]` / `[]` |

  </TabItem>
  <TabItem value="emuplane-bootstrap" label="emuplane-bootstrap">

| Value | Default |
| --- | --- |
| `configMapName` | `""` → `<release>-config` |
| `backendUrl` | `http://ministack.ministack.svc.cluster.local:4566` |
| `store.account` / `store.region` | `111111111111` / `us-east-1` |
| `timezone` | `Africa/Nairobi` |
| `appArmorProfile` | `""` |
| `image.repository` / `tag` / `pullPolicy` | `ghcr.io/mathewmusango/emuplane` / `0.14.0-bootstrap` / `IfNotPresent` |
| `imagePullSecrets` | `[]` |
| `extraEnv` / `extraEnvFrom` | `[]` |
| `job.backoffLimit` / `job.ttlSecondsAfterFinished` | `10` / `""` |
| `resources` | requests 100m/128Mi, limits 500m/256Mi |
| `nodeSelector` / `tolerations` / `affinity` | `{}` / `[]` / `{}` |
| `priorityClassName` | `""` |
| `serviceAccount.create` / `name` / `annotations` | `true` / `""` → release name / `{}` |
| `networkPolicy.enabled` / `provider` / `policyTypes` | `false` / `default` / `[Ingress, Egress]` |
| `networkPolicy.ingress` / `egress` | `[]` / DNS |
| `networkPolicy.cilium.policyType` | `CiliumNetworkPolicy` |
| `networkPolicy.cilium.ingress` / `egress` | `[]` / `[]` |

  </TabItem>
  <TabItem value="ministack" label="ministack">

| Value | Default |
| --- | --- |
| `dind.enabled` | `false` |
| `dind.image.repository` / `tag` | `docker` / `27-dind` |
| `dind.storageDriver` | `""` (overlay2; use `vfs` on overlay-backed storage) |
| `dind.persistence.enabled` | `false` |
| `dind.persistence.size` / `storageClass` / `existingClaim` | `20Gi` / `""` / `""` |
| `dind.resources` | requests 100m/256Mi, limits 2/2Gi |
| `service.headless` | `true` |
| `service.annotations` | `{}` |
| `host` | `""` → `ministack.<namespace>.svc.cluster.local` |
| `timezone` | `Africa/Nairobi` |
| `terminationGracePeriodSeconds` | `30` |
| `namespace.create` | `false` |
| `namespace.name` | `""` → release namespace |
| `namespace.podSecurityEnforce` | `privileged` |
| `appArmorProfile` | `""` |
| `image.repository` / `tag` / `pullPolicy` | `docker.io/ministackorg/ministack` / `1.5.45-full` / `IfNotPresent` |
| `imagePullSecrets` | `[]` |
| `extraEnv` / `extraEnvFrom` | `[]` |
| `persistence.size` / `storageClass` / `existingClaim` | `2Gi` / `""` / `""` |
| `resources` | requests 200m/256Mi, limits 1/1Gi |
| `nodeSelector` / `tolerations` / `affinity` | `{}` / `[]` / `{}` |
| `priorityClassName` | `""` |
| `serviceAccount.create` / `name` / `annotations` | `true` / `""` → release name / `{}` |
| `podDisruptionBudget.enabled` / `minAvailable` | `false` / `1` |
| `networkPolicy.enabled` / `provider` / `policyTypes` | `false` / `default` / `[Ingress, Egress]` |
| `networkPolicy.ingress` / `egress` | `[]` / DNS |
| `networkPolicy.cilium.policyType` | `CiliumNetworkPolicy` |
| `networkPolicy.cilium.ingress` / `egress` | `[]` / `[]` |

  </TabItem>
</Tabs>
