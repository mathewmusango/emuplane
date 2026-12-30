# Repository rulesets

The live rulesets are the source of truth; these files are exported snapshots kept
in version control so a change is reviewable. They are **PUT-ready**: each file is
exactly the body `PUT /repos/{owner}/{repo}/rulesets/{id}` accepts.

| File | Ruleset | ID | Target |
| --- | --- | --- | --- |
| `main.json` | `main` | 27408963 | `~DEFAULT_BRANCH` |
| `branch-names.json` | `branch names` | 27409659 | `~ALL` |
| `release-tags.json` | `release tags` | 27409499 | `refs/tags/v*` |

Apply one after editing it:

```bash
gh api -X PUT repos/mathewmusango/emuplane/rulesets/27408963 \
  --input .github/rulesets/main.json
```

Then re-export it from the live ruleset so the snapshot matches what GitHub stored.
IDs are repository-specific and stable; the bodies deliberately carry no `id`,
`node_id` or timestamps because those are read-only.

Rules that must never be added, learned the hard way:

- **Tag rulesets get no `creation` rule.** With `bypass_actors: []` it refuses every
  tag, and no one — not even the owner — can create one.
- **An all-branches ruleset carries `creation` and nothing else.** Any other rule
  applied to `~ALL` protects every branch as if it were `main`.
- **`code_quality` only when GitHub Code Quality is enabled.** Otherwise the rule can
  never pass and every pull request is blocked.
- **`required_signatures` on `main` only when bot commits are verified.** Release
  automation that commits with git is unsigned, and GitHub checks head-branch commits,
  so it blocks every release pull request.

## Release approval

A pull request from `release/v*` merges only after a maintainer approves its deployment.
`CD: Release approval` (`release-approval.yml`) runs on every pull request to `main` and
reports the `release-approval` required context: the job uses the `release` environment,
whose required reviewer is the maintainer, so a release pull request waits — the check
is pending, never failed — until the deployment is approved from the pull request's
checks list. Any other branch uses the `none` environment and passes at once. A push to
the release branch (release-plan force-updates `release/vX.Y.Z` on every push to `main`)
starts a fresh run that waits again, so an approval never outlives the content it
approved. The environments are repository settings, not files: `release` holds the
required reviewer, `none` holds no rule. This replaces a label-driven check that failed
on every release-plan push — noise the user rejected.
