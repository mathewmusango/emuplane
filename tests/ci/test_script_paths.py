"""Every script path a workflow or helper runs points at a real file.

The 2026-12-01 reorg moved `scripts/<name>.py` into subpackages; a stale
`$script_dir/compatibility.py` in `role_smoke.sh` reached CI and failed there.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
PATTERN = re.compile(r"scripts/[A-Za-z0-9_/.-]+\.(?:py|sh)")


def _sources():
    yield from sorted((ROOT / ".github" / "workflows").glob("*.yml"))
    yield from sorted((ROOT / "scripts").glob("*.sh"))


def test_every_referenced_script_exists():
    missing = []
    for path in _sources():
        for match in PATTERN.findall(path.read_text(encoding="utf-8", errors="ignore")):
            if not (ROOT / match).exists():
                missing.append(f"{path.relative_to(ROOT).as_posix()}: {match}")
    assert not missing, "a workflow or helper names a script that was moved: " + ", ".join(missing)
