"""Metrics are recorded per request and exposed on the Prometheus endpoint and OTLP payload."""

from __future__ import annotations

import base64
import http.client
import json
import os
import ssl

import pytest

from conftest import _serve, api, s3
from core import metrics


def _clear_otel(monkeypatch) -> None:
    for name in [item for item in os.environ if item.startswith("OTEL_")]:
        monkeypatch.delenv(name, raising=False)


def _get(host: str, path: str, headers: dict[str, str] | None = None) -> tuple[int, dict[str, str], str]:
    name, _, port = host.partition(":")
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    try:
        connection.request("GET", path, headers=headers or {})
        response = connection.getresponse()
        return (
            response.status,
            dict(response.getheaders()),
            response.read().decode("utf-8", errors="replace"),
        )
    finally:
        connection.close()


def _header(headers: dict[str, str], name: str) -> str:
    for key, value in headers.items():
        if key.lower() == name.lower():
            return value
    return ""


@pytest.fixture(autouse=True)
def _fresh_metrics():
    metrics.reset()
    metrics.configure(role="all", version="test")
    yield
    metrics.reset()


def test_the_console_endpoint_serves_prometheus_text_and_counts_requests(console):
    assert api(console, "GET", "/api/meta")[0] == 200
    assert _get(console, "/health")[0] == 200
    status, headers, body = _get(console, "/metrics")
    assert status == 200
    assert _header(headers, "Content-Type") == metrics.PROMETHEUS_CONTENT_TYPE
    assert (
        'emuplane_http_requests_total{method="GET",service="console",status="200",surface="console"} 1'
        in body
    )
    assert body.count("emuplane_http_requests_total{") == 1
    assert (
        'emuplane_http_request_duration_seconds_count{method="GET",service="console",surface="console"} 1'
        in body
    )
    assert (
        'emuplane_http_request_duration_seconds_bucket{le="+Inf",method="GET",service="console",surface="console"} 1'
        in body
    )
    assert 'emuplane_http_in_flight_requests{surface="console"} 0' in body
    assert 'emuplane_info{role="all",version="test"} 1' in body


def test_the_gateway_endpoint_counts_proxied_requests_but_not_its_own_scrape(gateway):
    status, _headers, _body = s3(gateway, "GET", "/")
    assert status == 200
    status, headers, body = _get(gateway, "/metrics")
    assert status == 200
    assert _header(headers, "Content-Type") == metrics.PROMETHEUS_CONTENT_TYPE
    assert (
        'emuplane_http_requests_total{method="GET",service="s3",status="200",surface="gateway"} 1'
        in body
    )
    assert body.count("emuplane_http_requests_total{") == 1
    assert 'emuplane_http_in_flight_requests{surface="gateway"} 0' in body


def test_the_monolith_serves_metrics_from_the_console_surface(control):
    server, port = _serve(control.all_handler())
    host = f"127.0.0.1:{port}"
    try:
        assert s3(host, "GET", "/")[0] == 200
        status, _headers, body = _get(host, "/metrics")
        assert status == 200
        assert (
            'emuplane_http_requests_total{method="GET",service="s3",status="200",surface="gateway"} 1'
            in body
        )
    finally:
        server.shutdown()


def test_the_metrics_token_is_opt_in_and_accepts_bearer_or_basic(console, monkeypatch):
    monkeypatch.delenv(metrics.TOKEN_ENV, raising=False)
    monkeypatch.delenv(metrics.TOKEN_FILE_ENV, raising=False)
    assert _get(console, "/metrics")[0] == 200

    monkeypatch.setenv(metrics.TOKEN_ENV, "s3cret")
    status, headers, body = _get(console, "/metrics")
    assert status == 401
    assert "Bearer" in _header(headers, "WWW-Authenticate")
    assert "emuplane_http_requests_total" not in body
    assert _get(console, "/metrics", {"Authorization": "Bearer wrong"})[0] == 401
    assert _get(console, "/metrics", {"Authorization": "Bearer s3cret"})[0] == 200
    basic = base64.b64encode(b"metrics:s3cret").decode()
    assert _get(console, "/metrics", {"Authorization": f"Basic {basic}"})[0] == 200
    assert _get(console, "/metrics", {"Authorization": "Basic not-base64"})[0] == 401
    assert "emuplane_http_requests_total{" not in metrics.render_prometheus()


def test_the_metrics_token_file_fails_closed_then_is_read(gateway, monkeypatch, tmp_path):
    monkeypatch.delenv(metrics.TOKEN_ENV, raising=False)
    monkeypatch.setenv(metrics.TOKEN_FILE_ENV, str(tmp_path / "missing"))
    assert _get(gateway, "/metrics")[0] == 401

    token = tmp_path / "token"
    token.write_text("file-secret\n", encoding="utf-8")
    monkeypatch.setenv(metrics.TOKEN_FILE_ENV, str(token))
    assert _get(gateway, "/metrics", {"Authorization": "Bearer file-secret"})[0] == 200

    monkeypatch.setenv(metrics.TOKEN_ENV, "env-secret")
    assert _get(gateway, "/metrics", {"Authorization": "Bearer env-secret"})[0] == 200
    assert _get(gateway, "/metrics")[0] == 401


def test_metrics_is_reserved_and_console_owned(state):
    assert state.is_console_request("/metrics")
    assert "metrics" in state.RESERVED_BUCKET_NAMES


def test_histogram_buckets_are_cumulative(console):
    metrics.record_http(surface="console", method="GET", service="console", status=200, duration=0.03)
    body = metrics.render_prometheus()
    assert 'le="0.005",method="GET",service="console",surface="console"} 0' in body
    assert 'le="0.025",method="GET",service="console",surface="console"} 0' in body
    assert 'le="0.05",method="GET",service="console",surface="console"} 1' in body
    assert 'emuplane_http_request_duration_seconds_sum{method="GET",service="console",surface="console"} 0.03' in body


