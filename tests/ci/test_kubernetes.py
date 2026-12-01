"""Committed Kubernetes config is generic: it names no private host or lab.

A cluster-specific override belongs in a gitignored file (see `.gitignore`), so the
files in `kubernetes/` must be importable by someone else.
"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
KUBERNETES = ROOT / "kubernetes"
PRIVATE = ("my-labs", "mus.com", "musango.dev", "k3s-workload", "k3s-management")


def test_no_private_host_or_lab_name_is_committed():
    offenders = []
    for path in sorted(KUBERNETES.rglob("*")):
        if not path.is_file() or path.suffix not in {".yaml", ".yml", ".md"}:
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for marker in PRIVATE:
            if marker in text:
                offenders.append(f"{path.relative_to(ROOT).as_posix()}: {marker}")
    assert not offenders, (
        "a private host or lab name is committed; move it to a gitignored override: "
        + ", ".join(offenders)
    )
