---
sidebar_position: 82
title: CloudFront coverage
---

Every CloudFront operation the emulator advertises, and what Emuplane does with it.
REST/XML under the `cloudfront` scope; an update or delete sends the `ETag` the
previous read answered as `If-Match`, and a stale one is refused. The console has its
own pages: Distributions, a distribution's General, Origins, Behaviors, Invalidations
and Tags tabs, Policies (origin request, response headers and cache, managed and
custom), Functions and Origin access controls. Every action is the same REST/XML call
a client uses: distributions can be enabled, disabled, commented and deleted here
(not created); invalidations, origin access controls, tags, policy create, edit and
delete and function publishes are written here; and functions are read here, with
function create, edit and delete wire-only (see limits).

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
- Console actions (`/api/exec`, the create page): **36** (plus `list-cache-policies`, `list-origin-request-policies`, `list-response-headers-policies`)
- Operations with an emuplane test: **93**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **36**
- Operations that are not console actions: **57**
- GET operations (Get/List/Head/Describe) shown in the console: **18** of **44**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (36/36) · CLI 🟢 Complete (93/93)

- Group: **Core** · operations: **93** · Console actions: **36**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateDistribution` | N/A | not a console action yet (a full distribution is created through the API; see limits) | tests/control/test_cloudfront_operations.py |
| `GetDistribution` | get-distribution | CloudFront page › Distribution › Summary | tests/control/test_cloudfront_operations.py |
| `GetDistributionConfig` | get-distribution-config | CloudFront page › Distribution › General, Origins and Behaviors | tests/control/test_cloudfront_operations.py |
| `ListDistributions` | list-distributions | CloudFront page › Distributions | tests/control/test_cloudfront_operations.py |
| `UpdateDistribution` | update-distribution | CloudFront page › Distribution › Enable, Disable or Edit comment | tests/control/test_cloudfront_operations.py |
| `DeleteDistribution` | delete-distribution | CloudFront page › Distributions › Delete | tests/control/test_cloudfront_operations.py |
| `AssociateDistributionWebACL` | N/A | not a console action yet (WAF association is wire-only) | tests/control/test_cloudfront_operations.py |
| `DisassociateDistributionWebACL` | N/A | not a console action yet (WAF association is wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateInvalidation` | create-invalidation | CloudFront page › Distribution › Invalidations › Create invalidation | tests/control/test_cloudfront_operations.py |
| `ListInvalidations` | list-invalidations | CloudFront page › Distribution › Invalidations | tests/control/test_cloudfront_operations.py |
| `GetInvalidation` | get-invalidation | CloudFront page › Distribution › Invalidations › View details | tests/control/test_cloudfront_operations.py |
| `CreateOriginAccessControl` | create-origin-access-control | CloudFront page › Origin access › Create access control | tests/control/test_cloudfront_operations.py |
| `GetOriginAccessControl` | get-origin-access-control | CloudFront page › Origin access › View details | tests/control/test_cloudfront_operations.py |
| `GetOriginAccessControlConfig` | get-origin-access-control-config | CloudFront page › Origin access › Edit | tests/control/test_cloudfront_operations.py |
| `ListOriginAccessControls` | list-origin-access-controls | CloudFront page › Origin access | tests/control/test_cloudfront_operations.py |
| `UpdateOriginAccessControl` | update-origin-access-control | CloudFront page › Origin access › Edit | tests/control/test_cloudfront_operations.py |
| `DeleteOriginAccessControl` | delete-origin-access-control | CloudFront page › Origin access › Delete | tests/control/test_cloudfront_operations.py |
| `CreateMonitoringSubscription` | N/A | not a console action yet (real-time metrics subscriptions are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetMonitoringSubscription` | N/A | not a console action yet (real-time metrics subscriptions are wire-only) | tests/control/test_cloudfront_operations.py |
| `DeleteMonitoringSubscription` | N/A | not a console action yet (real-time metrics subscriptions are wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateFunction` | N/A | not a console action in this slice (create, edit and delete a function over the API) | tests/control/test_cloudfront_operations.py |
| `DeleteFunction` | N/A | not a console action in this slice (create, edit and delete a function over the API) | tests/control/test_cloudfront_operations.py |
| `DescribeFunction` | describe-function | CloudFront page › Function details | tests/control/test_cloudfront_operations.py |
| `GetFunction` | get-function | CloudFront page › Function details › Function code | tests/control/test_cloudfront_operations.py |
| `ListFunctions` | list-functions | CloudFront page › Functions | tests/control/test_cloudfront_operations.py |
| `PublishFunction` | publish-function | CloudFront page › Functions › Publish | tests/control/test_cloudfront_operations.py |
| `UpdateFunction` | N/A | not a console action in this slice (create, edit and delete a function over the API) | tests/control/test_cloudfront_operations.py |
| `CreateKeyValueStore` | N/A | not a console action (the key value store data plane has its own coverage page; management is wire-only) | tests/control/test_cloudfront_operations.py |
| `DescribeKeyValueStore` | N/A | not a console action (the key value store data plane has its own coverage page; management is wire-only) | tests/control/test_cloudfront_operations.py |
| `ListKeyValueStores` | N/A | not a console action (the key value store data plane has its own coverage page; management is wire-only) | tests/control/test_cloudfront_operations.py |
| `UpdateKeyValueStore` | N/A | not a console action (the key value store data plane has its own coverage page; management is wire-only) | tests/control/test_cloudfront_operations.py |
| `DeleteKeyValueStore` | N/A | not a console action (the key value store data plane has its own coverage page; management is wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateCachePolicy` | create-cache-policy | CloudFront page › Policies › Cache › Create policy | tests/control/test_cloudfront_operations.py |
| `GetCachePolicy` | get-cache-policy | CloudFront page › Policies › Cache › View details | tests/control/test_cloudfront_operations.py |
| `GetCachePolicyConfig` | get-cache-policy-config | CloudFront page › Policies › Cache › View details | tests/control/test_cloudfront_operations.py |
| `UpdateCachePolicy` | update-cache-policy | CloudFront page › Policies › Cache › Edit | tests/control/test_cloudfront_operations.py |
| `DeleteCachePolicy` | delete-cache-policy | CloudFront page › Policies › Cache › Delete | tests/control/test_cloudfront_operations.py |
| `ListDistributionsByCachePolicyId` | N/A | not a console action yet (the list-distributions-by-policy call is wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateOriginRequestPolicy` | create-origin-request-policy | CloudFront page › Policies › Origin request › Create policy | tests/control/test_cloudfront_operations.py |
| `GetOriginRequestPolicy` | get-origin-request-policy | CloudFront page › Policies › Origin request › View details | tests/control/test_cloudfront_operations.py |
| `GetOriginRequestPolicyConfig` | get-origin-request-policy-config | CloudFront page › Policies › Origin request › View details | tests/control/test_cloudfront_operations.py |
| `UpdateOriginRequestPolicy` | update-origin-request-policy | CloudFront page › Policies › Origin request › Edit | tests/control/test_cloudfront_operations.py |
| `DeleteOriginRequestPolicy` | delete-origin-request-policy | CloudFront page › Policies › Origin request › Delete | tests/control/test_cloudfront_operations.py |
| `ListDistributionsByOriginRequestPolicyId` | N/A | not a console action yet (the list-distributions-by-policy call is wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateResponseHeadersPolicy` | create-response-headers-policy | CloudFront page › Policies › Response headers › Create policy | tests/control/test_cloudfront_operations.py |
| `GetResponseHeadersPolicy` | get-response-headers-policy | CloudFront page › Policies › Response headers › View details | tests/control/test_cloudfront_operations.py |
| `GetResponseHeadersPolicyConfig` | get-response-headers-policy-config | CloudFront page › Policies › Response headers › View details | tests/control/test_cloudfront_operations.py |
| `UpdateResponseHeadersPolicy` | update-response-headers-policy | CloudFront page › Policies › Response headers › Edit | tests/control/test_cloudfront_operations.py |
| `DeleteResponseHeadersPolicy` | delete-response-headers-policy | CloudFront page › Policies › Response headers › Delete | tests/control/test_cloudfront_operations.py |
| `ListDistributionsByResponseHeadersPolicyId` | N/A | not a console action yet (the list-distributions-by-policy call is wire-only) | tests/control/test_cloudfront_operations.py |
| `CreatePublicKey` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetPublicKey` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetPublicKeyConfig` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `UpdatePublicKey` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `DeletePublicKey` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListPublicKeys` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateKeyGroup` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetKeyGroup` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetKeyGroupConfig` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `UpdateKeyGroup` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `DeleteKeyGroup` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListKeyGroups` | N/A | not a console action yet (public keys and key groups are wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateVpcOrigin` | N/A | not a console action yet (VPC origins are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetVpcOrigin` | N/A | not a console action yet (VPC origins are wire-only) | tests/control/test_cloudfront_operations.py |
| `UpdateVpcOrigin` | N/A | not a console action yet (VPC origins are wire-only) | tests/control/test_cloudfront_operations.py |
| `DeleteVpcOrigin` | N/A | not a console action yet (VPC origins are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListVpcOrigins` | N/A | not a console action yet (VPC origins are wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateConnectionGroup` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetConnectionGroup` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetConnectionGroupByRoutingEndpoint` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `UpdateConnectionGroup` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `DeleteConnectionGroup` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListConnectionGroups` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateDistributionTenant` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetDistributionTenant` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetDistributionTenantByDomain` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `UpdateDistributionTenant` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `DeleteDistributionTenant` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListDistributionTenants` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListDistributionTenantsByCustomization` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `AssociateDistributionTenantWebACL` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `DisassociateDistributionTenantWebACL` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `CreateInvalidationForDistributionTenant` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetInvalidationForDistributionTenant` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListInvalidationsForDistributionTenant` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `VerifyDnsConfiguration` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `GetManagedCertificateDetails` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListDomainConflicts` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `UpdateDomainAssociation` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `ListDistributionsByConnectionMode` | N/A | not a console action yet (SaaS Manager multi-tenant distributions are wire-only) | tests/control/test_cloudfront_operations.py |
| `TagResource` | tag-resource | CloudFront page › Distribution › Tags › Manage tags | tests/control/test_cloudfront_operations.py |
| `UntagResource` | untag-resource | CloudFront page › Distribution › Tags › Manage tags | tests/control/test_cloudfront_operations.py |
| `ListTagsForResource` | list-tags | CloudFront page › Distribution › Tags | tests/control/test_cloudfront_operations.py |


### Implemented beyond the advertised row

| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `ListOriginRequestPolicies` | list-origin-request-policies | CloudFront page › Policies › Origin request | tests/control/test_cloudfront_console.py |
| `ListResponseHeadersPolicies` | list-response-headers-policies | CloudFront page › Policies › Response headers | tests/control/test_cloudfront_console.py |
| `ListCachePolicies` | list-cache-policies | CloudFront page › Policies › Cache | tests/control/test_cloudfront_console.py |

<!-- coverage:end -->
