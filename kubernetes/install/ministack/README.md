# MiniStack alone

The emulator in its own cluster, with the chart's values and the Argo CD
Application that applies them.

| Directory | What it is |
| --- | --- |
| `argo-cd/` | the Application, for a cluster that runs Argo CD |
| `helm/` | the chart's values, for `helm install` |

```bash
# Argo CD
kubectl apply -f kubernetes/install/ministack/argo-cd/application.yaml

# Helm from a checkout, with the same values the Application carries
helm install emuplane-emulator kubernetes/helm/ministack \
  --namespace emuplane-emulator --create-namespace --take-ownership \
  --set namespace.create=true \
  -f kubernetes/install/ministack/helm/values.yaml

# Helm from the published repository (the values file still comes from a checkout)
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm install emuplane-emulator emuplane/ministack \
  --namespace emuplane-emulator --create-namespace --take-ownership \
  --set namespace.create=true \
  -f kubernetes/install/ministack/helm/values.yaml
```

`service.headless` reaches the dynamic ports of an emulated EKS cluster from a
pod in the same cluster. A control plane in another cluster needs a routable
`service.type` and only ever uses 4566.

The namespace is labelled `privileged` because the dind sidecar is: Argo CD sets it
through `managedNamespaceMetadata`, and the Helm commands above create it with
`namespace.create=true`. Helm will not adopt a namespace it did not create, hence
`--take-ownership` (Helm 3.17+); if your Helm predates it, create and label the
namespace yourself and drop `namespace.create`:

```bash
kubectl label --overwrite namespace emuplane-emulator \
  pod-security.kubernetes.io/enforce=privileged
```

`helm/values.yaml` holds the install's values, and a test keeps it equal to the
Application's. Every chart value, each empty one with an example, is in
`kubernetes/helm/ministack/values.yaml`. The install sets `appArmorProfile: ""`
(the field omitted), which works on both kinds of node; the chart default is
`Unconfined`. Set `RuntimeDefault` where AppArmor is enabled and you want it
enforced.
