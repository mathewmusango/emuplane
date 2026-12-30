"""Application Auto Scaling on the wire: all seven advertised operations, JSON 1.1.

Signed with the `application-autoscaling` credential scope and addressed with the
`AnyScaleFrontendService.<Action>` target prefix. Only an ECS service desired count
(`ecs:service:DesiredCount`) is supported, so the tests create an ECS cluster and
service first through the `ecs` scope, then register scalable targets against it.
Targets and policies are stored and read back; nothing actually scales. A stable
target and policy carry the read, update and delete checks, while the delete tests
create a second target or policy and remove only that one.
"""

from __future__ import annotations

import json

import signed
from conftest import ACCOUNT, requires

REGION = "us-east-1"
TARGET_PREFIX = "AnyScaleFrontendService"
ECS_PREFIX = "AmazonEC2ContainerServiceV20141113"
JSON_TYPE = {"Content-Type": "application/x-amz-json-1.1"}

NAMESPACE = "ecs"
DIMENSION = "ecs:service:DesiredCount"

CLUSTER = "ops-aas-cluster"
SERVICE = "ops-aas-service"
SECOND_SERVICE = "ops-aas-service-second"
TARGET_ID = f"service/{CLUSTER}/{SERVICE}"
SECOND_TARGET_ID = f"service/{CLUSTER}/{SECOND_SERVICE}"

POLICY = "ops-aas-cpu-policy"
SECOND_POLICY = "ops-aas-step-policy"
METRIC = "ECSServiceAverageCPUUtilization"


def call(endpoint, action: str, payload: dict | None = None):
    body = json.dumps(payload or {})
    headers = {"X-Amz-Target": f"{TARGET_PREFIX}.{action}", **JSON_TYPE}
    return signed.request(
        endpoint,
        "application-autoscaling",
        ACCOUNT,
        REGION,
        "POST",
        "/",
        body,
        headers,
    )


def ok(endpoint, action: str, payload: dict | None = None) -> dict:
    status, text = call(endpoint, action, payload)
    assert status == 200, f"{action} answered {status}: {text[:500]}"
    return json.loads(text or "{}")


def refused(endpoint, action: str, payload: dict | None = None) -> tuple[int, str]:
    status, text = call(endpoint, action, payload)
    assert status == 400, f"{action} answered {status}: {text[:500]}"
    return status, text


def ecs_call(endpoint, action: str, payload: dict | None = None):
    body = json.dumps(payload or {})
    headers = {"X-Amz-Target": f"{ECS_PREFIX}.{action}", **JSON_TYPE}
    return signed.request(endpoint, "ecs", ACCOUNT, REGION, "POST", "/", body, headers)


def ecs_ok(endpoint, action: str, payload: dict | None = None) -> dict:
    status, text = ecs_call(endpoint, action, payload)
    assert status == 200, f"ECS {action} answered {status}: {text[:500]}"
    return json.loads(text or "{}")


def ensure_service(endpoint, service_name: str = SERVICE) -> dict:
    ecs_ok(endpoint, "CreateCluster", {"clusterName": CLUSTER})
    listed = ecs_ok(
        endpoint,
        "DescribeServices",
        {"cluster": CLUSTER, "services": [service_name]},
    )
    if listed["services"] and listed["services"][0]["status"] == "ACTIVE":
        return listed["services"][0]
    answer = ecs_ok(
        endpoint,
        "CreateService",
        {"cluster": CLUSTER, "serviceName": service_name, "desiredCount": 1},
    )
    return answer["service"]


def target_payload(
    resource_id: str = TARGET_ID,
    min_capacity: int = 1,
    max_capacity: int = 4,
) -> dict:
    return {
        "ServiceNamespace": NAMESPACE,
        "ResourceId": resource_id,
        "ScalableDimension": DIMENSION,
        "MinCapacity": min_capacity,
        "MaxCapacity": max_capacity,
    }


def target_key(resource_id: str = TARGET_ID) -> dict:
    return {
        "ServiceNamespace": NAMESPACE,
        "ResourceId": resource_id,
        "ScalableDimension": DIMENSION,
    }


def register_target(
    endpoint,
    resource_id: str = TARGET_ID,
    min_capacity: int = 1,
    max_capacity: int = 4,
) -> dict:
    return ok(endpoint, "RegisterScalableTarget", target_payload(resource_id, min_capacity, max_capacity))


def ensure_target(endpoint, resource_id: str = TARGET_ID) -> dict:
    ensure_service(endpoint, resource_id.rsplit("/", 1)[-1])
    return register_target(endpoint, resource_id=resource_id)


def described_targets(endpoint, resource_id: str = TARGET_ID) -> list[dict]:
    answer = ok(
        endpoint,
        "DescribeScalableTargets",
        {
            "ServiceNamespace": NAMESPACE,
            "ResourceIds": [resource_id],
            "ScalableDimension": DIMENSION,
        },
    )
    return answer["ScalableTargets"]


