# emuplane-gateway

The [Emuplane](https://mathewmusango.github.io/emuplane/) gateway on `:4571`, the endpoint
clients sign against. It authenticates control keys, forwards issued keys untouched so
MiniStack still enforces their policies, and needs no emulator-side configuration.

The umbrella [`emuplane`](https://artifacthub.io/packages/helm/emuplane/emuplane) chart runs
it with `global.microservices.enabled=true`. Install this chart separately when the control
plane is split across releases.

## Prerequisites

- A Kubernetes cluster
- Helm 3
- The emulator reachable from the gateway's namespace

## Usage

The chart is distributed via a traditional
[Helm repository](https://helm.sh/docs/topics/chart_repository/).

- Helm Repository: `https://mathewmusango.github.io/emuplane/charts` with chart `emuplane-gateway`

### Install

```console
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm repo update

helm install emuplane-gateway emuplane/emuplane-gateway \
  --namespace emuplane \
  --set backendUrl=http://ministack.ministack.svc.cluster.local:4566
```

## Configuration

Every value, with an example beside each empty one, is in
[`values.yaml`](https://github.com/mathewmusango/emuplane/blob/main/charts/emuplane-gateway/values.yaml).
The reference is [Helm values](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes-values/).

## Documentation

- [Running Kubernetes](https://mathewmusango.github.io/emuplane/docs/deployment/kubernetes/)
- [Source code](https://github.com/mathewmusango/emuplane)
- [Issues](https://github.com/mathewmusango/emuplane/issues)
