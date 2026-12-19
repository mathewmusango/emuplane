"""Amazon VPC Lattice on the wire: all 52 advertised operations, REST-JSON.

Signed with the `vpc-lattice` credential scope and routed on method + path.
Service networks, services, listeners, rules, target groups, associations,
policies and access log subscriptions are metadata records. A service gets a
`vpc-lattice-svcs` DNS entry, a listener gets a default rule at priority 99999,
and an access log subscription needs a destination that exists, so the suite
creates an S3 bucket under the `s3` scope.
"""

from __future__ import annotations

import json
import secrets
from urllib.parse import quote

import signed
from conftest import ACCOUNT, requires

REGION = "us-east-1"
JSON_TYPE = {"Content-Type": "application/json"}

RUN = secrets.token_hex(3)
_SEQ = [0]
_STATE: dict = {}

NETWORK = "ops-lattice-net"
SERVICE = "ops-lattice-svc"
LISTENER = "ops-lattice-listener"
RULE = "ops-lattice-rule"
VPC_ID = "vpc-ops-lattice"
TARGET_GROUP = "ops-lattice-tg"
TARGET = "10.0.0.10"
BUCKET = "ops-lattice-logs"
BUCKET_UPDATED = "ops-lattice-logs-updated"
POLICY = json.dumps({"Version": "2012-10-17", "Statement": []})


def unique(prefix: str) -> str:
    _SEQ[0] += 1
    return f"{prefix}-{RUN}-{_SEQ[0]}"


def call(endpoint, method: str, path: str, payload: dict | None = None):
    body = json.dumps(payload or {})
    return signed.request(
        endpoint, "vpc-lattice", ACCOUNT, REGION, method, path, body, JSON_TYPE
    )


def ok(endpoint, method: str, path: str, payload: dict | None = None) -> dict:
    status, text = call(endpoint, method, path, payload)
    assert 200 <= status < 300, f"{method} {path} answered {status}: {text[:500]}"
    return json.loads(text or "{}")


def refused(endpoint, method: str, path: str, payload: dict | None = None) -> tuple[int, str]:
    status, text = call(endpoint, method, path, payload)
    assert status >= 400, f"{method} {path} unexpectedly answered {status}: {text[:500]}"
    return status, text


def find_by_name(items: list[dict], name: str) -> dict | None:
    return next((item for item in items if item.get("name") == name), None)


def fixed(status: int = 404) -> dict:
    return {"fixedResponse": {"statusCode": status}}


def path_match(prefix: str = "/ops") -> dict:
    return {"httpMatch": {"pathMatch": {"prefix": prefix}}}


def ensure_bucket(endpoint, name: str = BUCKET) -> str:
    status, text = signed.request(
        endpoint, "s3", ACCOUNT, REGION, "PUT", f"/{name}", "", None
    )
    assert status in (200, 409), f"CreateBucket answered {status}: {text[:300]}"
    return f"arn:aws:s3:::{name}"


def ensure_network(endpoint) -> dict:
    if "network" not in _STATE:
        status, text = call(
            endpoint,
            "POST",
            "/servicenetworks",
            {"name": NETWORK, "authType": "AWS_IAM"},
        )
        assert status in (200, 201) or (status == 409 and "already exists" in text), (
            f"CreateServiceNetwork answered {status}: {text[:300]}"
        )
        items = ok(endpoint, "GET", "/servicenetworks")["items"]
        found = find_by_name(items, NETWORK)
        assert found, "the service network is not listed after create"
        network = ok(endpoint, "GET", f"/servicenetworks/{found['id']}")
        if network["authType"] != "AWS_IAM":
            ok(endpoint, "PATCH", f"/servicenetworks/{network['id']}", {"authType": "AWS_IAM"})
            network = ok(endpoint, "GET", f"/servicenetworks/{network['id']}")
        _STATE["network"] = network
    return _STATE["network"]


def ensure_service(endpoint) -> dict:
    if "service" not in _STATE:
        status, text = call(
            endpoint, "POST", "/services", {"name": SERVICE, "authType": "NONE"}
        )
        assert status in (200, 201) or (status == 409 and "already exists" in text), (
            f"CreateService answered {status}: {text[:300]}"
        )
        items = ok(endpoint, "GET", "/services")["items"]
        found = find_by_name(items, SERVICE)
        assert found, "the service is not listed after create"
        _STATE["service"] = ok(endpoint, "GET", f"/services/{found['id']}")
    return _STATE["service"]


def ensure_listener(endpoint) -> dict:
    if "listener" not in _STATE:
        svc = ensure_service(endpoint)
        base = f"/services/{svc['id']}/listeners"
        items = ok(endpoint, "GET", base)["items"]
        found = find_by_name(items, LISTENER)
        if not found:
            status, text = call(
                endpoint,
                "POST",
                base,
                {
                    "name": LISTENER,
                    "protocol": "HTTP",
                    "port": 80,
                    "defaultAction": fixed(404),
                },
            )
            assert status in (200, 201), f"CreateListener answered {status}: {text[:300]}"
            items = ok(endpoint, "GET", base)["items"]
            found = find_by_name(items, LISTENER)
            assert found, "the listener is not listed after create"
        _STATE["listener"] = ok(endpoint, "GET", f"{base}/{found['id']}")
    return _STATE["listener"]


