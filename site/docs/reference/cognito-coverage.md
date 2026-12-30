---
sidebar_position: 79
title: Cognito coverage
---

Every Cognito operation the emulator advertises, and what Emuplane does with it.
One module serves two planes: user pools on `cognito-idp`
(`AWSCognitoIdentityProviderService.*`) and identity pools on `cognito-identity`
(`AWSCognitoIdentityService.*`). The README row also lists the `/oauth2/token`
path, which is a hosted-UI route rather than an operation, so the ledger excludes
it. The console has no Cognito page yet.

A stable pool, client and user carry the read paths, and delete actions create a
resource of their own. `TagResource`, `UntagResource` and `ListTagsForResource`
appear in both planes, so each is listed and tested twice. The two audit-event
operations need a pool whose `AdvancedSecurityMode` is not `OFF`, so they use a
second `PLUS` pool. TOTP is computed client-side with the RFC 6238 recipe
`VerifySoftwareToken` checks. `UpdateAuthEventFeedback` has no notification-email
token to accept, so its reachable answer is the `NotAuthorizedException` the test
refuses.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **107**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **107**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- Operations pending a console action: **3**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **34**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/107) · CLI 🟡 In progress (3/107)



## User Pools


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateUserPool` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteUserPool` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeUserPool` | N/A | — | tests/control/test_cognito_operations.py |
| `ListUserPools` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateUserPool` | N/A | — | tests/control/test_cognito_operations.py |
| `CreateUserPoolClient` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteUserPoolClient` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeUserPoolClient` | N/A | — | tests/control/test_cognito_operations.py |
| `ListUserPoolClients` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateUserPoolClient` | N/A | — | tests/control/test_cognito_operations.py |
| `CreateResourceServer` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateResourceServer` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeResourceServer` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteResourceServer` | N/A | — | tests/control/test_cognito_operations.py |
| `ListResourceServers` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminCreateUser` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminDeleteUser` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminGetUser` | N/A | — | tests/control/test_cognito_operations.py |
| `ListUsers` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminSetUserPassword` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminUpdateUserAttributes` | N/A | — | tests/control/test_cognito_operations.py |
| `GetUserAttributeVerificationCode` | N/A | — | tests/control/test_cognito_operations.py |
| `VerifyUserAttribute` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminConfirmSignUp` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminDisableUser` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminEnableUser` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminResetUserPassword` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminUserGlobalSignOut` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminAddUserToGroup` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminRemoveUserFromGroup` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminListGroupsForUser` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminListUserAuthEvents` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminUpdateAuthEventFeedback` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateAuthEventFeedback` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminInitiateAuth` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminRespondToAuthChallenge` | N/A | — | tests/control/test_cognito_operations.py |
| `InitiateAuth` | N/A | — | tests/control/test_cognito_operations.py |
| `RespondToAuthChallenge` | N/A | — | tests/control/test_cognito_operations.py |
| `GlobalSignOut` | N/A | — | tests/control/test_cognito_operations.py |
| `RevokeToken` | N/A | — | tests/control/test_cognito_operations.py |
| `SignUp` | N/A | — | tests/control/test_cognito_operations.py |
| `ConfirmSignUp` | N/A | — | tests/control/test_cognito_operations.py |
| `ForgotPassword` | N/A | — | tests/control/test_cognito_operations.py |
| `ConfirmForgotPassword` | N/A | — | tests/control/test_cognito_operations.py |
| `ChangePassword` | N/A | — | tests/control/test_cognito_operations.py |
| `GetUser` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateUserAttributes` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteUser` | N/A | — | tests/control/test_cognito_operations.py |
| `CreateGroup` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteGroup` | N/A | — | tests/control/test_cognito_operations.py |
| `GetGroup` | N/A | — | tests/control/test_cognito_operations.py |
| `ListGroups` | N/A | — | tests/control/test_cognito_operations.py |
| `ListUsersInGroup` | N/A | — | tests/control/test_cognito_operations.py |
| `CreateUserPoolDomain` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteUserPoolDomain` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeUserPoolDomain` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateUserPoolDomain` | N/A | — | tests/control/test_cognito_operations.py |
| `SetUICustomization` | N/A | — | tests/control/test_cognito_operations.py |
| `GetUICustomization` | N/A | — | tests/control/test_cognito_operations.py |
| `CreateManagedLoginBranding` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeManagedLoginBranding` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeManagedLoginBrandingByClient` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateManagedLoginBranding` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteManagedLoginBranding` | N/A | — | tests/control/test_cognito_operations.py |
| `GetUserPoolMfaConfig` | N/A | — | tests/control/test_cognito_operations.py |
| `SetUserPoolMfaConfig` | N/A | — | tests/control/test_cognito_operations.py |
| `AssociateSoftwareToken` | N/A | — | tests/control/test_cognito_operations.py |
| `VerifySoftwareToken` | N/A | — | tests/control/test_cognito_operations.py |
| `GetUserAuthFactors` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminGetUserAuthFactors` | N/A | — | tests/control/test_cognito_operations.py |
| `ListWebAuthnCredentials` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminSetUserMFAPreference` | N/A | — | tests/control/test_cognito_operations.py |
| `SetUserMFAPreference` | N/A | — | tests/control/test_cognito_operations.py |
| `CreateIdentityProvider` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeIdentityProvider` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateIdentityProvider` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteIdentityProvider` | N/A | — | tests/control/test_cognito_operations.py |
| `ListIdentityProviders` | N/A | — | tests/control/test_cognito_operations.py |
| `GetIdentityProviderByIdentifier` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminLinkProviderForUser` | N/A | — | tests/control/test_cognito_operations.py |
| `AdminDisableProviderForUser` | N/A | — | tests/control/test_cognito_operations.py |
| `TagResource` | N/A | — | tests/control/test_cognito_operations.py |
| `UntagResource` | N/A | — | tests/control/test_cognito_operations.py |
| `ListTagsForResource` | N/A | — | tests/control/test_cognito_operations.py |
| `AddUserPoolClientSecret` | N/A | not covered yet | tests/control/test_cognito_operations.py |
| `DeleteUserPoolClientSecret` | N/A | not covered yet | tests/control/test_cognito_operations.py |
| `ListUserPoolClientSecrets` | N/A | not covered yet | tests/control/test_cognito_operations.py |


