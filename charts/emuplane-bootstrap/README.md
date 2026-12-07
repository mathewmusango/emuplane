# emuplane-bootstrap

The first-setup Job that creates [Emuplane](https://mathewmusango.github.io/emuplane/)'s own
tables in the emulator's DynamoDB. Its name carries a hash of its inputs, so a new release
creates a new Job and runs it once; unchanged values keep the existing one.

The umbrella [`emuplane`](https://artifacthub.io/packages/helm/emuplane/emuplane) chart
installs it for you. Install this chart separately only when the control plane runs outside
that release.

## Prerequisites

- A Kubernetes cluster
- Helm 3
- The emulator reachable from the Job's namespace

## Usage

The chart is distributed as an [OCI Artifact](https://helm.sh/docs/topics/registries/) as
well as via a traditional [Helm repository](https://helm.sh/docs/topics/chart_repository/).

- OCI Artifact: `oci://ghcr.io/mathewmusango/charts/emuplane-bootstrap`
- Helm Repository: `https://mathewmusango.github.io/emuplane/charts` with chart `emuplane-bootstrap`

### Install

```console
helm install emuplane-bootstrap oci://ghcr.io/mathewmusango/charts/emuplane-bootstrap \
  --namespace emuplane \
  --set backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

Pin a version with `--version X.Y.Z`, or install from the Helm repository with
`helm repo add emuplane https://mathewmusango.github.io/emuplane/charts`.

## Configuration

Every value, with an example beside each empty one, is in
[`values.yaml`](https://github.com/mathewmusango/emuplane/blob/main/charts/emuplane-bootstrap/values.yaml).
The reference is [Helm values](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes-values/).

## Documentation

- [Running Kubernetes](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
- [Source code](https://github.com/mathewmusango/emuplane)
- [Issues](https://github.com/mathewmusango/emuplane/issues)
