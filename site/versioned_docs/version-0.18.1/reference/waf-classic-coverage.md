---
sidebar_position: 24
title: WAF (Classic + Regional) coverage
---

AWS has deprecated WAF Classic; the emulator keeps this minimal v1 stub for compatibility.

WAF Classic and Regional are a minimal v1 stub. The emulator README summarises
this row rather than listing it, so the universe here is the 20 operations the
module implements explicitly: the 17 `List*` calls and `GetChangeToken` /
`GetChangeTokenStatus` / `GetPermissionPolicy`. The generic `Create*` /
`Update*` / `Delete*` / `Associate*` / `Put*` / tag families are stubs that mint
a ChangeToken; the tests pin them, but they have no enumerated operation names
and are not counted.

The table is generated from the operation list; every row names the test that
exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **20**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **20**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **20**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/20) · CLI 🔴 Not started (0/20)

- Group: **Core** · operations: **20** · Console actions: **0**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `ListActivatedRulesInRuleGroup` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListByteMatchSets` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListGeoMatchSets` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListIPSets` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListLoggingConfigurations` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListRateBasedRules` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListRegexMatchSets` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListRegexPatternSets` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListResourcesForWebACL` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListRuleGroups` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListRules` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListSizeConstraintSets` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListSqlInjectionMatchSets` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListSubscribedRuleGroups` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListWebACLs` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `ListXssMatchSets` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `GetChangeToken` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `GetChangeTokenStatus` | N/A | not yet | tests/control/test_waf_classic_operations.py |
| `GetPermissionPolicy` | N/A | not yet | tests/control/test_waf_classic_operations.py |

<!-- coverage:end -->
