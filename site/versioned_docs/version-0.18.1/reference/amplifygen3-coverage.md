---
sidebar_position: 90
title: Amplify Gen 3 coverage
---

Every Amplify Gen 3 operation the emulator advertises, and what Emuplane does with
it. The API is REST-JSON routed on method + path and signed with the `amplifygen3`
credential scope. There is no console action.

The tests exercise all 83 operations over the wire, including environment variables,
source uploads and the deployment lifecycle, aliases, access control, identity
provider configuration, domains, integrations, network connectors, backend
branches and publishable API keys, tags, and git connections. Delete actions make
their own resources; shared reads use one stable app and a backend app created on
demand.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **83**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **83**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **39**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/83) · CLI 🔴 Not started (0/83)

- Group: **Infrastructure** · operations: **83** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `AcceptForkPullRequestDeployment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CancelGradualRollout` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CreateApp` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CreateDeployment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CreateDomainAssociation` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CreateEnvironment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CreateIntegrationConfiguration` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CreateIntegrationConnection` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CreateNetworkConnector` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `CreateSourceUpload` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteAlias` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteApp` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteBackendFromApp` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteBranch` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteDeployment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteDomainAssociation` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteEnvironment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteEnvironmentVariables` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteGitConnection` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteIdentityProviderConfig` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteIntegrationConfiguration` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteIntegrationConnection` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteNetworkConnector` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DeleteSourceUpload` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `DisableAccessControl` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `EnableAccessControl` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetAccessControl` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetAlias` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetApiKey` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetApp` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetBranch` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetDeployment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetDomainAssociation` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetDomainConnectUrl` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetEnvironment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetEnvironmentsForNetworkConnector` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetFile` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetFolder` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetIdentityProviderConfig` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetIntegrationConfiguration` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetIntegrationConnection` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetNetworkConnector` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetRestoreWindow` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `GetSourceUpload` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListAccessControls` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListAliases` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListApiKeys` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListApps` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListBranches` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListDeploymentsForApp` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListDeploymentsForEnvironment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListDomainAssociationsForAccount` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListDomainAssociationsForApp` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListEnvironmentVariables` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListEnvironments` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListGitBranches` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListGitConnections` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListIntegrationConfigurations` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListIntegrationConnections` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListIntegrationTypes` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListNetworkConnectors` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListPlanViolations` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListRepositories` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListSourceUploads` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `PutEnvironmentVariables` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `PutIdentityProviderConfig` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ResetCache` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `RestoreBranch` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `ResumeBackend` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `RevokeApiKey` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `RotateIdentityProviderSecret` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `StartAuthorizationFlow` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `StartCacheRevalidation` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `TagResource` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `UntagResource` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `UpdateAccessControl` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `UpdateAliasRouting` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `UpdateApp` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `UpdateDomainAssociation` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `UpdateEnvironment` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `UpdateIntegrationConfiguration` | N/A | not yet | tests/control/test_amplifygen3_operations.py |
| `UpdateNetworkConnector` | N/A | not yet | tests/control/test_amplifygen3_operations.py |

<!-- coverage:end -->
