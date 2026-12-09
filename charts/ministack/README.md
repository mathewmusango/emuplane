# ministack

[MiniStack](https://github.com/ministackorg/ministack), the AWS emulator Emuplane fronts, and
its persistent volume. The chart installs the emulator in its own namespace; the
[`emuplane`](https://artifacthub.io/packages/helm/emuplane/emuplane) control chart points at
it through `global.backend.host`.

`dind.enabled=true` starts a privileged Docker daemon for the container-backed services
(ECS, EKS, RDS, DocumentDB, ElastiCache), so its namespace needs the `privileged` admission
level.

## Prerequisites

- A Kubernetes cluster
- Helm 3
- A namespace that may run the `docker:dind` sidecar, when `dind.enabled=true`

## Usage

The chart is distributed as an [OCI Artifact](https://helm.sh/docs/topics/registries/) as
well as via a traditional [Helm repository](https://helm.sh/docs/topics/chart_repository/).

- OCI Artifact: `oci://ghcr.io/mathewmusango/charts/ministack`
- Helm Repository: `https://mathewmusango.github.io/emuplane/charts` with chart `ministack`

### Install

```console
helm install ministack oci://ghcr.io/mathewmusango/charts/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set namespace.create=true \
  --set persistence.enabled=true
```

Pin a version with `--version X.Y.Z`, or install from the Helm repository with
`helm repo add emuplane https://mathewmusango.github.io/emuplane/charts`.

`namespace.create=true` labels the namespace `privileged`; `--take-ownership` adopts one that
already exists.

## Configuration

Every value, with an example beside each empty one, is in
[`values.yaml`](https://github.com/mathewmusango/emuplane/blob/main/charts/ministack/values.yaml).
The reference is [Helm values](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes-values/).

## Documentation

- [Running Kubernetes](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
- [Source code](https://github.com/mathewmusango/emuplane)
- [Upstream MiniStack](https://github.com/ministackorg/ministack)
- [Issues](https://github.com/mathewmusango/emuplane/issues)
