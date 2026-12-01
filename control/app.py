#!/usr/bin/env python3
"""Control-plane entry: start the console (:4570) and the gateway (:4571), or one of them."""

from __future__ import annotations

import signal
import sys
import threading
from http.server import ThreadingHTTPServer

from core.state import *  # noqa: F401,F403
from gateway import GatewayHandler
from web import ControlHandler


def main() -> None:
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
    load_sessions()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    # One health read before the first request, so About names the backend it actually fronts.
    poll_health()
    control = ThreadingHTTPServer(("0.0.0.0", CONTROL_PORT), ControlHandler)
    gateway = ThreadingHTTPServer(("0.0.0.0", GATEWAY_PORT), GatewayHandler)
    threading.Thread(target=gateway.serve_forever, daemon=True).start()

    def poller() -> None:
        while True:
            try:
                poll_health()
                refresh_registry()
            except Exception as exc:  # keep the poller alive
                print(f"poller error: {exc}", flush=True)
            time.sleep(POLL_SECONDS)

    threading.Thread(target=poller, daemon=True).start()
    print(
        f"control on :{CONTROL_PORT}, gateway on :{GATEWAY_PORT}, "
        f"{len(NODES)} nodes, bearer token {'set' if stored_token_hash() else 'unset'}",
        flush=True,
    )
    control.serve_forever()


if __name__ == "__main__":
    main()
