# emuplane

[Emuplane](https://mathewmusango.github.io/emuplane/) is a console, control API and gateway
in front of an AWS-compatible emulator — [MiniStack](https://github.com/ministackorg/ministack)
today. This chart installs the control plane: the shared ConfigMap and Secret, the
all-in-one Deployment (console, gateway and control API in one process), and the bootstrap
Job that creates Emuplane's own tables.

The emulator is the separate
[`ministack`](https://artifacthub.io/packages/helm/emuplane/ministack) chart. A Helm release
lives in one namespace, and the emulator's `docker:dind` sidecar needs `privileged`, so the
default is two releases.

## Prerequisites

- A Kubernetes cluster
- Helm 3
- The emulator reachable from the control namespace

## Usage

The chart is distributed as an [OCI Artifact](https://helm.sh/docs/topics/registries/) as
well as via a traditional [Helm repository](https://helm.sh/docs/topics/chart_repository/).

- OCI Artifact: `oci://ghcr.io/mathewmusango/charts/emuplane`
- Helm Repository: `https://mathewmusango.github.io/emuplane/charts` with chart `emuplane`

### Install

```console
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

Pin a version with `--version X.Y.Z`, or install from the Helm repository with
`helm repo add emuplane https://mathewmusango.github.io/emuplane/charts`.

`global.backendUrl` is required; the chart has no emulator of its own.

### Microservices mode

The default is one image. Set `global.microservices.enabled=true` to run the gateway
(`emuplane-gateway`) and the console (`emuplane-web`) as separate Deployments:

```console
helm install emuplane oci://ghcr.io/mathewmusango/charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true \
  --set global.backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

### Dependencies

This chart installs the dependent charts below. The bootstrap Job always runs; the gateway
and the console are switched by `global.microservices.enabled`.

- [`emuplane-bootstrap`](https://artifacthub.io/packages/helm/emuplane/emuplane-bootstrap) — always
- [`emuplane-gateway`](https://artifacthub.io/packages/helm/emuplane/emuplane-gateway) — microservices mode
- [`emuplane-web`](https://artifacthub.io/packages/helm/emuplane/emuplane-web) — microservices mode

## Configuration

Every value, with an example beside each empty one, is in
[`values.yaml`](https://github.com/mathewmusango/emuplane/blob/main/charts/emuplane/values.yaml).
The reference is [Helm values](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes-values/).

## Uninstall

```console
helm uninstall emuplane --namespace emuplane
```

The emulator's data lives in its own release and is not removed here.

## Documentation

- [Running Kubernetes](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
- [Source code](https://github.com/mathewmusango/emuplane)
- [Issues](https://github.com/mathewmusango/emuplane/issues)
