# Install

One directory per installation, each with one directory per method:

```
install/<component>/
  argo-cd/   the Application or ApplicationSet
  helm/      the values, for `helm install`
  docker/    a compose file or the root compose files
  podman/    the same, with Podman's user socket
```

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