def ensure_rule(endpoint) -> dict:
    if "rule" not in _STATE:
        svc = ensure_service(endpoint)
        lsn = ensure_listener(endpoint)
        base = f"/services/{svc['id']}/listeners/{lsn['id']}/rules"
        items = ok(endpoint, "GET", base)["items"]
        found = find_by_name(items, RULE)
        if not found:
            used = {item["priority"] for item in items}
            priority = next(number for number in range(100, 99000) if number not in used)
            status, text = call(
                endpoint,
                "POST",
                base,
                {
                    "name": RULE,
                    "priority": priority,
                    "match": path_match("/ops"),
                    "action": fixed(404),
                },
            )
            assert status in (200, 201), f"CreateRule answered {status}: {text[:300]}"
            items = ok(endpoint, "GET", base)["items"]
            found = find_by_name(items, RULE)
            assert found, "the rule is not listed after create"
        _STATE["rule"] = ok(endpoint, "GET", f"{base}/{found['id']}")
    return _STATE["rule"]


def ensure_vpc_assoc(endpoint) -> dict:
    if "vpc_assoc" not in _STATE:
        net = ensure_network(endpoint)
        collection = f"/servicenetworkvpcassociations?serviceNetworkIdentifier={net['id']}"
        items = ok(endpoint, "GET", collection)["items"]
        found = next((item for item in items if item.get("vpcId") == VPC_ID), None)
        if not found:
            status, text = call(
                endpoint,
                "POST",
                "/servicenetworkvpcassociations",
                {"serviceNetworkIdentifier": net["id"], "vpcIdentifier": VPC_ID},
            )
            assert status in (200, 201), f"CreateServiceNetworkVpcAssociation answered {status}: {text[:300]}"
            items = ok(endpoint, "GET", collection)["items"]
            found = next((item for item in items if item.get("vpcId") == VPC_ID), None)
            assert found, "the VPC association is not listed after create"
        _STATE["vpc_assoc"] = ok(endpoint, "GET", f"/servicenetworkvpcassociations/{found['id']}")
    return _STATE["vpc_assoc"]


def ensure_service_assoc(endpoint) -> dict:
    if "service_assoc" not in _STATE:
        net = ensure_network(endpoint)
        svc = ensure_service(endpoint)
        collection = f"/servicenetworkserviceassociations?serviceNetworkIdentifier={net['id']}"
        items = ok(endpoint, "GET", collection)["items"]
        found = next((item for item in items if item.get("serviceId") == svc["id"]), None)
        if not found:
            status, text = call(
                endpoint,
                "POST",
                "/servicenetworkserviceassociations",
                {"serviceNetworkIdentifier": net["id"], "serviceIdentifier": svc["id"]},
            )
            assert status in (200, 201), (
                f"CreateServiceNetworkServiceAssociation answered {status}: {text[:300]}"
            )
            items = ok(endpoint, "GET", collection)["items"]
            found = next((item for item in items if item.get("serviceId") == svc["id"]), None)
            assert found, "the service association is not listed after create"
        _STATE["service_assoc"] = ok(
            endpoint, "GET", f"/servicenetworkserviceassociations/{found['id']}"
        )
    return _STATE["service_assoc"]


def ensure_target_group(endpoint) -> dict:
    if "target_group" not in _STATE:
        status, text = call(
            endpoint,
            "POST",
            "/targetgroups",
            {
                "name": TARGET_GROUP,
                "type": "IP",
                "config": {"port": 80, "protocol": "HTTP", "vpcIdentifier": VPC_ID},
            },
        )
        assert status in (200, 201) or (status == 409 and "already exists" in text), (
            f"CreateTargetGroup answered {status}: {text[:300]}"
        )
        items = ok(endpoint, "GET", "/targetgroups")["items"]
        found = find_by_name(items, TARGET_GROUP)
        assert found, "the target group is not listed after create"
        _STATE["target_group"] = ok(endpoint, "GET", f"/targetgroups/{found['id']}")
    return _STATE["target_group"]


def ensure_log_subscription(endpoint) -> dict:
    net = ensure_network(endpoint)
    collection = f"/accesslogsubscriptions?resourceIdentifier={net['id']}"
    items = ok(endpoint, "GET", collection)["items"]
    if not items:
        destination = ensure_bucket(endpoint)
        ok(
            endpoint,
            "POST",
            "/accesslogsubscriptions",
            {
                "resourceIdentifier": net["id"],
                "destinationArn": destination,
                "serviceNetworkLogType": "SERVICE",
            },
        )
        items = ok(endpoint, "GET", collection)["items"]
    assert items, "the access log subscription is not listed after create"
    return ok(endpoint, "GET", f"/accesslogsubscriptions/{items[0]['id']}")


def ensure_auth_policy(endpoint) -> dict:
    net = ensure_network(endpoint)
    path = f"/authpolicy/{net['id']}"
    current = ok(endpoint, "GET", path)
    if "policy" not in current:
        ok(endpoint, "PUT", path, {"policy": POLICY})
    return ok(endpoint, "GET", path)


def ensure_resource_policy(endpoint) -> dict:
    svc = ensure_service(endpoint)
    path = f"/resourcepolicy/{quote(svc['arn'], safe='')}"
    current = ok(endpoint, "GET", path)
    if "policy" not in current:
        ok(endpoint, "PUT", path, {"policy": POLICY})
    return ok(endpoint, "GET", path)


def new_network(endpoint, auth_type: str = "NONE") -> dict:
    return ok(
        endpoint,
        "POST",
        "/servicenetworks",
        {"name": unique("ops-net"), "authType": auth_type},
    )


def new_service(endpoint, auth_type: str = "NONE") -> dict:
    return ok(
        endpoint,
        "POST",
        "/services",
        {"name": unique("ops-svc"), "authType": auth_type},
    )


def new_listener(endpoint, service_id: str, port: int = 80) -> dict:
    return ok(
        endpoint,
        "POST",
        f"/services/{service_id}/listeners",
        {
            "name": unique("ops-lsn"),
            "protocol": "HTTP",
            "port": port,
            "defaultAction": fixed(404),
        },
    )


