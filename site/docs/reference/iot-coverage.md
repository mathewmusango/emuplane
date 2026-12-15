---
sidebar_position: 81
title: IoT Core coverage
---

Every IoT Core operation the emulator advertises, and what Emuplane does with it.
The control plane is REST-style — the verb and path select the action — signed with
the `iot` scope; `Publish` and the retained-message reads are the `iot-data` plane.
The README row's own "76 operations" counts `MQTT-over-WebSocket pub/sub`, which is
a transport rather than a callable operation, so the ledger excludes it and names
the row's `Publish (HTTP)` as `Publish`: 75 callable operations.

Certificates are real X.509. The suite builds its own CA and a verification
certificate whose CN is the account's registration code, registers the CA, and
issues leaves with it for `RegisterCertificate` and
`RegisterCertificateWithoutCA`; `CreateCertificateFromCsr` signs a locally generated
CSR with the emulator's local CA. Policy attachment needs a certificate target, and
a custom domain configuration needs an ACM certificate, which the delete test
requests. Rule actions carry a role ARN that the live `AUTH=true` evaluator
resolves, so the suite creates that IAM role; the in-process stand-in does not
check it. Delete tests create their own resource and update tests restore the
stable record.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **75**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **75**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **30**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/75) · CLI 🔴 Not started (0/75)

- Group: **Infrastructure** · operations: **75** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateThing` | N/A | not yet | tests/control/test_iot_operations.py |
| `DescribeThing` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListThings` | N/A | not yet | tests/control/test_iot_operations.py |
| `UpdateThing` | N/A | not yet | tests/control/test_iot_operations.py |
| `DeleteThing` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateThingType` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateThingGroup` | N/A | not yet | tests/control/test_iot_operations.py |
| `AddThingToThingGroup` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListThingsInThingGroup` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListThingGroupsForThing` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateKeysAndCertificate` | N/A | not yet | tests/control/test_iot_operations.py |
| `RegisterCertificate` | N/A | not yet | tests/control/test_iot_operations.py |
| `RegisterCertificateWithoutCA` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateCertificateFromCsr` | N/A | not yet | tests/control/test_iot_operations.py |
| `UpdateCertificate` | N/A | not yet | tests/control/test_iot_operations.py |
| `DeleteCertificate` | N/A | not yet | tests/control/test_iot_operations.py |
| `GetRegistrationCode` | N/A | not yet | tests/control/test_iot_operations.py |
| `DeleteRegistrationCode` | N/A | not yet | tests/control/test_iot_operations.py |
| `RegisterCACertificate` | N/A | not yet | tests/control/test_iot_operations.py |
| `DescribeCACertificate` | N/A | not yet | tests/control/test_iot_operations.py |
| `UpdateCACertificate` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListCACertificates` | N/A | not yet | tests/control/test_iot_operations.py |
| `DeleteCACertificate` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListCertificatesByCA` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateProvisioningTemplate` | N/A | not yet | tests/control/test_iot_operations.py |
| `DescribeProvisioningTemplate` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListProvisioningTemplates` | N/A | not yet | tests/control/test_iot_operations.py |
| `UpdateProvisioningTemplate` | N/A | not yet | tests/control/test_iot_operations.py |
| `DeleteProvisioningTemplate` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateProvisioningTemplateVersion` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListProvisioningTemplateVersions` | N/A | not yet | tests/control/test_iot_operations.py |
| `DescribeProvisioningTemplateVersion` | N/A | not yet | tests/control/test_iot_operations.py |
| `DeleteProvisioningTemplateVersion` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateProvisioningClaim` | N/A | not yet | tests/control/test_iot_operations.py |
| `AttachThingPrincipal` | N/A | not yet | tests/control/test_iot_operations.py |
| `DetachThingPrincipal` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListThingPrincipals` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListPrincipalThings` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreatePolicy` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreatePolicyVersion` | N/A | not yet | tests/control/test_iot_operations.py |
| `SetDefaultPolicyVersion` | N/A | not yet | tests/control/test_iot_operations.py |
| `AttachPolicy` | N/A | not yet | tests/control/test_iot_operations.py |
| `DetachPolicy` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListAttachedPolicies` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListTargetsForPolicy` | N/A | not yet | tests/control/test_iot_operations.py |
| `AttachPrincipalPolicy` | N/A | not yet | tests/control/test_iot_operations.py |
| `DetachPrincipalPolicy` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListPrincipalPolicies` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListPolicyPrincipals` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateTopicRule` | N/A | not yet | tests/control/test_iot_operations.py |
| `GetTopicRule` | N/A | not yet | tests/control/test_iot_operations.py |
| `ReplaceTopicRule` | N/A | not yet | tests/control/test_iot_operations.py |
| `DeleteTopicRule` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListTopicRules` | N/A | not yet | tests/control/test_iot_operations.py |
| `EnableTopicRule` | N/A | not yet | tests/control/test_iot_operations.py |
| `DisableTopicRule` | N/A | not yet | tests/control/test_iot_operations.py |
| `UpdateIndexingConfiguration` | N/A | not yet | tests/control/test_iot_operations.py |
| `GetIndexingConfiguration` | N/A | not yet | tests/control/test_iot_operations.py |
| `DescribeIndex` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListIndices` | N/A | not yet | tests/control/test_iot_operations.py |
| `SearchIndex` | N/A | not yet | tests/control/test_iot_operations.py |
| `DescribeEndpoint` | N/A | not yet | tests/control/test_iot_operations.py |
| `Publish` | N/A | not yet | tests/control/test_iot_operations.py |
| `GetRetainedMessage` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListRetainedMessages` | N/A | not yet | tests/control/test_iot_operations.py |
| `DescribeEventConfigurations` | N/A | not yet | tests/control/test_iot_operations.py |
| `UpdateEventConfigurations` | N/A | not yet | tests/control/test_iot_operations.py |
| `CreateDomainConfiguration` | N/A | not yet | tests/control/test_iot_operations.py |
| `DescribeDomainConfiguration` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListDomainConfigurations` | N/A | not yet | tests/control/test_iot_operations.py |
| `UpdateDomainConfiguration` | N/A | not yet | tests/control/test_iot_operations.py |
| `DeleteDomainConfiguration` | N/A | not yet | tests/control/test_iot_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_iot_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_iot_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_iot_operations.py |

<!-- coverage:end -->
