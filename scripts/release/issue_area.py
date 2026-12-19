#!/usr/bin/env python3
"""Add the module label matching the area selected in an issue form.

    python3 scripts/release/issue_area.py                  # print the labels
    GH_TOKEN=... python3 scripts/release/issue_area.py --apply
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
from pathlib import Path

HEADING = "Affected area"
AREAS = {
    "Control plane, gateway and API": ("module:control",),
    "Console and UI": ("module:console",),
    "S3 buckets and objects": ("module:s3",),
    "S3 Files": ("module:s3-files",),
    "IAM identities and policies": ("module:iam",),
    "Accounts and regions": ("module:account",),
    "Docs and coverage": ("module:docs",),
    "CI, charts and deployment": ("module:ci",),
}


def selected_area(body: str) -> str:
    """The first non-empty line under the form's Affected area heading."""
    lines = (body or "").splitlines()
    wanted = f"### {HEADING}".casefold()
    for index, line in enumerate(lines):
        if line.strip().casefold() != wanted:
            continue
        for following in lines[index + 1 :]:
            value = following.strip()
            if value:
                return value
        break
    return ""


def labels_for(payload: dict) -> list[str]:
    """The module label for the selected area, unless the issue already has it."""
    issue = payload.get("issue") or {}
    area = selected_area(str(issue.get("body") or "")).casefold()
    wanted = next(
        (labels for option, labels in AREAS.items() if option.casefold() == area),
        (),
    )
    held = {
        str(label.get("name", "")).casefold()
        for label in issue.get("labels") or []
        if isinstance(label, dict)
    }
    return [label for label in wanted if label.casefold() not in held]


def apply(payload: dict, repo: str, runner=subprocess.run) -> int:
    issue = payload.get("issue") or {}
    number = issue.get("number")
    labels = labels_for(payload)
    if not number or not labels:
        return 0
    command = [
        "gh",
        "issue",
        "edit",
        str(number),
        "--repo",
        repo,
        "--add-label",
        ",".join(labels),
    ]
    return runner(command).returncode


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--event", default=os.environ.get("GITHUB_EVENT_PATH", ""))
    args = parser.parse_args(argv)
    if not args.event:
        raise SystemExit("no event payload: pass --event or set GITHUB_EVENT_PATH")
    payload = json.loads(Path(args.event).read_text(encoding="utf-8"))
    labels = labels_for(payload)
    if not labels:
        print("no area label to add")
        return 0
    if not args.apply:
        print(" ".join(labels))
        return 0
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    if not repo:
        raise SystemExit("GITHUB_REPOSITORY is not set")
    return apply(payload, repo)


if __name__ == "__main__":
    raise SystemExit(main())
