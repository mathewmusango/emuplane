"""A coverage row that can never be a console action must not read as pending work."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "coverage"))

import coverage_engine as engine  # noqa: E402

STS_PAGE = ROOT / "site" / "docs" / "reference" / "sts-coverage.md"
CEILING = json.loads((ROOT / "compatibility.json").read_text(encoding="utf-8"))["ceiling"]


def _source_version() -> str:
    project = engine.README.parent / "pyproject.toml"
    if not project.is_file():
        return ""
    found = re.search(
        r'^version = "([^"]+)"', project.read_text(encoding="utf-8"), re.MULTILINE
    )
    return found.group(1) if found else ""


def _ceiling_only() -> None:
    """The pages document the ceiling; an older source has fewer advertised operations."""
    version = _source_version()
    if version != CEILING:
        pytest.skip(
            f"the coverage pages document {CEILING}; this emulator is {version or 'unknown'}"
        )


def test_extra_actions_are_counted_outside_the_advertised_total(monkeypatch):
    """An unadvertised action has its own row and does not break the operation math."""
    monkeypatch.setattr(engine, "upstream_operations", lambda service: ["GetThing"])
    monkeypatch.setattr(engine, "console_actions", lambda service: {"get-thing": "Get", "get-extra": "Extra"})
    spec = {
        "service": "STS",
        "title": "STS coverage",
        "page": "p.md",
        "gui": {"GetThing": "Page › Things"},
        "action_operations": {"get-thing": ["GetThing"], "get-extra": ["GetExtra"]},
        "extra_actions": ["get-extra"],
        "extra_operations": [
            {"name": "GetExtra", "action": "get-extra", "gui": "Page › Extra", "test": "tests/x.py"}
        ],
    }
    text = engine.render(spec)
    assert "Console actions (`/api/exec`, the create page): **1** (plus `get-extra`)" in text
    assert "Implemented beyond the advertised row" in text
    assert "| `GetExtra` | get-extra | Page › Extra | tests/x.py |" in text
    assert engine.journey(spec)["gui"]["covered"] == 1


def test_the_single_table_honours_not_console(monkeypatch):
    """A service with no hand-written groups renders one table, which used to ignore the map."""
    monkeypatch.setattr(
        engine, "upstream_operations", lambda service: ["GetCallerIdentity"]
    )
    spec = {
        "service": "STS",
        "title": "STS coverage",
        "page": "site/docs/reference/sts-coverage.md",
        "group": "Core",
        "not_console": {"GetCallerIdentity": "not a console action (test)"},
    }
    table = engine.published(engine.render(spec))
    assert "not a console action (test)" in table
    assert "not yet" not in table


def test_the_published_sts_page_reads_as_out_of_scope():
    page = STS_PAGE.read_text(encoding="utf-8")
    assert "not yet" not in page
    assert page.count("not a console action (") == 5
    assert "Operations that are not console actions: **5**" in page


def test_the_journey_counts_gui_and_cli_as_handled(monkeypatch):
    """GUI and CLI have their own status; not_console is CLI, not console work."""
    monkeypatch.setattr(
        engine,
        "upstream_operations",
        lambda service: ["ListThings", "GetThing", "DeleteThing"],
    )
    base = {"service": "STS", "title": "STS coverage", "page": "p.md"}
    complete = {
        **base,
        "gui": {"ListThings": "Page › Things", "GetThing": "Page › Get"},
        "action_operations": {"get-thing": ["GetThing"], "list-things": ["ListThings"]},
        "not_console": {"DeleteThing": "not a console action"},
    }
    state = engine.journey(complete)
    assert state["gui"]["key"] == "complete"
    assert state["cli"]["key"] == "complete"

    partial = {**base, "gui": {"ListThings": "Page › Things"}}
    state = engine.journey(partial)
    assert (state["gui"]["key"], state["gui"]["covered"]) == ("progress", 1)
    assert (state["cli"]["key"], state["cli"]["covered"]) == ("progress", 1)

    assert engine.journey(base)["gui"]["key"] == "none"



def test_pending_gui_counts_as_a_gui_gap_but_stays_cli_covered(monkeypatch):
    """A GUI action the console has not built yet is uncovered on GUI, not "not console"."""
    monkeypatch.setattr(
        engine,
        "upstream_operations",
        lambda service: ["ListThings", "GetThing", "CreateThing"],
    )
    spec = {
        "service": "STS",
        "title": "STS coverage",
        "page": "p.md",
        "gui": {"ListThings": "Page › Things", "GetThing": "Page › Get"},
        "action_operations": {"get-thing": ["GetThing"], "list-things": ["ListThings"]},
        "pending_gui": {"CreateThing": "not covered yet"},
    }
    state = engine.journey(spec)
    assert (state["gui"]["key"], state["gui"]["covered"], state["gui"]["total"]) == (
        "progress",
        2,
        3,
    )
    assert state["cli"]["key"] == "complete"
    text = engine.render(spec)
    assert "Operations that are not console actions: **0**" in text
    assert "Operations pending a console action: **1**" in text
    assert "not covered yet" in text

def test_gui_cannot_be_green_while_cli_is_yellow(monkeypatch):
    """Every GUI action is a CLI operation, so a green GUI implies a green CLI."""
    monkeypatch.setattr(
        engine,
        "upstream_operations",
        lambda service: ["ListThings", "GetThing"],
    )
    spec = {
        "service": "STS",
        "title": "STS coverage",
        "page": "p.md",
        "gui": {"ListThings": "Page › Things", "GetThing": "Page › Get"},
    }
    state = engine.journey(spec)
    assert state["gui"]["key"] == "complete"
    assert state["cli"]["key"] == "complete"


def test_the_map_counts_every_group_it_lists():
    """One row per group on the map, and the totals above it agree with the service pages."""
    _ceiling_only()
    rows = engine.index_rows()
    text = engine.render_index()
    assert f"**{len(rows)} services**" in text
    for group in {row["group"] for row in rows}:
        members = engine.group_rows(group)
        assert f"| [{group}]({engine.GROUP_SLUGS[group]}/index.md) | {len(members)} " in text
    # The map links a group, never a service, so a new ledger cannot make it grow by a line.
    assert text.count("| [") == len({row["group"] for row in rows})


def test_every_group_has_a_page_that_matches_its_services():
    """A group page exists even when empty, and its table is the group's services."""
    _ceiling_only()
    for group, path, expected in engine.group_pages():
        assert path.is_file(), path
        assert engine.index_block(path) == expected
        if expected.startswith("|"):
            assert expected.count("| [") == len(engine.group_rows(group)), group


def test_every_page_points_back_at_the_map():
    """The map is the navigation; a growing sidebar per service is what this replaced."""
    _ceiling_only()
    assert not (ROOT / "site" / "sidebars.coverage.json").exists()
    for row in engine.index_rows():
        page = ROOT / "site" / "docs" / "reference" / row["page"]
        block = engine.block(page.read_text(encoding="utf-8"))
        assert block.startswith(engine.INDEX_LINK.strip()), row["page"]
