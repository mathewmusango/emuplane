"""The account's console record: the name Emuplane owns, its contact block and colour,
and the closure grace — suspend now, delete after `EP_ACCOUNT_CLOSE_DAYS` (H23)."""

from __future__ import annotations

import http.client
import json
import urllib.parse

from conftest import ACCOUNT, api

PASSWORD = "Pass@word1"


def _call(host: str, method: str, path: str, body: bytes = b"", headers: dict | None = None):
    name, _, port = host.partition(":")
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    sent = {"Content-Length": str(len(body))}
    sent.update(headers or {})
    try:
        connection.request(method, path, body=body or None, headers=sent)
        response = connection.getresponse()
        text = response.read().decode(errors="replace")
        try:
            data = json.loads(text or "{}")
        except ValueError:
            data = text
        return response.status, data, response.getheader("Set-Cookie") or ""
    finally:
        connection.close()


def _signup(host: str, email: str, alias: str) -> str:
    fields = {"email": email, "account": alias, "password": PASSWORD, "confirm": PASSWORD}
    status, data, cookie = _call(
        host,
        "POST",
        "/signup",
        urllib.parse.urlencode(fields).encode(),
        {"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert status == 302, data
    return cookie.split(";")[0]


def _session_account(host: str, cookie: str) -> str:
    status, data, _ = _call(host, "GET", "/api/meta", headers={"Cookie": cookie})
    assert status == 200, data
    return data["me"]["account"]


def _get(host: str, cookie: str, account: str = ""):
    path = "/api/account" + (f"?account={account}" if account else "")
    return _call(host, "GET", path, headers={"Cookie": cookie} if cookie else {})


def _post(host: str, cookie: str, payload: dict, path: str = "/api/account"):
    return _call(
        host,
        "POST",
        path,
        json.dumps(payload).encode(),
        {"Cookie": cookie, "Content-Type": "application/json"},
    )


def test_the_account_name_is_the_local_default_not_the_signup_alias(console):
    cookie = _signup(console, "life-name@example.com", "life-name")
    status, view, _ = _get(console, cookie)
    assert status == 200, view
    assert view["name"] == "MiniStack Local Account"
    assert view["alias"] == "life-name"
    assert view["status"] == "active"
    assert view["color"] == "#d13212"
    assert view["close_days"] >= 0
    assert view["contact"]["full_name"] == "MiniStack Local"


def test_the_root_edits_the_name_the_contact_and_the_colour(console):
    cookie = _signup(console, "life-edit@example.com", "life-edit")
    status, view, _ = _post(
        console,
        cookie,
        {
            "name": "Acme Lab",
            "color": "#00a1c9",
            "contact": {"company": "Acme", "phone": "+254700000000", "website": "https://acme.test"},
        },
    )
    assert status == 200, view
    assert view["name"] == "Acme Lab"
    assert view["color"] == "#00a1c9"
    assert view["contact"]["company"] == "Acme"

    status, again, _ = _get(console, cookie)
    assert status == 200
    assert again["name"] == "Acme Lab"
    assert again["contact"]["phone"] == "+254700000000"


def test_alternate_contacts_are_stored_and_cleared_per_topic(console):
    cookie = _signup(console, "life-alt@example.com", "life-alt")
    status, view, _ = _post(
        console,
        cookie,
        {
            "alternate_contacts": {
                "billing": {
                    "full_name": "Grace Njeri",
                    "title": "Ms.",
                    "email": "billing@example.com",
                    "phone": "+254700000001",
                }
            }
        },
    )
    assert status == 200, view
    assert view["alternate_contacts"]["billing"]["email"] == "billing@example.com"
    assert view["alternate_contacts"]["billing"]["title"] == "Ms."
    assert "security" not in view["alternate_contacts"]

    status, cleared, _ = _post(console, cookie, {"alternate_contacts": {"billing": {}}})
    assert status == 200, cleared
    assert "billing" not in cleared["alternate_contacts"]


def test_an_account_can_choose_no_colour(console):
    cookie = _signup(console, "life-none@example.com", "life-none")
    status, view, _ = _post(console, cookie, {"color": ""})
    assert status == 200, view
    assert view["color"] == ""


def test_an_invalid_colour_falls_back_to_the_default(console):
    cookie = _signup(console, "life-color@example.com", "life-color")
    status, view, _ = _post(console, cookie, {"color": "not-a-colour"})
    assert status == 200, view
    assert view["color"] == "#d13212"


def test_an_iam_user_edits_the_account_and_keeps_its_own_colour(console):
    cookie = _signup(console, "life-iam@example.com", "life-iam")
    account = _session_account(console, cookie)
    status, body = api(
        console,
        "POST",
        "/api/users",
        {
            "account": account,
            "username": "viewer",
            "email": "viewer@life-iam.example.com",
            "password": PASSWORD,
            "role": "iam",
        },
    )
    assert status == 200, body

    status, login, set_cookie = _call(
        console,
        "POST",
        "/api/auth/login",
        json.dumps(
            {"mode": "iam", "account": account, "username": "viewer", "password": PASSWORD}
        ).encode(),
        {"Content-Type": "application/json"},
    )
    assert status == 200, login
    iam = set_cookie.split(";")[0]

    status, view, _ = _get(console, iam)
    assert status == 200, view
    assert view["can_edit"] is True
    status, body, _ = _post(
        console, iam, {"name": "Shared Lab", "color": "#f2cd54"}
    )
    assert status == 200, body
    assert body["name"] == "Shared Lab"
    assert body["color"] == "#f2cd54"

    status, root_view, _ = _get(console, cookie)
    assert status == 200, root_view
    assert root_view["name"] == "Shared Lab"
    assert root_view["color"] == "#d13212"

    status, body, _ = _post(console, cookie, {"color": "#67a353"})
    assert status == 200, body
    assert body["color"] == "#67a353"
    status, iam_view, _ = _get(console, iam)
    assert status == 200, iam_view
    assert iam_view["color"] == "#f2cd54"
    status, meta, _ = _call(console, "GET", "/api/meta", headers={"Cookie": iam})
    assert status == 200, meta
    assert meta["me"]["color"] == "#f2cd54"


def test_closing_needs_the_account_name_and_deletes_the_account(console):
    cookie = _signup(console, "life-close@example.com", "life-close")
    account = _session_account(console, cookie)

    status, body, _ = _post(console, cookie, {"confirm": "wrong-name"}, "/api/account/close")
    assert status == 400, body
    status, view, _ = _get(console, cookie)
    assert view["status"] == "active"

    status, closed, _ = _post(
        console, cookie, {"confirm": "life-close"}, "/api/account/close"
    )
    assert status == 200, closed
    assert closed["deleted"] is True
    assert closed["account"] == account

    # The account and its session are gone.
    status, _body, _ = _call(console, "GET", "/api/meta", headers={"Cookie": cookie})
    assert status == 401
    status, _body = api(console, "GET", f"/api/account?account={account}")
    assert status == 404


def test_an_account_is_suspended_and_reopened_by_the_platform_admin(console):
    cookie = _signup(console, "life-suspend@example.com", "life-suspend")
    account = _session_account(console, cookie)

    status, body = api(console, "POST", f"/api/accounts/{account}/disabled", {"disabled": True})
    assert status == 200, body
    status, view = api(console, "GET", f"/api/account?account={account}")
    assert status == 200
    assert view["status"] == "suspended"
    status, _body, _ = _call(console, "GET", "/api/meta", headers={"Cookie": cookie})
    assert status == 401

    status, body = api(
        console, "POST", f"/api/accounts/{account}/disabled", {"disabled": False}
    )
    assert status == 200, body
    status, view = api(console, "GET", f"/api/account?account={account}")
    assert status == 200
    assert view["status"] == "active"
    assert view["suspended_at"] is None
    assert view["delete_after"] is None


def test_the_sweep_deletes_an_account_after_its_grace(control):
    account, _principal = control.ACCOUNTS.create("root", "sweep-me")
    control.ACCOUNTS.close(account["account_id"], 0)
    assert any(
        row["account_id"] == account["account_id"] for row in control.ACCOUNTS.expired()
    )

    assert control.expire_accounts() >= 1
    assert control.ACCOUNTS.by_ref(account["account_id"]) is None


def test_an_explicit_grace_is_honoured_and_not_expired_early(control):
    account, _principal = control.ACCOUNTS.create("root", "grace-me")
    control.ACCOUNTS.close(account["account_id"], 2)
    view = control.ACCOUNTS.view(control.ACCOUNTS.by_ref(account["account_id"]))
    assert view["delete_after"]
    assert not any(
        row["account_id"] == account["account_id"] for row in control.ACCOUNTS.expired()
    )


def test_the_token_names_an_account_and_a_session_may_not(console):
    cookie = _signup(console, "life-scope@example.com", "life-scope")

    status, _body, _ = _get(console, cookie, account=ACCOUNT)
    assert status == 404

    status, view = api(console, "GET", f"/api/account?account={ACCOUNT}")
    assert status == 200
    assert view["account_id"] == ACCOUNT


def test_a_root_password_reset_reopens_a_suspended_account(control):
    account, _principal = control.ACCOUNTS.create("root", "reset-reopen")
    control.USERS.create(
        "root", "reset-reopen@example.com", PASSWORD, account["account_id"], "root"
    )
    control.ACCOUNTS.close(account["account_id"], 30)

    control.reset_password(account["account_id"], "root", "NewPass@123")

    view = control.ACCOUNTS.view(control.ACCOUNTS.by_ref(account["account_id"]))
    assert view["status"] == "active"
    assert view["delete_after"] is None


def test_an_iam_password_reset_leaves_the_account_suspended(control):
    account, _principal = control.ACCOUNTS.create("root", "reset-iam")
    control.ACCOUNTS.add_principal(account["account_id"], "worker", "iam")
    control.USERS.create(
        "worker", "worker@reset-iam.example.com", PASSWORD, account["account_id"], "iam"
    )
    control.ACCOUNTS.close(account["account_id"], 30)

    control.reset_password(account["account_id"], "worker", "NewPass@123")

    view = control.ACCOUNTS.view(control.ACCOUNTS.by_ref(account["account_id"]))
    assert view["status"] == "suspended"
    assert view["delete_after"]


def test_the_admin_password_endpoint_reports_the_reopen(console, control):
    account, _principal = control.ACCOUNTS.create("root", "reset-admin")
    control.USERS.create(
        "root", "reset-admin@example.com", PASSWORD, account["account_id"], "root"
    )
    control.ACCOUNTS.close(account["account_id"], 30)

    status, body = api(
        console,
        "POST",
        "/api/users/root/password",
        {"account": account["account_id"], "password": "NewPass@123"},
    )
    assert status == 200, body
    assert body["reopened"] is True

    status, view = api(console, "GET", f"/api/account?account={account['account_id']}")
    assert status == 200
    assert view["status"] == "active"


def _iam_session(console: str, account: str, username: str) -> str:
    assert api(
        console,
        "POST",
        "/api/users",
        {
            "account": account,
            "username": username,
            "email": f"{username}@close.example.com",
            "password": PASSWORD,
            "role": "iam",
        },
    )[0] == 200
    status, login, set_cookie = _call(
        console,
        "POST",
        "/api/auth/login",
        json.dumps(
            {"mode": "iam", "account": account, "username": username, "password": PASSWORD}
        ).encode(),
        {"Content-Type": "application/json"},
    )
    assert status == 200, login
    return set_cookie.split(";")[0]


def test_an_iam_user_without_an_explicit_grant_cannot_close(console):
    cookie = _signup(console, "close-iam@example.com", "close-iam")
    account = _session_account(console, cookie)
    iam = _iam_session(console, account, "operator")

    status, body, _ = _post(console, iam, {"confirm": "close-iam"}, "/api/account/close")
    assert status == 403, body
    status, view = api(console, "GET", f"/api/account?account={account}")
    assert view["status"] == "active"


def test_an_iam_user_with_an_explicit_grant_can_close(console, control):
    cookie = _signup(console, "close-grant@example.com", "close-grant")
    account = _session_account(console, cookie)
    iam = _iam_session(console, account, "closer")

    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {"Effect": "Allow", "Action": "account:CloseAccount", "Resource": "*"}
            ],
        }
    )
    ok, body = control.iam_request(
        account, "PutUserPolicy", UserName="closer", PolicyName="account-close",
        PolicyDocument=policy,
    )
    assert ok, body

    status, closed, _ = _post(
        console, iam, {"confirm": "close-grant"}, "/api/account/close"
    )
    assert status == 200, closed
    assert closed["deleted"] is True
    assert control.ACCOUNTS.by_ref(account) is None


def test_meta_reports_the_account_name_and_colour(console):
    status, body = api(console, "GET", "/api/meta")
    assert status == 200
    assert body["me"]["name"] == "MiniStack Local Account"
    assert body["me"]["color"] == "#d13212"
    assert any(
        row["account_id"] == ACCOUNT and row["color"] == "#d13212"
        for row in body["accounts"]
    )


def test_an_older_account_row_gains_the_console_fields(control):
    """The stand-in store predates these fields; the loader fills them once."""
    view = control.ACCOUNTS.view(control.ACCOUNTS.by_ref(ACCOUNT))
    assert view["name"] == "MiniStack Local Account"
    assert view["color"] == "#d13212"
    assert view["status"] in {"active", "suspended"}
