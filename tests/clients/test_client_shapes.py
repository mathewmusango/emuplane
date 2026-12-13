"""The request a client builds, independent of whether it can resolve the host.

S3 Control is addressed by the SDK, not by us: its endpoint rules prepend the account
id to whatever host is configured, which is why the deployment routes a wildcard host
(and its certificate carries a wildcard SAN). Pinning the shape here means a change in
botocore — or a provider that stops matching it — fails a test instead of a deployment.
"""

from __future__ import annotations

import botocore.session
import pytest


class Captured(Exception):
    """Stops the request at the wire, so the test never needs a host that resolves."""


def test_botocore_addresses_s3_control_at_the_account_prefixed_host():
    session = botocore.session.get_session()
    client = session.create_client(
        "s3control",
        region_name="us-east-1",
        endpoint_url="https://emuplane.example.com",
        aws_access_key_id="EMUPLANETESTKEY",
        aws_secret_access_key="emuplane-test-secret",
    )
    captured = {}

    def capture(request, **_kwargs):
        captured["url"] = request.url
        captured["headers"] = {
            key.lower(): value.decode() if isinstance(value, bytes) else value
            for key, value in request.headers.items()
        }
        raise Captured

    client.meta.events.register("before-send", capture)
    with pytest.raises(Captured):
        client.list_tags_for_resource(
            AccountId="112803982846",
            ResourceArn="arn:aws:s3:::demo-bucket",
        )

    assert captured["url"].startswith("https://112803982846.emuplane.example.com/")
    assert "/v20180820/tags/" in captured["url"]
    assert captured["headers"]["x-amz-account-id"] == "112803982846"
