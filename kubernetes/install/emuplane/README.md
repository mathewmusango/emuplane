# The control plane

The console, control API, gateway and first-setup Job, with MiniStack either
bundled in the same namespace or installed separately. From a checkout, build
the umbrella's dependencies once:

```bash
helm dependency build kubernetes/helm/emuplane
```

```bash
# Argo CD: both Applications (control at baseline, emulator at privileged)
kubectl apply -f kubernetes/install/emuplane/argo-cd/applicationset.yaml

# Helm, everything in one namespace (the all-in-one image)
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace

# Helm, everything in one namespace (the role images)
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  --set global.microservices.enabled=true

# Helm, the emulator in its own namespace
kubectl create namespace emuplane-emulator
kubectl label namespace emuplane-emulator pod-security.kubernetes.io/enforce=privileged
helm install emuplane-emulator kubernetes/helm/ministack \
  --namespace emuplane-emulator \
  --set dind.enabled=true --set service.headless=true \
  --set host=ministack.emuplane-emulator.svc.cluster.local
helm install emuplane kubernetes/helm/emuplane \
  --namespace emuplane --create-namespace \
  --set ministack.enabled=false \
  --set global.backendUrl=http://ministack.emuplane-emulator.svc.cluster.local:4566
```

The published charts work the same way: `helm repo add emuplane
https://mathewmusango.github.io/emuplane/charts`. `namespace.create=true` on the
emulator install creates and labels its namespace; add `--take-ownership` when it
already exists.

`kubernetes/install/ministack/` is the emulator on its own, for a cluster that
runs no control plane. A control plane in a different cluster points
`global.backendUrl` at that cluster's routable Service and leaves
`ministack.enabled=false`.

The ApplicationSet is one way to keep the release on a cluster; each Application
owns its namespace through `managedNamespaceMetadata`, and `pss` selects the
admission it needs.
