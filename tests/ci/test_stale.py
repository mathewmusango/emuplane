"""The stale workflow is issues-only, and a pinned or security issue never closes."""

from __future__ import annotations

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "stale.yml"


def _document() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8")) or {}


def _triggers(document: dict) -> dict:
    found = document.get("on", document.get(True))
    return found if isinstance(found, dict) else {}


def test_the_workflow_is_named_for_the_sidebar():
    document = _document()
    assert document["name"] == "OPS: Stale"
    assert "schedule" in _triggers(document)


def test_the_action_is_pinned_to_a_commit():
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "actions/stale@4391f3da665fdf50b6810c1a66712fb9ba21aa93" in text


def test_only_issues_are_marked():
    steps = _document()["jobs"]["stale"]["steps"]
    inputs = steps[0]["with"]
    assert inputs["days-before-pr-stale"] == -1
    assert inputs["days-before-pr-close"] == -1
    assert inputs["days-before-issue-stale"] == 60
    assert inputs["days-before-issue-close"] == 14


def test_pinned_and_security_are_the_exemptions():
    inputs = _document()["jobs"]["stale"]["steps"][0]["with"]
    assert inputs["exempt-issue-labels"] == "pinned,security"
    # Every issue is assigned by rule, so an assignee exemption would disable it.
    assert "exempt-assignees" not in inputs
    assert inputs.get("exempt-all-issue-assignees") not in ("true", True)
    assert inputs["stale-issue-label"] == "stale"
    assert inputs["remove-stale-when-updated"] is True
    assert "pinned" in inputs["close-issue-message"]


def test_a_stale_close_is_not_planned_so_it_never_reaches_the_changelog():
    """The release plan reads closed issues; `not_planned` is what keeps a stale close out of it."""
    inputs = _document()["jobs"]["stale"]["steps"][0]["with"]
    assert inputs["close-issue-reason"] == "not_planned"


def test_the_token_can_write_issues_only():
    document = _document()
    assert document["permissions"] == {"contents": "read"}
    assert document["jobs"]["stale"]["permissions"] == {"issues": "write"}


def test_a_manual_run_is_a_dry_run_by_default():
    """The first dispatch can be reviewed before anything closes."""
    dispatch = _triggers(_document())["workflow_dispatch"]
    assert dispatch["inputs"]["debug-only"]["type"] == "boolean"
    assert dispatch["inputs"]["debug-only"]["default"] is True
