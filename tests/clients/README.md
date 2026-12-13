# Client surfaces

The wire tests under `tests/control/` and `tests/s3/` sign with the control's own SigV4
helper. These modules use the clients a user actually holds, because a client can build a
request differently from our helper — an endpoint rule that prepends an account id is the
example that mattered (#632).

| Surface | Module | Runs in CI |
| --- | --- | --- |
| AWS SDK (botocore) | `test_sdk_s3.py`, `test_sdk_lambda_logs.py`, `test_sdk_dynamodb_cloudformation.py` | yes |
| Client request shapes | `test_client_shapes.py` | yes |
| AWS CLI | `test_aws_cli.py` | when `aws` is installed |
| Terraform | `test_terraform_apply.py` | lab only (gated) |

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