def new_rule(
    endpoint,
    service_id: str,
    listener_id: str,
    priority: int = 10,
    prefix: str = "/ops",
) -> dict:
    return ok(
        endpoint,
        "POST",
        f"/services/{service_id}/listeners/{listener_id}/rules",
        {
            "name": unique("ops-rule"),
            "priority": priority,
            "match": path_match(prefix),
            "action": fixed(404),
        },
    )


def new_vpc_assoc(endpoint, network_id: str, vpc_id: str | None = None) -> dict:
    return ok(
        endpoint,
        "POST",
        "/servicenetworkvpcassociations",
        {
            "serviceNetworkIdentifier": network_id,
            "vpcIdentifier": vpc_id or unique("vpc"),
        },
    )


def new_target_group(endpoint, kind: str = "IP", config: dict | None = None) -> dict:
    payload: dict = {"name": unique("ops-tg"), "type": kind}
    if config is None and kind == "IP":
        config = {"port": 80, "protocol": "HTTP", "vpcIdentifier": VPC_ID}
    if config is not None:
        payload["config"] = config
    return ok(endpoint, "POST", "/targetgroups", payload)


# ---------------------------------------------------------------------------
# Rules
# ---------------------------------------------------------------------------


def test_batch_update_rule_swaps_priorities_and_refuses_a_clash(s3_endpoint):
    requires("vpc-lattice", "BatchUpdateRule")
    svc = new_service(s3_endpoint)
    lsn = new_listener(s3_endpoint, svc["id"])
    base = f"/services/{svc['id']}/listeners/{lsn['id']}/rules"
    first = new_rule(s3_endpoint, svc["id"], lsn["id"], priority=10, prefix="/a")
    second = new_rule(s3_endpoint, svc["id"], lsn["id"], priority=20, prefix="/b")
    new_rule(s3_endpoint, svc["id"], lsn["id"], priority=30, prefix="/c")
    swapped = ok(
        s3_endpoint,
        "PATCH",
        base,
        {
            "rules": [
                {"ruleIdentifier": first["id"], "priority": 20},
                {"ruleIdentifier": second["id"], "priority": 10},
            ]
        },
    )
    assert swapped["unsuccessful"] == []
    assert {item["id"]: item["priority"] for item in swapped["successful"]} == {
        first["id"]: 20,
        second["id"]: 10,
    }
    assert ok(s3_endpoint, "GET", f"{base}/{first['id']}")["priority"] == 20
    assert ok(s3_endpoint, "GET", f"{base}/{second['id']}")["priority"] == 10
    status, text = refused(
        s3_endpoint,
        "PATCH",
        base,
        {"rules": [{"ruleIdentifier": first["id"], "priority": 30}]},
    )
    assert status == 409
    assert "already exist" in text
    assert ok(s3_endpoint, "GET", f"{base}/{first['id']}")["priority"] == 20


# ---------------------------------------------------------------------------
# Access log subscriptions
# ---------------------------------------------------------------------------


def test_create_access_log_subscription_is_read_back(s3_endpoint):
    requires("vpc-lattice", "CreateAccessLogSubscription")
    net = new_network(s3_endpoint)
    destination = ensure_bucket(s3_endpoint)
    created = ok(
        s3_endpoint,
        "POST",
        "/accesslogsubscriptions",
        {
            "resourceIdentifier": net["id"],
            "destinationArn": destination,
            "serviceNetworkLogType": "SERVICE",
            "tags": {"ops": "create"},
        },
    )
    assert created["resourceId"] == net["id"]
    assert created["resourceArn"] == net["arn"]
    assert created["destinationArn"] == destination
    assert created["serviceNetworkLogType"] == "SERVICE"
    read = ok(s3_endpoint, "GET", f"/accesslogsubscriptions/{created['id']}")
    assert read["arn"] == created["arn"]
    assert read["destinationArn"] == destination
    assert read["resourceId"] == net["id"]
    assert read["createdAt"]


def test_get_access_log_subscription_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetAccessLogSubscription")
    sub = ensure_log_subscription(s3_endpoint)
    read = ok(s3_endpoint, "GET", f"/accesslogsubscriptions/{sub['id']}")
    assert read["id"] == sub["id"]
    assert read["destinationArn"].startswith("arn:aws:s3:::")
    assert read["resourceId"] == ensure_network(s3_endpoint)["id"]
    assert read["createdAt"] and read["lastUpdatedAt"]


def test_update_access_log_subscription_changes_the_destination(s3_endpoint):
    requires("vpc-lattice", "UpdateAccessLogSubscription")
    net = new_network(s3_endpoint)
    first = ensure_bucket(s3_endpoint)
    second = ensure_bucket(s3_endpoint, BUCKET_UPDATED)
    created = ok(
        s3_endpoint,
        "POST",
        "/accesslogsubscriptions",
        {"resourceIdentifier": net["id"], "destinationArn": first},
    )
    assert created["destinationArn"] == first
    updated = ok(
        s3_endpoint,
        "PATCH",
        f"/accesslogsubscriptions/{created['id']}",
        {"destinationArn": second},
    )
    assert updated["destinationArn"] == second
    read = ok(s3_endpoint, "GET", f"/accesslogsubscriptions/{created['id']}")
    assert read["destinationArn"] == second


