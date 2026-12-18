"""The Route 53 console actions: each one answers, and the signed client reads the same state.

The console surface is `/api/exec`; the wire surface is the emulator's REST/XML
protocol, so a zone, record or tag written from one is read back through the other.
"""

from __future__ import annotations

import json
import re
import time

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"
BASE = "/2013-04-01"
XML = {"Content-Type": "application/xml"}


def wire(endpoint, method: str, path: str, body: str = ""):
    return signed.request(endpoint, "route53", ACCOUNT, REGION, method, BASE + path, body, XML)


def wire_ok(endpoint, method: str, path: str, body: str = "") -> str:
    status, text = wire(endpoint, method, path, body)
    assert 200 <= status < 300, f"{method} {path} answered {status}: {text[:400]}"
    return text


def console_action(console, operation: str, **params):
    status, payload = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "route53",
            "operation": operation,
            "params": params,
        },
    )
    assert status == 200, payload
    assert payload["ok"], payload
    return payload["body"]


def zone_id_from(text: str) -> str:
    match = re.search(r"<Id>/hostedzone/([^<]+)</Id>", text)
    assert match, text[:400]
    return match.group(1)


def change_id_from(text: str) -> str:
    match = re.search(r"<ChangeInfo>.*?<Id>/change/([^<]+)</Id>", text, re.S)
    assert match, text[:400]
    return match.group(1)


def create_zone(console, label: str):
    name = f"{label}-{time.time_ns()}.example.com."
    body = console_action(
        console, "create-hosted-zone", Name=name, Comment=f"console {label}"
    )
    return zone_id_from(body), name


def record_sets(text: str) -> list[tuple]:
    parsed = []
    for block in re.findall(r"<ResourceRecordSet>(.*?)</ResourceRecordSet>", text, re.S):
        name = re.search(r"<Name>([^<]*)</Name>", block)
        kind = re.search(r"<Type>([^<]*)</Type>", block)
        ttl = re.search(r"<TTL>([^<]*)</TTL>", block)
        values = re.findall(r"<Value>([^<]*)</Value>", block)
        alias = re.search(
            r"<AliasTarget>.*?<HostedZoneId>([^<]*)</HostedZoneId>.*?<DNSName>([^<]*)</DNSName>.*?</AliasTarget>",
            block,
            re.S,
        )
        parsed.append(
            (
                name.group(1) if name else "",
                kind.group(1) if kind else "",
                ttl.group(1) if ttl else "",
                tuple(sorted(values)),
                alias.groups() if alias else (),
            )
        )
    return sorted(parsed)


def test_route53_deep_links_are_console_routes(control):
    assert control.is_console_route("/route53/home")
    assert control.is_console_route("/route53/create")
    assert control.is_console_route("/route53/hosted-zones/Z1234567890ABC")
    assert not control.is_console_route("/api/exec")


def test_the_console_creates_reads_lists_and_deletes_a_hosted_zone(console, s3_endpoint):
    zone_id, name = create_zone(console, "ops-console-zone")

    # The signed client reads what the console created, and both list surfaces agree.
    got = wire_ok(s3_endpoint, "GET", f"/hostedzone/{zone_id}")
    assert name in got and "console ops-console-zone" in got
    assert zone_id in wire_ok(s3_endpoint, "GET", "/hostedzone")
    assert name in console_action(console, "list-hosted-zones")
    assert zone_id in console_action(console, "get-hosted-zone", HostedZoneId=zone_id)

    wire_ok(s3_endpoint, "DELETE", f"/hostedzone/{zone_id}")
    status, _ = wire(s3_endpoint, "GET", f"/hostedzone/{zone_id}")
    assert status >= 400


def test_the_console_updates_the_description(console, s3_endpoint):
    zone_id, _ = create_zone(console, "ops-console-comment")
    try:
        console_action(
            console,
            "update-hosted-zone-comment",
            HostedZoneId=zone_id,
            Comment="managed by the console",
        )
        assert "managed by the console" in wire_ok(
            s3_endpoint, "GET", f"/hostedzone/{zone_id}"
        )
    finally:
        wire_ok(s3_endpoint, "DELETE", f"/hostedzone/{zone_id}")


