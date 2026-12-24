# Client surfaces

The wire tests under `tests/control/` and `tests/s3/` sign with the control's own SigV4
helper. These modules use the clients a user actually holds, because a client can build a
request differently from our helper — an endpoint rule that prepends an account id is the
example that mattered (#632).

| Surface | Module | Runs in CI |
| --- | --- | --- |
| AWS SDK (botocore) | `test_sdk_s3.py`, `test_sdk_lambda_logs.py`, `test_sdk_dynamodb_cloudformation.py`, `test_sdk_dynamodb_lifecycle.py`, `test_sdk_dynamodb_operations.py`, `test_sdk_kms_ec2.py`, `test_sdk_kms_operations.py`, `test_sdk_acm_operations.py`, `test_sdk_cloudcontrol_operations.py`, `test_sdk_cloudtrail_operations.py`, `test_sdk_ebs_operations.py`, `test_sdk_route53_operations.py`, `test_sdk_signer_operations.py`, `test_sdk_iam_apigateway.py`, `test_sdk_apigateway_operations.py`, `test_sdk_cloudfront_headers.py`, `test_sdk_secretsmanager_operations.py`, `test_sdk_service_matrix.py` | yes |
| Client request shapes | `test_client_shapes.py` | yes |
| AWS CLI | `test_aws_cli.py` | when `aws` is installed |
| Terraform | `test_terraform_apply.py` (bucket + tags, DynamoDB SSE/TTL/GSI) | lab only (gated) |

The services the provider has been applied against, and the endpoint key each one
needs, are listed in `site/docs/guides/terraform.md` under *Verified services*; a
new service adds a row there next to its client test.

The client modules follow the paths a Terraform module drives, not just our own signer:
KMS `DescribeKey` for the managed DynamoDB key, EC2 `DescribeAvailabilityZones`, the
DynamoDB SSE/TTL/GSI lifecycle and its ACTIVE waiter, an IAM role with an AWS-managed
policy attached, an API Gateway v2 HTTP API, and a CloudFront response-headers policy.
The dependency services carry their full advertised operation set through botocore
(KMS, ACM, Cloud Control API, CloudTrail, EBS, Route 53 and Signer), and the CLI module
runs a lifecycle for each of them as well as S3, ECR and the S3 children.
A service the provider touches has a client-shaped test, so an endpoint rule or response
shape that breaks a tool fails here first.

`test_sdk_service_matrix.py` is the full-coverage SDK pass: one real botocore call per
advertised service. Its coverage test reads the generated `web/src/serviceManifest.json`,
so a MiniStack bump that advertises a new service fails the suite until that service is
either added to the matrix or given a documented reason in `NOT_ADDRESSABLE`. Run it on
each support-window bump, in-process and against the lab:

```bash
EP_LAB_EMULATOR=https://emuplane.example.com \
EP_LAB_ACCESS_KEY=... EP_LAB_SECRET_KEY=... \
EP_LAB_CA_BUNDLE=/path/to/rootCA.pem \
python3 -m pytest tests/clients -q
```

The lab variables make every client test sign as an issued key and verify the
deployment's certificate; without them the suite uses the in-process emulator.

The SDK modules use the in-process emulator, so they need `EP_EMULATOR_SRC` like the rest
of the suite. The CLI runs against the same endpoint. Terraform downloads its provider
from the registry and needs a deployment whose wildcard host and certificate answer, so it
runs on the lab with:

```bash
EP_TERRAFORM_TEST=1 \
EP_LAB_EMULATOR=https://emuplane.example.com \
EP_TF_ACCESS_KEY=... EP_TF_SECRET_KEY=... \
python3 -m pytest tests/clients/test_terraform_apply.py -q
```

The run creates its own bucket, so repeat runs never collide. `EP_TF_INSECURE=false`
turns TLS verification on; with a private CA, point `SSL_CERT_FILE` at its root:

Credentials are passed as environment variables, never written to the test tree or a log.
