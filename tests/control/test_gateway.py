"""S3 through the gateway — the surface `aws cli` and Terraform actually hit, as SigV4-shaped HTTP."""

from __future__ import annotations

from conftest import ACCOUNT, OTHER, s3

LOCATION = (
    b'<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">'
    b"<LocationConstraint>eu-west-1</LocationConstraint>"
    b"</CreateBucketConfiguration>"
)


def test_the_public_path_prefix_is_stripped():
    from core import net

    assert net.strip_path_prefix("/gateway/s3?x=1", "/gateway") == "/s3?x=1"
    assert net.strip_path_prefix("/gateway", "/gateway") == "/"
    assert net.strip_path_prefix("/other", "/gateway") == "/other"
    assert net.strip_path_prefix("/gatewayfoo", "/gateway") == "/gatewayfoo"


def test_the_path_prefix_comes_from_the_environment(monkeypatch):
    from core import net

    monkeypatch.setenv("EP_GATEWAY_PATH_PREFIX", "/gateway/")
    assert net.gateway_path_prefix() == "/gateway"
    monkeypatch.delenv("EP_GATEWAY_PATH_PREFIX")
    assert net.gateway_path_prefix() == ""


def test_a_create_is_forwarded_and_the_name_is_claimed(control, gateway):
    status, _headers, body = s3(gateway, "PUT", "/gw-created-bucket")
    assert status == 200, body

    claim = control.REGISTRY.buckets.get("gw-created-bucket")
    assert claim is not None, "the gateway must claim the name it creates"
    assert claim["account_id"] == ACCOUNT
    assert claim["region"] == "us-east-1"


def test_a_name_held_by_another_account_is_refused(control, gateway):
    assert s3(gateway, "PUT", "/gw-shared-name", account=OTHER)[0] == 200

    status, _headers, body = s3(gateway, "PUT", "/gw-shared-name", account=ACCOUNT)
    assert status == 409
    assert b"BucketAlreadyExists" in body
    assert control.REGISTRY.buckets["gw-shared-name"]["account_id"] == OTHER


def test_a_region_outside_the_catalogue_is_refused(control, gateway):
    status, _headers, body = s3(gateway, "PUT", "/gw-mars-bucket", region="mars-north-1")
    assert status == 403
    assert b"not enabled" in body
    assert "gw-mars-bucket" not in control.REGISTRY.buckets


def test_a_known_region_is_enabled_on_first_use(control, gateway):
    account = control.ACCOUNTS.accounts[ACCOUNT]
    assert "eu-west-1" not in control.ACCOUNTS.regions_of(account)

    status, _headers, body = s3(
        gateway, "PUT", "/gw-eu-bucket", region="eu-west-1", body=LOCATION
    )
    assert status == 200, body
    assert "eu-west-1" in control.ACCOUNTS.regions_of(control.ACCOUNTS.accounts[ACCOUNT])


def test_a_request_signed_for_another_region_answers_301(control, gateway):
    assert s3(gateway, "PUT", "/gw-301-bucket")[0] == 200

    status, headers, _body = s3(
        gateway, "HEAD", "/gw-301-bucket/anything", region="us-west-2"
    )
    assert status == 301
    assert headers.get("x-amz-bucket-region") == "us-east-1"


def test_a_delete_releases_the_name(control, gateway):
    assert s3(gateway, "PUT", "/gw-release-bucket")[0] == 200
    assert "gw-release-bucket" in control.REGISTRY.buckets

    status, _headers, body = s3(gateway, "DELETE", "/gw-release-bucket")
    assert status in (200, 204), body
    assert "gw-release-bucket" not in control.REGISTRY.buckets


def test_an_empty_bucket_is_deletable_under_mfa_delete(control, gateway):
    """AWS keeps MFA on the version deletes; an empty bucket still deletes."""
    assert s3(gateway, "PUT", "/gw-mfa-bucket")[0] == 200
    control.REGISTRY.set_flag("gw-mfa-bucket", "mfa_delete", "Enabled")

    status, _headers, _body = s3(gateway, "DELETE", "/gw-mfa-bucket")
    assert status in (200, 204)


MFA_DELETE = (
    b'<VersioningConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">'
    b"<Status>Enabled</Status><MfaDelete>Enabled</MfaDelete>"
    b"</VersioningConfiguration>"
)


def test_enabling_mfa_delete_needs_the_header(control, gateway):
    assert s3(gateway, "PUT", "/gw-mfa-set")[0] == 200

    status, _headers, body = s3(gateway, "PUT", "/gw-mfa-set?versioning", body=MFA_DELETE)
    assert status == 403
    assert b"x-amz-mfa" in body
    assert control.REGISTRY.buckets["gw-mfa-set"].get("mfa_delete") != "Enabled"


def test_enabling_mfa_delete_needs_a_root_caller(control, gateway):
    assert s3(gateway, "PUT", "/gw-mfa-root")[0] == 200
    control.ACCOUNTS.add_principal(ACCOUNT, "limited", "iam")
    control.ACCOUNTS.add_access_key(ACCOUNT, "limited", "primary", "AKIALIMITED000000", "secret")

    status, _headers, body = s3(
        gateway,
        "PUT",
        "/gw-mfa-root?versioning",
        account="AKIALIMITED000000",
        body=MFA_DELETE,
        headers={"x-amz-mfa": "serial 123456"},
    )
    assert status == 403
    assert b"root user" in body


