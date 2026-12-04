# The control plane

The console, control API, gateway and first-setup Job. The emulator is its own
chart and release.

| Directory | What it is |
| --- | --- |
| `argo-cd/` | the Application (the control at `baseline`) |
| `helm/` | the values the Application applies, for `helm install` |

From a checkout, build the umbrella's dependencies once, then:

```bash
helm dependency build charts/emuplane

# Argo CD
kubectl apply -f install/kubernetes/emuplane/argo-cd/application.yaml

# Helm, the control plane against an emulator in the same namespace
helm install emuplane charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.backendUrl=http://ministack:4566

# Helm, the role images
helm install emuplane charts/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true \
  --set global.backendUrl=http://ministack:4566

# Helm, the emulator in its own namespace (the install's values)
kubectl create namespace ministack
kubectl label namespace ministack pod-security.kubernetes.io/enforce=privileged
helm install ministack charts/ministack \
  --namespace ministack \
  -f install/kubernetes/ministack/helm/values.yaml
helm install emuplane charts/emuplane \
  --namespace emuplane --create-namespace \
  -f install/kubernetes/emuplane/helm/values.yaml
```

The published charts work the same way: `helm repo add emuplane
https://mathewmusango.github.io/emuplane/charts`. `namespace.create=true` on the
emulator install creates and labels its namespace; add `--take-ownership` when it
already exists. The chart defaults and the install's values set `appArmorProfile: ""`
(the field omitted) on every component, which is what a `baseline` namespace and an
AppArmor-less node need; set `RuntimeDefault` on each component where AppArmor is
enforced.

`install/kubernetes/ministack/` is the emulator on its own: install it as its own
release, in the control's namespace or in `ministack`, and point
`global.backendUrl` at its Service.

The Application is one way to keep the release on a cluster; it owns its namespace
through `managedNamespaceMetadata`, which selects the admission it needs.
