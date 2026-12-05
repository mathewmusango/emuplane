"""The Python and web suites fail below their coverage floors."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
TESTS = ROOT / ".github" / "workflows" / "tests.yml"
LOCK = ROOT / "tests" / "requirements-coverage.txt"
PACKAGE = ROOT / "web" / "package.json"
VITE = ROOT / "web" / "vite.config.js"


def test_python_coverage_is_a_gate():
    text = TESTS.read_text(encoding="utf-8")
    assert "tests/requirements-coverage.txt" in text
    assert "--cov=control" in text
    assert "--cov=scripts" in text
    assert "--cov-fail-under=65" in text
    assert "coverage==" in LOCK.read_text(encoding="utf-8")


def test_web_coverage_is_a_gate():
    scripts = json.loads(PACKAGE.read_text(encoding="utf-8"))["scripts"]
    assert "coverage" in scripts["test"]
    assert "thresholds" in VITE.read_text(encoding="utf-8")
