"""The /review workflow and the instructions it gives pr-agent."""

from __future__ import annotations

import tomllib
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "ai-review.yml"
CONFIG_FILE = ROOT / ".pr_agent.toml"


def _workflow() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8")) or {}


def _triggers(document: dict) -> dict:
    found = document.get("on", document.get(True))
    return found if isinstance(found, dict) else {}


def _config() -> dict:
    return tomllib.loads(CONFIG_FILE.read_text(encoding="utf-8"))


def _condition() -> str:
    return " ".join(_workflow()["jobs"]["review"]["if"].split())


def _steps() -> list[dict]:
    return _workflow()["jobs"]["review"]["steps"]


def _agent_step() -> dict:
    return next(step for step in _steps() if "the-pr-agent/pr-agent" in step.get("uses", ""))


def test_the_workflow_is_manual_comment_only():
    document = _workflow()
    assert document["name"] == "CI: AI review"
    triggers = _triggers(document)
    assert list(triggers) == ["issue_comment"]
    assert triggers["issue_comment"]["types"] == ["created"]


def test_only_maintainers_can_request_a_review_on_an_open_pull_request():
    condition = _condition()
    assert "github.event.issue.pull_request" in condition
    assert "github.event.issue.state == 'open'" in condition
    assert "github.event.comment.body == '/review'" in condition
    assert "startsWith(github.event.comment.body, '/review ')" in condition
    assert "startsWith(github.event.comment.body, '/review')" not in condition
    for association in ("OWNER", "MEMBER", "COLLABORATOR"):
        assert association in condition


def test_the_review_runs_only_on_release_branches():
    gate = next(step for step in _steps() if step.get("id") == "release")
    script = gate["run"]
    assert "gh api" in script
    assert "pulls/$PR" in script
    assert "--jq .head.ref" in script
    assert "release/*)" in script
    assert _agent_step()["if"] == "steps.release.outputs.run == 'true'"


def test_the_job_has_the_minimum_permissions_and_a_pinned_action():
    document = _workflow()
    assert document["permissions"] == {"contents": "read"}
    job = document["jobs"]["review"]
    assert job["permissions"] == {
        "contents": "read",
        "issues": "write",
        "pull-requests": "write",
    }
    uses = _agent_step()["uses"]
    assert uses.startswith("the-pr-agent/pr-agent@")
    pinned = uses.split("@", 1)[1].split(" ", 1)[0]
    assert len(pinned) == 40 and all(char in "0123456789abcdef" for char in pinned)


def test_the_model_and_fallback_have_one_answer():
    config = _config()["config"]
    env = _agent_step()["env"]
    assert config["model"] == env["CONFIG__MODEL"]
    assert config["fallback_models"] == []
    assert env["CONFIG__FALLBACK_MODELS"] == "[]"


def test_the_reviewer_is_told_the_release_invariants():
    instructions = _config()["pr_reviewer"]["extra_instructions"]
    for phrase in (
        "AGENTS.md",
        ".github/copilot-instructions.md",
        "release/* pull requests",
        "Documentation block",
        "byte for byte",
        "latest issue comments",
        "never suggest editing site/versioned_docs",
    ):
        assert phrase in instructions


def test_generated_reference_pages_are_skipped_but_source_docs_are_not():
    globs = _config()["ignore"]["glob"]
    for generated in (
        "**/reference/control-api.md",
        "**/reference/compatibility.md",
        "**/reference/s3-coverage.md",
    ):
        assert generated in globs
    assert "site/docs/**" not in globs
    assert "**/reference/limits.md" not in globs


def test_contributing_documents_release_only_review_and_zizmor_allows_the_trigger():
    contributing = (ROOT / ".github" / "CONTRIBUTING.md").read_text(encoding="utf-8")
    assert "/issues" in contributing
    assert "`/review` on a release pull request" in contributing
    assert "only for `release/*` branches" in contributing
    zizmor = (ROOT / ".github" / "zizmor.yml").read_text(encoding="utf-8")
    assert "ai-review.yml" in zizmor
