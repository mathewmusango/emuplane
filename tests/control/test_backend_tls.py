"""The emulator may serve HTTPS; the control verifies its certificate only when asked."""

from __future__ import annotations

import datetime
import http.client
import http.server
import ssl
import threading
from urllib.parse import urlsplit

import pytest

import signed
from core import net


def _certificate(directory):
    """A self-signed certificate, the shape MiniStack generates when USE_SSL=1."""
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "ministack")])
    now = datetime.datetime.now(datetime.timezone.utc)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(minutes=1))
        .not_valid_after(now + datetime.timedelta(days=1))
        .sign(key, hashes.SHA256())
    )
    certfile = directory / "tls.crt"
    keyfile = directory / "tls.key"
    certfile.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
    keyfile.write_bytes(
        key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.TraditionalOpenSSL,
            serialization.NoEncryption(),
        )
    )
    return certfile, keyfile


class _Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 - the stdlib's name
        self.send_response(200)
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *_args):
        pass


@pytest.fixture
def tls_emulator(tmp_path):
    certfile, keyfile = _certificate(tmp_path)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certfile, keyfile)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"https://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()


def test_the_scheme_picks_the_connection_and_the_host_carries_the_default_port():
    assert isinstance(net.connection(urlsplit("http://ministack:4566"), 1), http.client.HTTPConnection)
    https = net.connection(urlsplit("https://ministack"), 1)
    assert isinstance(https, http.client.HTTPSConnection)
    assert https.port == 443
    assert net.url_host(urlsplit("https://ministack")) == "ministack:443"
    assert net.url_host(urlsplit("http://ministack")) == "ministack:80"


def test_verification_is_off_for_the_self_signed_default(monkeypatch):
    monkeypatch.delenv("EP_BACKEND_TLS_VERIFY", raising=False)
    context = net._tls_context()
    assert context.verify_mode == ssl.CERT_NONE
    assert context.check_hostname is False


def test_verify_on_checks_the_certificate(monkeypatch):
    monkeypatch.setenv("EP_BACKEND_TLS_VERIFY", "on")
    context = net._tls_context()
    assert context.verify_mode == ssl.CERT_REQUIRED
    assert context.check_hostname is True


def test_a_self_signed_emulator_answers_by_default(monkeypatch, tls_emulator):
    monkeypatch.delenv("EP_BACKEND_TLS_VERIFY", raising=False)
    status, _headers, body = signed.request_bytes(
        tls_emulator, "s3", "111111111111", "us-east-1", "GET", "/"
    )
    assert status == 200, body


def test_verify_on_refuses_a_self_signed_certificate(monkeypatch, tls_emulator):
    monkeypatch.setenv("EP_BACKEND_TLS_VERIFY", "on")
    status, _headers, body = signed.request_bytes(
        tls_emulator, "s3", "111111111111", "us-east-1", "GET", "/"
    )
    assert status == 0
    assert b"certificate" in body.lower() or b"ssl" in body.lower()
