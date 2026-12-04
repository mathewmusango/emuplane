# The console alone

The console in the control namespace, against the gateway from `../gateway/`
(and therefore the emulator from `../ministack/` and the store from
`../bootstrap/`).

| Directory | What it is |
| --- | --- |
| `argo-cd/` | the Application, for a cluster that runs Argo CD |
| `helm/` | the chart's values, for `helm install` |

```bash
# Argo CD
kubectl apply -f kubernetes/install/web/argo-cd/application.yaml

# Helm from a checkout
kubectl create namespace emuplane
helm install web kubernetes/helm/emuplane-web \
  --namespace emuplane \
  -f kubernetes/install/web/helm/values.yaml

# Helm from the published repository (the values file still comes from a checkout)
helm install web emuplane/emuplane-web \
  --namespace emuplane \
  -f kubernetes/install/web/helm/values.yaml
```

`clientUrl` is the gateway's Service, and the `wait-for-gateway` init holds the
pod until 4571 answers. With `networkPolicy.enabled`, egress is the gateway on
4571 plus DNS, and ingress accepts 4570 from any source: the exposure objects
live in the umbrella and their data plane is the client, so a `podSelector`-only
peer would cut the published console off. The chart creates `web-config`/
`web-secrets` unless `configMapName`/`secretName` name the shared pair.

The console reads the emulator through the gateway, so 4571 is its only
outbound peer. An image older than v0.14.0 reads the emulator directly for
`/readyz`: if the pod reports `degraded` with `endpoint: http://ministack:4566`,
add `backendUrl` (the emulator's address) and an egress peer on 4566 until you
are on the new image.

Installed alone the Service stays ClusterIP; reach it with
`kubectl -n emuplane port-forward svc/web 4570:4570` or your own route.
`consoleUrl`/`gatewayUrl` are the public addresses the UI shows and reset e-mails
link to; the chart defaults assume that port-forward, so set them to the route's
address when an Ingress or LoadBalancer fronts the Service. They cannot be empty:
the control refuses to start without both.
`appArmorProfile` is empty for a node without AppArmor; set `RuntimeDefault`
where AppArmor is enabled.

The gateway's own NetworkPolicy must admit the `emuplane` namespace's
`role-console` pods; `../gateway/helm/values.yaml` admits 4571 from any source,
which covers it.
