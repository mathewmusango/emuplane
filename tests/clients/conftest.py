"""Clients the way a user drives them: the SDK core, the CLI and Terraform's request shape.

These modules exercise real client stacks (botocore, the AWS CLI, Terraform) against the
same emulator the wire tests use. A client that builds a request differently from
`tests/control/sigv4.py` is exactly the class of bug this directory exists to catch.
"""

from __future__ import annotations

import os

import botocore.session
import pytest
from botocore.config import Config


@pytest.fixture(scope="session")
def sdk(s3_endpoint):
    """A botocore client factory: a real signer, real endpoint rules, no boto3 wrapper.

    With `EP_LAB_EMULATOR` set the root fixture points at a live deployment, so a lab
    run signs as an issued key and verifies the deployment's certificate:
    `EP_LAB_ACCESS_KEY`, `EP_LAB_SECRET_KEY` and `EP_LAB_CA_BUNDLE`. Without them the
    suite uses the in-process emulator and the fake key the rest of the suite signs as.
    """

    session = botocore.session.get_session()
    access_key = os.environ.get("EP_LAB_ACCESS_KEY", "EMUPLANETESTKEY")
    secret_key = os.environ.get("EP_LAB_SECRET_KEY", "emuplane-test-secret")
    verify = (
        os.environ.get("EP_LAB_CA_BUNDLE")
        or os.environ.get("SSL_CERT_FILE")
        or True
    )
    if isinstance(verify, str) and verify.lower() in {"0", "false", "no"}:
        verify = False

    def make(service, **overrides):
        options = {
            "endpoint_url": s3_endpoint,
            "region_name": "us-east-1",
            "aws_access_key_id": access_key,
            "aws_secret_access_key": secret_key,
            "verify": verify,
            "config": Config(
                retries={"max_attempts": 0},
                connect_timeout=5,
                read_timeout=60,
            ),
        }
        options.update(overrides)
        return session.create_client(service, **options)

    return make