def test_delete_access_log_subscription_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteAccessLogSubscription")
    net = new_network(s3_endpoint)
    destination = ensure_bucket(s3_endpoint)
    created = ok(
        s3_endpoint,
        "POST",
        "/accesslogsubscriptions",
        {"resourceIdentifier": net["id"], "destinationArn": destination},
    )
    ok(s3_endpoint, "DELETE", f"/accesslogsubscriptions/{created['id']}")
    status, _text = refused(
        s3_endpoint, "GET", f"/accesslogsubscriptions/{created['id']}"
    )
    assert status == 404


def test_list_access_log_subscriptions_lists_it(s3_endpoint):
    requires("vpc-lattice", "ListAccessLogSubscriptions")
    net = ensure_network(s3_endpoint)
    sub = ensure_log_subscription(s3_endpoint)
    listed = ok(
        s3_endpoint,
        "GET",
        f"/accesslogsubscriptions?resourceIdentifier={net['id']}",
    )["items"]
    assert sub["id"] in {item["id"] for item in listed}


# ---------------------------------------------------------------------------
# Listeners
# ---------------------------------------------------------------------------


def test_create_listener_is_read_back(s3_endpoint):
    requires("vpc-lattice", "CreateListener")
    svc = new_service(s3_endpoint)
    name = unique("ops-lsn")
    created = ok(
        s3_endpoint,
        "POST",
        f"/services/{svc['id']}/listeners",
        {
            "name": name,
            "protocol": "HTTP",
            "port": 80,
            "defaultAction": fixed(404),
        },
    )
    assert created["name"] == name
    assert created["serviceId"] == svc["id"]
    assert created["arn"].endswith(f"/listener/{created['id']}")
    read = ok(
        s3_endpoint,
        "GET",
        f"/services/{svc['id']}/listeners/{created['id']}",
    )
    assert read["arn"] == created["arn"]
    assert read["protocol"] == "HTTP"
    assert read["port"] == 80
    assert read["defaultAction"]["fixedResponse"]["statusCode"] == 404


def test_get_listener_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetListener")
    svc = ensure_service(s3_endpoint)
    lsn = ensure_listener(s3_endpoint)
    read = ok(s3_endpoint, "GET", f"/services/{svc['id']}/listeners/{lsn['id']}")
    assert read["id"] == lsn["id"]
    assert read["name"] == LISTENER
    assert read["serviceId"] == svc["id"]
    assert read["port"] == 80


def test_update_listener_changes_the_default_action(s3_endpoint):
    requires("vpc-lattice", "UpdateListener")
    svc = new_service(s3_endpoint)
    lsn = new_listener(s3_endpoint, svc["id"])
    updated = ok(
        s3_endpoint,
        "PATCH",
        f"/services/{svc['id']}/listeners/{lsn['id']}",
        {"defaultAction": fixed(500)},
    )
    assert updated["defaultAction"]["fixedResponse"]["statusCode"] == 500
    read = ok(s3_endpoint, "GET", f"/services/{svc['id']}/listeners/{lsn['id']}")
    assert read["defaultAction"]["fixedResponse"]["statusCode"] == 500


def test_delete_listener_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteListener")
    svc = new_service(s3_endpoint)
    lsn = new_listener(s3_endpoint, svc["id"])
    ok(s3_endpoint, "DELETE", f"/services/{svc['id']}/listeners/{lsn['id']}")
    status, _text = refused(
        s3_endpoint, "GET", f"/services/{svc['id']}/listeners/{lsn['id']}"
    )
    assert status == 404


def test_list_listeners_lists_it(s3_endpoint):
    requires("vpc-lattice", "ListListeners")
    svc = ensure_service(s3_endpoint)
    lsn = ensure_listener(s3_endpoint)
    listed = ok(s3_endpoint, "GET", f"/services/{svc['id']}/listeners")["items"]
    assert lsn["id"] in {item["id"] for item in listed}


# ---------------------------------------------------------------------------
# Rules
# ---------------------------------------------------------------------------


def test_create_rule_is_read_back(s3_endpoint):
    requires("vpc-lattice", "CreateRule")
    svc = new_service(s3_endpoint)
    lsn = new_listener(s3_endpoint, svc["id"])
    name = unique("ops-rule")
    created = ok(
        s3_endpoint,
        "POST",
        f"/services/{svc['id']}/listeners/{lsn['id']}/rules",
        {
            "name": name,
            "priority": 10,
            "match": path_match("/ops"),
            "action": fixed(404),
        },
    )
    assert created["name"] == name
    assert created["priority"] == 10
    read = ok(
        s3_endpoint,
        "GET",
        f"/services/{svc['id']}/listeners/{lsn['id']}/rules/{created['id']}",
    )
    assert read["arn"] == created["arn"]
    assert read["match"]["httpMatch"]["pathMatch"]["prefix"] == "/ops"
    assert read["action"]["fixedResponse"]["statusCode"] == 404


def test_get_rule_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetRule")
    svc = ensure_service(s3_endpoint)
    lsn = ensure_listener(s3_endpoint)
    rule = ensure_rule(s3_endpoint)
    read = ok(
        s3_endpoint,
        "GET",
        f"/services/{svc['id']}/listeners/{lsn['id']}/rules/{rule['id']}",
    )
    assert read["id"] == rule["id"]
    assert read["name"] == RULE
    assert read["match"]["httpMatch"]["pathMatch"]["prefix"] == "/ops"
    assert read["action"]["fixedResponse"]["statusCode"] == 404


