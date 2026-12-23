# ministack

[MiniStack](https://github.com/ministackorg/ministack), the AWS emulator Emuplane fronts, and
its persistent volume. The chart installs the emulator in its own namespace; the
[`emuplane`](https://artifacthub.io/packages/helm/emuplane/emuplane) control chart points at
it through `global.backend.host`.

The emulator runs `docker.io/ministackorg/ministack` at the tag the chart names (`ministack.image.tag`).
`ministack.dind.enabled=true` starts a privileged Docker daemon for the container-backed services
(ECS, EKS, RDS, DocumentDB, ElastiCache), so its namespace needs the `privileged` admission
level. `ministack.auth.enabled` (default `true`) is the emulator's own request
authentication, on because Emuplane's gateway fronts it. The `ministack.networkPolicy.ingress`
defaults admit the control's gateway, bootstrap and console pods in the same namespace, in
both the default and Cilium shapes; the gateway and bootstrap Job read the store directly,
while the console goes through the gateway. A split install adds the `namespaceSelector`.

## Exposure

`exposure.type` is `none` (the headless Service only), `loadBalancer`, `gateway` (a Gateway
API Gateway + HTTPRoute), or `ingress` (one Ingress, any controller). Each adds a reachable
`<release>-api` Service; `exposure.host` is the public host and `exposure.pathPrefix` (default
`/`) is the path it serves. `exposure.ingress.className`/`annotations` configure the Ingress;
`exposure.tls` terminates at the Gateway or names an Ingress Secret in the release namespace.

## Prerequisites

- A Kubernetes cluster, 1.30 or newer (`kubeVersion: ">=1.30.0-0"`)
- Helm 3
- A namespace that may run the `docker:dind` sidecar, when `ministack.dind.enabled=true`

## Usage

The chart is distributed as an [OCI Artifact](https://helm.sh/docs/topics/registries/) as
well as via a traditional [Helm repository](https://helm.sh/docs/topics/chart_repository/).

- OCI Artifact: `oci://ghcr.io/mathewmusango/charts/ministack`
- Helm Repository: `https://mathewmusango.github.io/emuplane/charts` with chart `ministack`

### Install

```console
helm install ministack oci://ghcr.io/mathewmusango/charts/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set ministack.namespace.create=true
```

Pin a version with `--version X.Y.Z`, or install from the Helm repository with
`helm repo add emuplane https://mathewmusango.github.io/emuplane/charts`.

`ministack.namespace.create=true` labels the namespace `privileged`; `--take-ownership`
adopts one that already exists.

## Configuration

Every value, with an example beside each empty one, is in
[`values.yaml`](https://github.com/mathewmusango/emuplane/blob/main/charts/ministack/values.yaml).
The reference is [Helm values](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes-values/).

## Uninstall

```console
helm uninstall ministack --namespace ministack
```

The StatefulSet's `data-ministack-0` PVC is retained; delete it (or the namespace) to
discard the store.

## Documentation

- [Running Kubernetes](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
- [Source code](https://github.com/mathewmusango/emuplane)
- [Upstream MiniStack](https://github.com/ministackorg/ministack)
- [Issues](https://github.com/mathewmusango/emuplane/issues)
