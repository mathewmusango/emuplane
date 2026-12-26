"""Issue titles are plain text, so the changelog page escapes what MDX reads as JSX."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "site" / "scripts"))

import changelog_page  # noqa: E402


def test_a_title_with_angle_brackets_or_braces_stays_text(tmp_path, monkeypatch):
    source = tmp_path / "CHANGELOG.md"
    page = tmp_path / "changelog.md"
    source.write_text(
        "# Changelog\n\n## [main]\n\n- scratch\n\n## [v1.0.0] - 2026-12-26\n\n### Added\n\n"
        "- under /_emuplane/<service>/ and {name}\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(changelog_page, "SOURCE", source)
    monkeypatch.setattr(changelog_page, "PAGE", page)
    monkeypatch.setattr(changelog_page, "ROOT", tmp_path)
    changelog_page.main()
    written = page.read_text(encoding="utf-8")
    assert "/_emuplane/&lt;service>/ and &#123;name}" in written
    assert "<service>" not in written
    assert "## [v1.0.0]" in written
    assert "## [main]" not in written
