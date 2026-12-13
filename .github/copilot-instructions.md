# Emuplane — Copilot instructions

Emuplane fronts an AWS emulator with accounts, access keys, a console, a control API and a gateway. MiniStack is the only tested backend; other emulators are unverified, not advertised. It is not an emulator and does not replace AWS, and the repo is public.

## Layout

- `control/` — Python 3.13–3.15: gateway, console pages, control API, stores, bootstrap.
- `web/` — React + Cloudscape console, tested with vitest.
- `site/` — Docusaurus 3 docs. `site/docs/` is the `next` version; `site/versioned_docs/` is frozen.
- `charts/` — two Helm charts (`emuplane`, `ministack`). `bootstrap/` — the CloudFormation template and init job.
- `scripts/` — release, triage, coverage and check tooling. `tests/` — pytest suites.

## Gates before pushing

- `python3 scripts/checks/ci_local.py --changed` mirrors ruff, shellcheck, YAML, actionlint, compose, hadolint, pytest, vitest, the chart checks and the docs build.
- `EP_EMULATOR_SRC=/tmp/ministack python3 scripts/checks/ci_local.py` runs every job this box reproduces. The Python suite needs the emulator source at `compatibility.json`'s ceiling.
- Regenerate the pages it owns when their source moves: `npm --prefix site run api`, and the coverage and compatibility generators.

## Rules

- One issue per pull request. The body says `Closes #N`; bots and `release/*` are exempt.
- Every issue carries exactly one changelog label from `.github/changelog.json`; that label picks the section and the bump.
- `main` is PR-only, squash-only and linear. Never push to `main`.
- Every user-visible change gets its docs page in the same PR. Limitations go in `site/docs/reference/limits.md`; anything Emuplane adds goes in `site/docs/concepts/extensions.md`.
- Console actions are proven twice: the control route and a signed AWS client.
- Every operation on a coverage page has a test. A test never deletes what it created; a delete test creates its own resource.
- The emulator support window is data: read `compatibility.json`. Never type a version into a workflow, a table or a test.
- Public repo: never put local-only paths (`qa/`, `my-docs/`, `.lab/`, `compose.dev.yml`, `ARCHITECTURE.md`) in an issue, PR, commit or docs page.
- No secrets in code, logs or tests; `.env` stays gitignored.
- AWS resource names and descriptions use hyphens, never em dashes.

## Review focus

- The emulated AWS API is a contract we did not design: match upstream error codes and response shapes, and keep response schemas narrower than storage.
- Auth is the boundary: gateway rules fail closed, sessions are stored as digests, and least privilege holds between accounts.
- Creates must tolerate the emulator's "already exists" codes so a lab sweep is repeatable.
- Prefer the existing module and standard library; a change stays small and local.
