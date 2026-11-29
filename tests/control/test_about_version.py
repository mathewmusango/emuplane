"""What the console reports about itself, without a deployment typing any of it.

The version is baked into the image at build time and the backend is read from the
emulator's own health route, so neither is a setting anyone can get wrong — and the two
values a deployment used to hand-keep (`EP_VERSION`, `EP_BACKEND`) are gone.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "control"))

from conftest import api  # noqa: E402


def baked(tmp_path, text: str = "0.11.0\n") -> Path:
    path = tmp_path / "VERSION"
    path.write_text(text, encoding="utf-8")
    return path


def test_the_version_is_whatever_the_image_was_built_as(console, control, monkeypatch, tmp_path):
    monkeypatch.setattr(control, "VERSION_FILE", baked(tmp_path))
    monkeypatch.delenv("EP_VERSION", raising=False)

    assert control.product_version() == "0.11.0"
    status, body = api(console, "GET", "/api/meta")
    assert status == 200, body
    assert body["version"] == "0.11.0"


def test_a_build_with_no_version_file_says_dev(control, monkeypatch, tmp_path):
    monkeypatch.setattr(control, "VERSION_FILE", tmp_path / "missing")
    monkeypatch.delenv("EP_VERSION", raising=False)
    assert control.product_version() == "dev"


def test_an_empty_version_file_says_dev(control, monkeypatch, tmp_path):
    monkeypatch.setattr(control, "VERSION_FILE", baked(tmp_path, "\n"))
    monkeypatch.delenv("EP_VERSION", raising=False)
    assert control.product_version() == "dev"


def test_the_environment_can_override_the_baked_version(control, monkeypatch, tmp_path):
    monkeypatch.setattr(control, "VERSION_FILE", baked(tmp_path))
    monkeypatch.setenv("EP_VERSION", "9.9.9")
    assert control.product_version() == "9.9.9"


def test_the_backend_is_whichever_health_route_answered(control, monkeypatch):
    asked: list[str] = []

    def fake(node, method, path, body=None, timeout=15, extra_headers=None):
        asked.append(path)
        if path == "/_ministack/health":
            return 200, json.dumps({"version": "9.9.9", "services": {"s3": "available"}}).encode()
        return 404, b"not found"

    monkeypatch.setattr(control, "node_request", fake)
    health, services = control.read_health({"name": "node", "endpoint": "http://node:4566"})
    assert asked == ["/_ministack/health"]
    assert health["backend"] == "ministack"
    assert services == {"s3": "available"}


def test_a_backend_without_the_ministack_route_is_generic(control, monkeypatch):
    asked: list[str] = []

    def fake(node, method, path, body=None, timeout=15, extra_headers=None):
        asked.append(path)
        if path == "/health":
            return 200, json.dumps({"version": "1.0", "services": {}}).encode()
        return 404, b"not found"

    monkeypatch.setattr(control, "node_request", fake)
    health, _ = control.read_health({"name": "node", "endpoint": "http://node:4566"})
    # The named route first, the generic one only when it does not answer.
    assert asked == ["/_ministack/health", "/health"]
    assert health["backend"] == "generic"


def test_an_unreachable_backend_names_no_backend(control, monkeypatch):
    monkeypatch.setattr(control, "node_request", lambda *a, **k: (503, b"down"))
    health, services = control.read_health({"name": "node", "endpoint": "http://node:4566"})
    assert health["reachable"] is False
    assert "backend" not in health
    assert services == {}


def test_meta_names_the_backend_the_poll_found(console, control):
    # The stand-in emulator answers `/_ministack/health`, so the poll can only conclude MiniStack.
    control.poll_health()
    status, body = api(console, "GET", "/api/meta")
    assert status == 200, body
    assert body["backend_id"] == "ministack"
    assert body["backend"] == "MiniStack"
