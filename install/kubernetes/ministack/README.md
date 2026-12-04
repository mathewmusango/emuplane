# MiniStack alone

The emulator in its own cluster, with the chart's values and the Argo CD
Application that applies them.

| Directory | What it is |
| --- | --- |
| `argo-cd/` | the Application, for a cluster that runs Argo CD |
| `helm/` | the chart's values, for `helm install` |

```bash
# Argo CD
kubectl apply -f install/kubernetes/ministack/argo-cd/application.yaml

# Helm from a checkout, with the same values the Application carries
helm install ministack charts/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set namespace.create=true \
  -f install/kubernetes/ministack/helm/values.yaml

# Helm from the published repository (the values file still comes from a checkout)
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm install ministack emuplane/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set namespace.create=true \
  -f install/kubernetes/ministack/helm/values.yaml
```

`service.headless` (on by default) reaches the dynamic ports of an emulated EKS cluster
from a pod in the same cluster; `headless: false` gives a plain ClusterIP (4566 only). A
control plane in
another cluster needs a routable Service or Ingress of your own in front, and only
ever uses 4566.

`dind.enabled=true` starts containers, so the install's policy also allows egress
on 443 for the image registry. Narrow it to your registry, or point MiniStack at
an internal mirror with `extraEnv: MINISTACK_IMAGE_PREFIX=...`; without egress the
container-backed services stay records with no error.

The namespace is labelled `privileged` because the dind sidecar is: Argo CD sets it
through `managedNamespaceMetadata`, and the Helm commands above create it with
`namespace.create=true`. Helm will not adopt a namespace it did not create, hence
`--take-ownership` (Helm 3.17+); if your Helm predates it, create and label the
namespace yourself and drop `namespace.create`:

```bash
kubectl label --overwrite namespace ministack \
  pod-security.kubernetes.io/enforce=privileged
```

`helm/values.yaml` holds the install's values, and a test keeps it equal to the
Application's. Every chart value, each empty one with an example, is in
`charts/ministack/values.yaml`. The chart and the install both set
`appArmorProfile: ""` (the field omitted), which works on both kinds of node; set
`RuntimeDefault` where AppArmor is enabled and you want it enforced.
