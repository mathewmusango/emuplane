#!/usr/bin/env python3
"""Point every concrete emuplane image tag in the working docs at one release.

`release-plan` runs this before the docs freeze, so a page that names a release
follows the version being cut. Three forms count:

    ghcr.io/mathewmusango/emuplane:0.14.0
    ghcr.io/mathewmusango/emuplane/web:0.14.0          (a role package)
    `ghcr.io/mathewmusango/emuplane` / `0.14.0`        (the Helm-values table)

`latest` and a placeholder are left alone.
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
DOCS = ROOT / "site" / "docs"

IMAGE = re.compile(
    r"(ghcr\.io/mathewmusango/emuplane(?:/(?:web|gateway|bootstrap))?)"
    r"(`?)([ \t]*[:/][ \t]*)(`?)v?(\d+\.\d+\.\d+)"
)


def named(text: str) -> list[str]:
    """Every concrete release the text names."""
    return [match.group(5) for match in IMAGE.finditer(text)]


def rewrite(text: str, version: str) -> str:
    """The text with each concrete tag replaced, keeping separators and role suffixes."""
    return IMAGE.sub(
        lambda match: "".join(match.group(1, 2, 3, 4)) + version, text
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--version", required=True, help="bare release, e.g. 0.14.0")
    args = parser.parse_args()

    for page in sorted(DOCS.rglob("*.md")):
        text = page.read_text(encoding="utf-8")
        updated = rewrite(text, args.version)
        if updated != text:
            page.write_text(updated, encoding="utf-8")
            print(page.relative_to(ROOT).as_posix())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
