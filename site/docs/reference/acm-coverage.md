---
sidebar_position: 16
title: ACM coverage
---

Every ACM operation the emulator advertises, and what Emuplane does with it.
There is no console action: certificates are requested, imported and tagged over
the wire, and every advertised operation is exercised by the API tests.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **12**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **12**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **12**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **4**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (0/0) · CLI 🟢 Complete (12/12)

- Group: **Core** · operations: **12** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `RequestCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `DescribeCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `ListCertificates` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `DeleteCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `GetCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `ImportCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `AddTagsToCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `RemoveTagsFromCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `ListTagsForCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `UpdateCertificateOptions` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `RenewCertificate` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |
| `ResendValidationEmail` | N/A | not a console action (certificates are requested and managed from a client) | tests/control/test_acm_operations.py |

<!-- coverage:end -->
