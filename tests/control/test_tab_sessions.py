"""Per-tab sessions: a pinned tab sends its own token, and switching it never moves the shared cookie."""

from __future__ import annotations

import http.client
import json
import urllib.parse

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


def _signup(host: str, email: str, alias: str) -> tuple[str, str]:
    fields = {"email": email, "account": alias, "password": PASSWORD, "confirm": PASSWORD}
    status, data, cookie = _call(
        host,
        "POST",
        "/signup",
        urllib.parse.urlencode(fields).encode(),
        {"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert status == 302, data
    pair = cookie.split(";")[0]
    return pair, pair.split("=", 1)[1]


def _account(host: str, headers: dict) -> str:
    status, data, _ = _call(host, "GET", "/api/meta", headers=headers)
    assert status == 200, data
    return data["me"]["account"]


def test_the_tab_header_wins_over_the_shared_cookie(console):
    cookie_a, _ = _signup(console, "tabs-header-a@example.com", "tabs-header-a")
    cookie_b, token_b = _signup(console, "tabs-header-b@example.com", "tabs-header-b")
    account_a = _account(console, {"Cookie": cookie_a})
    account_b = _account(console, {"Cookie": cookie_b})
    assert account_a != account_b

    assert _account(console, {"Cookie": cookie_a, "X-Emuplane-Session": token_b}) == account_b
    assert _account(console, {"Cookie": cookie_a}) == account_a


def test_switching_a_tab_returns_a_token_and_leaves_the_cookie_alone(console):
    cookie_a, _ = _signup(console, "tabs-switch-a@example.com", "tabs-switch-a")
    cookie_b, token_b = _signup(console, "tabs-switch-b@example.com", "tabs-switch-b")
    account_a = _account(console, {"Cookie": cookie_a})
    account_b = _account(console, {"Cookie": cookie_b})

    status, switched, set_cookie = _call(
        console,
        "POST",
        "/api/auth/switch",
        json.dumps({"token": token_b, "tab": True}).encode(),
        {"Cookie": cookie_a, "Content-Type": "application/json"},
    )
    assert status == 200, switched
    assert switched["account"] == account_b
    assert switched["token"]
    assert set_cookie == ""

    assert _account(console, {"X-Emuplane-Session": switched["token"]}) == account_b
    assert _account(console, {"Cookie": cookie_a}) == account_a


def test_the_cookie_switch_still_sets_the_cookie(console):
    cookie_a, _ = _signup(console, "tabs-cookie-a@example.com", "tabs-cookie-a")
    cookie_b, token_b = _signup(console, "tabs-cookie-b@example.com", "tabs-cookie-b")
    account_b = _account(console, {"Cookie": cookie_b})

    status, switched, set_cookie = _call(
        console,
        "POST",
        "/api/auth/switch",
        json.dumps({"token": token_b}).encode(),
        {"Cookie": cookie_a, "Content-Type": "application/json"},
    )
    assert status == 200, switched
    assert "token" not in switched
    assert "emuplane_session=" in set_cookie
    assert _account(console, {"Cookie": set_cookie.split(";")[0]}) == account_b


def test_signing_out_a_pinned_tab_revokes_only_its_token(console):
    cookie_a, _ = _signup(console, "tabs-out-a@example.com", "tabs-out-a")
    cookie_b, token_b = _signup(console, "tabs-out-b@example.com", "tabs-out-b")
    account_a = _account(console, {"Cookie": cookie_a})

    status, body, set_cookie = _call(
        console,
        "POST",
        "/api/auth/logout",
        headers={"Cookie": cookie_a, "X-Emuplane-Session": token_b},
    )
    assert status == 200, body
    assert set_cookie == ""
    assert _call(console, "GET", "/api/meta", headers={"X-Emuplane-Session": token_b})[0] == 401
    assert _account(console, {"Cookie": cookie_a}) == account_a


def test_signing_out_a_user_ends_every_session_of_that_principal_only(console):
    cookie_a, token_a = _signup(console, "tabs-scope-a@example.com", "tabs-scope-a")
    cookie_b, token_b = _signup(console, "tabs-scope-b@example.com", "tabs-scope-b")
    # A second session for the first principal, as another tab or device would hold.
    status, second, login_cookie = _call(
        console,
        "POST",
        "/api/auth/login",
        json.dumps(
            {"mode": "root", "email": "tabs-scope-a@example.com", "password": PASSWORD}
        ).encode(),
        {"Content-Type": "application/json"},
    )
    assert status == 200, second
    other = login_cookie.split(";")[0].split("=", 1)[1]
    assert _account(console, {"X-Emuplane-Session": other}) == _account(console, {"Cookie": cookie_a})

    status, body, _ = _call(
        console,
        "POST",
        "/api/auth/logout",
        json.dumps({"scope": "user"}).encode(),
        {
            "Cookie": cookie_a,
            "X-Emuplane-Session": token_a,
            "Content-Type": "application/json",
        },
    )
    assert status == 200, body
    assert body["scope"] == "user"
    assert _call(console, "GET", "/api/meta", headers={"X-Emuplane-Session": token_a})[0] == 401
    assert _call(console, "GET", "/api/meta", headers={"X-Emuplane-Session": other})[0] == 401
    assert _account(console, {"Cookie": cookie_b, "X-Emuplane-Session": token_b})


def test_signing_out_the_account_ends_every_session_in_it(console):
    cookie_a, token_a = _signup(console, "tabs-account-a@example.com", "tabs-account-a")
    cookie_b, token_b = _signup(console, "tabs-account-b@example.com", "tabs-account-b")
    account_a = _account(console, {"Cookie": cookie_a})

    status, second, login_cookie = _call(
        console,
        "POST",
        "/api/auth/login",
        json.dumps(
            {"mode": "root", "email": "tabs-account-a@example.com", "password": PASSWORD}
        ).encode(),
        {"Content-Type": "application/json"},
    )
    assert status == 200, second
    other = login_cookie.split(";")[0].split("=", 1)[1]

    status, body, _ = _call(
        console,
        "POST",
        "/api/auth/logout",
        json.dumps({"scope": "account"}).encode(),
        {
            "Cookie": cookie_a,
            "X-Emuplane-Session": token_a,
            "Content-Type": "application/json",
        },
    )
    assert status == 200, body
    assert body["scope"] == "account"
    assert _call(console, "GET", "/api/meta", headers={"X-Emuplane-Session": token_a})[0] == 401
    assert _call(console, "GET", "/api/meta", headers={"X-Emuplane-Session": other})[0] == 401
    # Another account is untouched.
    assert _account(console, {"Cookie": cookie_b, "X-Emuplane-Session": token_b}) != account_a


def test_an_unknown_logout_scope_is_refused(console):
    cookie, token = _signup(console, "tabs-scope-bad@example.com", "tabs-scope-bad")
    status, body, _ = _call(
        console,
        "POST",
        "/api/auth/logout",
        json.dumps({"scope": "everything"}).encode(),
        {"Cookie": cookie, "X-Emuplane-Session": token, "Content-Type": "application/json"},
    )
    assert status == 400, body
    assert _account(console, {"Cookie": cookie, "X-Emuplane-Session": token})
