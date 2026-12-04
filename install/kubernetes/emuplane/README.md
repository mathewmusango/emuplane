# The control plane

The console, control API, gateway and first-setup Job. The emulator is its own release
([`../ministack/`](../ministack/)); the chart is
[`charts/emuplane`](../../../charts/emuplane/).

| Directory | What it is |
| --- | --- |
| [`argo-cd/`](argo-cd/) | the Application (`emuplane`, `baseline`) |
| [`helm/`](helm/) | the values, for `helm install` |

```bash
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts

# Argo CD
kubectl apply -f install/kubernetes/emuplane/argo-cd/application.yaml

# Helm (the values from this repository)
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace \
  -f install/kubernetes/emuplane/helm/values.yaml
```

The values set `global.microservices.enabled: true` (the role images; `false` renders the
all-in-one image) and `global.backendUrl`. The chart refuses to render without the
address. Both releases in one namespace use `http://ministack:4566`. `appArmorProfile: ""`
omits the field, which a `baseline` namespace and an AppArmor-less node both accept.
