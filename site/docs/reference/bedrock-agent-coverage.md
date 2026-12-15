---
sidebar_position: 83
title: Bedrock Agent coverage
---

Every Bedrock Agent control-plane operation the emulator advertises, and what
Emuplane does with it. The service is REST/JSON on `/agents`, `/knowledgebases`,
`/flows`, `/prompts` and `/tags`, signed with the `bedrock` credential scope that
all four Bedrock planes share — the path is what picks this plane. There is no
console action: agents, knowledge bases, flows and prompts are driven over the wire.

Agents carry versions, aliases, action groups, collaborators and knowledge-base
associations, and `PrepareAgent` promotes the draft to `PREPARED`. The emulator
exposes no route that creates an agent version, so the three version operations
read and remove a record its own state restore would place. Knowledge bases carry
data sources, documents and ingestion jobs: `StartIngestionJob` reads the data
source's S3 bucket for real, and the job reports the counts it actually scanned,
indexed and failed rather than a fabricated success. Flows carry versions and
aliases and answer `ValidateFlowDefinition` and `PrepareFlow`; prompts carry
versions; and one tag surface spans every resource that has an ARN.

Every create is found by name before it is created, so a sweep reuses what the
last one left behind, and every delete action builds a resource of its own and
removes only that. The table is generated from the emulator's own operation list;
every row names the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **72**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **72**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **29**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/72) · CLI 🔴 Not started (0/72)

- Group: **Core** · operations: **72** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateAgent` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListAgents` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetAgent` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateAgent` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteAgent` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `PrepareAgent` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListAgentVersions` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetAgentVersion` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteAgentVersion` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreateAgentAlias` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListAgentAliases` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetAgentAlias` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateAgentAlias` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteAgentAlias` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreateAgentActionGroup` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListAgentActionGroups` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetAgentActionGroup` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateAgentActionGroup` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteAgentActionGroup` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `AssociateAgentCollaborator` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListAgentCollaborators` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetAgentCollaborator` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateAgentCollaborator` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DisassociateAgentCollaborator` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `AssociateAgentKnowledgeBase` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListAgentKnowledgeBases` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetAgentKnowledgeBase` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateAgentKnowledgeBase` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DisassociateAgentKnowledgeBase` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreateKnowledgeBase` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListKnowledgeBases` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetKnowledgeBase` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateKnowledgeBase` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteKnowledgeBase` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetKnowledgeBaseDocuments` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteKnowledgeBaseDocuments` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `IngestKnowledgeBaseDocuments` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListKnowledgeBaseDocuments` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `StopIngestionJob` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetIngestionJob` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `StartIngestionJob` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListIngestionJobs` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreateDataSource` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListDataSources` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetDataSource` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateDataSource` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteDataSource` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreateFlow` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListFlows` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ValidateFlowDefinition` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetFlowVersion` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteFlowVersion` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreateFlowVersion` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListFlowVersions` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetFlowAlias` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateFlowAlias` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteFlowAlias` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreateFlowAlias` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListFlowAliases` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetFlow` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdateFlow` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeleteFlow` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `PrepareFlow` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreatePrompt` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListPrompts` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `CreatePromptVersion` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `GetPrompt` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UpdatePrompt` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `DeletePrompt` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_bedrock_agent_operations.py |

<!-- coverage:end -->
