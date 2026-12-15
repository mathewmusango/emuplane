---
sidebar_position: 30
title: SES v2 coverage
---

Every SES v2 operation the emulator advertises, and what Emuplane does with it.
The service speaks REST/JSON under `/v2/email/` and is signed with the `ses`
credential scope. There is no console action: identities, sends, configuration
sets, templates, tenants and dedicated IP pools are driven over the wire.

Identities are auto-verified, emails are stored in memory and never sent, and
templates are shared with SES v1, so a template created through either API
renders on a send from either one. A tenant association blocks the delete of the
resource it names until the association is removed, and a dedicated IP pool is a
record with no IP addresses behind it.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **46**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **46**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **16**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/46) · CLI 🔴 Not started (0/46)

- Group: **Core** · operations: **46** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `SendEmail` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `CreateEmailIdentity` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `GetEmailIdentity` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `DeleteEmailIdentity` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutEmailIdentityConfigurationSetAttributes` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListEmailIdentities` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `CreateConfigurationSet` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `GetConfigurationSet` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `DeleteConfigurationSet` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListConfigurationSets` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutConfigurationSetTrackingOptions` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutConfigurationSetDeliveryOptions` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutConfigurationSetReputationOptions` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutConfigurationSetSendingOptions` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutConfigurationSetSuppressionOptions` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutConfigurationSetVdmOptions` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutConfigurationSetArchivingOptions` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `CreateConfigurationSetEventDestination` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `GetConfigurationSetEventDestinations` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `UpdateConfigurationSetEventDestination` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `DeleteConfigurationSetEventDestination` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `CreateEmailTemplate` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `GetEmailTemplate` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `UpdateEmailTemplate` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `DeleteEmailTemplate` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListEmailTemplates` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `GetAccount` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutAccountDetails` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutAccountSuppressionAttributes` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListSuppressedDestinations` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `CreateTenant` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `GetTenant` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListTenants` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `DeleteTenant` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `CreateTenantResourceAssociation` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `DeleteTenantResourceAssociation` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListTenantResources` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListResourceTenants` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `PutTenantSuppressionAttributes` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `CreateDedicatedIpPool` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `GetDedicatedIpPool` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `ListDedicatedIpPools` | N/A | not yet | tests/control/test_sesv2_operations.py |
| `DeleteDedicatedIpPool` | N/A | not yet | tests/control/test_sesv2_operations.py |

<!-- coverage:end -->
