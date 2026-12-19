"""The role switch: `--role` / `EP_ROLE` decide which servers a process starts."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "control"))

import roles  # noqa: E402


def test_the_default_is_both(monkeypatch):
    monkeypatch.delenv("EP_ROLE", raising=False)
    assert roles.resolve() == "all"


def test_the_environment_names_the_role(monkeypatch):
    monkeypatch.setenv("EP_ROLE", " Gateway ")
    assert roles.resolve() == "gateway"


def test_the_flag_beats_the_environment(monkeypatch):
    monkeypatch.setenv("EP_ROLE", "web")
    assert roles.from_argv(["--role", "gateway"]) == "gateway"
    assert roles.from_argv(["--role=all"]) == "all"


def test_the_active_role_reads_the_command_line_flag(monkeypatch):
    monkeypatch.setenv("EP_ROLE", "all")
    monkeypatch.setattr(sys, "argv", ["app.py", "--role", "web"])
    assert roles.active() == "web"
    monkeypatch.setattr(sys, "argv", ["pytest", "tests/control"])
    assert roles.active() == "all"


def test_an_empty_env_falls_back_to_both(monkeypatch):
    monkeypatch.setenv("EP_ROLE", "")
    assert roles.resolve() == "all"


def test_an_unknown_role_names_the_choices(monkeypatch):
    monkeypatch.delenv("EP_ROLE", raising=False)
    with pytest.raises(SystemExit) as raised:
        roles.resolve("console")
    assert "all, gateway, web" in str(raised.value)


def test_a_flag_with_no_value_or_an_unknown_argument_is_refused():
    with pytest.raises(SystemExit):
        roles.from_argv(["--role"])
    with pytest.raises(SystemExit):
        roles.from_argv(["--verbose"])


def test_a_role_starts_only_its_own_server(control):
    def bound(role):
        return [(label, port) for label, port, _handler in control.endpoints(role)]

    assert bound("gateway") == [("gateway", 4571)]
    assert bound("web") == [("control", 4570)]
    # The monolith serves the console, the API and the gateway from one dispatcher.
    assert bound("all") == [("control", 4570)]
