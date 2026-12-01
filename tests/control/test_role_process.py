"""A process runs only its role's server, and only the console side polls the emulator.

`--role gateway` serves :4571 and starts no poller (nothing reads the view it would
fill); `--role web` serves :4570 and reads the emulator before its first request. The
images that ship these processes are pinned in `tests/ci/test_role_images.py`.
"""

from __future__ import annotations

import pytest


class _Stop(Exception):
    """Unwinds `main()` out of its blocking `serve_forever`."""


def _run(control, monkeypatch, role):
    app = control
    bound: list[tuple[int, type]] = []
    polls: list[str] = []

    class FakeServer:
        def __init__(self, address, handler):
            bound.append((address[1], handler))
            self.server_address = address

        def serve_forever(self):
            raise _Stop

    monkeypatch.setattr(app, "ThreadingHTTPServer", FakeServer)
    monkeypatch.setattr(app.roles, "from_argv", lambda argv: role)
    monkeypatch.setattr(app.signal, "signal", lambda *args: None)
    monkeypatch.setattr(app, "poll_health", lambda: polls.append("poll"))
    monkeypatch.setattr(app, "refresh_registry", lambda: {})

    with pytest.raises(_Stop):
        app.main()
    return bound, polls


def test_a_gateway_process_serves_only_the_gateway_and_never_polls(control, monkeypatch):
    bound, polls = _run(control, monkeypatch, "gateway")
    assert [port for port, _handler in bound] == [control.GATEWAY_PORT]
    _port, handler = bound[0]
    assert handler.__module__ == "gateway" and handler.__name__ == "GatewayHandler"
    assert polls == [], "a gateway-only process must not poll the emulator"


def test_a_web_process_serves_only_the_console_and_polls_once(control, monkeypatch):
    bound, polls = _run(control, monkeypatch, "web")
    assert [port for port, _handler in bound] == [control.CONTROL_PORT]
    _port, handler = bound[0]
    assert handler.__module__ == "web" and handler.__name__ == "ControlHandler"
    assert len(polls) >= 1, "the console reads the emulator before its first request"
