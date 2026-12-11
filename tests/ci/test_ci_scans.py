"""The workflow security scan and the all-in-one compose smoke are wired."""

from __future__ import annotations

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
WORKFLOWS = ROOT / ".github" / "workflows"
ZIZMOR = WORKFLOWS / "zizmor.yml"
COMPOSE = ROOT / ".github" / "workflows" / "stack-smoke.yml"


def test_zizmor_is_pinned_and_fork_safe():
    text = ZIZMOR.read_text(encoding="utf-8")
    assert (
        "zizmorcore/zizmor-action@1b4550e929643b8b26a62303c6bd64814271a4f1"
        in text
    )
    assert "security-events: write" in text
    assert (
        "github.event.pull_request.head.repo.full_name == github.repository" in text
    )


def test_compose_smoke_boots_the_reader_facing_stack():
    text = COMPOSE.read_text(encoding="utf-8")
    assert "--target all" in text
    assert "emuplane:smoke" in text
    assert "docker-compose.all.yml" in text
    assert "http://127.0.0.1:4570/health" in text
    assert "http://127.0.0.1:4570/readyz" in text
    assert "http://127.0.0.1:4570/console/login" in text


def test_the_image_scan_builds_only_what_it_scans():
    """Four stage builds per run, one scanned: the other three were dead work."""
    text = (WORKFLOWS / "trivy.yml").read_text(encoding="utf-8")
    assert "for target in" not in text
    assert "docker build --target all" in text


def test_the_zap_image_is_pinned_by_digest():
    """A tag is mutable; every other tool in these workflows is immutable."""
    text = (WORKFLOWS / "zap.yml").read_text(encoding="utf-8")
    assert "zaproxy/zap-stable:2.17.0@sha256:" in text


def test_the_image_builds_reuse_the_github_cache():
    """Each smoke job builds the same stages; a cold build every time is minutes per PR."""
    for name in ("stack-smoke.yml", "zap.yml", "role-smoke.yml"):
        text = (WORKFLOWS / name).read_text(encoding="utf-8")
        assert "--cache-from type=gha" in text, name
        assert "--cache-to type=gha" in text, name
        assert "docker/setup-buildx-action@" in text, name


def test_every_checkout_keeps_credentials_off_the_disk():
    offenders = []
    for path in sorted(WORKFLOWS.glob("*.yml")):
        document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        for job in (document.get("jobs") or {}).values():
            for step in job.get("steps") or []:
                if "actions/checkout" not in (step.get("uses") or ""):
                    continue
                if (step.get("with") or {}).get("persist-credentials") is not False:
                    offenders.append(path.name)
    assert offenders == []
