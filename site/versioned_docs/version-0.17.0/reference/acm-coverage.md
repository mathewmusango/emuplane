---
sidebar_position: 16
title: ACM coverage
---

Every ACM operation the emulator advertises, and what Emuplane does with it.
The console has its own ACM pages: the certificate list (status, type, key
algorithm and expiry), a certificate's details, domains and validation records,
tags and PEM body, the Request certificate and Import certificate forms, and the
renew, resend validation email, update options, tag and delete actions.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **12**
- Console actions (`/api/exec`, the create page): **12**
- Operations with an emuplane test: **12**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **12**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **4** of **4**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (12/12) · CLI 🟢 Complete (12/12)

- Group: **Core** · operations: **12** · Console actions: **12**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `RequestCertificate` | request-certificate | ACM page › Certificates › Request certificate | tests/control/test_acm_operations.py |
| `DescribeCertificate` | describe-certificate | ACM page › Certificate › Details | tests/control/test_acm_operations.py |
| `ListCertificates` | list-certificates | ACM page › Certificates | tests/control/test_acm_operations.py |
| `DeleteCertificate` | delete-certificate | ACM page › Certificate › Delete certificate | tests/control/test_acm_operations.py |
| `GetCertificate` | get-certificate | ACM page › Certificate › Certificate body | tests/control/test_acm_operations.py |
| `ImportCertificate` | import-certificate | ACM page › Certificates › Import certificate | tests/control/test_acm_operations.py |
| `AddTagsToCertificate` | add-tags-to-certificate | ACM page › Certificate › Tags › Add tag | tests/control/test_acm_operations.py |
| `RemoveTagsFromCertificate` | remove-tags-from-certificate | ACM page › Certificate › Tags › Remove | tests/control/test_acm_operations.py |
| `ListTagsForCertificate` | list-tags-for-certificate | ACM page › Certificate › Tags | tests/control/test_acm_operations.py |
| `UpdateCertificateOptions` | update-certificate-options | ACM page › Certificate › Update certificate options | tests/control/test_acm_operations.py |
| `RenewCertificate` | renew-certificate | ACM page › Certificate › Renew certificate | tests/control/test_acm_operations.py |
| `ResendValidationEmail` | resend-validation-email | ACM page › Certificate › Resend validation email | tests/control/test_acm_operations.py |

<!-- coverage:end -->
