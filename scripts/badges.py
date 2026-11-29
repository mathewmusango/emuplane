#!/usr/bin/env python3
"""Render the README's two status badges: the interpreters and the emulator window.

One image per axis, so each version carries its own colour. The publishing job
reads this run's jobs from the Actions API and writes both SVGs.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "tests.yml"
COMPATIBILITY = ROOT / "compatibility.json"
MATRIX = re.compile(r"python-version:\s*\[([^\]]*)\]")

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
    "in_progress": PENDING,
    "pending": PENDING,
    "queued": PENDING,
    "requested": PENDING,
    "waiting": PENDING,
}


def python_versions(text: str) -> list[str]:
    """The interpreters the tests workflow runs, in its own order."""
    found = MATRIX.search(text)
    return re.findall(r"\d+\.\d+", found.group(1)) if found else []


def emulator_versions(data: dict) -> list[str]:
    """The releases in the support window, oldest first."""
    return [str(version) for version in data.get("versions") or []]


def conclusion(jobs: list[dict], name: str) -> str:
    """The named job's conclusion, or `unknown` when this run has no such job."""
    for job in jobs:
        if job.get("name") == name:
            return str(job.get("conclusion") or job.get("status") or "unknown")
    return "unknown"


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
    """Both badges, keyed by the file the publishing job writes."""
    pythons = python_versions(WORKFLOW.read_text(encoding="utf-8"))
    emulators = emulator_versions(json.loads(COMPATIBILITY.read_text(encoding="utf-8")))
    return {
        "python.svg": svg(
            "python", [(version, conclusion(jobs, f"python ({version})")) for version in pythons]
        ),
        "mini-stack.svg": svg(
            "MiniStack",
            [(version, conclusion(jobs, f"compatibility (v{version})")) for version in emulators],
        ),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--jobs", required=True, help="the Actions API jobs payload")
    parser.add_argument("--out", default="badges", help="directory to write the SVGs into")
    args = parser.parse_args()

    payload = json.loads(Path(args.jobs).read_text(encoding="utf-8"))
    jobs = payload.get("jobs") if isinstance(payload, dict) else payload
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    for name, content in render(jobs or []).items():
        (out / name).write_text(content, encoding="utf-8")
        print(f"wrote {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
