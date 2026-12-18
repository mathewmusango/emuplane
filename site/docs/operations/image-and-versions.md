---
sidebar_position: 2
title: Image and versions
---

Each release publishes four packages from the same Dockerfile, built and pushed by
`.github/workflows/release.yml` on every `v*` tag:

| Package | Contents |
| --- | --- |
| `ghcr.io/mathewmusango/emuplane` | everything: console, gateway and first-setup job |
| `ghcr.io/mathewmusango/emuplane/web` | console and control API |
| `ghcr.io/mathewmusango/emuplane/gateway` | the emulator's front door |
| `ghcr.io/mathewmusango/emuplane/bootstrap` | the first-setup job |

Each package carries the same three tags:

- `X.Y.Z` — the release, and the tag compose files and charts pin;
- `vX.Y.Z` — the release with a `v`, pointing at the same digest;
- `latest` — that package's own newest release, for a quick look. A deployment
  should pin, or the image changes under it at the next pull.

The git tag carries a `v` (`vX.Y.Z`). `scripts/release/units.py --check` refuses a
release where any compose pin, chart version or installed tag disagrees with it.

## Version numbers

| Bump | When | Example |
| --- | --- | --- |
| minor | a feature | `0.6.1` → `0.7.0` |
| patch | a dependency PR | `0.6.1` → `0.6.2` |
| major | by hand | `0.6.1` → `1.0.0` |

Below `1.0.0` a removal moves the **minor** number instead — SemVer reserves the
leading number for the first stable API. The number is computed from issue labels;
see [Releasing and the changelog](releases.md#choosing-the-version).

## Release files and digests

Every versioned release asset carries the `vX.Y.Z` tag in its name
(`emuplane-vX.Y.Z.spdx.json`, `emuplane-vX.Y.Z-compose.tar.gz`,
`emuplane-vX.Y.Z.intoto.jsonl`, with `-web`/`-gateway`/`-bootstrap` for role SBOMs),
plus the stable unversioned `SHA256SUMS` and `IMAGE-DIGEST` and a
`<file>.sigstore.json` bundle for each signed file. The
[releases page](releases.md#a-release) lists every file and how to verify it.

`IMAGE-DIGEST` gives `<digest>  <reference>` for each package at its `X.Y.Z` tag.
Pin a digest, or the tag's digest, not a floating tag.

```bash
cosign verify ghcr.io/mathewmusango/emuplane:0.16.0 \
  --certificate-identity-regexp "https://github.com/mathewmusango/emuplane/.*" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

## These docs are versioned the same way

Every release gets a frozen copy of these pages:

```bash
cd site
npm run version X.Y.Z
```

That copies `site/docs/` into `site/versioned_docs/version-X.Y.Z/` and updates
`versions.json`; `site/docs/` then becomes **Next**. The working docs name the
release through `scripts/release/docs_tags.py`; `--check` fails a stale image tag,
role package or release-asset name.

## Building the image locally

Build the all-in-one target from the committed Dockerfile:

```bash
docker build --target all -t emuplane:dev .
# or, with Podman:
podman build --target all -t emuplane:dev .
```

The Dockerfile builds the console in a Node stage and copies it into the Python
runtime, so nothing is bind-mounted or built on the host. `--target web`,
`--target gateway`, `--target bootstrap` build the role images; the release matrix
publishes those four targets.
