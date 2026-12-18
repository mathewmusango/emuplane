"""An issue form's area adds the matching module label once."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "release"))

import issue_area  # noqa: E402

FORM = """### Affected area

Control plane, gateway and API

### What happened

boom
"""


def test_the_area_maps_to_the_module_label():
    payload = {"issue": {"number": 1, "body": FORM, "labels": [{"name": "bug"}]}}
    assert issue_area.labels_for(payload) == ["module:control"]


def test_an_unknown_area_adds_nothing():
    payload = {
        "issue": {"number": 2, "body": "### Affected area\n\nOther or not sure\n", "labels": []}
    }
    assert issue_area.labels_for(payload) == []


def test_an_existing_module_label_is_not_repeated():
    payload = {
        "issue": {"number": 3, "body": FORM, "labels": [{"name": "module:control"}]}
    }
    assert issue_area.labels_for(payload) == []


def test_apply_adds_the_label_with_gh():
    calls = []

    class Result:
        returncode = 0

    def runner(command):
        calls.append(command)
        return Result()

    payload = {"issue": {"number": 4, "body": FORM, "labels": []}}
    assert issue_area.apply(payload, "mathewmusango/emuplane", runner=runner) == 0
    assert calls == [
        [
            "gh",
            "issue",
            "edit",
            "4",
            "--repo",
            "mathewmusango/emuplane",
            "--add-label",
            "module:control",
        ]
    ]
