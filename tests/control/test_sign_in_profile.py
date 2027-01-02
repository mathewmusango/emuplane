"""Console sign-in: password reset prompts, per-user sign-in profiles and root MFA."""

from __future__ import annotations

import http.client
import json

import totp
from conftest import api

PASSWORD = "sign-in-test-password"


def _call(host: str, method: str, path: str, payload=None, cookie: str = ""):
    name, _, port = host.partition(":")
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    body = json.dumps(payload).encode() if payload is not None else None
    headers = {}
    if body:
        headers["Content-Type"] = "application/json"
    if cookie:
        headers["Cookie"] = f"emuplane_session={cookie}"
    try:
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        text = response.read().decode(errors="replace")
        answer = json.loads(text or "{}")
        return response.status, answer, response.getheader("Set-Cookie") or ""
    finally:
        connection.close()


def _token(set_cookie: str) -> str:
    return set_cookie.split("emuplane_session=", 1)[1].split(";", 1)[0]


def _account(state, alias: str, email: str = ""):
    account, _ = state.ACCOUNTS.create("root", alias)
    state.USERS.create(
        "root", email or f"{alias}@example.com", PASSWORD, account["account_id"], "root"
    )
    return account


def _login(
    console, account_id: str, username: str, password: str, mode: str = "iam", email: str = ""
):
    payload = {"mode": mode, "password": password}
    if mode == "root":
        payload["email"] = email or f"{username}@example.com"
    else:
        payload["account"] = account_id
        payload["username"] = username
    return _call(console, "POST", "/api/auth/login", payload)


def _create_user(console, account_id: str, username: str, **extra):
    payload = {
        "username": username,
        "password": PASSWORD,
        "account": account_id,
        "email": f"{username}@example.com" if "email" not in extra else extra.pop("email"),
        **extra,
    }
    status, body = api(console, "POST", "/api/users", payload)
    assert status == 200, body
    return payload


def test_a_principals_email_can_be_updated(console, state):
    account = _account(state, "email-control", email="owner@example.com")
    account_id = account["account_id"]
    _create_user(console, account_id, "email-user")

    status, body = api(
        console,
        "POST",
        "/api/users/root/email",
        {"account": account_id, "email": "new-owner@example.com"},
    )
    assert status == 200, body
    assert body["email"] == "new-owner@example.com"
    assert body["role"] == "root"
    status, profile = api(console, "GET", f"/api/users/root/sign-in?account={account_id}")
    assert status == 200, profile
    assert profile["email"] == "new-owner@example.com"

    status, body = api(
        console,
        "POST",
        "/api/users/email-user/email",
        {"account": account_id, "email": "email-user@new.example.com"},
    )
    assert status == 200, body
    status, profile = api(
        console, "GET", f"/api/users/email-user/sign-in?account={account_id}"
    )
    assert status == 200, profile
    assert profile["email"] == "email-user@new.example.com"

    status, body = api(
        console,
        "POST",
        "/api/users/email-user/email",
        {"account": account_id, "email": "new-owner@example.com"},
    )
    assert status == 409, body
    status, body = api(
        console,
        "POST",
        "/api/users/email-user/email",
        {"account": account_id, "email": "not-an-address"},
    )
    assert status == 400, body

    # An IAM user of the account may not change the root user's address.
    status, signed_in, cookie = _login(console, account_id, "email-user", PASSWORD)
    assert status == 200, signed_in
    status, body, _ = _call(
        console,
        "POST",
        "/api/users/root/email",
        {"account": account_id, "email": "hijack@example.com"},
        cookie=_token(cookie),
    )
    assert status == 403, body
    assert "root" in body["error"]
    status, profile = api(console, "GET", f"/api/users/root/sign-in?account={account_id}")
    assert profile["email"] == "new-owner@example.com"


