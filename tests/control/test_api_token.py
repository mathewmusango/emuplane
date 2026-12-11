"""The control's bearer token: status, rotation, the deployment's setting, and the value shown once."""

from __future__ import annotations

import hashlib
import hmac
import sys

import pytest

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


@pytest.fixture(autouse=True)
def no_deployment_token(monkeypatch):
    """The host's own environment must not decide what these tests see."""
    for name in (
        "EP_API_TOKEN",
        "EP_API_TOKEN_FILE",
        "EP_CONTROL_TOKEN",
        "EP_CONTROL_TOKEN_FILE",
        "EP_GATEWAY_AUTH",
    ):
        monkeypatch.delenv(name, raising=False)


def test_digest_is_keyed_not_a_bare_hash():
    expected = hmac.new(b"token", b"emuplane-api-token", hashlib.sha256).hexdigest()
    assert api_token.digest("token") == expected
    assert api_token.digest("token") != hashlib.sha256(b"token").hexdigest()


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


def test_the_setting_is_hashed_into_the_store_on_boot(monkeypatch):
    store = wire(monkeypatch)
    monkeypatch.setenv("EP_API_TOKEN", "deployment-token")
    assert api_token.apply() == api_token.digest("deployment-token")
    record = store.rows["settings"][api_token.KEY]
    assert record["hash"] == api_token.digest("deployment-token")
    assert record["rotations"] == 0
    assert "deployment-token" not in str(record)


def test_the_file_setting_is_read_and_stripped(monkeypatch, tmp_path):
    store = wire(monkeypatch)
    path = tmp_path / "api-token"
    path.write_text("  file-token\n", encoding="utf-8")
    monkeypatch.setenv("EP_API_TOKEN_FILE", str(path))
    assert api_token.apply() == api_token.digest("file-token")
    assert store.rows["settings"][api_token.KEY]["hash"] == api_token.digest("file-token")


def test_the_setting_beats_the_file(monkeypatch, tmp_path):
    wire(monkeypatch)
    path = tmp_path / "api-token"
    path.write_text("file-token\n", encoding="utf-8")
    monkeypatch.setenv("EP_API_TOKEN_FILE", str(path))
    monkeypatch.setenv("EP_API_TOKEN", "env-token")
    assert api_token.configured() == "env-token"
    assert api_token.source() == "EP_API_TOKEN"
    assert api_token.apply() == api_token.digest("env-token")


def test_an_unreadable_file_leaves_the_store_alone(monkeypatch, tmp_path, capsys):
    store = wire(monkeypatch)
    monkeypatch.setenv("EP_API_TOKEN_FILE", str(tmp_path / "absent"))
    assert api_token.apply() == ""
    assert store.rows == {}
    assert "cannot read EP_API_TOKEN_FILE" in capsys.readouterr().err


def test_an_unchanged_token_is_not_written_again(monkeypatch):
    store = wire(monkeypatch)
    monkeypatch.setenv("EP_API_TOKEN", "deployment-token")
    api_token.apply()
    first = dict(store.rows["settings"][api_token.KEY])
    assert api_token.apply() == api_token.digest("deployment-token")
    assert store.rows["settings"][api_token.KEY] == first


def test_a_changed_token_moves_the_rotation_counter(monkeypatch):
    store = wire(monkeypatch)
    monkeypatch.setenv("EP_API_TOKEN", "first-token")
    api_token.apply()
    monkeypatch.setenv("EP_API_TOKEN", "second-token")
    api_token.apply()
    record = store.rows["settings"][api_token.KEY]
    assert record["hash"] == api_token.digest("second-token")
    assert record["rotations"] == 1


def test_rotation_refuses_while_the_deployment_supplies_the_token(monkeypatch, capsys):
    store = wire(monkeypatch)
    monkeypatch.setenv("EP_API_TOKEN", "deployment-token")
    assert api_token.rotate() == 1
    assert store.rows == {}
    assert "EP_API_TOKEN" in capsys.readouterr().err


def test_the_banner_agrees_with_the_store(monkeypatch):
    wire(monkeypatch)
    assert api_token.banner() == "unset"
    monkeypatch.setenv("EP_API_TOKEN", "deployment-token")
    api_token.apply()
    assert api_token.banner() == "set"
    assert api_token.status() == 0


def test_status_names_the_setting_that_supplied_the_token(monkeypatch, capsys):
    wire(monkeypatch)
    monkeypatch.setenv("EP_API_TOKEN", "deployment-token")
    api_token.apply()
    capsys.readouterr()
    assert api_token.status() == 0
    assert "from EP_API_TOKEN" in capsys.readouterr().out


def test_main_dispatches_and_names_itself_on_a_bare_call(monkeypatch, capsys):
    wire(monkeypatch)
    monkeypatch.setattr(sys, "argv", ["token.py"])
    assert api_token.main() == 2
    assert "token.py" in capsys.readouterr().err

    monkeypatch.setattr(sys, "argv", ["token.py", "--status"])
    assert api_token.main() == 0


def test_a_split_role_with_auth_on_refuses_without_a_control_token(monkeypatch):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    for role in ("web", "gateway"):
        with pytest.raises(SystemExit) as raised:
            api_token.require_shared(role)
        assert "EP_CONTROL_TOKEN" in str(raised.value)


def test_a_single_process_may_generate_a_control_token(monkeypatch):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    api_token.require_shared("all")


def test_auth_off_needs_no_token(monkeypatch):
    api_token.require_shared("web")
    api_token.require_shared("gateway")


def test_a_configured_control_token_satisfies_a_split_role(monkeypatch, tmp_path):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    monkeypatch.setenv("EP_CONTROL_TOKEN", "shared")
    api_token.require_shared("web")
    api_token.require_shared("gateway")

    monkeypatch.delenv("EP_CONTROL_TOKEN")
    path = tmp_path / "control-token"
    path.write_text("from-file\n", encoding="utf-8")
    monkeypatch.setenv("EP_CONTROL_TOKEN_FILE", str(path))
    api_token.require_shared("web")


def test_the_legacy_api_token_still_satisfies_a_split_role(monkeypatch):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    monkeypatch.setenv("EP_API_TOKEN", "legacy")
    api_token.require_shared("gateway")
