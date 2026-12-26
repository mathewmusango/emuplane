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

<Figure
  src="/img/console/security-credentials-created.png"
  alt="Security credentials: the created access key id and a masked secret, with Download .csv"
  caption="Security credentials › Access key created: the id and secret, shown once."
/>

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

## Verified services

One `endpoints` key covers a whole service, and a service left out still targets
AWS. These keys have been applied against a deployment with Terraform 1.15.9
and AWS provider 6.67.0, through a real root module and the provider's own
calls (account, bucket tags, managed-key lookup):

| Service | `endpoints` key | Resources and data sources applied | Client tests |
| --- | --- | --- | --- |
| S3 | `s3` | `aws_s3_bucket` (with tags), `aws_s3_bucket_versioning`, `aws_s3_bucket_server_side_encryption_configuration`, `aws_s3_bucket_public_access_block`, `aws_s3_bucket_policy`, `aws_s3_objects`, the `s3` backend and `terraform_remote_state` | `test_terraform_apply.py`, `test_sdk_s3.py` |
| S3 Control | `s3control` | the provider's bucket-tag read (`ListTagsForResource`) on `{account}.<gateway-host>` | `test_terraform_apply.py`, `test_client_shapes.py` |
| STS | `sts` | `aws_caller_identity` | `test_sdk_lambda_logs.py`, `tests/control/test_sts.py` |
| IAM | `iam` | `aws_iam_role`, `aws_iam_policy`, `aws_iam_role_policy_attachment`, `aws_iam_openid_connect_provider` | `test_sdk_iam_apigateway.py` |
| Access Analyzer | `accessanalyzer` | `aws_accessanalyzer_analyzer` | `test_sdk_service_matrix.py` |
| KMS | `kms` | `DescribeKey` for the AWS-managed `alias/aws/dynamodb` behind SSE on a table | `test_sdk_kms_ec2.py`, `test_sdk_kms_operations.py` |
| DynamoDB | `dynamodb` | `aws_dynamodb_table` with server-side encryption, TTL and a global secondary index, and its ACTIVE waiter | `test_terraform_apply.py`, `test_sdk_dynamodb_lifecycle.py` |
| EC2 | `ec2` | `aws_vpc`, `aws_subnet`, `aws_security_group`, `aws_vpc_endpoint`, `aws_availability_zones`, `aws_prefix_list` | `test_sdk_kms_ec2.py` |
| Lambda | `lambda` | `aws_lambda_function`, `aws_lambda_permission` | `test_sdk_lambda_operations.py`, `test_sdk_lambda_logs.py` |
| API Gateway v2 | `apigatewayv2` | `aws_apigatewayv2_api`, `_stage`, `_integration`, `_route` | `test_sdk_apigateway_operations.py`, `test_sdk_iam_apigateway.py` |
| CloudFront | `cloudfront` | `aws_cloudfront_distribution`, `aws_cloudfront_origin_access_control`, `aws_cloudfront_origin_request_policy`, `aws_cloudfront_response_headers_policy`, `aws_cloudfront_function` | `test_sdk_cloudfront_headers.py` |
| WAFv2 | `wafv2` | `aws_wafv2_web_acl`, `aws_wafv2_web_acl_association` | `test_sdk_service_matrix.py`, `tests/control/test_wafv2_operations.py` |

The client tests live in `tests/clients/`; they sign through botocore or drive
the Terraform provider itself, so a service whose provider shape changes fails
there before it reaches a plan. EBS shares the `ec2` key and has no key of its
own.

These services have a client test and a provider endpoint key, but no Terraform
apply has been run against a deployment yet; add the row above once one is:

| Service | `endpoints` key | Client tests |
| --- | --- | --- |
| API Gateway (v1) | `apigateway` | `test_sdk_apigateway_operations.py` |
| ACM | `acm` | `test_sdk_acm_operations.py` |
| Cloud Control | `cloudcontrol` | `test_sdk_cloudcontrol_operations.py` |
| CloudFormation | `cloudformation` | `test_sdk_dynamodb_cloudformation.py` |
| CloudTrail | `cloudtrail` | `test_sdk_cloudtrail_operations.py` |
| CloudWatch | `cloudwatch` | `test_sdk_cloudwatch_metrics.py` |
| CloudWatch Logs | `logs` | `test_sdk_lambda_logs.py` |
| ECR | `ecr` | `test_sdk_service_matrix.py`, `test_aws_cli.py` |
| ElastiCache | `elasticache` | `test_sdk_elasticache.py` |
| Route 53 | `route53` | `test_sdk_route53_operations.py` |
| Secrets Manager | `secretsmanager` | `test_sdk_secretsmanager_operations.py` |
| Signer | `signer` | `test_sdk_signer_operations.py` |

Terraform's provider asks for a resource's state until it is ready, so a key
that answers a create but not its readback shows up as a plan that never
settles — `test_terraform_apply.py` is the lab test that catches it for the
services it covers.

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
