"""ECS Container Credentials on the wire: `GET /v2/credentials/<id>`.

A container asks this route for its task role's temporary credentials. Since
1.6.2 the emulator issues a registered task-role session, so the in-process test
registers one through the emulator's own `imds.register_task_credentials`; the
older releases answered a document for any id.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

import pytest
from conftest import ACCOUNT, at_least

REGION = "us-east-1"
CRED_ID = "01234567-89ab-cdef-0123-456789abcdef"
TASK = f"arn:aws:ecs:{REGION}:{ACCOUNT}:task/ops-credentials/ops-credentials-task"
ROLE = f"arn:aws:iam::{ACCOUNT}:role/ops-credentials-role"


def fetch(endpoint, cred_id: str = CRED_ID) -> dict:
    with urllib.request.urlopen(f"{endpoint}/v2/credentials/{cred_id}", timeout=30) as response:
        assert response.status == 200
        return json.loads(response.read())


def seed() -> None:
    """Register the task credential a running awsvpc task would have."""
    from ministack.services import imds  # noqa: PLC0415 - the emulator's own registration call

    imds.register_task_credentials(CRED_ID, TASK, ROLE)


@pytest.fixture
def credentials(endpoint):
    if at_least("1.6.2"):
        if os.environ.get("EP_LAB_EMULATOR"):
            pytest.skip("the credential is registered inside the emulator's process, not over HTTP")
        seed()
    return endpoint


def test_container_credentials_answers_a_task_role_document(credentials):
    document = fetch(credentials)
    assert document["AccessKeyId"]
    assert document["SecretAccessKey"]
    assert document["Token"]
    assert document["Expiration"]
    if at_least("1.6.2"):
        assert document["RoleArn"] == ROLE
    else:
        assert document["RoleArn"].endswith(":role/ministack-ecs-task-role")


def test_container_credentials_refuses_an_unknown_id_on_a_newer_emulator(credentials):
    if not at_least("1.6.2"):
        pytest.skip("1.6.1 answers a document for any credential id")
    try:
        fetch(credentials, "00000000-0000-0000-0000-000000000000")
    except urllib.error.HTTPError as error:
        assert error.code == 404
    else:
        raise AssertionError("an unregistered credential id answered a document")
