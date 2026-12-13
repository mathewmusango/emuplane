#!/usr/bin/env python3
"""Plan the empty SARIF uploads that close a deleted file's code-scanning alerts.

GitHub marks an alert fixed only when a later analysis for the *same category*
stops reporting it. A third-party scan that uploads one category per file stops
uploading a deleted file's category, so those alerts stay open forever. This
plans one empty-result upload per orphaned category; the workflow does the upload.

An alert is orphaned when its path is absent from the worktree but present in the
repository's history: the file was deleted, not generated. A path that was never
committed (a rendered artifact such as ``rendered.yaml``) is left alone, and a
category is reconciled only when *every* open alert in it is orphaned, so a live
finding is never closed. A category retired from its workflow (the old Kubesec
``all-in-one`` matrix entry) is reconciled explicitly, and a test fails if the
workflow starts producing it again. CodeQL is skipped: it re-analyses the whole tree each run
and already closes a deleted file's alert on the next scan.

    GH_TOKEN=... python3 scripts/checks/reconcile_code_scanning.py --json
    GH_TOKEN=... python3 scripts/checks/reconcile_code_scanning.py --github-output "$GITHUB_OUTPUT"
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SELF_RECONCILING = frozenset({"CodeQL"})
RETIRED_CATEGORIES = {"kubesec-all-in-one": "Kubesec"}


def candidates(raw: str) -> Iterator[str]:
    """Repository-relative paths to try, longest first.

    An upload records an absolute path (the old Kubesec scan wrote
    ``/workspace/kubernetes/...``), so the checkout prefix has to be dropped
    before the path can be matched against the tree.
    """
    parts = [part for part in raw.split("/") if part and part not in (".", "..")]
    for index in range(len(parts)):
        yield "/".join(parts[index:])


def resolve(
    raw: str,
    exists: Callable[[str], bool],
    ever_existed: Callable[[str], bool],
) -> tuple[str, bool] | None:
    """The first candidate with a signal, and whether it is present now.

    ``None`` means no candidate was ever committed: a generated artifact, which
    says nothing about a deletion.
    """
    for candidate in candidates(raw):
        if exists(candidate):
            return candidate, True
        if ever_existed(candidate):
            return candidate, False
    return None


def plan(
    alerts: list[dict[str, Any]],
    exists: Callable[[str], bool],
    ever_existed: Callable[[str], bool],
) -> tuple[dict[str, str], list[str]]:
    """Return ``({category: tool}, mixed_categories)``.

    ``mixed_categories`` carry both an orphaned and a live alert, so closing them
    would hide a real finding; they are reported, never reconciled.
    """
    by_category: dict[str, dict[str, Any]] = {}
    for alert in alerts:
        if alert.get("state") != "open":
            continue
        instance = alert.get("most_recent_instance") or {}
        tool = (alert.get("tool") or {}).get("name") or ""
        category = instance.get("category") or ""
        path = (instance.get("location") or {}).get("path")
        if not path or not category or tool in SELF_RECONCILING:
            continue
        resolved = resolve(path, exists, ever_existed)
        if resolved is None:
            continue
        entry = by_category.setdefault(category, {"tool": tool, "orphaned": []})
        entry["orphaned"].append(not resolved[1])

    reconcile: dict[str, str] = {}
    mixed: list[str] = []
    for category, entry in by_category.items():
        states = entry["orphaned"]
        if states and all(states):
            reconcile[category] = entry["tool"]
        elif any(states):
            mixed.append(category)
    return reconcile, mixed


def include_retired(reconcile: dict[str, str]) -> dict[str, str]:
    """Add the categories no workflow produces any more; a live plan wins a clash."""
    return {**RETIRED_CATEGORIES, **reconcile}


class GitIndex:
    """Answer the two questions the plan asks, caching per path."""

    def __init__(self, root: Path = ROOT) -> None:
        self.root = root
        self._exists: dict[str, bool] = {}
        self._history: dict[str, bool] = {}

    def exists(self, path: str) -> bool:
        if path not in self._exists:
            self._exists[path] = (self.root / path).exists()
        return self._exists[path]

    def ever_existed(self, path: str) -> bool:
        if path not in self._history:
            result = subprocess.run(
                ["git", "-C", str(self.root), "log", "--format=%h", "-1", "--", path],
                capture_output=True,
                text=True,
            )
            self._history[path] = result.returncode == 0 and bool(result.stdout.strip())
        return self._history[path]


def load_alerts(repo: str) -> list[dict[str, Any]]:
    """Every open alert on the default branch, from the code-scanning API.

    `gh` resolves its own credential: `GH_TOKEN` in the workflow step, the keyring
    for a local run.
    """
    result = subprocess.run(
        [
            "gh",
            "api",
            "--paginate",
            "--slurp",
            f"repos/{repo}/code-scanning/alerts?state=open&per_page=100",
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise SystemExit(f"gh api failed: {result.stderr.strip()}")
    pages = json.loads(result.stdout or "[]")
    return [alert for page in pages for alert in page]


def matrix(reconcile: dict[str, str]) -> list[dict[str, str]]:
    """A value for `strategy.matrix.include`; a sentinel keeps an empty matrix legal."""
    if not reconcile:
        return [{"category": "__none__", "tool": "Kubesec"}]
    return [
        {"category": category, "tool": tool}
        for category, tool in sorted(reconcile.items())
    ]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""))
    parser.add_argument("--github-output", type=Path, default=None)
    parser.add_argument("--json", action="store_true", help="print the plan as JSON")
    args = parser.parse_args(argv)
    if not args.repo:
        parser.error("--repo or GITHUB_REPOSITORY is required")

    index = GitIndex()
    alerts = load_alerts(args.repo)
    planned, mixed = plan(alerts, index.exists, index.ever_existed)
    reconcile = include_retired(planned)

    if args.json:
        print(json.dumps({"reconcile": reconcile, "mixed": mixed}, indent=2))
    for category, tool in sorted(reconcile.items()):
        if category not in planned:
            print(f"reconcile {tool} category {category} (retired)")
            continue
        dropped = sum(
            1
            for alert in alerts
            if (alert.get("most_recent_instance") or {}).get("category") == category
        )
        print(f"reconcile {tool} category {category} ({dropped} alert(s))")
    for category in sorted(mixed):
        print(f"skip {category}: it still holds a live alert", file=sys.stderr)
    if not reconcile:
        print("nothing to reconcile")

    if args.github_output is not None:
        with args.github_output.open("a", encoding="utf-8") as output:
            output.write(f"matrix={json.dumps(matrix(reconcile))}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
