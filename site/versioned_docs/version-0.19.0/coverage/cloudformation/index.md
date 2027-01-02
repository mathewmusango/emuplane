---
title: CloudFormation coverage
---

The CloudFormation surface, split into the operation rows the emulator advertises. The
emulator also documents behaviour rows beside them — templates, rollback, quotas, rules
and the rest — which are not services and carry no page of their own; the generated
note under the table names every one of them.

<!-- coverage-index:begin -->

| Service | GUI | CLI | Operations | Tested | Blocked | Page |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Change Sets | 🟢 Complete | 🟢 Complete | 5 | 5 | 0 | [change-sets-coverage](../../reference/change-sets-coverage.md) |
| Drift Detection | 🟢 Complete | 🟢 Complete | 4 | 4 | 0 | [drift-detection-coverage](../../reference/drift-detection-coverage.md) |
| Exports | 🟢 Complete | 🟢 Complete | 1 | 1 | 0 | [exports-coverage](../../reference/exports-coverage.md) |
| Stack Operations | 🟢 Complete | 🟢 Complete | 12 | 12 | 0 | [stack-operations-coverage](../../reference/stack-operations-coverage.md) |
| StackSets | 🟢 Complete | 🟢 Complete | 2 | 2 | 0 | [stacksets-coverage](../../reference/stacksets-coverage.md) |

The emulator also documents 14 behaviour rows in this group — Async Status, Client Request Tokens, Conditions, Intrinsic Functions, Parameters, Pseudo-Parameters, Quotas, Rollback, Rules, Stack Deletion, Stack Tags, Template Formats, Templates, Transforms — which are not services and carry no page of their own.

<!-- coverage-index:end -->