def test_enabling_mfa_delete_persists_and_is_read_back(control, gateway):
    assert s3(gateway, "PUT", "/gw-mfa-read")[0] == 200

    status, _headers, _body = s3(
        gateway,
        "PUT",
        "/gw-mfa-read?versioning",
        body=MFA_DELETE,
        headers={"x-amz-mfa": "serial 123456"},
    )
    assert status == 200
    assert control.REGISTRY.buckets["gw-mfa-read"]["mfa_delete"] == "Enabled"

    status, _headers, body = s3(gateway, "GET", "/gw-mfa-read?versioning")
    assert status == 200
    assert b"<MfaDelete>Enabled</MfaDelete>" in body


def test_a_version_delete_needs_the_code(control, gateway):
    assert s3(gateway, "PUT", "/gw-mfa-del")[0] == 200
    control.REGISTRY.set_flag("gw-mfa-del", "mfa_delete", "Enabled")

    assert s3(gateway, "DELETE", "/gw-mfa-del/obj?versionId=abc")[0] == 403
    status, _headers, _body = s3(
        gateway,
        "DELETE",
        "/gw-mfa-del/obj?versionId=abc",
        headers={"x-amz-mfa": "serial 123456"},
    )
    assert status != 403


def test_an_unknown_access_key_does_not_become_an_account(control, gateway):
    """The 12-digit account is the root; an unknown access key resolves to no account rather than to itself."""
    key = "AKIDEXAMPLE000000000"
    assert not control.ACCOUNTS.account_for_key(key)

    status, _headers, _body = s3(gateway, "PUT", "/gw-unknown-key", account=key)
    claim = control.REGISTRY.buckets.get("gw-unknown-key") or {}
    assert claim.get("account_id") != key


def test_an_unsigned_listing_of_every_bucket_is_refused(gateway):
    """ListBuckets is account-scoped: without an access key there is no account to list for."""
    status, _headers, body = s3(gateway, "GET", "/", headers={"Authorization": ""})
    assert status == 403, body
    assert b"AccessDenied" in body
    assert b"ListAllMyBucketsResult" not in body


def test_a_signed_listing_of_every_bucket_still_answers(gateway):
    status, _headers, body = s3(gateway, "GET", "/")
    assert status == 200, body
    assert b"ListAllMyBucketsResult" in body


def test_a_bucket_claimed_by_a_renamed_node_still_routes(control):
    # A claim made before the emulator's node was renamed must not turn into a 503.
    assert control.node_by_name("MiniStack") == control.primary_node()


def test_a_renamed_node_is_rebound_at_startup(control):
    control.REGISTRY.buckets["gw-renamed-claim"] = {
        "region": "us-east-1",
        "node": "MiniStack",
        "account_id": ACCOUNT,
        "stale": False,
    }
    assert control.reconcile_nodes() >= 1
    assert control.REGISTRY.buckets["gw-renamed-claim"]["node"] == control.primary_node()["name"]


def test_an_empty_inventory_does_not_prune_claims(control):
    # A warming-up emulator answers ListBuckets with an empty list; that is not proof the buckets are gone.
    account = "999999999999"
    control.REGISTRY.buckets["gw-kept-claim"] = {
        "region": "us-east-1",
        "node": control.primary_node()["name"],
        "account_id": account,
        "stale": False,
    }
    control.REGISTRY.reconcile(control.primary_node(), {}, True, account)
    assert "gw-kept-claim" in control.REGISTRY.buckets


def test_a_non_empty_inventory_prunes_the_buckets_that_are_gone(control):
    account = "999999999998"
    control.REGISTRY.buckets["gw-gone-claim"] = {
        "region": "us-east-1",
        "node": control.primary_node()["name"],
        "account_id": account,
        "stale": False,
    }
    control.REGISTRY.reconcile(
        control.primary_node(), {"gw-present": "us-east-1"}, True, account
    )
    assert "gw-gone-claim" not in control.REGISTRY.buckets
    assert "gw-present" in control.REGISTRY.buckets


def test_reconcile_corrects_a_stale_region(control):
    account = "999999999996"
    control.REGISTRY.buckets["gw-region-claim"] = {
        "region": "us-west-2",
        "node": control.primary_node()["name"],
        "account_id": account,
        "stale": False,
    }
    control.REGISTRY.reconcile(
        control.primary_node(), {"gw-region-claim": "us-east-1"}, True, account
    )
    assert control.REGISTRY.buckets["gw-region-claim"]["region"] == "us-east-1"


def test_a_service_url_uses_the_public_gateway(control):
    assert (
        control.public_service_url("http://core-ministack:4566/146311215059/orders")
        == "http://gateway.test/146311215059/orders"
    )


def test_the_owner_audit_reads_a_query_form():
    import types

    from gateway import GatewayHandler

    stub = types.SimpleNamespace(headers={})
    params = GatewayHandler._operation_params(stub, b"Action=CreateQueue&QueueName=q1")
    assert params == {"QueueName": "q1"}


def test_the_owner_audit_reads_a_json_body():
    import types

    from gateway import GatewayHandler

    stub = types.SimpleNamespace(headers={"X-Amz-Target": "DynamoDB_20120810.CreateTable"})
    params = GatewayHandler._operation_params(stub, b'{"TableName":"t1"}')
    assert params == {"TableName": "t1"}
