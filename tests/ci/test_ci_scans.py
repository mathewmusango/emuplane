"""The workflow security scan and the all-in-one compose smoke are wired."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
ZIZMOR = ROOT / ".github" / "workflows" / "zizmor.yml"
COMPOSE = ROOT / ".github" / "workflows" / "compose-smoke.yml"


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
    assert "docker build --target all" in text
    assert "docker-compose.all.yml" in text
    assert "http://127.0.0.1:4570/health" in text
    assert "http://127.0.0.1:4570/readyz" in text
    assert "http://127.0.0.1:4570/login" in text
