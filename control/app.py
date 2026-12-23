#!/usr/bin/env python3
"""Control-plane entry: one port for the console and the gateway, or one role each."""

from __future__ import annotations

import signal
import sys
import threading
from http.server import ThreadingHTTPServer

from core.state import *  # noqa: F401,F403
from core import metrics, traces
from core.log_gate import emit
from core.observability import debug_line, log_exporter_settings, log_line, start_log_exporter
import api_token
import roles


def all_handler() -> type:
    """One port: `/api` and `/console` are the console's, every other path is the gateway's."""
    from gateway import GatewayHandler
    from web import ControlHandler

    class AllHandler(ControlHandler, GatewayHandler):
        # The gateway's reader, because an AWS client may send a chunked or `100-continue` body.
        _read_body = GatewayHandler._read_body

        def log_message(self, fmt: str, *args) -> None:
            line = fmt % args
            if "/readyz" in line or "/health" in line or "/metrics" in line or "/api/shell/io" in line:
                return
            log_line("control", line, self._console_request_id())

        def _serve(self, console, gateway):
            if is_console_request(self.path):
                return console(self)
            return gateway(self)

        def do_GET(self):
            return self._serve(ControlHandler.do_GET, GatewayHandler.do_GET)

        def do_HEAD(self):
            return self._serve(ControlHandler.do_GET, GatewayHandler.do_GET)

        def do_POST(self):
            return self._serve(ControlHandler.do_POST, GatewayHandler.do_GET)

        def do_DELETE(self):
            return self._serve(ControlHandler.do_DELETE, GatewayHandler.do_GET)

        def do_PUT(self):
            return self._unsupported()

        do_PATCH = do_PUT
        do_OPTIONS = do_PUT

        def _unsupported(self):
            """A method the console never serves: drain the body, then say so."""
            if is_console_request(self.path):
                self._body_buffer = None
                self._read_body()
                return self._json(405, {"error": "method not allowed"})
            return GatewayHandler.do_GET(self)

    return AllHandler


def endpoints(role: str) -> list[tuple[str, int, type]]:
    """The servers this role starts: one dispatcher for `all`, one each for a single role."""
    if role == "gateway":
        from gateway import GatewayHandler

        return [("gateway", GATEWAY_PORT, GatewayHandler)]
    if role == "web":
        from web import ControlHandler

        return [("control", CONTROL_PORT, ControlHandler)]
    return [("control", CONTROL_PORT, all_handler())]


def main() -> None:
    role = roles.from_argv(sys.argv[1:])
    missing = missing_settings()
    if missing:
        raise SystemExit(
            "control: missing required .env setting(s): " + ", ".join(missing)
        )
    # Validate the shared credential before the first store read: a split install that cannot
    # sign would fail every emulator call, so refuse now instead of answering 403 later.
    api_token.require_shared(role)
    try:
        wait_for_store()
    except (OSError, DynamoError) as exc:
        endpoint = getattr(getattr(DB, "dynamo", None), "endpoint", "") or "the store"
        emit(f"control: cannot reach the store at {endpoint}: {exc}")
        raise SystemExit(1)
    except StoreNotProvisioned as exc:
        emit(f"control: {exc}")
        raise SystemExit(1)
    rebound = reconcile_nodes()
    if rebound:
        emit(
            f"control: re-bound {rebound} bucket claim(s) to {primary_node()['name']}"
        )
    if role != "web":
        require_emulator_auth()
    load_sessions()
    metrics.configure(role=role, version=product_version())
    metrics.start_exporter()
    start_log_exporter()
    traces.start_exporter()
    debug_line(
        "control",
        "observability configured",
        role=role,
        metrics_export=metrics.exporter_settings() is not None,
        logs_export=log_exporter_settings() is not None,
        traces_export=traces.trace_exporter_settings() is not None,
    )
    # Only a process that serves the control API hashes the bearer token; the gateway does not.
    if role != "gateway" and api_token.apply():
        emit("control: bearer token set from the deployment's setting")
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    plan = endpoints(role)
    servers = [
        ThreadingHTTPServer(("0.0.0.0", port), handler)
        for _label, port, handler in plan
    ]
    # The health poll feeds the console's view of the emulator; a gateway-only process has none.
    if role != "gateway":
        # One health read before the first request, so About names the backend it actually fronts.
        poll_health()
        expire_accounts()

        def poller() -> None:
            while True:
                try:
                    poll_health()
                    refresh_registry()
                    expire_accounts()
                except Exception as exc:  # keep the poller alive
                    emit(f"poller error: {exc}")
                time.sleep(POLL_SECONDS)

        threading.Thread(target=poller, daemon=True).start()
    # The first server serves in this thread; the rest get their own.
    for server in servers[1:]:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    bound = ", ".join(
        f"{label} on :{server.server_address[1]}"
        for server, (label, _port, _handler) in zip(servers, plan)
    )
    emit(
        f"control: role {role} ({bound}), "
        f"{len(NODES)} nodes, bearer token {api_token.banner()}"
    )
    debug_line("control", "listening", role=role, bound=bound, nodes=len(NODES))
    servers[0].serve_forever()


if __name__ == "__main__":
    main()
