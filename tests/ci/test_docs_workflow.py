"""The docs build runs on a change that can render differently, and always on `main`."""

from __future__ import annotations

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
DOCS = ROOT / ".github" / "workflows" / "docs.yml"

# What the build reads: the pages, the generators, and the data they render.
GENERATOR_INPUTS = (
    "site/**",
    "control/**",
    "bootstrap/**",
    "charts/**",
    "coverage/**",
    "scripts/**",
    "compatibility.json",
    "CHANGELOG.md",
)


def triggers() -> dict:
    document = yaml.safe_load(DOCS.read_text(encoding="utf-8")) or {}
    found = document.get("on", document.get(True)) or {}
    return found if isinstance(found, dict) else {}


def test_a_pull_request_builds_when_a_generator_input_changes():
    paths = triggers()["pull_request"]["paths"]
    for expected in GENERATOR_INPUTS:
        assert expected in paths, f"`{expected}` can change a page but does not trigger the build"


def test_a_push_to_main_is_never_filtered():
    """The main run is the net: whatever the filter lets through fails here, before the deploy."""
    push = triggers()["push"]
    assert "paths" not in push
    assert push["branches"] == ["main"]

def test_a_completed_compatibility_run_refreshes_the_badges():
    run = triggers()["workflow_run"]
    assert run["workflows"] == ["CI: Compatibility"]
    assert run["types"] == ["completed"]
    assert run["branches"] == ["main"]

