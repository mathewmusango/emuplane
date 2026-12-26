---
sidebar_position: 2
title: IAM
---

The IAM pages are the console's deepest identity surface. Every advertised
operation is reachable as a click, the identity windows keep their writes on the
same page, and JSON is offered where a document is the natural input rather than
being the only way to act.

## The dashboard

![The IAM dashboard: security recommendations for the signed-in identity, the account card with the IAM users' sign-in URL and the resource counts](/img/console/iam-dashboard.png)

The dashboard reads the account summary, the emulator's account alias, and the
counts for users, groups, roles, policies and identity providers. A root session
sees the root's security recommendations and **Add MFA** / **Remove MFA** for the
root user; an IAM user sees whether the root has MFA as well as its own enrolment
action.

The emulator's IAM alias is editable here. The sign-in URL shown for IAM users is
`<console>/login?account=<alias>`; Emuplane's own sign-in still uses the account
name in the top bar.

## IAM users

![The IAM users page: the users the emulator holds, a console sign-in column, and MFA per user](/img/console/iam-users.png)

The list reads every user from IAM, resolves each user's groups and MFA devices,
and marks whether a console record exists. **Create user** sets the user's name,
email, password and whether a reset is required on first sign-in. The toolbar can
delete a selected user or set a new password, and a user created outside Emuplane
remains visible even when it has no console record.

Selecting a row opens the user window; the **IAM users** sidebar entry stays
highlighted while you are inside it.

### The user window

![An IAM user window on its Permissions tab: groups chosen by checkbox, the permissions boundary and attached and inline policies](/img/console/iam-user-detail.png)

| Tab | Reads | Writes |
| --- | --- | --- |
| **Permissions** | groups, permissions boundary, attached policies, inline policies | add/remove group membership from a checked list, set/remove the boundary, attach/detach policies, save/delete inline policies |
| **Access keys** | access keys and their last-used summary | create, activate/deactivate, delete |
| **MFA** | Emuplane MFA state | enable/disable MFA with a QR code and a two-code check |
| **Sign-in profile** | Emuplane console sign-in settings | enable/disable console sign-in, set or generate a password, email it, require a reset |
| **Service credentials** | service-specific credentials | create, activate/deactivate, reset, delete |
| **Tags** | the user's tags | add and remove one key and value at a time |

Groups are chosen from the available groups rather than typed as an ARN. Policy
documents open in the JSON editor with a form builder alongside it; a refusal
from the emulator is shown in the alert rather than hidden.

![An IAM user's Access keys tab: the keys with status and creation time, and deactivate, last used and delete on each row](/img/console/iam-user-keys.png)

![An IAM user's Tags tab: the user's tags, added and removed a key and value at a time](/img/console/iam-user-tags.png)

### Sign-in profile

![An IAM user's Sign-in profile tab: enable or disable console sign-in, set or generate a password, email it, and require a reset](/img/console/iam-user-signin.png)

The console sign-in profile is Emuplane's own record: it turns console login on or
off, keeps CLI access keys working either way, takes a manual password or generates
one, can email the password when a relay is configured, and can require a password
reset on the next sign-in. The emulator's own login-profile operations stay on the
wire and AWS CLI; the console keeps the two layers from mixing.

### MFA

![An IAM user's MFA tab: enable or disable Emuplane MFA with the two authentication codes](/img/console/iam-user-mfa.png)

MFA is Emuplane's TOTP check with one device per principal: **Enable MFA** shows a
QR code and base32 seed, takes the two consecutive six-digit authentication codes,
and **Disable MFA** removes the device. The controls drive the emulator's virtual
MFA device operations for that user behind the scenes; `ResyncMFADevice` stays on
the wire rather than in the console.

## IAM user groups

![The IAM user groups page](/img/console/iam-groups.png)

Groups open on a window with **Users** and **Permissions** tabs. Membership is a
multiselect of the available users with one **Add selected users** action; each
current member has its own **Remove**. The Permissions tab carries the same
attached-policy and inline-policy editors as a user.

![A group window on its Users tab, with the multiselect for adding users and each member's remove action](/img/console/iam-group-detail.png)

## Roles

![The Roles page: each role's trusted entity and path](/img/console/iam-roles.png)

A role window carries **Trust policy**, **Permissions**, **Instance profiles**,
**Tags** and **Service-linked** tabs. The trust policy opens in a JSON/form editor
and the permissions boundary is set or removed from the same tab; instance
profiles are reached from the role and from their own page under Roles.

![A role window on its Trust policy tab, with the JSON editor and permissions boundary](/img/console/iam-role-detail.png)

![A role window on its Permissions tab, with the attached and inline policies](/img/console/iam-role-permissions.png)

![The Instance profiles page under Roles: each profile's name, path, role and ARN](/img/console/iam-instance-profiles.png)

## Policies

![The Policies page: AWS-managed and customer-managed policies with attachment counts](/img/console/iam-policies.png)

A policy window opens on **Policy document**, with **Versions**, **Entities** and
**Tags** beside it. The document can be viewed as JSON or edited with the form
builder and saved as a new default version; the entities tab answers which users,
groups and roles use the policy.

![A policy window on its Policy document tab](/img/console/iam-policy-detail.png)

## Identity providers

![The Identity providers page with an OIDC provider and a SAML provider](/img/console/iam-providers.png)

Identity providers are listed by type. **Add provider** accepts a form for OIDC
or SAML, or a JSON provider block; the JSON path also picks a custom provider type
when the block names one. OIDC reads its URL, client IDs and thumbprints, and a SAML
provider's metadata document can be edited in its window.

## Server certificates, settings and the credential report

![The Server certificates page: uploaded certificates with name, path, uploaded date and ARN](/img/console/iam-server-certificates.png)

- **Server certificates** uploads a certificate (name, path, PEM body, private key
  and optional chain), and opens a certificate window for rename, tags and delete.
- **Account settings** edits the emulator's password policy and account alias.
- **Credential report** generates and downloads the emulator's CSV, reads
  authorization details, and starts and reads a service last-accessed report.

## Coverage

Every IAM operation the emulator advertises is covered in both journeys — **GUI
93/93** (93 shown in the console; 5 are not console actions) and **CLI 98/98** — on
the [IAM coverage page](../reference/iam-coverage.md). The journey pairs are separate
because every GUI action is a CLI operation, not the reverse: a green GUI always
implies a green CLI, while a CLI can be green with the GUI still in progress.

## What is not here

The pages the emulator has no operations for — Access Analyzer, the policy
simulator, root access management, temporary delegation requests and multi-account
access — are absent rather than drawn as dead controls. The
[Limits](../reference/limits.md) page records those gaps and the console's own
constraints, such as the root MFA record living in Emuplane's control store.
