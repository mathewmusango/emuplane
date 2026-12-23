"""Process-local metrics: OpenTelemetry metric names, a Prometheus scrape view and optional OTLP/HTTP JSON export."""

from __future__ import annotations

import base64
import binascii
import bisect
import hmac
import json
import os
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from core.log_gate import emit
from core.net import otlp_tls_context

PROMETHEUS_CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8"
EXCLUDED_PATHS = frozenset({"/health", "/readyz", "/metrics"})
TOKEN_ENV = "EP_METRICS_TOKEN"
TOKEN_FILE_ENV = "EP_METRICS_TOKEN_FILE"
DURATION_BUCKETS = (0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0)

HTTP_REQUESTS = "emuplane.http.requests"
HTTP_REQUEST_DURATION = "emuplane.http.request.duration"
HTTP_IN_FLIGHT = "emuplane.http.in_flight_requests"
INFO = "emuplane.info"

REQUEST_DESCRIPTION = "HTTP requests received by Emuplane."
DURATION_DESCRIPTION = "HTTP request duration in seconds."
IN_FLIGHT_DESCRIPTION = "HTTP requests currently being served."
INFO_DESCRIPTION = "Emuplane build information."

PROMETHEUS_REQUESTS = "emuplane_http_requests_total"
PROMETHEUS_DURATION = "emuplane_http_request_duration_seconds"
PROMETHEUS_IN_FLIGHT = "emuplane_http_in_flight_requests"
PROMETHEUS_INFO = "emuplane_info"

SURFACES = ("console", "gateway")
_START_NS = time.time_ns()
_INSTANCE_ID = uuid.uuid4().hex
_LOCK = threading.RLock()
_REQUESTS: dict[tuple[tuple[str, str], ...], int] = {}
_DURATIONS: dict[tuple[tuple[str, str], ...], dict] = {}
_IN_FLIGHT: dict[str, int] = {surface: 0 for surface in SURFACES}
_INFO: dict[str, str] = {"role": "all", "version": "dev"}
_EXPORTER_STARTED = False
_TOKEN_FILE_WARNED: set[str] = set()


def configure(*, role: str, version: str) -> None:
    """Set the role and version every metric carries."""
    with _LOCK:
        _INFO["role"] = role or "all"
        _INFO["version"] = version or "dev"


def _auth_config() -> tuple[bool, str]:
    """Whether auth is configured and the token to compare; a configured file that cannot be read fails closed."""
    token = os.environ.get(TOKEN_ENV, "").strip()
    if token:
        return True, token
    path = os.environ.get(TOKEN_FILE_ENV, "").strip()
    if not path:
        return False, ""
    try:
        return True, Path(path).read_text(encoding="utf-8").strip()
    except OSError as exc:
        with _LOCK:
            if path not in _TOKEN_FILE_WARNED:
                _TOKEN_FILE_WARNED.add(path)
                emit(f"metrics: cannot read {TOKEN_FILE_ENV} at {path}: {exc}")
        return True, ""


def authorized(header: str) -> bool:
    """Opt-in metrics auth: empty settings leave the endpoint open, a token accepts Bearer or Basic."""
    configured, token = _auth_config()
    if not configured:
        return True
    if not token:
        return False
    scheme, _, credential = (header or "").strip().partition(" ")
    scheme = scheme.lower()
    credential = credential.strip()
    if scheme == "bearer":
        return hmac.compare_digest(credential, token)
    if scheme == "basic":
        try:
            decoded = base64.b64decode(credential, validate=True).decode("utf-8")
        except (binascii.Error, ValueError, UnicodeDecodeError):
            return False
        _user, sep, password = decoded.partition(":")
        return bool(sep) and hmac.compare_digest(password, token)
    return False


def http_response(header: str) -> tuple[int, list[tuple[str, str]], bytes]:
    """The `/metrics` HTTP answer: Prometheus text, or the opt-in token challenge."""
    if not authorized(header):
        return (
            401,
            [
                ("Content-Type", "text/plain; charset=utf-8"),
                ("WWW-Authenticate", 'Bearer realm="emuplane-metrics"'),
                ("Cache-Control", "no-store"),
            ],
            b"authentication required\n",
        )
    return (
        200,
        [
            ("Content-Type", PROMETHEUS_CONTENT_TYPE),
            ("Cache-Control", "no-store"),
        ],
        render_prometheus().encode(),
    )


