"""CloudShell: a PTY session signed as the account, with only its own short-lived credentials."""

from __future__ import annotations

import time

from conftest import ACCOUNT, OTHER, api

REGION = "us-east-1"


def start_shell(console, account=ACCOUNT, region=REGION):
    status, answer = api(
        console,
        "POST",
        "/api/shell",
        {"account": account, "region": region},
    )
    assert status == 200, answer
    return answer


def send(console, session_id, data="", account=ACCOUNT, region=REGION):
    return api(
        console,
        "POST",
        "/api/shell/io",
        {
            "account": account,
            "region": region,
            "id": session_id,
            "input": data,
        },
    )


def wait_for(console, session_id, needle, deadline=10.0):
    seen = ""
    deadline = time.time() + deadline
    while time.time() < deadline:
        status, answer = send(console, session_id)
        assert status == 200, answer
        seen += answer.get("output") or ""
        if needle in seen:
            return seen
        time.sleep(0.05)
    raise AssertionError(f"{needle!r} never appeared in the shell output: {seen!r}")


def test_the_shell_starts_and_runs_a_command_as_the_account(console):
    session = start_shell(console)
    stopped = None
    stop_status = 0
    try:
        assert session["account"] == ACCOUNT
        assert session["region"] == REGION
        assert session["endpoint"].startswith("http")
        assert "AWS_ACCESS_KEY_ID" not in session

        status, answer = send(console, session["id"], "echo cloudshell-$((6 * 7))\n")
        assert status == 200, answer
        wait_for(console, session["id"], "cloudshell-42")
    finally:
        stop_status, stopped = api(
            console,
            "POST",
            "/api/shell/stop",
            {"account": ACCOUNT, "region": REGION, "id": session["id"]},
        )
    assert stop_status == 200 and stopped["ok"] is True

    status, gone = send(console, session["id"], "echo hello\n")
    assert status == 404, gone


def test_the_shell_environment_carries_session_credentials_and_no_service_secrets(
    console, monkeypatch
):
    monkeypatch.setenv("EP_API_TOKEN", "a-control-secret")
    monkeypatch.setenv("EP_MAIL_PASSWORD", "a-mail-secret")
    session = start_shell(console)
    try:
        send(console, session["id"], "env\n")
        output = wait_for(console, session["id"], "AWS_SESSION_TOKEN=")
        assert "AWS_ACCESS_KEY_ID=ASIA" in output
        assert f"AWS_DEFAULT_REGION={REGION}" in output
        assert f"AWS_ENDPOINT_URL={session['endpoint']}" in output
        assert "a-control-secret" not in output
        assert "a-mail-secret" not in output
    finally:
        api(
            console,
            "POST",
            "/api/shell/stop",
            {"account": ACCOUNT, "region": REGION, "id": session["id"]},
        )


def test_another_sign_in_cannot_read_or_stop_a_session(console):
    session = start_shell(console)
    try:
        status, refused = send(console, session["id"], "echo stolen\n", account=OTHER)
        assert status == 404, refused
        assert refused["alive"] is False

        status, refused = api(
            console,
            "POST",
            "/api/shell/stop",
            {"account": OTHER, "region": REGION, "id": session["id"]},
        )
        assert status == 404, refused
    finally:
        api(
            console,
            "POST",
            "/api/shell/stop",
            {"account": ACCOUNT, "region": REGION, "id": session["id"]},
        )


def test_an_unknown_or_disabled_region_is_refused(console):
    status, refused = api(
        console,
        "POST",
        "/api/shell",
        {"account": ACCOUNT, "region": "eu-west-9"},
    )
    assert status == 403, refused

    status, refused = api(
        console,
        "POST",
        "/api/shell",
        {"account": "999999999999", "region": REGION},
    )
    assert status == 404, refused
