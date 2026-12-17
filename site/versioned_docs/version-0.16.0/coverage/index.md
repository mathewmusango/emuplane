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

**87 services** · 2585 operations · 2583 tested · 2 blocked. Each page names the test behind every operation it counts.

**Coverage journey**: GUI — 🟢 every non-CLI operation is shown in the console, 🟡 started, 🔴 not started. CLI — 🟢 every operation has a CLI, catalogue or GUI path, 🟡 started, 🔴 not started.

| Group | Services | Operations | Tested | Blocked | GUI | CLI |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| [Core](core/index.md) | 44 | 1289 | 1289 | 0 | 🟡 In progress — 🟢 12 · 🟡 0 · 🔴 32 | 🟡 In progress — 🟢 16 · 🟡 0 · 🔴 28 |
| [Extended](extended/index.md) | 4 | 166 | 166 | 0 | 🔴 Not started — 🟢 0 · 🟡 0 · 🔴 4 | 🟡 In progress — 🟢 2 · 🟡 0 · 🔴 2 |
| [Infrastructure](infrastructure/index.md) | 34 | 1106 | 1104 | 2 | 🟡 In progress — 🟢 8 · 🟡 0 · 🔴 26 | 🟡 In progress — 🟢 9 · 🟡 1 · 🔴 24 |
| [CloudFormation](cloudformation/index.md) | 5 | 24 | 24 | 0 | 🔴 Not started — 🟢 0 · 🟡 0 · 🔴 5 | 🔴 Not started — 🟢 0 · 🟡 0 · 🔴 5 |

<!-- coverage-index:end -->
