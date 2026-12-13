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

COMPAT = ROOT / ".github" / "workflows" / "compatibility.yml"


def _cron_minutes(cron: str) -> int:
    minute, hour = map(int, cron.split()[:2])
    return hour * 60 + minute


def test_a_nightly_run_refreshes_the_badges_after_the_sweep():
    compatibility = yaml.safe_load(COMPAT.read_text(encoding="utf-8")) or {}
    compat_triggers = compatibility.get("on", compatibility.get(True)) or {}
    docs_cron = triggers()["schedule"][0]["cron"]
    compat_cron = compat_triggers["schedule"][0]["cron"]
    assert _cron_minutes(docs_cron) - _cron_minutes(compat_cron) >= 60


def test_the_scheduled_refresh_requires_a_successful_sweep():
    document = yaml.safe_load(DOCS.read_text(encoding="utf-8")) or {}
    build = document["jobs"]["build"]
    gate = next(
        step
        for step in build["steps"]
        if step.get("name") == "Require a successful compatibility sweep"
    )
    assert gate["if"] == "github.event_name == 'schedule'"
    assert "compatibility.yml" in gate["run"]
    assert "refusing to refresh" in gate["run"]

