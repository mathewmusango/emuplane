# Install

Per-install Helm values and Argo CD Applications; the charts are in
[`charts/`](../../charts/), and the user guide is
[Running Kubernetes](../../site/docs/deployment/kubernetes.md).

```
install/kubernetes/<install>/
  argo-cd/   the Application
  helm/      the values, for `helm install`
```

| Directory | What it installs |
| --- | --- |
| [`emuplane/`](emuplane/) | the control plane |
| [`ministack/`](ministack/) | the emulator, in its own namespace |
| [`bootstrap/`](bootstrap/) | the first-setup Job |
| [`gateway/`](gateway/) | the gateway |
| [`web/`](web/) | the console |

The same charts, three topologies:

| Topology | Where |
| --- | --- |
| one cluster, one namespace | both releases in one namespace |
| one cluster, two namespaces | `ministack/` in `ministack`, `emuplane/` in `emuplane` |
| two clusters | `ministack/` in the emulator's cluster, `emuplane/` in the control's |

The umbrella never includes the emulator: one Helm release is one namespace, so
`global.backendUrl` names the emulator's Service. There is no committed plain-manifest
copy — the charts are the only workload source.
