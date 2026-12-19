#!/usr/bin/env python3
"""Validate every chart render against the Kubernetes JSON schemas with kubeconform.

    python3 scripts/checks/kubeconform.py

The renders cover every shape the release ships: the control chart alone and with the
split-install values, the emulator chart alone and with its install values, and the
Cilium policy shape. `-ignore-missing-schemas` skips CRD kinds (`CiliumNetworkPolicy`
and friends) that have no upstream schema; the core workloads are still strict.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
HELM = ROOT / "charts" / "emuplane"
MINISTACK = ROOT / "charts" / "ministack"
INSTALLS = ROOT / "install" / "kubernetes"

# (chart, release name, arguments): every committed install shape plus the Cilium policy.
RENDERS: tuple[tuple[Path, str, tuple[str, ...]], ...] = (
    (HELM, "emuplane", ("--set", "global.backend.host=ministack:4566")),
    (HELM, "emuplane", ("-f", str(INSTALLS / "emuplane" / "helm" / "values.yaml"))),
    (MINISTACK, "ministack", ("--namespace", "ministack")),
    (
        MINISTACK,
        "ministack",
        ("--namespace", "ministack", "-f", str(INSTALLS / "ministack" / "helm" / "values.yaml")),
    ),
    (
        MINISTACK,
        "ministack",
        (
            "--namespace",
            "ministack",
            "--set",
            "ministack.networkPolicy.enabled=true",
            "--set",
            "ministack.networkPolicy.provider=cilium",
        ),
    ),
)


def render(helm: str, output: Path) -> None:
    for number, (chart, release, arguments) in enumerate(RENDERS, 1):
        result = subprocess.run(
            [helm, "template", release, str(chart), *arguments],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise SystemExit(f"helm template failed for {chart.name} #{number}: {result.stderr}")
        (output / f"render-{number:02d}-{chart.name}.yaml").write_text(result.stdout, encoding="utf-8")


def main() -> int:
    helm = shutil.which("helm")
    kubeconform = shutil.which("kubeconform")
    if not helm:
        print("helm is not installed", file=sys.stderr)
        return 1
    if not kubeconform:
        print("kubeconform is not installed", file=sys.stderr)
        return 1
    with tempfile.TemporaryDirectory() as temporary:
        output = Path(temporary)
        render(helm, output)
        files = sorted(str(path) for path in output.glob("*.yaml"))
        result = subprocess.run(
            [kubeconform, "-strict", "-ignore-missing-schemas", "-summary", *files],
            text=True,
        )
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
