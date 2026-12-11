"""IAM provisioning follows the control's gateway route.

A split install leaves the console's `EP_BACKEND_URL` empty, so `node["endpoint"]` falls
back to `http://localhost:4566` where nothing answers. Dialing it directly is what made
`CreateUser` fail with `[Errno 111] Connection refused`; `iam_request` now uses the same
gateway route and SignV4 scope as every other control call.
"""

from __future__ import annotations

import threading
import types
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from core import state


class _Gateway(BaseHTTPRequestHandler):
    calls: list[dict] = []

    def log_message(self, *args) -> None:  # keep the test output readable
        pass

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else b""
        _Gateway.calls.append(
            {
                "path": self.path,
                "authorization": self.headers.get("Authorization", ""),
                "content_type": self.headers.get("Content-Type", ""),
                "body": body,
            }
        )
        self.send_response(200)
        self.send_header("Content-Type", "text/xml")
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"ok")


@pytest.fixture
def gateway(monkeypatch):
    _Gateway.calls = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Gateway)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    endpoint = f"http://127.0.0.1:{server.server_address[1]}"
    monkeypatch.setenv("EP_CLIENT_URL", endpoint)
    monkeypatch.delenv("EP_GATEWAY_AUTH", raising=False)
    # The static node names an address that refuses connections, so only the gateway
    # route can explain a successful call.
    monkeypatch.setattr(
        state,
        "primary_node",
        lambda: {
            "name": "node",
            "region": "us-east-1",
            "endpoint": "http://127.0.0.1:1",
            "static": True,
        },
    )
    yield types.SimpleNamespace(calls=_Gateway.calls, endpoint=endpoint)
    server.shutdown()


def test_create_user_reaches_the_gateway_not_the_dead_endpoint(gateway):
    ok, body = state.iam_request("111111111111", "CreateUser", UserName="alice")
    assert ok, body
    assert len(gateway.calls) == 1
    call = gateway.calls[0]
    assert call["path"] == "/"
    assert b"Action=CreateUser" in call["body"]
    assert b"UserName=alice" in call["body"]
    assert call["content_type"] == "application/x-www-form-urlencoded"
    # MiniStack routes by the credential's service scope, so IAM must stay `iam`.
    assert "/iam/aws4_request" in call["authorization"]
    assert "Signature=local" in call["authorization"]


def test_without_a_gateway_the_call_still_carries_the_root_marker(monkeypatch, gateway):
    """Podman/Docker have no EP_CLIENT_URL; IAM still needs the account-id root marker."""
    monkeypatch.delenv("EP_CLIENT_URL", raising=False)
    monkeypatch.setattr(
        state,
        "primary_node",
        lambda: {
            "name": "node",
            "region": "us-east-1",
            "endpoint": gateway.endpoint,
            "static": True,
        },
    )
    ok, body = state.iam_request("111111111111", "CreateUser", UserName="alice")
    assert ok, body
    authorization = gateway.calls[0]["authorization"]
    assert authorization.startswith("AWS4-HMAC-SHA256 Credential=111111111111/")
    assert "/iam/aws4_request" in authorization
    assert "Signature=local" in authorization


def test_auth_on_signs_the_iam_call_with_the_control_key(monkeypatch, gateway):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    monkeypatch.setattr(
        state,
        "ACCOUNTS",
        types.SimpleNamespace(
            control_key=lambda account: (f"EP{account}", "derived-control-secret")
        ),
    )
    ok, body = state.iam_request("111111111111", "CreateUser", UserName="alice")
    assert ok, body
    authorization = gateway.calls[0]["authorization"]
    assert authorization.startswith("AWS4-HMAC-SHA256 Credential=EP111111111111/")
    assert "/iam/aws4_request" in authorization
    assert "Signature=local" not in authorization
