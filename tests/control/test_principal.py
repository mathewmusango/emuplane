"""The principal behind an access key, and the console signing as it when it calls the gateway."""

from __future__ import annotations

from conftest import ACCOUNT

IAM_KEY = "AKIACONSOLE000000"
IAM_SECRET = "console-secret"


def _limited_account(control) -> str:
    account, _user = control.ACCOUNTS.create("console-owner", "console")
    account_id = account["account_id"]
    control.ACCOUNTS.add_principal(account_id, "console-user", "iam")
    _entry, problem = control.ACCOUNTS.add_access_key(
        account_id, "console-user", "console", IAM_KEY, IAM_SECRET
    )
    assert not problem, problem
    return account_id


def test_a_control_key_is_the_root_identity(control, monkeypatch):
    monkeypatch.setenv("EP_API_TOKEN", "test-token")
    key, _secret = control.ACCOUNTS.control_key(ACCOUNT)

    record = control.ACCOUNTS.credential_for_key(key)
    assert record["control"] is True
    assert record["user"] == "root"
    assert record["role"] == "root"


def test_an_iam_key_names_its_user_and_role(control):
    _limited_account(control)

    record = control.ACCOUNTS.credential_for_key(IAM_KEY)
    assert record["control"] is False
    assert record["user"] == "console-user"
    assert record["role"] == "iam"


def test_the_console_signs_as_an_iam_user(control, monkeypatch):
    account_id = _limited_account(control)
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    seen: dict = {}

    def fake(endpoint, service, key, region, method, path, body, headers, secret):
        seen.update(key=key, secret=secret, service=service)
        return 200, ""

    monkeypatch.setattr(control.signed, "request", fake)
    status, _body = control.signed_rest(
        "s3", account_id, "us-east-1", "GET", "/", principal="console-user"
    )

    assert status == 200
    assert seen["key"] == IAM_KEY
    assert seen["secret"] == IAM_SECRET


def test_a_root_session_still_signs_with_the_control_key(control, monkeypatch):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    monkeypatch.setenv("EP_API_TOKEN", "test-token")
    control_key, _secret = control.ACCOUNTS.control_key(ACCOUNT)
    seen: dict = {}

    def fake(endpoint, service, key, region, method, path, body, headers, secret):
        seen.update(key=key)
        return 200, ""

    monkeypatch.setattr(control.signed, "request", fake)
    control.signed_rest("s3", ACCOUNT, "us-east-1", "GET", "/", principal="root")

    assert seen["key"] == control_key


def test_the_request_principal_is_used_without_an_argument(control, monkeypatch):
    account_id = _limited_account(control)
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    seen: dict = {}

    def fake(endpoint, service, key, region, method, path, body, headers, secret):
        seen.update(key=key)
        return 200, ""

    monkeypatch.setattr(control.signed, "request", fake)
    token = control.CALLER_PRINCIPAL.set("console-user")
    try:
        control.signed_rest("s3", account_id, "us-east-1", "GET", "/")
    finally:
        control.CALLER_PRINCIPAL.reset(token)

    assert seen["key"] == IAM_KEY