def reset() -> None:
    """Drop all recorded samples."""
    with _LOCK:
        _REQUESTS.clear()
        _DURATIONS.clear()
        _IN_FLIGHT.clear()
        _IN_FLIGHT.update({surface: 0 for surface in SURFACES})


def inc_in_flight(surface: str) -> None:
    with _LOCK:
        _IN_FLIGHT[surface] = _IN_FLIGHT.get(surface, 0) + 1


def dec_in_flight(surface: str) -> None:
    with _LOCK:
        _IN_FLIGHT[surface] = max(0, _IN_FLIGHT.get(surface, 0) - 1)


def _labels(**values) -> tuple[tuple[str, str], ...]:
    return tuple(sorted((str(key), str(value)) for key, value in values.items() if value is not None))


def record_http(*, surface: str, method: str, service: str, status: int, duration: float) -> None:
    """Record one completed HTTP request."""
    service = service or "other"
    method = (method or "UNKNOWN").upper()
    seconds = max(0.0, float(duration))
    request_labels = _labels(surface=surface, service=service, method=method, status=int(status or 0))
    duration_labels = _labels(surface=surface, service=service, method=method)
    with _LOCK:
        _REQUESTS[request_labels] = _REQUESTS.get(request_labels, 0) + 1
        state = _DURATIONS.get(duration_labels)
        if state is None:
            state = {"counts": [0] * (len(DURATION_BUCKETS) + 1), "sum": 0.0, "count": 0}
            _DURATIONS[duration_labels] = state
        state["counts"][bisect.bisect_left(DURATION_BUCKETS, seconds)] += 1
        state["sum"] += seconds
        state["count"] += 1


def _escape(value: str) -> str:
    return str(value).replace("\\", "\\\\").replace("\n", "\\n").replace('"', '\\"')


def _prom_labels(labels: tuple[tuple[str, str], ...]) -> str:
    if not labels:
        return ""
    joined = ",".join(f'{key}="{_escape(value)}"' for key, value in labels)
    return "{" + joined + "}"


def _number(value) -> str:
    if isinstance(value, int):
        return str(value)
    return format(float(value), ".12g")


def render_prometheus() -> str:
    """The Prometheus text exposition of every recorded metric."""
    with _LOCK:
        requests = sorted(_REQUESTS.items())
        durations = [
            (labels, {"counts": list(state["counts"]), "sum": state["sum"], "count": state["count"]})
            for labels, state in sorted(_DURATIONS.items())
        ]
        in_flight = sorted(_IN_FLIGHT.items())
        info = dict(_INFO)
    lines = [
        f"# HELP {PROMETHEUS_REQUESTS} {REQUEST_DESCRIPTION}",
        f"# TYPE {PROMETHEUS_REQUESTS} counter",
    ]
    for labels, count in requests:
        lines.append(f"{PROMETHEUS_REQUESTS}{_prom_labels(labels)} {_number(count)}")
    lines += [
        f"# HELP {PROMETHEUS_DURATION} {DURATION_DESCRIPTION}",
        f"# TYPE {PROMETHEUS_DURATION} histogram",
    ]
    for labels, state in durations:
        cumulative = 0
        for index, bound in enumerate(DURATION_BUCKETS):
            cumulative += state["counts"][index]
            bucket = tuple(sorted(labels + (("le", _number(bound)),)))
            lines.append(f"{PROMETHEUS_DURATION}_bucket{_prom_labels(bucket)} {_number(cumulative)}")
        cumulative += state["counts"][len(DURATION_BUCKETS)]
        bucket = tuple(sorted(labels + (("le", "+Inf"),)))
        lines.append(f"{PROMETHEUS_DURATION}_bucket{_prom_labels(bucket)} {_number(cumulative)}")
        lines.append(f"{PROMETHEUS_DURATION}_sum{_prom_labels(labels)} {_number(state['sum'])}")
        lines.append(f"{PROMETHEUS_DURATION}_count{_prom_labels(labels)} {_number(state['count'])}")
    lines += [
        f"# HELP {PROMETHEUS_IN_FLIGHT} {IN_FLIGHT_DESCRIPTION}",
        f"# TYPE {PROMETHEUS_IN_FLIGHT} gauge",
    ]
    for surface, value in in_flight:
        lines.append(f"{PROMETHEUS_IN_FLIGHT}{_prom_labels((('surface', surface),))} {_number(value)}")
    lines += [
        f"# HELP {PROMETHEUS_INFO} {INFO_DESCRIPTION}",
        f"# TYPE {PROMETHEUS_INFO} gauge",
    ]
    info_labels = tuple(sorted((key, value) for key, value in info.items()))
    lines.append(f"{PROMETHEUS_INFO}{_prom_labels(info_labels)} 1")
    return "\n".join(lines) + "\n"