def test_required_password_reset_forces_a_new_password(console, state):
    account = _account(state, "reset-prompt")
    account_id = account["account_id"]
    _create_user(console, account_id, "reset-user", reset_required=True)

    status, body, cookie = _login(console, account_id, "reset-user", PASSWORD)
    assert status == 200, body
    assert body["password_reset_required"] is True
    reset_token = body["reset_token"]
    assert reset_token
    assert "emuplane_session=" not in cookie

    status, body, _ = _call(
        console,
        "POST",
        "/api/auth/reset-password",
        {"token": reset_token, "password": PASSWORD},
    )
    assert status == 400, body
    assert "Choose a new password" in body["error"]

    status, body, cookie = _call(
        console,
        "POST",
        "/api/auth/reset-password",
        {"token": reset_token, "password": "a-brand-new-password"},
    )
    assert status == 200, body
    assert body["user"] == "reset-user"
    assert _token(cookie)

    status, body, _ = _login(console, account_id, "reset-user", PASSWORD)
    assert status == 401, body
    status, body, _ = _login(console, account_id, "reset-user", "a-brand-new-password")
    assert status == 200, body
    assert not body.get("password_reset_required")


def test_sign_in_profile_disables_login_and_sets_the_password(console, state):
    account = _account(state, "sign-in-control")
    account_id = account["account_id"]
    _create_user(console, account_id, "profile-user")

    status, profile = api(
        console,
        "GET",
        f"/api/users/profile-user/sign-in?account={account_id}",
    )
    assert status == 200, profile
    assert profile["console_enabled"] is True
    assert profile["password_reset_required"] is False
    assert profile["email"] == "profile-user@example.com"

    status, body, cookie = _login(console, account_id, "profile-user", PASSWORD)
    assert status == 200, body
    live_session = _token(cookie)
    status, body = api(
        console,
        "POST",
        "/api/users/profile-user/sign-in",
        {"account": account_id, "enabled": False},
    )
    assert status == 200, body
    assert body["console_enabled"] is False
    status, body, _ = _login(console, account_id, "profile-user", PASSWORD)
    assert status == 403, body
    assert "disabled" in body["error"].lower()
    status, body, _ = _call(console, "GET", "/api/meta", cookie=live_session)
    assert status == 401, body

    status, body = api(
        console,
        "POST",
        "/api/users/profile-user/sign-in",
        {"account": account_id, "enabled": True, "generate": True},
    )
    assert status == 200, body
    assert body["console_enabled"] is True
    generated = body["password"]
    assert len(generated) >= 8
    status, body, _ = _login(console, account_id, "profile-user", PASSWORD)
    assert status == 401, body
    status, body, _ = _login(console, account_id, "profile-user", generated)
    assert status == 200, body

    status, body = api(
        console,
        "POST",
        "/api/users/profile-user/sign-in",
        {"account": account_id, "password": "another-new-password", "reset_required": True},
    )
    assert status == 200, body
    assert body["password_reset_required"] is True
    status, body, _ = _login(console, account_id, "profile-user", "another-new-password")
    assert status == 200, body
    assert body["password_reset_required"] is True


def test_admin_set_password_replaces_the_old_credential(console, state):
    account = _account(state, "admin-password")
    account_id = account["account_id"]
    _create_user(console, account_id, "resettable-user")

    status, body = api(
        console,
        "POST",
        "/api/users/resettable-user/password",
        {"account": account_id, "password": "the-new-password"},
    )
    assert status == 200, body
    status, body, _ = _login(console, account_id, "resettable-user", PASSWORD)
    assert status == 401, body
    status, body, _ = _login(console, account_id, "resettable-user", "the-new-password")
    assert status == 200, body