def test_the_otlp_payload_carries_resource_scope_and_metric_shapes(monkeypatch):
    _clear_otel(monkeypatch)
    metrics.configure(role="gateway", version="9.9.9")
    metrics.record_http(surface="gateway", method="get", service="s3", status=200, duration=0.02)
    payload = metrics.otlp_payload(now_ns=1234567890)
    resource = payload["resourceMetrics"][0]
    attributes = {
        item["key"]: item["value"]["stringValue"]
        for item in resource["resource"]["attributes"]
    }
    assert attributes["service.name"] == "emuplane"
    assert attributes["service.version"] == "9.9.9"
    assert attributes["emuplane.role"] == "gateway"
    assert attributes["service.instance.id"]
    scope = resource["scopeMetrics"][0]
    assert scope["scope"] == {"name": "emuplane", "version": "9.9.9"}
    by_name = {metric["name"]: metric for metric in scope["metrics"]}
    request_sum = by_name[metrics.HTTP_REQUESTS]["sum"]
    assert request_sum["aggregationTemporality"] == "AGGREGATION_TEMPORALITY_CUMULATIVE"
    assert request_sum["isMonotonic"] is True
    point = request_sum["dataPoints"][0]
    labels = {
        item["key"]: item["value"]["stringValue"] for item in point["attributes"]
    }
    assert labels == {
        "method": "GET",
        "service": "s3",
        "status": "200",
        "surface": "gateway",
    }
    assert point["asInt"] == "1"
    assert point["timeUnixNano"] == "1234567890"
    histogram = by_name[metrics.HTTP_REQUEST_DURATION]["histogram"]["dataPoints"][0]
    assert histogram["count"] == "1"
    assert sum(int(value) for value in histogram["bucketCounts"]) == 1
    assert len(histogram["bucketCounts"]) == len(metrics.DURATION_BUCKETS) + 1
    assert len(histogram["explicitBounds"]) == len(metrics.DURATION_BUCKETS)
    assert metrics.HTTP_IN_FLIGHT in by_name
    assert metrics.INFO in by_name
    assert "authorization" not in json.dumps(payload).lower()


def test_the_exporter_is_disabled_without_environment(monkeypatch):
    _clear_otel(monkeypatch)
    assert metrics.exporter_settings() is None
    assert metrics.start_exporter() is False


def test_the_exporter_settings_read_the_standard_environment(monkeypatch):
    _clear_otel(monkeypatch)
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://collector:4318/")
    monkeypatch.setenv("OTEL_METRICS_EXPORTER", "otlp")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_HEADERS", "Authorization=Bearer test")
    monkeypatch.setenv("OTEL_METRIC_EXPORT_INTERVAL", "15000")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_TIMEOUT", "5000")
    settings = metrics.exporter_settings()
    assert settings == {
        "endpoint": "http://collector:4318/v1/metrics",
        "headers": {"Authorization": "Bearer test"},
        "timeout": 5.0,
        "interval": 15.0,
    }
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_METRICS_ENDPOINT", "http://collector:4318/custom")
    assert metrics.exporter_settings()["endpoint"] == "http://collector:4318/custom"


def test_the_exporter_is_off_when_disabled_or_the_protocol_is_unsupported(monkeypatch):
    _clear_otel(monkeypatch)
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://collector:4318")
    monkeypatch.setenv("OTEL_SDK_DISABLED", "true")
    assert metrics.exporter_settings() is None
    monkeypatch.delenv("OTEL_SDK_DISABLED")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_PROTOCOL", "http/protobuf")
    assert metrics.exporter_settings() is None

def test_export_once_posts_the_otlp_json_and_returns_false_on_failure(monkeypatch):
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

    monkeypatch.setattr(metrics.urllib.request, "urlopen", fake_urlopen)
    settings = {
        "endpoint": "http://collector:4318/v1/metrics",
        "headers": {"Authorization": "Bearer test"},
        "timeout": 2.5,
        "interval": 60.0,
    }
    metrics.record_http(surface="gateway", method="GET", service="s3", status=200, duration=0.01)
    assert metrics.export_once(settings) is True
    assert sent["url"] == "http://collector:4318/v1/metrics"
    assert sent["headers"]["content-type"] == "application/json"
    assert sent["headers"]["authorization"] == "Bearer test"
    assert sent["timeout"] == 2.5
    payload = json.loads(sent["body"])
    assert payload["resourceMetrics"][0]["scopeMetrics"][0]["metrics"]

    monkeypatch.setattr(
        metrics.urllib.request, "urlopen", lambda *_args, **_kwargs: (_ for _ in ()).throw(OSError("refused"))
    )
    assert metrics.export_once(settings) is False
    assert metrics.export_once(None) is False


def test_the_otlp_tls_context_can_skip_verification(monkeypatch):
    from core import net

    monkeypatch.delenv("EP_OTEL_TLS_VERIFY", raising=False)
    monkeypatch.delenv("OTEL_EXPORTER_OTLP_CERTIFICATE", raising=False)
    assert net.otlp_tls_verify() is True
    assert net.otlp_tls_context().verify_mode == ssl.CERT_REQUIRED
    monkeypatch.setenv("EP_OTEL_TLS_VERIFY", "off")
    assert net.otlp_tls_verify() is False
    context = net.otlp_tls_context()
    assert context.verify_mode == ssl.CERT_NONE
    assert context.check_hostname is False
