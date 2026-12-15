"""The console's user routes: creating a user materialises its IAM identity, deleting removes both sides."""

from __future__ import annotations

import http.client
import json
import re

from conftest import ACCOUNT, api

PASSWORD = "long-enough-password"


def create(console, name: str):
    return api(
        console,
        "POST",
        "/api/users",
        {"username": name, "password": PASSWORD, "account": ACCOUNT},
    )


def iam_users(console) -> list[str]:
    status, body = api(
        console,
        "GET",
        f"/api/browse?account={ACCOUNT}&region=us-east-1&service=iam",
    )
    assert status == 200, body
    return [row["name"] for row in body.get("resources", []) if row["kind"] == "user"]


def exec_iam(console, operation: str, params: dict):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "service": "iam",
            "operation": operation,
            "params": params,
        },
    )


def test_creating_a_user_creates_its_iam_identity(console):
    """The console page lists IAM users, so a console principal must exist in IAM as well."""
    status, body = create(console, "ui-created-user")
    assert status == 200, body
    assert "ui-created-user" in iam_users(console)

    status, body = create(console, "ui-created-user")
    assert status == 409, body


def test_deleting_a_user_clears_its_keys_and_policies(console):
    """DeleteUser is refused while a key or policy remains, so a 200 proves the purge ran."""
    assert create(console, "ui-deleted-user")[0] == 200

    policy = {
        "Version": "2012-10-17",
        "Statement": [{"Effect": "Allow", "Action": "s3:GetObject", "Resource": "*"}],
    }
    status, body = exec_iam(
        console,
        "create-policy",
        {"PolicyName": "ui-delete-policy", "PolicyDocument": json.dumps(policy)},
    )
    assert status == 200, body
    status, body = exec_iam(
        console,
        "attach-user-policy",
        {
            "UserName": "ui-deleted-user",
            "PolicyArn": f"arn:aws:iam::{ACCOUNT}:policy/ui-delete-policy",
        },
    )
    assert status == 200, body
    status, body = exec_iam(console, "create-access-key", {"UserName": "ui-deleted-user"})
    assert status == 200, body

    status, body = api(
        console, "DELETE", f"/api/users/ui-deleted-user?account={ACCOUNT}"
    )
    assert status == 200, body
    assert "ui-deleted-user" not in iam_users(console)

    status, body = api(console, "GET", "/api/users")
    assert status == 200, body
    names = {
        user["username"]
        for account in body
        if account["account_id"] == ACCOUNT
        for user in account["users"]
    }
    assert "ui-deleted-user" not in names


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
        return response.status, json.loads(text or "{}"), response.getheader("Set-Cookie") or ""
    finally:
        connection.close()


def _session(console, username: str) -> str:
    status, body, cookie = _call(
        console,
        "POST",
        "/api/auth/login",
        {
            "mode": "iam",
            "account": ACCOUNT,
            "username": username,
            "password": PASSWORD,
        },
    )
    assert status == 200, body
    return cookie.split("emuplane_session=", 1)[1].split(";", 1)[0]


def test_iam_created_access_keys_are_listed_and_deletable(console):
    """The console credential page reads keys created through the IAM API too."""
    assert create(console, "ui-key-user")[0] == 200
    session = _session(console, "ui-key-user")
    status, body = exec_iam(console, "create-access-key", {"UserName": "ui-key-user"})
    assert status == 200, body
    key_id = re.search(r"<AccessKeyId>([^<]+)</AccessKeyId>", body.get("body", ""))
    assert key_id, body

    status, listing, _ = _call(
        console,
        "GET",
        f"/api/credentials?account={ACCOUNT}",
        cookie=session,
    )
    assert status == 200, listing
    assert any(row["access_key_id"] == key_id.group(1) for row in listing["keys"])
    assert all("secret_access_key" not in row for row in listing["keys"])

    status, deleted, _ = _call(
        console,
        "POST",
        "/api/credentials",
        {
            "account": ACCOUNT,
            "action": "delete",
            "access_key_id": key_id.group(1),
        },
        session,
    )
    assert status == 200, deleted
    assert not any(
        row["access_key_id"] == key_id.group(1) for row in deleted["keys"]
    )


def test_the_root_and_unknown_users_cannot_be_deleted(console):
    """The account root is the tenancy itself, not an identity to remove."""
    status, body = api(console, "DELETE", f"/api/users/root?account={ACCOUNT}")
    assert status == 400, body
    assert "root cannot be deleted" in body["error"]

    status, body = api(
        console, "DELETE", f"/api/users/nobody-here?account={ACCOUNT}"
    )
    assert status == 404, body
