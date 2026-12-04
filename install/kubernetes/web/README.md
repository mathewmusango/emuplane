# The console

The console (:4570) in the control namespace, against the gateway from
[`../gateway/`](../gateway/). The chart is
[`charts/emuplane-web`](../../../charts/emuplane-web/).

Commands run from the directory shown.

| Directory | What it is |
| --- | --- |
| [`argo-cd/`](argo-cd/) | the Application (`emuplane-web`)<br>`kubectl apply -f` [`application.yaml`](argo-cd/application.yaml) |
| [`helm/`](helm/) | the values, for `helm install`<br>`helm repo add emuplane` [`https://mathewmusango.github.io/emuplane/charts`](https://mathewmusango.github.io/emuplane/charts)<br>`helm repo update`<br>`helm install emuplane-web emuplane/emuplane-web --namespace emuplane -f` [`values.yaml`](helm/values.yaml) |

`clientUrl` is the gateway's Service (`http://emuplane-gateway:4571`), and the
`wait-for-gateway` init holds the pod until 4571 answers. `backendUrl` is for display; an
image older than v0.14.0 also reads it for `/readyz`. It is a plain ClusterIP, so reach it
with `kubectl -n emuplane port-forward svc/emuplane-web 4570:4570` or your own Ingress, and
set `consoleUrl`/`gatewayUrl` to what clients use. With `networkPolicy.enabled`, egress is
the gateway on 4571 plus DNS and ingress accepts 4570 from the exposure data plane.