def described_policies(
    endpoint,
    resource_id: str = TARGET_ID,
    policy_names: list[str] | None = None,
) -> list[dict]:
    payload = target_key(resource_id)
    if policy_names:
        payload["PolicyNames"] = policy_names
    return ok(endpoint, "DescribeScalingPolicies", payload)["ScalingPolicies"]


def put_target_tracking(
    endpoint,
    resource_id: str = TARGET_ID,
    name: str = POLICY,
    target_value: float = 70.0,
) -> dict:
    return ok(
        endpoint,
        "PutScalingPolicy",
        {
            **target_key(resource_id),
            "PolicyName": name,
            "PolicyType": "TargetTrackingScaling",
            "TargetTrackingScalingPolicyConfiguration": {
                "TargetValue": target_value,
                "PredefinedMetricSpecification": {"PredefinedMetricType": METRIC},
                "ScaleInCooldown": 0,
                "ScaleOutCooldown": 0,
            },
        },
    )


def put_step(endpoint, resource_id: str = TARGET_ID, name: str = SECOND_POLICY) -> dict:
    return ok(
        endpoint,
        "PutScalingPolicy",
        {
            **target_key(resource_id),
            "PolicyName": name,
            "PolicyType": "StepScaling",
            "StepScalingPolicyConfiguration": {
                "AdjustmentType": "ChangeInCapacity",
                "StepAdjustments": [
                    {"MetricIntervalLowerBound": 0, "ScalingAdjustment": 1}
                ],
                "Cooldown": 0,
            },
        },
    )


# --- Scalable targets -------------------------------------------------------


def test_register_scalable_target_answers_the_arn(endpoint):
    requires("application-autoscaling", "RegisterScalableTarget")
    ensure_service(endpoint)
    answer = register_target(endpoint)
    arn = answer["ScalableTargetARN"]
    assert arn.startswith(
        f"arn:aws:application-autoscaling:{REGION}:{ACCOUNT}:scalable-target/"
    )


def test_describe_scalable_targets_reads_it(endpoint):
    requires("application-autoscaling", "DescribeScalableTargets")
    ensure_target(endpoint)
    targets = described_targets(endpoint)
    assert len(targets) == 1
    target = targets[0]
    assert target["ServiceNamespace"] == NAMESPACE
    assert target["ResourceId"] == TARGET_ID
    assert target["ScalableDimension"] == DIMENSION
    assert target["MinCapacity"] == 1
    assert target["MaxCapacity"] == 4
    assert target["ScalableTargetARN"].startswith("arn:aws:application-autoscaling:")
    assert target["SuspendedState"]["DynamicScalingOutSuspended"] is False


def test_register_scalable_target_updates_the_existing_target(endpoint):
    requires("application-autoscaling", "RegisterScalableTarget")
    ensure_target(endpoint)
    try:
        register_target(endpoint, min_capacity=2, max_capacity=6)
        target = described_targets(endpoint)[0]
        assert target["MinCapacity"] == 2
        assert target["MaxCapacity"] == 6
    finally:
        register_target(endpoint, min_capacity=1, max_capacity=4)


def test_deregister_scalable_target_removes_a_second_target(endpoint):
    requires("application-autoscaling", "DeregisterScalableTarget")
    ensure_target(endpoint)
    ensure_service(endpoint, SECOND_SERVICE)
    register_target(endpoint, resource_id=SECOND_TARGET_ID, min_capacity=1, max_capacity=2)
    ok(endpoint, "DeregisterScalableTarget", target_key(SECOND_TARGET_ID))
    assert described_targets(endpoint, SECOND_TARGET_ID) == []
    assert len(described_targets(endpoint, TARGET_ID)) == 1


def test_register_scalable_target_rejects_a_missing_ecs_service(endpoint):
    requires("application-autoscaling", "RegisterScalableTarget")
    ensure_service(endpoint)
    missing = f"service/{CLUSTER}/ops-aas-missing"
    _status, text = refused(endpoint, "RegisterScalableTarget", target_payload(missing))
    assert "ECS service doesn't exist" in text


def test_register_scalable_target_rejects_an_unsupported_namespace(endpoint):
    requires("application-autoscaling", "RegisterScalableTarget")
    _status, text = refused(
        endpoint,
        "RegisterScalableTarget",
        {
            "ServiceNamespace": "dynamodb",
            "ResourceId": "table/ops-aas-table",
            "ScalableDimension": "dynamodb:table:ReadCapacityUnits",
            "MinCapacity": 1,
            "MaxCapacity": 2,
        },
    )
    assert "Unsupported service namespace" in text


