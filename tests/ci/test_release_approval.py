"""A release pull request waits for the maintainer's approval before it can merge."""

from __future__ import annotations

import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "release-approval.yml"
RULESET = ROOT / ".github" / "rulesets" / "main.json"
GATE = "${{ startsWith(github.head_ref, 'release/v') && 'release' || 'none' }}"


def _document() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8")) or {}


def _triggers(document: dict) -> dict:
    found = document.get("on", document.get(True))
    return found if isinstance(found, dict) else {}


def test_a_pull_request_to_main_is_gated():
    trigger = _triggers(_document())["pull_request"]
    assert trigger["branches"] == ["main"]
    for event in ("opened", "synchronize", "reopened", "ready_for_review"):
        assert event in trigger["types"], event


def test_the_job_is_the_required_context():
    document = _document()
    assert document["name"] == "CD: Release approval"
    assert list(document["jobs"]) == ["release-approval"]
    ruleset = json.loads(RULESET.read_text(encoding="utf-8"))
    contexts = [
        check["context"]
        for rule in ruleset["rules"]
        if rule["type"] == "required_status_checks"
        for check in rule["parameters"]["required_status_checks"]
    ]
    assert "release-approval" in contexts


def test_a_release_branch_waits_for_the_release_environment():
    """The protected `release` environment holds the reviewer; every other branch is automatic."""
    job = _document()["jobs"]["release-approval"]
    assert job["environment"] == GATE
    assert "permissions" not in job, "the gate asks GitHub for nothing; it waits on a reviewer"


def test_the_workflow_holds_no_write():
    assert _document()["permissions"] == {"contents": "read"}
