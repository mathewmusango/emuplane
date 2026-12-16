"""The Route 53 SDK client: all 19 advertised operations through botocore."""

from __future__ import annotations

import time

import botocore.exceptions

ZONE = "ops-sdk-route53.example.com."
CALLER = "ops-sdk-route53-caller"
HC_CALLER = "ops-sdk-route53-health-caller"


def zone_id(value):
    return value.rsplit("/", 1)[-1]


def ensure_zone(client, name=ZONE, caller=CALLER, vpc=None):
    request = {
        "Name": name,
        "CallerReference": caller,
        "HostedZoneConfig": {"Comment": ""},
    }
    if vpc:
        request["VPC"] = {"VPCRegion": "us-east-1", "VPCId": vpc}
    created = client.create_hosted_zone(**request)
    return zone_id(created["HostedZone"]["Id"])


def health_config(path="/"):
    return {
        "Type": "HTTP",
        "FullyQualifiedDomainName": "ops.example.com",
        "Port": 80,
        "ResourcePath": path,
        "RequestInterval": 30,
        "FailureThreshold": 3,
    }


def ensure_health_check(client, caller=HC_CALLER):
    return client.create_health_check(
        CallerReference=caller, HealthCheckConfig=health_config()
    )["HealthCheck"]["Id"]


def change_record(client, zone, action, name, value):
    return client.change_resource_record_sets(
        HostedZoneId=zone,
        ChangeBatch={
            "Changes": [
                {
                    "Action": action,
                    "ResourceRecordSet": {
                        "Name": name,
                        "Type": "A",
                        "TTL": 300,
                        "ResourceRecords": [{"Value": value}],
                    },
                }
            ]
        },
    )["ChangeInfo"]


def test_the_route53_sdk_runs_the_hosted_zone_lifecycle(sdk):
    client = sdk("route53")
    name = f"ops-sdk-{time.time_ns()}.example.com."
    caller = f"ops-sdk-zone-{time.time_ns()}"
    created = client.create_hosted_zone(
        Name=name, CallerReference=caller, HostedZoneConfig={"Comment": "sdk"}
    )
    zone = zone_id(created["HostedZone"]["Id"])
    assert name in str(client.get_hosted_zone(Id=zone))
    assert zone in str(client.list_hosted_zones())
    assert name in str(client.list_hosted_zones_by_name(DNSName=name))

    client.update_hosted_zone_comment(Id=zone, Comment="managed by sdk")
    assert client.get_hosted_zone(Id=zone)["HostedZone"]["Config"]["Comment"] == (
        "managed by sdk"
    )
    client.delete_hosted_zone(Id=zone)
    try:
        client.get_hosted_zone(Id=zone)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "NoSuchHostedZone"
    else:
        raise AssertionError("the deleted hosted zone was still returned")


def test_the_route53_sdk_associates_vpcs_with_a_hosted_zone(sdk):
    client = sdk("route53")
    zone = ensure_zone(
        client,
        name=f"ops-sdk-priv-{time.time_ns()}.example.com.",
        caller=f"ops-sdk-priv-{time.time_ns()}",
        vpc="vpc-sdk1",
    )
    client.associate_vpc_with_hosted_zone(
        HostedZoneId=zone, VPC={"VPCRegion": "us-east-1", "VPCId": "vpc-sdk2"}
    )
    by_vpc = client.list_hosted_zones_by_vpc(VPCId="vpc-sdk1", VPCRegion="us-east-1")
    assert "HostedZone" in str(by_vpc)
    client.disassociate_vpc_from_hosted_zone(
        HostedZoneId=zone, VPC={"VPCRegion": "us-east-1", "VPCId": "vpc-sdk2"}
    )


def test_the_route53_sdk_changes_lists_and_reads_records(sdk):
    client = sdk("route53")
    zone = ensure_zone(client)
    record = f"www.{ZONE}"
    change = change_record(client, zone, "UPSERT", record, "192.0.2.10")
    assert record in str(client.list_resource_record_sets(HostedZoneId=zone))
    read = client.get_change(Id=change["Id"])
    assert read["ChangeInfo"]["Id"] == change["Id"]
    change_record(client, zone, "DELETE", record, "192.0.2.10")


def test_the_route53_sdk_runs_the_health_check_lifecycle(sdk):
    client = sdk("route53")
    caller = f"ops-sdk-hc-{time.time_ns()}"
    check_id = ensure_health_check(client, caller)
    assert client.get_health_check(HealthCheckId=check_id)["HealthCheck"]["Id"] == (
        check_id
    )
    assert check_id in str(client.list_health_checks())
    updated = client.update_health_check(
        HealthCheckId=check_id, ResourcePath="/ops"
    )["HealthCheck"]
    assert updated["HealthCheckConfig"]["ResourcePath"] == "/ops"
    client.delete_health_check(HealthCheckId=check_id)
    try:
        client.get_health_check(HealthCheckId=check_id)
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "NoSuchHealthCheck"
    else:
        raise AssertionError("the deleted health check was still returned")


def test_the_route53_sdk_changes_and_lists_tags(sdk):
    client = sdk("route53")
    zone = ensure_zone(client)
    client.change_tags_for_resource(
        ResourceType="hostedzone",
        ResourceId=zone,
        AddTags=[{"Key": "env", "Value": "ops"}, {"Key": "drop", "Value": "yes"}],
    )
    tags = client.list_tags_for_resource(
        ResourceType="hostedzone", ResourceId=zone
    )["ResourceTagSet"]["Tags"]
    assert {"Key": "env", "Value": "ops"} in tags
    client.change_tags_for_resource(
        ResourceType="hostedzone", ResourceId=zone, RemoveTagKeys=["drop"]
    )
    remaining = {
        tag["Key"]
        for tag in client.list_tags_for_resource(
            ResourceType="hostedzone", ResourceId=zone
        )["ResourceTagSet"]["Tags"]
    }
    assert "drop" not in remaining
    assert "env" in remaining