def test_the_console_creates_a_private_hosted_zone_with_its_vpc(console, s3_endpoint):
    name = f"private-{time.time_ns()}.example.com."
    body = console_action(
        console,
        "create-hosted-zone",
        Name=name,
        PrivateZone=True,
        VpcId="vpc-console-r53",
        VpcRegion=REGION,
    )
    zone_id = zone_id_from(body)
    try:
        got = wire_ok(s3_endpoint, "GET", f"/hostedzone/{zone_id}")
        assert "<VPCId>vpc-console-r53</VPCId>" in got
        assert "<PrivateZone>true</PrivateZone>" in got
        assert "vpc-console-r53" in console_action(
            console, "get-hosted-zone", HostedZoneId=zone_id
        )
    finally:
        wire_ok(s3_endpoint, "DELETE", f"/hostedzone/{zone_id}")


def test_the_console_reads_and_writes_tags_on_both_surfaces(console, s3_endpoint):
    zone_id, _ = create_zone(console, "ops-console-tags")
    try:
        console_action(
            console,
            "change-tags-for-resource",
            ResourceType="hostedzone",
            ResourceId=zone_id,
            AddTags="env=ops, team=platform",
        )
        tags = wire_ok(s3_endpoint, "GET", f"/tags/hostedzone/{zone_id}")
        assert "<Key>env</Key>" in tags and "<Value>ops</Value>" in tags
        assert "<Key>team</Key>" in tags

        listed = console_action(
            console,
            "list-tags-for-resource",
            ResourceType="hostedzone",
            ResourceId=zone_id,
        )
        assert "<Key>env</Key>" in listed and "<Key>team</Key>" in listed

        # A wire write is read back on the console, and a console removal on the wire.
        wire_ok(
            s3_endpoint,
            "POST",
            f"/tags/hostedzone/{zone_id}",
            "<ChangeTagsForResourceRequest><RemoveTagKeys><Key>env</Key></RemoveTagKeys>"
            "</ChangeTagsForResourceRequest>",
        )
        listed = console_action(
            console,
            "list-tags-for-resource",
            ResourceType="hostedzone",
            ResourceId=zone_id,
        )
        assert "<Key>env</Key>" not in listed and "<Key>team</Key>" in listed
        console_action(
            console,
            "change-tags-for-resource",
            ResourceType="hostedzone",
            ResourceId=zone_id,
            RemoveTagKeys="team",
        )
        assert "<Key>team</Key>" not in wire_ok(
            s3_endpoint, "GET", f"/tags/hostedzone/{zone_id}"
        )
    finally:
        wire_ok(s3_endpoint, "DELETE", f"/hostedzone/{zone_id}")