def test_update_rule_changes_priority_match_and_action(s3_endpoint):
    requires("vpc-lattice", "UpdateRule")
    svc = new_service(s3_endpoint)
    lsn = new_listener(s3_endpoint, svc["id"])
    rule = new_rule(s3_endpoint, svc["id"], lsn["id"], priority=10)
    base = f"/services/{svc['id']}/listeners/{lsn['id']}/rules"
    updated = ok(
        s3_endpoint,
        "PATCH",
        f"{base}/{rule['id']}",
        {
            "priority": 20,
            "match": path_match("/updated"),
            "action": fixed(500),
        },
    )
    assert updated["priority"] == 20
    assert updated["match"]["httpMatch"]["pathMatch"]["prefix"] == "/updated"
    read = ok(s3_endpoint, "GET", f"{base}/{rule['id']}")
    assert read["priority"] == 20
    assert read["action"]["fixedResponse"]["statusCode"] == 500


def test_delete_rule_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteRule")
    svc = new_service(s3_endpoint)
    lsn = new_listener(s3_endpoint, svc["id"])
    rule = new_rule(s3_endpoint, svc["id"], lsn["id"], priority=10)
    base = f"/services/{svc['id']}/listeners/{lsn['id']}/rules"
    ok(s3_endpoint, "DELETE", f"{base}/{rule['id']}")
    status, _text = refused(s3_endpoint, "GET", f"{base}/{rule['id']}")
    assert status == 404


def test_list_rules_lists_the_rule_and_the_default(s3_endpoint):
    requires("vpc-lattice", "ListRules")
    svc = ensure_service(s3_endpoint)
    lsn = ensure_listener(s3_endpoint)
    rule = ensure_rule(s3_endpoint)
    listed = ok(
        s3_endpoint,
        "GET",
        f"/services/{svc['id']}/listeners/{lsn['id']}/rules",
    )["items"]
    assert rule["id"] in {item["id"] for item in listed}
    assert any(item["isDefault"] and item["priority"] == 99999 for item in listed)


# ---------------------------------------------------------------------------
# Service networks
# ---------------------------------------------------------------------------


def test_create_service_network_is_read_back(s3_endpoint):
    requires("vpc-lattice", "CreateServiceNetwork")
    name = unique("ops-net")
    created = ok(
        s3_endpoint,
        "POST",
        "/servicenetworks",
        {
            "name": name,
            "authType": "AWS_IAM",
            "sharingConfig": {"enabled": False},
            "tags": {"ops": "create"},
        },
    )
    assert created["name"] == name
    assert created["authType"] == "AWS_IAM"
    assert created["arn"].endswith(f"servicenetwork/{created['id']}")
    read = ok(s3_endpoint, "GET", f"/servicenetworks/{created['id']}")
    assert read["name"] == name
    assert read["authType"] == "AWS_IAM"
    assert read["sharingConfig"]["enabled"] is False
    assert read["numberOfAssociatedServices"] == 0
    assert read["numberOfAssociatedVPCs"] == 0


def test_get_service_network_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetServiceNetwork")
    net = ensure_network(s3_endpoint)
    read = ok(s3_endpoint, "GET", f"/servicenetworks/{net['id']}")
    assert read["id"] == net["id"]
    assert read["name"] == NETWORK
    assert read["authType"] == "AWS_IAM"
    assert read["arn"].startswith("arn:aws:vpc-lattice:")


def test_update_service_network_sets_auth_type(s3_endpoint):
    requires("vpc-lattice", "UpdateServiceNetwork")
    net = new_network(s3_endpoint, "NONE")
    updated = ok(
        s3_endpoint,
        "PATCH",
        f"/servicenetworks/{net['id']}",
        {"authType": "AWS_IAM"},
    )
    assert updated["authType"] == "AWS_IAM"
    read = ok(s3_endpoint, "GET", f"/servicenetworks/{net['id']}")
    assert read["authType"] == "AWS_IAM"


def test_delete_service_network_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteServiceNetwork")
    net = new_network(s3_endpoint)
    ok(s3_endpoint, "DELETE", f"/servicenetworks/{net['id']}")
    status, _text = refused(s3_endpoint, "GET", f"/servicenetworks/{net['id']}")
    assert status == 404


def test_list_service_networks_lists_it(s3_endpoint):
    requires("vpc-lattice", "ListServiceNetworks")
    net = ensure_network(s3_endpoint)
    listed = ok(s3_endpoint, "GET", "/servicenetworks")["items"]
    assert net["id"] in {item["id"] for item in listed}


# ---------------------------------------------------------------------------
# Service network VPC associations
# ---------------------------------------------------------------------------


def test_create_service_network_vpc_association_is_read_back(s3_endpoint):
    requires("vpc-lattice", "CreateServiceNetworkVpcAssociation")
    net = new_network(s3_endpoint, "AWS_IAM")
    vpc = unique("vpc")
    created = ok(
        s3_endpoint,
        "POST",
        "/servicenetworkvpcassociations",
        {
            "serviceNetworkIdentifier": net["id"],
            "vpcIdentifier": vpc,
            "securityGroupIds": ["sg-ops"],
            "privateDnsEnabled": False,
        },
    )
    assert created["id"].startswith("snva-")
    assert created["status"] == "CREATE_IN_PROGRESS"
    assert created["privateDnsEnabled"] is False
    assert created["securityGroupIds"] == ["sg-ops"]
    read = ok(
        s3_endpoint, "GET", f"/servicenetworkvpcassociations/{created['id']}"
    )
    assert read["vpcId"] == vpc
    assert read["serviceNetworkId"] == net["id"]
    assert read["status"] == "ACTIVE"
    assert read["privateDnsEnabled"] is False


def test_get_service_network_vpc_association_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetServiceNetworkVpcAssociation")
    assoc = ensure_vpc_assoc(s3_endpoint)
    read = ok(
        s3_endpoint, "GET", f"/servicenetworkvpcassociations/{assoc['id']}"
    )
    assert read["id"] == assoc["id"]
    assert read["vpcId"] == VPC_ID
    assert read["status"] == "ACTIVE"
    assert read["serviceNetworkId"] == ensure_network(s3_endpoint)["id"]


