"""One host: `/console` is the console, `/api` the control API, and `/` belongs to the emulator."""

from __future__ import annotations

import http.client
import json
import urllib.parse

import pytest

from conftest import ACCOUNT, _serve, api, s3


def _get(host: str, path: str, headers: dict | None = None) -> tuple[int, dict[str, str], str]:
    name, _, port = host.partition(":")
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    try:
        connection.request("GET", path, headers=headers or {})
        response = connection.getresponse()
        return (
            response.status,
            dict(response.getheaders()),
            response.read().decode("utf-8", errors="replace"),
        )
    finally:
        connection.close()


def _post_form(host: str, path: str, fields: dict[str, str]) -> tuple[int, dict[str, str]]:
    name, _, port = host.partition(":")
    body = urllib.parse.urlencode(fields).encode()
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    try:
        connection.request(
            "POST",
            path,
            body=body,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        response = connection.getresponse()
        return response.status, dict(response.getheaders())
    finally:
        connection.close()


@pytest.fixture(scope="module")
def monolith(control):
    """The `all` role: one port, one handler class, the dispatcher choosing per request."""
    server, port = _serve(control.all_handler())
    yield f"127.0.0.1:{port}"
    server.shutdown()


def test_the_monolith_dispatches_by_path(monolith):
    assert _get(monolith, "/health")[0] == 200
    status, headers, _ = _get(monolith, "/console")
    assert status == 302
    assert headers["Location"] == "/console/login?next=/"
    # The registry is the gateway's, and it answers a ping without touching the emulator.
    status, headers, _ = _get(monolith, "/v2/")
    assert status == 401
    assert headers["WWW-Authenticate"] == 'Basic realm="ecr"'


def test_the_monolith_still_creates_a_bucket_on_the_gateway_path(monolith):
    # A signed create exercises the gateway branch, where a name both handlers define
    # would silently bind the console's method (the `_principal` shadowing the lab found).
    assert s3(monolith, "PUT", "/lab-monolith-check")[0] == 200
    assert s3(monolith, "GET", "/lab-monolith-check")[0] == 200
    assert s3(monolith, "DELETE", "/lab-monolith-check")[0] in (200, 204)


def test_the_one_port_handler_shadows_no_method(control):
    """Every shared name must be one the dispatcher overrides on purpose."""
    from gateway import GatewayHandler
    from web import ControlHandler

    shared = {
        name
        for name in set(ControlHandler.__dict__) & set(GatewayHandler.__dict__)
        if not name.startswith("__") and callable(getattr(ControlHandler, name))
    }
    assert shared == {"do_GET", "do_POST", "do_DELETE", "log_message", "_read_body"}, shared


def test_the_monolith_routes_a_console_post(monolith):
    # `/api/auth/login` is a POST-only route; dispatched as a GET it would answer 404.
    status, body = api(monolith, "POST", "/api/auth/login", {"mode": "bogus"})
    assert status == 400
    assert "user type" in body["error"]


def test_the_monolith_runs_an_authenticated_exec(monolith):
    # The About and IAM pages read through this POST; a GET dispatch made them blank.
    status, body = api(
        monolith,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "service": "account",
            "operation": "list-regions",
            "params": {},
        },
    )
    assert status == 200, body


def test_an_unread_body_does_not_poison_the_connection(monolith):
    name, _, port = monolith.partition(":")
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    try:
        payload = json.dumps({"account": "", "service": "s3", "operation": "nope"})
        connection.request(
            "POST",
            "/api/exec",
            body=payload,
            headers={"Content-Type": "application/json"},
        )
        first = connection.getresponse()
        assert first.status == 401
        first.read()
        # The same socket must parse the next request, not this request's leftover body.
        connection.request("GET", "/health")
        second = connection.getresponse()
        assert second.status == 200
        second.read()
    finally:
        connection.close()


def test_the_console_owns_a_prefix_and_the_root_goes_there(console):
    status, headers, _ = _get(console, "/")
    assert status == 302
    assert headers["Location"] == "/console"


def test_signup_lands_on_the_console_root(console):
    """The form is posted under the prefix, so its 302 must name the console, not `/`."""
    status, headers = _post_form(
        console,
        "/signup",
        {
            "email": "prefix-signup@example.com",
            "account": "prefix-signup",
            "password": "Pass@word1",
            "confirm": "Pass@word1",
        },
    )
    assert status == 302
    assert headers["Location"] == "/console"


