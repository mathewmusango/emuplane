---
title: Lambda Web Functions coverage
sidebar_position: 88
---

Every Lambda Web Functions operation the emulator advertises, and what Emuplane does
with it. The control plane is REST-JSON under `/2025-03-07/`, signed with the
`lambda-web` credential scope and routed by the emulator's Lambda service to its
lambda-web module. There is no console action.

The tests cover the management API only: no revision's HTTP server is started and the
endpoint domains are not called. A revision references a zip object in S3 and an IAM
role that trusts `lambda.amazonaws.com`, so the suite creates a bucket, an object and
a role of its own; delete actions create their own function, endpoint or revision.

The table is generated from the emulator's own operation list; every row names the
test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **20**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **20**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **9**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/20) · CLI 🔴 Not started (0/20)

- Group: **Core** · operations: **20** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateWebFunction` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `CreateWebFunctionEndpoint` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `CreateWebFunctionRevision` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `DeleteResourcePolicy` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `DeleteWebFunction` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `DeleteWebFunctionEndpoint` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `DeleteWebFunctionRevision` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `GetResourcePolicy` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `GetWebAccountSettings` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `GetWebFunction` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `GetWebFunctionEndpoint` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `GetWebFunctionRevision` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `ListTags` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `ListWebFunctionEndpoints` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `ListWebFunctionRevisions` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `ListWebFunctions` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `PutResourcePolicy` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_lambda_web_operations.py |
| `UpdateWebFunctionEndpoint` | N/A | not yet | tests/control/test_lambda_web_operations.py |

<!-- coverage:end -->
