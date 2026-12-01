"""Readiness: the process can be up while the emulator is not, and each read says which is which."""

from __future__ import annotations

from conftest import ACCOUNT, api


def control():
    """The control module, once `console` has loaded its environment."""
    import app

    return app


def test_ready_when_the_emulator_answers(console):
    status, body = api(console, "GET", "/readyz")
    assert status == 200, body
    assert body["status"] == "ready"
    assert body["emulator"]["reachable"] is True


def test_liveness_survives_a_dead_emulator(console, web_module, monkeypatch):
    monkeypatch.setattr(web_module, "store_reachable", lambda: False)
    status, body = api(console, "GET", "/health")
    assert status == 200, body
    assert body["status"] == "ok"

    status, body = api(console, "GET", "/readyz")
    assert status == 503, body
    assert body["status"] == "degraded"
    assert body["emulator"]["reachable"] is False


def test_a_read_names_the_emulator_instead_of_answering_an_empty_list(console, web_module, monkeypatch):
    monkeypatch.setattr(web_module, "store_reachable", lambda: False)
    status, body = api(
        console, "GET", f"/api/browse?account={ACCOUNT}&region=us-east-1&service=s3"
    )
    assert status == 503, body
    assert body["code"] == "emulator_unreachable"
    assert "not answering" in body["error"]


def test_a_count_names_the_emulator_too(console, web_module, monkeypatch):
    monkeypatch.setattr(web_module, "store_reachable", lambda: False)
    status, body = api(
        console, "GET", f"/api/counts?account={ACCOUNT}&region=us-east-1"
    )
    assert status == 503, body
    assert body["code"] == "emulator_unreachable"


def test_startup_waits_for_a_store_that_arrives(console, monkeypatch):
    """The wait is bounded and it retries: a neighbour that starts a second later is fine."""
    module = control()
    calls = {"n": 0}

    def flaky():
        calls["n"] += 1
        if calls["n"] == 1:
            raise OSError("connection refused")

    monkeypatch.setattr(module.DB, "verify_tables", flaky)
    monkeypatch.setattr(module.time, "sleep", lambda _seconds: None)
    module.wait_for_store(deadline_seconds=5)
    assert calls["n"] == 2
