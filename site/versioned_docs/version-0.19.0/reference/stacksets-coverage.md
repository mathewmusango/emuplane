---
sidebar_position: 28
title: StackSets coverage
---

The StackSet read operations the emulator advertises, and what Emuplane does
with them. The README row describes the set created by an
`AWS::CloudFormation::StackSet` resource rather than listing an operation set,
so the universe here is the two operations it names. The console's CloudFormation
page › Stack sets reads a set by that name and lists its instances.

The table is generated from the operation list; every row names the test that
exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **2**
- Console actions (`/api/exec`, the create page): **24**
- Operations with an emuplane test: **2**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **2**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **2** of **2**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (2/2) · CLI 🟢 Complete (2/2)

- Group: **CloudFormation** · operations: **2** · Console actions: **24**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `DescribeStackSet` | describe-stack-set | CloudFormation page › Stack sets › Stack set | tests/control/test_cloudformation_operations.py |
| `ListStackInstances` | list-stack-instances | CloudFormation page › Stack sets › Stack instances | tests/control/test_cloudformation_operations.py |

<!-- coverage:end -->
