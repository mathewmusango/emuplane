---
sidebar_position: 2
title: Accounts, regions and keys
---

An **account** in Emuplane is a tenancy: it owns its users, its buckets, its
access keys and its list of enabled regions. Nothing crosses it except the
deployment's bearer token.

```mermaid
flowchart LR
  acct["Account<br/>123456789012"]
  acct --> users["Users<br/>root + IAM"]
  acct --> keys["Access keys<br/>used by tools"]
  acct --> regions["Enabled regions<br/>us-east-1, us-west-2, …"]
  acct --> res["Buckets and access points<br/>scoped to the account"]
  users --> sessions["Sessions<br/>console cookies"]
```

## Accounts

- A 12-digit id, a name, and a root user created at sign-up.
- IAM users belong to one account and can be given their own password.

### Root owns the account; IAM users join it

- The **root user is the account**. Sign-up asks for an email address, an
  account name and a password, and creates both in one step: the account is
  named by you, and its root principal is `root`, identified by that email.
- Root has **full access to its own account and to nothing else**. It is not a
  global root, and it cannot read or change another account's state.
- **IAM users join** the account. You add them inside it, and their names are
  unique **within that account**, so two accounts may each have an `alice`.
- A user name therefore only has to be understood in its account: the console
  shows the account name beside the account id and the user name as the identity
  inside it, because they live at different levels.
- An **email address belongs to one principal only**, deployment-wide: two root
  accounts cannot share one. One mailbox can still hold several root accounts,
  because a `+` suffix is a different address — `ops+management@example.com` and
  `ops+test@example.com` are two root users with two passwords, and both arrive
  in the same inbox. That uniqueness is what makes a password reset unambiguous:
  `/forgot` finds one account, not the first row that matches. A store written
  before the rule is not guessed at — an address two principals share resets
  neither, and an administrator issues the link.
- **A reset is one address, so the form asks for the address.** `/forgot` takes an
  email and mails a single-use link to the principal that holds it — root or IAM
  user. The uniqueness above is what makes that unambiguous, so an IAM user needs a
  distinct address of its own (`ops+deploy@example.com`, not the root's). A root
  reset also reopens a suspended account, because proving the root credential is the
  way back.
- Signing in follows the same split: root mode takes the **email**, IAM mode
  takes the **account and the user name**.
- The deployment bearer token is the one principal that may cross tenancies, and
  it exists so an operator can administer the deployment rather than to act as a
  global root.

## Regions

- `us-east-1` is always enabled; it cannot be removed.
- Every other region has to be **enabled**, either from the console or **on first
  use** — a request signed for a catalogue region the account has not used yet
  enables it, exactly as the console's region menu does.
- The gateway enforces this per request: a region outside the catalogue
  (`REGION_CHOICES`) is refused with `403 AccessDenied`, and a catalogue region is
  enabled before the request is forwarded.
- A bucket keeps its own home region. A request signed for a different region
  gets `301 PermanentRedirect` with `x-amz-bucket-region`, and the console reads
  that to send the page to the right place.

## Access keys

Access keys are what your tools use. They are minted per account in the console,
shown **once**, and the secret is not readable afterwards.

The gateway resolves the key to its account and checks the request's signing
region. With `EP_GATEWAY_AUTH=on` (the compose and Helm default) it verifies the
SigV4 signature itself and refuses a wrong secret, an unknown key or an anonymous
call; a bare process defaults to off. A signed request must carry an `x-amz-date`
inside the 15-minute clock window, and a presigned URL must carry an `X-Amz-Expires`
of at most seven days and is refused once that window passes. Treat account ids as
sensitive either way and keep the endpoint off any network you do not control.

## Sessions

- A console session is a cookie; the server keeps it keyed by a hash of the
  token, so a stolen cookie store does not hand anyone a working session.
- Resetting a password revokes that user's sessions.
- `/forgot` issues a single-use link. With no mail transport configured — the
  default — it says to ask an administrator, and `python /app/password.py`
  inside the container does the reset, writing any generated password to a `0600`
  file rather than printing it.

## What a token is, and is not

| Credential | Used by | Scope |
| --- | --- | --- |
| Console session | a person in the browser | one account, until it expires or is revoked |
| Access key | aws-cli, terraform, SDKs | one account, through the gateway |
| Bearer token | the deployment / operators | every account — the only cross-tenant principal |
