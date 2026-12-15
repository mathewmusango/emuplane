---
sidebar_position: 4
title: IAM coverage
---

Every IAM operation the emulator advertises, and what Emuplane does with it. IAM is
the identity layer the gateway resolves an access key against, so this page is
about more than a UI: an identity policy decides what S3 answers a key.

The table is generated from the emulator's own operation list. The console column
names the page or API explorer entry that reaches an operation; a dash under
*Emuplane test* means nothing in this repository exercises it yet.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **98**
- Console actions (`/api/exec`, the create page): **121**
- Operations with an emuplane test: **98**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **98**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **34** of **34**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (98/98) · CLI 🟢 Complete (98/98)

- Group: **Core** · operations: **98** · Console actions: **121**






## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateUser` | create-user | IAM users page › Create user | tests/control/test_iam_operations.py (users round trip); lab matrix in test_iam_policies.py, tests/control/test_signup_naming.py |
| `GetUser` | get-user | IAM users page › User | tests/control/test_iam_operations.py (users round trip) |
| `ListUsers` | list-users | IAM users page; IAM users page › User | tests/control/test_iam_operations.py (users round trip, listings page on MaxItems) |
| `DeleteUser` | delete-user | IAM users page › Delete user | tests/control/test_iam_operations.py (delete refuses while it carries state) |
| `CreateRole` | create-role | Roles page › Create role | tests/control/test_iam_operations.py (roles round trip) |
| `GetRole` | get-role | Roles page › Role | tests/control/test_iam_operations.py (roles round trip) |
| `ListRoles` | list-roles | Roles page; Roles page › Role | tests/control/test_iam_operations.py (roles round trip) |
| `DeleteRole` | delete-role | Roles page › Delete | tests/control/test_iam_operations.py (roles round trip) |
| `UpdateRoleDescription` | update-role-description | Roles page › Role › Trust policy › Save description | tests/control/test_iam_operations.py (role description and boundary are updated) |
| `PutRolePermissionsBoundary` | put-role-permissions-boundary | Roles page › Role › Trust policy › Permissions boundary › Set boundary | tests/control/test_iam_operations.py (role description and boundary are updated) |
| `DeleteRolePermissionsBoundary` | delete-role-permissions-boundary | Roles page › Role › Trust policy › Permissions boundary › Remove | tests/control/test_iam_operations.py (role description and boundary are updated) |
| `PutUserPermissionsBoundary` | put-user-permissions-boundary | IAM users page › User › Permissions › Permissions boundary › Set boundary | tests/control/test_iam_operations.py (permissions boundaries on a user) |
| `DeleteUserPermissionsBoundary` | delete-user-permissions-boundary | IAM users page › User › Permissions › Permissions boundary › Remove | tests/control/test_iam_operations.py (permissions boundaries on a user) |
| `CreatePolicy` | create-policy | Policies page › Create policy | tests/control/test_iam_operations.py (managed policies round trip) |
| `GetPolicy` | get-policy | Policies page › Policy | tests/control/test_iam_operations.py (managed policies round trip) |
| `DeletePolicy` | delete-policy | Policies page › Delete | tests/control/test_iam_operations.py (managed policies round trip) |
| `AttachRolePolicy` | attach-role-policy | Roles page › Role › Permissions › Attached policies › Attach policy | tests/control/test_iam_operations.py (managed policies attach and detach on a role) |
| `DetachRolePolicy` | detach-role-policy | Roles page › Role › Permissions › Attached policies › Detach | tests/control/test_iam_operations.py (managed policies attach and detach on a role) |
| `PutRolePolicy` | put-role-policy | Roles page › Role › Permissions › Inline policies › Save policy | tests/control/test_iam_operations.py (role inline policies) |
| `GetRolePolicy` | get-role-policy | Roles page › Role › Permissions › Inline policies › Edit | tests/control/test_iam_operations.py (role inline policies) |
| `DeleteRolePolicy` | delete-role-policy | Roles page › Role › Permissions › Inline policies › Delete | tests/control/test_iam_operations.py (role inline policies) |
| `ListRolePolicies` | list-role-policies | Roles page › Role › Permissions › Inline policies | tests/control/test_iam_operations.py (role inline policies) |
| `ListAttachedRolePolicies` | list-attached-role-policies | Roles page › Role › Permissions › Attached policies | tests/control/test_iam_operations.py (managed policies attach and detach on a role) |
| `CreateAccessKey` | create-access-key | Security credentials page › Access keys › Create access key; IAM users page › User › Access keys › Create access key | tests/control/test_iam_operations.py (access key lifecycle); lab matrix in test_iam_policies.py |
| `ListAccessKeys` | list-access-keys | Security credentials page › Access keys; IAM users page › User › Access keys | tests/control/test_iam_operations.py (access key lifecycle) |
| `DeleteAccessKey` | delete-access-key | Security credentials page › Access keys › Delete; IAM users page › User › Access keys › Delete | tests/control/test_iam_operations.py (access key lifecycle) |
| `UpdateAccessKey` | update-access-key | Security credentials page › Access keys › Activate/Deactivate; IAM users page › User › Access keys › Activate/Deactivate | tests/control/test_iam_operations.py (access key lifecycle); lab matrix in test_iam_policies.py |
| `GetAccessKeyLastUsed` | get-access-key-last-used | IAM users page › User › Access keys › Last used | tests/control/test_iam_operations.py (access key lifecycle) |
| `CreateInstanceProfile` | create-instance-profile | IAM instance profiles page › Create instance profile | tests/control/test_iam_operations.py (instance profiles round trip) |
| `GetInstanceProfile` | get-instance-profile | IAM instance profiles page › Instance profile | tests/control/test_iam_operations.py (instance profiles round trip) |
| `DeleteInstanceProfile` | delete-instance-profile | IAM instance profiles page › Instance profile › Delete instance profile | tests/control/test_iam_operations.py (instance profiles round trip) |
| `AddRoleToInstanceProfile` | add-role-to-instance-profile | IAM instance profiles page › Instance profile › Add role; Roles page › Role › Instance profiles › Add role to profile | tests/control/test_iam_operations.py (instance profiles round trip) |
| `RemoveRoleFromInstanceProfile` | remove-role-from-instance-profile | IAM instance profiles page › Instance profile › Remove | tests/control/test_iam_operations.py (instance profiles round trip) |
| `ListInstanceProfiles` | list-instance-profiles | IAM instance profiles page | tests/control/test_iam_operations.py (instance profiles round trip) |
| `TagInstanceProfile` | tag-instance-profile | IAM instance profiles page › Instance profile › Tags | tests/control/test_iam_operations.py (instance profile tags) |
| `UntagInstanceProfile` | untag-instance-profile | IAM instance profiles page › Instance profile › Tags › Remove | tests/control/test_iam_operations.py (instance profile tags) |
| `ListInstanceProfileTags` | list-instance-profile-tags | IAM instance profiles page › Instance profile › Tags | tests/control/test_iam_operations.py (instance profile tags) |
| `CreateGroup` | create-group | IAM user groups page › Create group | tests/control/test_iam_operations.py (groups and membership); lab matrix in test_iam_policies.py |
| `GetGroup` | get-group | IAM user groups page › Group | tests/control/test_iam_operations.py (groups and membership) |
| `AddUserToGroup` | add-user-to-group | IAM user groups page › Group › Users › Add selected users; IAM users page › User › Permissions › Groups › Add selected groups | tests/control/test_iam_operations.py (groups and membership); lab matrix in test_iam_policies.py |
| `RemoveUserFromGroup` | remove-user-from-group | IAM user groups page › Group › Users › Remove; IAM users page › User › Permissions › Groups › Remove | tests/control/test_iam_operations.py (groups and membership) |
| `AttachGroupPolicy` | attach-group-policy | IAM user groups page › Group › Permissions › Attached policies › Attach policy | tests/control/test_iam_operations.py (group managed policies) |
| `DetachGroupPolicy` | detach-group-policy | IAM user groups page › Group › Permissions › Attached policies › Detach | tests/control/test_iam_operations.py (group managed policies) |
| `ListAttachedGroupPolicies` | list-attached-group-policies | IAM user groups page › Group › Permissions › Attached policies | tests/control/test_iam_operations.py (group managed policies) |
| `PutGroupPolicy` | put-group-policy | IAM user groups page › Group › Permissions › Inline policies › Save policy | tests/control/test_iam_operations.py (group inline policies); lab matrix in test_iam_policies.py |
| `GetGroupPolicy` | get-group-policy | IAM user groups page › Group › Permissions › Inline policies › Edit | tests/control/test_iam_operations.py (group inline policies) |
| `DeleteGroupPolicy` | delete-group-policy | IAM user groups page › Group › Permissions › Inline policies › Delete | tests/control/test_iam_operations.py (group inline policies) |
| `ListGroupPolicies` | list-group-policies | IAM user groups page › Group › Permissions › Inline policies | tests/control/test_iam_operations.py (group inline policies) |
| `CreateServiceLinkedRole` | create-service-linked-role | Roles page › Service-linked role | tests/control/test_iam_operations.py (service-linked role lifecycle) |
| `DeleteServiceLinkedRole` | delete-service-linked-role | Roles page › Role › Service-linked › Delete service-linked role | tests/control/test_iam_operations.py (service-linked role lifecycle) |
| `GetServiceLinkedRoleDeletionStatus` | get-service-linked-role-deletion-status | Roles page › Role › Service-linked › Check status | tests/control/test_iam_operations.py (service-linked role lifecycle) |
| `CreateOpenIDConnectProvider` | create-open-id-connect-provider | Identity providers page › Add provider | tests/control/test_iam_operations.py (OIDC provider is created and listed) |
| `ListOpenIDConnectProviders` | list-open-id-connect-providers | Identity providers page | tests/control/test_iam_operations.py (OIDC provider is created and listed) |
| `CreateSAMLProvider` | create-saml-provider | Identity providers page › Add provider | tests/control/test_iam_operations.py (SAML provider round trip) |
| `GetSAMLProvider` | get-saml-provider | Identity providers page › Provider | tests/control/test_iam_operations.py (SAML provider round trip) |
| `ListSAMLProviders` | list-saml-providers | Identity providers page | tests/control/test_iam_operations.py (SAML provider round trip) |
| `UpdateSAMLProvider` | update-s-a-m-l-provider | Identity providers page › Provider › Save metadata | tests/control/test_iam_operations.py (SAML provider round trip) |
| `DeleteSAMLProvider` | delete-saml-provider | Identity providers page › Delete | tests/control/test_iam_operations.py (SAML provider round trip) |
| `CreateLoginProfile` | create-login-profile | IAM users page › User › Sign-in profile › Emulator login profile › Create login profile | tests/control/test_iam_operations.py (login profile lifecycle) |
| `GetLoginProfile` | get-login-profile | IAM users page › User › Sign-in profile › Emulator login profile | tests/control/test_iam_operations.py (login profile lifecycle) |
| `UpdateLoginProfile` | update-login-profile | IAM users page › User › Sign-in profile › Emulator login profile › Update login profile | tests/control/test_iam_operations.py (login profile lifecycle) |
| `DeleteLoginProfile` | delete-login-profile | IAM users page › User › Sign-in profile › Emulator login profile › Delete login profile | tests/control/test_iam_operations.py (login profile lifecycle) |
| `CreateVirtualMFADevice` | create-virtual-mfa-device | IAM Dashboard › Add MFA; IAM users page › User › MFA › Enable MFA | tests/control/test_iam_operations.py (virtual MFA devices) |
| `EnableMFADevice` | enable-mfa-device | IAM Dashboard › Add MFA; IAM users page › User › MFA › Enable MFA | tests/control/test_iam_operations.py (virtual MFA devices) |
| `DeactivateMFADevice` | deactivate-m-f-a-device | IAM Dashboard › Remove MFA; IAM users page › User › MFA › Disable MFA | tests/control/test_iam_operations.py (virtual MFA devices) |
| `ResyncMFADevice` | resync-m-f-a-device | IAM users page › User › MFA › Virtual MFA devices › Resync MFA device | tests/control/test_iam_operations.py (virtual MFA devices) |
| `ListMFADevices` | list-mfa-devices | IAM users page › MFA column | tests/control/test_iam_operations.py (virtual MFA devices) |
| `ListVirtualMFADevices` | list-virtual-m-f-a-devices | IAM users page › User › MFA › Virtual MFA devices › List | tests/control/test_iam_operations.py (virtual MFA devices) |
| `DeleteVirtualMFADevice` | delete-virtual-m-f-a-device | IAM Dashboard › Remove MFA; IAM users page › User › MFA › Disable MFA | tests/control/test_iam_operations.py (virtual MFA devices) |
| `GetAccountAuthorizationDetails` | get-account-authorization-details | Credential report page › Authorization details | tests/control/test_iam_operations.py (account authorization details reports every entity) |
| `GenerateServiceLastAccessedDetails` | generate-service-last-accessed-details | Credential report page › Service last accessed › Generate report | tests/control/test_iam_operations.py (service last accessed details) |
| `GetServiceLastAccessedDetails` | get-service-last-accessed-details | Credential report page › Service last accessed › Read report status | tests/control/test_iam_operations.py (service last accessed details) |
| `TagRole` | tag-role | Roles page › Role › Tags | tests/control/test_iam_operations.py (role tags) |
| `UntagRole` | untag-role | Roles page › Role › Tags › Remove | tests/control/test_iam_operations.py (role tags) |
| `TagUser` | tag-user | IAM users page › User › Tags | tests/control/test_iam_operations.py (users are tagged and untagged) |
| `UntagUser` | untag-user | IAM users page › User › Tags › Remove | tests/control/test_iam_operations.py (users are tagged and untagged) |
| `TagPolicy` | tag-policy | Policies page › Policy › Tags | tests/control/test_iam_operations.py (policy tags) |
| `UntagPolicy` | untag-policy | Policies page › Policy › Tags › Remove | tests/control/test_iam_operations.py (policy tags) |
| `GenerateCredentialReport` | generate-credential-report | Credential report page › Generate and download report | tests/control/test_iam_operations.py (credential report lists the account and its users) |
| `GetCredentialReport` | get-credential-report | Credential report page › Generate and download report | tests/control/test_iam_operations.py (credential report lists the account and its users) |
| `GetAccountSummary` | get-account-summary | IAM Dashboard › Security recommendations | tests/control/test_iam_operations.py (account summary reports counts) |
| `GetAccountPasswordPolicy` | get-account-password-policy | Account settings page › Password policy | tests/control/test_iam_operations.py (account password policy is read, updated and deleted) |
| `UpdateAccountPasswordPolicy` | update-account-password-policy | Account settings page › Password policy › Edit | tests/control/test_iam_operations.py (account password policy is read, updated and deleted) |
| `DeleteAccountPasswordPolicy` | delete-account-password-policy | Account settings page › Password policy › Delete policy | tests/control/test_iam_operations.py (account password policy is read, updated and deleted) |
| `ListAccountAliases` | list-account-aliases | IAM Dashboard › AWS account; Account settings › Account alias | tests/control/test_iam_operations.py (account aliases) |
| `CreateAccountAlias` | create-account-alias | Account settings page › Account alias | tests/control/test_iam_operations.py (account aliases) |
| `DeleteAccountAlias` | delete-account-alias | Account settings page › Account alias › Delete | tests/control/test_iam_operations.py (account aliases) |
| `CreateServiceSpecificCredential` | create-service-specific-credential | IAM users page › User › Service credentials › Create credential | tests/control/test_iam_operations.py (service-specific credentials) |
| `ListServiceSpecificCredentials` | list-service-specific-credentials | IAM users page › User › Service credentials | tests/control/test_iam_operations.py (service-specific credentials) |
| `UpdateServiceSpecificCredential` | update-service-specific-credential | IAM users page › User › Service credentials › Activate/Deactivate | tests/control/test_iam_operations.py (service-specific credentials) |
| `ResetServiceSpecificCredential` | reset-service-specific-credential | IAM users page › User › Service credentials › Reset | tests/control/test_iam_operations.py (service-specific credentials) |
| `DeleteServiceSpecificCredential` | delete-service-specific-credential | IAM users page › User › Service credentials › Delete | tests/control/test_iam_operations.py (service-specific credentials) |
| `UploadServerCertificate` | upload-server-certificate | IAM server certificates page › Upload certificate | tests/control/test_iam_operations.py (server certificates round trip) |
| `ListServerCertificates` | list-server-certificates | IAM server certificates page | tests/control/test_iam_operations.py (server certificates round trip) |
| `GetServerCertificate` | get-server-certificate | IAM server certificates page › Server certificate | tests/control/test_iam_operations.py (server certificates round trip) |
| `UpdateServerCertificate` | update-server-certificate | IAM server certificates page › Server certificate › Save rename | tests/control/test_iam_operations.py (server certificates round trip) |
| `DeleteServerCertificate` | delete-server-certificate | IAM server certificates page › Server certificate › Delete certificate | tests/control/test_iam_operations.py (server certificates round trip) |
| `ListServerCertificateTags` | list-server-certificate-tags | IAM server certificates page › Server certificate › Tags | tests/control/test_iam_operations.py (server certificate tags) |

<!-- coverage:end -->
