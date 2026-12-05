"""A push to main must finish: only a superseded pull request is cancelled."""

from __future__ import annotations

from pathlib import Path

import yaml

WORKFLOWS = Path(__file__).resolve().parent.parent.parent / ".github" / "workflows"


def triggers(document: dict) -> dict:
    """The workflow's `on:` block; PyYAML reads the key as the boolean True."""
    found = document.get("on", document.get(True))
    return found if isinstance(found, dict) else {}


def main_branch_push(trigger: dict) -> bool:
    """Whether this push trigger can fire for a commit on main."""
    push = trigger.get("push")
    if not isinstance(push, dict):
        return False
    if "tags" in push and "branches" not in push:
        return False
    branches = push.get("branches") or []
    return not branches or "main" in branches


def test_a_push_to_main_is_never_cancelled():
    offenders = []
    for path in sorted(WORKFLOWS.glob("*.yml")):
        document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        if not main_branch_push(triggers(document)):
            continue
        concurrency = document.get("concurrency") or {}
        if (
            isinstance(concurrency, dict)
            and concurrency.get("cancel-in-progress") is True
        ):
            offenders.append(path.name)
    assert offenders == []
