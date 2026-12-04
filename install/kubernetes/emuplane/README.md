# The control plane

The console, control API, gateway and first-setup Job. The emulator is its own release
([`../ministack/`](../ministack/)); the chart is
[`charts/emuplane`](../../../charts/emuplane/).

Commands run from the directory shown.

| Directory | What it is |
| --- | --- |
| [`argo-cd/`](argo-cd/) | the Application (`emuplane`, `baseline`)<br>`kubectl apply -f` [`application.yaml`](argo-cd/application.yaml) |
| [`helm/`](helm/) | the values, for `helm install`<br>`helm repo add emuplane` [`https://mathewmusango.github.io/emuplane/charts`](https://mathewmusango.github.io/emuplane/charts)<br>`helm repo update`<br>`helm install emuplane emuplane/emuplane --namespace emuplane --create-namespace -f` [`values.yaml`](helm/values.yaml) |

The values set `global.microservices.enabled: true` (the role images; `false` renders the
all-in-one image) and `global.backendUrl`. The chart refuses to render without the
address. Both releases in one namespace use `http://ministack:4566`. `appArmorProfile: ""`
omits the field, which a `baseline` namespace and an AppArmor-less node both accept.
