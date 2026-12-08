"""A chart is signed only when a key is configured, and a half-configuration is an error."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
SCRIPT = ROOT / "scripts" / "release" / "charts.py"
ENVIRONMENT = ("HELM_SIGN_KEY", "HELM_SIGN_KEYRING", "HELM_SIGN_PASSPHRASE_FILE")


def _charts():
    spec = importlib.util.spec_from_file_location("emuplane_charts_release", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_no_key_means_no_signature(monkeypatch):
    for name in ENVIRONMENT:
        monkeypatch.delenv(name, raising=False)
    assert _charts().signing() == []


def test_a_key_without_a_keyring_is_refused(monkeypatch):
    monkeypatch.setenv("HELM_SIGN_KEY", "release")
    monkeypatch.delenv("HELM_SIGN_KEYRING", raising=False)
    with pytest.raises(SystemExit):
        _charts().signing()


def test_a_configured_key_asks_helm_to_write_a_provenance_file(monkeypatch):
    monkeypatch.setenv("HELM_SIGN_KEY", "release")
    monkeypatch.setenv("HELM_SIGN_KEYRING", "/tmp/keyring.gpg")
    monkeypatch.setenv("HELM_SIGN_PASSPHRASE_FILE", "/tmp/passphrase")
    assert _charts().signing() == [
        "--sign",
        "--key",
        "release",
        "--keyring",
        "/tmp/keyring.gpg",
        "--passphrase-file",
        "/tmp/passphrase",
    ]