def test_an_unauthenticated_page_redirects_under_the_prefix(console):
    status, headers, _ = _get(console, "/console/s3/home")
    assert status == 302
    assert headers["Location"] == "/console/login?next=/s3/home"


def test_the_api_stays_at_the_root(console):
    status, body = api(console, "GET", "/api/meta")
    assert status == 200
    assert body["version"]


def test_a_reserved_name_cannot_be_a_bucket(console):
    """The web surface: the console's create page refuses the name before any S3 call."""
    for name in ("api", "console"):
        status, body = api(
            console,
            "POST",
            "/api/s3/buckets",
            {
                "account": ACCOUNT,
                "region": "us-east-1",
                "namespace": "global",
                "bucket": name,
            },
        )
        assert status == 400, body
        assert "reserved" in body["error"]


def test_the_cli_cannot_create_a_bucket_called_api_through_the_public_host(monolith):
    """The CLI surface: `aws s3api create-bucket --bucket api` is `PUT /api`."""
    status, _headers, body = s3(monolith, "PUT", "/api")
    # Not S3 and not a console route: the dispatcher answers 405 (it used to 401 via GET).
    assert status == 405
    assert b"<Code>" not in body
    # The signed listing is what proves the bucket was not created.
    status, _headers, listing = s3(monolith, "GET", "/?x-id=ListBuckets")
    assert status == 200
    assert b"<Name>api</Name>" not in listing


def test_the_gateway_port_still_accepts_a_bucket_called_api(gateway):
    # The reservation is a property of the public path, not of the emulator: a client that
    # reaches the gateway directly creates it, and then cannot reach it through the host.
    assert s3(gateway, "PUT", "/api")[0] == 200
    assert s3(gateway, "GET", "/api")[0] == 200
    # Clean up: the name is reserved on the public host, so leave the emulator as found.
    assert s3(gateway, "DELETE", "/api")[0] in (200, 204)


def test_the_console_address_gains_the_prefix_once(state, monkeypatch):
    # A deployment's `EP_CONSOLE_URL` may name only the host; the link must still carry `/console`.
    monkeypatch.setattr(state, "CONSOLE_URL", "https://console.example")
    assert state.console_address() == "https://console.example/console"
    monkeypatch.setattr(state, "CONSOLE_URL", "https://console.example/console/")
    assert state.console_address() == "https://console.example/console"


@pytest.mark.parametrize(
    ("path", "target"),
    [
        ("/about", "/console/about"),
        ("/Account", "/console/Account"),
        ("/account", "/console/Account"),
        ("/login", "/console/login"),
        ("/classic", "/console/classic"),
        ("/classic/", "/console/classic"),
        ("/favorites", "/console/services"),
        ("/s3/home?region=us-east-1", "/console/s3/home?region=us-east-1"),
    ],
)
def test_a_browser_on_an_old_page_moves_under_the_prefix(gateway, path, target):
    status, headers, _ = _get(gateway, path, {"Accept": "text/html"})
    assert status == 302
    assert headers["Location"] == target


def test_the_registry_answers_its_challenge_with_auth_on(gateway, monkeypatch):
    # A Docker client sends Basic, not SigV4; the verifier must not run before the registry.
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    status, headers, _ = _get(gateway, "/v2/")
    assert status == 401
    assert headers["WWW-Authenticate"] == 'Basic realm="ecr"'


def test_a_signed_request_is_never_redirected(gateway):
    status, _headers, _body = s3(
        gateway, "GET", "/about", headers={"Accept": "text/html"}
    )
    assert status != 302


def test_an_anonymous_root_names_the_console(gateway):
    status, _headers, body = _get(gateway, "/")
    assert status == 403
    assert "no access key to list buckets" in body
    assert "console" in body.lower()


def test_a_browser_at_the_root_gets_a_page_with_the_console_link(gateway):
    status, headers, body = _get(gateway, "/", {"Accept": "text/html"})
    assert status == 403
    assert headers["Content-Type"].startswith("text/html")
    assert "console.test" in body


def test_the_dispatcher_sends_console_paths_to_the_console(state):
    assert state.is_console_request("/console/s3/home")
    assert state.is_console_request("/console")
    assert state.is_console_request("/api/meta")
    assert state.is_console_request("/health")
    # The public root is the emulator's, and so is every path it does not carve out.
    assert not state.is_console_request("/")
    assert not state.is_console_request("/s3/bucket/key")
