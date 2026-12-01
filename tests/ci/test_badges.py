"""The two README badges: one image per axis, each version in its own colour."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "checks"))

import badges  # noqa: E402


def matrix() -> list[str]:
    text = (ROOT / ".github" / "workflows" / "tests.yml").read_text(encoding="utf-8")
    return re.findall(r"\d+\.\d+", re.search(r"python-version:\s*\[([^\]]*)\]", text).group(1))


def window() -> list[str]:
    data = json.loads((ROOT / "compatibility.json").read_text(encoding="utf-8"))
    return [str(version) for version in data["versions"]]


def test_each_version_is_coloured_by_its_own_job():
    jobs = [
        {"name": "python (3.13)", "conclusion": "success"},
        {"name": "python (3.14)", "conclusion": "failure"},
        {"name": "compatibility (v1.5.41)", "conclusion": "failure"},
        {"name": "compatibility (v1.5.42)", "conclusion": "success"},
    ]
    rendered = badges.render(jobs)
    assert rendered["python.svg"].count(badges.PASSING) == 1
    assert rendered["python.svg"].count(badges.FAILING) == 1
    assert rendered["mini-stack.svg"].count(badges.FAILING) == 1
    assert rendered["mini-stack.svg"].count(badges.PASSING) == 1


def test_a_version_without_a_job_is_grey_and_still_named():
    rendered = badges.render([])
    for name, versions in (("python.svg", matrix()), ("mini-stack.svg", window())):
        svg = rendered[name]
        assert svg.count(badges.UNKNOWN) == len(versions)
        for version in versions:
            assert f">{version}<" in svg


def test_the_badges_cover_the_matrix_and_the_window():
    rendered = badges.render([])
    for version in matrix():
        assert f">{version}<" in rendered["python.svg"]
    for version in window():
        assert f">{version}<" in rendered["mini-stack.svg"]
    # The label is the axis; the versions are the message.
    assert ">python<" in rendered["python.svg"]
    assert ">ministack<" in rendered["mini-stack.svg"]


def test_versions_are_separated_inside_the_badge():
    rendered = badges.render([])
    for name, versions in (("python.svg", matrix()), ("mini-stack.svg", window())):
        # One divider between each pair of versions, and none after the label.
        assert rendered[name].count('class="divider"') == len(versions) - 1


def test_the_badges_lead_with_the_newest_version():
    rendered = badges.render([])
    for name, versions in (("python.svg", matrix()), ("mini-stack.svg", window())):
        positions = [rendered[name].index(f">{version}<") for version in versions]
        assert positions == sorted(positions, reverse=True), f"{name} lists oldest first"


def test_the_readme_embeds_the_generated_badges():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    for name in ("python.svg", "mini-stack.svg"):
        assert f"ci/badges/{name}" in readme
    assert "github/check-runs" not in readme, "one badge per axis, not one per version"


def test_a_version_this_run_did_not_test_keeps_its_last_state():
    previous = {
        "python": {"3.13": "success"},
        "mini-stack": {"1.5.41": "success", "1.5.42": "success"},
    }
    rendered = badges.render([{"name": "python (3.14)", "conclusion": "failure"}], previous)
    python = rendered["python.svg"]
    assert python.count(badges.PASSING) == 1  # 3.13, carried forward
    assert python.count(badges.FAILING) == 1  # 3.14, this run
    assert python.count(badges.UNKNOWN) == 1  # 3.15, never seen
    emulator = rendered["mini-stack.svg"]
    assert emulator.count(badges.PASSING) == 2
    assert emulator.count(badges.UNKNOWN) == len(window()) - 2


def test_the_state_is_what_the_next_run_reads():
    previous = {"python": {"3.13": "success"}}
    jobs = [{"name": "python (3.14)", "conclusion": "failure"}]
    assert badges.states(jobs, previous) == {
        "python": {"3.13": "success", "3.14": "failure", "3.15": "unknown"},
        "mini-stack": {version: "unknown" for version in window()},
    }


def test_the_workflow_publishes_the_badges():
    text = (ROOT / ".github" / "workflows" / "badges.yml").read_text(encoding="utf-8")
    assert "scripts/checks/badges.py" in text
    assert "ci/badges" in text
    assert "--state" in text
    # A push proves only the bookends, so the nightly has to repaint the middle.
    assert '"CI: Tests"' in text and '"Compatibility: window"' in text
