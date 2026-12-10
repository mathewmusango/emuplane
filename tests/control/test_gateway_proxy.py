"""The gateway's forwarder keeps exactly one Host header, whatever case the proxy used.

Envoy lowercases header names. Assigning a second `Host` beside the client's `host`
sent two Host headers upstream, and MiniStack answered 400 for every signed request.
"""

from __future__ import annotations

import core.state as state

NODE = {"endpoint": "http://ministack:4566"}


class _Response:
    status = 200

    def getheaders(self):
        return []

    def read(self):
        return b""


class _Connection:
    sent: dict = {}

    def __init__(self, *args, **kwargs):
        pass

    def request(self, method, path, body=None, headers=None):
        _Connection.sent = headers or {}

    def getresponse(self):
        return _Response()

    def close(self):
        pass


def test_a_lowercase_host_is_forwarded_once(monkeypatch):
    monkeypatch.setattr(state, "connection", lambda url, timeout: _Connection())
    headers = {"host": "gateway.lab", "authorization": "AWS4-HMAC-SHA256 Credential=x"}

    state.proxy(NODE, "GET", "/", headers, b"")

    hosts = [key for key in _Connection.sent if key.lower() == "host"]
    assert hosts == ["host"]
    assert _Connection.sent["host"] == "gateway.lab"


def test_a_request_without_a_host_gets_the_emulator_one(monkeypatch):
    monkeypatch.setattr(state, "connection", lambda url, timeout: _Connection())

    state.proxy(NODE, "GET", "/", {"authorization": "AWS4-HMAC-SHA256 Credential=x"}, b"")

    assert _Connection.sent["Host"] == "ministack:4566"
