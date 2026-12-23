"""Request spans carry W3C trace context and export as OTLP/HTTP JSON."""

from __future__ import annotations

import json
import os

from conftest import s3
from core import metrics, observability, traces


def _clear_otel(monkeypatch) -> None:
    for name in [item for item in os.environ if item.startswith("OTEL_")]:
        monkeypatch.delenv(name, raising=False)


def _drain() -> None:
    while not traces._QUEUE.empty():
        traces._QUEUE.get_nowait()


def test_the_trace_exporter_is_disabled_without_environment(monkeypatch):
    _clear_otel(monkeypatch)
    assert traces.trace_exporter_settings() is None
    assert traces.start_exporter() is False


def test_the_trace_exporter_settings_read_the_standard_environment(monkeypatch):
    _clear_otel(monkeypatch)
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://collector:4318/")
    monkeypatch.setenv("OTEL_TRACES_EXPORTER", "otlp")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_HEADERS", "Authorization=Bearer test")
    monkeypatch.setenv("OTEL_BSP_SCHEDULE_DELAY", "3000")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_TIMEOUT", "5000")
    assert traces.trace_exporter_settings() == {
        "endpoint": "http://collector:4318/v1/traces",
        "headers": {"Authorization": "Bearer test"},
        "timeout": 5.0,
        "interval": 3.0,
    }
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT", "http://collector:4318/custom")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_TRACES_HEADERS", "X-Tenant=acme")
    settings = traces.trace_exporter_settings()
    assert settings["endpoint"] == "http://collector:4318/custom"
    assert settings["headers"] == {"X-Tenant": "acme"}
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_TRACES_PROTOCOL", "http/protobuf")
    assert traces.trace_exporter_settings() is None
    monkeypatch.delenv("OTEL_EXPORTER_OTLP_TRACES_PROTOCOL")
    monkeypatch.setenv("OTEL_TRACES_EXPORTER", "none")
    assert traces.trace_exporter_settings() is None
    monkeypatch.setenv("OTEL_TRACES_EXPORTER", "otlp")
    monkeypatch.setenv("OTEL_SDK_DISABLED", "true")
    assert traces.trace_exporter_settings() is None


def test_parse_traceparent_validates_the_w3c_shape():
    parsed = traces.parse_traceparent(
        "00-0123456789abcdef0123456789abcdef-0123456789abcdef-01"
    )
    assert parsed == {
        "trace_id": "0123456789abcdef0123456789abcdef",
        "span_id": "0123456789abcdef",
        "sampled": True,
    }
    assert traces.parse_traceparent("00-0123456789abcdef0123456789abcdef-0123456789abcdef-00")[
        "sampled"
    ] is False
    assert traces.parse_traceparent("bad") is None
    assert traces.parse_traceparent("ff-0123456789abcdef0123456789abcdef-0123456789abcdef-01") is None
    assert traces.parse_traceparent("00-" + "0" * 32 + "-0123456789abcdef-01") is None


def test_a_span_continues_an_incoming_trace_and_exports_attributes(monkeypatch):
    _clear_otel(monkeypatch)
    _drain()
    metrics.configure(role="gateway", version="9.9.9")
    monkeypatch.setattr(traces, "_EXPORTER_STARTED", True)
    parent = {"traceparent": "00-0123456789abcdef0123456789abcdef-1111111111111111-01"}
    span = traces.start_span("gateway", "GET", "/bucket", parent)
    assert traces.traceparent_header() == (
        f"00-0123456789abcdef0123456789abcdef-{span['span_id']}-01"
    )
    traces.finish_span(
        span, status=500, service="s3", account="111122223333", region="us-east-1"
    )
    assert traces.traceparent_header() == ""
    entry = traces._QUEUE.get_nowait()
    assert entry["traceId"] == "0123456789abcdef0123456789abcdef"
    assert entry["parentSpanId"] == "1111111111111111"
    assert entry["spanId"] == span["span_id"]
    assert entry["name"] == "GET /bucket"
    assert entry["kind"] == traces.SPAN_KIND_SERVER
    assert entry["status"] == {"code": 2}
    labels = {item["key"]: item["value"] for item in entry["attributes"]}
    assert labels["http.request.method"] == {"stringValue": "GET"}
    assert labels["url.path"] == {"stringValue": "/bucket"}
    assert labels["http.response.status_code"] == {"intValue": "500"}
    assert labels["emuplane.surface"] == {"stringValue": "gateway"}
    assert labels["emuplane.service"] == {"stringValue": "s3"}
    assert labels["emuplane.account"] == {"stringValue": "111122223333"}
    assert labels["emuplane.region"] == {"stringValue": "us-east-1"}
    assert "authorization" not in json.dumps(entry).lower()