def _truthy(value: str) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


def _millis(names: tuple[str, ...], default: int) -> float:
    for name in names:
        raw = os.environ.get(name, "").strip()
        if not raw:
            continue
        try:
            value = int(raw)
        except ValueError:
            continue
        if value > 0:
            return value / 1000.0
    return default / 1000.0


def _export_headers() -> dict[str, str]:
    names = ("OTEL_EXPORTER_OTLP_METRICS_HEADERS", "OTEL_EXPORTER_OTLP_HEADERS")
    raw = next((os.environ.get(name, "").strip() for name in names if os.environ.get(name, "").strip()), "")
    headers: dict[str, str] = {}
    for part in raw.split(","):
        key, sep, value = part.partition("=")
        if sep and key.strip():
            headers[key.strip()] = value.strip()
    return headers


def exporter_settings() -> dict | None:
    """The OTLP/HTTP JSON exporter configuration, or None when it is disabled."""
    if _truthy(os.environ.get("OTEL_SDK_DISABLED", "")):
        return None
    exporter = os.environ.get("OTEL_METRICS_EXPORTER", "").strip().lower()
    if exporter not in ("", "otlp"):
        return None
    signal_endpoint = os.environ.get("OTEL_EXPORTER_OTLP_METRICS_ENDPOINT", "").strip()
    base = os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip()
    if not signal_endpoint and not base:
        if exporter != "otlp":
            return None
        base = "http://localhost:4318"
    endpoint = signal_endpoint or (base.rstrip("/") + "/v1/metrics")
    protocol = (
        os.environ.get("OTEL_EXPORTER_OTLP_METRICS_PROTOCOL", "").strip().lower()
        or os.environ.get("OTEL_EXPORTER_OTLP_PROTOCOL", "").strip().lower()
        or "http/json"
    )
    if protocol != "http/json":
        return None
    return {
        "endpoint": endpoint,
        "headers": _export_headers(),
        "timeout": _millis(("OTEL_EXPORTER_OTLP_METRICS_TIMEOUT", "OTEL_EXPORTER_OTLP_TIMEOUT"), 10000),
        "interval": _millis(("OTEL_METRIC_EXPORT_INTERVAL",), 60000),
    }


def resource_attributes() -> list[dict]:
    """The OTLP resource attributes shared by metrics and logs."""
    return _resource_attributes()


def scope() -> dict:
    """The OTLP instrumentation scope shared by metrics and logs."""
    with _LOCK:
        return {"name": "emuplane", "version": _INFO["version"]}


def _resource_attributes() -> list[dict]:
    merged: dict[str, str] = {}
    for part in os.environ.get("OTEL_RESOURCE_ATTRIBUTES", "").split(","):
        key, sep, value = part.partition("=")
        if sep and key.strip():
            merged[key.strip()] = value.strip()
    service_name = os.environ.get("OTEL_SERVICE_NAME", "").strip()
    if service_name:
        merged["service.name"] = service_name
    elif "service.name" not in merged:
        merged["service.name"] = "emuplane"
    merged["service.version"] = _INFO["version"]
    merged["service.instance.id"] = _INSTANCE_ID
    merged["emuplane.role"] = _INFO["role"]
    return [
        {"key": key, "value": {"stringValue": value}}
        for key, value in sorted(merged.items())
    ]


def _otlp_attributes(labels: tuple[tuple[str, str], ...]) -> list[dict]:
    return [{"key": key, "value": {"stringValue": value}} for key, value in labels]


