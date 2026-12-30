---
sidebar_position: 45
title: AWS Config coverage
---

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **14**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **14**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **8**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/14) · CLI 🔴 Not started (0/14)

- Group: **Core** · operations: **14** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `PutConfigRule` | N/A | not yet | tests/control/test_config_operations.py |
| `DescribeConfigRules` | N/A | not yet | tests/control/test_config_operations.py |
| `DeleteConfigRule` | N/A | not yet | tests/control/test_config_operations.py |
| `PutConfigurationRecorder` | N/A | not yet | tests/control/test_config_operations.py |
| `DescribeConfigurationRecorders` | N/A | not yet | tests/control/test_config_operations.py |
| `DescribeConfigurationRecorderStatus` | N/A | not yet | tests/control/test_config_operations.py |
| `PutDeliveryChannel` | N/A | not yet | tests/control/test_config_operations.py |
| `DescribeDeliveryChannels` | N/A | not yet | tests/control/test_config_operations.py |
| `DescribeDeliveryChannelStatus` | N/A | not yet | tests/control/test_config_operations.py |
| `StartConfigurationRecorder` | N/A | not yet | tests/control/test_config_operations.py |
| `StopConfigurationRecorder` | N/A | not yet | tests/control/test_config_operations.py |
| `DescribeComplianceByConfigRule` | N/A | not yet | tests/control/test_config_operations.py |
| `GetComplianceDetailsByConfigRule` | N/A | not yet | tests/control/test_config_operations.py |
| `DescribeConfigRuleEvaluationStatus` | N/A | not yet | tests/control/test_config_operations.py |

<!-- coverage:end -->
