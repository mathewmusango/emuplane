"""Request correlation and one-line JSON logs shared by the control and the gateway."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from core.log_gate import debug_enabled, emit


def request_id_from_headers(_headers) -> str:
    """A fresh UUIDv4; an incoming header is never reflected."""
    return str(uuid.uuid4())


def log_line(logger: str, message: str, request_id: str = "", **fields) -> None:
    record = {
        "ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "logger": logger,
        "message": message,
    }
    if request_id:
        record["request_id"] = request_id
    record.update(fields)
    emit(json.dumps(record, separators=(",", ":")))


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
    record.update(fields)
    emit(json.dumps(record, separators=(",", ":")))
