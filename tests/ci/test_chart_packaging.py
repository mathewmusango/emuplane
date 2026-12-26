"""The chart release publishes two charts, retires the old components, and signs on request.

`scripts/release/charts.py` owns the published set: `emuplane` (the microservices shape)
and `ministack`. The three component charts are retired, so a chart directory that
comes back is a failure, and so is a `dependencies:` block in the umbrella.
"""

from __future__ import annotations

import importlib.util
import re
import shutil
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


def test_a_keyring_alone_signs_with_the_committed_identity(monkeypatch):
    """Helm selects a key by identity, so the selector is committed, not repeated in CI."""
    monkeypatch.delenv("HELM_SIGN_KEY", raising=False)
    monkeypatch.setenv("HELM_SIGN_KEYRING", "/tmp/keyring.asc")
    charts = _charts()
    flags = charts.signing()
    assert flags[:4] == ["--sign", "--key", charts.identity(), "--keyring"]
    assert flags[4] == "/tmp/keyring.asc"


def test_the_signing_key_is_published_with_the_repository():
    """The provenance files are only useful if the served key and the claim agree."""
    charts = _charts()
    assert charts.signing_problems() == []
    assert re.fullmatch(r"[0-9A-F]{40}", charts.SIGNING_FINGERPRINT.read_text().strip())
    assert charts.SIGNING_KEY.read_text().startswith("-----BEGIN PGP PUBLIC KEY BLOCK-----")


def test_the_committed_fingerprint_is_the_key_fingerprint():
    """A typed fingerprint is a claim; gpg is the reader that can check it."""
    gpg = shutil.which("gpg")
    if not gpg:
        pytest.skip("gpg is not installed")
    charts = _charts()
    result = subprocess.run(
        [gpg, "--batch", "--with-colons", "--show-keys", str(charts.SIGNING_KEY)],
        check=True,
        capture_output=True,
        text=True,
    )
    fingerprints = [
        line.split(":")[9] for line in result.stdout.splitlines() if line.startswith("fpr:")
    ]
    assert charts.SIGNING_FINGERPRINT.read_text().strip() in fingerprints


def test_packaging_serves_the_public_signing_key(tmp_path, monkeypatch):
    charts = _charts()
    monkeypatch.setattr(charts, "signing", lambda: [])
    monkeypatch.setattr(charts, "carry_previous", lambda url, destination: 0)
    monkeypatch.setattr(
        charts.subprocess, "run", lambda *args, **kwargs: subprocess.CompletedProcess(args, 0)
    )
    charts.package(tmp_path, charts.URL, merge=False)
    assert (tmp_path / charts.SIGNING_KEY.name).read_text() == charts.SIGNING_KEY.read_text()


def test_the_release_signs_the_chart_packages_it_attaches():
    """The release packages and signs the charts; the docs deploy serves those packages unchanged."""
    workflows = ROOT / ".github" / "workflows"
    release = (workflows / "release.yml").read_text(encoding="utf-8")
    for name in ("secrets.CHART_SIGNING_KEY", "secrets.CHART_SIGNING_PASSPHRASE", "HELM_SIGN_KEYRING"):
        assert name in release, name
    assert "the release publishes signed charts" in release
    docs = (workflows / "docs.yml").read_text(encoding="utf-8")
    assert "CHART_SIGNING_KEY" not in docs, "the docs deploy only copies the released packages"


def test_the_repository_serves_the_released_packages(tmp_path, monkeypatch):
    """The Helm repository copies the release's packages: a released version is never rebuilt."""
    charts = _charts()
    version = charts.release()
    opened: list[str] = []

    def fake_fetch(url: str, destination: Path) -> bool:
        opened.append(url)
        destination.write_bytes(b"package")
        return True

    def no_signing():
        raise AssertionError("the repository must not sign packages of its own")

    monkeypatch.setattr(charts, "fetch", fake_fetch)
    monkeypatch.setattr(charts, "carry_previous", lambda url, destination: 0)
    monkeypatch.setattr(charts, "signing", no_signing)
    monkeypatch.setattr(
        charts.subprocess, "run", lambda *args, **kwargs: subprocess.CompletedProcess(args, 0)
    )
    assert charts.released(tmp_path, charts.URL) == 0
    for name in charts.PUBLISHED:
        package = tmp_path / f"{name}-{version}.tgz"
        assert package.read_bytes() == b"package", name
        assert (tmp_path / f"{package.name}.prov").is_file(), name
    assert opened == [
        f"{charts.RELEASES}/v{version}/{name}-{version}.tgz{prov}"
        for name in charts.PUBLISHED
        for prov in ("", ".prov")
    ]


def test_a_release_without_chart_assets_indexes_no_package(tmp_path, monkeypatch, capsys):
    """The assets land after the tag; the repository waits for them rather than rebuilding."""
    charts = _charts()
    version = charts.release()
    monkeypatch.setattr(charts, "fetch", lambda url, destination: False)
    monkeypatch.setattr(charts, "carry_previous", lambda url, destination: 0)
    monkeypatch.setattr(
        charts.subprocess, "run", lambda *args, **kwargs: subprocess.CompletedProcess(args, 0)
    )
    assert charts.released(tmp_path, charts.URL) == 0
    assert list(tmp_path.glob("*.tgz")) == []
    assert f"not attached to release v{version}" in capsys.readouterr().err


def test_the_release_attaches_the_chart_packages_and_refreshes_the_docs():
    """The same signed files serve OCI and the Helm repository, so the repository fetches them."""
    release = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    job = release[release.index("\n  charts:") : release.index("\n  image:")]
    assert "needs: [guard, image, release]" in job
    assert "contents: write" in job
    assert "gh release upload" in job
    assert "dist/charts/*.tgz dist/charts/*.tgz.prov" in job
    assert "gh workflow run docs.yml --ref main" in job
    docs = (ROOT / ".github" / "workflows" / "docs.yml").read_text(encoding="utf-8")
    assert "charts.py --published" in docs
    assert "charts.py\n" not in docs
