"""The control refuses to serve in front of an emulator that answers unsigned calls."""

from __future__ import annotations

import http.server
import threading

import pytest

import core.state as state


class _Emulator(http.server.BaseHTTPRequestHandler):
    status = 403

    def do_GET(self):  # noqa: N802
        self.send_response(self.status)
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *args):
        return


def _serve(status: int):
    handler = type("Handler", (_Emulator,), {"status": status})
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def _point_at(monkeypatch, server) -> None:
    endpoint = f"http://127.0.0.1:{server.server_address[1]}"
    monkeypatch.setattr(state, "primary_node", lambda: {"endpoint": endpoint, "name": "t"})


def test_an_unknown_key_being_accepted_stops_the_control(monkeypatch, capsys):
    monkeypatch.setenv("EP_REQUIRE_AUTH", "1")
    server = _serve(200)
    try:
        _point_at(monkeypatch, server)
        with pytest.raises(SystemExit):
            state.require_emulator_auth()
    finally:
        server.shutdown()
    assert "AUTH is off" in capsys.readouterr().out


def test_a_refused_unknown_key_is_the_expected_answer(monkeypatch):
    monkeypatch.setenv("EP_REQUIRE_AUTH", "1")
    server = _serve(403)
    try:
        _point_at(monkeypatch, server)
        state.require_emulator_auth()
    finally:
        server.shutdown()


def test_the_check_can_be_switched_off(monkeypatch):
    monkeypatch.setenv("EP_REQUIRE_AUTH", "0")
    server = _serve(200)
    try:
        _point_at(monkeypatch, server)
        state.require_emulator_auth()
    finally:
        server.shutdown()
