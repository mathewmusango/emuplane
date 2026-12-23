"""Request correlation, one-line JSON logs and optional OTLP/HTTP JSON log export."""

from __future__ import annotations

import json
import os
import queue
import re
import threading
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone

from core import metrics, traces
from core.log_gate import debug_enabled, emit
from core.net import otlp_tls_context

LOG_BATCH_SIZE = 256
LOG_QUEUE_SIZE = 1000
_HEX_TRACE = re.compile(r"^[0-9a-f]{32}$")
_HEX_SPAN = re.compile(r"^[0-9a-f]{16}$")
_LOG_QUEUE: queue.Queue[dict] = queue.Queue(maxsize=LOG_QUEUE_SIZE)
_LOG_EXPORTER_STARTED = False
_LOG_START_LOCK = threading.Lock()


def request_id_from_headers(_headers) -> str:
    """A fresh UUIDv4; an incoming header is never reflected."""
    return str(uuid.uuid4())


def _otlp_value(value):
    if isinstance(value, bool):
        return {"boolValue": value}
    if isinstance(value, int):
        return {"intValue": str(value)}
    if isinstance(value, float):
        return {"doubleValue": value}
    if isinstance(value, str):
        return {"stringValue": value}
    return {"stringValue": json.dumps(value, separators=(",", ":"))}


def otlp_log_record(record: dict, observed_ns: int | None = None) -> dict:
    """One OTLP LogRecord from a `log_line` record."""
    observed = str(observed_ns if observed_ns is not None else time.time_ns())
    debug = record.get("level") == "debug"
    entry = {
        "timeUnixNano": observed,
        "observedTimeUnixNano": observed,
        "severityNumber": 5 if debug else 9,
        "severityText": "DEBUG" if debug else "INFO",
        "body": {"stringValue": str(record.get("message", ""))},
        "attributes": [
            {"key": key, "value": _otlp_value(value)}
            for key, value in record.items()
            if key not in ("ts", "message")
        ],
    }
    trace_id = record.get("trace_id")
    if isinstance(trace_id, str) and _HEX_TRACE.match(trace_id):
        entry["traceId"] = trace_id
    span_id = record.get("span_id")
    if isinstance(span_id, str) and _HEX_SPAN.match(span_id):
        entry["spanId"] = span_id
    return entry


def _write_log_record(record: dict) -> None:
    emit(json.dumps(record, separators=(",", ":")))
    if _LOG_EXPORTER_STARTED:
        try:
            _LOG_QUEUE.put_nowait(otlp_log_record(record))
        except queue.Full:
            pass


def log_line(logger: str, message: str, request_id: str = "", **fields) -> None:
    record = {
        "ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "logger": logger,
        "message": message,
    }
    if request_id:
        record["request_id"] = request_id
    span = traces.current()
    if span:
        record.setdefault("trace_id", span["trace_id"])
        record.setdefault("span_id", span["span_id"])
    record.update(fields)
    _write_log_record(record)


def debug_line(logger: str, message: str, request_id: str = "", **fields) -> None:
    """Emit a debug log event only when debug logging is enabled."""
    if not debug_enabled():
        return
    record = {
        "ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "level": "debug",
        "logger": logger,
        "message": message,
    }
    if request_id:
        record["request_id"] = request_id
    span = traces.current()
    if span:
        record.setdefault("trace_id", span["trace_id"])
        record.setdefault("span_id", span["span_id"])
    record.update(fields)
    _write_log_record(record)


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


def log_exporter_settings() -> dict | None:
    """The OTLP/HTTP JSON log exporter settings, or None when unset or disabled."""
    if _truthy(os.environ.get("OTEL_SDK_DISABLED", "")):
        return None
    exporter = os.environ.get("OTEL_LOGS_EXPORTER", "").strip().lower()
    if exporter not in ("", "otlp"):
        return None
    signal_endpoint = os.environ.get("OTEL_EXPORTER_OTLP_LOGS_ENDPOINT", "").strip()
    base = os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip()
    if not signal_endpoint and not base:
        if exporter != "otlp":
            return None
        base = "http://localhost:4318"
    endpoint = signal_endpoint or (base.rstrip("/") + "/v1/logs")
    protocol = (
        os.environ.get("OTEL_EXPORTER_OTLP_LOGS_PROTOCOL", "").strip().lower()
        or os.environ.get("OTEL_EXPORTER_OTLP_PROTOCOL", "").strip().lower()
        or "http/json"
    )
    if protocol != "http/json":
        return None
    return {
        "endpoint": endpoint,
        "headers": _export_headers(
            ("OTEL_EXPORTER_OTLP_LOGS_HEADERS", "OTEL_EXPORTER_OTLP_HEADERS")
        ),
        "timeout": _millis(
            ("OTEL_EXPORTER_OTLP_LOGS_TIMEOUT", "OTEL_EXPORTER_OTLP_TIMEOUT"), 10000
        ),
        "interval": _millis(("OTEL_BLRP_SCHEDULE_DELAY",), 5000),
    }


def otlp_logs_payload(records: list[dict]) -> dict:
    """One ExportLogsServiceRequest as OTLP/HTTP JSON."""
    return {
        "resourceLogs": [
            {
                "resource": {"attributes": metrics.resource_attributes()},
                "scopeLogs": [{"scope": metrics.scope(), "logRecords": list(records)}],
            }
        ]
    }


def export_logs_once(settings: dict | None, records: list[dict]) -> bool:
    """Send one OTLP/HTTP JSON log export; False when disabled or the collector refuses."""
    settings = settings or log_exporter_settings()
    if not settings or not records:
        return False
    body = json.dumps(otlp_logs_payload(records), separators=(",", ":")).encode()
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
        emit(f"logs: OTLP export failed: {exc}")
        return False
    return True


def start_log_exporter() -> bool:
    """Start the background OTLP log exporter when the environment enables it."""
    global _LOG_EXPORTER_STARTED
    with _LOG_START_LOCK:
        if _LOG_EXPORTER_STARTED:
            return True
        settings = log_exporter_settings()
        if not settings:
            return False
        _LOG_EXPORTER_STARTED = True

    def loop() -> None:
        batch: list[dict] = []
        deadline = time.monotonic() + settings["interval"]
        while True:
            wait = max(0.0, deadline - time.monotonic())
            try:
                batch.append(_LOG_QUEUE.get(timeout=wait))
            except queue.Empty:
                pass
            if batch and (len(batch) >= LOG_BATCH_SIZE or time.monotonic() >= deadline):
                export_logs_once(settings, batch)
                batch = []
                deadline = time.monotonic() + settings["interval"]

    threading.Thread(target=loop, name="emuplane-logs", daemon=True).start()
    return True
