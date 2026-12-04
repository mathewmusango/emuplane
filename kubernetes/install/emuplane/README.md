# The control plane

The console, control API, gateway and first-setup Job, with MiniStack either
bundled in the same namespace or installed separately.

| Directory | What it is |
| --- | --- |
| `argo-cd/` | the ApplicationSet (control at baseline, emulator at privileged) |
| `helm/` | the values the ApplicationSet applies, for `helm install` |

From a checkout, build the umbrella's dependencies once, then:

```bash
helm dependency build kubernetes/helm/emuplane

# Argo CD
kubectl apply -f kubernetes/install/emuplane/argo-cd/applicationset.yaml

# Helm, everything in one namespace (the all-in-one image)
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  --set global.ministack.enabled=true

# Helm, everything in one namespace (the role images)
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true \
  --set global.ministack.enabled=true

# Helm, the emulator in its own namespace (the ApplicationSet's values)
kubectl create namespace emuplane-emulator
kubectl label namespace emuplane-emulator pod-security.kubernetes.io/enforce=privileged
helm install emuplane-emulator kubernetes/helm/ministack \
  --namespace emuplane-emulator \
  -f kubernetes/install/ministack/helm/values.yaml
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  -f kubernetes/install/emuplane/helm/values.yaml
```

The published charts work the same way: `helm repo add emuplane
https://mathewmusango.github.io/emuplane/charts`. `namespace.create=true` on the
emulator install creates and labels its namespace; add `--take-ownership` when it
already exists. The chart defaults and the install's values set `appArmorProfile: ""`
(the field omitted) on every component, which is what a `baseline` namespace and an
AppArmor-less node need; set `RuntimeDefault` on each component where AppArmor is
enforced.

`kubernetes/install/ministack/` is the emulator on its own, for a cluster that
runs no control plane. A control plane in a different cluster points
`global.backendUrl` at that cluster's routable Service and leaves
`global.ministack.enabled=false`.

The ApplicationSet is one way to keep the release on a cluster; each Application
owns its namespace through `managedNamespaceMetadata`, and `pss` selects the
admission it needs.
