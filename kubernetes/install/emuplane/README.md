# The control plane

The console, control API, gateway and first-setup Job. The emulator is its own
chart and release.

| Directory | What it is |
| --- | --- |
| `argo-cd/` | the ApplicationSet (control at baseline, emulator at privileged) |
| `helm/` | the values the ApplicationSet applies, for `helm install` |

From a checkout, build the umbrella's dependencies once, then:

```bash
helm dependency build kubernetes/helm/emuplane

# Argo CD
kubectl apply -f kubernetes/install/emuplane/argo-cd/applicationset.yaml

# Helm, the control plane against an emulator in the same namespace
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack:4566

# Helm, the role images
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true \
  --set global.backendUrl=http://ministack:4566

# Helm, the emulator in its own namespace (the ApplicationSet's values)
kubectl create namespace ministack
kubectl label namespace ministack pod-security.kubernetes.io/enforce=privileged
helm install ministack kubernetes/helm/ministack \
  --namespace ministack \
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

`kubernetes/install/ministack/` is the emulator on its own: install it as its own
release, in the control's namespace or in `ministack`, and point
`global.backendUrl` at its Service.

The ApplicationSet is one way to keep the release on a cluster; each Application
owns its namespace through `managedNamespaceMetadata`, and `pss` selects the
admission it needs.