def test_sign_in_profile_can_email_a_generated_password(console, state, web_module, monkeypatch):
    account = _account(state, "sign-in-mail")
    account_id = account["account_id"]
    _create_user(console, account_id, "mail-user")
    monkeypatch.setattr(web_module.mail, "configured", lambda: True)
    sent = []
    monkeypatch.setattr(
        web_module.mail,
        "send",
        lambda to, subject, body: sent.append((to, subject, body)),
    )

    status, body = api(
        console,
        "POST",
        "/api/users/mail-user/sign-in",
        {"account": account_id, "generate": True, "send_email": True},
    )
    assert status == 200, body
    assert body["emailed"] is True
    assert sent and sent[0][0] == "mail-user@example.com"
    assert body["password"] in sent[0][2]


def test_mfa_can_be_enrolled_for_a_named_user_and_the_root(console, state):
    account = _account(state, "mfa-targets")
    account_id = account["account_id"]
    _create_user(console, account_id, "mfa-target")

    status, state_body = api(
        console, "GET", f"/api/users/mfa-target/mfa?account={account_id}"
    )
    assert status == 200, state_body
    assert state_body["enabled"] is False

    status, device = api(
        console,
        "POST",
        "/api/users/mfa-target/mfa/device",
        {"account": account_id},
    )
    assert status == 200, device

    status, body = api(
        console,
        "POST",
        "/api/users/mfa-target/mfa/enrol",
        {
            "account": account_id,
            "serial": device["serial"],
            "seed": device["seed"],
            "code": totp.code_at(device["seed"]),
        },
    )
    assert status == 200, body

    status, state_body = api(
        console, "GET", f"/api/users/mfa-target/mfa?account={account_id}"
    )
    assert status == 200, state_body
    assert state_body["enabled"] is True
    status, body, _ = _login(console, account_id, "mfa-target", PASSWORD)
    assert status == 200, body
    assert body["mfa_required"] is True

    status, body = api(
        console,
        "DELETE",
        f"/api/users/mfa-target/mfa?account={account_id}",
    )
    assert status == 200, body
    status, body, _ = _login(console, account_id, "mfa-target", PASSWORD)
    assert status == 200, body
    assert body["mfa_required"] is False

    status, body, cookie = _login(
        console,
        account_id,
        "root",
        PASSWORD,
        mode="root",
        email=f"{account['alias']}@example.com",
    )
    assert status == 200, body
    root_session = _token(cookie)
    status, device, _ = _call(
        console, "POST", "/api/mfa/device", cookie=root_session
    )
    assert status == 200, device
    assert device["serial"] == f"arn:aws:iam::{account_id}:mfa/root"
    status, body, _ = _call(
        console,
        "POST",
        "/api/mfa/enrol",
        {
            "serial": device["serial"],
            "seed": device["seed"],
            "code": totp.code_at(device["seed"]),
        },
        root_session,
    )
    assert status == 200, body

    status, body, cookie = _login(console, account_id, "mfa-target", PASSWORD)
    assert status == 200, body
    assert body["mfa_required"] is False
    status, status_body, _ = _call(
        console, "GET", "/api/mfa", cookie=_token(cookie)
    )
    assert status == 200, status_body
    assert status_body["root_enabled"] is True
    assert status_body["enabled"] is False
    status, body, _ = _login(
        console,
        account_id,
        "root",
        PASSWORD,
        mode="root",
        email=f"{account['alias']}@example.com",
    )
    assert status == 200, body
    assert body["mfa_required"] is True
    status, body, cookie = _call(
        console,
        "POST",
        "/api/auth/mfa",
        {"token": body["mfa_token"], "code": totp.code_at(device["seed"])},
    )
    assert status == 200, body
    assert _token(cookie)

    status, status_body, _ = _call(
        console, "GET", "/api/mfa", cookie=_token(cookie)
    )
    assert status == 200, status_body
    assert status_body["enabled"] is True
    assert status_body["root_enabled"] is True

    status, body, _ = _call(console, "DELETE", "/api/mfa", cookie=_token(cookie))
    assert status == 200, body
    status, body, _ = _login(
        console,
        account_id,
        "root",
        PASSWORD,
        mode="root",
        email=f"{account['alias']}@example.com",
    )
    assert status == 200, body
    assert body["mfa_required"] is False
