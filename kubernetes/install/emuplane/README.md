# The control plane

The console, control API, gateway and first-setup Job, with MiniStack either
bundled in the same namespace or installed separately.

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
helm install emuplane-emulator emuplane/ministack \
  --namespace emuplane-emulator --create-namespace \
  --set dind.enabled=true --set service.headless=true \
  --set host=ministack.emuplane-emulator.svc.cluster.local
helm install emuplane emuplane/emuplane \
  --namespace emuplane --create-namespace \
  --set ministack.enabled=false \
  --set global.backendUrl=http://ministack.emuplane-emulator.svc.cluster.local:4566
```

`kubernetes/install/ministack/` is the emulator on its own, for a cluster that
runs no control plane. A control plane in a different cluster points
`global.backendUrl` at that cluster's routable Service and leaves
`ministack.enabled=false`.

The ApplicationSet is one way to keep the release on a cluster; each Application
owns its namespace through `managedNamespaceMetadata`, and `pss` selects the
admission it needs.
