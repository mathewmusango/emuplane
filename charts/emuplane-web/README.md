# emuplane-web

The [Emuplane](https://mathewmusango.github.io/emuplane/) console on `:4570`, served from the
same image as the control plane.

The umbrella [`emuplane`](https://artifacthub.io/packages/helm/emuplane/emuplane) chart runs
it with `global.microservices.enabled=true`. Install this chart separately when the control
plane is split across releases.

## Prerequisites

- A Kubernetes cluster
- Helm 3
- The gateway reachable from the console's namespace

## Usage

The chart is distributed as an [OCI Artifact](https://helm.sh/docs/topics/registries/) as
well as via a traditional [Helm repository](https://helm.sh/docs/topics/chart_repository/).

- OCI Artifact: `oci://ghcr.io/mathewmusango/charts/emuplane-web`
- Helm Repository: `https://mathewmusango.github.io/emuplane/charts` with chart `emuplane-web`

### Install

```console
helm install emuplane-web oci://ghcr.io/mathewmusango/charts/emuplane-web \
  --namespace emuplane \
  --set clientUrl=http://emuplane-gateway:4571
```

Pin a version with `--version X.Y.Z`, or install from the Helm repository with
`helm repo add emuplane https://mathewmusango.github.io/emuplane/charts`.

`clientUrl` is the gateway the console calls.

## Configuration

Every value, with an example beside each empty one, is in
[`values.yaml`](https://github.com/mathewmusango/emuplane/blob/main/charts/emuplane-web/values.yaml).
The reference is [Helm values](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes-values/).

## Documentation

- [Running Kubernetes](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
- [Source code](https://github.com/mathewmusango/emuplane)
- [Issues](https://github.com/mathewmusango/emuplane/issues)
