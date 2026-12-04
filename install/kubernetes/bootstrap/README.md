# The first-setup Job

Creates Emuplane's own tables, against an emulator from [`../ministack/`](../ministack/).
The chart is [`charts/emuplane-bootstrap`](../../../charts/emuplane-bootstrap/).

Commands run from the directory shown.

| Directory | What it is |
| --- | --- |
| [`argo-cd/`](argo-cd/) | the Application (`emuplane-bootstrap`)<br>`kubectl apply -f` [`application.yaml`](argo-cd/application.yaml) |
| [`helm/`](helm/) | the values, for `helm install`<br>`helm repo add emuplane` [`https://mathewmusango.github.io/emuplane/charts`](https://mathewmusango.github.io/emuplane/charts)<br>`helm repo update`<br>`helm install emuplane-bootstrap emuplane/emuplane-bootstrap --namespace emuplane -f` [`values.yaml`](helm/values.yaml) |

`backendUrl` is the emulator's Service. The Job name carries a hash of its inputs, so a
new release re-runs it once; under Argo CD it is `sync-wave: "1"`, before the control.
With `networkPolicy.enabled`, egress is the emulator on 4566 plus DNS and ingress is
empty. The emulator must admit the control namespace's `role-bootstrap` pods —
[`../ministack/helm/values.yaml`](../ministack/helm/values.yaml) does.
