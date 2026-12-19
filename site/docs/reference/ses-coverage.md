---
sidebar_position: 29
title: SES coverage
---

Every SES (v1) operation the emulator advertises, and what Emuplane does with it.
There is no console action: identities, sends, configuration sets, templates and
receipt rule sets are driven over the wire. Emails are stored in memory and never
sent; the sender must be verified, and a sandboxed account may only reach verified
or `@simulator.amazonses.com` recipients.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **39**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **39**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **14**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/39) · CLI 🔴 Not started (0/39)

- Group: **Core** · operations: **39** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `SendEmail` | N/A | not yet | tests/control/test_ses_operations.py |
| `SendRawEmail` | N/A | not yet | tests/control/test_ses_operations.py |
| `SendTemplatedEmail` | N/A | not yet | tests/control/test_ses_operations.py |
| `SendBulkTemplatedEmail` | N/A | not yet | tests/control/test_ses_operations.py |
| `VerifyEmailIdentity` | N/A | not yet | tests/control/test_ses_operations.py |
| `VerifyEmailAddress` | N/A | not yet | tests/control/test_ses_operations.py |
| `VerifyDomainIdentity` | N/A | not yet | tests/control/test_ses_operations.py |
| `VerifyDomainDkim` | N/A | not yet | tests/control/test_ses_operations.py |
| `ListIdentities` | N/A | not yet | tests/control/test_ses_operations.py |
| `ListVerifiedEmailAddresses` | N/A | not yet | tests/control/test_ses_operations.py |
| `GetIdentityVerificationAttributes` | N/A | not yet | tests/control/test_ses_operations.py |
| `GetIdentityDkimAttributes` | N/A | not yet | tests/control/test_ses_operations.py |
| `DeleteIdentity` | N/A | not yet | tests/control/test_ses_operations.py |
| `GetSendQuota` | N/A | not yet | tests/control/test_ses_operations.py |
| `GetSendStatistics` | N/A | not yet | tests/control/test_ses_operations.py |
| `SetIdentityNotificationTopic` | N/A | not yet | tests/control/test_ses_operations.py |
| `SetIdentityFeedbackForwardingEnabled` | N/A | not yet | tests/control/test_ses_operations.py |
| `CreateConfigurationSet` | N/A | not yet | tests/control/test_ses_operations.py |
| `DeleteConfigurationSet` | N/A | not yet | tests/control/test_ses_operations.py |
| `DescribeConfigurationSet` | N/A | not yet | tests/control/test_ses_operations.py |
| `ListConfigurationSets` | N/A | not yet | tests/control/test_ses_operations.py |
| `CreateConfigurationSetEventDestination` | N/A | not yet | tests/control/test_ses_operations.py |
| `UpdateConfigurationSetEventDestination` | N/A | not yet | tests/control/test_ses_operations.py |
| `DeleteConfigurationSetEventDestination` | N/A | not yet | tests/control/test_ses_operations.py |
| `PutConfigurationSetDeliveryOptions` | N/A | not yet | tests/control/test_ses_operations.py |
| `CreateTemplate` | N/A | not yet | tests/control/test_ses_operations.py |
| `GetTemplate` | N/A | not yet | tests/control/test_ses_operations.py |
| `UpdateTemplate` | N/A | not yet | tests/control/test_ses_operations.py |
| `DeleteTemplate` | N/A | not yet | tests/control/test_ses_operations.py |
| `ListTemplates` | N/A | not yet | tests/control/test_ses_operations.py |
| `CreateReceiptRuleSet` | N/A | not yet | tests/control/test_ses_operations.py |
| `DescribeReceiptRuleSet` | N/A | not yet | tests/control/test_ses_operations.py |
| `ListReceiptRuleSets` | N/A | not yet | tests/control/test_ses_operations.py |
| `DeleteReceiptRuleSet` | N/A | not yet | tests/control/test_ses_operations.py |
| `SetActiveReceiptRuleSet` | N/A | not yet | tests/control/test_ses_operations.py |
| `DescribeActiveReceiptRuleSet` | N/A | not yet | tests/control/test_ses_operations.py |
| `CreateReceiptRule` | N/A | not yet | tests/control/test_ses_operations.py |
| `DescribeReceiptRule` | N/A | not yet | tests/control/test_ses_operations.py |
| `DeleteReceiptRule` | N/A | not yet | tests/control/test_ses_operations.py |

<!-- coverage:end -->
