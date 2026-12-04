# The gateway

The gateway (:4571) in the control namespace, against an emulator from
[`../ministack/`](../ministack/) provisioned by [`../bootstrap/`](../bootstrap/). The
chart is [`charts/emuplane-gateway`](../../../charts/emuplane-gateway/).

Commands run from the directory shown.

| Directory | What it is |
| --- | --- |
| [`argo-cd/`](argo-cd/) | the Application (`emuplane-gateway`)<br>`kubectl apply -f` [`application.yaml`](argo-cd/application.yaml) |
| [`helm/`](helm/) | the values, for `helm install`<br>`helm repo add emuplane` [`https://mathewmusango.github.io/emuplane/charts`](https://mathewmusango.github.io/emuplane/charts)<br>`helm repo update`<br>`helm install emuplane-gateway emuplane/emuplane-gateway --namespace emuplane -f` [`values.yaml`](helm/values.yaml) |

`backendUrl` is the emulator's Service; the console's `clientUrl` points at this chart's
Service. It is a plain ClusterIP, so reach it with
`kubectl -n emuplane port-forward svc/emuplane-gateway 4571:4571` or your own Ingress;
`consoleUrl`/`gatewayUrl` must name what clients use (the defaults assume the
port-forward). With `networkPolicy.enabled`, egress is the emulator on 4566 plus DNS, and
ingress accepts 4571 from the exposure data plane. `mail.passwordSecret` /
`mail.passwordKey` keep `EP_MAIL_PASSWORD` in your own Secret — rotate it with Reloader
through `podAnnotations`, since that object has no checksum.
