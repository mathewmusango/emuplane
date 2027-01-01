"""Request spans with W3C trace-context propagation and an optional OTLP/HTTP JSON trace exporter."""

from __future__ import annotations

import contextvars
import json
import os
import queue
import re
import secrets
import threading
import time
import urllib.error
import urllib.request

from core import metrics
from core.log_gate import emit
from core.net import otlp_tls_context

SPAN_KIND_SERVER = 2
SPAN_KIND_CLIENT = 3
TRACE_BATCH_SIZE = 256
TRACE_QUEUE_SIZE = 1000
_TRACEPARENT = re.compile(r"^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$")
_ZERO_TRACE = "0" * 32
_ZERO_SPAN = "0" * 16
_QUEUE: queue.Queue[dict] = queue.Queue(maxsize=TRACE_QUEUE_SIZE)
_ACTIVE: contextvars.ContextVar[dict | None] = contextvars.ContextVar(
    "emuplane_span", default=None
)
_EXPORTER_STARTED = False
_START_LOCK = threading.Lock()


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


def _export_headers(names: tuple[str, ...]) -> dict[str, str]:
    raw = next(
        (os.environ.get(name, "").strip() for name in names if os.environ.get(name, "").strip()),
        "",
    )
    headers: dict[str, str] = {}
    for part in raw.split(","):
        key, sep, value = part.partition("=")
        if sep and key.strip():
            headers[key.strip()] = value.strip()
    return headers


def _header(headers, name: str) -> str:
    if not headers:
        return ""
    for key, value in headers.items():
        if key.lower() == name:
            return value
    return ""


def parse_traceparent(value: str) -> dict | None:
    """The trace id, parent span id and sampled flag of a W3C traceparent value."""
    match = _TRACEPARENT.match((value or "").strip().lower())
    if not match:
        return None
    version, trace_id, span_id, flags = match.groups()
    if version == "ff" or trace_id == _ZERO_TRACE or span_id == _ZERO_SPAN:
        return None
    return {"trace_id": trace_id, "span_id": span_id, "sampled": bool(int(flags, 16) & 1)}


def _sampler_ratio() -> float:
    raw = os.environ.get("OTEL_TRACES_SAMPLER_ARG", "1.0").strip()
    try:
        return min(1.0, max(0.0, float(raw)))
    except ValueError:
        return 1.0


def _sample(trace_id: str, parent: dict | None) -> bool:
    sampler = os.environ.get("OTEL_TRACES_SAMPLER", "").strip().lower() or "parentbased_always_on"
    if sampler.startswith("parentbased_"):
        if parent is not None:
            return parent["sampled"]
        sampler = sampler[len("parentbased_"):]
    if sampler == "always_off":
        return False
    if sampler == "always_on":
        return True
    if sampler == "traceidratio":
        return int(trace_id[-16:], 16) / float(1 << 64) < _sampler_ratio()
    return True


def current() -> dict | None:
    """The span active on this request, if any."""
    return _ACTIVE.get()


def traceparent_header() -> str:
    """The W3C traceparent value naming the active span, or empty when no span is active."""
    span = _ACTIVE.get()
    if not span:
        return ""
    flags = "01" if span.get("sampled") else "00"
    return f"00-{span['trace_id']}-{span['span_id']}-{flags}"


def start_span(surface: str, method: str, path: str, headers=None) -> dict | None:
    """Start a server span for one request; None when trace export is off."""
    if not _EXPORTER_STARTED:
        return None
    parent = parse_traceparent(_header(headers, "traceparent"))
    trace_id = parent["trace_id"] if parent else secrets.token_hex(16)
    span = {
        "surface": surface,
        "kind": SPAN_KIND_SERVER,
        "name": f"{(method or 'GET').upper()} {path or '/'}",
        "method": (method or "GET").upper(),
        "path": path or "/",
        "trace_id": trace_id,
        "span_id": secrets.token_hex(8),
        "parent_span_id": parent["span_id"] if parent else "",
        "sampled": _sample(trace_id, parent),
        "start_ns": time.time_ns(),
    }
    span["_token"] = _ACTIVE.set(span)
    return span


def start_client_span(
    surface: str,
    service: str,
    *,
    operation: str = "",
    method: str = "POST",
    path: str = "/",
) -> dict | None:
    """Start an outbound span as a child of the active one; None when trace export is off."""
    if not _EXPORTER_STARTED:
        return None
    parent = _ACTIVE.get()
    trace_id = parent["trace_id"] if parent else secrets.token_hex(16)
    span = {
        "surface": surface,
        "kind": SPAN_KIND_CLIENT,
        "name": operation or f"{service or 'emulator'} {(method or 'POST').upper()} {path or '/'}",
        "method": (method or "POST").upper(),
        "path": path or "/",
        "service": service,
        "operation": operation,
        "trace_id": trace_id,
        "span_id": secrets.token_hex(8),
        "parent_span_id": parent["span_id"] if parent else "",
        "sampled": parent["sampled"] if parent else _sample(trace_id, None),
        "start_ns": time.time_ns(),
    }
    span["_token"] = _ACTIVE.set(span)
    return span


