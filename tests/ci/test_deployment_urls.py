"""A deployment's own hostnames live in its environment, never in the console or the docs."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
SCANNED = ["web/src", "control", "site/docs"]
SUFFIXES = {".js", ".jsx", ".ts", ".tsx", ".py", ".md"}
# A deployment names itself in `.env`; the console reads it through `/api/meta`.
# The ports 4570/4571 are the product's own contract and stay documented.
DEPLOYMENT_MARKERS = ("mus.com", "musango.dev")


def test_no_deployment_host_is_hardcoded():
    offenders = []
    for folder in SCANNED:
        for path in (ROOT / folder).rglob("*"):
            if path.suffix not in SUFFIXES or "node_modules" in path.parts:
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            if any(marker in text for marker in DEPLOYMENT_MARKERS):
                offenders.append(str(path.relative_to(ROOT)))
    assert not offenders, (
        "a deployment host is hardcoded; read it from /api/meta instead: " + ", ".join(offenders)
    )
