"""The one outbound mail path: configuration, message building, and relay failures."""

from __future__ import annotations

import smtplib

import pytest

import mail

VARIABLES = (
    "EP_MAIL_HOST",
    "EP_MAIL_PORT",
    "EP_MAIL_SECURITY",
    "EP_MAIL_USER",
    "EP_MAIL_PASSWORD",
    "EP_MAIL_FROM",
)


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for name in VARIABLES:
        monkeypatch.delenv(name, raising=False)


def test_mail_is_off_without_a_relay(monkeypatch):
    assert not mail.configured()
    with pytest.raises(mail.MailError, match="no relay is configured"):
        mail.send("to@example.com", "Subject", "body")


def test_configuration_parses_and_falls_back(monkeypatch):
    monkeypatch.setenv("EP_MAIL_HOST", " relay ")
    monkeypatch.setenv("EP_MAIL_FROM", "from@example.com")
    assert mail.host() == "relay"
    assert mail.configured()

    assert mail.port() == 587
    monkeypatch.setenv("EP_MAIL_PORT", "not-a-port")
    assert mail.port() == 587
    monkeypatch.setenv("EP_MAIL_PORT", "465")
    assert mail.port() == 465

    assert mail.security() == "starttls"
    monkeypatch.setenv("EP_MAIL_SECURITY", "NONE")
    assert mail.security() == "none"


def test_build_sets_the_headers_and_an_html_alternative(monkeypatch):
    monkeypatch.setenv("EP_MAIL_FROM", "from@example.com")
    message = mail.build("to@example.com", "Subject", "plain", "<b>html</b>")
    assert message["From"] == "from@example.com"
    assert message["To"] == "to@example.com"
    assert message["Subject"] == "Subject"
    assert message.get_body(preferencelist=("plain",)).get_content().strip() == "plain"
    assert message.get_body(preferencelist=("html",)).get_content().strip() == "<b>html</b>"


def test_a_missing_logo_does_not_stop_the_mail(monkeypatch):
    monkeypatch.setenv("EP_MAIL_FROM", "from@example.com")
    message = mail.build(
        "to@example.com", "Subject", "body", "<b>html</b>", "/no/such/logo.png"
    )
    assert message.get_body(preferencelist=("html",)) is not None


def test_a_logo_is_attached_to_the_html_part(monkeypatch, tmp_path):
    monkeypatch.setenv("EP_MAIL_FROM", "from@example.com")
    logo = tmp_path / "logo.png"
    logo.write_bytes(b"\x89PNG\r\n\x1a\n")
    message = mail.build(
        "to@example.com", "Subject", "body", "<b>html</b>", str(logo)
    )
    types = [part.get_content_type() for part in message.get_payload()[-1].get_payload()]
    assert "image/png" in types


class Relay:
    def __init__(self, host, port, timeout=15, context=None):
        self.calls = [("connect", host, port, context is not None)]

    def ehlo(self):
        self.calls.append(("ehlo",))

    def starttls(self, context=None):
        self.calls.append(("starttls", context is not None))

    def login(self, user, password):
        self.calls.append(("login", user, password))

    def send_message(self, message):
        self.calls.append(("send", message["Subject"]))

    def quit(self):
        self.calls.append(("quit",))


def test_deliver_uses_starttls_and_authentication(monkeypatch):
    created = []

    def relay(host, port, timeout=15, context=None):
        created.append(Relay(host, port, timeout, context))
        return created[-1]

    monkeypatch.setattr(mail.smtplib, "SMTP", relay)
    monkeypatch.setenv("EP_MAIL_HOST", "relay")
    monkeypatch.setenv("EP_MAIL_USER", "user")
    monkeypatch.setenv("EP_MAIL_PASSWORD", "secret")

    mail.deliver(mail.build("to@example.com", "Subject", "body"))

    calls = created[0].calls
    assert ("connect", "relay", 587, False) in calls
    assert ("starttls", True) in calls
    assert ("login", "user", "secret") in calls
    assert ("send", "Subject") in calls
    assert ("quit",) in calls


def test_ssl_mode_uses_smtp_ssl_without_starttls(monkeypatch):
    created = []

    def ssl_relay(host, port, timeout=15, context=None):
        created.append(Relay(host, port, timeout, context))
        return created[-1]

    monkeypatch.setattr(mail.smtplib, "SMTP_SSL", ssl_relay)
    monkeypatch.setenv("EP_MAIL_HOST", "relay")
    monkeypatch.setenv("EP_MAIL_SECURITY", "ssl")

    mail.deliver(mail.build("to@example.com", "Subject", "body"))

    calls = created[0].calls
    assert ("connect", "relay", 587, True) in calls
    assert not any(call[0] == "starttls" for call in calls)


def test_a_relay_that_cannot_be_reached_is_named(monkeypatch):
    def down(host, port, timeout=15):
        raise OSError("down")

    monkeypatch.setattr(mail.smtplib, "SMTP", down)
    monkeypatch.setenv("EP_MAIL_HOST", "relay")
    with pytest.raises(mail.MailError, match="cannot reach the relay"):
        mail.deliver(mail.build("to@example.com", "Subject", "body"))


def test_bad_credentials_are_named_without_the_secret(monkeypatch):
    class Rejected(Relay):
        def login(self, user, password):
            raise smtplib.SMTPAuthenticationError(535, b"bad credentials")

    monkeypatch.setattr(mail.smtplib, "SMTP", Rejected)
    monkeypatch.setenv("EP_MAIL_HOST", "relay")
    monkeypatch.setenv("EP_MAIL_USER", "user")
    monkeypatch.setenv("EP_MAIL_PASSWORD", "secret")

    with pytest.raises(mail.MailError, match="refused the credentials") as caught:
        mail.deliver(mail.build("to@example.com", "Subject", "body"))
    assert "secret" not in str(caught.value)


def test_a_failed_send_is_named_and_the_client_still_quits(monkeypatch):
    class Refused(Relay):
        def send_message(self, message):
            raise smtplib.SMTPException("refused")

    created = []

    def relay(host, port, timeout=15, context=None):
        created.append(Refused(host, port, timeout, context))
        return created[-1]

    monkeypatch.setattr(mail.smtplib, "SMTP", relay)
    monkeypatch.setenv("EP_MAIL_HOST", "relay")

    with pytest.raises(mail.MailError, match="refused the message"):
        mail.deliver(mail.build("to@example.com", "Subject", "body"))
    assert ("quit",) in created[0].calls


def test_a_mounted_secret_is_read_from_its_file(monkeypatch, tmp_path):
    """A key mounted as a file wins over the same key in the environment."""
    secrets = tmp_path / "secrets"
    secrets.mkdir()
    for name, value in (
        ("EP_MAIL_HOST", "relay"),
        ("EP_MAIL_FROM", "from@example.com"),
        ("EP_MAIL_PASSWORD", "secret"),
    ):
        (secrets / name).write_text(value + "\n", encoding="utf-8")
        monkeypatch.setenv(f"{name}_FILE", str(secrets / name))
    monkeypatch.setenv("EP_MAIL_HOST", "environment")

    assert mail.host() == "relay"
    assert mail.configured()
    assert mail._env("EP_MAIL_PASSWORD") == "secret"


def test_a_missing_optional_file_falls_back_to_the_environment(monkeypatch, tmp_path):
    """A key absent from the mounted Secret is optional; a real read error is not."""
    monkeypatch.setenv("EP_MAIL_HOST", "relay")
    monkeypatch.setenv("EP_MAIL_HOST_FILE", str(tmp_path / "absent"))

    assert mail.host() == "relay"
