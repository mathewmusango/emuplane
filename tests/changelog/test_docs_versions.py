"""A version tag named in the docs must be the release the site serves."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "release"))

import docs_tags  # noqa: E402

DOCS = ROOT / "site" / "docs"
VERSIONS = ROOT / "site" / "versions.json"


def served() -> str:
    """The release the site serves at /docs, which is what a reader sees first."""
    return json.loads(VERSIONS.read_text(encoding="utf-8"))[0]


def named_tags(directory: Path = DOCS) -> list[tuple[str, str]]:
    found = []
    for page in sorted(directory.rglob("*.md")):
        for tag in docs_tags.named(page.read_text(encoding="utf-8")):
            found.append((page.relative_to(ROOT).as_posix(), tag))
    return found


def test_the_docs_name_the_release_the_site_serves():
    want = served()
    stale = [f"{page}: {tag}" for page, tag in named_tags() if tag != want]
    assert not stale, (
        f"the served version is {want}; these pages name another image tag "
        f"(fixed copies of an older release may differ, working docs may not): "
        + ", ".join(stale)
    )


def test_the_frozen_copy_of_the_served_release_names_it():
    """`/docs` serves the frozen copy, so the stale tag must be caught there too."""
    want = served()
    frozen = ROOT / "site" / "versioned_docs" / f"version-{want}"
    stale = [f"{page}: {tag}" for page, tag in named_tags(frozen) if tag != want]
    assert not stale, f"{frozen.relative_to(ROOT).as_posix()} names another release: " + ", ".join(stale)


def test_the_release_plan_bumps_the_docs_tag_before_freezing():
    """The freeze copies site/docs, so the plan has to bump a named tag first."""
    plan = (ROOT / ".github" / "workflows" / "release-plan.yml").read_text(encoding="utf-8")
    write = plan[plan.index("Write the section on a release branch"):]
    write = write[: write.index("Open or update the release pull request")]
    assert "scripts/release/docs_tags.py" in write, "release-plan never touches site/docs"
    assert write.index("scripts/release/docs_tags.py") < write.index(
        "npm --prefix site run version"
    ), "the docs tag is bumped after the freeze, which copies it stale"
    assert 'grep -rl "ghcr.io/mathewmusango/emuplane:"' not in write, (
        "the colon-only sed misses the Helm-values table; use docs_tags.py"
    )


def test_the_release_plan_regenerates_the_chart_artifacts_before_freezing():
    """The values bump edits values.yaml, which both generated artifacts derive from."""
    plan = (ROOT / ".github" / "workflows" / "release-plan.yml").read_text(encoding="utf-8")
    write = plan[plan.index("Write the section on a release branch"):]
    write = write[: write.index("Open or update the release pull request")]
    freeze = write.index("npm --prefix site run version")
    for script in ("chart_schema.py --write", "chart_docs.py --write"):
        assert script in write, f"release-plan never runs {script}, so the release PR fails its gates"
        assert write.index(script) < freeze, f"{script} runs after the freeze, which copies the page stale"


def test_the_rewrite_covers_every_form_and_a_retired_suffix():
    text = (
        "`ghcr.io/mathewmusango/emuplane` / `0.13.0`\n"
        "`ghcr.io/mathewmusango/emuplane/web` / `0.13.0`\n"
        "ghcr.io/mathewmusango/emuplane:v0.13.0-web\n"
        "ghcr.io/mathewmusango/emuplane/web:v0.13.0\n"
        "ghcr.io/mathewmusango/emuplane:latest\n"
    )
    assert docs_tags.rewrite(text, "0.14.0") == (
        "`ghcr.io/mathewmusango/emuplane` / `0.14.0`\n"
        "`ghcr.io/mathewmusango/emuplane/web` / `0.14.0`\n"
        "ghcr.io/mathewmusango/emuplane:0.14.0-web\n"
        "ghcr.io/mathewmusango/emuplane/web:0.14.0\n"
        "ghcr.io/mathewmusango/emuplane:latest\n"
    )


def test_the_served_version_is_frozen():
    want = served()
    frozen = ROOT / "site" / "versioned_docs" / f"version-{want}"
    assert frozen.is_dir(), (
        f"versions.json leads with {want} but {frozen.relative_to(ROOT).as_posix()} "
        "is missing: /docs would serve a version with no pages behind it"
    )


def test_the_scan_finds_a_tag():
    """A regex that matched nothing would make the first test pass for the wrong reason."""
    assert named_tags(), "no ghcr.io/…/emuplane:<x.y.z> reference found in site/docs"