def test_a_child_span_shares_the_trace_and_parent_span(monkeypatch):
    _clear_otel(monkeypatch)
    _drain()
    monkeypatch.setattr(traces, "_EXPORTER_STARTED", True)
    parent = traces.start_span("console", "GET", "/api/meta")
    header = traces.traceparent_header()
    child = traces.start_span("gateway", "GET", "/", {"Traceparent": header})
    assert child["trace_id"] == parent["trace_id"]
    assert child["parent_span_id"] == parent["span_id"]
    traces.finish_span(child, status=200)
    traces.finish_span(parent, status=200)
    entries = [traces._QUEUE.get_nowait(), traces._QUEUE.get_nowait()]
    assert {entry["traceId"] for entry in entries} == {parent["trace_id"]}
    child_entry = next(entry for entry in entries if entry["spanId"] == child["span_id"])
    assert child_entry["parentSpanId"] == parent["span_id"]
    assert child_entry["status"] == {}


def test_the_sampler_can_drop_traces_and_parentbased_follows_the_parent(monkeypatch):
    _clear_otel(monkeypatch)
    _drain()
    monkeypatch.setattr(traces, "_EXPORTER_STARTED", True)
    monkeypatch.setenv("OTEL_TRACES_SAMPLER", "always_off")
    span = traces.start_span("gateway", "GET", "/")
    traces.finish_span(span, status=200)
    assert traces._QUEUE.empty()
    monkeypatch.setenv("OTEL_TRACES_SAMPLER", "parentbased_always_on")
    unsampled = {"traceparent": "00-0123456789abcdef0123456789abcdef-1111111111111111-00"}
    span = traces.start_span("gateway", "GET", "/", unsampled)
    traces.finish_span(span, status=200)
    assert traces._QUEUE.empty()
    sampled = {"traceparent": "00-0123456789abcdef0123456789abcdef-1111111111111111-01"}
    span = traces.start_span("gateway", "GET", "/", sampled)
    traces.finish_span(span, status=200)
    assert traces._QUEUE.get_nowait()["parentSpanId"] == "1111111111111111"


def test_export_traces_once_posts_the_otlp_json_and_returns_false_on_failure(monkeypatch):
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

    monkeypatch.setattr(traces.urllib.request, "urlopen", fake_urlopen)
    settings = {
        "endpoint": "http://collector:4318/v1/traces",
        "headers": {"Authorization": "Bearer test"},
        "timeout": 2.5,
        "interval": 5.0,
    }
    spans = [{"traceId": "a" * 32, "spanId": "b" * 16, "name": "GET /"}]
    assert traces.export_traces_once(settings, spans) is True
    assert sent["url"] == "http://collector:4318/v1/traces"
    assert sent["headers"]["content-type"] == "application/json"
    assert sent["headers"]["authorization"] == "Bearer test"
    assert sent["timeout"] == 2.5
    payload = json.loads(sent["body"])
    assert payload["resourceSpans"][0]["scopeSpans"][0]["spans"] == spans
    monkeypatch.setattr(
        traces.urllib.request,
        "urlopen",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(OSError("refused")),
    )
    assert traces.export_traces_once(settings, spans) is False
    assert traces.export_traces_once(None, spans) is False
    assert traces.export_traces_once(settings, []) is False


def test_a_log_line_carries_the_active_trace_context(monkeypatch, capsys):
    _clear_otel(monkeypatch)
    _drain()
    monkeypatch.setattr(traces, "_EXPORTER_STARTED", True)
    span = traces.start_span("gateway", "GET", "/bucket")
    observability.log_line("gateway", "request", "req-1")
    record = json.loads(capsys.readouterr().out.strip())
    assert record["trace_id"] == span["trace_id"]
    assert record["span_id"] == span["span_id"]
    traces.finish_span(span, status=200)


def test_a_gateway_request_records_a_span(gateway, monkeypatch):
    _clear_otel(monkeypatch)
    _drain()
    monkeypatch.setattr(traces, "_EXPORTER_STARTED", True)
    assert s3(gateway, "GET", "/")[0] == 200
    entry = traces._QUEUE.get_nowait()
    assert entry["name"] == "GET /"
    labels = {item["key"]: item["value"] for item in entry["attributes"]}
    assert labels["http.response.status_code"] == {"intValue": "200"}
    assert labels["emuplane.surface"] == {"stringValue": "gateway"}