## Identity Pools


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateIdentityPool` | N/A | — | tests/control/test_cognito_operations.py |
| `DeleteIdentityPool` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeIdentityPool` | N/A | — | tests/control/test_cognito_operations.py |
| `ListIdentityPools` | N/A | — | tests/control/test_cognito_operations.py |
| `UpdateIdentityPool` | N/A | — | tests/control/test_cognito_operations.py |
| `GetId` | N/A | — | tests/control/test_cognito_operations.py |
| `GetCredentialsForIdentity` | N/A | — | tests/control/test_cognito_operations.py |
| `GetOpenIdToken` | N/A | — | tests/control/test_cognito_operations.py |
| `SetIdentityPoolRoles` | N/A | — | tests/control/test_cognito_operations.py |
| `GetIdentityPoolRoles` | N/A | — | tests/control/test_cognito_operations.py |
| `SetPrincipalTagAttributeMap` | N/A | — | tests/control/test_cognito_operations.py |
| `GetPrincipalTagAttributeMap` | N/A | — | tests/control/test_cognito_operations.py |
| `ListIdentities` | N/A | — | tests/control/test_cognito_operations.py |
| `DescribeIdentity` | N/A | — | tests/control/test_cognito_operations.py |
| `MergeDeveloperIdentities` | N/A | — | tests/control/test_cognito_operations.py |
| `UnlinkDeveloperIdentity` | N/A | — | tests/control/test_cognito_operations.py |
| `UnlinkIdentity` | N/A | — | tests/control/test_cognito_operations.py |
| `TagResource` | N/A | — | tests/control/test_cognito_operations.py |
| `UntagResource` | N/A | — | tests/control/test_cognito_operations.py |
| `ListTagsForResource` | N/A | — | tests/control/test_cognito_operations.py |


## GET operations



- [ ] `DescribeUserPool` — not shown
- [ ] `ListUserPools` — not shown
- [ ] `DescribeUserPoolClient` — not shown
- [ ] `ListUserPoolClients` — not shown
- [ ] `DescribeResourceServer` — not shown
- [ ] `ListResourceServers` — not shown
- [ ] `ListUsers` — not shown
- [ ] `GetUserAttributeVerificationCode` — not shown
- [ ] `GetUser` — not shown
- [ ] `GetGroup` — not shown
- [ ] `ListGroups` — not shown
- [ ] `ListUsersInGroup` — not shown
- [ ] `DescribeUserPoolDomain` — not shown
- [ ] `GetUICustomization` — not shown
- [ ] `DescribeManagedLoginBranding` — not shown
- [ ] `DescribeManagedLoginBrandingByClient` — not shown
- [ ] `GetUserPoolMfaConfig` — not shown
- [ ] `GetUserAuthFactors` — not shown
- [ ] `ListWebAuthnCredentials` — not shown
- [ ] `DescribeIdentityProvider` — not shown
- [ ] `ListIdentityProviders` — not shown
- [ ] `GetIdentityProviderByIdentifier` — not shown
- [ ] `ListTagsForResource` — not shown
- [ ] `DescribeIdentityPool` — not shown
- [ ] `ListIdentityPools` — not shown
- [ ] `GetId` — not shown
- [ ] `GetCredentialsForIdentity` — not shown
- [ ] `GetOpenIdToken` — not shown
- [ ] `GetIdentityPoolRoles` — not shown
- [ ] `GetPrincipalTagAttributeMap` — not shown
- [ ] `ListIdentities` — not shown
- [ ] `DescribeIdentity` — not shown
- [ ] `ListTagsForResource` — not shown
- [ ] `ListUserPoolClientSecrets` — not shown

<!-- coverage:end -->