def test_update_service_network_vpc_association_changes_dns_and_groups(s3_endpoint):
    requires("vpc-lattice", "UpdateServiceNetworkVpcAssociation")
    net = new_network(s3_endpoint)
    assoc = new_vpc_assoc(s3_endpoint, net["id"])
    updated = ok(
        s3_endpoint,
        "PATCH",
        f"/servicenetworkvpcassociations/{assoc['id']}",
        {"privateDnsEnabled": True, "securityGroupIds": ["sg-ops-1", "sg-ops-2"]},
    )
    assert updated["privateDnsEnabled"] is True
    assert updated["securityGroupIds"] == ["sg-ops-1", "sg-ops-2"]
    read = ok(
        s3_endpoint, "GET", f"/servicenetworkvpcassociations/{assoc['id']}"
    )
    assert read["privateDnsEnabled"] is True
    assert read["securityGroupIds"] == ["sg-ops-1", "sg-ops-2"]


def test_delete_service_network_vpc_association_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteServiceNetworkVpcAssociation")
    net = new_network(s3_endpoint)
    assoc = new_vpc_assoc(s3_endpoint, net["id"])
    deleted = ok(
        s3_endpoint, "DELETE", f"/servicenetworkvpcassociations/{assoc['id']}"
    )
    assert deleted["status"] == "DELETE_IN_PROGRESS"
    status, _text = refused(
        s3_endpoint, "GET", f"/servicenetworkvpcassociations/{assoc['id']}"
    )
    assert status == 404


def test_list_service_network_vpc_associations_lists_it(s3_endpoint):
    requires("vpc-lattice", "ListServiceNetworkVpcAssociations")
    net = ensure_network(s3_endpoint)
    assoc = ensure_vpc_assoc(s3_endpoint)
    listed = ok(
        s3_endpoint,
        "GET",
        f"/servicenetworkvpcassociations?serviceNetworkIdentifier={net['id']}",
    )["items"]
    assert assoc["id"] in {item["id"] for item in listed}


# ---------------------------------------------------------------------------
# Auth policies
# ---------------------------------------------------------------------------


def test_put_auth_policy_answers_the_policy_and_state(s3_endpoint):
    requires("vpc-lattice", "PutAuthPolicy")
    net = ensure_network(s3_endpoint)
    answer = ok(
        s3_endpoint,
        "PUT",
        f"/authpolicy/{net['id']}",
        {"policy": POLICY},
    )
    assert answer["policy"] == POLICY
    assert answer["state"] == "Active"


def test_get_auth_policy_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetAuthPolicy")
    net = ensure_network(s3_endpoint)
    ensure_auth_policy(s3_endpoint)
    read = ok(s3_endpoint, "GET", f"/authpolicy/{net['id']}")
    assert read["policy"] == POLICY
    assert read["state"] == "Active"
    assert read["createdAt"] and read["lastUpdatedAt"]


def test_delete_auth_policy_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteAuthPolicy")
    net = new_network(s3_endpoint, "AWS_IAM")
    ok(s3_endpoint, "PUT", f"/authpolicy/{net['id']}", {"policy": POLICY})
    ok(s3_endpoint, "DELETE", f"/authpolicy/{net['id']}")
    gone = ok(s3_endpoint, "GET", f"/authpolicy/{net['id']}")
    assert "policy" not in gone


# ---------------------------------------------------------------------------
# Services
# ---------------------------------------------------------------------------


def test_create_service_is_read_back(s3_endpoint):
    requires("vpc-lattice", "CreateService")
    name = unique("ops-svc")
    created = ok(
        s3_endpoint,
        "POST",
        "/services",
        {
            "name": name,
            "authType": "AWS_IAM",
            "idleTimeoutSeconds": 30,
            "tags": {"ops": "create"},
        },
    )
    assert created["name"] == name
    assert created["arn"].endswith(f"service/{created['id']}")
    assert created["status"] == "CREATE_IN_PROGRESS"
    read = ok(s3_endpoint, "GET", f"/services/{created['id']}")
    assert read["name"] == name
    assert read["status"] == "ACTIVE"
    assert read["authType"] == "AWS_IAM"
    assert read["idleTimeoutSeconds"] == 30
    assert read["dnsEntry"]["domainName"].endswith(
        ".vpc-lattice-svcs.us-east-1.on.aws"
    )


def test_get_service_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetService")
    svc = ensure_service(s3_endpoint)
    read = ok(s3_endpoint, "GET", f"/services/{svc['id']}")
    assert read["id"] == svc["id"]
    assert read["name"] == SERVICE
    assert read["status"] == "ACTIVE"
    assert read["dnsEntry"]["hostedZoneId"]


def test_update_service_sets_auth_type_and_idle_timeout(s3_endpoint):
    requires("vpc-lattice", "UpdateService")
    svc = new_service(s3_endpoint)
    updated = ok(
        s3_endpoint,
        "PATCH",
        f"/services/{svc['id']}",
        {"authType": "AWS_IAM", "idleTimeoutSeconds": 45},
    )
    assert updated["authType"] == "AWS_IAM"
    assert updated["idleTimeoutSeconds"] == 45
    read = ok(s3_endpoint, "GET", f"/services/{svc['id']}")
    assert read["authType"] == "AWS_IAM"
    assert read["idleTimeoutSeconds"] == 45


