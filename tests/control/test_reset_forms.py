"""Password-reset requests: one address names one principal, root or IAM (#136)."""

from __future__ import annotations

import http.client
import json
import urllib.parse

from conftest import api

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
        return response.status, text, response.getheader("Set-Cookie") or ""
    finally:
        connection.close()


def _signup(host: str, email: str, alias: str) -> str:
    fields = {"email": email, "account": alias, "password": PASSWORD, "confirm": PASSWORD}
    status, text, cookie = _call(
        host,
        "POST",
        "/signup",
        urllib.parse.urlencode(fields).encode(),
        {"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert status == 302, text
    return cookie.split(";")[0]


def _account(host: str, cookie: str) -> str:
    status, text, _ = _call(host, "GET", "/api/meta", headers={"Cookie": cookie})
    assert status == 200, text
    return json.loads(text)["me"]["account"]


def _post_forgot(host: str, fields: dict):
    return _call(
        host,
        "POST",
        "/forgot",
        urllib.parse.urlencode(fields).encode(),
        {"Content-Type": "application/x-www-form-urlencoded"},
    )


def test_the_forgot_page_asks_for_the_address_only(console, web_module, monkeypatch):
    monkeypatch.setattr(web_module.mail, "configured", lambda: True)

    status, text, _ = _call(console, "GET", "/forgot")
    assert status == 200
    assert 'name="email"' in text
    assert 'name="account"' not in text
    assert 'name="username"' not in text
    assert 'name="mode"' not in text


def test_the_sent_page_names_no_host_script_and_shows_the_link_lifetime(
    console, web_module, monkeypatch
):
    _signup(console, "reset-lifetime@example.com", "reset-lifetime")
    sent = []
    monkeypatch.setattr(web_module.mail, "configured", lambda: True)
    monkeypatch.setattr(web_module.mail, "send", lambda *a, **kw: sent.append(a))

    status, text, _ = _post_forgot(console, {"email": "reset-lifetime@example.com"})
    assert status == 200, text
    minutes = web_module.RESET_SECONDS // 60
    assert f"It expires in {minutes} minutes and works once." in text
    assert "reset-link.sh" not in text


def test_an_iam_reset_mails_the_users_address(console, web_module, monkeypatch):
    cookie = _signup(console, "reset-root@example.com", "reset-fields")
    account = _account(console, cookie)
    assert api(
        console,
        "POST",
        "/api/users",
        {
            "account": account,
            "username": "deploy",
            "email": "deploy@reset-fields.example.com",
            "password": PASSWORD,
            "role": "iam",
        },
    )[0] == 200

    sent = []
    monkeypatch.setattr(web_module.mail, "configured", lambda: True)
    monkeypatch.setattr(
        web_module.mail, "send", lambda to, subject, body, **kw: sent.append((to, subject))
    )

    status, text, _ = _post_forgot(
        console, {"email": "deploy@reset-fields.example.com"}
    )
    assert status == 200, text
    assert sent == [("deploy@reset-fields.example.com", "Reset your Emuplane password")]


def test_an_unknown_address_gets_the_same_answer_and_no_mail(console, web_module, monkeypatch):
    _signup(console, "reset-miss@example.com", "reset-miss")
    sent = []
    monkeypatch.setattr(web_module.mail, "configured", lambda: True)
    monkeypatch.setattr(
        web_module.mail, "send", lambda *a, **kw: sent.append(a)
    )

    status, _text, _ = _post_forgot(console, {"email": "nobody@example.com"})
    assert status == 200
    assert sent == []


def test_a_root_reset_still_asks_for_the_email(console, web_module, monkeypatch):
    _signup(console, "reset-by-mail@example.com", "reset-by-mail")
    sent = []
    monkeypatch.setattr(web_module.mail, "configured", lambda: True)
    monkeypatch.setattr(
        web_module.mail, "send", lambda to, subject, body, **kw: sent.append(to)
    )

    status, _text, _ = _post_forgot(console, {"email": "reset-by-mail@example.com"})
    assert status == 200
    assert sent == ["reset-by-mail@example.com"]


def test_a_shared_address_mails_neither_principal(console, control, web_module, monkeypatch):
    """A store written before addresses were unique must not resolve to a guess."""
    _signup(console, "shared-reset@example.com", "shared-reset")
    control.USERS.create(
        "twin", "shared-reset@example.com", PASSWORD, "999999999999", "iam"
    )

    sent = []
    monkeypatch.setattr(web_module.mail, "configured", lambda: True)
    monkeypatch.setattr(web_module.mail, "send", lambda *a, **kw: sent.append(a))

    status, _text, _ = _post_forgot(console, {"email": "shared-reset@example.com"})
    assert status == 200
    assert sent == []
