---
sidebar_position: 75
title: ECS coverage
---

Every ECS operation the emulator advertises, and what Emuplane does with it.
Requests are JSON with an `X-Amz-Target` naming the action, signed with the `ecs`
credential scope. There is no console action.

With Docker `RunTask` starts real containers and a task reports `PROVISIONING` first;
without it — the usual case, and the one the tests run against — a task is recorded
`RUNNING` at once, so nothing here pulls an image. A stable cluster, task definition
and service carry the read and update rows; delete actions and lifecycle tests make
their own. `UpdateTaskProtection` only accepts a task that belongs to a service, and
the four agent operations are acknowledgments.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **62**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **62**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **25**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/62) · CLI 🔴 Not started (0/62)

- Group: **Infrastructure** · operations: **62** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateCluster` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeleteCluster` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeClusters` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListClusters` | N/A | not yet | tests/control/test_ecs_operations.py |
| `UpdateCluster` | N/A | not yet | tests/control/test_ecs_operations.py |
| `UpdateClusterSettings` | N/A | not yet | tests/control/test_ecs_operations.py |
| `PutClusterCapacityProviders` | N/A | not yet | tests/control/test_ecs_operations.py |
| `RegisterTaskDefinition` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeregisterTaskDefinition` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeTaskDefinition` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListTaskDefinitions` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListTaskDefinitionFamilies` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeleteTaskDefinitions` | N/A | not yet | tests/control/test_ecs_operations.py |
| `CreateService` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeleteService` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeServices` | N/A | not yet | tests/control/test_ecs_operations.py |
| `UpdateService` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListServices` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListServicesByNamespace` | N/A | not yet | tests/control/test_ecs_operations.py |
| `RunTask` | N/A | not yet | tests/control/test_ecs_operations.py |
| `StopTask` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeTasks` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListTasks` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ExecuteCommand` | N/A | not yet | tests/control/test_ecs_operations.py |
| `UpdateTaskProtection` | N/A | not yet | tests/control/test_ecs_operations.py |
| `GetTaskProtection` | N/A | not yet | tests/control/test_ecs_operations.py |
| `CreateCapacityProvider` | N/A | not yet | tests/control/test_ecs_operations.py |
| `UpdateCapacityProvider` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeleteCapacityProvider` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeCapacityProviders` | N/A | not yet | tests/control/test_ecs_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_ecs_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListAccountSettings` | N/A | not yet | tests/control/test_ecs_operations.py |
| `PutAccountSetting` | N/A | not yet | tests/control/test_ecs_operations.py |
| `PutAccountSettingDefault` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeleteAccountSetting` | N/A | not yet | tests/control/test_ecs_operations.py |
| `PutAttributes` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeleteAttributes` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListAttributes` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeServiceDeployments` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListServiceDeployments` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeServiceRevisions` | N/A | not yet | tests/control/test_ecs_operations.py |
| `SubmitTaskStateChange` | N/A | not yet | tests/control/test_ecs_operations.py |
| `SubmitContainerStateChange` | N/A | not yet | tests/control/test_ecs_operations.py |
| `SubmitAttachmentStateChanges` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DiscoverPollEndpoint` | N/A | not yet | tests/control/test_ecs_operations.py |
| `CreateGateway` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeGateway` | N/A | not yet | tests/control/test_ecs_operations.py |
| `UpdateGateway` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeleteGateway` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListGateways` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeGatewayResources` | N/A | not yet | tests/control/test_ecs_operations.py |
| `AssociateGatewayWithCluster` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DisassociateGatewayFromCluster` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListGatewayClusterAssociations` | N/A | not yet | tests/control/test_ecs_operations.py |
| `ListGatewayRoutes` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeGatewayRoute` | N/A | not yet | tests/control/test_ecs_operations.py |
| `CreateExpressGatewayService` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DescribeExpressGatewayService` | N/A | not yet | tests/control/test_ecs_operations.py |
| `UpdateExpressGatewayService` | N/A | not yet | tests/control/test_ecs_operations.py |
| `DeleteExpressGatewayService` | N/A | not yet | tests/control/test_ecs_operations.py |

<!-- coverage:end -->
