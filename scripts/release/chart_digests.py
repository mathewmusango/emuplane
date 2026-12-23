#!/usr/bin/env python3
"""Pin the release image digests in the chart values and regenerate the values page.

    python3 scripts/release/chart_digests.py --clear
    python3 scripts/release/chart_digests.py --version 0.18.0 --pin web=sha256:... --pin gateway=sha256:... --pin bootstrap=sha256:...
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

import chart_docs  # noqa: E402
import chart_schema  # noqa: E402

VALUES = ROOT / "charts" / "emuplane" / "values.yaml"
ROLES = ("web", "gateway", "bootstrap")
SHA256 = re.compile(r"^sha256:[0-9a-f]{64}$")


def update_digests(digests: dict[str, str]) -> bool:
    """Set or clear `image.digest` under each named top-level workload block."""
    lines = VALUES.read_text(encoding="utf-8").splitlines(keepends=True)
    changed = False
    block = ""
    for index, line in enumerate(lines):
        if line and not line[0].isspace() and line.rstrip().endswith(":"):
            block = line.strip()[:-1]
        if block in digests and line.startswith("    digest:"):
            wanted = digests[block]
            new = f'    digest: "{wanted}"\n' if wanted else '    digest: ""\n'
            if line != new:
                lines[index] = new
                changed = True
    VALUES.write_text("".join(lines), encoding="utf-8")
    return changed


DIGEST_ROW = re.compile(r'^\| `([^`]+\.image\.digest)` \| `"([^"]*)"` \|$', re.M)


TAG_ROW = re.compile(r'^\| `([^`]+\.image\.tag)` \| `"([^"]*)"` \|$', re.M)


def _rows(pattern: re.Pattern[str], text: str) -> dict[str, str]:
    return {match.group(1): match.group(2) for match in pattern.finditer(text)}


def _update_frozen(page: Path, working: str) -> bool:
    """Carry digest rows into a frozen page only where the image tag is the same."""
    rows = _rows(DIGEST_ROW, working)
    working_tags = _rows(TAG_ROW, working)
    text = page.read_text(encoding="utf-8")
    frozen_tags = _rows(TAG_ROW, text)

    def replace(match: re.Match[str]) -> str:
        key = match.group(1)
        tag_key = key.replace(".digest", ".tag")
        if key in rows and frozen_tags.get(tag_key) == working_tags.get(tag_key):
            return f'| `{key}` | `"{rows[key]}"` |'
        return match.group(0)

    updated = DIGEST_ROW.sub(replace, text)
    if updated == text:
        return False
    page.write_text(updated, encoding="utf-8")
    return True


def refresh(version: str) -> None:
    """Regenerate the schema, the working values page, and the frozen page when present."""
    chart_schema.write()
    chart_docs.write()
    if version:
        frozen = (
            ROOT
            / "site"
            / "versioned_docs"
            / f"version-{version}"
            / "deployment"
            / "kubernetes-values.md"
        )
        if frozen.exists():
            _update_frozen(frozen, chart_docs.PAGE.read_text(encoding="utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--clear", action="store_true", help="clear the release role digests")
    parser.add_argument("--version", default="", help="release version; also updates its frozen docs page")
    parser.add_argument("--pin", action="append", default=[], metavar="ROLE=sha256:...")
    args = parser.parse_args()
    if args.clear and args.pin:
        raise SystemExit("chart_digests: use --clear or --pin, not both")
    if args.clear:
        digests = {role: "" for role in ROLES}
    else:
        digests: dict[str, str] = {}
        for item in args.pin:
            role, sep, digest = item.partition("=")
            if not sep or role not in ROLES or not SHA256.match(digest):
                raise SystemExit(f"chart_digests: invalid --pin {item!r}")
            digests[role] = digest
        if not digests:
            raise SystemExit("chart_digests: pass --clear or at least one --pin")
    changed = update_digests(digests)
    refresh(args.version)
    print(f"chart_digests: {'updated' if changed else 'unchanged'} {', '.join(sorted(digests))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