def finish_span(
    span: dict | None,
    *,
    status: int = 0,
    service: str = "",
    account: str = "",
    region: str = "",
    operation: str = "",
) -> None:
    """End a span and queue it for export when sampled and enabled."""
    if not span:
        return
    token = span.pop("_token", None)
    if token is not None:
        try:
            _ACTIVE.reset(token)
        except ValueError:
            _ACTIVE.set(None)
    if not span.get("sampled"):
        return
    attributes = [
        {"key": "http.request.method", "value": {"stringValue": span["method"]}},
        {"key": "url.path", "value": {"stringValue": span["path"]}},
        {
            "key": "http.response.status_code",
            "value": {"intValue": str(int(status or 0))},
        },
        {"key": "emuplane.surface", "value": {"stringValue": span["surface"]}},
    ]
    for key, value in (
        ("emuplane.service", service or span.get("service", "")),
        ("emuplane.account", account),
        ("emuplane.region", region),
        ("emuplane.operation", operation or span.get("operation", "")),
    ):
        if value:
            attributes.append({"key": key, "value": {"stringValue": str(value)}})
    entry = {
        "traceId": span["trace_id"],
        "spanId": span["span_id"],
        "name": span["name"],
        "kind": span.get("kind", SPAN_KIND_SERVER),
        "startTimeUnixNano": str(span["start_ns"]),
        "endTimeUnixNano": str(time.time_ns()),
        "attributes": attributes,
        "status": {"code": 2} if int(status or 0) >= 500 else {},
    }
    if span["parent_span_id"]:
        entry["parentSpanId"] = span["parent_span_id"]
    try:
        _QUEUE.put_nowait(entry)
    except queue.Full:
        pass


def flush() -> int:
    """Export what is queued, synchronously; the count sent. For a one-shot process like bootstrap."""
    settings = trace_exporter_settings()
    batch: list[dict] = []
    while True:
        try:
            batch.append(_QUEUE.get_nowait())
        except queue.Empty:
            break
    if not settings or not batch:
        return 0
    sent = 0
    for start in range(0, len(batch), TRACE_BATCH_SIZE):
        chunk = batch[start:start + TRACE_BATCH_SIZE]
        if export_traces_once(settings, chunk):
            sent += len(chunk)
    return sent


def browser_traces_endpoint() -> str:
    """The OTLP/HTTP traces endpoint the console's browser exports to, or '' when unset."""
    if _truthy(os.environ.get("OTEL_SDK_DISABLED", "")):
        return ""
    return os.environ.get("EP_OTEL_BROWSER_ENDPOINT", "").strip()


def trace_exporter_settings() -> dict | None:
    """The OTLP/HTTP JSON trace exporter settings, or None when unset or disabled."""
    if _truthy(os.environ.get("OTEL_SDK_DISABLED", "")):
        return None
    exporter = os.environ.get("OTEL_TRACES_EXPORTER", "").strip().lower()
    if exporter not in ("", "otlp"):
        return None
    signal_endpoint = os.environ.get("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT", "").strip()
    base = os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip()
    if not signal_endpoint and not base:
        if exporter != "otlp":
            return None
        base = "http://localhost:4318"
    endpoint = signal_endpoint or (base.rstrip("/") + "/v1/traces")
    protocol = (
        os.environ.get("OTEL_EXPORTER_OTLP_TRACES_PROTOCOL", "").strip().lower()
        or os.environ.get("OTEL_EXPORTER_OTLP_PROTOCOL", "").strip().lower()
        or "http/json"
    )
    if protocol != "http/json":
        return None
    return {
        "endpoint": endpoint,
        "headers": _export_headers(
            ("OTEL_EXPORTER_OTLP_TRACES_HEADERS", "OTEL_EXPORTER_OTLP_HEADERS")
        ),
        "timeout": _millis(
            ("OTEL_EXPORTER_OTLP_TRACES_TIMEOUT", "OTEL_EXPORTER_OTLP_TIMEOUT"), 10000
        ),
        "interval": _millis(("OTEL_BSP_SCHEDULE_DELAY",), 5000),
    }


def otlp_spans_payload(spans: list[dict]) -> dict:
    """One ExportTraceServiceRequest as OTLP/HTTP JSON."""
    return {
        "resourceSpans": [
            {
                "resource": {"attributes": metrics.resource_attributes()},
                "scopeSpans": [{"scope": metrics.scope(), "spans": list(spans)}],
            }
        ]
    }


def export_traces_once(settings: dict | None, spans: list[dict]) -> bool:
    """Send one OTLP/HTTP JSON trace export; False when disabled or the collector refuses."""
    settings = settings or trace_exporter_settings()
    if not settings or not spans:
        return False
    body = json.dumps(otlp_spans_payload(spans), separators=(",", ":")).encode()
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
        emit(f"traces: OTLP export failed: {exc}")
        return False
    return True


def start_exporter() -> bool:
    """Start the background OTLP trace exporter when the environment enables it."""
    global _EXPORTER_STARTED
    with _START_LOCK:
        if _EXPORTER_STARTED:
            return True
        settings = trace_exporter_settings()
        if not settings:
            return False
        _EXPORTER_STARTED = True

    def loop() -> None:
        batch: list[dict] = []
        deadline = time.monotonic() + settings["interval"]
        while True:
            wait = max(0.0, deadline - time.monotonic())
            try:
                batch.append(_QUEUE.get(timeout=wait))
            except queue.Empty:
                pass
            if batch and (len(batch) >= TRACE_BATCH_SIZE or time.monotonic() >= deadline):
                export_traces_once(settings, batch)
                batch = []
                deadline = time.monotonic() + settings["interval"]

    threading.Thread(target=loop, name="emuplane-traces", daemon=True).start()
    return True
