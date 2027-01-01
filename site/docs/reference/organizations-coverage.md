---
sidebar_position: 39
title: Organizations coverage
---

Every Organizations operation the emulator advertises, and what Emuplane does with
it. The service speaks JSON (`AWSOrganizationsV20161128`), is signed with the
`organizations` credential scope, and the console has its own AWS Organizations
pages: This AWS account (the account page the Account menu entry opens), AWS
accounts with its hierarchy and list views and one node's details, policies and
tags, the Policies page with each policy type and its policies, and Settings.

A single-master-account organization is initialised on the first call. Its root
has `SERVICE_CONTROL_POLICY` enabled and the AWS-managed `p-FullAWSAccess`
attached. Accounts and organizational units are records; nested units carry a
`Path`, and `CreateAccount` answers a `CreateAccountStatus` that
`DescribeCreateAccountStatus` reads back.

The emulator implements no `CreateOrganization`, `DeleteOrganization`,
`UpdateOrganizationalUnit`, `RemoveAccountFromOrganization` or handshake
operations. An account therefore starts with no organization in the console:
**Create an organization** records the organization the emulator's first
`DescribeOrganization` returns on the account, **Delete organization** clears that
record, and the console removes a closed account from the organization after the
emulator's `CloseAccount` marks it SUSPENDED. Invitations is shown only while the
account has no organization; Rename and Remove from organization stay greyed on
their pages. Those console actions are Emuplane's, not the emulator's: they are not
rows here, and they are listed on
[Beyond the emulator](../concepts/extensions.md).

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **28**
- Console actions (`/api/exec`, the create page): **28**
- Operations with an emuplane test: **28**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **28**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **14** of **14**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (28/28) · CLI 🟢 Complete (28/28)

- Group: **Infrastructure** · operations: **28** · Console actions: **28**






## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `DescribeOrganization` | describe-organization | AWS Organizations › This AWS account › Organization | tests/control/test_organizations_operations.py |
| `ListRoots` | list-roots | AWS Organizations › AWS accounts › the root row | tests/control/test_organizations_operations.py |
| `ListAccounts` | list-accounts | AWS Organizations › AWS accounts › List view and Export account list | tests/control/test_organizations_operations.py |
| `ListAccountsForParent` | list-accounts-for-parent | AWS Organizations › AWS accounts › the tree under a root or OU | tests/control/test_organizations_operations.py |
| `DescribeAccount` | describe-account | AWS Organizations › AWS accounts › selected account › Details | tests/control/test_organizations_operations.py |
| `CreateAccount` | create-account | AWS Organizations › Add an AWS account | tests/control/test_organizations_operations.py |
| `DescribeCreateAccountStatus` | describe-create-account-status | AWS Organizations › Add an AWS account › the creation result | tests/control/test_organizations_operations.py |
| `MoveAccount` | move-account | AWS Organizations › AWS accounts › Actions › Move | tests/control/test_organizations_operations.py |
| `CloseAccount` | close-account | AWS Organizations › AWS accounts › Actions › Close account (the emulator's CloseAccount, then Emuplane removes the account from the organization) | tests/control/test_organizations_operations.py |
| `CreateOrganizationalUnit` | create-organizational-unit | AWS Organizations › AWS accounts › Actions › Create new | tests/control/test_organizations_operations.py |
| `DescribeOrganizationalUnit` | describe-organizational-unit | AWS Organizations › AWS accounts › selected OU › Details, or an exact OU ID in the filter | tests/control/test_organizations_operations.py |
| `DeleteOrganizationalUnit` | delete-organizational-unit | AWS Organizations › AWS accounts › Actions › Delete | tests/control/test_organizations_operations.py |
| `ListOrganizationalUnitsForParent` | list-organizational-units-for-parent | AWS Organizations › AWS accounts › the tree under a root or OU | tests/control/test_organizations_operations.py |
| `ListParents` | list-parents | AWS Organizations › AWS accounts › selected node › Details › Parent ID | tests/control/test_organizations_operations.py |
| `CreatePolicy` | create-policy | AWS Organizations › Policies › a policy type › Create policy | tests/control/test_organizations_operations.py |
| `DescribePolicy` | describe-policy | AWS Organizations › Policies › a policy › Details and Content | tests/control/test_organizations_operations.py |
| `UpdatePolicy` | update-policy | AWS Organizations › Policies › a policy › Content › Save changes | tests/control/test_organizations_operations.py |
| `DeletePolicy` | delete-policy | AWS Organizations › Policies › a policy type › Delete | tests/control/test_organizations_operations.py |
| `ListPolicies` | list-policies | AWS Organizations › Policies › a policy type, and Attach policy | tests/control/test_organizations_operations.py |
| `AttachPolicy` | attach-policy | AWS Organizations › AWS accounts › selected node › Policies › Attach policy | tests/control/test_organizations_operations.py |
| `DetachPolicy` | detach-policy | AWS Organizations › selected node › Policies › Detach, and a policy › Targets › Detach | tests/control/test_organizations_operations.py |
| `ListPoliciesForTarget` | list-policies-for-target | AWS Organizations › AWS accounts › selected node › Policies | tests/control/test_organizations_operations.py |
| `ListTargetsForPolicy` | list-targets-for-policy | AWS Organizations › Policies › a policy › Targets | tests/control/test_organizations_operations.py |
| `EnablePolicyType` | enable-policy-type | AWS Organizations › Policies › a policy type › Enable | tests/control/test_organizations_operations.py |
| `DisablePolicyType` | disable-policy-type | AWS Organizations › Policies › a policy type › Disable | tests/control/test_organizations_operations.py |
| `TagResource` | tag-resource | AWS Organizations › a selected target or policy › Tags › Save tags | tests/control/test_organizations_operations.py |
| `UntagResource` | untag-resource | AWS Organizations › a selected target or policy › Tags › Save tags | tests/control/test_organizations_operations.py |
| `ListTagsForResource` | list-tags-for-resource | AWS Organizations › a selected target or policy › Tags | tests/control/test_organizations_operations.py |

<!-- coverage:end -->
