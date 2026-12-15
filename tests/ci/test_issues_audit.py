"""The /issues audit workflow and its pure issue-audit rules."""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "release"))

import audit_issues  # noqa: E402

WORKFLOW = ROOT / ".github" / "workflows" / "issues-audit.yml"
NOW = datetime(2026, 12, 15, tzinfo=timezone.utc)
CONFIG = {
    "sections": [{"labels": ["bug", "enhancement", "internal"]}],
    "exclude_labels": ["chore"],
}


def _document() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8")) or {}


def _triggers(document: dict) -> dict:
    found = document.get("on", document.get(True))
    return found if isinstance(found, dict) else {}


def test_the_workflow_is_manual_comment_only():
    document = _document()
    assert document["name"] == "OPS: Issues audit"
    assert "issue_comment" in _triggers(document)
    assert _triggers(document)["issue_comment"]["types"] == ["created"]


def test_only_maintainers_can_trigger_the_audit():
    job = _document()["jobs"]["audit"]
    condition = job["if"]
    assert "startsWith(github.event.comment.body, '/issues')" in condition
    assert "OWNER" in condition and "MEMBER" in condition and "COLLABORATOR" in condition


def test_the_job_writes_only_comments_and_reads_pull_requests():
    document = _document()
    assert document["permissions"] == {"contents": "read"}
    assert document["jobs"]["audit"]["permissions"] == {
        "contents": "read",
        "issues": "write",
        "pull-requests": "read",
    }
    steps = document["jobs"]["audit"]["steps"]
    checkout = next(step for step in steps if "actions/checkout" in step.get("uses", ""))
    assert checkout["with"]["persist-credentials"] is False


def test_the_audit_script_runs_and_zizmor_allows_the_comment_trigger():
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "scripts/release/audit_issues.py" in text
    assert "--comment-on" in text
    zizmor = (ROOT / ".github" / "zizmor.yml").read_text(encoding="utf-8")
    assert "issues-audit.yml" in zizmor


def test_stale_issues_respect_the_standing_exemptions():
    issues = [
        {
            "number": 1,
            "title": "Old issue",
            "updatedAt": "2026-09-01T00:00:00Z",
            "labels": [{"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
        {
            "number": 2,
            "title": "Pinned old issue",
            "updatedAt": "2026-09-01T00:00:00Z",
            "labels": [{"name": "pinned"}, {"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
        {
            "number": 3,
            "title": "Fresh but already marked stale",
            "updatedAt": "2026-12-14T00:00:00Z",
            "labels": [{"name": "stale"}, {"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
        {
            "number": 4,
            "title": "Security old issue",
            "updatedAt": "2026-09-01T00:00:00Z",
            "labels": [{"name": "security"}],
            "assignees": [{"login": "mathewmusango"}],
        },
    ]
    result = audit_issues.audit(issues, [], CONFIG, NOW)
    assert [item["number"] for item in result["stale"]] == [1, 3]
    assert result["stale"][1]["labelled"] is True


def test_a_merged_pull_request_naming_an_open_issue_flags_it_done():
    issues = [
        {
            "number": 7,
            "title": "Still open",
            "updatedAt": "2026-12-14T00:00:00Z",
            "labels": [{"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
        {
            "number": 8,
            "title": "Only mentioned",
            "updatedAt": "2026-12-14T00:00:00Z",
            "labels": [{"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
    ]
    pulls = [
        {"number": 10, "title": "fix: done", "body": "Closes #7", "url": "u10"},
        {"number": 11, "title": "fix: context", "body": "See #8 for context", "url": "u11"},
    ]
    result = audit_issues.audit(issues, pulls, CONFIG, NOW)
    assert [item["number"] for item in result["done"]] == [7]
    assert result["done"][0]["pulls"][0]["number"] == 10


def test_duplicate_candidates_cover_references_and_similar_titles():
    issues = [
        {
            "number": 1,
            "title": "Console: API Gateway APIs, routes and stages",
            "body": "",
            "updatedAt": "2026-12-14T00:00:00Z",
            "labels": [{"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
        {
            "number": 2,
            "title": "Console: API Gateway APIs routes stages",
            "body": "",
            "updatedAt": "2026-12-14T00:00:00Z",
            "labels": [{"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
        {
            "number": 3,
            "title": "Another thing",
            "body": "Duplicate of #1",
            "updatedAt": "2026-12-14T00:00:00Z",
            "labels": [{"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
    ]
    result = audit_issues.audit(issues, [], CONFIG, NOW)
    pairs = {(item["a"], item["b"]) for item in result["duplicates"]}
    assert (1, 2) in pairs
    assert (1, 3) in pairs


def test_metadata_gaps_name_the_changelog_label_and_assignee():
    issues = [
        {
            "number": 1,
            "title": "Missing things",
            "updatedAt": "2026-12-14T00:00:00Z",
            "labels": [],
            "assignees": [],
        },
        {
            "number": 2,
            "title": "Good issue",
            "updatedAt": "2026-12-14T00:00:00Z",
            "labels": [{"name": "bug"}],
            "assignees": [{"login": "mathewmusango"}],
        },
    ]
    result = audit_issues.audit(issues, [], CONFIG, NOW)
    assert result["metadata"][0]["number"] == 1
    assert result["metadata"][0]["problems"] == [
        "no changelog label",
        "unassigned",
    ]


def test_the_report_has_a_comment_marker_and_every_section():
    result = {
        "open": 0,
        "stale": [],
        "done": [],
        "duplicates": [],
        "metadata": [],
    }
    body = audit_issues.render(result)
    assert body.startswith("<!-- issues-audit -->")
    for heading in (
        "### Possibly done",
        "### Stale",
        "### Duplicate candidates",
        "### Missing metadata",
    ):
        assert heading in body
