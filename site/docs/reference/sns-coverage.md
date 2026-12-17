---
sidebar_position: 9
title: SNS coverage
---

Every SNS operation the emulator advertises, and what Emuplane does with it.
The console page is read-only today; create, delete and publish are catalogue
actions reachable through `/api/exec`, while subscriptions, attributes,
permissions, platform applications and endpoints and tags are reachable over the
wire and are exercised by the API tests.

The table is generated from the emulator's own operation list; the console column
names the page or `/api/exec` action that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **28**
- Console actions (`/api/exec`, the create page): **3**
- Operations with an emuplane test: **28**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **25**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **9**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/3) · CLI 🟢 Complete (28/28)

- Group: **Core** · operations: **28** · Console actions: **3**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateTopic` | create-topic | not yet | tests/control/test_sns_operations.py |
| `DeleteTopic` | delete-topic | not yet | tests/control/test_sns_operations.py |
| `ListTopics` | N/A | not a console action | tests/control/test_sns_operations.py |
| `GetTopicAttributes` | N/A | not a console action | tests/control/test_sns_operations.py |
| `SetTopicAttributes` | N/A | not a console action | tests/control/test_sns_operations.py |
| `AddPermission` | N/A | not a console action | tests/control/test_sns_operations.py |
| `RemovePermission` | N/A | not a console action | tests/control/test_sns_operations.py |
| `Subscribe` | N/A | not a console action | tests/control/test_sns_operations.py |
| `Unsubscribe` | N/A | not a console action | tests/control/test_sns_operations.py |
| `ListSubscriptions` | N/A | not a console action | tests/control/test_sns_operations.py |
| `ListSubscriptionsByTopic` | N/A | not a console action | tests/control/test_sns_operations.py |
| `GetSubscriptionAttributes` | N/A | not a console action | tests/control/test_sns_operations.py |
| `SetSubscriptionAttributes` | N/A | not a console action | tests/control/test_sns_operations.py |
| `ConfirmSubscription` | N/A | not a console action | tests/control/test_sns_operations.py |
| `Publish` | publish | not yet | tests/control/test_sns_operations.py |
| `PublishBatch` | N/A | not a console action | tests/control/test_sns_operations.py |
| `TagResource` | N/A | not a console action | tests/control/test_sns_operations.py |
| `UntagResource` | N/A | not a console action | tests/control/test_sns_operations.py |
| `ListTagsForResource` | N/A | not a console action | tests/control/test_sns_operations.py |
| `CreatePlatformApplication` | N/A | not a console action | tests/control/test_sns_operations.py |
| `ListPlatformApplications` | N/A | not a console action | tests/control/test_sns_operations.py |
| `GetPlatformApplicationAttributes` | N/A | not a console action | tests/control/test_sns_operations.py |
| `SetPlatformApplicationAttributes` | N/A | not a console action | tests/control/test_sns_operations.py |
| `CreatePlatformEndpoint` | N/A | not a console action | tests/control/test_sns_operations.py |
| `GetEndpointAttributes` | N/A | not a console action | tests/control/test_sns_operations.py |
| `SetEndpointAttributes` | N/A | not a console action | tests/control/test_sns_operations.py |
| `DeleteEndpoint` | N/A | not a console action | tests/control/test_sns_operations.py |
| `DeletePlatformApplication` | N/A | not a console action | tests/control/test_sns_operations.py |

<!-- coverage:end -->
