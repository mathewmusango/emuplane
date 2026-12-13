---
applyTo: "charts/**/*.yaml,charts/**/*.yml,charts/**/*.tpl,charts/**/*.json"
---

# Helm charts

- Two charts: `charts/emuplane` (bootstrap Job, gateway, console) and `charts/ministack`. Values keys are `web:`, `gateway:`, `bootstrap:`.
- A component chart has no `enabled`; the umbrella switches one off with a `condition:` in `Chart.yaml`.
- Every chart carries a `.helmignore` naming `values.local.yaml` and `values.lab.yaml`, and the umbrella's `Chart.lock` is tracked.
- A chart version is a release unit: `units.py` checks every `Chart.yaml` version and dependency pin, and a test ties the umbrella to `site/versions.json[0]`.
- NetworkPolicy rules are values (`networkPolicy.ingress`/`egress`, `allowedNamespaces`). An explicit empty list means deny; an omitted key means unrestricted.
- PSS and AppArmor are values. An empty `appArmorProfile` runs on a node without AppArmor; `Unconfined` fails `baseline`.
- Render both shapes with `helm template` and run `python3 scripts/checks/ci_local.py --changed` before pushing.
