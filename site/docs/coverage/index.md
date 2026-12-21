---
title: Coverage
sidebar_position: 1
---

Every operation the emulator advertises, service by service, with the test behind each
one. A page counts only what the emulator's own operation list carries, so a service
that answers APIs gets a page here rather than a promise.

The map is grouped the way the emulator groups its services. Open a group for the
services and their counts, and a service for its operations, the console actions and
the test behind every row. This page and the group pages are generated from
`coverage/*.json` by the same script that renders the service pages, so a new service
never means editing a list by hand.

```bash
npm run coverage   # regenerates this map and every service page
```

<!-- coverage-index:begin -->

**93 services** · 2806 operations · 2804 tested · 2 blocked. Each page names the test behind every operation it counts.

**Coverage journey**: GUI — 🟢 every non-CLI operation is shown in the console, 🟡 started, 🔴 not started. CLI — 🟢 every operation has a CLI, catalogue or GUI path, 🟡 started, 🔴 not started.

| Group | Services | Operations | Tested | Blocked | GUI | CLI |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| [Core](core/index.md) | 45 | 1317 | 1317 | 0 | 🟡 In progress — 🟢 10 · 🟡 5 · 🔴 30 | 🟡 In progress — 🟢 19 · 🟡 0 · 🔴 26 |
| [Extended](extended/index.md) | 6 | 198 | 198 | 0 | 🔴 Not started — 🟢 0 · 🟡 0 · 🔴 6 | 🟡 In progress — 🟢 2 · 🟡 0 · 🔴 4 |
| [Infrastructure](infrastructure/index.md) | 37 | 1267 | 1265 | 2 | 🟡 In progress — 🟢 6 · 🟡 1 · 🔴 30 | 🟡 In progress — 🟢 9 · 🟡 1 · 🔴 27 |
| [CloudFormation](cloudformation/index.md) | 5 | 24 | 24 | 0 | 🔴 Not started — 🟢 0 · 🟡 0 · 🔴 5 | 🔴 Not started — 🟢 0 · 🟡 0 · 🔴 5 |

<!-- coverage-index:end -->
