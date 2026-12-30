"""A release pull request merges only with the release-approved label."""

from __future__ import annotations

import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "release-approval.yml"
RULESET = ROOT / ".github" / "rulesets" / "main.json"


def _document() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8")) or {}


def _triggers(document: dict) -> dict:
    found = document.get("on", document.get(True))
    return found if isinstance(found, dict) else {}


def test_a_pull_request_to_main_is_gated_on_the_label():
    trigger = _triggers(_document())["pull_request"]
    assert trigger["branches"] == ["main"]
    for event in ("opened", "synchronize", "reopened", "labeled", "unlabeled", "ready_for_review"):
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


def test_only_a_release_branch_needs_the_label():
    script = _document()["jobs"]["release-approval"]["steps"][0]["run"]
    assert "release/v*)" in script
    assert "release-approved" in script
    assert 'if [ "$EVENT" = "synchronize" ]' in script
    assert "--remove-label release-approved" in script


def test_the_workflow_writes_only_the_pull_request():
    document = _document()
    assert document["permissions"] == {"contents": "read"}
    assert document["jobs"]["release-approval"]["permissions"] == {
        "contents": "read",
        "pull-requests": "write",
    }
