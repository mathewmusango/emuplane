---
sidebar_position: 27
title: Stack Operations coverage
---

Every CloudFormation stack operation the emulator advertises, and what Emuplane
does with it. The console's CloudFormation pages carry each one: the Stacks list,
Create stack, a stack's Overview, Events, Resources, Parameters, Outputs and
Template tabs, the Update stack, Rollback stack and Delete stack modals, and
Template tools for `ValidateTemplate` and `GetTemplateSummary`. Stacks deploy
asynchronously, so the in-process stand-in cancels the deploy before completion
and the live sweep proves the completed lifecycle; the operations themselves are
all covered.

The table is generated from the operation list; every row names the test that
exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **12**
- Console actions (`/api/exec`, the create page): **24**
- Operations with an emuplane test: **12**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **12**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **7** of **7**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (12/12) · CLI 🟢 Complete (12/12)

- Group: **CloudFormation** · operations: **12** · Console actions: **24**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateStack` | create-stack | CloudFormation page › Create stack | tests/control/test_cloudformation_operations.py |
| `UpdateStack` | update-stack | CloudFormation page › Stack › Update stack | tests/control/test_cloudformation_operations.py |
| `DeleteStack` | delete-stack | CloudFormation page › Stack › Delete stack | tests/control/test_cloudformation_operations.py |
| `DescribeStacks` | describe-stacks | CloudFormation page › Stack › Overview | tests/control/test_cloudformation_operations.py |
| `ListStacks` | list-stacks | CloudFormation page › Stacks | tests/control/test_cloudformation_operations.py |
| `DescribeStackEvents` | describe-stack-events | CloudFormation page › Stack › Events | tests/control/test_cloudformation_operations.py |
| `DescribeStackResource` | describe-stack-resource | CloudFormation page › Stack › Resources › resource detail | tests/control/test_cloudformation_operations.py |
| `DescribeStackResources` | describe-stack-resources | CloudFormation page › Stack › Resources | tests/control/test_cloudformation_operations.py |
| `GetTemplate` | get-template | CloudFormation page › Stack › Template | tests/control/test_cloudformation_operations.py |
| `ValidateTemplate` | validate-template | CloudFormation page › Template studio › Validate template | tests/control/test_cloudformation_operations.py |
| `GetTemplateSummary` | get-template-summary | CloudFormation page › Template studio › Template summary | tests/control/test_cloudformation_operations.py |
| `RollbackStack` | rollback-stack | CloudFormation page › Stack › Rollback stack | tests/control/test_cloudformation_operations.py |

<!-- coverage:end -->