def test_delete_service_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteService")
    svc = new_service(s3_endpoint)
    deleted = ok(s3_endpoint, "DELETE", f"/services/{svc['id']}")
    assert deleted["status"] == "DELETE_IN_PROGRESS"
    status, _text = refused(s3_endpoint, "GET", f"/services/{svc['id']}")
    assert status == 404


def test_list_services_lists_it(s3_endpoint):
    requires("vpc-lattice", "ListServices")
    svc = ensure_service(s3_endpoint)
    listed = ok(s3_endpoint, "GET", "/services")["items"]
    assert svc["id"] in {item["id"] for item in listed}


# ---------------------------------------------------------------------------
# Service network service associations
# ---------------------------------------------------------------------------


def test_create_service_network_service_association_is_read_back(s3_endpoint):
    requires("vpc-lattice", "CreateServiceNetworkServiceAssociation")
    net = new_network(s3_endpoint)
    svc = new_service(s3_endpoint)
    created = ok(
        s3_endpoint,
        "POST",
        "/servicenetworkserviceassociations",
        {
            "serviceNetworkIdentifier": net["id"],
            "serviceIdentifier": svc["id"],
            "tags": {"ops": "assoc"},
        },
    )
    assert created["id"].startswith("snsa-")
    assert created["status"] == "CREATE_IN_PROGRESS"
    assert created["dnsEntry"]
    read = ok(
        s3_endpoint,
        "GET",
        f"/servicenetworkserviceassociations/{created['id']}",
    )
    assert read["serviceId"] == svc["id"]
    assert read["serviceNetworkId"] == net["id"]
    assert read["serviceName"] == svc["name"]
    assert read["serviceNetworkName"] == net["name"]
    assert read["status"] == "ACTIVE"


def test_get_service_network_service_association_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetServiceNetworkServiceAssociation")
    assoc = ensure_service_assoc(s3_endpoint)
    read = ok(
        s3_endpoint,
        "GET",
        f"/servicenetworkserviceassociations/{assoc['id']}",
    )
    assert read["id"] == assoc["id"]
    assert read["serviceId"] == ensure_service(s3_endpoint)["id"]
    assert read["serviceNetworkId"] == ensure_network(s3_endpoint)["id"]
    assert read["status"] == "ACTIVE"


def test_delete_service_network_service_association_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteServiceNetworkServiceAssociation")
    net = new_network(s3_endpoint)
    svc = new_service(s3_endpoint)
    assoc = ok(
        s3_endpoint,
        "POST",
        "/servicenetworkserviceassociations",
        {"serviceNetworkIdentifier": net["id"], "serviceIdentifier": svc["id"]},
    )
    deleted = ok(
        s3_endpoint,
        "DELETE",
        f"/servicenetworkserviceassociations/{assoc['id']}",
    )
    assert deleted["status"] == "DELETE_IN_PROGRESS"
    status, _text = refused(
        s3_endpoint,
        "GET",
        f"/servicenetworkserviceassociations/{assoc['id']}",
    )
    assert status == 404


def test_list_service_network_service_associations_lists_it(s3_endpoint):
    requires("vpc-lattice", "ListServiceNetworkServiceAssociations")
    net = ensure_network(s3_endpoint)
    svc = ensure_service(s3_endpoint)
    assoc = ensure_service_assoc(s3_endpoint)
    listed = ok(
        s3_endpoint,
        "GET",
        "/servicenetworkserviceassociations"
        f"?serviceNetworkIdentifier={net['id']}&serviceIdentifier={svc['id']}",
    )["items"]
    assert assoc["id"] in {item["id"] for item in listed}


# ---------------------------------------------------------------------------
# Target groups
# ---------------------------------------------------------------------------


def test_create_target_group_is_read_back(s3_endpoint):
    requires("vpc-lattice", "CreateTargetGroup")
    name = unique("ops-tg")
    config = {"port": 8080, "protocol": "HTTP", "vpcIdentifier": VPC_ID}
    created = ok(
        s3_endpoint,
        "POST",
        "/targetgroups",
        {"name": name, "type": "IP", "config": config, "tags": {"ops": "create"}},
    )
    assert created["name"] == name
    assert created["type"] == "IP"
    assert created["config"] == config
    assert created["arn"].endswith(f"targetgroup/{created['id']}")
    read = ok(s3_endpoint, "GET", f"/targetgroups/{created['id']}")
    assert read["status"] == "ACTIVE"
    assert read["config"] == config
    assert read["serviceArns"] == []


def test_get_target_group_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetTargetGroup")
    tg = ensure_target_group(s3_endpoint)
    read = ok(s3_endpoint, "GET", f"/targetgroups/{tg['id']}")
    assert read["id"] == tg["id"]
    assert read["name"] == TARGET_GROUP
    assert read["type"] == "IP"
    assert read["status"] == "ACTIVE"
    assert read["config"]["port"] == 80


def test_update_target_group_sets_health_check(s3_endpoint):
    requires("vpc-lattice", "UpdateTargetGroup")
    tg = new_target_group(s3_endpoint)
    health = {
        "enabled": False,
        "path": "/health",
        "protocol": "HTTP",
        "port": 80,
        "healthyThresholdCount": 2,
        "unhealthyThresholdCount": 2,
        "intervalSeconds": 30,
        "healthCheckTimeoutSeconds": 5,
    }
    updated = ok(
        s3_endpoint,
        "PATCH",
        f"/targetgroups/{tg['id']}",
        {"healthCheck": health},
    )
    assert updated["config"]["healthCheck"] == health
    read = ok(s3_endpoint, "GET", f"/targetgroups/{tg['id']}")
    assert read["config"]["healthCheck"] == health


