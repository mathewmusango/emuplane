# The first-setup Job alone

The Job that creates Emuplane's own tables, against an emulator installed from
`../ministack/`.

| Directory | What it is |
| --- | --- |
| `argo-cd/` | the Application, for a cluster that runs Argo CD |
| `helm/` | the chart's values, for `helm install` |

```bash
# Argo CD
kubectl apply -f kubernetes/install/bootstrap/argo-cd/application.yaml

# Helm from a checkout
kubectl create namespace emuplane
helm install bootstrap kubernetes/helm/emuplane-bootstrap \
  --namespace emuplane \
  -f kubernetes/install/bootstrap/helm/values.yaml

# Helm from the published repository (the values file still comes from a checkout)
helm install bootstrap emuplane/emuplane-bootstrap \
  --namespace emuplane \
  -f kubernetes/install/bootstrap/helm/values.yaml
```

`backendUrl` is the emulator's headless Service, so the Job reaches a MiniStack
that has no ClusterIP and the dynamic EKS ports stay reachable. With
`networkPolicy.enabled`, `egress` is the values-driven list: the emulator's
namespace and `role-emulator` pods on 4566, plus DNS. `ingress` is empty — a Job
accepts none. The chart creates `bootstrap-config` from its values unless
`configMapName` names a shared one.

The emulator's own NetworkPolicy must admit the `emuplane` namespace's
`role-bootstrap` pods; `../ministack/helm/values.yaml` does that with an `ingress`
peer that carries a `namespaceSelector` and `role-bootstrap`.
