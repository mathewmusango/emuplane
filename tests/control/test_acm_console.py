"""The ACM console actions: /api/exec on one side, the signed JSON wire on the other.

Every console action is exercised here: a certificate requested, imported, tagged,
renewed, updated, asked to resend validation or deleted from the console is read back
through the emulator's CertificateManager JSON protocol, and the reverse reads hold too.
A certificate used by the read and tag cases is found by its domain so a second sweep
reuses the one the first left; the delete case requests its own.
"""

from __future__ import annotations

import json
import uuid

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"
TARGET = "CertificateManager."
HEADERS = {"Content-Type": "application/x-amz-json-1.1"}

CERT_PEM = (
    "-----BEGIN CERTIFICATE-----\n"
    "AQIDBAUGBwgJCgsMDQ4PEA==\n"
    "-----END CERTIFICATE-----\n"
)
CHAIN_PEM = (
    "-----BEGIN CERTIFICATE-----\n"
    "CgsMDQ4PEA==\n"
    "-----END CERTIFICATE-----\n"
)
PLACEHOLDER_KEY = "placeholder-key-the-emulator-never-parses"
IMPORT_ARN = f"arn:aws:acm:{REGION}:{ACCOUNT}:certificate/console-acm-import"


def wire(endpoint, action, **params):
    headers = dict(HEADERS, **{"X-Amz-Target": TARGET + action})
    return signed.request(
        endpoint, "acm", ACCOUNT, REGION, "POST", "/", json.dumps(params), headers
    )


def wire_ok(endpoint, action, **params):
    status, body = wire(endpoint, action, **params)
    assert status == 200, f"{action} answered {status}: {body[:400]}"
    return json.loads(body or "{}")


def exec_action(console, operation, **params):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "acm",
            "operation": operation,
            "params": params,
        },
    )


