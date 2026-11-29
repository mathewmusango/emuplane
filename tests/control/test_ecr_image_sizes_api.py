"""`/api/ecr/image-sizes`: the console's one read of a repository's image sizes."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "control"))

from conftest import ACCOUNT, api  # noqa: E402


def test_a_repository_is_required(console):
    code, answer = api(
        console, "POST", "/api/ecr/image-sizes", {"account": ACCOUNT, "region": "us-east-1"}
    )
    assert code == 400, answer
    assert "repository" in answer["error"]


def test_an_unknown_account_is_refused(console):
    code, answer = api(
        console,
        "POST",
        "/api/ecr/image-sizes",
        {"account": "999999999999", "region": "us-east-1", "repository": "team/api"},
    )
    assert code == 404, answer
    assert answer["error"] == "unknown account"


def test_a_region_the_account_has_not_enabled_is_refused(console):
    code, answer = api(
        console,
        "POST",
        "/api/ecr/image-sizes",
        {"account": ACCOUNT, "region": "ap-south-1", "repository": "team/api"},
    )
    assert code == 403, answer
    assert "not enabled" in answer["error"]


def test_a_repository_with_no_images_answers_an_empty_map(console):
    code, answer = api(
        console,
        "POST",
        "/api/ecr/image-sizes",
        {"account": ACCOUNT, "region": "us-east-1", "repository": "no-such-repository"},
    )
    assert code == 200, answer
    assert answer["sizes"] == {}
    assert answer["account"] == ACCOUNT
    assert answer["region"] == "us-east-1"
    assert answer["repository"] == "no-such-repository"
    # Off unless the deployment switches it on, so a push shows its size at once.
    assert answer["cache_seconds"] == 0
