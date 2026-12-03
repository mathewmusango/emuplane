# Install

One directory per installation. Each holds the steps that install it and the
Argo CD manifest that keeps it applied; the charts stay in `../helm/`.

| Directory | What it installs |
| --- | --- |
| `emuplane/` | the control plane, with MiniStack bundled or in its own namespace |
| `ministack/` | the emulator alone, in its own cluster |

The three topologies are the same charts with different values:

| Topology | Where |
| --- | --- |
| one cluster, one namespace | `helm install emuplane kubernetes/helm/emuplane` |
| one cluster, two namespaces | `emuplane/` with `ministack.enabled=false` and a `ministack` install |
| two clusters | `ministack/` in the emulator's cluster, `emuplane/` in the control's |

The charts under `../helm/` are the only workload source; there is no committed
plain-manifest copy to drift.
