#!/usr/bin/env python3
"""Control-plane entry: start the console (:4570) and the gateway (:4571), or one of them."""

from __future__ import annotations

import signal
import sys
import threading
from http.server import ThreadingHTTPServer

from core.state import *  # noqa: F401,F403
import roles


def endpoints(role: str) -> list[tuple[str, int, type]]:
    """The servers this role starts: both for `all`, one each for a single role."""
    if role == "gateway":
        from gateway import GatewayHandler

        return [("gateway", GATEWAY_PORT, GatewayHandler)]
    if role == "web":
        from web import ControlHandler

        return [("control", CONTROL_PORT, ControlHandler)]
    from gateway import GatewayHandler
    from web import ControlHandler

    return [
        ("control", CONTROL_PORT, ControlHandler),
        ("gateway", GATEWAY_PORT, GatewayHandler),
    ]


def main() -> None:
    role = roles.from_argv(sys.argv[1:])
    missing = missing_settings()
    if missing:
        raise SystemExit(
            "control: missing required .env setting(s): " + ", ".join(missing)
        )
    try:
        wait_for_store()
    except (OSError, DynamoError) as exc:
        endpoint = getattr(getattr(DB, "dynamo", None), "endpoint", "") or "the store"
        print(f"control: cannot reach the store at {endpoint}: {exc}", flush=True)
        raise SystemExit(1)
    except StoreNotProvisioned as exc:
        print(f"control: {exc}", flush=True)
        raise SystemExit(1)
    rebound = reconcile_nodes()
    if rebound:
        print(
            f"control: re-bound {rebound} bucket claim(s) to {primary_node()['name']}",
            flush=True,
        )
    if role != "web":
        require_emulator_auth()
    load_sessions()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    servers = [
        ThreadingHTTPServer(("0.0.0.0", port), handler)
        for _label, port, handler in endpoints(role)
    ]
    # The health poll feeds the console's view of the emulator; a gateway-only process has none.
    if role != "gateway":
        # One health read before the first request, so About names the backend it actually fronts.
        poll_health()

        def poller() -> None:
            while True:
                try:
                    poll_health()
                    refresh_registry()
                except Exception as exc:  # keep the poller alive
                    print(f"poller error: {exc}", flush=True)
                time.sleep(POLL_SECONDS)

        threading.Thread(target=poller, daemon=True).start()
    # The first server serves in this thread; the rest get their own.
    for server in servers[1:]:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    bound = ", ".join(
        f"{label} on :{server.server_address[1]}"
        for server, (label, _port, _handler) in zip(servers, endpoints(role))
    )
    print(
        f"control: role {role} ({bound}), "
        f"{len(NODES)} nodes, bearer token {'set' if stored_token_hash() else 'unset'}",
        flush=True,
    )
    servers[0].serve_forever()


if __name__ == "__main__":
    main()
