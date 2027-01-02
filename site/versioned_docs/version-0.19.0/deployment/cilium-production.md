---
sidebar_position: 9
title: Cilium in production
---

Cilium is the reference CNI for both charts: `provider: cilium` renders `CiliumNetworkPolicy` (or `CiliumClusterwideNetworkPolicy` with `cilium.policyType`) instead of `networking.k8s.io/v1` NetworkPolicy. The default provider stays the portable choice for other CNIs.

## What the policies do

- `networkPolicy.enabled: true` installs one policy per workload with a default-deny posture in both directions; a direction with no rule is denied.
- The baseline allows DNS only, as an **L7 DNS rule** (`toPorts.rules.dns.matchPattern: "*"`). Cilium's proxy sees the query and fills the FQDN cache; a bare port-53 rule lets the query through and drops any `toFQDNs` peer.
- Selectors use Cilium's `k8s:` label form. The control chart names no peer for the emulator; an in-cluster emulator is admitted by an operator rule such as `k8s:io.kubernetes.pod.namespace` in `gateway.networkPolicy.cilium.egress` and `bootstrap.networkPolicy.cilium.egress`, and the emulator's own ingress policy must admit the gateway and bootstrap pods.
- The tokens Job writes the two Secrets through the Kubernetes API. A namespace-wide default-deny must still allow it egress to the API server: `toEntities: [kube-apiserver]`.
- When `global.mail.host` is set, the console policy opens that relay on `global.mail.port` automatically with a `toFQDNs` rule (deduplicated against an operator-supplied rule).

## The dind registry preset

With `ministack.dind.enabled: true` and `provider: cilium`, the emulator chart appends a `toFQDNs` egress rule on 443 for the default registries (`registry-1.docker.io`, `auth.docker.io`, `production.cloudflare.docker.com`, `public.ecr.aws`, `ghcr.io`, `pkg-containers.githubusercontent.com`, `quay.io`, `registry.k8s.io`). Extend `ministack.dind.registryFQDNs` for an ECR host or a private registry; entries already supplied in `networkPolicy.cilium.egress` are not duplicated. The L7 DNS rule above is what fills the cache the preset matches against.

Under `provider: default` a hostname rule cannot match, so a dind install adds a plain port-443 egress rule instead; the shipped emulator install values show that shape.

## Example values

```yaml
global:
  networkPolicy:
    enabled: true
    provider: cilium

ministack:
  networkPolicy:
    enabled: true
    provider: cilium
  dind:
    enabled: true
    registryFQDNs:
      - registry-1.docker.io
      - ghcr.io
      - 123456789012.dkr.ecr.eu-west-1.amazonaws.com
```

## Verify it

- `kubectl get ciliumnetworkpolicy -A` and `cilium-dbg fqdn cache list` (an empty cache beside a `toFQDNs` rule means the DNS rule is not L7).
- `cilium-dbg status` reports `Encryption: Wireguard` when Cilium transparent encryption is enabled; NetworkPolicy is segmentation, not encryption.

## Gateway API and TLS

`exposure.type: gateway` uses Cilium's Gateway implementation (`exposure.gateway.className: cilium`). With an empty `exposure.tls.secretNamespace`, the TLS Secret defaults to `cilium-secrets` (the release namespace for other exposure types). Cilium copies the source Secret into an internal sync secret; after updating the source Secret, delete the `cilium-sync-secret-*` copy so Envoy reloads the certificate.
