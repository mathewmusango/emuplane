# The console

The console (:4570) in the control namespace, against the gateway from
[`../gateway/`](../gateway/). The chart is
[`charts/emuplane-web`](../../../charts/emuplane-web/).

| Directory | What it is |
| --- | --- |
| [`argo-cd/`](argo-cd/) | the Application (`emuplane-web`) |
| [`helm/`](helm/) | the values, for `helm install` |

```bash
# Argo CD
kubectl apply -f install/kubernetes/web/argo-cd/application.yaml

# Helm from the published repository
helm install emuplane-web emuplane/emuplane-web \
  --namespace emuplane \
  -f install/kubernetes/web/helm/values.yaml
```

`clientUrl` is the gateway's Service (`http://emuplane-gateway:4571`), and the
`wait-for-gateway` init holds the pod until 4571 answers. `backendUrl` is for display; an
image older than v0.14.0 also reads it for `/readyz`. It is a plain ClusterIP, so reach it
with `kubectl -n emuplane port-forward svc/emuplane-web 4570:4570` or your own Ingress, and
set `consoleUrl`/`gatewayUrl` to what clients use. With `networkPolicy.enabled`, egress is
the gateway on 4571 plus DNS and ingress accepts 4570 from the exposure data plane.
