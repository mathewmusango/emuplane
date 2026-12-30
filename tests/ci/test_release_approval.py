"""A release pull request waits for the release-approved label instead of failing."""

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
    for event in ("opened", "synchronize", "reopened", "labeled", "unlabeled"):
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


def test_an_unapproved_release_pull_request_waits_instead_of_failing():
    job = _document()["jobs"]["release-approval"]
    assert "environment" not in job, "no environment or deployment record; just a gate"
    script = job["steps"][0]["run"]
    assert "release/v*)" in script
    assert "release-approved" in script
    assert "while :; do" in script and "sleep 30" in script
    assert "echo \"waiting for the release-approved label" in script


def test_the_workflow_holds_no_write():
    assert _document()["permissions"] == {"contents": "read", "pull-requests": "read"}
    assert "permissions" not in _document()["jobs"]["release-approval"]
