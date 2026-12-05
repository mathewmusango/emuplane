"""The control's bearer token: status, rotation, and the value shown once."""

from __future__ import annotations

import hashlib
import sys

import api_token


class FakeStore:
    def __init__(self):
        self.rows = {}

    def payloads(self, store):
        return dict(self.rows.get(store, {}))

    def put(self, store, key, payload):
        self.rows.setdefault(store, {})[key] = payload


def wire(monkeypatch) -> FakeStore:
    store = FakeStore()
    monkeypatch.setattr(api_token, "Store", lambda: store)
    return store


def test_digest_is_sha256():
    assert api_token.digest("token") == hashlib.sha256(b"token").hexdigest()


def test_status_with_no_token_says_bearer_access_is_off(monkeypatch, capsys):
    wire(monkeypatch)
    assert api_token.status() == 0
    assert "none set" in capsys.readouterr().out


def test_rotate_prints_once_and_keeps_only_the_hash(monkeypatch, capsys):
    store = wire(monkeypatch)
    assert api_token.rotate() == 0
    captured = capsys.readouterr()
    token = captured.out.strip()
    record = store.rows["settings"][api_token.KEY]
    assert record["hash"] == api_token.digest(token)
    assert token not in str(record)
    assert record["rotations"] == 1
    assert "store this value" in captured.err


def test_each_rotation_moves_the_counter(monkeypatch):
    store = wire(monkeypatch)
    api_token.rotate()
    api_token.rotate()
    record = store.rows["settings"][api_token.KEY]
    assert record["rotations"] == 2


def test_status_reads_what_rotation_wrote(monkeypatch, capsys):
    wire(monkeypatch)
    api_token.rotate()
    capsys.readouterr()
    assert api_token.status() == 0
    assert "rotations 1" in capsys.readouterr().out


def test_main_dispatches_and_names_itself_on_a_bare_call(monkeypatch, capsys):
    wire(monkeypatch)
    monkeypatch.setattr(sys, "argv", ["token.py"])
    assert api_token.main() == 2
    assert "token.py" in capsys.readouterr().err

    monkeypatch.setattr(sys, "argv", ["token.py", "--status"])
    assert api_token.main() == 0
