"""Request ids cross the gateway and the console, and logs are one JSON line each."""

from __future__ import annotations

import json
import re
import types

import gateway
from conftest import _connection, s3
from core import observability

UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
)


def _header(headers, name):
    for key, value in headers.items():
        if key.lower() == name:
            return value
    return ""


def test_the_gateway_returns_a_request_id(gateway):
    status, headers, _ = s3(gateway, "GET", "/")
    assert UUID_RE.match(_header(headers, "x-amzn-requestid")), (status, headers)


def test_the_gateway_ignores_an_incoming_request_id(gateway):
    incoming = "11111111-2222-4333-8444-555555555555"
    _, headers, _ = s3(gateway, "GET", "/", headers={"x-amzn-requestid": incoming})
    returned = _header(headers, "x-amzn-requestid")
    assert returned != incoming and UUID_RE.match(returned)


def test_the_gateway_replaces_an_unsafe_request_id(gateway):
    _, headers, _ = s3(
        gateway, "GET", "/", headers={"x-amzn-requestid": "not valid <script>"}
    )
    assert UUID_RE.match(_header(headers, "x-amzn-requestid"))


def test_the_emulator_receives_the_request_id():
    stub = types.SimpleNamespace(
        headers={"Host": "gateway.test", "x-amzn-requestid": "client-id-1234"},
        _control_key=False,
        _amzn_request_id="gateway-id-1234",
    )
    forwarded = gateway.GatewayHandler._proxy_headers(stub, "us-east-1")
    assert forwarded["x-amzn-requestid"] == "gateway-id-1234"
    assert [key for key in forwarded if key.lower() == "x-amzn-requestid"] == [
        "x-amzn-requestid"
    ]


def test_the_console_returns_a_fresh_request_id(console):
    incoming = "22222222-3333-4444-8555-666666666666"
    connection = _connection(console)
    try:
        connection.request("GET", "/health", headers={"x-amzn-requestid": incoming})
        response = connection.getresponse()
        headers = dict(response.getheaders())
        response.read()
    finally:
        connection.close()
    returned = _header(headers, "x-amzn-requestid")
    assert returned != incoming and UUID_RE.match(returned)


def test_request_id_from_headers_always_mints():
    assert UUID_RE.match(
        observability.request_id_from_headers({"x-amzn-requestid": "11111111-2222-4333-8444-555555555555"})
    )
    assert UUID_RE.match(observability.request_id_from_headers({}))


def test_a_log_line_is_json_with_the_request_id(capsys):
    observability.log_line("gateway", "GET / 200", "req-1234")
    record = json.loads(capsys.readouterr().out.strip())
    assert record["logger"] == "gateway"
    assert record["message"] == "GET / 200"
    assert record["request_id"] == "req-1234"


def test_server_diagnostics_follow_the_stdout_gate(monkeypatch, capsys):
    monkeypatch.setenv("EP_LOG_STDOUT", "off")
    observability.emit("hidden")
    assert capsys.readouterr().out == ""
    monkeypatch.setenv("EP_LOG_STDOUT", "on")
    observability.emit("shown")
    assert capsys.readouterr().out == "shown\n"


def test_log_line_respects_the_stdout_gate(monkeypatch, capsys):
    monkeypatch.setenv("EP_LOG_STDOUT", "off")
    observability.log_line("gateway", "hidden")
    assert capsys.readouterr().out == ""


def test_debug_line_is_silent_unless_debug_is_enabled(monkeypatch, capsys):
    monkeypatch.delenv("EP_DEBUG", raising=False)
    monkeypatch.delenv("EP_LOG_LEVEL", raising=False)
    assert observability.debug_enabled() is False
    observability.debug_line("control", "hidden")
    assert capsys.readouterr().out == ""
    monkeypatch.setenv("EP_DEBUG", "true")
    assert observability.debug_enabled() is True
    observability.debug_line("control", "visible", answer=42)
    record = json.loads(capsys.readouterr().out.strip())
    assert record["level"] == "debug"
    assert record["logger"] == "control"
    assert record["message"] == "visible"
    assert record["answer"] == 42
    monkeypatch.delenv("EP_DEBUG")
    monkeypatch.setenv("EP_LOG_LEVEL", "debug")
    assert observability.debug_enabled() is True
    monkeypatch.setenv("EP_LOG_LEVEL", "info")
    assert observability.debug_enabled() is False
