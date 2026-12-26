---
sidebar_position: 48
title: CodeBuild coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **11**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **11**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **3**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/11) · CLI 🔴 Not started (0/11)

- Group: **Infrastructure** · operations: **11** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateProject` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `BatchGetProjects` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `ListProjects` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `UpdateProject` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `DeleteProject` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `StartBuild` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `BatchGetBuilds` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `StopBuild` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `ListBuilds` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `ListBuildsForProject` | N/A | not yet | tests/control/test_codebuild_operations.py |
| `BatchDeleteBuilds` | N/A | not yet | tests/control/test_codebuild_operations.py |

<!-- coverage:end -->
