"""The ACM SDK client: all 12 advertised operations through botocore.

Certificates are found by their domain so a second sweep reuses what the first
left; a delete test requests a certificate of its own.
"""

from __future__ import annotations

import uuid

import botocore.exceptions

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


def import_arn(sdk):
    account = sdk("sts").get_caller_identity()["Account"]
    return f"arn:aws:acm:us-east-1:{account}:certificate/ops-sdk-acm-import"


def domain(label):
    return f"ops-sdk-acm-{label}.emuplane.test"


def certificate(acm_client, label):
    wanted = domain(label)
    for item in acm_client.list_certificates()["CertificateSummaryList"]:
        if item["DomainName"] == wanted:
            return item["CertificateArn"]
    return acm_client.request_certificate(DomainName=wanted)["CertificateArn"]


def imported(acm_client, arn):
    return acm_client.import_certificate(
        CertificateArn=arn,
        Certificate=CERT_PEM,
        CertificateChain=CHAIN_PEM,
        PrivateKey=PLACEHOLDER_KEY,
    )["CertificateArn"]


def test_the_acm_sdk_requests_describes_and_lists_certificates(sdk):
    acm_client = sdk("acm")
    name = f"ops-sdk-acm-created-{uuid.uuid4().hex[:8]}.emuplane.test"
    arn = acm_client.request_certificate(
        DomainName=name,
        SubjectAlternativeNames=[f"www.{name}"],
        Tags=[{"Key": "origin", "Value": "sdk"}],
    )["CertificateArn"]
    described = acm_client.describe_certificate(CertificateArn=arn)["Certificate"]
    assert described["DomainName"] == name
    assert described["Status"] == "ISSUED"
    assert described["KeyAlgorithm"] == "RSA_2048"
    assert described["Options"] == {
        "CertificateTransparencyLoggingPreference": "ENABLED",
        "Export": "DISABLED",
    }
    listed = acm_client.list_certificates()["CertificateSummaryList"]
    assert arn in [item["CertificateArn"] for item in listed]
    filtered = acm_client.list_certificates(CertificateStatuses=["ISSUED"])
    assert arn in [item["CertificateArn"] for item in filtered["CertificateSummaryList"]]
    paged = acm_client.list_certificates(MaxItems=1)
    assert len(paged["CertificateSummaryList"]) == 1
    assert acm_client.get_certificate(CertificateArn=arn)["Certificate"].startswith(
        "-----BEGIN CERTIFICATE-----"
    )


def test_the_acm_sdk_imports_and_describes_a_certificate(sdk):
    acm_client = sdk("acm")
    arn = imported(acm_client, import_arn(sdk))
    assert arn == import_arn(sdk)
    described = acm_client.describe_certificate(CertificateArn=arn)["Certificate"]
    assert described["Type"] == "IMPORTED"
    assert described["DomainValidationOptions"] == []
    got = acm_client.get_certificate(CertificateArn=arn)
    assert got["Certificate"] == CERT_PEM
    assert got["CertificateChain"] == CHAIN_PEM
    try:
        acm_client.update_certificate_options(
            CertificateArn=arn,
            Options={"CertificateTransparencyLoggingPreference": "ENABLED"},
        )
    except botocore.exceptions.ClientError as error:
        assert "InvalidStateException" in error.response["Error"]["Code"]
    else:
        raise AssertionError("an imported certificate accepted an option change")


def test_the_acm_sdk_tags_and_untags_a_certificate(sdk):
    acm_client = sdk("acm")
    arn = certificate(acm_client, "tags")
    acm_client.add_tags_to_certificate(
        CertificateArn=arn,
        Tags=[{"Key": "team", "Value": "platform"}, {"Key": "drop", "Value": "yes"}],
    )
    tags = acm_client.list_tags_for_certificate(CertificateArn=arn)["Tags"]
    assert {"Key": "team", "Value": "platform"} in tags
    acm_client.remove_tags_from_certificate(
        CertificateArn=arn, Tags=[{"Key": "drop"}]
    )
    remaining = {
        tag["Key"] for tag in acm_client.list_tags_for_certificate(CertificateArn=arn)["Tags"]
    }
    assert "drop" not in remaining
    assert "team" in remaining


def test_the_acm_sdk_updates_options_and_renews_a_certificate(sdk):
    acm_client = sdk("acm")
    arn = certificate(acm_client, "options")
    acm_client.update_certificate_options(
        CertificateArn=arn,
        Options={"CertificateTransparencyLoggingPreference": "DISABLED"},
    )
    described = acm_client.describe_certificate(CertificateArn=arn)["Certificate"]
    assert described["Options"]["CertificateTransparencyLoggingPreference"] == "DISABLED"
    acm_client.update_certificate_options(
        CertificateArn=arn,
        Options={"CertificateTransparencyLoggingPreference": "ENABLED"},
    )
    acm_client.renew_certificate(CertificateArn=arn)
    assert (
        acm_client.describe_certificate(CertificateArn=arn)["Certificate"]["Status"]
        == "ISSUED"
    )


def test_the_acm_sdk_resends_validation_email(sdk):
    acm_client = sdk("acm")
    arn = certificate(acm_client, "resend")
    described = acm_client.describe_certificate(CertificateArn=arn)["Certificate"]
    acm_client.resend_validation_email(
        CertificateArn=arn,
        Domain=described["DomainName"],
        ValidationDomain=described["DomainName"],
    )


def test_the_acm_sdk_deletes_a_certificate(sdk):
    acm_client = sdk("acm")
    name = f"ops-sdk-acm-delete-{uuid.uuid4().hex[:8]}.emuplane.test"
    arn = acm_client.request_certificate(DomainName=name)["CertificateArn"]
    acm_client.delete_certificate(CertificateArn=arn)
    try:
        acm_client.describe_certificate(CertificateArn=arn)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "ResourceNotFoundException"
    else:
        raise AssertionError("the deleted certificate was still described")
    listed = acm_client.list_certificates()["CertificateSummaryList"]
    assert arn not in [item["CertificateArn"] for item in listed]
