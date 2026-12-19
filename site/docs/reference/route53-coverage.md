---
sidebar_position: 66
title: Amazon Route 53 coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **19**
- Console actions (`/api/exec`, the create page): **10**
- Operations with an emuplane test: **19**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **10**
- Operations that are not console actions: **1**
- Operations pending a console action: **8**
- GET operations (Get/List/Head/Describe) shown in the console: **5** of **9**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟡 In progress (10/18) · CLI 🟢 Complete (19/19)

- Group: **Infrastructure** · operations: **19** · Console actions: **10**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateHostedZone` | create-hosted-zone | Route 53 page › Create hosted zone | tests/control/test_route53_operations.py |
| `GetHostedZone` | get-hosted-zone | Route 53 page › Hosted zone › Hosted zone details | tests/control/test_route53_operations.py |
| `DeleteHostedZone` | delete-hosted-zone | Route 53 page › Hosted zones › Delete | tests/control/test_route53_operations.py |
| `ListHostedZones` | list-hosted-zones | Route 53 page › Hosted zones | tests/control/test_route53_operations.py |
| `ListHostedZonesByName` | N/A | not a console action (the console lists every zone with ListHostedZones) | tests/control/test_route53_operations.py |
| `UpdateHostedZoneComment` | update-hosted-zone-comment | Route 53 page › Hosted zone › Hosted zone details › Edit description | tests/control/test_route53_operations.py |
| `AssociateVPCWithHostedZone` | N/A | not covered yet (private-zone VPC associations are managed from a client) | tests/control/test_route53_operations.py |
| `DisassociateVPCFromHostedZone` | N/A | not covered yet (private-zone VPC associations are managed from a client) | tests/control/test_route53_operations.py |
| `ListHostedZonesByVPC` | N/A | not covered yet (private-zone VPC associations are managed from a client) | tests/control/test_route53_operations.py |
| `ChangeResourceRecordSets` | change-resource-record-sets | Route 53 page › Hosted zone › Record sets › Create, Edit or Delete record | tests/control/test_route53_operations.py |
| `ListResourceRecordSets` | list-resource-record-sets | Route 53 page › Hosted zone › Record sets | tests/control/test_route53_operations.py |
| `GetChange` | get-change | Route 53 page › Hosted zone › Record sets › Check status | tests/control/test_route53_operations.py |
| `CreateHealthCheck` | N/A | not covered yet (health checks are a wire-only surface) | tests/control/test_route53_operations.py |
| `GetHealthCheck` | N/A | not covered yet (health checks are a wire-only surface) | tests/control/test_route53_operations.py |
| `DeleteHealthCheck` | N/A | not covered yet (health checks are a wire-only surface) | tests/control/test_route53_operations.py |
| `ListHealthChecks` | N/A | not covered yet (health checks are a wire-only surface) | tests/control/test_route53_operations.py |
| `UpdateHealthCheck` | N/A | not covered yet (health checks are a wire-only surface) | tests/control/test_route53_operations.py |
| `ChangeTagsForResource` | change-tags-for-resource | Route 53 page › Hosted zone › Tags › Edit tags | tests/control/test_route53_operations.py |
| `ListTagsForResource` | list-tags-for-resource | Route 53 page › Hosted zone › Tags | tests/control/test_route53_operations.py |

<!-- coverage:end -->
