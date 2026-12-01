# Kubernetes

The four role images as a workload: MiniStack, the first-setup Job, the gateway and the
console. It is plain Kubernetes and runs on any conformant cluster; the Argo CD
Application is one way to keep it there.

## Layout

| Folder | What it is |
| --- | --- |
| `manifest/` | plain YAML; `kubectl apply -f kubernetes/manifest/` |
| `kustomize/` | a base over `manifest/` and a `local` overlay |
| `helm/emuplane/` | the chart: images, URLs, mail, resources |
| `argo-cd/` | the Argo CD Application |

## Before you apply

- the four images exist on GHCR (they start at the first four-image release; every file
  here pins that release)
- a default StorageClass for the MiniStack volume
- the mail settings in the Secret, to send password-reset links (empty disables mail)
- `EP_CONSOLE_URL` / `EP_GATEWAY_URL` set to the addresses a Gateway or Ingress
  publishes; the defaults say `localhost`

## Apply

```bash
# plain manifests, in order
kubectl apply -f kubernetes/manifest/

# the chart
helm install emuplane kubernetes/helm/emuplane

# kustomize (the base reads the manifests one directory up)
kubectl kustomize --load-restrictor LoadRestrictionsNone \
  kubernetes/kustomize/overlays/local | kubectl apply -f -

# with Argo CD: apply it to the cluster that runs Argo CD, then point destination at
# your target cluster (a private override; see below)
kubectl apply -f kubernetes/argo-cd/application.yaml
```

## Ordering

The `bootstrap` Job creates the control's own DynamoDB tables. Under Argo CD it carries
`sync-wave: "-1"` and runs before the Deployments; elsewhere the gateway and the console
retry (their pods restart) until the Job completes. Re-run it with
`kubectl -n emuplane delete job bootstrap` and apply again.

## Private overrides

Every committed file is generic, and every shape has a gitignored place for a
cluster-specific override, like `.env` and `compose.lab.yml`:

- manifest: a `*.local.yaml` or `*.lab.yaml` beside the manifests
- kustomize: an overlay under `kubernetes/kustomize/overlays/lab/`, or any `*.local.yaml`
- helm: `values.local.yaml` / `values.lab.yaml` in a chart
- argo-cd: `application.local.yaml` / `application.lab.yaml` beside the Application
- credentials: any `*.kubeconfig`

## Limits

The emulator starts sibling containers for ECS, EKS, DocumentDB, RDS and the RDS Data
API by talking to a Docker API. A pod has no such socket, so **those five services do not
start containers here**; everything else is a record. This is the same limit
[`reference/limits.md`](../site/docs/reference/limits.md) records, and the reason the
lab runs the container-services on a VM with the Podman socket mounted.
