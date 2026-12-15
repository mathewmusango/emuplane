#!/usr/bin/env python3
"""Audit open issues for stale, done, duplicate and unhygienic entries.

Run by the `/issues` comment workflow, or locally:

    GH_TOKEN=... python3 scripts/release/audit_issues.py --repo owner/name
    GH_TOKEN=... python3 scripts/release/audit_issues.py --repo owner/name --comment-on 123

An issue is stale after 60 days without activity (or already labelled stale),
unless it is pinned or security. It is possibly done when a merged pull request
names it with a closing keyword. Duplicate candidates come from explicit
"duplicate of #N" references or near-identical titles. Metadata gaps are a missing
changelog label or no assignee.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from collections.abc import Iterable
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import triage  # noqa: E402

STALE_DAYS = 60
STALE_EXEMPT_LABELS = {"pinned", "security"}
DUPLICATE_REFERENCE = re.compile(
    r"(?i)\b(?:duplicates?\s+of|dupes?\s+of|same\s+as|supersedes?)\s*#(\d+)"
)
STOP_WORDS = {
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "by",
    "for",
    "from",
    "in",
    "is",
    "it",
    "of",
    "on",
    "or",
    "that",
    "the",
    "this",
    "to",
    "with",
}
SIMILARITY_THRESHOLD = 0.6


def labels_of(issue: dict) -> set[str]:
    found = set()
    for label in issue.get("labels") or []:
        name = label.get("name") if isinstance(label, dict) else label
        if name:
            found.add(str(name).strip().lower())
    return found


def assignees_of(issue: dict) -> list[str]:
    found = []
    for person in issue.get("assignees") or []:
        login = person.get("login") if isinstance(person, dict) else person
        if login:
            found.append(str(login))
    return found


def parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def tokens(title: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", (title or "").lower())
    return {word for word in words if word not in STOP_WORDS and len(word) > 1}


def title_similarity(left: str, right: str) -> float:
    first, second = tokens(left), tokens(right)
    if len(first) < 2 or len(second) < 2:
        return 0.0
    union = first | second
    if not union:
        return 0.0
    return len(first & second) / len(union)


def audit(
    issues: list[dict],
    pulls: list[dict],
    config: dict,
    now: datetime | None = None,
) -> dict:
    now = now or datetime.now(timezone.utc)
    open_by_number = {
        int(issue["number"]): issue for issue in issues if "number" in issue
    }

    # Stale: older than the window, or already marked stale, with the standing exemptions.
    stale = []
    for number, issue in sorted(open_by_number.items()):
        names = labels_of(issue)
        if names & STALE_EXEMPT_LABELS:
            continue
        updated = parse_time(issue.get("updatedAt") or issue.get("updated_at"))
        days = int((now - updated).total_seconds() // 86400) if updated else 0
        if "stale" in names or days >= STALE_DAYS:
            stale.append(
                {
                    "number": number,
                    "title": issue.get("title", ""),
                    "url": issue.get("url", ""),
                    "days": max(days, 0),
                    "labelled": "stale" in names,
                }
            )

    # Possibly done: an open issue that a merged pull request says it closes.
    done_map: dict[int, list[dict]] = {}
    for pull in pulls:
        for number in triage.closed_issues(
            pull.get("title") or "", pull.get("body") or ""
        ):
            if number in open_by_number:
                done_map.setdefault(number, []).append(pull)
    done = [
        {
            "number": number,
            "title": open_by_number[number].get("title", ""),
            "url": open_by_number[number].get("url", ""),
            "pulls": pulls_for,
        }
        for number, pulls_for in sorted(done_map.items())
    ]

    # Duplicate candidates: explicit "duplicate of #N" references and similar titles.
    duplicate_pairs: dict[tuple[int, int], dict] = {}
    for number, issue in sorted(open_by_number.items()):
        text = f"{issue.get('title') or ''}\n{issue.get('body') or ''}"
        for match in DUPLICATE_REFERENCE.finditer(text):
            other = int(match.group(1))
            if other == number or other not in open_by_number:
                continue
            pair = tuple(sorted((number, other)))
            entry = duplicate_pairs.setdefault(
                pair,
                {
                    "a": pair[0],
                    "b": pair[1],
                    "a_title": open_by_number[pair[0]].get("title", ""),
                    "b_title": open_by_number[pair[1]].get("title", ""),
                    "reason": "explicit duplicate reference",
                    "score": 1.0,
                },
            )
            entry["reason"] = "explicit duplicate reference"

    numbers = sorted(open_by_number)
    for index, left in enumerate(numbers):
        for right in numbers[index + 1 :]:
            if (left, right) in duplicate_pairs:
                continue
            score = title_similarity(
                open_by_number[left].get("title", ""),
                open_by_number[right].get("title", ""),
            )
            if score >= SIMILARITY_THRESHOLD:
                duplicate_pairs[(left, right)] = {
                    "a": left,
                    "b": right,
                    "a_title": open_by_number[left].get("title", ""),
                    "b_title": open_by_number[right].get("title", ""),
                    "reason": "similar titles",
                    "score": round(score, 2),
                }
    duplicates = sorted(
        duplicate_pairs.values(), key=lambda item: (-item["score"], item["a"], item["b"])
    )

    # Metadata gaps: missing changelog label or no assignee.
    metadata = []
    for number, issue in sorted(open_by_number.items()):
        names = labels_of(issue)
        problems = []
        if not triage.labelled(names, config):
            problems.append("no changelog label")
        if not assignees_of(issue):
            problems.append("unassigned")
        if problems:
            metadata.append(
                {
                    "number": number,
                    "title": issue.get("title", ""),
                    "url": issue.get("url", ""),
                    "problems": problems,
                }
            )

    return {
        "open": len(open_by_number),
        "stale": stale,
        "done": done,
        "duplicates": duplicates,
        "metadata": metadata,
    }


def _issue_ref(item: dict) -> str:
    url = item.get("url") or ""
    label = f"#{item['number']}"
    return f"[{label}]({url})" if url else label


def render(result: dict) -> str:
    lines = [
        "<!-- issues-audit -->",
        "## Issues audit",
        "",
        f"- Open issues: **{result['open']}**",
        f"- Stale: **{len(result['stale'])}**",
        f"- Possibly done: **{len(result['done'])}**",
        f"- Duplicate candidates: **{len(result['duplicates'])}**",
        f"- Missing metadata: **{len(result['metadata'])}**",
        "",
        "### Possibly done",
    ]
    if result["done"]:
        for item in result["done"]:
            pulls = ", ".join(
                f"[#{pull.get('number')}]({pull.get('url')})"
                if pull.get("url")
                else f"#{pull.get('number')}"
                for pull in item["pulls"]
            )
            lines.append(
                f"- {_issue_ref(item)} {item['title']} — closed by merged PR {pulls}"
            )
    else:
        lines.append("_None._")
    lines += ["", "### Stale"]
    if result["stale"]:
        for item in result["stale"]:
            note = "labelled stale" if item["labelled"] else f"{item['days']} days idle"
            lines.append(f"- {_issue_ref(item)} {item['title']} — {note}")
    else:
        lines.append("_None._")
    lines += ["", "### Duplicate candidates"]
    if result["duplicates"]:
        for item in result["duplicates"]:
            kind = (
                f"similar titles ({item['score']})"
                if item["reason"] == "similar titles"
                else "explicit duplicate reference"
            )
            lines.append(
                f"- #{item['a']} {item['a_title']} and #{item['b']} {item['b_title']} — {kind}"
            )
    else:
        lines.append("_None._")
    lines += ["", "### Missing metadata"]
    if result["metadata"]:
        for item in result["metadata"]:
            lines.append(
                f"- {_issue_ref(item)} {item['title']} — {', '.join(item['problems'])}"
            )
    else:
        lines.append("_None._")
    return "\n".join(lines)


def _gh(*args: str) -> str:
    result = subprocess.run(["gh", *args], capture_output=True, text=True)
    if result.returncode != 0:
        raise SystemExit(f"audit_issues: gh {args[0]} failed: {result.stderr.strip()}")
    return result.stdout


def load_open_issues(repo: str) -> list[dict]:
    fields = "number,title,body,labels,assignees,createdAt,updatedAt,url"
    return json.loads(
        _gh("issue", "list", "--repo", repo, "--state", "open", "--limit", "1000", "--json", fields)
    )


def load_merged_pulls(repo: str) -> list[dict]:
    fields = "number,title,body,mergedAt,url"
    return json.loads(
        _gh("pr", "list", "--repo", repo, "--state", "merged", "--limit", "1000", "--json", fields)
    )


def post_comment(repo: str, number: int, body: str) -> None:
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "comment.json"
        path.write_text(json.dumps({"body": body}), encoding="utf-8")
        _gh(
            "api",
            "-X",
            "POST",
            f"repos/{repo}/issues/{number}/comments",
            "--input",
            str(path),
        )


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""))
    parser.add_argument("--comment-on", type=int, default=None)
    args = parser.parse_args(list(argv) if argv is not None else None)
    if not args.repo:
        parser.error("--repo or GITHUB_REPOSITORY is required")
    config = triage.load_config()
    result = audit(load_open_issues(args.repo), load_merged_pulls(args.repo), config)
    body = render(result)
    print(body)
    if args.comment_on is not None:
        post_comment(args.repo, args.comment_on, body)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
