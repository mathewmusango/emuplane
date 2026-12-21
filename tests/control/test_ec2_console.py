"""The EC2 console actions: /api/exec on one side, the signed Query wire on the other.

Every console action is exercised here: a resource created, read, changed and
deleted from the console is checked through the emulator's EC2 Query protocol, and
the reads the pages depend on are driven too. Names are unique per sweep so a second
run never collides, and destructive cases build what they remove.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import uuid
from urllib.parse import urlencode

import signed
from conftest import ACCOUNT, api, requires

REGION = "us-east-1"
VERSION = "2016-11-15"
FORM = {"Content-Type": "application/x-www-form-urlencoded"}
AMI = "ami-12345678"


# ---------------------------------------------------------------------------
# The wire and the console
# ---------------------------------------------------------------------------


def wire(endpoint, action, region=REGION, **params):
    body = urlencode({"Action": action, "Version": VERSION, **params})
    return signed.request(endpoint, "ec2", ACCOUNT, region, "POST", "/", body, FORM)


def wire_ok(endpoint, action, **params):
    status, text = wire(endpoint, action, **params)
    assert status == 200, f"{action} answered {status}: {text[:400]}"
    return text


def exec_action(console, operation, region=REGION, **params):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": region,
            "service": "ec2",
            "operation": operation,
            "params": params,
        },
    )


def action(console, operation, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 200, payload.get("error") or payload
    assert payload["ok"], payload.get("error") or payload
    return payload["body"]


def refused(console, operation, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 400, (status, payload)
    assert not payload["ok"], payload
    return payload


def field(text, tag):
    match = re.search(rf"<{tag}>([^<]*)</{tag}>", text)
    assert match, f"no <{tag}> in {text[:400]}"
    return match.group(1)


def ids(text, tag):
    return re.findall(rf"<{tag}>([^<]+)</{tag}>", text)


def unique(prefix):
    return f"console-ec2-{prefix}-{uuid.uuid4().hex[:8]}"


def make_vpc(console, name, cidr="10.70.0.0/16"):
    return field(action(console, "create-vpc", CidrBlock=cidr, Tags=f"Name={name}"), "vpcId")


def make_subnet(console, vpc_id, cidr="10.70.1.0/24", name=None):
    return field(
        action(
            console,
            "create-subnet",
            VpcId=vpc_id,
            CidrBlock=cidr,
            Tags=f"Name={name or unique('subnet')}",
        ),
        "subnetId",
    )


def make_group(console, vpc_id, name=None):
    return field(
        action(
            console,
            "create-security-group",
            GroupName=name or unique("sg"),
            GroupDescription="console test",
            VpcId=vpc_id,
        ),
        "groupId",
    )


def make_instance(console, **extra):
    text = action(
        console,
        "run-instances",
        ImageId=AMI,
        InstanceType="t3.micro",
        MinCount="1",
        MaxCount="1",
        Tags=f"Name={unique('instance')}",
        **extra,
    )
    found = ids(text, "instanceId")
    assert found, text[:400]
    return found[0]


def acm_call(endpoint, action_name, payload):
    body = json.dumps(payload)
    if os.environ.get("EP_LAB_EMULATOR"):
        status, text = signed.request(
            endpoint, "acm", ACCOUNT, REGION, "POST", "/", body,
            {"X-Amz-Target": f"CertificateManager.{action_name}"},
        )
        assert status == 200, f"ACM {action_name} answered {status}: {text[:400]}"
        return json.loads(text)
    from ministack.core.responses import request_scope  # noqa: PLC0415 - the harness seam
    from ministack.services import acm  # noqa: PLC0415

    with request_scope(ACCOUNT, REGION):
        status, _headers, raw = asyncio.run(
            acm.handle_request(
                "POST", "/",
                {"x-amz-target": f"CertificateManager.{action_name}"},
                body.encode(), {},
            )
        )
    assert status == 200, f"ACM {action_name} answered {status}: {raw[:400]}"
    return json.loads(raw)


def certificate(endpoint, domain):
    for summary in acm_call(endpoint, "ListCertificates", {}).get("CertificateSummaryList", []):
        if summary["DomainName"] == domain and summary["Status"] == "ISSUED":
            return summary["CertificateArn"]
    return acm_call(endpoint, "RequestCertificate", {"DomainName": domain})["CertificateArn"]


def bucket(endpoint, name):
    status, _text = signed.request(endpoint, "s3", ACCOUNT, REGION, "PUT", f"/{name}")
    assert status in (200, 409), f"CreateBucket answered {status}"
    return name


# ---------------------------------------------------------------------------
# Routes and catalogue
# ---------------------------------------------------------------------------


def test_every_ec2_page_is_a_console_route(control):
    for path in (
        "/ec2/home",
        "/ec2/instances",
        "/ec2/instances/i-0123456789abcdef0",
        "/ec2/instances/i-0123456789abcdef0/connect",
        "/ec2/launch-instance",
        "/ec2/instance-types",
        "/ec2/spot-requests",
        "/ec2/capacity-reservations",
        "/ec2/launch-templates",
        "/ec2/launch-templates/lt-0123456789abcdef0",
        "/ec2/amis",
        "/vpc/home",
        "/vpc/settings",
        "/vpc/security-groups",
        "/vpc/security-groups/sg-0123456789abcdef0",
        "/vpc/elastic-ips",
        "/ec2/placement-groups",
        "/ec2/key-pairs",
        "/ec2/security-groups",
        "/ec2/elastic-ips",
        "/ec2/settings",
        "/vpc/vpcs",
        "/vpc/vpcs/vpc-0123456789abcdef0",
        "/vpc/subnets",
        "/vpc/route-tables",
        "/vpc/route-tables/rtb-0123456789abcdef0",
        "/vpc/internet-gateways",
        "/vpc/egress-only-internet-gateways",
        "/vpc/nat-gateways",
        "/vpc/network-acls",
        "/vpc/network-acls/acl-0123456789abcdef0",
        "/vpc/peering-connections",
        "/vpc/dhcp-options",
        "/vpc/endpoints",
        "/vpc/prefix-lists",
        "/vpc/vpn-gateways",
        "/vpc/customer-gateways",
        "/vpc/vpn-connections",
        "/vpc/vpn-connections/vpn-0123456789abcdef0",
        "/vpc/flow-logs",
        "/ec2/network-interfaces",
        "/vpc/transit-gateways",
        "/vpc/transit-gateways/tgw-0123456789abcdef0",
        "/vpc/verified-access",
    ):
        assert control.is_console_route(path), path
    assert not control.is_console_route("/api/browse")


def test_every_ec2_catalogue_action_is_mapped_to_an_operation():
    from pathlib import Path

    from console import CATALOGUE

    coverage_path = Path(__file__).resolve().parents[2] / "coverage" / "ec2.json"
    with coverage_path.open(encoding="utf-8") as handle:
        coverage = json.load(handle)
    mapped = coverage["action_operations"]
    gui = coverage["gui"]
    for operation in CATALOGUE["ec2"]["operations"]:
        assert operation["id"] in mapped, operation["id"]
        (name,) = mapped[operation["id"]]
        assert name in gui, name


def test_console_refuses_a_missing_required_parameter(console):
    payload = refused(console, "describe-instance-attribute", InstanceId="i-123")
    assert "Attribute" in payload["error"]
    payload = refused(console, "create-vpc")
    assert "CidrBlock" in payload["error"]


def test_a_large_describe_response_is_not_truncated():
    from console import run_action

    items = "".join(
        f"<item><instanceId>i-{index:017x}</instanceId><vpcId>vpc-00000000000000001</vpcId></item>"
        for index in range(4000)
    )
    body = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        "<DescribeInstancesResponse><reservationSet><item>"
        f"<instancesSet>{items}</instancesSet>"
        "</item></reservationSet></DescribeInstancesResponse>"
    )
    assert len(body) > 200000

    def call(account, region, service, **kwargs):
        assert service == "ec2"
        return 200, body

    result = run_action("ec2", "describe-instances", {}, ACCOUNT, REGION, call, None)
    assert result["ok"]
    assert result["body"] == body
    assert result["body"].endswith("</DescribeInstancesResponse>")


# ---------------------------------------------------------------------------
# Instances
# ---------------------------------------------------------------------------


def test_instance_lifecycle_from_console_is_read_back_on_the_wire(console, s3_endpoint):
    instance_id = make_instance(console)
    described = wire_ok(
        s3_endpoint, "DescribeInstances", **{"InstanceId.1": instance_id}
    )
    assert instance_id in described
    assert "Name" in described and "console-ec2-instance-" in described

    listed = action(console, "describe-instances", InstanceIds=instance_id)
    assert instance_id in listed
    attribute = action(
        console,
        "describe-instance-attribute",
        InstanceId=instance_id,
        Attribute="instanceType",
    )
    assert "t3.micro" in attribute
    types = action(console, "describe-instance-types", InstanceTypes="t3.micro")
    assert "t3.micro" in types
    status = action(console, "describe-instance-status", InstanceIds=instance_id)
    assert instance_id in status
    credit = action(
        console, "describe-instance-credit-specifications", InstanceIds=instance_id
    )
    assert instance_id in credit
    action(
        console,
        "modify-instance-maintenance-options",
        InstanceId=instance_id,
        AutoRecovery="default",
    )
    assert "spotInstanceRequestSet" in action(console, "describe-spot-instance-requests")
    assert "capacityReservationSet" in action(console, "describe-capacity-reservations")
    assert "availabilityZoneInfo" in action(console, "describe-availability-zones")

    action(console, "reboot-instances", InstanceIds=instance_id)
    action(console, "stop-instances", InstanceIds=instance_id)
    assert "<name>stopped</name>" in wire_ok(
        s3_endpoint, "DescribeInstances", **{"InstanceId.1": instance_id}
    )
    action(console, "start-instances", InstanceIds=instance_id)
    assert "<name>running</name>" in wire_ok(
        s3_endpoint, "DescribeInstances", **{"InstanceId.1": instance_id}
    )
    action(console, "terminate-instances", InstanceIds=instance_id)
    assert "<name>terminated</name>" in wire_ok(
        s3_endpoint, "DescribeInstances", **{"InstanceId.1": instance_id}
    )


def test_iam_instance_profile_from_console_is_read_back_on_the_wire(console, s3_endpoint):
    name = unique("profile")
    body = urlencode(
        {"Action": "CreateInstanceProfile", "Version": "2010-05-08", "InstanceProfileName": name}
    )
    status, text = signed.request(s3_endpoint, "iam", ACCOUNT, REGION, "POST", "/", body)
    assert status == 200, text[:400]
    profile_arn = f"arn:aws:iam::{ACCOUNT}:instance-profile/{name}"
    instance_id = make_instance(console)
    associated = action(
        console,
        "associate-iam-instance-profile",
        InstanceId=instance_id,
        IamInstanceProfileArn=profile_arn,
    )
    association_id = field(associated, "associationId")
    assert profile_arn in associated
    listed = action(
        console,
        "describe-iam-instance-profile-associations",
        AssociationIds=association_id,
    )
    assert association_id in listed
    replaced = action(
        console,
        "replace-iam-instance-profile-association",
        AssociationId=association_id,
        IamInstanceProfileArn=profile_arn,
    )
    assert profile_arn in replaced
    action(console, "disassociate-iam-instance-profile", AssociationId=association_id)
    assert "<state>disassociated</state>" in wire_ok(
        s3_endpoint,
        "DescribeIamInstanceProfileAssociations",
        **{"AssociationId.1": association_id},
    )
    action(console, "terminate-instances", InstanceIds=instance_id)


# ---------------------------------------------------------------------------
# Security groups, key pairs, placement groups, images
# ---------------------------------------------------------------------------


def test_security_groups_and_rules_from_console(console, s3_endpoint):
    vpc_id = make_vpc(console, unique("sg-vpc"))
    group_id = make_group(console, vpc_id)
    listed = action(console, "describe-security-groups", GroupIds=group_id)
    assert group_id in listed
    action(
        console,
        "authorize-security-group-ingress",
        GroupId=group_id,
        IpProtocol="tcp",
        FromPort="80",
        ToPort="80",
        CidrIp="203.0.113.0/24",
        Description="web",
    )
    assert "203.0.113.0/24" in wire_ok(
        s3_endpoint, "DescribeSecurityGroups", **{"GroupId.1": group_id}
    )
    rules = action(console, "describe-security-group-rules", SecurityGroupIds=group_id)
    assert "sgr-" in rules
    action(
        console,
        "authorize-security-group-egress",
        GroupId=group_id,
        IpProtocol="tcp",
        FromPort="443",
        ToPort="443",
        CidrIp="10.0.0.0/8",
    )
    assert "10.0.0.0/8" in wire_ok(
        s3_endpoint, "DescribeSecurityGroups", **{"GroupId.1": group_id}
    )
    action(
        console,
        "revoke-security-group-ingress",
        GroupId=group_id,
        IpProtocol="tcp",
        FromPort="80",
        ToPort="80",
        CidrIp="203.0.113.0/24",
    )
    action(
        console,
        "revoke-security-group-egress",
        GroupId=group_id,
        IpProtocol="tcp",
        FromPort="443",
        ToPort="443",
        CidrIp="10.0.0.0/8",
    )
    described = wire_ok(s3_endpoint, "DescribeSecurityGroups", **{"GroupId.1": group_id})
    assert "203.0.113.0/24" not in described
    assert "10.0.0.0/8" not in described
    action(console, "delete-security-group", GroupId=group_id)
    status, text = wire(s3_endpoint, "DescribeSecurityGroups", **{"GroupId.1": group_id})
    assert status == 400 and "InvalidGroup.NotFound" in text
    action(console, "delete-vpc", VpcId=vpc_id)


def test_key_pairs_and_placement_groups_from_console(console, s3_endpoint):
    key_name = unique("key")
    created = action(console, "create-key-pair", KeyName=key_name, KeyType="ed25519")
    assert "<keyMaterial>" in created
    listed = action(console, "describe-key-pairs", KeyNames=key_name)
    assert key_name in listed
    action(console, "delete-key-pair", KeyName=key_name)
    assert key_name not in action(console, "describe-key-pairs")

    imported = unique("imported")
    action(
        console,
        "import-key-pair",
        KeyName=imported,
        PublicKeyMaterial="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIA==",
    )
    assert imported in wire_ok(s3_endpoint, "DescribeKeyPairs")
    action(console, "delete-key-pair", KeyName=imported)

    group_name = unique("pg")
    action(
        console,
        "create-placement-group",
        GroupName=group_name,
        Strategy="spread",
        SpreadLevel="rack",
    )
    assert group_name in action(console, "describe-placement-groups", GroupNames=group_name)
    action(console, "delete-placement-group", GroupName=group_name)
    assert group_name not in action(console, "describe-placement-groups")


def test_images_from_console(console, s3_endpoint):
    name = unique("ami")
    image_id = field(
        action(
            console,
            "register-image",
            Name=name,
            Description="console image",
            Architecture="x86_64",
            RootDeviceName="/dev/xvda",
        ),
        "imageId",
    )
    listed = action(console, "describe-images", ImageIds=image_id)
    assert image_id in listed
    action(
        console,
        "modify-image-attribute",
        ImageId=image_id,
        Attribute="launchPermission",
        OperationType="add",
        UserIds="222222222222",
        UserGroups="all",
    )
    attribute = action(
        console,
        "describe-image-attribute",
        ImageId=image_id,
        Attribute="launchPermission",
    )
    assert "222222222222" in attribute
    assert "all" in attribute
    action(
        console,
        "reset-image-attribute",
        ImageId=image_id,
        Attribute="launchPermission",
    )
    after = action(
        console,
        "describe-image-attribute",
        ImageId=image_id,
        Attribute="launchPermission",
    )
    assert "222222222222" not in after
    action(console, "deregister-image", ImageId=image_id)
    assert image_id not in action(console, "describe-images", ImageIds=image_id)


# ---------------------------------------------------------------------------
# VPCs, subnets, route tables and gateways
# ---------------------------------------------------------------------------


def test_vpc_network_from_console(console, s3_endpoint):
    vpc_id = make_vpc(console, unique("vpc"))
    assert vpc_id in action(console, "describe-vpcs", VpcIds=vpc_id)
    action(console, "modify-vpc-attribute", VpcId=vpc_id, EnableDnsHostnames="true")
    attribute = action(
        console, "describe-vpc-attribute", VpcId=vpc_id, Attribute="enableDnsHostnames"
    )
    assert "true" in attribute
    association = field(
        action(
            console, "associate-vpc-cidr-block", VpcId=vpc_id, CidrBlock="10.71.0.0/16"
        ),
        "associationId",
    )
    action(console, "disassociate-vpc-cidr-block", AssociationId=association)

    subnet_id = make_subnet(console, vpc_id)
    assert subnet_id in action(console, "describe-subnets", SubnetIds=subnet_id)
    action(
        console,
        "modify-subnet-attribute",
        SubnetId=subnet_id,
        MapPublicIpOnLaunch="true",
        EnableDns64="false",
        PrivateDnsHostnameTypeOnLaunch="ip-name",
    )
    assert "<mapPublicIpOnLaunch>true</mapPublicIpOnLaunch>" in wire_ok(
        s3_endpoint, "DescribeSubnets", **{"SubnetId.1": subnet_id}
    )

    table_id = field(
        action(console, "create-route-table", VpcId=vpc_id, Tags="Name=console-rtb"),
        "routeTableId",
    )
    assert table_id in action(console, "describe-route-tables", RouteTableIds=table_id)
    route_assoc = field(
        action(console, "associate-route-table", RouteTableId=table_id, SubnetId=subnet_id),
        "associationId",
    )
    second_table = field(
        action(console, "create-route-table", VpcId=vpc_id), "routeTableId"
    )
    replacement = field(
        action(
            console,
            "replace-route-table-association",
            AssociationId=route_assoc,
            RouteTableId=second_table,
        ),
        "newAssociationId",
    )
    assert replacement in wire_ok(
        s3_endpoint, "DescribeRouteTables", **{"RouteTableId.1": second_table}
    )
    action(console, "disassociate-route-table", AssociationId=replacement)

    igw_id = field(action(console, "create-internet-gateway"), "internetGatewayId")
    assert igw_id in action(console, "describe-internet-gateways", InternetGatewayIds=igw_id)
    action(console, "attach-internet-gateway", InternetGatewayId=igw_id, VpcId=vpc_id)
    assert f"<vpcId>{vpc_id}</vpcId>" in wire_ok(
        s3_endpoint, "DescribeInternetGateways", **{"InternetGatewayId.1": igw_id}
    )
    action(console, "detach-internet-gateway", InternetGatewayId=igw_id, VpcId=vpc_id)
    action(console, "delete-internet-gateway", InternetGatewayId=igw_id)

    action(
        console,
        "create-route",
        RouteTableId=table_id,
        DestinationCidrBlock="172.16.0.0/16",
        GatewayId=igw_id,
    )
    action(
        console,
        "replace-route",
        RouteTableId=table_id,
        DestinationCidrBlock="172.16.0.0/16",
        VpcPeeringConnectionId="pcx-00000001",
    )
    action(
        console,
        "delete-route",
        RouteTableId=table_id,
        DestinationCidrBlock="172.16.0.0/16",
    )

    eigw_id = field(
        action(console, "create-egress-only-internet-gateway", VpcId=vpc_id),
        "egressOnlyInternetGatewayId",
    )
    assert eigw_id in action(
        console, "describe-egress-only-internet-gateways",
        EgressOnlyInternetGatewayIds=eigw_id,
    )
    action(
        console, "delete-egress-only-internet-gateway",
        EgressOnlyInternetGatewayId=eigw_id,
    )
    action(console, "delete-route-table", RouteTableId=table_id)
    action(console, "delete-route-table", RouteTableId=second_table)
    action(console, "delete-subnet", SubnetId=subnet_id)
    action(console, "delete-vpc", VpcId=vpc_id)


def test_network_interfaces_from_console(console, s3_endpoint):
    vpc_id = make_vpc(console, unique("eni-vpc"))
    subnet_id = make_subnet(console, vpc_id)
    group_id = make_group(console, vpc_id)
    instance_id = make_instance(console)
    eni_id = field(
        action(
            console,
            "create-network-interface",
            SubnetId=subnet_id,
            Description="console eni",
            SecurityGroupIds=group_id,
            PrivateIpAddress="10.70.1.20",
        ),
        "networkInterfaceId",
    )
    assert eni_id in action(
        console, "describe-network-interfaces", NetworkInterfaceIds=eni_id
    )
    attachment = field(
        action(
            console,
            "attach-network-interface",
            NetworkInterfaceId=eni_id,
            InstanceId=instance_id,
            DeviceIndex="1",
        ),
        "attachmentId",
    )
    action(console, "detach-network-interface", AttachmentId=attachment)
    action(console, "delete-network-interface", NetworkInterfaceId=eni_id)
    action(console, "terminate-instances", InstanceIds=instance_id)
    action(console, "delete-security-group", GroupId=group_id)
    action(console, "delete-subnet", SubnetId=subnet_id)
    action(console, "delete-vpc", VpcId=vpc_id)


def test_vpc_endpoints_and_prefix_lists_from_console(console, s3_endpoint):
    vpc_id = make_vpc(console, unique("vpce-vpc"))
    table_id = field(action(console, "create-route-table", VpcId=vpc_id), "routeTableId")
    endpoint_id = field(
        action(
            console,
            "create-vpc-endpoint",
            VpcId=vpc_id,
            ServiceName=f"com.amazonaws.{REGION}.s3",
            VpcEndpointType="Gateway",
            RouteTableIds=table_id,
            PolicyDocument='{"Version":"2012-10-17","Statement":[]}',
        ),
        "vpcEndpointId",
    )
    listed = action(console, "describe-vpc-endpoints", VpcEndpointIds=endpoint_id)
    assert endpoint_id in listed
    action(
        console,
        "modify-vpc-endpoint",
        VpcEndpointId=endpoint_id,
        AddRouteTableIds=table_id,
        PolicyDocument='{"Version":"2012-10-17","Statement":[{"Effect":"Allow"}]}',
    )
    action(console, "delete-vpc-endpoints", VpcEndpointIds=endpoint_id)
    assert endpoint_id not in action(
        console, "describe-vpc-endpoints", VpcEndpointIds=endpoint_id
    )
    action(console, "delete-route-table", RouteTableId=table_id)
    action(console, "delete-vpc", VpcId=vpc_id)

    name = unique("pl")
    prefix_id = field(
        action(
            console,
            "create-managed-prefix-list",
            PrefixListName=name,
            AddressFamily="IPv4",
            MaxEntries="10",
            Entries="10.50.0.0/16|web\n10.51.0.0/16|api",
        ),
        "prefixListId",
    )
    assert prefix_id in action(console, "describe-managed-prefix-lists", PrefixListIds=prefix_id)
    assert "prefixListSet" in action(console, "describe-prefix-lists")
    entries = action(console, "get-managed-prefix-list-entries", PrefixListId=prefix_id)
    assert "10.50.0.0/16" in entries
    action(
        console,
        "modify-managed-prefix-list",
        PrefixListId=prefix_id,
        AddEntries="10.52.0.0/16|new",
        RemoveEntries="10.51.0.0/16|api",
    )
    entries = action(console, "get-managed-prefix-list-entries", PrefixListId=prefix_id)
    assert "10.52.0.0/16" in entries
    action(console, "delete-managed-prefix-list", PrefixListId=prefix_id)
    assert "<prefixListSet></prefixListSet>" in wire_ok(
        s3_endpoint, "DescribeManagedPrefixLists", **{"PrefixListId.1": prefix_id}
    )


def test_nat_gateways_network_acls_and_flow_logs_from_console(console, s3_endpoint):
    vpc_id = make_vpc(console, unique("nacl-vpc"))
    subnet_id = make_subnet(console, vpc_id)
    allocation_id = field(
        action(console, "allocate-address", Domain="vpc"), "allocationId"
    )
    assert allocation_id in action(console, "describe-addresses", AllocationIds=allocation_id)
    assert "ptrRecord" in action(
        console, "describe-addresses-attribute", AllocationIds=allocation_id
    )
    nat_id = field(
        action(
            console,
            "create-nat-gateway",
            SubnetId=subnet_id,
            AllocationId=allocation_id,
            ConnectivityType="public",
        ),
        "natGatewayId",
    )
    assert nat_id in action(console, "describe-nat-gateways", NatGatewayIds=nat_id)
    action(console, "delete-nat-gateway", NatGatewayId=nat_id)
    action(console, "release-address", AllocationId=allocation_id)

    acl_id = field(action(console, "create-network-acl", VpcId=vpc_id), "networkAclId")
    assert acl_id in action(console, "describe-network-acls", NetworkAclIds=acl_id)
    action(
        console,
        "create-network-acl-entry",
        NetworkAclId=acl_id,
        RuleNumber="100",
        Protocol="6",
        RuleAction="allow",
        Egress="false",
        CidrBlock="192.0.2.0/24",
        PortFrom="80",
        PortTo="80",
    )
    assert "<ruleNumber>100</ruleNumber>" in wire_ok(
        s3_endpoint, "DescribeNetworkAcls", **{"NetworkAclId.1": acl_id}
    )
    action(
        console,
        "replace-network-acl-entry",
        NetworkAclId=acl_id,
        RuleNumber="100",
        Protocol="6",
        RuleAction="deny",
        Egress="false",
        CidrBlock="198.51.100.0/24",
    )
    described = wire_ok(s3_endpoint, "DescribeNetworkAcls", **{"NetworkAclId.1": acl_id})
    assert "198.51.100.0/24" in described and "<ruleAction>deny</ruleAction>" in described
    action(
        console,
        "delete-network-acl-entry",
        NetworkAclId=acl_id,
        RuleNumber="100",
        Egress="false",
    )
    # No EC2 call creates an association from outside, so the emulator's seeded
    # association is the one a replacement moves.
    moved = field(
        action(
            console,
            "replace-network-acl-association",
            AssociationId="aclassoc-00000001",
            NetworkAclId=acl_id,
        ),
        "newAssociationId",
    )
    assert moved in wire_ok(s3_endpoint, "DescribeNetworkAcls", **{"NetworkAclId.1": acl_id})
    action(console, "delete-network-acl", NetworkAclId=acl_id)

    created_logs = action(
        console,
        "create-flow-logs",
        ResourceIds=vpc_id,
        ResourceType="VPC",
        TrafficType="ALL",
        LogDestinationType="cloud-watch-logs",
        LogGroupName=unique("logs"),
    )
    log_id = re.search(r"<flowLogIdSet><item>([^<]+)</item>", created_logs)
    assert log_id, created_logs[:400]
    assert log_id.group(1) in action(console, "describe-flow-logs")
    action(console, "delete-flow-logs", FlowLogIds=log_id.group(1))
    action(console, "delete-subnet", SubnetId=subnet_id)
    action(console, "delete-vpc", VpcId=vpc_id)


def test_addresses_peering_and_dhcp_from_console(console, s3_endpoint):
    first_vpc = make_vpc(console, unique("peer-a"), "10.72.0.0/16")
    second_vpc = make_vpc(console, unique("peer-b"), "10.73.0.0/16")
    peering = field(
        action(
            console,
            "create-vpc-peering-connection",
            VpcId=first_vpc,
            PeerVpcId=second_vpc,
        ),
        "vpcPeeringConnectionId",
    )
    assert peering in action(
        console,
        "describe-vpc-peering-connections",
        VpcPeeringConnectionIds=peering,
    )
    action(console, "accept-vpc-peering-connection", VpcPeeringConnectionId=peering)
    assert "<code>active</code>" in wire_ok(
        s3_endpoint,
        "DescribeVpcPeeringConnections",
        **{"VpcPeeringConnectionId.1": peering},
    )
    action(console, "delete-vpc-peering-connection", VpcPeeringConnectionId=peering)

    options_id = field(
        action(
            console,
            "create-dhcp-options",
            DomainName="console.internal",
            DomainNameServers="10.72.0.2, 10.72.0.3",
            NtpServers="10.72.0.4",
        ),
        "dhcpOptionsId",
    )
    assert "<key>domain-name</key>" in action(
        console, "describe-dhcp-options", DhcpOptionsIds=options_id
    )
    assert "console.internal" in wire_ok(
        s3_endpoint, "DescribeDhcpOptions", **{"DhcpOptionsId.1": options_id}
    )
    assert options_id in action(console, "describe-dhcp-options", DhcpOptionsIds=options_id)
    action(console, "associate-dhcp-options", DhcpOptionsId=options_id, VpcId=first_vpc)
    assert options_id in wire_ok(
        s3_endpoint, "DescribeVpcs", **{"VpcId.1": first_vpc}
    )
    action(console, "delete-dhcp-options", DhcpOptionsId=options_id)

    allocation_id = field(
        action(console, "allocate-address", Domain="vpc"), "allocationId"
    )
    subnet_id = make_subnet(console, first_vpc, "10.72.1.0/24")
    instance_id = make_instance(console, SubnetId=subnet_id)
    association = field(
        action(
            console,
            "associate-address",
            AllocationId=allocation_id,
            InstanceId=instance_id,
        ),
        "associationId",
    )
    assert association in wire_ok(
        s3_endpoint, "DescribeAddresses", **{"AllocationId.1": allocation_id}
    )
    action(console, "disassociate-address", AssociationId=association)
    action(console, "release-address", AllocationId=allocation_id)
    action(console, "terminate-instances", InstanceIds=instance_id)
    action(console, "delete-subnet", SubnetId=subnet_id)
    action(console, "delete-vpc", VpcId=second_vpc)
    action(console, "delete-vpc", VpcId=first_vpc)


def test_vpn_and_customer_gateways_from_console(console, s3_endpoint):
    vpc_id = make_vpc(console, unique("vpn-vpc"))
    table_id = field(action(console, "create-route-table", VpcId=vpc_id), "routeTableId")
    vpn_id = field(
        action(console, "create-vpn-gateway", Type="ipsec.1", AmazonSideAsn="64512"),
        "vpnGatewayId",
    )
    assert vpn_id in action(console, "describe-vpn-gateways", VpnGatewayIds=vpn_id)
    action(console, "attach-vpn-gateway", VpnGatewayId=vpn_id, VpcId=vpc_id)
    assert f"<vpcId>{vpc_id}</vpcId>" in wire_ok(
        s3_endpoint, "DescribeVpnGateways", **{"VpnGatewayId.1": vpn_id}
    )
    action(
        console,
        "enable-vgw-route-propagation",
        GatewayId=vpn_id,
        RouteTableId=table_id,
    )
    assert f"<gatewayId>{vpn_id}</gatewayId>" in wire_ok(
        s3_endpoint, "DescribeRouteTables", **{"RouteTableId.1": table_id}
    )
    action(
        console,
        "disable-vgw-route-propagation",
        GatewayId=vpn_id,
        RouteTableId=table_id,
    )
    assert f"<gatewayId>{vpn_id}</gatewayId>" not in wire_ok(
        s3_endpoint, "DescribeRouteTables", **{"RouteTableId.1": table_id}
    )

    customer_id = field(
        action(
            console,
            "create-customer-gateway",
            Type="ipsec.1",
            BgpAsn="65000",
            IpAddress="203.0.113.9",
        ),
        "customerGatewayId",
    )
    assert customer_id in action(
        console, "describe-customer-gateways", CustomerGatewayIds=customer_id
    )
    connection_id = field(
        action(
            console,
            "create-vpn-connection",
            CustomerGatewayId=customer_id,
            VpnGatewayId=vpn_id,
            Type="ipsec.1",
            StaticRoutesOnly="true",
            Tags="Name=console-vpn",
        ),
        "vpnConnectionId",
    )
    listed = action(console, "describe-vpn-connections", VpnConnectionIds=connection_id)
    assert connection_id in listed and "console-vpn" in listed
    assert "<staticRoutesOnly>true</staticRoutesOnly>" in wire_ok(
        s3_endpoint, "DescribeVpnConnections", **{"VpnConnectionId.1": connection_id}
    )
    action(
        console,
        "create-vpn-connection-route",
        VpnConnectionId=connection_id,
        DestinationCidrBlock="10.80.0.0/16",
    )
    assert "10.80.0.0/16" in action(
        console, "describe-vpn-connections", VpnConnectionIds=connection_id
    )
    action(
        console,
        "delete-vpn-connection-route",
        VpnConnectionId=connection_id,
        DestinationCidrBlock="10.80.0.0/16",
    )
    assert "10.80.0.0/16" not in action(
        console, "describe-vpn-connections", VpnConnectionIds=connection_id
    )
    action(console, "delete-vpn-connection", VpnConnectionId=connection_id)
    assert connection_id not in action(console, "describe-vpn-connections")
    action(console, "delete-customer-gateway", CustomerGatewayId=customer_id)
    action(console, "detach-vpn-gateway", VpnGatewayId=vpn_id, VpcId=vpc_id)
    action(console, "delete-vpn-gateway", VpnGatewayId=vpn_id)
    action(console, "delete-route-table", RouteTableId=table_id)
    action(console, "delete-vpc", VpcId=vpc_id)


# ---------------------------------------------------------------------------
# Launch templates, fleets and tags
# ---------------------------------------------------------------------------


def test_launch_templates_and_fleets_from_console(console, s3_endpoint):
    name = unique("lt")
    template_id = field(
        action(
            console,
            "create-launch-template",
            LaunchTemplateName=name,
            VersionDescription="first",
            ImageId=AMI,
            InstanceType="t3.micro",
        ),
        "launchTemplateId",
    )
    assert template_id in action(
        console, "describe-launch-templates", LaunchTemplateIds=template_id
    )
    versions = action(
        console,
        "describe-launch-template-versions",
        LaunchTemplateId=template_id,
    )
    assert "<versionNumber>1</versionNumber>" in versions
    action(
        console,
        "create-launch-template-version",
        LaunchTemplateId=template_id,
        SourceVersion="1",
        VersionDescription="second",
        ImageId=AMI,
        InstanceType="t3.small",
    )
    modified = action(
        console,
        "modify-launch-template",
        LaunchTemplateId=template_id,
        SetDefaultVersion="2",
    )
    assert "2" in modified
    wire_ok(
        s3_endpoint,
        "DescribeLaunchTemplateVersions",
        LaunchTemplateId=template_id,
    )
    fleet_id = field(
        action(
            console,
            "create-fleet",
            Type="instant",
            TotalTargetCapacity="1",
            DefaultTargetCapacityType="on-demand",
            LaunchTemplateId=template_id,
            LaunchTemplateVersion="2",
        ),
        "fleetId",
    )
    assert fleet_id in action(console, "describe-fleets", FleetIds=fleet_id)
    action(console, "delete-launch-template", LaunchTemplateId=template_id)


def test_tags_from_console(console, s3_endpoint):
    vpc_id = make_vpc(console, unique("tags-vpc"))
    action(
        console,
        "create-tags",
        ResourceIds=vpc_id,
        Tags="env=console, team=platform",
    )
    listed = action(console, "describe-tags", Filters=json.dumps([
        {"Name": "resource-id", "Values": [vpc_id]}
    ]))
    assert "env" in listed and "platform" in listed
    action(console, "delete-tags", ResourceIds=vpc_id, Tags="team=platform")
    listed = action(console, "describe-tags", Filters=json.dumps([
        {"Name": "resource-id", "Values": [vpc_id]}
    ]))
    assert "env" in listed and "platform" not in listed
    action(console, "delete-vpc", VpcId=vpc_id)


# ---------------------------------------------------------------------------
# Transit Gateways
# ---------------------------------------------------------------------------


def test_transit_gateway_from_console(console, s3_endpoint):
    requires("ec2", "CreateTransitGateway")
    vpc_id = make_vpc(console, unique("tgw-vpc"))
    subnet_id = make_subnet(console, vpc_id)
    gateway_id = field(
        action(
            console,
            "create-transit-gateway",
            Description="console tgw",
            AmazonSideAsn="64512",
            DefaultRouteTableAssociation="enable",
            DefaultRouteTablePropagation="enable",
            DnsSupport="enable",
        ),
        "transitGatewayId",
    )
    assert gateway_id in action(console, "describe-transit-gateways", TransitGatewayIds=gateway_id)
    action(console, "create-tags", ResourceIds=gateway_id, Tags="env=console-tagged")
    assert "console-tagged" in action(
        console, "describe-transit-gateways", TransitGatewayIds=gateway_id
    )
    action(
        console,
        "modify-transit-gateway",
        TransitGatewayId=gateway_id,
        Description="updated tgw",
    )
    assert "updated tgw" in wire_ok(
        s3_endpoint, "DescribeTransitGateways", **{"TransitGatewayId.1": gateway_id}
    )
    table_id = field(
        action(console, "create-transit-gateway-route-table", TransitGatewayId=gateway_id),
        "transitGatewayRouteTableId",
    )
    assert table_id in action(
        console, "describe-transit-gateway-route-tables",
        TransitGatewayRouteTableIds=table_id,
    )
    attachment_id = field(
        action(
            console,
            "create-transit-gateway-vpc-attachment",
            TransitGatewayId=gateway_id,
            VpcId=vpc_id,
            SubnetIds=subnet_id,
        ),
        "transitGatewayAttachmentId",
    )
    assert attachment_id in action(
        console,
        "describe-transit-gateway-attachments",
        TransitGatewayAttachmentIds=attachment_id,
    )
    assert attachment_id in action(
        console,
        "describe-transit-gateway-vpc-attachments",
        TransitGatewayAttachmentIds=attachment_id,
    )
    action(
        console,
        "modify-transit-gateway-vpc-attachment",
        TransitGatewayAttachmentId=attachment_id,
        RemoveSubnetIds=subnet_id,
    )
    action(
        console,
        "associate-transit-gateway-route-table",
        TransitGatewayRouteTableId=table_id,
        TransitGatewayAttachmentId=attachment_id,
    )
    associations = action(
        console,
        "get-transit-gateway-route-table-associations",
        TransitGatewayRouteTableId=table_id,
    )
    assert attachment_id in associations
    action(
        console,
        "disassociate-transit-gateway-route-table",
        TransitGatewayRouteTableId=table_id,
        TransitGatewayAttachmentId=attachment_id,
    )
    action(
        console,
        "enable-transit-gateway-route-table-propagation",
        TransitGatewayRouteTableId=table_id,
        TransitGatewayAttachmentId=attachment_id,
    )
    propagations = action(
        console,
        "get-transit-gateway-route-table-propagations",
        TransitGatewayRouteTableId=table_id,
    )
    assert attachment_id in propagations
    action(
        console,
        "disable-transit-gateway-route-table-propagation",
        TransitGatewayRouteTableId=table_id,
        TransitGatewayAttachmentId=attachment_id,
    )
    action(
        console,
        "create-transit-gateway-route",
        TransitGatewayRouteTableId=table_id,
        DestinationCidrBlock="10.70.0.0/16",
        TransitGatewayAttachmentId=attachment_id,
    )
    routes = action(
        console,
        "search-transit-gateway-routes",
        TransitGatewayRouteTableId=table_id,
        Filters=json.dumps([{"Name": "route-search.exact-match", "Values": ["10.70.0.0/16"]}]),
    )
    assert "10.70.0.0/16" in routes
    action(
        console,
        "delete-transit-gateway-route",
        TransitGatewayRouteTableId=table_id,
        DestinationCidrBlock="10.70.0.0/16",
    )
    action(
        console,
        "delete-transit-gateway-vpc-attachment",
        TransitGatewayAttachmentId=attachment_id,
    )
    action(console, "delete-transit-gateway-route-table", TransitGatewayRouteTableId=table_id)
    action(console, "delete-transit-gateway", TransitGatewayId=gateway_id)
    action(console, "delete-subnet", SubnetId=subnet_id)
    action(console, "delete-vpc", VpcId=vpc_id)


# ---------------------------------------------------------------------------
# Verified Access
# ---------------------------------------------------------------------------


def test_verified_access_from_console(console, s3_endpoint):
    vpc_id = make_vpc(console, unique("va-vpc"))
    subnet_id = make_subnet(console, vpc_id)
    group_security = make_group(console, vpc_id)
    eni_id = field(
        action(
            console,
            "create-network-interface",
            SubnetId=subnet_id,
            SecurityGroupIds=group_security,
            PrivateIpAddress="10.70.1.30",
        ),
        "networkInterfaceId",
    )
    cert_arn = certificate(s3_endpoint, "*.emuplane.test")

    va_instance = field(
        action(console, "create-verified-access-instance", Description="console va", FIPSEnabled="false"),
        "verifiedAccessInstanceId",
    )
    assert va_instance in action(
        console, "describe-verified-access-instances",
        VerifiedAccessInstanceIds=va_instance,
    )
    action(console, "create-tags", ResourceIds=va_instance, Tags="env=console-tagged")
    assert "console-tagged" in action(
        console, "describe-verified-access-instances",
        VerifiedAccessInstanceIds=va_instance,
    )
    action(console, "delete-tags", ResourceIds=va_instance, Tags="env=console-tagged")
    action(
        console,
        "modify-verified-access-instance",
        VerifiedAccessInstanceId=va_instance,
        Description="updated va",
    )
    provider_id = field(
        action(
            console,
            "create-verified-access-trust-provider",
            TrustProviderType="user",
            UserTrustProviderType="oidc",
            PolicyReferenceName="console_va",
            Description="console oidc",
            Issuer="https://issuer.emuplane.test",
            AuthorizationEndpoint="https://issuer.emuplane.test/authorize",
            TokenEndpoint="https://issuer.emuplane.test/token",
            UserInfoEndpoint="https://issuer.emuplane.test/userinfo",
            ClientId="emuplane",
            ClientSecret="not-a-real-secret",
            Scope="openid",
        ),
        "verifiedAccessTrustProviderId",
    )
    assert provider_id in action(
        console,
        "describe-verified-access-trust-providers",
        VerifiedAccessTrustProviderIds=provider_id,
    )
    action(
        console,
        "modify-verified-access-trust-provider",
        VerifiedAccessTrustProviderId=provider_id,
        Description="updated oidc",
    )
    action(
        console,
        "attach-verified-access-trust-provider",
        VerifiedAccessInstanceId=va_instance,
        VerifiedAccessTrustProviderId=provider_id,
    )
    logs = bucket(s3_endpoint, "emuplane-verified-access-logs")
    action(
        console,
        "modify-verified-access-instance-logging-configuration",
        VerifiedAccessInstanceId=va_instance,
        LogVersion="ocsf-1.0.0-rc.2",
        IncludeTrustContext="false",
        S3Enabled="true",
        S3BucketName=logs,
        S3Prefix="va/",
        CloudWatchEnabled="false",
        FirehoseEnabled="false",
    )
    logging = action(
        console,
        "describe-verified-access-instance-logging-configurations",
        VerifiedAccessInstanceIds=va_instance,
    )
    assert logs in logging

    group_id = field(
        action(
            console,
            "create-verified-access-group",
            VerifiedAccessInstanceId=va_instance,
            Description="console va group",
            PolicyDocument='{"Version":"2012-10-17","Statement":[]}',
        ),
        "verifiedAccessGroupId",
    )
    assert group_id in action(
        console, "describe-verified-access-groups", VerifiedAccessGroupIds=group_id
    )
    action(
        console,
        "modify-verified-access-group",
        VerifiedAccessGroupId=group_id,
        Description="updated group",
    )
    policy = action(console, "get-verified-access-group-policy", VerifiedAccessGroupId=group_id)
    assert "policyDocument" in policy
    action(
        console,
        "modify-verified-access-group-policy",
        VerifiedAccessGroupId=group_id,
        PolicyEnabled="true",
        PolicyDocument='{"Version":"2012-10-17","Statement":[{"Effect":"Allow"}]}',
    )

    endpoint_id = field(
        action(
            console,
            "create-verified-access-endpoint",
            VerifiedAccessGroupId=group_id,
            EndpointType="network-interface",
            AttachmentType="vpc",
            DomainCertificateArn=cert_arn,
            ApplicationDomain="console.emuplane.test",
            EndpointDomainPrefix="console",
            NetworkInterfaceId=eni_id,
            NetworkInterfaceProtocol="http",
            NetworkInterfacePort="80",
            SecurityGroupIds=group_security,
            Description="console endpoint",
        ),
        "verifiedAccessEndpointId",
    )
    assert endpoint_id in action(
        console,
        "describe-verified-access-endpoints",
        VerifiedAccessEndpointIds=endpoint_id,
    )
    action(
        console,
        "modify-verified-access-endpoint",
        VerifiedAccessEndpointId=endpoint_id,
        Description="updated endpoint",
    )
    endpoint_policy = action(
        console, "get-verified-access-endpoint-policy", VerifiedAccessEndpointId=endpoint_id
    )
    assert "policyEnabled" in endpoint_policy
    action(
        console,
        "modify-verified-access-endpoint-policy",
        VerifiedAccessEndpointId=endpoint_id,
        PolicyEnabled="true",
        PolicyDocument='{"Version":"2012-10-17","Statement":[{"Effect":"Allow"}]}',
    )
    endpoint_policy = wire_ok(
        s3_endpoint,
        "GetVerifiedAccessEndpointPolicy",
        VerifiedAccessEndpointId=endpoint_id,
    )
    assert "policyDocument" in endpoint_policy
    action(console, "delete-verified-access-endpoint", VerifiedAccessEndpointId=endpoint_id)
    action(console, "delete-verified-access-group", VerifiedAccessGroupId=group_id)
    action(
        console,
        "detach-verified-access-trust-provider",
        VerifiedAccessInstanceId=va_instance,
        VerifiedAccessTrustProviderId=provider_id,
    )
    action(console, "delete-verified-access-trust-provider", VerifiedAccessTrustProviderId=provider_id)
    action(console, "delete-verified-access-instance", VerifiedAccessInstanceId=va_instance)
    action(console, "delete-network-interface", NetworkInterfaceId=eni_id)
    action(console, "delete-security-group", GroupId=group_security)
    action(console, "delete-subnet", SubnetId=subnet_id)
    action(console, "delete-vpc", VpcId=vpc_id)


def test_the_ssm_run_command_console_actions_are_wired():
    import console as console_module

    ids = {op["id"] for op in console_module.CATALOGUE["ssm"]["operations"]}
    assert {"describe-instance-information", "send-command", "get-command-invocation"} <= ids
    body = console_module._ssm_send_command_body(
        {"InstanceIds": "i-0123456789abcdef0, i-0fedcba9876543210", "Commands": "uname -a"}
    )
    assert body == {
        "DocumentName": "AWS-RunShellScript",
        "InstanceIds": ["i-0123456789abcdef0", "i-0fedcba9876543210"],
        "Parameters": {"commands": ["uname -a"]},
    }
