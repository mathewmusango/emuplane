---
applyTo: "control/**/*.py"
---

# Control plane

- Python 3.13–3.15; `ruff.toml` is the lint gate. Add no dependency without a reason; the image installs hash-pinned requirements.
- Dispatch by HTTP method. Do not rely on multiple inheritance to share same-named methods: `ControlHandler` and `GatewayHandler` both define `_principal`, and the wrong one silently wins.
- Read the request body once per request. A second read poisons the next keep-alive request.
- Nothing may `sys.exit` at import. A required setting is checked by `main()` before the store is touched.
- The gateway authenticates before forwarding. `EP_GATEWAY_AUTH=on` is the chart default: a verified control key is rewritten to the root marker, and IAM keys pass through untouched.
- Ports are fixed at 4570 (console and API) and 4571 (gateway). `EP_PORT` does not exist.
- The emulated AWS contract is upstream's: match its error codes and response shape, and keep response schemas narrower than storage.
- A new console route also needs an entry in `SPA_ROUTES`, or a full page load answers 404.
- Console actions are tested from both surfaces: the control route and a signed AWS client.
