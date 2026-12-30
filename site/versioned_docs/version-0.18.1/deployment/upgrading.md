---
sidebar_position: 2
title: Upgrading
---

An upgrade replaces one image tag (or one chart version). Everything that matters is
written down somewhere else, so the procedure is short and the failure modes are few —
but they are not zero, and this page names them.

## What an upgrade touches, and what it does not

| Piece | Where it lives | An upgrade touches it? |
| --- | --- | --- |
| The console, control API and gateway | the image | **yes** — that is the upgrade |
| The `emuplane` CloudFormation stack | the emulator, reconciled by the bootstrap job on every up | **yes**, if the template changed |
| Accounts, users, sessions, access keys, region enablement, registries, settings | the emulator's `emuplane-*` DynamoDB tables | **no** |
| The objects and buckets you created | the emulator | **no** |
| Your `.env` and compose overlays | your host | **no** |

The control is stateless by design: there is no database container, no data
volume and nothing on the host. **Replacing the container costs nothing**, which
is also why rolling back costs nothing. See
[Architecture](../concepts/architecture.md#the-control-plane-owns-the-rest).

An upgrade keeps the emulator's store: the pod restarts and MiniStack saves and reloads
its state. Moving the emulator to a new namespace, or deleting the namespace or its PVC,
is not an upgrade — it starts an empty store.

## The procedure

An upgrade moves the pin — the image tag or the chart version. Pick the runtime (and
the shape inside Docker and Podman):

<UpgradeMatrix />

Both the bare tag and the `v`-prefixed one are pushed to the same digest, so a tag
copied from the release page works as written. `latest`
exists for a quick look at the newest release; a deployment should pin, or the
image changes under it at the next pull.

### One component at a time

<Tabs groupId="upgrade-runtime" defaultValue="docker">
  <TabItem value="docker" label="Docker">

The compose file moves the whole stack at once: `up -d` recreates only the service
whose pin changed. There is no per-component step.

  </TabItem>
  <TabItem value="podman" label="Podman">

The compose file moves the whole stack at once: `podman-compose ... up -d` recreates
only the service whose pin changed. There is no per-component step.

  </TabItem>
  <TabItem value="kubernetes" label="Kubernetes">

When the control plane and the emulator are separate releases (the default), upgrade the
emulator first, then the control:

```bash
helm upgrade ministack oci://ghcr.io/mathewmusango/charts/ministack --version X.Y.Z --namespace ministack --reuse-values
helm upgrade emuplane oci://ghcr.io/mathewmusango/charts/emuplane --version X.Y.Z --namespace emuplane --reuse-values
```

Replace `X.Y.Z` with the chart release you are moving to. There is no per-component step:
the three control workloads are one release.

Nothing has to be deleted first: the Job's name carries a hash of its inputs, so a new
release is a new Job and the old one goes with it.

Under Argo CD, two Applications ship — the control in
`install/kubernetes/emuplane/` and the emulator in `install/kubernetes/ministack/` — and
nothing needs deleting before the first sync for the same reason.

Values are checked before anything is applied: `values.schema.json` rejects a wrong type
and the templates fail on conflicting legacy keys (a legacy `global.backend.ssl` beside
`global.backend.tls` names the replacement). Use `helm upgrade ... --dry-run` to inspect
the render. On the cluster the bootstrap Job is the upgrade check: it reconciles the
`emuplane` CloudFormation stack to the chart's template, verifies every control table and
exits non-zero if either fails. It is a hash-named regular Job, not a Helm hook, so
`helm upgrade` does not wait for it — read its log and status; under Argo CD the
`sync-wave: "1"` holds the gateway and console until it completes.

To remove an installation, see [Uninstall](kubernetes.md#uninstall).

  </TabItem>
</Tabs>

## Verify it took

Three checks, in increasing cost:

- **`/health` answers `200`.** This proves the process is up and nothing more —
  it is liveness only, and it answers `200` while the emulator is down.
- **The About page's Emulator row says `reachable`, with a version beside it.** That
  is the first honest sign that the control and the emulator agree.
- **`aws s3 ls` through the gateway (`:4570`, or `:4571` in the role split) lists your buckets.** That
  exercises the account lookup and the region rule, so it covers what the About row
  does not.

If any of the three fails, [Troubleshooting](../guides/troubleshooting.md) is
indexed by the messages a failed upgrade produces.

On Kubernetes the bootstrap Job is the upgrade check: `kubectl -n emuplane get job -l app.kubernetes.io/name=bootstrap` shows a completed Job, and its log ends `bootstrap: stack emuplane owns … tables under … — provisioned`.

## Rolling back

Put the previous pin back. The data does not move in either direction: no version in
this repository migrates, rewrites or copies table contents — `bootstrap` only
reconciles the stack's *definition* — so the older image reads the same tables the
newer one wrote.

<Tabs groupId="upgrade-runtime" defaultValue="docker">
  <TabItem value="docker" label="Docker">

Change the tag back and recreate:

```bash
docker compose --env-file .env.all -f docker-compose.all.yml up -d
```

  </TabItem>
  <TabItem value="podman" label="Podman">

Change the tag back and recreate:

```bash
podman-compose --env-file .env.all -f docker-compose.all.yml up -d
```

  </TabItem>
  <TabItem value="kubernetes" label="Kubernetes">

Move the release back; delete the completed bootstrap Job first if its pod template
changed:

```bash
kubectl -n emuplane delete job -l app.kubernetes.io/name=bootstrap
helm rollback emuplane <revision> --namespace emuplane
helm rollback ministack <revision> --namespace ministack
```

  </TabItem>
</Tabs>

One caveat, and it is the only real one. The newer image may have **updated the
stack** to its own template. Rolling the image back makes the older `bootstrap`
try to bring that stack back to the older template, and an emulator that refuses
is a job that fails — and because the control waits for that job, the next start
waits too. Read the answer first.

<Tabs groupId="upgrade-runtime" defaultValue="docker">
  <TabItem value="docker" label="Docker">

```bash
docker compose --env-file .env.all -f docker-compose.all.yml run --rm bootstrap
```

If the tables are all present and only the *stack* is the problem, delete the
stack and keep the tables: the next run finds them and exits successfully with a
warning that they exist without a stack owning them, which is enough for the
control to start.

```bash
docker compose --env-file .env.all -f docker-compose.all.yml run --rm bootstrap \
  python /app/bootstrap/apply.py --delete
docker compose --env-file .env.all -f docker-compose.all.yml up -d
```

  </TabItem>
  <TabItem value="podman" label="Podman">

```bash
podman-compose --env-file .env.all -f docker-compose.all.yml run --rm bootstrap
```

If the tables are all present and only the *stack* is the problem, delete the
stack and keep the tables: the next run finds them and exits successfully with a
warning that they exist without a stack owning them, which is enough for the
control to start.

```bash
podman-compose --env-file .env.all -f docker-compose.all.yml run --rm bootstrap \
  python /app/bootstrap/apply.py --delete
podman-compose --env-file .env.all -f docker-compose.all.yml up -d
```

  </TabItem>
  <TabItem value="kubernetes" label="Kubernetes">

Read the bootstrap job's log:

```bash
kubectl -n emuplane logs -l app.kubernetes.io/name=bootstrap
```

If the tables are all present and only the *stack* is the problem, run the same
image with `python /app/bootstrap/apply.py --delete` as a one-off Job (the chart's
Job template with that argument) and keep the tables; the next sync recreates the
chart's Job. `--drop-tables` is the destructive fallback: it deletes the stack
*and* every control table and returns you to a first setup.

  </TabItem>
</Tabs>

The stack itself can only be recreated by dropping the tables first — CloudFormation
will not adopt tables it does not own — so `--drop-tables`, which deletes the
stack *and* every control table and returns you to a first setup, is the
destructive fallback and not the routine one.

## Upgrading across versions

There is no ordering constraint and no intermediate step: the state is a set of
tables, not a schema version, and the template is applied as one update. Upgrading
from `0.2.x` to the current release is the same command as upgrading by one
patch.

The documentation is the part that is versioned differently. Each release gets a
frozen copy of these pages, and the version menu lists **main** above the released
versions — the working docs read as **main** and live at `/docs/main/`. After an upgrade, the
version you pick from that menu should match the image tag (or chart version) you
pinned; when the two disagree, the freeze and the release are out of step, which is
worth a report rather than a workaround.
