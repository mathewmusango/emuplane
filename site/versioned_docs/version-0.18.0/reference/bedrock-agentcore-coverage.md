---
sidebar_position: 71
title: Bedrock AgentCore coverage
---

Every Bedrock AgentCore operation the emulator advertises, and what Emuplane does
with it. Two planes share the `bedrock-agentcore` credential scope and one module:
the control plane manages runtimes, runtime endpoints, resource policies and
memories, and the data plane invokes a runtime and drives memory events, actors,
sessions and records. There is no console action.

A runtime and its memory provision instantly and settle to `READY`/`ACTIVE`;
`InvokeAgentRuntime` answers a deterministic echo unless the runtime names a
container image and Docker is available. Memory retrieval is lexical — no
embeddings — and extraction never runs, so `StartMemoryExtractionJob` can only
answer `ResourceNotFound` for a job id that no extraction created. Delete tests
create a resource of their own.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **35**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **35**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **15**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/35) · CLI 🔴 Not started (0/35)

- Group: **Core** · operations: **35** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateAgentRuntime` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `GetAgentRuntime` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListAgentRuntimes` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `UpdateAgentRuntime` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `DeleteAgentRuntime` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListAgentRuntimeVersions` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `CreateAgentRuntimeEndpoint` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `GetAgentRuntimeEndpoint` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListAgentRuntimeEndpoints` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `UpdateAgentRuntimeEndpoint` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `DeleteAgentRuntimeEndpoint` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `CreateMemory` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `GetMemory` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListMemories` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `UpdateMemory` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `DeleteMemory` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `PutResourcePolicy` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `GetResourcePolicy` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `DeleteResourcePolicy` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `InvokeAgentRuntime` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `CreateEvent` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `GetEvent` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListEvents` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `DeleteEvent` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListActors` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListSessions` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `BatchCreateMemoryRecords` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `BatchUpdateMemoryRecords` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `BatchDeleteMemoryRecords` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `GetMemoryRecord` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListMemoryRecords` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `DeleteMemoryRecord` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `RetrieveMemoryRecords` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `StartMemoryExtractionJob` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |
| `ListMemoryExtractionJobs` | N/A | not yet | tests/control/test_bedrock_agentcore_operations.py |

<!-- coverage:end -->