def otlp_payload(now_ns: int | None = None) -> dict:
    """One ExportMetricsServiceRequest as OTLP/HTTP JSON."""
    at = str(now_ns if now_ns is not None else time.time_ns())
    started = str(_START_NS)
    with _LOCK:
        requests = sorted(_REQUESTS.items())
        durations = [
            (labels, {"counts": list(state["counts"]), "sum": state["sum"], "count": state["count"]})
            for labels, state in sorted(_DURATIONS.items())
        ]
        in_flight = sorted(_IN_FLIGHT.items())
        info = dict(_INFO)
    metrics: list[dict] = []
    if requests:
        metrics.append(
            {
                "name": HTTP_REQUESTS,
                "description": REQUEST_DESCRIPTION,
                "unit": "{request}",
                "sum": {
                    "dataPoints": [
                        {
                            "attributes": _otlp_attributes(labels),
                            "startTimeUnixNano": started,
                            "timeUnixNano": at,
                            "asInt": str(count),
                        }
                        for labels, count in requests
                    ],
                    "aggregationTemporality": "AGGREGATION_TEMPORALITY_CUMULATIVE",
                    "isMonotonic": True,
                },
            }
        )
    if durations:
        metrics.append(
            {
                "name": HTTP_REQUEST_DURATION,
                "description": DURATION_DESCRIPTION,
                "unit": "s",
                "histogram": {
                    "dataPoints": [
                        {
                            "attributes": _otlp_attributes(labels),
                            "startTimeUnixNano": started,
                            "timeUnixNano": at,
                            "count": str(state["count"]),
                            "sum": state["sum"],
                            "bucketCounts": [str(value) for value in state["counts"]],
                            "explicitBounds": list(DURATION_BUCKETS),
                        }
                        for labels, state in durations
                    ],
                    "aggregationTemporality": "AGGREGATION_TEMPORALITY_CUMULATIVE",
                },
            }
        )
    metrics.append(
        {
            "name": HTTP_IN_FLIGHT,
            "description": IN_FLIGHT_DESCRIPTION,
            "unit": "{request}",
            "gauge": {
                "dataPoints": [
                    {
                        "attributes": _otlp_attributes((("surface", surface),)),
                        "timeUnixNano": at,
                        "asInt": str(value),
                    }
                    for surface, value in in_flight
                ]
            },
        }
    )
    info_labels = tuple(sorted((key, value) for key, value in info.items()))
    metrics.append(
        {
            "name": INFO,
            "description": INFO_DESCRIPTION,
            "unit": "1",
            "gauge": {
                "dataPoints": [
                    {
                        "attributes": _otlp_attributes(info_labels),
                        "timeUnixNano": at,
                        "asInt": "1",
                    }
                ]
            },
        }
    )
    return {
        "resourceMetrics": [
            {
                "resource": {"attributes": _resource_attributes()},
                "scopeMetrics": [
                    {
                        "scope": {"name": "emuplane", "version": info["version"]},
                        "metrics": metrics,
                    }
                ],
            }
        ]
    }


def export_once(settings: dict | None = None) -> bool:
    """Send one OTLP/HTTP JSON export; False when disabled or the collector refuses."""
    settings = settings or exporter_settings()
    if not settings:
        return False
    body = json.dumps(otlp_payload(), separators=(",", ":")).encode()
    headers = {"Content-Type": "application/json"}
    headers.update(settings.get("headers") or {})
    request = urllib.request.Request(
        settings["endpoint"], data=body, headers=headers, method="POST"
    )
    try:
        context = otlp_tls_context() if settings["endpoint"].startswith("https://") else None
        with urllib.request.urlopen(
            request, timeout=settings["timeout"], context=context
        ) as response:
            response.read()
    except (OSError, urllib.error.URLError, ValueError) as exc:
        emit(f"metrics: OTLP export failed: {exc}")
        return False
    return True


def start_exporter() -> bool:
    """Start the background OTLP exporter when the environment enables it."""
    global _EXPORTER_STARTED
    if _EXPORTER_STARTED:
        return True
    settings = exporter_settings()
    if not settings:
        return False
    _EXPORTER_STARTED = True

    def loop() -> None:
        while True:
            time.sleep(settings["interval"])
            export_once(settings)

    threading.Thread(target=loop, name="emuplane-metrics", daemon=True).start()
    return True
