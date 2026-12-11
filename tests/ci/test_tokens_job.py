"""The auto token Secret is written once and then left alone.

`mode: auto` renders a Job whose inline Python ensures `<release>-tokens`. It is get-first:
an upgrade (a new Job, because the name carries the image tag) must not rotate the token, and
a key added later must not disturb the key that was already there. This runs the rendered script
against a stand-in Kubernetes API, so the guarantee is exercised rather than asserted in prose.
"""

from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
CHART = ROOT / "charts" / "emuplane"


def _render(*settings: str) -> list[dict]:
    helm = shutil.which("helm")
    if helm is None:
        pytest.skip("helm is not installed")
    result = subprocess.run(
        [helm, "template", "emuplane", str(CHART), "--set", "global.backend.host=ministack:4566", *settings],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    return [document for document in yaml.safe_load_all(result.stdout) if document]


def _token_script(*settings: str) -> str:
    job = next(
        document
        for document in _render(*settings)
        if document["kind"] == "Job" and "tokens" in document["metadata"]["name"]
    )
    return job["spec"]["template"]["spec"]["containers"][0]["command"][-1]


class _Api(BaseHTTPRequestHandler):
    def log_message(self, *args) -> None:  # keep the test output readable
        pass

    def _payload(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(length) or b"{}") if length else {}

    def _send(self, code: int, payload: dict | None = None) -> None:
        body = json.dumps(payload).encode() if payload is not None else b""
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.server.record is None:
            return self._send(404, {"kind": "Status", "reason": "NotFound"})
        return self._send(200, self.server.record)

    def do_POST(self) -> None:
        body = self._payload()
        self.server.writes += 1
        body.setdefault("metadata", {})["resourceVersion"] = "1"
        self.server.record = body
        return self._send(201, body)

    def do_PUT(self) -> None:
        body = self._payload()
        self.server.writes += 1
        version = int(self.server.record["metadata"]["resourceVersion"]) + 1
        body.setdefault("metadata", {})["resourceVersion"] = str(version)
        self.server.record = body
        return self._send(200, body)


@pytest.fixture
def api():
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Api)
    server.record = None
    server.writes = 0
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield server
    server.shutdown()


def _run(script: str, server) -> subprocess.CompletedProcess:
    env = dict(os.environ)
    env.update(
        {
            "EP_KUBERNETES_API": f"http://127.0.0.1:{server.server_address[1]}",
            "EP_KUBERNETES_NAMESPACE": "ns",
            "EP_KUBERNETES_TOKEN": "sa-token",
            "EP_KUBERNETES_SA_DIR": "/nonexistent-serviceaccount",
        }
    )
    return subprocess.run(
        [sys.executable, "-c", script], capture_output=True, text=True, env=env
    )


def _values(record: dict) -> dict[str, str]:
    return {key: base64.b64decode(value).decode() for key, value in record["data"].items()}


def test_auto_tokens_are_written_once_and_do_not_rotate(api):
    script = _token_script()

    first = _run(script, api)
    assert first.returncode == 0, first.stderr
    values = _values(api.record)
    assert set(values) == {"api", "control"}
    assert all(len(value) >= 32 for value in values.values())
    assert api.writes == 1

    # A new release re-runs the Job under a new name; it must read, not regenerate.
    second = _run(script, api)
    assert second.returncode == 0, second.stderr
    assert api.writes == 1
    assert _values(api.record) == values
    assert "already holds" in second.stdout


def test_adding_a_later_key_keeps_the_existing_one(api):
    script = _token_script()
    assert _run(script, api).returncode == 0
    values = _values(api.record)

    # A token switched from manual to auto: the Job fills only the missing key.
    del api.record["data"]["api"]
    writes = api.writes

    result = _run(script, api)
    assert result.returncode == 0, result.stderr
    assert api.writes == writes + 1
    updated = _values(api.record)
    assert updated["control"] == values["control"]
    assert updated["api"] and updated["api"] != ""


def test_manual_tokens_render_no_generator_job():
    documents = _render(
        "--set", "global.tokens.api.mode=manual",
        "--set", "global.tokens.api.token=a-token",
        "--set", "global.tokens.control.mode=manual",
        "--set", "global.tokens.control.token=a-control-token",
    )
    assert not any(
        document["kind"] == "Job" and "tokens" in document["metadata"]["name"]
        for document in documents
    )
