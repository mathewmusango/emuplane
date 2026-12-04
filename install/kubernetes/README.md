# Install

The charts these values install live in [`charts/`](../../charts/); this directory holds the
per-component `helm` values and Argo CD `Application`s.

One directory per installation, each with the chart's two install methods:

```
install/kubernetes/<component>/
  argo-cd/   the Application
  helm/      the values, for `helm install`
```

| Directory | What it installs |
| --- | --- |
| `emuplane/` | the control plane; the emulator is its own release |
| `ministack/` | the emulator alone, in its own cluster |
| `bootstrap/` | the first-setup Job alone, against the emulator's headless Service |
| `gateway/` | the gateway alone, against the emulator's headless Service |
| `web/` | the console alone, against the gateway's Service |

The three topologies are the same charts with different values:

| Topology | Where |
| --- | --- |
| one cluster, one namespace | both releases in one namespace: `emuplane` and `ministack` |
| one cluster, two namespaces | `ministack/` in `ministack`, `emuplane/` in `emuplane` |
| two clusters | `ministack/` in the emulator's cluster, `emuplane/` in the control's |

The umbrella never includes the emulator: one Helm release is one namespace. Every
control topology names the emulator's Service with `global.backendUrl`.

The charts under `charts/` are the only workload source; there is no committed
plain-manifest copy to drift.