def test_delete_target_group_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteTargetGroup")
    tg = new_target_group(s3_endpoint)
    deleted = ok(s3_endpoint, "DELETE", f"/targetgroups/{tg['id']}")
    assert deleted["status"] == "DELETE_IN_PROGRESS"
    status, _text = refused(s3_endpoint, "GET", f"/targetgroups/{tg['id']}")
    assert status == 404


def test_list_target_groups_lists_it(s3_endpoint):
    requires("vpc-lattice", "ListTargetGroups")
    tg = ensure_target_group(s3_endpoint)
    listed = ok(s3_endpoint, "GET", "/targetgroups")["items"]
    assert tg["id"] in {item["id"] for item in listed}


def test_register_targets_registers_them(s3_endpoint):
    requires("vpc-lattice", "RegisterTargets")
    tg = new_target_group(s3_endpoint)
    registered = ok(
        s3_endpoint,
        "POST",
        f"/targetgroups/{tg['id']}/registertargets",
        {"targets": [{"id": "10.0.0.1"}]},
    )
    assert registered["unsuccessful"] == []
    assert any(item["id"] == "10.0.0.1" for item in registered["successful"])
    listed = ok(
        s3_endpoint, "POST", f"/targetgroups/{tg['id']}/listtargets", {}
    )["items"]
    assert "10.0.0.1" in {item["id"] for item in listed}


def test_deregister_targets_deregisters_them(s3_endpoint):
    requires("vpc-lattice", "DeregisterTargets")
    tg = new_target_group(s3_endpoint)
    ok(
        s3_endpoint,
        "POST",
        f"/targetgroups/{tg['id']}/registertargets",
        {"targets": [{"id": "10.0.0.2"}]},
    )
    deregistered = ok(
        s3_endpoint,
        "POST",
        f"/targetgroups/{tg['id']}/deregistertargets",
        {"targets": [{"id": "10.0.0.2"}]},
    )
    assert deregistered["unsuccessful"] == []
    assert any(item["id"] == "10.0.0.2" for item in deregistered["successful"])
    listed = ok(
        s3_endpoint, "POST", f"/targetgroups/{tg['id']}/listtargets", {}
    )["items"]
    assert "10.0.0.2" not in {item["id"] for item in listed}


def test_list_targets_lists_the_registered_target(s3_endpoint):
    requires("vpc-lattice", "ListTargets")
    tg = ensure_target_group(s3_endpoint)
    ok(
        s3_endpoint,
        "POST",
        f"/targetgroups/{tg['id']}/registertargets",
        {"targets": [{"id": TARGET}]},
    )
    listed = ok(
        s3_endpoint, "POST", f"/targetgroups/{tg['id']}/listtargets", {}
    )["items"]
    found = next((item for item in listed if item["id"] == TARGET), None)
    assert found is not None
    assert found["status"] == "UNUSED"


# ---------------------------------------------------------------------------
# Resource policies
# ---------------------------------------------------------------------------


def test_put_resource_policy_stores_it(s3_endpoint):
    requires("vpc-lattice", "PutResourcePolicy")
    svc = ensure_service(s3_endpoint)
    path = f"/resourcepolicy/{quote(svc['arn'], safe='')}"
    ok(s3_endpoint, "PUT", path, {"policy": POLICY})
    read = ok(s3_endpoint, "GET", path)
    assert read["policy"] == POLICY


def test_get_resource_policy_reads_it(s3_endpoint):
    requires("vpc-lattice", "GetResourcePolicy")
    svc = ensure_service(s3_endpoint)
    ensure_resource_policy(s3_endpoint)
    path = f"/resourcepolicy/{quote(svc['arn'], safe='')}"
    read = ok(s3_endpoint, "GET", path)
    assert read["policy"] == POLICY


def test_delete_resource_policy_removes_it(s3_endpoint):
    requires("vpc-lattice", "DeleteResourcePolicy")
    svc = new_service(s3_endpoint)
    path = f"/resourcepolicy/{quote(svc['arn'], safe='')}"
    ok(s3_endpoint, "PUT", path, {"policy": POLICY})
    ok(s3_endpoint, "DELETE", path)
    gone = ok(s3_endpoint, "GET", path)
    assert "policy" not in gone


# ---------------------------------------------------------------------------
# Tags
# ---------------------------------------------------------------------------


def test_tag_resource_tags_it(s3_endpoint):
    requires("vpc-lattice", "TagResource")
    svc = new_service(s3_endpoint)
    path = f"/tags/{quote(svc['arn'], safe='')}"
    ok(s3_endpoint, "POST", path, {"tags": {"ops": "tagged", "team": "platform"}})
    tags = ok(s3_endpoint, "GET", path)["tags"]
    assert tags == {"ops": "tagged", "team": "platform"}


def test_untag_resource_removes_the_key(s3_endpoint):
    requires("vpc-lattice", "UntagResource")
    svc = new_service(s3_endpoint)
    path = f"/tags/{quote(svc['arn'], safe='')}"
    ok(s3_endpoint, "POST", path, {"tags": {"ops": "yes", "team": "platform"}})
    ok(s3_endpoint, "DELETE", f"{path}?tagKeys=ops")
    tags = ok(s3_endpoint, "GET", path)["tags"]
    assert tags == {"team": "platform"}


def test_list_tags_for_resource_reads_them(s3_endpoint):
    requires("vpc-lattice", "ListTagsForResource")
    svc = ensure_service(s3_endpoint)
    path = f"/tags/{quote(svc['arn'], safe='')}"
    ok(s3_endpoint, "POST", path, {"tags": {"ops": "listed"}})
    tags = ok(s3_endpoint, "GET", path)["tags"]
    assert tags.get("ops") == "listed"
