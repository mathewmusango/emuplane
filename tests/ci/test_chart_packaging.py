"""The chart release publishes two charts, retires the old components, and signs on request.

`scripts/release/charts.py` owns the published set: `emuplane` (the microservices shape)
and `ministack`. The three component charts are retired, so a chart directory that
comes back is a failure, and so is a `dependencies:` block in the umbrella.
"""

from __future__ import annotations

import importlib.util
import subprocess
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


def test_two_charts_are_published():
    """The two installable charts, by name."""
    charts = _charts()
    assert charts.PUBLISHED == ("emuplane", "ministack")


def test_no_retired_chart_directory_is_committed():
    """A retired component chart that comes back would be published again."""
    charts = _charts()
    assert set(charts.RETIRED) == {"emuplane-bootstrap", "emuplane-gateway", "emuplane-web"}
    for name in charts.RETIRED:
        assert not (charts.HELM / name).exists(), name


def test_the_umbrella_carries_no_dependencies():
    """The components are templates inside `emuplane`, so there is nothing to vendor."""
    charts = _charts()
    text = (charts.UMBRELLA / "Chart.yaml").read_text(encoding="utf-8")
    assert charts.dependencies(text) == []
    assert not (charts.UMBRELLA / "Chart.lock").exists()


def test_check_refuses_a_retired_chart_and_a_dependent_umbrella(tmp_path, monkeypatch):
    charts = _charts()
    version = charts.release()
    for name in charts.PUBLISHED:
        directory = tmp_path / name
        directory.mkdir()
        (directory / "Chart.yaml").write_text(
            f"name: {name}\nversion: {version}\n", encoding="utf-8"
        )
    (tmp_path / charts.RETIRED[0]).mkdir()
    umbrella = tmp_path / "emuplane" / "Chart.yaml"
    umbrella.write_text(
        f"name: emuplane\nversion: {version}\n"
        "dependencies:\n"
        f"  - name: {charts.RETIRED[1]}\n    version: {version}\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(charts, "HELM", tmp_path)
    monkeypatch.setattr(charts, "UMBRELLA", tmp_path / "emuplane")
    problems = charts.check()
    assert any("carries chart dependencies" in problem for problem in problems), problems
    assert any(
        f"{charts.RETIRED[0]}: a retired chart still exists" in problem for problem in problems
    ), problems


def test_packaging_drops_a_retired_package(tmp_path, monkeypatch):
    """A package left behind by a retired chart must not be indexed again."""
    charts = _charts()
    stale = tmp_path / f"{charts.RETIRED[0]}-{charts.release()}.tgz"
    stale.write_bytes(b"")
    kept = tmp_path / f"emuplane-{charts.release()}.tgz"
    kept.write_bytes(b"")
    monkeypatch.setattr(charts, "signing", lambda: [])
    monkeypatch.setattr(charts, "carry_previous", lambda url, destination: 0)
    monkeypatch.setattr(
        charts.subprocess, "run", lambda *args, **kwargs: subprocess.CompletedProcess(args, 0)
    )
    charts.package(tmp_path, charts.URL, merge=False)
    assert not stale.exists()
    assert kept.exists()


def test_no_key_means_no_signature(monkeypatch):
    for name in ENVIRONMENT:
        monkeypatch.delenv(name, raising=False)
    assert _charts().signing() == []


def test_a_key_without_a_keyring_is_refused(monkeypatch):
    monkeypatch.setenv("HELM_SIGN_KEY", "release")
    monkeypatch.delenv("HELM_SIGN_KEYRING", raising=False)
    with pytest.raises(SystemExit):
        _charts().signing()


def test_a_published_index_cannot_name_a_file_url(tmp_path, monkeypatch):
    """The index is network data: a `file:` entry is dropped, never fetched."""
    charts = _charts()
    index = "entries:\n  - file:///etc/passwd\n  - emuplane-0.1.0.tgz\n"
    monkeypatch.setattr(
        charts,
        "fetch",
        lambda url, destination: destination.write_text(index, encoding="utf-8") or True,
    )

    opened: list[str] = []

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return b"package"

    def fake_urlopen(address, timeout=0):
        opened.append(address)
        return Response()

    monkeypatch.setattr(charts.urllib.request, "urlopen", fake_urlopen)

    charts.carry_previous("https://charts.example/emuplane", tmp_path)

    assert opened, "the http(s) entry should still be fetched"
    assert all(address.startswith("https://") for address in opened)
    assert not (tmp_path / "passwd").exists()
    assert (tmp_path / "emuplane-0.1.0.tgz").exists()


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
