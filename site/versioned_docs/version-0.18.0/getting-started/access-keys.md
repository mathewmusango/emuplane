---
sidebar_position: 4
title: Access keys
---

The console signs people in with a session; a client signs with a key. An
**access key** is what the AWS CLI, Terraform or an SDK uses to call the gateway.

## Create one

1. Sign in at `/login` as the account's **root user** — the email address the
   account was created with.

   ![The sign-in screen: root user or IAM user](/img/sign-in.png)

2. Open **Security credentials** — the account menu — and find the **Access keys** table.
3. Choose **Create access key**, give it a name (the machine or pipeline that will
   use it), and create it.
4. Copy or download the **secret access key** from the success alert. **Download
   .csv** writes the key id and the secret, with the region, account and user, in
   the AWS console's CSV shape. It is shown once: afterwards the table shows only
   a masked id and a masked secret.

![Security credentials: the access-key table before any key exists](/img/console/security-credentials.png)

![Access key created: the id and the secret with copy buttons, and Download .csv. The secret is masked in this picture](/img/console/security-credentials-created.png)

An account holds up to **two** keys, so a new key can be minted and proved before
the old one is deleted. Deleting a key stops every client still using it, with no
grace period.

## Use it

```bash
export AWS_ENDPOINT_URL=http://localhost:4570
export AWS_ACCESS_KEY_ID=<the key id>
export AWS_SECRET_ACCESS_KEY=<the secret from the dialog>

aws s3 ls
```

The gateway reads the account from the key, turns on any catalogue region the account
has not used yet, and forwards the request. Behind a proxy, `AWS_ENDPOINT_URL` is
the gateway's public address instead of `localhost:4570`; the role split keeps the
gateway on `:4571`.

Terraform takes the same endpoint, but not the same environment variables:
`s3_use_path_style = true` must be in the `provider "aws"` block (provider
6.67.0 ignores `AWS_S3_USE_PATH_STYLE`), and the S3 backend and
`terraform_remote_state` need their own `endpoint` and `skip_*` flags. See
[Terraform](../guides/terraform.md).

## Root accounts and IAM users, today

- **Sign-up creates a root account.** Root owns its tenancy — buckets, keys,
  regions — and nothing outside it.
- **IAM users are created and managed in the console.** The **IAM users** page
  lists them, creates one with a console password, sets a new password and deletes
  the identity with its keys and policies; each user opens on tabs for groups and
  policies, access keys, MFA, sign-in profile, service credentials and tags. The
  control API keeps the same operations (`POST /api/users`, see the
  [control API reference](../reference/control-api.md)); an IAM user signs in at
  `/login` choosing **IAM user**, with the account name, the user name and their
  password.
- A key belongs to one principal. An IAM user's key reaches that account and no
  other, exactly like root's.
