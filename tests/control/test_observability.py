"""Request ids cross the gateway and the console, and logs are one JSON line each."""

from __future__ import annotations

import json
import os
import re
import types

import gateway
from conftest import _connection, s3
from core import metrics, observability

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


def _clear_otel(monkeypatch) -> None:
    for name in [item for item in os.environ if item.startswith("OTEL_")]:
        monkeypatch.delenv(name, raising=False)


def test_the_log_exporter_is_disabled_without_environment(monkeypatch):
    _clear_otel(monkeypatch)
    assert observability.log_exporter_settings() is None
    assert observability.start_log_exporter() is False


def test_the_log_exporter_settings_read_the_standard_environment(monkeypatch):
    _clear_otel(monkeypatch)
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://collector:4318/")
    monkeypatch.setenv("OTEL_LOGS_EXPORTER", "otlp")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_HEADERS", "Authorization=Bearer test")
    monkeypatch.setenv("OTEL_BLRP_SCHEDULE_DELAY", "2000")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_TIMEOUT", "5000")
    assert observability.log_exporter_settings() == {
        "endpoint": "http://collector:4318/v1/logs",
        "headers": {"Authorization": "Bearer test"},
        "timeout": 5.0,
        "interval": 2.0,
    }
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_LOGS_ENDPOINT", "http://collector:4318/custom")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_LOGS_HEADERS", "X-Tenant=acme")
    settings = observability.log_exporter_settings()
    assert settings["endpoint"] == "http://collector:4318/custom"
    assert settings["headers"] == {"X-Tenant": "acme"}
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_LOGS_PROTOCOL", "http/protobuf")
    assert observability.log_exporter_settings() is None
    monkeypatch.delenv("OTEL_EXPORTER_OTLP_LOGS_PROTOCOL")
    monkeypatch.setenv("OTEL_LOGS_EXPORTER", "none")
    assert observability.log_exporter_settings() is None
    monkeypatch.setenv("OTEL_LOGS_EXPORTER", "otlp")
    monkeypatch.setenv("OTEL_SDK_DISABLED", "true")
    assert observability.log_exporter_settings() is None


def test_the_otlp_logs_payload_carries_resource_scope_and_attributes(monkeypatch):
    _clear_otel(monkeypatch)
    metrics.configure(role="gateway", version="9.9.9")
    record = {
        "ts": "2026-01-01T00:00:00.000Z",
        "logger": "gateway",
        "message": "GET / 200",
        "request_id": "req-1234",
        "status": 200,
        "ratio": 0.5,
        "retry": True,
        "trace_id": "0123456789abcdef0123456789abcdef",
        "span_id": "0123456789abcdef",
    }
    entry = observability.otlp_log_record(record, observed_ns=1234567890)
    payload = observability.otlp_logs_payload([entry])
    resource = payload["resourceLogs"][0]
    attributes = {
        item["key"]: item["value"]["stringValue"]
        for item in resource["resource"]["attributes"]
    }
    assert attributes["service.name"] == "emuplane"
    assert attributes["service.version"] == "9.9.9"
    assert attributes["emuplane.role"] == "gateway"
    assert resource["scopeLogs"][0]["scope"] == {"name": "emuplane", "version": "9.9.9"}
    log = resource["scopeLogs"][0]["logRecords"][0]
    assert log["body"] == {"stringValue": "GET / 200"}
    assert log["timeUnixNano"] == "1234567890"
    assert log["severityText"] == "INFO"
    assert log["traceId"] == "0123456789abcdef0123456789abcdef"
    assert log["spanId"] == "0123456789abcdef"
    labels = {item["key"]: item["value"] for item in log["attributes"]}
    assert labels["logger"] == {"stringValue": "gateway"}
    assert labels["request_id"] == {"stringValue": "req-1234"}
    assert labels["status"] == {"intValue": "200"}
    assert labels["ratio"] == {"doubleValue": 0.5}
    assert labels["retry"] == {"boolValue": True}
    assert "ts" not in labels and "message" not in labels


def test_an_otlp_log_record_maps_a_debug_level():
    entry = observability.otlp_log_record({"level": "debug", "message": "verbose"})
    assert entry["severityText"] == "DEBUG"
    assert entry["severityNumber"] == 5


def test_export_logs_once_posts_the_otlp_json_and_returns_false_on_failure(monkeypatch):
    sent = {}

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self):
            return b""

    def fake_urlopen(request, timeout, context=None):
        sent["url"] = request.full_url
        sent["headers"] = {key.lower(): value for key, value in request.header_items()}
        sent["body"] = request.data
        sent["timeout"] = timeout
        sent["context"] = context
        return Response()

    monkeypatch.setattr(observability.urllib.request, "urlopen", fake_urlopen)
    settings = {
        "endpoint": "http://collector:4318/v1/logs",
        "headers": {"Authorization": "Bearer test"},
        "timeout": 2.5,
        "interval": 5.0,
    }
    records = [{"body": {"stringValue": "hello"}}]
    assert observability.export_logs_once(settings, records) is True
    assert sent["url"] == "http://collector:4318/v1/logs"
    assert sent["headers"]["content-type"] == "application/json"
    assert sent["headers"]["authorization"] == "Bearer test"
    assert sent["timeout"] == 2.5
    payload = json.loads(sent["body"])
    assert payload["resourceLogs"][0]["scopeLogs"][0]["logRecords"] == records
    monkeypatch.setattr(
        observability.urllib.request,
        "urlopen",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(OSError("refused")),
    )
    assert observability.export_logs_once(settings, records) is False
    assert observability.export_logs_once(None, records) is False
    assert observability.export_logs_once(settings, []) is False


def test_log_line_queues_an_otlp_record_only_when_the_exporter_runs(monkeypatch, capsys):
    while not observability._LOG_QUEUE.empty():
        observability._LOG_QUEUE.get_nowait()
    monkeypatch.setattr(observability, "_LOG_EXPORTER_STARTED", False)
    observability.log_line("gateway", "plain")
    assert observability._LOG_QUEUE.empty()
    monkeypatch.setattr(observability, "_LOG_EXPORTER_STARTED", True)
    observability.log_line("gateway", "shipped", "req-1", answer=42)
    record = observability._LOG_QUEUE.get_nowait()
    assert record["body"] == {"stringValue": "shipped"}
    labels = {item["key"]: item["value"] for item in record["attributes"]}
    assert labels["request_id"] == {"stringValue": "req-1"}
    assert labels["answer"] == {"intValue": "42"}
    stdout = [json.loads(line) for line in capsys.readouterr().out.strip().splitlines()]
    assert [entry["message"] for entry in stdout] == ["plain", "shipped"]


def test_debug_line_queues_a_debug_otlp_record_when_the_exporter_runs(monkeypatch, capsys):
    while not observability._LOG_QUEUE.empty():
        observability._LOG_QUEUE.get_nowait()
    monkeypatch.setenv("EP_DEBUG", "true")
    monkeypatch.setattr(observability, "_LOG_EXPORTER_STARTED", True)
    observability.debug_line("control", "verbose", answer=42)
    record = observability._LOG_QUEUE.get_nowait()
    assert record["severityText"] == "DEBUG"
    assert record["severityNumber"] == 5
    assert record["body"] == {"stringValue": "verbose"}
    assert json.loads(capsys.readouterr().out.strip())["level"] == "debug"
