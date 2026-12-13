"""The host-side password reset: target resolution, links, and the one-time password."""

from __future__ import annotations

import sys
from pathlib import Path

import password


class FakeAccounts:
    def __init__(self, accounts):
        self.accounts = accounts

    @staticmethod
    def _key(name: str) -> str:
        return name.strip().lower()

    def by_ref(self, ref: str):
        return self.accounts.get(ref)


class FakeUsers:
    def __init__(self, records):
        self.records = records
        self.changed = []

    def get(self, account_id: str, name: str):
        return self.records.get((account_id, name.strip().lower()))

    def set_password(self, account_id: str, name: str, value: str):
        self.changed.append((account_id, name, value))


def wire(monkeypatch):
    account = {
        "account_id": "111111111111",
        "users": {"root": {"username": "root"}},
    }
    users = FakeUsers({("111111111111", "root"): {"username": "root"}})
    minted = []
    purged = []
    monkeypatch.setattr(password.app, "ACCOUNTS", FakeAccounts({"111111111111": account}))
    monkeypatch.setattr(password.app, "USERS", users)
    monkeypatch.setattr(password.app, "CONSOLE_URL", "https://console.example")
    monkeypatch.setattr(password.app, "RESET_SECONDS", 1800)
    monkeypatch.setattr(
        password.app,
        "mint_reset",
        lambda user, account_id: minted.append((user, account_id)) or "token",
    )
    def reset(account_id, user, value):
        users.set_password(account_id, user, value)
        purged.append((account_id, user))
        return {"status": "active"}

    monkeypatch.setattr(password.app, "reset_password", reset)
    return users, minted, purged


def test_resolve_finds_the_account_that_holds_the_principal(monkeypatch):
    wire(monkeypatch)
    assert password.resolve("root", "") == ("111111111111", {"username": "root"})
    assert password.resolve("ROOT", "111111111111") == (
        "111111111111",
        {"username": "root"},
    )


def test_resolve_rejects_an_unknown_principal_or_account(monkeypatch):
    wire(monkeypatch)
    assert password.resolve("nobody", "") is None
    assert password.resolve("root", "222222222222") is None


def test_main_needs_a_principal(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["password.py"])
    assert password.main() == 2
    assert "Reset a principal's password" in capsys.readouterr().err


def test_account_needs_a_value(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["password.py", "root", "--account"])
    assert password.main() == 2
    assert "--account needs" in capsys.readouterr().err


def test_password_needs_a_value(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["password.py", "root", "--password"])
    assert password.main() == 2
    assert "--password needs" in capsys.readouterr().err


def test_an_unknown_principal_is_an_error(monkeypatch, capsys):
    wire(monkeypatch)
    monkeypatch.setattr(sys, "argv", ["password.py", "nobody"])
    assert password.main() == 1
    assert "no such principal" in capsys.readouterr().err


def test_link_mints_a_one_time_token(monkeypatch, capsys):
    _, minted, purged = wire(monkeypatch)
    monkeypatch.setattr(sys, "argv", ["password.py", "root", "--link"])
    assert password.main() == 0
    captured = capsys.readouterr()
    assert "https://console.example/console/reset?token=token" in captured.out
    assert minted == [("root", "111111111111")]
    assert purged == []


def test_a_short_password_is_refused(monkeypatch, capsys):
    users, _, _ = wire(monkeypatch)
    monkeypatch.setattr(sys, "argv", ["password.py", "root", "--password", "short"])
    assert password.main() == 1
    assert "at least 8 characters" in capsys.readouterr().err
    assert users.changed == []


def test_a_supplied_password_is_set_and_sessions_are_purged(monkeypatch, capsys):
    users, _, purged = wire(monkeypatch)
    monkeypatch.setattr(
        sys, "argv", ["password.py", "root", "--password", "longenough"]
    )
    assert password.main() == 0
    assert users.changed == [("111111111111", "root", "longenough")]
    assert purged == [("111111111111", "root")]
    assert "password reset" in capsys.readouterr().out


def test_a_generated_password_is_written_to_a_private_file(monkeypatch, capsys, tmp_path):
    users, _, purged = wire(monkeypatch)
    monkeypatch.setattr(password.tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(sys, "argv", ["password.py", "root"])
    assert password.main() == 0
    captured = capsys.readouterr()
    value = users.changed[0][2]
    assert len(value) >= 16
    assert purged == [("111111111111", "root")]
    assert value not in captured.out
    assert value not in captured.err
    path = Path(captured.out.split("written to ", 1)[1].split(" ", 1)[0])
    assert path.parent == tmp_path
    assert path.stat().st_mode & 0o777 == 0o600
    assert path.read_text(encoding="utf-8").strip() == value
