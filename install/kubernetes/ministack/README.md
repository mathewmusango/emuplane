# The emulator

MiniStack in its own namespace, with the chart's values and the Argo CD Application. The
chart is [`charts/ministack`](../../../charts/ministack/).

| Directory | What it is |
| --- | --- |
| [`argo-cd/`](argo-cd/) | the Application (`ministack`, `privileged`) |
| [`helm/`](helm/) | the values, for `helm install` |

```bash
helm repo add emuplane https://mathewmusango.github.io/emuplane/charts

# Argo CD
kubectl apply -f install/kubernetes/ministack/argo-cd/application.yaml

# Helm (the values from this repository)
helm install ministack emuplane/ministack \
  --namespace ministack --create-namespace --take-ownership \
  --set namespace.create=true \
  -f install/kubernetes/ministack/helm/values.yaml
```

`service.headless` (on by default) resolves to the pod IP, which is how an emulated EKS
cluster's dynamic port is reached from another pod; `headless: false` gives a plain
ClusterIP (4566 only). A control plane in another cluster needs a routable Service or
Ingress in front and only ever uses 4566.

`dind.enabled` starts ECS/EKS/DocumentDB/RDS containers through a privileged
`docker:dind` sidecar — hence the `privileged` namespace — and the daemon needs egress on
443 for the registry. `namespace.create=true` labels the namespace for you; add
`--take-ownership` to adopt an existing one. Every value and its default is in
[`charts/ministack/values.yaml`](../../../charts/ministack/values.yaml).
