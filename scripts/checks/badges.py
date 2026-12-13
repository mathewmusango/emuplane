#!/usr/bin/env python3
"""Render the README's two status badges: each version in its own colour.

The docs build publishes them at `/badges/python.svg` and `/badges/mini-stack.svg`,
so the badge lives with the site it describes: no badge branch, no generated README.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "tests.yml"
COMPATIBILITY = ROOT / "compatibility.json"
MATRIX = re.compile(r"python-version:\s*\[([^\]]*)\]")
REPO = os.environ.get("GITHUB_REPOSITORY", "mathewmusango/emuplane")

PASSING = "#4c1"
FAILING = "#e05d44"
PENDING = "#dfb317"
UNKNOWN = "#9f9f9f"

COLOURS = {
    "success": PASSING,
    "failure": FAILING,
    "cancelled": FAILING,
    "timed_out": FAILING,
    "startup_failure": FAILING,
    "action_required": PENDING,
}


def python_versions(text: str) -> list[str]:
    """The interpreters the tests workflow runs, in its own order."""
    found = MATRIX.search(text)
    return re.findall(r"\d+\.\d+", found.group(1)) if found else []


def emulator_versions(data: dict) -> list[str]:
    """The releases in the support window, oldest first."""
    return [str(version) for version in data.get("versions") or []]


def conclusion(jobs: list[dict], name: str) -> str | None:
    """The named job's conclusion, or `None` when this run has no such job."""
    for job in jobs:
        if job.get("name") == name:
            # A job with no conclusion has no result yet; only a completed run is read.
            return str(job.get("conclusion") or "unknown")
    return None


def axes() -> dict[str, list[str]]:
    """Each badge's versions, from the sources the build already uses."""
    return {
        "python": python_versions(WORKFLOW.read_text(encoding="utf-8")),
        "mini-stack": emulator_versions(json.loads(COMPATIBILITY.read_text(encoding="utf-8"))),
    }


def job_name(axis: str, version: str) -> str:
    """The check-run name a version's job carries."""
    return f"python ({version})" if axis == "python" else f"compatibility (v{version})"


def states(jobs: list[dict]) -> dict[str, dict[str, str]]:
    """Each version's state: this run's job when it ran one, else unknown."""
    found: dict[str, dict[str, str]] = {}
    for axis, versions in axes().items():
        found[axis] = {
            version: conclusion(jobs, job_name(axis, version)) or "unknown"
            for version in versions
        }
    return found


def colour(state: str) -> str:
    return COLOURS.get(state, UNKNOWN)


def width(text: str) -> int:
    """A character-width estimate: the badge is generated, not hand-measured."""
    return int(len(text) * 6.7) + 12


def svg(label: str, segments: list[tuple[str, str]]) -> str:
    """A flat badge: one grey label, then one rounded segment per version."""
    label_width = width(label)
    widths = [width(text) for text, _state in segments]
    total = label_width + sum(widths)
    title = ", ".join(f"{text} {state}" for text, state in segments)
    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{total}" height="20" role="img" aria-label="{label}">',
        f"<title>{label}: {title}</title>",
        '<linearGradient id="shade" x2="0" y2="100%">'
        '<stop offset="0" stop-color="#bbb" stop-opacity=".1"/>'
        '<stop offset="1" stop-opacity=".1"/></linearGradient>',
        f'<clipPath id="round"><rect width="{total}" height="20" rx="3" fill="#fff"/></clipPath>',
        f'<g clip-path="url(#round)"><rect width="{label_width}" height="20" fill="#555"/>',
    ]
    x = label_width
    for (text, state), segment in zip(segments, widths):
        lines.append(f'<rect x="{x}" width="{segment}" height="20" fill="{colour(state)}"/>')
        x += segment
    # A visible divider between versions: adjacent segments of one colour otherwise read as one.
    boundary = label_width
    for segment in widths[:-1]:
        boundary += segment
        lines.append(
            f'<rect x="{boundary - 1}" width="2" height="20" class="divider" fill="#fff" fill-opacity=".9"/>'
        )
    lines.append(f'<rect width="{total}" height="20" fill="url(#shade)"/></g>')
    lines.append(
        '<g fill="#fff" text-anchor="middle" '
        'font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">'
    )
    lines.append(f'<text x="{label_width / 2:.1f}" y="14">{label}</text>')
    x = label_width
    for (text, _state), segment in zip(segments, widths):
        lines.append(f'<text x="{x + segment / 2:.1f}" y="14">{text}</text>')
        x += segment
    lines.append("</g></svg>")
    return "\n".join(lines) + "\n"


def render(jobs: list[dict]) -> dict[str, str]:
    """Both badges, keyed by the file the docs build publishes; newest version first."""
    found = states(jobs)
    return {
        "python.svg": svg("python", list(found["python"].items())[::-1]),
        "mini-stack.svg": svg("ministack", list(found["mini-stack"].items())[::-1]),
    }


def gh(*args: str) -> str:
    result = subprocess.run(["gh", *args], capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or "gh failed")
    return result.stdout


def latest_jobs(workflow: str) -> list[dict]:
    """The jobs of the newest completed main-branch run of one workflow."""
    # The docs build runs beside the tests it reports, so an in-flight run is not a result.
    runs = json.loads(
        gh(
            "api",
            f"repos/{REPO}/actions/workflows/{workflow}/runs?branch=main&status=completed&per_page=1",
        )
    )
    run = (runs.get("workflow_runs") or [None])[0]
    if not run:
        return []
    payload = json.loads(gh("api", f"repos/{REPO}/actions/runs/{run['id']}/jobs"))
    return payload.get("jobs") or []


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--jobs", help="a jobs JSON payload, instead of asking the API")
    parser.add_argument("--out", default=str(ROOT / "site" / "static" / "badges"))
    args = parser.parse_args()

    if args.jobs:
        payload = json.loads(Path(args.jobs).read_text(encoding="utf-8"))
        jobs = payload.get("jobs") if isinstance(payload, dict) else payload
    else:
        try:
            jobs = latest_jobs("tests.yml") + latest_jobs("compatibility.yml")
        except (RuntimeError, ValueError) as exc:
            print(f"badges: {exc}; writing unknown states", file=sys.stderr)
            jobs = []

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    for name, content in render(jobs or []).items():
        (out / name).write_text(content, encoding="utf-8")
        print(f"wrote {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
