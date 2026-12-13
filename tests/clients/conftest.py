"""Clients the way a user drives them: the SDK core, the CLI and Terraform's request shape.

These modules exercise real client stacks (botocore, the AWS CLI, Terraform) against the
same emulator the wire tests use. A client that builds a request differently from
`tests/control/sigv4.py` is exactly the class of bug this directory exists to catch.
"""

from __future__ import annotations

import botocore.session
import pytest
from botocore.config import Config


@pytest.fixture(scope="session")
def sdk(s3_endpoint):
    """A botocore client factory: a real signer, real endpoint rules, no boto3 wrapper."""

    session = botocore.session.get_session()

    def make(service, **overrides):
        options = {
            "endpoint_url": s3_endpoint,
            "region_name": "us-east-1",
            "aws_access_key_id": "EMUPLANETESTKEY",
            "aws_secret_access_key": "emuplane-test-secret",
            "config": Config(
                retries={"max_attempts": 0},
                connect_timeout=5,
                read_timeout=60,
            ),
        }
        options.update(overrides)
        return session.create_client(service, **options)

    return make
