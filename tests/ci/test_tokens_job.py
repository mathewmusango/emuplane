"""The auto token Secrets are written once and then left alone.

`mode: auto` renders a Job whose inline Python ensures `<release>-api-token` and
`<release>-control-token`, each holding the key `token`. It is get-first: an
upgrade (a new Job, because the name carries the image tag) must not rotate a
token, and a token that was deleted is the only one rewritten. This runs the
rendered script against a stand-in Kubernetes API, so the guarantee is exercised
rather than asserted in prose.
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
API_SECRET = "emuplane-api-token"
CONTROL_SECRET = "emuplane-control-token"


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

    def _name(self) -> str:
        return self.path.rstrip("/").rsplit("/", 1)[-1]

    def do_GET(self) -> None:
        record = self.server.records.get(self._name())
        if record is None:
            return self._send(404, {"kind": "Status", "reason": "NotFound"})
        return self._send(200, record)

    def do_POST(self) -> None:
        body = self._payload()
        self.server.writes += 1
        name = body["metadata"]["name"]
        body["metadata"]["resourceVersion"] = "1"
        self.server.records[name] = body
        return self._send(201, body)

    def do_PUT(self) -> None:
        body = self._payload()
        self.server.writes += 1
        name = body["metadata"]["name"]
        version = int(self.server.records[name]["metadata"]["resourceVersion"]) + 1
        body["metadata"]["resourceVersion"] = str(version)
        self.server.records[name] = body
        return self._send(200, body)


@pytest.fixture
def api():
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Api)
    server.records = {}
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
    assert set(api.records) == {API_SECRET, CONTROL_SECRET}
    for record in api.records.values():
        assert record["type"] == "Opaque"
        assert set(_values(record)) == {"token"}
        assert len(_values(record)["token"]) >= 32
    assert api.writes == 2
    tokens = {name: _values(record)["token"] for name, record in api.records.items()}

    # A new release re-runs the Job under a new name; it must read, not regenerate.
    second = _run(script, api)
    assert second.returncode == 0, second.stderr
    assert api.writes == 2
    assert {name: _values(record)["token"] for name, record in api.records.items()} == tokens
    assert second.stdout.count("already holds") == 2


def test_a_missing_token_is_the_only_one_rewritten(api):
    script = _token_script()
    assert _run(script, api).returncode == 0
    control = _values(api.records[CONTROL_SECRET])["token"]

    del api.records[API_SECRET]
    writes = api.writes

    result = _run(script, api)
    assert result.returncode == 0, result.stderr
    assert api.writes == writes + 1
    assert set(api.records) == {API_SECRET, CONTROL_SECRET}
    assert _values(api.records[CONTROL_SECRET])["token"] == control
    assert _values(api.records[API_SECRET])["token"]


def test_manual_tokens_render_no_generator_job():
    documents = _render(
        "--set", "global.tokens.api.secretName=my-api-token",
        "--set", "global.tokens.control.secretName=my-control-token",
    )
    assert not any(
        document["kind"] == "Job" and "tokens" in document["metadata"]["name"]
        for document in documents
    )