def test_the_console_creates_updates_and_deletes_records(console, s3_endpoint):
    zone_id, zone_name = create_zone(console, "ops-console-records")
    try:
        record = f"www.{zone_name}"
        created = console_action(
            console,
            "change-resource-record-sets",
            HostedZoneId=zone_id,
            Action="CREATE",
            Name=record,
            Type="A",
            TTL="300",
            Values="192.0.2.10",
        )
        change_id = change_id_from(created)
        assert "192.0.2.10" in wire_ok(s3_endpoint, "GET", f"/hostedzone/{zone_id}/rrset")

        # The console's list and `aws route53 list-resource-record-sets` see the same records.
        console_list = console_action(
            console, "list-resource-record-sets", HostedZoneId=zone_id
        )
        wire_list = wire_ok(s3_endpoint, "GET", f"/hostedzone/{zone_id}/rrset")
        assert record_sets(console_list) == record_sets(wire_list)

        # CNAME and an alias A record (what a CloudFront custom domain needs).
        cname = f"cdn.{zone_name}"
        console_action(
            console,
            "change-resource-record-sets",
            HostedZoneId=zone_id,
            Action="CREATE",
            Name=cname,
            Type="CNAME",
            TTL="60",
            Values="target.example.com.",
        )
        alias_name = f"app.{zone_name}"
        console_action(
            console,
            "change-resource-record-sets",
            HostedZoneId=zone_id,
            Action="CREATE",
            Name=alias_name,
            Type="A",
            AliasDNSName="d111111abcdef8.cloudfront.net",
            AliasHostedZoneId="Z2FDTNDATAQYW2",
            EvaluateTargetHealth=True,
        )
        listed = wire_ok(s3_endpoint, "GET", f"/hostedzone/{zone_id}/rrset")
        assert cname in listed and "target.example.com." in listed
        assert alias_name in listed and "d111111abcdef8.cloudfront.net." in listed
        assert "<HostedZoneId>Z2FDTNDATAQYW2</HostedZoneId>" in listed

        # An update replaces the A record's TTL and value in place.
        console_action(
            console,
            "change-resource-record-sets",
            HostedZoneId=zone_id,
            Action="UPSERT",
            Name=record,
            Type="A",
            TTL="600",
            Values="192.0.2.20\n192.0.2.21",
        )
        listed = wire_ok(s3_endpoint, "GET", f"/hostedzone/{zone_id}/rrset")
        assert "<TTL>600</TTL>" in listed
        assert "<Value>192.0.2.20</Value>" in listed and "<Value>192.0.2.21</Value>" in listed
        console_list = console_action(
            console, "list-resource-record-sets", HostedZoneId=zone_id
        )
        assert record_sets(console_list) == record_sets(listed)

        # GetChange reads the change the console submitted.
        change = console_action(console, "get-change", ChangeId=change_id)
        assert change_id in change and "<Status>" in change
        assert change_id in wire_ok(s3_endpoint, "GET", f"/change/{change_id}")

        # Delete every record the test created, then the zone itself.
        for name, kind, ttl, values in (
            (record, "A", "600", ["192.0.2.20", "192.0.2.21"]),
            (cname, "CNAME", "60", ["target.example.com."]),
        ):
            console_action(
                console,
                "change-resource-record-sets",
                HostedZoneId=zone_id,
                Action="DELETE",
                Name=name,
                Type=kind,
                TTL=ttl,
                Values="\n".join(values),
            )
        console_action(
            console,
            "change-resource-record-sets",
            HostedZoneId=zone_id,
            Action="DELETE",
            RecordSetJson=json.dumps(
                {
                    "Name": alias_name,
                    "Type": "A",
                    "AliasTarget": {
                        "HostedZoneId": "Z2FDTNDATAQYW2",
                        "DNSName": "d111111abcdef8.cloudfront.net.",
                        "EvaluateTargetHealth": True,
                    },
                }
            ),
        )
        remaining = wire_ok(s3_endpoint, "GET", f"/hostedzone/{zone_id}/rrset")
        assert record not in remaining and cname not in remaining and alias_name not in remaining
        console_action(console, "delete-hosted-zone", HostedZoneId=zone_id)
        status, _ = wire(s3_endpoint, "GET", f"/hostedzone/{zone_id}")
        assert status >= 400
    finally:
        status, _ = wire(s3_endpoint, "GET", f"/hostedzone/{zone_id}")
        if status == 200:
            wire_ok(s3_endpoint, "DELETE", f"/hostedzone/{zone_id}")


def test_the_route53_resource_browse_lists_hosted_zones(console, s3_endpoint):
    zone_id, zone_name = create_zone(console, "ops-console-browse")
    try:
        status, payload = api(
            console,
            "GET",
            f"/api/browse?account={ACCOUNT}&region={REGION}&service=route53",
        )
        assert status == 200, payload
        rows = payload["resources"]
        row = next((item for item in rows if item["detail"].get("id") == zone_id), None)
        assert row, rows
        assert row["name"] == zone_name
        assert row["kind"] == "hosted zone"
    finally:
        wire_ok(s3_endpoint, "DELETE", f"/hostedzone/{zone_id}")
