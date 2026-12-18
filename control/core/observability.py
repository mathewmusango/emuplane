"""Request correlation and one-line JSON logs shared by the control and the gateway."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone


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
    print(json.dumps(record, separators=(",", ":")), flush=True)
