---
sidebar_position: 82
title: CloudFront coverage
---

Every CloudFront operation the emulator advertises, and what Emuplane does with it.
REST/XML under the `cloudfront` scope; an update or delete sends the `ETag` the
previous read answered as `If-Match`, and a stale one is refused. There is no console
action.

Distribution tenants can only attach to a `tenant-only` distribution, so the suite
keeps one of those beside the ordinary distribution; a VPC origin must name an EC2
instance or load balancer that exists, so the suite launches an instance through the
`ec2` query protocol; and a tenant's managed certificate is minted from its
`ManagedCertificateRequest`. Delete tests create their own resource and disable it
first, and update tests restore the stable record. The key value store's data plane
has its own page and test module.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **93**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **93**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **44**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/93) · CLI 🔴 Not started (0/93)

- Group: **Core** · operations: **93** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateDistribution` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetDistribution` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetDistributionConfig` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListDistributions` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateDistribution` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteDistribution` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `AssociateDistributionWebACL` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DisassociateDistributionWebACL` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateInvalidation` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListInvalidations` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetInvalidation` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateOriginAccessControl` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetOriginAccessControl` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetOriginAccessControlConfig` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListOriginAccessControls` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateOriginAccessControl` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteOriginAccessControl` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateMonitoringSubscription` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetMonitoringSubscription` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteMonitoringSubscription` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateFunction` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteFunction` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DescribeFunction` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetFunction` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListFunctions` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `PublishFunction` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateFunction` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateKeyValueStore` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DescribeKeyValueStore` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListKeyValueStores` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateKeyValueStore` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteKeyValueStore` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateCachePolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetCachePolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetCachePolicyConfig` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateCachePolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteCachePolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListDistributionsByCachePolicyId` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateOriginRequestPolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetOriginRequestPolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetOriginRequestPolicyConfig` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateOriginRequestPolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteOriginRequestPolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListDistributionsByOriginRequestPolicyId` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateResponseHeadersPolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetResponseHeadersPolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetResponseHeadersPolicyConfig` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateResponseHeadersPolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteResponseHeadersPolicy` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListDistributionsByResponseHeadersPolicyId` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreatePublicKey` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetPublicKey` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetPublicKeyConfig` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdatePublicKey` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeletePublicKey` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListPublicKeys` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateKeyGroup` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetKeyGroup` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetKeyGroupConfig` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateKeyGroup` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteKeyGroup` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListKeyGroups` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateVpcOrigin` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetVpcOrigin` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateVpcOrigin` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteVpcOrigin` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListVpcOrigins` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateConnectionGroup` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetConnectionGroup` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetConnectionGroupByRoutingEndpoint` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateConnectionGroup` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteConnectionGroup` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListConnectionGroups` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateDistributionTenant` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetDistributionTenant` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetDistributionTenantByDomain` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateDistributionTenant` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DeleteDistributionTenant` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListDistributionTenants` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListDistributionTenantsByCustomization` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `AssociateDistributionTenantWebACL` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `DisassociateDistributionTenantWebACL` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `CreateInvalidationForDistributionTenant` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetInvalidationForDistributionTenant` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListInvalidationsForDistributionTenant` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `VerifyDnsConfiguration` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `GetManagedCertificateDetails` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListDomainConflicts` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UpdateDomainAssociation` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListDistributionsByConnectionMode` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_cloudfront_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_cloudfront_operations.py |

<!-- coverage:end -->
