"""The console's service catalogue: every upstream service, audited against the surfaces we carry."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
MANIFEST = ROOT / "web" / "src" / "serviceManifest.json"


def manifest() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def test_the_manifest_agrees_with_the_catalogue_browse_tests_and_coverage():
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "services_manifest.py"), "--verify"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_it_lists_every_service_the_emulator_advertises():
    services = manifest()["services"]
    assert len(services) == 101
    assert len({entry["name"] for entry in services}) == 101
    assert {entry["group"] for entry in services} == {
        "Core",
        "Extended",
        "Infrastructure",
        "CloudFormation",
    }


def test_the_badges_count_the_surfaces_the_audit_named():
    services = manifest()["services"]
    assert sum(entry["catalogue"] for entry in services) == 18
    assert sum(entry["browse"] for entry in services) == 15
    assert sum(bool(entry["icon"]) for entry in services) == 99
    assert sum(bool(entry["tests"]) for entry in services) == 85
    assert sum(bool(entry["coverage"]) for entry in services) == 87


def test_the_dependency_services_are_cli_complete():
    services = {entry["name"]: entry for entry in manifest()["services"]}
    for name in (
        "ACM",
        "Cloud Control API",
        "CloudTrail",
        "EBS",
        "KMS",
        "Route53",
        "Signer",
    ):
        entry = services[name]
        assert entry["cli"] == "complete", name
        assert entry["gui"] == "complete", name
        assert entry["tests"], name


def test_account_is_catalogued_and_has_a_mark():
    account = next(entry for entry in manifest()["services"] if entry["name"] == "Account")
    assert account["catalogue"] is True
    assert account["icon"] == "account"


def test_every_coverage_link_is_a_page_the_site_ships():
    for entry in manifest()["services"]:
        if entry["coverage"]:
            page = ROOT / "site" / "docs" / f"{entry['coverage']}.md"
            assert page.is_file(), entry["coverage"]
