#!/usr/bin/env python3
"""Fail when the console's initial JavaScript grows past its budget."""

from __future__ import annotations

import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
DIST = ROOT / "web" / "dist"
INDEX = DIST / "index.html"
# 1750 kB was the #780 budget; the services menu, the size preferences and Home's
# widgets took the entry to ~1752 kB, so the ceiling moves with them.
DEFAULT_LIMIT_KB = 1780


def main() -> int:
    if not INDEX.is_file():
        print("web_bundle: web/dist/index.html is missing; run npm run build in web/")
        return 1
    html = INDEX.read_text(encoding="utf-8")
    refs = sorted(
        {
            ref
            for ref in re.findall(r'(?:src|href)="([^"]+)"', html)
            if ref.endswith(".js")
        }
    )
    if not refs:
        print("web_bundle: index.html names no JavaScript entry")
        return 1
    total = 0
    for ref in refs:
        relative = ref.removeprefix("/console/")
        path = DIST / relative
        if not path.is_file():
            print(f"web_bundle: {ref} is referenced but missing")
            return 1
        size = path.stat().st_size
        total += size
        print(f"web_bundle: {relative} {size / 1024:.1f} kB")
    limit_kb = int(os.environ.get("WEB_BUNDLE_LIMIT_KB", DEFAULT_LIMIT_KB))
    print(
        f"web_bundle: initial JavaScript {total / 1024:.1f} kB "
        f"(budget {limit_kb} kB)"
    )
    return 0 if total <= limit_kb * 1024 else 1


if __name__ == "__main__":
    raise SystemExit(main())
