#!/usr/bin/env bash
# Role smoke: run the first-setup image, then the gateway and console images against a
# live emulator, and prove each one answers. The images are named by the caller so the
# same script runs in the lab and in CI; the emulator tag comes from the compatibility
# chain, never typed here.

set -euo pipefail

DOCKER="${DOCKER:-docker}"
BOOTSTRAP_IMAGE="${BOOTSTRAP_IMAGE:-localhost/emuplane:bootstrap}"
GATEWAY_IMAGE="${GATEWAY_IMAGE:-localhost/emuplane:gateway}"
WEB_IMAGE="${WEB_IMAGE:-localhost/emuplane:web}"
STORE_ACCOUNT="${EP_STORE_ACCOUNT:-111111111111}"
STORE_REGION="${EP_STORE_REGION:-us-east-1}"
NETWORK="role-smoke"

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -z "${MINISTACK_IMAGE:-}" ]; then
  ceiling="$(python3 "$script_dir/release/compatibility.py" --ceiling)"
  MINISTACK_IMAGE="docker.io/ministackorg/ministack:${ceiling}-full"
fi

cleanup() {
  "$DOCKER" rm -f smoke-web smoke-gateway smoke-ministack >/dev/null 2>&1 || true
  "$DOCKER" network rm "$NETWORK" >/dev/null 2>&1 || true
}

dump_logs() {
  local name
  for name in smoke-ministack smoke-gateway smoke-web; do
    "$DOCKER" logs "$name" >&2 2>&1 || true
  done
}

on_exit() {
  local status=$?
  if [ "$status" -ne 0 ]; then
    dump_logs
  fi
  cleanup
  exit "$status"
}
trap on_exit EXIT

# wait_http <container> <url> [seconds]
wait_http() {
  local container=$1 url=$2 seconds=${3:-120} waited=0
  while [ "$waited" -lt "$seconds" ]; do
    if "$DOCKER" exec "$container" python3 -c \
      'import sys, urllib.request; urllib.request.urlopen(sys.argv[1], timeout=2)' "$url" \
      >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
    waited=$((waited + 2))
  done
  return 1
}

cleanup
"$DOCKER" network create "$NETWORK" >/dev/null

# The emulator, reachable only on the smoke network.
"$DOCKER" run -d --name smoke-ministack --network "$NETWORK" \
  -e AUTH=true -e PERSIST_STATE=1 -e STATE_DIR=/tmp/state \
  -e S3_PERSIST=1 -e S3_DATA_DIR=/tmp/s3 \
  "$MINISTACK_IMAGE" >/dev/null
# Readiness from a peer, not loopback: the health route answers inside the container
# before a second container can always connect, and the first-setup job connects once.
"$DOCKER" run -i --rm --network "$NETWORK" --entrypoint python3 "$BOOTSTRAP_IMAGE" - <<'PY'
import sys
import time
import urllib.request

for _ in range(60):
    try:
        with urllib.request.urlopen(
            "http://smoke-ministack:4566/_ministack/health", timeout=2
        ) as response:
            if response.status == 200:
                sys.exit(0)
    except OSError:
        pass
    time.sleep(2)
sys.exit("role smoke: the emulator never answered from the network")
PY

# First setup: creates the control's own DynamoDB tables against the emulator.
"$DOCKER" run --rm --network "$NETWORK" \
  -e EP_BACKEND_URL=http://smoke-ministack:4566 \
  -e "EP_STORE_ACCOUNT=$STORE_ACCOUNT" -e "EP_STORE_REGION=$STORE_REGION" \
  "$BOOTSTRAP_IMAGE"

# The gateway: the emulator's front door. Its own store calls go to the emulator it
# fronts, so they do not loop back to a server that has not bound its port yet.
"$DOCKER" run -d --name smoke-gateway --network "$NETWORK" \
  -e EP_BACKEND_URL=http://smoke-ministack:4566 \
  -e EP_STORE_URL=http://smoke-ministack:4566 \
  -e EP_GATEWAY_URL=http://smoke-gateway:4571 \
  -e EP_CONSOLE_URL=http://smoke-web:4570 \
  -e EP_STARTUP_WAIT_SECONDS=60 \
  "$GATEWAY_IMAGE" >/dev/null

# The console: its store and data calls go through the gateway, as a client's would.
web_ports=()
if [ "${ROLE_SMOKE_E2E:-0}" = "1" ]; then
  web_ports=(-p "127.0.0.1:${ROLE_SMOKE_WEB_PORT:-4570}:4570")
fi
"$DOCKER" run -d --name smoke-web --network "$NETWORK" "${web_ports[@]}" \
  -e EP_BACKEND_URL=http://smoke-ministack:4566 \
  -e EP_CLIENT_URL=http://smoke-gateway:4571 \
  -e EP_GATEWAY_URL=http://smoke-gateway:4571 \
  -e EP_CONSOLE_URL=http://smoke-web:4570 \
  -e EP_STARTUP_WAIT_SECONDS=60 \
  "$WEB_IMAGE" >/dev/null

# Readiness is true only when the emulator behind the console answers.
if ! wait_http smoke-web "http://127.0.0.1:4570/readyz"; then
  echo "role smoke: the console never became ready" >&2
  exit 1
fi

# The console serves its own liveness probe.
"$DOCKER" exec smoke-web python3 -c \
  'import urllib.request; urllib.request.urlopen("http://127.0.0.1:4570/health", timeout=5)' \
  >/dev/null

# The gateway forwards a client call: ListBuckets with a root key, trusted by name.
"$DOCKER" exec -i -e "SMOKE_ACCOUNT=$STORE_ACCOUNT" -e "SMOKE_REGION=$STORE_REGION" \
  smoke-gateway python3 - <<'PY'
import datetime
import os
import sys
import urllib.request

stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d")
credential = (
    f"Credential={os.environ['SMOKE_ACCOUNT']}/{stamp}/{os.environ['SMOKE_REGION']}"
    "/s3/aws4_request, SignedHeaders=host, Signature=local"
)
request = urllib.request.Request(
    "http://127.0.0.1:4571/",
    headers={"Authorization": f"AWS4-HMAC-SHA256 {credential}"},
)
with urllib.request.urlopen(request, timeout=10) as response:
    body = response.read().decode()
    if response.status != 200:
        sys.exit(f"the gateway answered {response.status}")
    if "ListAllMyBucketsResult" not in body:
        sys.exit(f"the gateway did not return a listing: {body[:200]}")
print("role smoke: the gateway forwarded ListBuckets")
PY

if [ "${ROLE_SMOKE_E2E:-0}" = "1" ]; then
  echo "role smoke: browser E2E against the split roles"
  (cd "$script_dir/../web" && EMUPLANE_E2E_URL="http://127.0.0.1:${ROLE_SMOKE_WEB_PORT:-4570}" npx playwright test)
fi
echo "role smoke: the gateway and the console ran against the emulator"
