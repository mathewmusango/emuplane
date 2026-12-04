# Install

One directory per installation, each with the chart's two install methods:

```
install/<component>/
  argo-cd/   the Application or ApplicationSet
  helm/      the values, for `helm install`
```

| Directory | What it installs |
| --- | --- |
| `emuplane/` | the control plane, with MiniStack bundled or in its own namespace |
| `ministack/` | the emulator alone, in its own cluster |
| `bootstrap/` | the first-setup Job alone, against the emulator's headless Service |
| `gateway/` | the gateway alone, against the emulator's headless Service |
| `web/` | the console alone, against the gateway's Service |

The three topologies are the same charts with different values:

| Topology | Where |
| --- | --- |
| one cluster, one namespace | `helm install emuplane kubernetes/helm/emuplane --set global.ministack.enabled=true` |
| one cluster, two namespaces | `emuplane/` with `global.ministack.enabled=false` and a `ministack` install |
| two clusters | `ministack/` in the emulator's cluster, `emuplane/` in the control's |

The umbrella does not bundle MiniStack unless `global.ministack.enabled` is true; the
two-namespace and two-cluster shapes name it with `global.backendUrl`.

The charts under `../helm/` are the only workload source; there is no committed
plain-manifest copy to drift.
