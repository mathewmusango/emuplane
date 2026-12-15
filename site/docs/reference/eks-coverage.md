---
sidebar_position: 78
title: Amazon EKS coverage
---

Every EKS operation the emulator advertises, and what Emuplane does with it. The
service is REST/JSON under `/clusters`, signed with the `eks` credential scope.
There is no console action: clusters and their children are driven over the wire.

A cluster is a record and settles `ACTIVE` whether or not a k3s container came up,
so the tests read and write the control plane rather than a Kubernetes API.
Nodegroups, addons, access entries, access-policy associations, OIDC identity
provider configurations and pod identity associations are records too, and a
cluster delete takes its children with it. The API allows one encryption
configuration and one OIDC identity provider per cluster, which is why the tests
use a separate cluster for each.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **34**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **34**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **14**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/34) · CLI 🔴 Not started (0/34)

- Group: **Infrastructure** · operations: **34** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateCluster` | N/A | not yet | tests/control/test_eks_operations.py |
| `DescribeCluster` | N/A | not yet | tests/control/test_eks_operations.py |
| `ListClusters` | N/A | not yet | tests/control/test_eks_operations.py |
| `DeleteCluster` | N/A | not yet | tests/control/test_eks_operations.py |
| `CreateNodegroup` | N/A | not yet | tests/control/test_eks_operations.py |
| `DescribeNodegroup` | N/A | not yet | tests/control/test_eks_operations.py |
| `ListNodegroups` | N/A | not yet | tests/control/test_eks_operations.py |
| `DeleteNodegroup` | N/A | not yet | tests/control/test_eks_operations.py |
| `CreateAddon` | N/A | not yet | tests/control/test_eks_operations.py |
| `DescribeAddon` | N/A | not yet | tests/control/test_eks_operations.py |
| `ListAddons` | N/A | not yet | tests/control/test_eks_operations.py |
| `UpdateAddon` | N/A | not yet | tests/control/test_eks_operations.py |
| `DeleteAddon` | N/A | not yet | tests/control/test_eks_operations.py |
| `AssociateEncryptionConfig` | N/A | not yet | tests/control/test_eks_operations.py |
| `CreateAccessEntry` | N/A | not yet | tests/control/test_eks_operations.py |
| `DescribeAccessEntry` | N/A | not yet | tests/control/test_eks_operations.py |
| `ListAccessEntries` | N/A | not yet | tests/control/test_eks_operations.py |
| `UpdateAccessEntry` | N/A | not yet | tests/control/test_eks_operations.py |
| `DeleteAccessEntry` | N/A | not yet | tests/control/test_eks_operations.py |
| `AssociateAccessPolicy` | N/A | not yet | tests/control/test_eks_operations.py |
| `DisassociateAccessPolicy` | N/A | not yet | tests/control/test_eks_operations.py |
| `ListAssociatedAccessPolicies` | N/A | not yet | tests/control/test_eks_operations.py |
| `AssociateIdentityProviderConfig` | N/A | not yet | tests/control/test_eks_operations.py |
| `DescribeIdentityProviderConfig` | N/A | not yet | tests/control/test_eks_operations.py |
| `DisassociateIdentityProviderConfig` | N/A | not yet | tests/control/test_eks_operations.py |
| `ListIdentityProviderConfigs` | N/A | not yet | tests/control/test_eks_operations.py |
| `CreatePodIdentityAssociation` | N/A | not yet | tests/control/test_eks_operations.py |
| `DescribePodIdentityAssociation` | N/A | not yet | tests/control/test_eks_operations.py |
| `ListPodIdentityAssociations` | N/A | not yet | tests/control/test_eks_operations.py |
| `UpdatePodIdentityAssociation` | N/A | not yet | tests/control/test_eks_operations.py |
| `DeletePodIdentityAssociation` | N/A | not yet | tests/control/test_eks_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_eks_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_eks_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_eks_operations.py |

<!-- coverage:end -->
