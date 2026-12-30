---
sidebar_position: 91
title: VPC Lattice coverage
---

Every VPC Lattice operation the emulator advertises, and what Emuplane does with it.
The API is REST-JSON routed on method + path under the `/servicenetworks`,
`/services`, `/servicenetworkserviceassociations`, `/authpolicy`,
`/accesslogsubscriptions` and `/tags/...` paths, and signed with the `vpc-lattice`
credential scope. There is no console action.

Listeners default to a fixed response and carry a default rule at priority 99999;
`BatchUpdateRule` applies a priority swap as one change and refuses a clash with a
409. Target groups and their targets are metadata records. An access log subscription
needs a destination that exists, so the suite creates an S3 bucket under the `s3`
scope. Stable names carry the read, list and tag rows; delete and update actions make
their own service network, service, association, listener, rule, target group,
subscription or policy so they do not disturb the stable resources.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **52**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **52**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **20**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/52) · CLI 🔴 Not started (0/52)

- Group: **Infrastructure** · operations: **52** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `BatchUpdateRule` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `CreateAccessLogSubscription` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `CreateListener` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `CreateRule` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `CreateService` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `CreateServiceNetwork` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `CreateServiceNetworkServiceAssociation` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `CreateServiceNetworkVpcAssociation` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `CreateTargetGroup` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteAccessLogSubscription` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteAuthPolicy` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteListener` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteResourcePolicy` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteRule` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteService` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteServiceNetwork` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteServiceNetworkServiceAssociation` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteServiceNetworkVpcAssociation` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeleteTargetGroup` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `DeregisterTargets` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetAccessLogSubscription` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetAuthPolicy` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetListener` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetResourcePolicy` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetRule` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetService` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetServiceNetwork` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetServiceNetworkServiceAssociation` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetServiceNetworkVpcAssociation` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `GetTargetGroup` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListAccessLogSubscriptions` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListListeners` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListRules` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListServiceNetworkServiceAssociations` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListServiceNetworkVpcAssociations` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListServiceNetworks` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListServices` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListTargetGroups` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `ListTargets` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `PutAuthPolicy` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `PutResourcePolicy` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `RegisterTargets` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `UpdateAccessLogSubscription` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `UpdateListener` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `UpdateRule` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `UpdateService` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `UpdateServiceNetwork` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `UpdateServiceNetworkVpcAssociation` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |
| `UpdateTargetGroup` | N/A | not yet | tests/control/test_vpc_lattice_operations.py |

<!-- coverage:end -->