def action(console, operation, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 200, payload
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def refused(console, operation, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 400, (status, payload)
    assert not payload["ok"], payload
    return payload


def domain(label):
    return f"console-acm-{label}.emuplane.test"


def ensure_certificate(console, label):
    """The certificate for `label`'s domain: the one an earlier sweep left, or a new one."""
    wanted = domain(label)
    for item in action(console, "list-certificates")["CertificateSummaryList"]:
        if item["DomainName"] == wanted:
            return item["CertificateArn"]
    return action(console, "request-certificate", DomainName=wanted)["CertificateArn"]


def ensure_imported(console):
    return action(
        console,
        "import-certificate",
        CertificateArn=IMPORT_ARN,
        Certificate=CERT_PEM,
        CertificateChain=CHAIN_PEM,
        PrivateKey=PLACEHOLDER_KEY,
    )["CertificateArn"]


def test_every_acm_page_is_a_console_route(control):
    assert control.is_console_route("/acm/home")
    assert control.is_console_route("/acm/request")
    assert control.is_console_route("/acm/import")
    assert control.is_console_route(
        "/acm/certificates/arn%3Aaws%3Aacm%3Aus-east-1%3A111111111111%3Acertificate%2Fabc"
    )
    assert not control.is_console_route("/api/browse")


def test_certificate_requested_from_the_console_is_read_back_on_the_wire(console, s3_endpoint):
    name = f"console-acm-created-{uuid.uuid4().hex[:8]}.emuplane.test"
    created = action(
        console,
        "request-certificate",
        DomainName=name,
        SubjectAlternativeNames=f"www.{name}, api.{name}",
        ValidationMethod="DNS",
        KeyAlgorithm="RSA_2048",
        CertificateTransparencyLoggingPreference="ENABLED",
        Export="DISABLED",
        Tags="origin=console, team=platform",
    )
    arn = created["CertificateArn"]
    described = wire_ok(s3_endpoint, "DescribeCertificate", CertificateArn=arn)["Certificate"]
    assert described["DomainName"] == name
    assert described["Status"] == "ISSUED"
    assert described["SubjectAlternativeNames"] == [name, f"www.{name}", f"api.{name}"]
    assert described["Options"]["CertificateTransparencyLoggingPreference"] == "ENABLED"
    tags = wire_ok(s3_endpoint, "ListTagsForCertificate", CertificateArn=arn)["Tags"]
    assert {"Key": "origin", "Value": "console"} in tags
    listed = wire_ok(s3_endpoint, "ListCertificates")["CertificateSummaryList"]
    assert arn in [item["CertificateArn"] for item in listed]


def test_certificate_imported_from_the_console_is_read_back_on_the_wire(console, s3_endpoint):
    arn = action(
        console,
        "import-certificate",
        CertificateArn=IMPORT_ARN,
        Certificate=CERT_PEM,
        CertificateChain=CHAIN_PEM,
        PrivateKey=PLACEHOLDER_KEY,
        Tags="origin=console",
    )["CertificateArn"]
    assert arn == IMPORT_ARN
    described = wire_ok(s3_endpoint, "DescribeCertificate", CertificateArn=arn)["Certificate"]
    assert described["Type"] == "IMPORTED"
    assert described["Status"] == "ISSUED"
    got = wire_ok(s3_endpoint, "GetCertificate", CertificateArn=arn)
    assert got["Certificate"] == CERT_PEM
    assert got["CertificateChain"] == CHAIN_PEM
    assert "PrivateKey" not in got


def test_describe_and_get_certificate_from_the_console(console, s3_endpoint):
    arn = ensure_certificate(console, "read")
    described = action(console, "describe-certificate", CertificateArn=arn)["Certificate"]
    assert described["CertificateArn"] == arn
    assert described["DomainName"] == domain("read")
    assert described["Status"] == "ISSUED"
    assert described["DomainValidationOptions"][0]["ValidationStatus"] == "SUCCESS"
    got = action(console, "get-certificate", CertificateArn=arn)
    assert got["Certificate"].startswith("-----BEGIN CERTIFICATE-----")
    assert "PrivateKey" not in got
    imported = ensure_imported(console)
    got_imported = action(console, "get-certificate", CertificateArn=imported)
    assert got_imported["Certificate"] == CERT_PEM


def test_list_certificates_from_the_console_filters_by_status(console):
    arn = ensure_certificate(console, "list")
    issued = action(console, "list-certificates", CertificateStatuses="ISSUED")
    assert arn in [item["CertificateArn"] for item in issued["CertificateSummaryList"]]
    expired = action(console, "list-certificates", CertificateStatuses="EXPIRED")
    assert arn not in [item["CertificateArn"] for item in expired["CertificateSummaryList"]]


def test_delete_certificate_from_the_console_removes_it(console, s3_endpoint):
    name = f"console-acm-delete-{uuid.uuid4().hex[:8]}.emuplane.test"
    arn = action(console, "request-certificate", DomainName=name)["CertificateArn"]
    action(console, "delete-certificate", CertificateArn=arn)
    status, body = wire(s3_endpoint, "DescribeCertificate", CertificateArn=arn)
    assert status == 400, body[:300]
    assert "ResourceNotFoundException" in body
    listed = action(console, "list-certificates")["CertificateSummaryList"]
    assert arn not in [item["CertificateArn"] for item in listed]


def test_renew_certificate_from_the_console_keeps_it_issued(console, s3_endpoint):
    arn = ensure_certificate(console, "renew")
    action(console, "renew-certificate", CertificateArn=arn)
    described = wire_ok(s3_endpoint, "DescribeCertificate", CertificateArn=arn)["Certificate"]
    assert described["CertificateArn"] == arn
    assert described["Status"] == "ISSUED"


def test_update_certificate_options_from_the_console(console, s3_endpoint):
    arn = ensure_certificate(console, "options")
    action(
        console,
        "update-certificate-options",
        CertificateArn=arn,
        CertificateTransparencyLoggingPreference="DISABLED",
    )
    described = wire_ok(s3_endpoint, "DescribeCertificate", CertificateArn=arn)["Certificate"]
    assert described["Options"]["CertificateTransparencyLoggingPreference"] == "DISABLED"
    action(
        console,
        "update-certificate-options",
        CertificateArn=arn,
        CertificateTransparencyLoggingPreference="ENABLED",
    )
    described = action(console, "describe-certificate", CertificateArn=arn)["Certificate"]
    assert described["Options"]["CertificateTransparencyLoggingPreference"] == "ENABLED"


def test_update_certificate_options_refuses_an_imported_certificate(console):
    arn = ensure_imported(console)
    payload = refused(
        console,
        "update-certificate-options",
        CertificateArn=arn,
        CertificateTransparencyLoggingPreference="ENABLED",
    )
    assert "InvalidStateException" in (payload.get("body") or payload.get("error") or "")


def test_resend_validation_email_from_the_console(console, s3_endpoint):
    arn = ensure_certificate(console, "resend")
    described = wire_ok(s3_endpoint, "DescribeCertificate", CertificateArn=arn)["Certificate"]
    name = described["DomainName"]
    action(
        console,
        "resend-validation-email",
        CertificateArn=arn,
        Domain=name,
        ValidationDomain=name,
    )
    after = wire_ok(s3_endpoint, "DescribeCertificate", CertificateArn=arn)["Certificate"]
    assert after["CertificateArn"] == arn


def test_tags_from_the_console_are_read_back_on_the_wire(console, s3_endpoint):
    arn = ensure_certificate(console, "tags")
    action(
        console,
        "add-tags-to-certificate",
        CertificateArn=arn,
        Tags="team=platform, owner=console",
    )
    wire_tags = wire_ok(s3_endpoint, "ListTagsForCertificate", CertificateArn=arn)["Tags"]
    assert {"Key": "team", "Value": "platform"} in wire_tags
    console_tags = action(console, "list-tags-for-certificate", CertificateArn=arn)["Tags"]
    assert {"Key": "owner", "Value": "console"} in console_tags
    action(
        console,
        "remove-tags-from-certificate",
        CertificateArn=arn,
        TagKeys="team, owner",
    )
    remaining = {
        tag["Key"]
        for tag in wire_ok(s3_endpoint, "ListTagsForCertificate", CertificateArn=arn)["Tags"]
    }
    assert "team" not in remaining
    assert "owner" not in remaining
