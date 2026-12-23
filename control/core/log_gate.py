"""Server stdout gate: `EP_LOG_STDOUT=off` suppresses stdout without stopping OTLP log export."""

from __future__ import annotations

import os

_OFF = {"0", "false", "no", "off"}


def stdout_enabled() -> bool:
    """Whether server diagnostics are written to stdout (default on)."""
    return os.environ.get("EP_LOG_STDOUT", "").strip().lower() not in _OFF


def debug_enabled() -> bool:
    """Whether verbose debug log events are emitted (`EP_LOG_LEVEL=debug` or `EP_DEBUG=true`)."""
    level = os.environ.get("EP_LOG_LEVEL", "").strip().lower()
    if level:
        return level in {"debug", "trace"}
    return os.environ.get("EP_DEBUG", "").strip().lower() in {"1", "true", "yes", "on"}


def emit(*args, **kwargs) -> None:
    """Print one server diagnostic unless `EP_LOG_STDOUT` disables stdout."""
    if stdout_enabled():
        kwargs.setdefault("flush", True)
        print(*args, **kwargs)
