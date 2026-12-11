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


def test_a_pull_request_build_cannot_take_a_main_run_s_place():
    """One group for both events queues the deploy behind a build that then replaces it."""
    offenders = []
    for path in sorted(WORKFLOWS.glob("*.yml")):
        document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        trigger = triggers(document)
        if not main_branch_push(trigger) or "pull_request" not in trigger:
            continue
        concurrency = document.get("concurrency") or {}
        group = str(concurrency.get("group", "")) if isinstance(concurrency, dict) else ""
        # The ref or the event has to reach the group; a constant one is shared by both.
        distinguishing = ("github.ref", "github.event_name", "github.event.pull_request")
        if not any(token in group for token in distinguishing):
            offenders.append(f"{path.name}: group {group!r}")
    assert offenders == [], f"a pull request shares a concurrency group with main: {offenders}"
