---
sidebar_position: 4
title: Terraform
---

The AWS provider and Terraform's own S3 backend both talk to the gateway, but
their settings do not cross: `endpoints` on the provider do not reach the
backend, and the `backend "s3"` block does not reach `provider "aws"`.
Verified with Terraform 1.15.9 and AWS provider 6.67.0.

## The provider

Point the provider at the gateway and turn on path-style S3 addressing in the
provider block:

```hcl
provider "aws" {
  region = "us-east-1"

  s3_use_path_style           = true
  skip_credentials_validation = true
  skip_region_validation      = true
  skip_requesting_account_id  = true
  skip_metadata_api_check     = true

  endpoints {
    s3        = "http://localhost:4570"
    s3control = "http://localhost:4570"
    sts       = "http://localhost:4570"
    iam       = "http://localhost:4570"
  }
}
```

Credentials are the issued access key (`AWS_ACCESS_KEY_ID`,
`AWS_SECRET_ACCESS_KEY`), the region must be one the account has enabled, and
the gateway address is `http://localhost:4570` or the public host behind a
proxy (`:4571` in the role split).

**`s3_use_path_style = true` must be in the `provider "aws"` block.** Provider
6.67.0 ignores `AWS_S3_USE_PATH_STYLE`; with only the environment variable a
plan-time read addresses `{bucket}.<gateway-host>` and retries for minutes
instead of failing. Path style is the supported form — virtual-hosted requests
are parsed best-effort ([Addressing](../reference/limits.md#addressing)).

Set an `endpoints` entry for every service the configuration calls: without
another override, a service left out still targets AWS. `s3`, `s3control` and
`sts` are the ones reached before any resource exists — S3 Control adds the
account label to the host and is served by the deployment's wildcard route, and
STS answers session calls (`aws sts get-caller-identity`, assume-role and web
identity). The `skip_*` settings above stop the provider asking AWS about
credentials, region, account and instance metadata before it starts.

## The S3 backend

For state in S3, the `backend "s3"` block is configured separately and provider
settings do not apply to it. The usual state settings are not enough:
`endpoint`, `use_path_style` and the `skip_*` flags have to be passed at `init`
time with `-backend-config`.

```hcl
terraform {
  backend "s3" {
    bucket       = "tf-state"
    key          = "app/terraform.tfstate"
    region       = "us-east-1"
    use_lockfile = true
    encrypt      = true
  }
}
```

```bash
terraform init \
  -backend-config="endpoint=http://localhost:4570" \
  -backend-config="use_path_style=true" \
  -backend-config="skip_credentials_validation=true" \
  -backend-config="skip_region_validation=true" \
  -backend-config="skip_requesting_account_id=true" \
  -backend-config="skip_s3_checksum=true"
```

Without these, `init` addresses `{bucket}.<gateway-host>` instead of the
gateway, which reads as the emulator being slow rather than as a configuration
error. The backend uses the same `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY` from the environment; `bucket`, `key`, `region`,
`use_lockfile` and `encrypt` stay in the block or move to `-backend-config` as
your setup prefers.

## Reading another stack's state

`data "terraform_remote_state"` builds a second S3 backend from its own
`config`, not from the `terraform` block or the provider, so it has to repeat
the same flags:

```hcl
data "terraform_remote_state" "app" {
  backend = "s3"

  config = {
    bucket = "tf-state"
    key    = "app/terraform.tfstate"
    region = "us-east-1"

    endpoint                    = "http://localhost:4570"
    use_path_style              = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }
}
```

That puts the endpoint and the other flags in the repository as
environment-specific configuration; keep it with the rest of your environment
settings.
