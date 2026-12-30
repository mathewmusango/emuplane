---
sidebar_position: 3
title: Releasing and the changelog
---

`CHANGELOG.md` is built from **issues**, not commits. An issue's labels pick its
section and bump; its title — or a `Changelog:` line in its body — becomes the
bullet. One source of truth for the number and the notes.

## The label decides the section

| Label | Section | Bump |
| --- | --- | --- |
| `added`, `feature`, `enhancement` | Added | minor |
| `changed`, `improvement` | Changed | minor |
| `deprecated` | Deprecated | minor |
| `removed` | Removed | major |
| `fixed`, `bug` | Fixed | patch |
| `security` | Security | patch |

`chore`, `skip-changelog`, `internal`, `question`, `duplicate`, `invalid` and
`wontfix` are excluded, as is an issue closed as **not planned**. The map lives in
[`.github/changelog.json`](https://github.com/mathewmusango/emuplane/blob/main/.github/changelog.json),
which the CI gates and the label sync read.

## Writing a bullet that reads well

The default bullet is the issue title. When the title is written for the tracker,
put a line in the issue body:

```
Changelog: The gateway resolves the account from the access key, not from the header order.
```

## Choosing the version

The highest bump among the release's issues wins and lower numbers reset: a feature
on `1.4.2` is `1.5.0`, a removal on `1.4.2` is `2.0.0`. Below `1.0.0` a removal
moves the **minor** number instead (`0.1.0` → `0.2.0`).

```bash
GITHUB_TOKEN=… python3 scripts/release/changelog.py --next-version
GITHUB_TOKEN=… python3 scripts/release/changelog.py --next-version --version v0.1.0
```

With no tag and no flag it starts from `0.0.0`. It prints a number and writes nothing.
`release-plan` recomputes the version from the closed issues; a version whose tag
already exists decides nothing.

## `main`, and the first release

`--write` never invents a section for an existing version and never touches
`main`. `main` is the human scratchpad; a released section is generated
from that release's issues. Never both for the same change — if a generated bullet
repeats a `main` note, turn the note into an issue. The first release measures
from the repository's first commit.

## A release

`main` is protected: squash merges only, linear history, no bypass (including the
owner). The release is a pull request the bot opens and a person merges — after
approving it: the `release-approval` check waits for the `release` environment's
reviewer (approve the deployment in the pull request's checks list), while any other
pull request passes at once. A new commit on the branch (the plan re-runs on every push
to `main`) waits for approval again.

```mermaid
flowchart LR
  issues["Issues closed"] --> plan["release-plan.yml<br/>computes the version"]
  plan --> pr["PR: Release v0.2.0<br/>carries the section"]
  pr --> merge["You squash-merge it"]
  merge --> tag["release-tag.yml<br/>tags the merge commit"]
  tag --> rel["release.yml at the tag<br/>image, scan, GitHub release"]
```

1. **`.github/workflows/release-plan.yml`** runs on every push to `main`. It asks
   `scripts/release/release.py` what the closed issues mean, writes the changelog
   section, bumps the pins, freezes the docs and opens or updates `release/vX.Y.Z`.
2. **`.github/workflows/release-tag.yml`** fires when that PR is merged: it tags the
   merge commit and starts `release.yml` at the tag.
3. **`.github/workflows/release.yml`** also accepts a manual dispatch at a tag. Its
   guard refuses a tag that is not `vX.Y.Z`, not on `main` or not the tip of `main`
   (a dispatch may republish the newest tag only), or a tag with no changelog section.

### Release assets

Every versioned release file is `emuplane-vX.Y.Z-<name>.<ext>`: an SBOM per
package (`all`, `web`, `gateway`, `bootstrap`), the `compose.tar.gz` bundle and
`provenance.intoto.jsonl`. `SHA256SUMS`, `IMAGE-DIGEST` and the
`<file>.sigstore.json` bundles stay unversioned. The two Helm chart packages are
attached beside them as `emuplane-X.Y.Z.tgz` and `ministack-X.Y.Z.tgz`, each with a
`.prov` provenance file; Helm names a package and its provenance after the chart, so
the same files serve the OCI registry and the Helm repository.

| Asset | What it is |
| --- | --- |
| `emuplane-vX.Y.Z-all.spdx.json` | the all-in-one SBOM from the image's buildx attestation |
| `emuplane-vX.Y.Z-{web,gateway,bootstrap}.spdx.json` | each role package's SBOM |
| `emuplane-vX.Y.Z-compose.tar.gz` | compose files, env examples and `README.txt`; reproducible |
| `emuplane-vX.Y.Z-provenance.intoto.jsonl` | build provenance for the SBOMs, bundle, `SHA256SUMS` and `IMAGE-DIGEST` |
| `SHA256SUMS` | SHA-256 digests of the four SBOMs and the compose bundle |
| `IMAGE-DIGEST` | `<digest>  ghcr.io/mathewmusango/emuplane[/role]:X.Y.Z` per package |
| `emuplane-X.Y.Z.tgz` | the control chart package the OCI registry and the Helm repository serve |
| `emuplane-X.Y.Z.tgz.prov` | its Helm provenance, signed with the chart-signing key |
| `ministack-X.Y.Z.tgz` | the emulator chart package the OCI registry and the Helm repository serve |
| `ministack-X.Y.Z.tgz.prov` | its Helm provenance |
| `*.sigstore.json` | a keyless cosign bundle for each signed file |

### Images

| Package | Tags | Contents |
| --- | --- | --- |
| `ghcr.io/mathewmusango/emuplane` | `X.Y.Z` / `vX.Y.Z` / `latest` | everything: console, gateway and first-setup job |
| `ghcr.io/mathewmusango/emuplane/web` | `X.Y.Z` / `vX.Y.Z` / `latest` | console and control API |
| `ghcr.io/mathewmusango/emuplane/gateway` | `X.Y.Z` / `vX.Y.Z` / `latest` | the emulator's front door |
| `ghcr.io/mathewmusango/emuplane/bootstrap` | `X.Y.Z` / `vX.Y.Z` / `latest` | the first-setup job |

Each package carries its own `latest`, so the floating tag never names another
image, and `vX.Y.Z` points at the same digest as `X.Y.Z`. Compose pins the all-in-one;
the Helm charts run the role packages, where `--role` is the same switch.

### Provenance

Every image digest is signed keyless with Cosign at the tag, stored in GHCR beside
the image:

```bash
cosign verify ghcr.io/mathewmusango/emuplane:0.18.0 \
  --certificate-identity-regexp "https://github.com/mathewmusango/emuplane/.*" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

The release files are signed the same way; verify one with its bundle, or check the
provenance bundle:

```bash
cosign verify-blob SHA256SUMS \
  --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp "https://github.com/mathewmusango/emuplane/.*" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com

gh attestation verify SHA256SUMS --repo mathewmusango/emuplane
```

### The release pull request runs checks too

A branch pushed and a PR opened with `GITHUB_TOKEN` start no workflows. `RELEASE_TOKEN`
— a fine-grained token with contents and pull requests write, issues read, this
repository only — is used for the checkout, push and `gh` calls. Unset, the plan still
runs and warns that its checks will be missing.

### Closing an issue is what puts it in a release

`release.py` reads the issues **closed** since the last tag, and closing an issue
starts no workflow:

1. Push `main`; the plan runs and finds nothing closed yet.
2. Close what shipped: `gh issue close 1 2 … 30 -c "Shipped in the initial import."`
3. Start the plan: `gh workflow run release-plan.yml`.
4. Merge the pull request it opens; the tag, images and release follow.

## The release units

| Unit | Where it lives | Written by |
| --- | --- | --- |
| Git tag | `vX.Y.Z` | `release-tag.yml`, on merge |
| Changelog section | `CHANGELOG.md` | `changelog.py --write`, in the release PR |
| Docs version | `site/versioned_docs/version-X.Y.Z` + `site/versions.json` | `npm --prefix site run version X.Y.Z` |
| Compose image tags | `docker-compose*.yml` | `release-plan.yml` |
| Docs image and asset references | `site/docs`, concrete `vX.Y.Z` tags and asset names | `scripts/release/docs_tags.py`, before the freeze |
| Image tags | GHCR `X.Y.Z`, `vX.Y.Z`, `latest` in each package | the image leaf, at the tag |
| Image digest and signature | `IMAGE-DIGEST`, cosign keyless per digest | the artifacts job, at the tag |
| Release assets | `emuplane-vX.Y.Z-<name>.<ext>` (`{all,web,gateway,bootstrap}.spdx.json`, `compose.tar.gz`, `provenance.intoto.jsonl`), `SHA256SUMS`, `IMAGE-DIGEST`, `*.sigstore.json` | the artifacts job, at the tag |
| Chart packages | `emuplane-X.Y.Z.tgz`, `ministack-X.Y.Z.tgz` and their `.prov` files | the charts job, at the tag; the docs deploy serves them |

`scripts/release/units.py --version vX.Y.Z --check` verifies the local units — the
frozen docs compared byte for byte with `site/docs` — and fails naming what is missing:

```bash
python3 scripts/release/units.py --version v0.2.0 --check --skip-tag   # before the tag exists
python3 scripts/release/units.py --version v0.2.0 --check              # after it
```

`scripts/release/docs_tags.py` keeps the working docs on one release:

```bash
python3 scripts/release/docs_tags.py --version X.Y.Z --write   # rewrite tags and asset names
python3 scripts/release/docs_tags.py --check                    # fail on a stale tag or asset
```

## Two gates in CI

- **A pull request must name the issue it closes** — `Closes #12`, `Fixes #7`,
  `Resolves #3`. Dependency bots are exempt.
- **An issue must carry a changelog label** — one from the table above, or an
  exclusion label such as `chore` or `skip-changelog`.

Both rules live in `scripts/release/triage.py`, tested in `tests/changelog/`.

## Creating the labels

`.github/changelog.json` is the source of truth for the labels too:

```bash
python3 scripts/release/changelog.py --create-labels --dry-run   # say what is missing
python3 scripts/release/changelog.py --create-labels             # create it, leaving the rest alone
```

Idempotent: an existing label is never touched. Needs an authenticated `gh`.
