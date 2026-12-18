"""Request correlation and one-line JSON logs shared by the control and the gateway."""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone

_REQUEST_ID = re.compile(r"[0-9A-Fa-f-]{8,64}")


def request_id_from_headers(headers) -> str:
    """The client's x-amzn-requestid when it is a safe id, else a fresh UUIDv4."""
    for name, value in headers.items():
        if name.lower() == "x-amzn-requestid":
            candidate = str(value or "").strip()
            if _REQUEST_ID.fullmatch(candidate):
                return candidate
            break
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