def test_register_scalable_target_rejects_an_unknown_namespace(endpoint):
    requires("application-autoscaling", "RegisterScalableTarget")
    _status, text = refused(
        endpoint,
        "RegisterScalableTarget",
        {
            "ServiceNamespace": "not-a-service",
            "ResourceId": TARGET_ID,
            "ScalableDimension": DIMENSION,
            "MinCapacity": 1,
            "MaxCapacity": 2,
        },
    )
    assert "ValidationException" in text


def test_register_scalable_target_rejects_a_mismatched_dimension(endpoint):
    requires("application-autoscaling", "RegisterScalableTarget")
    ensure_service(endpoint)
    _status, text = refused(
        endpoint,
        "RegisterScalableTarget",
        {
            "ServiceNamespace": NAMESPACE,
            "ResourceId": TARGET_ID,
            "ScalableDimension": "rds:cluster:ReadReplicaCount",
            "MinCapacity": 1,
            "MaxCapacity": 2,
        },
    )
    assert "AccessDeniedException" in text


# --- Scaling policies -------------------------------------------------------


def test_put_scaling_policy_answers_arn_and_alarms(endpoint):
    requires("application-autoscaling", "PutScalingPolicy")
    ensure_target(endpoint)
    answer = put_target_tracking(endpoint)
    assert answer["PolicyARN"].startswith("arn:aws:autoscaling:")
    assert answer["PolicyARN"].endswith(f":policyName/{POLICY}")
    alarms = answer["Alarms"]
    assert len(alarms) == 2
    assert all(alarm["AlarmName"] and alarm["AlarmARN"] for alarm in alarms)


def test_describe_scaling_policies_reads_it(endpoint):
    requires("application-autoscaling", "DescribeScalingPolicies")
    ensure_target(endpoint)
    put_target_tracking(endpoint)
    policies = described_policies(endpoint, policy_names=[POLICY])
    assert len(policies) == 1
    policy = policies[0]
    assert policy["PolicyName"] == POLICY
    assert policy["ServiceNamespace"] == NAMESPACE
    assert policy["ResourceId"] == TARGET_ID
    assert policy["ScalableDimension"] == DIMENSION
    assert policy["PolicyType"] == "TargetTrackingScaling"
    config = policy["TargetTrackingScalingPolicyConfiguration"]
    assert config["TargetValue"] == 70.0
    assert config["PredefinedMetricSpecification"]["PredefinedMetricType"] == METRIC


def test_put_scaling_policy_updates_the_existing_policy(endpoint):
    requires("application-autoscaling", "PutScalingPolicy")
    ensure_target(endpoint)
    put_target_tracking(endpoint, target_value=70.0)
    put_target_tracking(endpoint, target_value=80.0)
    policies = described_policies(endpoint, policy_names=[POLICY])
    assert len(policies) == 1
    assert policies[0]["TargetTrackingScalingPolicyConfiguration"]["TargetValue"] == 80.0


def test_delete_scaling_policy_removes_a_second_policy(endpoint):
    requires("application-autoscaling", "DeleteScalingPolicy")
    ensure_target(endpoint)
    put_target_tracking(endpoint)
    put_step(endpoint)
    ok(
        endpoint,
        "DeleteScalingPolicy",
        {**target_key(), "PolicyName": SECOND_POLICY},
    )
    assert described_policies(endpoint, policy_names=[SECOND_POLICY]) == []
    remaining = described_policies(endpoint)
    assert [policy["PolicyName"] for policy in remaining] == [POLICY]


# --- Tags -------------------------------------------------------------------


def test_list_tags_for_resource_returns_the_target_tags(endpoint):
    requires("application-autoscaling", "ListTagsForResource")
    service_name = "ops-aas-service-tagged"
    resource_id = f"service/{CLUSTER}/{service_name}"
    ensure_service(endpoint, service_name)
    status, text = call(
        endpoint,
        "RegisterScalableTarget",
        {**target_payload(resource_id), "Tags": {"ops-env": "ops"}},
    )
    assert status == 200 or "already exists" in text, text[:300]
    listed = described_targets(endpoint, resource_id)
    assert listed, "the tagged target is missing"
    tags = ok(
        endpoint, "ListTagsForResource", {"ResourceARN": listed[0]["ScalableTargetARN"]}
    )
    assert tags["Tags"] == {"ops-env": "ops"}


def test_list_tags_for_resource_refuses_an_unknown_arn(endpoint):
    requires("application-autoscaling", "ListTagsForResource")
    _status, text = refused(
        endpoint,
        "ListTagsForResource",
        {"ResourceARN": f"arn:aws:application-autoscaling:{REGION}:{ACCOUNT}:scalable-target/0ec5missing"},
    )
    assert "ResourceNotFoundException" in text
    assert "Scalable Target not found" in text
