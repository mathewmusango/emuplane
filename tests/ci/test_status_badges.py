"""The README's per-version badges are generated into the docs site, not a badge branch."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "checks"))

import badges  # noqa: E402

README = ROOT / "README.md"
DOCS = ROOT / ".github" / "workflows" / "docs.yml"
COMPAT = ROOT / "compatibility.json"


def test_axes_are_the_sources_the_build_reads():
    axes = badges.axes()
    assert axes["python"] == ["3.13", "3.14", "3.15"]
    assert axes["mini-stack"] == [
        str(version) for version in json.loads(COMPAT.read_text(encoding="utf-8"))["versions"]
    ]


def emulator_versions() -> list[str]:
    return [
        str(version)
        for version in json.loads(COMPAT.read_text(encoding="utf-8"))["versions"]
    ]


def test_job_names_match_the_workflows():
    assert badges.job_name("python", "3.13") == "python (3.13)"
    assert badges.job_name("mini-stack", emulator_versions()[-1]) == (
        f"compatibility (v{emulator_versions()[-1]})"
    )


def test_each_version_keeps_its_own_state():
    versions = emulator_versions()
    jobs = [
        {"name": "python (3.13)", "conclusion": "success"},
        {"name": "python (3.14)", "conclusion": "failure"},
        {"name": "python (3.15)", "conclusion": "success"},
        {"name": f"compatibility (v{versions[-1]})", "conclusion": "success"},
    ]
    found = badges.states(jobs)
    assert found["python"]["3.14"] == "failure"
    assert found["python"]["3.15"] == "success"
    assert found["mini-stack"][versions[-1]] == "success"
    assert found["mini-stack"][versions[0]] == "unknown"


def test_the_svg_has_one_segment_per_version_newest_first_and_no_passing_word():
    jobs = [
        {"name": "python (3.13)", "conclusion": "success"},
        {"name": "python (3.14)", "conclusion": "failure"},
        {"name": "python (3.15)", "conclusion": "success"},
    ]
    svg = badges.render(jobs)["python.svg"]
    assert svg.index("3.15") < svg.index("3.14") < svg.index("3.13")
    assert badges.PASSING in svg and badges.FAILING in svg
    assert "passing" not in svg.lower()

    emulator = badges.render(jobs)["mini-stack.svg"]
    versions = [str(version) for version in json.loads(COMPAT.read_text(encoding="utf-8"))["versions"]]
    order = [emulator.index(version) for version in reversed(versions)]
    assert order == sorted(order)


def test_the_badge_reads_the_last_completed_run_only():
    """The docs build runs beside the tests, so an in-flight run is not a result."""
    calls: list[list[str]] = []

    def fake_gh(*args: str) -> str:
        calls.append(list(args))
        if "runs?" in args[1]:
            return json.dumps({"workflow_runs": [{"id": 7}]})
        return json.dumps({"jobs": []})

    original = badges.gh
    badges.gh = fake_gh
    try:
        assert badges.latest_jobs("tests.yml") == []
    finally:
        badges.gh = original
    assert "status=completed" in calls[0][1]
    assert "branch=main" in calls[0][1]


def test_a_job_without_a_conclusion_is_unknown_not_pending():
    jobs = [{"name": "python (3.13)", "status": "in_progress", "conclusion": None}]
    assert badges.states(jobs)["python"]["3.13"] == "unknown"
    assert badges.PENDING not in badges.render(jobs)["python.svg"]


def test_the_readme_points_at_the_docs_badges_and_the_workflow_publishes_them():
    readme = README.read_text(encoding="utf-8")
    assert "https://mathewmusango.github.io/emuplane/badges/python.svg" in readme
    assert "https://mathewmusango.github.io/emuplane/badges/mini-stack.svg" in readme
    assert "ci/badges" not in readme
    assert "raw.githubusercontent.com" not in readme
    docs = DOCS.read_text(encoding="utf-8")
    assert "scripts/checks/badges.py" in docs
    assert "workflow_call:" in docs
    assert "workflow_run:" in docs
    assert 'workflows: ["CI: Compatibility"]' in docs
    # The badge reads this workflow's own runs, so a push to main must produce one.
    assert "branches: [main]" in docs
    assert "docs.yml?label=Docs" in readme and "branch=main" in readme
    caller = (ROOT / ".github" / "workflows" / "compatibility.yml").read_text(encoding="utf-8")
    assert "./.github/workflows/docs.yml" not in caller
    # A reusable call creates no run of its own, so neither the suite nor the sweep calls it.
    tests_workflow = (ROOT / ".github" / "workflows" / "tests.yml").read_text(encoding="utf-8")
    assert "./.github/workflows/docs.yml" not in tests_workflow
