# MiniStack alone

The emulator in its own cluster. The control plane reaches it over the Service that
`ministack.service.type` publishes, and every other component is installed from
the `emuplane` install instead.

```bash
# Argo CD: the whole emulator, dind included
kubectl apply -f kubernetes/install/ministack/argo-cd/application.yaml

# Helm from a checkout
helm install emuplane-emulator kubernetes/helm/ministack \
  --namespace emuplane-emulator --create-namespace \
  --set dind.enabled=true \
  --set service.headless=true \
  --set host=ministack.emuplane-emulator.svc.cluster.local

# Helm from the published repository
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm install emuplane-emulator emuplane/ministack \
  --namespace emuplane-emulator --create-namespace \
  --set dind.enabled=true --set service.type=LoadBalancer
```

`service.headless` reaches the dynamic ports of an emulated EKS cluster from a
pod in the same cluster. A control plane in another cluster needs a routable
`service.type` and only ever uses 4566.

The namespace is labelled `privileged` because the dind sidecar is. Argo CD sets it
through `managedNamespaceMetadata`; a Helm install can label it once, or let the
chart own the namespace with `namespace.create=true`. Helm will not adopt a
namespace it did not create, so an existing one needs `--take-ownership`:

```bash
# let the chart create and label the namespace
helm install emuplane-emulator kubernetes/helm/ministack \
  --namespace emuplane-emulator --create-namespace --take-ownership \
  --set namespace.create=true --set dind.enabled=true

# or label a namespace you create yourself
kubectl label --overwrite namespace emuplane-emulator \
  pod-security.kubernetes.io/enforce=privileged
```

`kubernetes/helm/ministack/values.yaml` carries every value, each empty one with
an example below it.
