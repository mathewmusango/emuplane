"""Release image digests are pinned in the chart values and the values page follows."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
SCRIPT = ROOT / "scripts" / "release" / "chart_digests.py"
VALUES = ROOT / "charts" / "emuplane" / "values.yaml"
SHA = "sha256:" + "a" * 64
OTHER = "sha256:" + "b" * 64


def _digests():
    sys.path.insert(0, str(SCRIPT.parent))
    spec = importlib.util.spec_from_file_location("emuplane_chart_digests", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _values(tmp_path: Path) -> Path:
    path = tmp_path / "values.yaml"
    path.write_text(
        "web:\n  image:\n    tag: 0.17.0\n    digest: \"\"\n"
        "gateway:\n  image:\n    tag: 0.17.0\n    digest: \"\"\n"
        "bootstrap:\n  image:\n    tag: 0.17.0\n    digest: \"\"\n",
        encoding="utf-8",
    )
    return path


def test_pin_sets_only_the_named_roles(tmp_path, monkeypatch):
    module = _digests()
    monkeypatch.setattr(module, "VALUES", _values(tmp_path))
    assert module.update_digests({"web": SHA}) is True
    text = module.VALUES.read_text(encoding="utf-8")
    assert f'digest: "{SHA}"' in text
    assert text.count('digest: ""') == 2
    assert module.update_digests({"web": SHA}) is False


def test_clear_empties_every_release_role(tmp_path, monkeypatch):
    module = _digests()
    monkeypatch.setattr(module, "VALUES", _values(tmp_path))
    module.update_digests({"web": SHA, "gateway": OTHER, "bootstrap": SHA})
    assert module.update_digests({role: "" for role in module.ROLES}) is True
    assert module.VALUES.read_text(encoding="utf-8").count('digest: ""') == 3


def test_a_bad_pin_is_refused(tmp_path, monkeypatch, capsys):
    module = _digests()
    monkeypatch.setattr(module, "VALUES", _values(tmp_path))
    monkeypatch.setattr(sys, "argv", ["chart_digests.py", "--pin", "web=sha256:short"])
    try:
        module.main()
    except SystemExit as error:
        assert "invalid --pin" in str(error)
    else:
        raise AssertionError("a short digest must be refused")


def test_the_frozen_page_takes_only_matching_tag_digests(tmp_path):
    module = _digests()
    working = tmp_path / "working.md"
    working.write_text(
        "| `web.image.tag` | `\"0.18.0\"` |\n"
        '| `web.image.digest` | `"' + SHA + '"` |\n'
        "| `gateway.image.tag` | `\"0.18.0\"` |\n"
        '| `gateway.image.digest` | `""` |\n',
        encoding="utf-8",
    )
    frozen = tmp_path / "frozen.md"
    original = (
        "| `web.image.tag` | `\"0.18.0\"` |\n"
        '| `web.image.digest` | `""` |\n'
        "| `gateway.image.tag` | `\"0.17.0\"` |\n"
        '| `gateway.image.digest` | `""` |\n'
    )
    frozen.write_text(original, encoding="utf-8")
    assert module._update_frozen(frozen, working.read_text(encoding="utf-8")) is True
    text = frozen.read_text(encoding="utf-8")
    assert f'| `web.image.digest` | `"{SHA}"` |' in text
    assert '| `gateway.image.digest` | `""` |' in text
    assert module._update_frozen(frozen, working.read_text(encoding="utf-8")) is False


def test_refresh_updates_the_matching_frozen_version(tmp_path, monkeypatch):
    module = _digests()
    monkeypatch.setattr(module, "ROOT", tmp_path)
    page = tmp_path / "site" / "docs" / "deployment" / "kubernetes-values.md"
    page.parent.mkdir(parents=True)
    page.write_text("", encoding="utf-8")
    calls: list[str] = []
    monkeypatch.setattr(module.chart_schema, "write", lambda: calls.append("schema"))
    monkeypatch.setattr(module.chart_docs, "write", lambda: calls.append("docs"))
    monkeypatch.setattr(
        module.chart_docs,
        "PAGE",
        tmp_path / "working.md",
    )
    module.chart_docs.PAGE.write_text(
        "| `web.image.tag` | `\"0.18.0\"` |\n"
        '| `web.image.digest` | `"' + SHA + '"` |\n',
        encoding="utf-8",
    )
    frozen = tmp_path / "site" / "versioned_docs" / "version-0.18.0" / "deployment"
    frozen.mkdir(parents=True)
    (frozen / "kubernetes-values.md").write_text(
        "| `web.image.tag` | `\"0.18.0\"` |\n| `web.image.digest` | `\"\"` |\n",
        encoding="utf-8",
    )
    module.refresh("0.18.0")
    assert calls == ["schema", "docs"]
    assert SHA in (frozen / "kubernetes-values.md").read_text(encoding="utf-8")
