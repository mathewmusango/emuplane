---
sidebar_position: 25
title: WAF v2 coverage
---

Every WAF v2 operation the emulator advertises, and what Emuplane does with it.
There is no console action: WebACLs, IP sets, regex pattern sets, rule groups,
associations and tags are managed over the wire. LockToken rotation is enforced
on the operations that check it and is always sent as a real client would.

The table is generated from the operation list; every row names the test that
exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **29**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **29**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **12**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/29) · CLI 🔴 Not started (0/29)

- Group: **Core** · operations: **29** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateWebACL` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `GetWebACL` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `UpdateWebACL` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `DeleteWebACL` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `ListWebACLs` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `AssociateWebACL` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `DisassociateWebACL` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `GetWebACLForResource` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `ListResourcesForWebACL` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `CreateIPSet` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `GetIPSet` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `UpdateIPSet` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `DeleteIPSet` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `ListIPSets` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `CreateRegexPatternSet` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `GetRegexPatternSet` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `UpdateRegexPatternSet` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `DeleteRegexPatternSet` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `ListRegexPatternSets` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `CreateRuleGroup` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `GetRuleGroup` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `UpdateRuleGroup` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `DeleteRuleGroup` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `ListRuleGroups` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `CheckCapacity` | N/A | not yet | tests/control/test_wafv2_operations.py |
| `DescribeManagedRuleGroup` | N/A | not yet | tests/control/test_wafv2_operations.py |

<!-- coverage:end -->
