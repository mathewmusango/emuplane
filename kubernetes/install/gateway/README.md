# The gateway alone

The gateway in the control namespace, against an emulator installed from
`../ministack/` and provisioned by `../bootstrap/`.

| Directory | What it is |
| --- | --- |
| `argo-cd/` | the Application, for a cluster that runs Argo CD |
| `helm/` | the chart's values, for `helm install` |

```bash
# Argo CD
kubectl apply -f kubernetes/install/gateway/argo-cd/application.yaml

# Helm from a checkout
kubectl create namespace emuplane
helm install gateway kubernetes/helm/emuplane-gateway \
  --namespace emuplane \
  -f kubernetes/install/gateway/helm/values.yaml

# Helm from the published repository (the values file still comes from a checkout)
helm install gateway emuplane/emuplane-gateway \
  --namespace emuplane \
  -f kubernetes/install/gateway/helm/values.yaml
```

`backendUrl` is the emulator's headless Service. With `networkPolicy.enabled`,
egress is the emulator's namespace and `role-emulator` pods on 4566 plus DNS,
and ingress accepts 4571 from any source: the exposure objects (Gateway,
Ingress or LoadBalancer) live in the umbrella and their data plane is the
client, so a `podSelector`-only peer would cut the published gateway off. The
chart creates `gateway-config`/`gateway-secrets` unless `configMapName`/
`secretName` name the shared pair.

Installed alone the Service stays ClusterIP; reach it with
`kubectl -n emuplane port-forward svc/gateway 4571:4571` or your own route.
`consoleUrl`/`gatewayUrl` are the public addresses the UI shows and reset e-mails
link to; the chart defaults assume that port-forward, so set them to the route's
address when an Ingress or LoadBalancer fronts the Service. They cannot be empty:
the control refuses to start without both.
`appArmorProfile` is empty by default (the field omitted); set `RuntimeDefault`
where AppArmor is enforced.

The chart's Secret carries every `EP_MAIL_*` key. To keep the password out of it,
create a Secret with one key and set `mail.passwordSecret`/`mail.passwordKey`:
the chart then omits `EP_MAIL_PASSWORD` and the pod reads it with `secretKeyRef`.
Rotate with Reloader through `podAnnotations`, since that object has no checksum.

The emulator's own NetworkPolicy must admit the `emuplane` namespace's
`role-gateway` pods; `../ministack/helm/values.yaml` does that. The gateway
also waits for the emulator's health endpoint and needs the store provisioned.
