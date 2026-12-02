# MiniStack alternatives

The default is `../../microservices/ministack/11-statefulset.yaml`: one StatefulSet
pod with a `volumeClaimTemplates` volume.

Apply one of these instead when the default does not fit:

| File | Replaces | Use when |
| --- | --- | --- |
| `11-deployment.yaml` + `10-pvc.yaml` | `11-statefulset.yaml` | you want a Deployment and a standalone PVC |
| `11-statefulset-podman.yaml` | `11-statefulset.yaml` | the node runs Podman and MiniStack should start ECS, EKS, DocumentDB and RDS containers |

The Podman variant mounts the node's socket at the Docker client's default path, so
MiniStack needs no other setting. The path is the rootless Podman socket for uid 1000;
change it for another user or a rootful runtime. A node without Podman (for example a
containerd-only k3s node) keeps the default: the pod runs, but those services are
control-plane records only.

With Helm, the same choices are `--set ministack.controller=Deployment` and
`--set ministack.podmanSocket.enabled=true [--set ministack.podmanSocket.path=…]`.
