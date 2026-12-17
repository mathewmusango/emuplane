---
sidebar_position: 66
title: Amazon Route 53 coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **19**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **19**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **19**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **9**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (0/0) · CLI 🟢 Complete (19/19)

- Group: **Infrastructure** · operations: **19** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateHostedZone` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `GetHostedZone` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `DeleteHostedZone` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `ListHostedZones` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `ListHostedZonesByName` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `UpdateHostedZoneComment` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `AssociateVPCWithHostedZone` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `DisassociateVPCFromHostedZone` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `ListHostedZonesByVPC` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `ChangeResourceRecordSets` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `ListResourceRecordSets` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `GetChange` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `CreateHealthCheck` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `GetHealthCheck` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `DeleteHealthCheck` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `ListHealthChecks` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `UpdateHealthCheck` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `ChangeTagsForResource` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |
| `ListTagsForResource` | N/A | not a console action (zones and records are managed from a client) | tests/control/test_route53_operations.py |

<!-- coverage:end -->
