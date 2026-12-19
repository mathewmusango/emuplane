"""ECS on the wire: all 62 advertised operations, JSON with `X-Amz-Target`.

Signed with the `ecs` credential scope. Without Docker `RunTask` records a
`RUNNING` task rather than starting a container, so the tests never pull an
image. A stable cluster, task definition and service carry the read and update
rows; delete actions and lifecycle tests make their own. Gateways are
host-shared ALBs (HTTPS on port 443 only, deletion protection on by default);
gateway routes come from a service's `gatewayConnectors`, and Express gateway
services run one container image behind their own load balancer.
"""

from __future__ import annotations

import json
import secrets

import signed
from conftest import ACCOUNT, requires

REGION = "us-east-1"
JSON_TYPE = {"Content-Type": "application/x-amz-json-1.1"}
RUN = secrets.token_hex(3)

CLUSTER = "ops-ecs-cluster"
TD_FAMILY = "ops-ecs-task"
SERVICE = "ops-ecs-service"
CAPACITY = "ops-ecs-capacity"


def call(endpoint, action: str, **payload):
    body = json.dumps(payload)
    headers = {
        "X-Amz-Target": f"AmazonEC2ContainerServiceV20141113.{action}",
        **JSON_TYPE,
    }
    return signed.request(endpoint, "ecs", ACCOUNT, REGION, "POST", "/", body, headers)


def ok(endpoint, action: str, **payload) -> dict:
    status, text = call(endpoint, action, **payload)
    assert status == 200, f"{action} answered {status}: {text[:500]}"
    return json.loads(text or "{}")


def ensure_cluster(endpoint, name: str = CLUSTER) -> dict:
    return ok(endpoint, "CreateCluster", clusterName=name)["cluster"]


def register_task_definition(endpoint, family: str, **extra) -> dict:
    return ok(
        endpoint,
        "RegisterTaskDefinition",
        family=family,
        containerDefinitions=[
            {"name": "ops", "image": "public.ecr.aws/nginx/nginx:latest", "memory": 128}
        ],
        **extra,
    )["taskDefinition"]


def ensure_task_definition(endpoint) -> str:
    listed = ok(endpoint, "ListTaskDefinitions", familyPrefix=TD_FAMILY)
    if listed["taskDefinitionArns"]:
        return listed["taskDefinitionArns"][-1]
    return register_task_definition(endpoint, TD_FAMILY)["taskDefinitionArn"]


def describe_service(endpoint, name: str = SERVICE) -> dict:
    answer = ok(endpoint, "DescribeServices", cluster=CLUSTER, services=[name])
    assert answer["services"], f"service {name} not found"
    return answer["services"][0]


def ensure_service(endpoint) -> dict:
    ensure_cluster(endpoint)
    task_definition = ensure_task_definition(endpoint)
    answer = ok(endpoint, "DescribeServices", cluster=CLUSTER, services=[SERVICE])
    if answer["services"] and answer["services"][0]["status"] == "ACTIVE":
        return answer["services"][0]
    return ok(
        endpoint,
        "CreateService",
        cluster=CLUSTER,
        serviceName=SERVICE,
        taskDefinition=task_definition,
        desiredCount=1,
    )["service"]


def service_task(endpoint) -> str:
    ensure_service(endpoint)
    listed = ok(endpoint, "ListTasks", cluster=CLUSTER, serviceName=SERVICE)
    assert listed["taskArns"], "the service has no running task"
    return listed["taskArns"][0]


def run_task(endpoint) -> str:
    ensure_cluster(endpoint)
    task_definition = ensure_task_definition(endpoint)
    answer = ok(
        endpoint, "RunTask", cluster=CLUSTER, taskDefinition=task_definition, count=1
    )
    assert answer["tasks"], answer
    return answer["tasks"][0]["taskArn"]


def ensure_capacity_provider(endpoint) -> dict:
    listed = ok(endpoint, "DescribeCapacityProviders", capacityProviders=[CAPACITY])
    if listed["capacityProviders"]:
        return listed["capacityProviders"][0]
    return ok(endpoint, "CreateCapacityProvider", name=CAPACITY)["capacityProvider"]


def cluster_arn(endpoint) -> str:
    return ensure_cluster(endpoint)["clusterArn"]


# --- Clusters ---------------------------------------------------------------


def test_create_cluster_answers_the_cluster(endpoint):
    cluster = ensure_cluster(endpoint)
    assert cluster["clusterName"] == CLUSTER
    assert cluster["status"] == "ACTIVE"


def test_describe_clusters_reads_it(endpoint):
    ensure_cluster(endpoint)
    answer = ok(endpoint, "DescribeClusters", clusters=[CLUSTER])
    assert answer["clusters"][0]["clusterName"] == CLUSTER
    assert answer["failures"] == []


def test_list_clusters_lists_it(endpoint):
    cluster = ensure_cluster(endpoint)
    answer = ok(endpoint, "ListClusters")
    assert cluster["clusterArn"] in answer["clusterArns"]


def test_update_cluster_sets_the_configuration(endpoint):
    ensure_cluster(endpoint)
    answer = ok(
        endpoint,
        "UpdateCluster",
        cluster=CLUSTER,
        configuration={"executeCommandConfiguration": {"logging": "DEFAULT"}},
    )
    assert answer["cluster"]["configuration"]["executeCommandConfiguration"]["logging"] == "DEFAULT"


def test_update_cluster_settings_sets_container_insights(endpoint):
    ensure_cluster(endpoint)
    answer = ok(
        endpoint,
        "UpdateClusterSettings",
        cluster=CLUSTER,
        settings=[{"name": "containerInsights", "value": "enabled"}],
    )
    assert answer["cluster"]["settings"] == [{"name": "containerInsights", "value": "enabled"}]


def test_put_cluster_capacity_providers_sets_them(endpoint):
    ensure_cluster(endpoint)
    answer = ok(
        endpoint,
        "PutClusterCapacityProviders",
        cluster=CLUSTER,
        capacityProviders=["FARGATE"],
        defaultCapacityProviderStrategy=[{"capacityProvider": "FARGATE", "weight": 1}],
    )
    assert answer["cluster"]["capacityProviders"] == ["FARGATE"]


def test_delete_cluster_removes_it(endpoint):
    name = f"ops-ecs-delete-cluster-{RUN}"
    ok(endpoint, "CreateCluster", clusterName=name)
    ok(endpoint, "DeleteCluster", cluster=name)
    answer = ok(endpoint, "DescribeClusters", clusters=[name])
    assert answer["clusters"] == []


# --- Task definitions -------------------------------------------------------


def test_register_task_definition_answers_the_definition(endpoint):
    family = f"ops-ecs-register-{RUN}"
    td = register_task_definition(endpoint, family)
    assert td["family"] == family
    assert td["revision"] == 1
    assert td["status"] == "ACTIVE"


def test_describe_task_definition_reads_it(endpoint):
    arn = ensure_task_definition(endpoint)
    answer = ok(endpoint, "DescribeTaskDefinition", taskDefinition=arn)
    assert answer["taskDefinition"]["family"] == TD_FAMILY


def test_list_task_definitions_lists_it(endpoint):
    arn = ensure_task_definition(endpoint)
    answer = ok(endpoint, "ListTaskDefinitions", familyPrefix=TD_FAMILY)
    assert arn in answer["taskDefinitionArns"]


def test_list_task_definition_families_lists_it(endpoint):
    ensure_task_definition(endpoint)
    answer = ok(endpoint, "ListTaskDefinitionFamilies", familyPrefix=TD_FAMILY)
    assert TD_FAMILY in answer["families"]


def test_deregister_task_definition_marks_it_inactive(endpoint):
    family = f"ops-ecs-deregister-{RUN}"
    arn = register_task_definition(endpoint, family)["taskDefinitionArn"]
    answer = ok(endpoint, "DeregisterTaskDefinition", taskDefinition=arn)
    assert answer["taskDefinition"]["status"] == "INACTIVE"


def test_delete_task_definitions_marks_them_deleting(endpoint):
    family = f"ops-ecs-delete-td-{RUN}"
    arn = register_task_definition(endpoint, family)["taskDefinitionArn"]
    answer = ok(endpoint, "DeleteTaskDefinitions", taskDefinitions=[arn])
    assert answer["taskDefinitions"][0]["status"] == "DELETE_IN_PROGRESS"
    assert answer["failures"] == []


# --- Services ---------------------------------------------------------------


def test_create_service_answers_the_service(endpoint):
    service = ensure_service(endpoint)
    assert service["serviceName"] == SERVICE
    assert service["status"] == "ACTIVE"


def test_describe_services_reads_it(endpoint):
    ensure_service(endpoint)
    answer = describe_service(endpoint)
    assert answer["serviceName"] == SERVICE
    assert answer["clusterArn"] == cluster_arn(endpoint)


def test_update_service_keeps_the_desired_count(endpoint):
    ensure_service(endpoint)
    answer = ok(
        endpoint, "UpdateService", cluster=CLUSTER, service=SERVICE, desiredCount=1
    )
    assert answer["service"]["serviceName"] == SERVICE


def test_list_services_lists_it(endpoint):
    service = ensure_service(endpoint)
    answer = ok(endpoint, "ListServices", cluster=CLUSTER)
    assert service["serviceArn"] in answer["serviceArns"]


def test_list_services_by_namespace_lists_it(endpoint):
    service = ensure_service(endpoint)
    answer = ok(endpoint, "ListServicesByNamespace", namespace="")
    assert service["serviceArn"] in answer["serviceArns"]


def test_delete_service_removes_it(endpoint):
    name = f"ops-ecs-delete-service-{RUN}"
    td = ensure_task_definition(endpoint)
    ok(
        endpoint,
        "CreateService",
        cluster=CLUSTER,
        serviceName=name,
        taskDefinition=td,
        desiredCount=0,
    )
    ok(endpoint, "DeleteService", cluster=CLUSTER, service=name)
    answer = ok(endpoint, "DescribeServices", cluster=CLUSTER, services=[name])
    assert answer["services"][0]["status"] == "INACTIVE"


# --- Tasks ------------------------------------------------------------------


def test_run_task_answers_the_task(endpoint):
    task = run_task(endpoint)
    answer = ok(endpoint, "DescribeTasks", cluster=CLUSTER, tasks=[task])
    assert answer["tasks"][0]["lastStatus"] == "RUNNING"


def test_describe_tasks_reads_it(endpoint):
    task = run_task(endpoint)
    answer = ok(endpoint, "DescribeTasks", cluster=CLUSTER, tasks=[task])
    assert answer["tasks"][0]["taskArn"] == task
    assert answer["failures"] == []


def test_list_tasks_lists_it(endpoint):
    task = run_task(endpoint)
    answer = ok(endpoint, "ListTasks", cluster=CLUSTER)
    assert task in answer["taskArns"]


def test_stop_task_stops_it(endpoint):
    task = run_task(endpoint)
    answer = ok(endpoint, "StopTask", cluster=CLUSTER, task=task, reason="ops")
    assert answer["task"]["lastStatus"] == "STOPPED"


def test_execute_command_answers_a_session(endpoint):
    task = service_task(endpoint)
    answer = ok(
        endpoint,
        "ExecuteCommand",
        cluster=CLUSTER,
        task=task,
        command="echo hello",
        interactive=True,
    )
    assert answer["taskArn"] == task
    assert answer["session"]["sessionId"]


def test_update_task_protection_protects_it(endpoint):
    task = service_task(endpoint)
    answer = ok(
        endpoint,
        "UpdateTaskProtection",
        cluster=CLUSTER,
        tasks=[task],
        protectionEnabled=True,
        expiresInMinutes=10,
    )
    protected = answer["protectedTasks"][0]
    assert protected["taskArn"] == task
    assert protected["protectionEnabled"] is True


def test_get_task_protection_reads_it(endpoint):
    task = service_task(endpoint)
    ok(
        endpoint,
        "UpdateTaskProtection",
        cluster=CLUSTER,
        tasks=[task],
        protectionEnabled=True,
        expiresInMinutes=10,
    )
    answer = ok(endpoint, "GetTaskProtection", cluster=CLUSTER, tasks=[task])
    assert answer["protectedTasks"][0]["protectionEnabled"] is True
    ok(
        endpoint,
        "UpdateTaskProtection",
        cluster=CLUSTER,
        tasks=[task],
        protectionEnabled=False,
    )


# --- Capacity providers -----------------------------------------------------


def test_create_capacity_provider_answers_the_provider(endpoint):
    provider = ensure_capacity_provider(endpoint)
    assert provider["name"] == CAPACITY
    assert provider["status"] == "ACTIVE"


def test_update_capacity_provider_sets_termination_protection(endpoint):
    ensure_capacity_provider(endpoint)
    answer = ok(
        endpoint,
        "UpdateCapacityProvider",
        name=CAPACITY,
        autoScalingGroupProvider={"managedTerminationProtection": "ENABLED"},
    )
    assert answer["capacityProvider"]["updateStatus"] == "UPDATE_COMPLETE"


def test_describe_capacity_providers_reads_it(endpoint):
    ensure_capacity_provider(endpoint)
    answer = ok(endpoint, "DescribeCapacityProviders", capacityProviders=[CAPACITY])
    assert answer["capacityProviders"][0]["name"] == CAPACITY


def test_delete_capacity_provider_removes_it(endpoint):
    name = f"ops-ecs-delete-capacity-{RUN}"
    ok(endpoint, "CreateCapacityProvider", name=name)
    ok(endpoint, "DeleteCapacityProvider", capacityProvider=name)
    answer = ok(endpoint, "DescribeCapacityProviders", capacityProviders=[name])
    assert answer["capacityProviders"] == []


# --- Tags -------------------------------------------------------------------


def test_tag_resource_adds_tags(endpoint):
    arn = cluster_arn(endpoint)
    ok(endpoint, "TagResource", resourceArn=arn, tags=[{"key": "ops", "value": "ecs"}])
    answer = ok(endpoint, "ListTagsForResource", resourceArn=arn)
    assert {"key": "ops", "value": "ecs"} in answer["tags"]


def test_list_tags_for_resource_reads_them(endpoint):
    arn = cluster_arn(endpoint)
    ok(endpoint, "TagResource", resourceArn=arn, tags=[{"key": "ops", "value": "ecs"}])
    answer = ok(endpoint, "ListTagsForResource", resourceArn=arn)
    assert any(tag["key"] == "ops" for tag in answer["tags"])


def test_untag_resource_removes_tags(endpoint):
    arn = cluster_arn(endpoint)
    ok(
        endpoint,
        "TagResource",
        resourceArn=arn,
        tags=[{"key": "ops-remove", "value": "ecs"}],
    )
    ok(endpoint, "UntagResource", resourceArn=arn, tagKeys=["ops-remove"])
    answer = ok(endpoint, "ListTagsForResource", resourceArn=arn)
    assert all(tag["key"] != "ops-remove" for tag in answer["tags"])


# --- Account settings -------------------------------------------------------


def test_list_account_settings_reads_them(endpoint):
    answer = ok(endpoint, "ListAccountSettings")
    assert answer["settings"]


def test_put_account_setting_sets_it(endpoint):
    answer = ok(endpoint, "PutAccountSetting", name="containerInsights", value="enabled")
    assert answer["setting"]["name"] == "containerInsights"
    assert answer["setting"]["value"] == "enabled"


def test_put_account_setting_default_sets_it(endpoint):
    answer = ok(endpoint, "PutAccountSettingDefault", name="dualStackIPv6", value="enabled")
    assert answer["setting"]["type"] == "account"


def test_delete_account_setting_removes_it(endpoint):
    ok(endpoint, "PutAccountSettingDefault", name="fargateFIPSMode", value="enabled")
    answer = ok(endpoint, "DeleteAccountSetting", name="fargateFIPSMode")
    assert answer["setting"]["name"] == "fargateFIPSMode"


# --- Attributes -------------------------------------------------------------


def test_put_attributes_stores_them(endpoint):
    attribute = {
        "targetId": "ops-instance",
        "targetType": "container-instance",
        "name": "ops",
        "value": "1",
    }
    answer = ok(endpoint, "PutAttributes", attributes=[attribute])
    assert answer["attributes"] == [attribute]


def test_list_attributes_lists_them(endpoint):
    attribute = {
        "targetId": "ops-instance",
        "targetType": "container-instance",
        "name": "ops",
        "value": "1",
    }
    ok(endpoint, "PutAttributes", attributes=[attribute])
    answer = ok(endpoint, "ListAttributes", targetType="container-instance", attributeName="ops")
    assert any(item["targetId"] == "ops-instance" for item in answer["attributes"])


def test_delete_attributes_removes_them(endpoint):
    attribute = {
        "targetId": "ops-instance",
        "targetType": "container-instance",
        "name": "ops-delete",
        "value": "1",
    }
    ok(endpoint, "PutAttributes", attributes=[attribute])
    ok(endpoint, "DeleteAttributes", attributes=[attribute])
    answer = ok(endpoint, "ListAttributes", targetType="container-instance", attributeName="ops-delete")
    assert answer["attributes"] == []


# --- Service deployments ----------------------------------------------------


def test_list_service_deployments_lists_them(endpoint):
    ensure_service(endpoint)
    answer = ok(endpoint, "ListServiceDeployments", cluster=CLUSTER, service=SERVICE)
    assert answer["serviceDeployments"]


def test_describe_service_deployments_reads_them(endpoint):
    ensure_service(endpoint)
    listed = ok(endpoint, "ListServiceDeployments", cluster=CLUSTER, service=SERVICE)
    arn = listed["serviceDeployments"][0]["serviceDeploymentArn"]
    answer = ok(endpoint, "DescribeServiceDeployments", serviceDeploymentArns=[arn])
    assert answer["serviceDeployments"][0]["serviceDeploymentArn"] == arn


def test_describe_service_revisions_answers_them(endpoint):
    answer = ok(endpoint, "DescribeServiceRevisions", serviceRevisionArns=[])
    assert answer["serviceRevisions"] == []


# --- Agent stubs ------------------------------------------------------------


def test_submit_task_state_change_is_acknowledged(endpoint):
    answer = ok(endpoint, "SubmitTaskStateChange", cluster=CLUSTER, task=run_task(endpoint))
    assert answer["acknowledgment"] == "ACCEPT"


def test_submit_container_state_change_is_acknowledged(endpoint):
    answer = ok(endpoint, "SubmitContainerStateChange", cluster=CLUSTER, task=run_task(endpoint))
    assert answer["acknowledgment"] == "ACCEPT"


def test_submit_attachment_state_changes_is_acknowledged(endpoint):
    answer = ok(endpoint, "SubmitAttachmentStateChanges", cluster=CLUSTER, attachments=[])
    assert answer["acknowledgment"] == "ACCEPT"


def test_discover_poll_endpoint_answers_an_endpoint(endpoint):
    answer = ok(endpoint, "DiscoverPollEndpoint", cluster=CLUSTER)
    assert answer["endpoint"]
    assert answer["telemetryEndpoint"]


# --- Gateways ---------------------------------------------------------------


def create_gateway(endpoint, label: str, **extra):
    name = f"ops-gw-{label}-{RUN}-{secrets.token_hex(2)}"
    payload = {
        "name": name,
        "configuration": {"hostSharedAlb": {}},
        "deletionProtection": False,
    }
    payload.update(extra)
    return name, ok(endpoint, "CreateGateway", **payload)


def create_gateway_route(endpoint, label: str):
    cluster_name = f"ops-ecs-gw-{label}-{RUN}-{secrets.token_hex(2)}"
    ensure_cluster(endpoint, cluster_name)
    name, _gateway = create_gateway(endpoint, label)
    ok(endpoint, "AssociateGatewayWithCluster", gateway=name, cluster=cluster_name)
    task_definition = ok(
        endpoint,
        "RegisterTaskDefinition",
        family=f"ops-gw-td-{label}-{RUN}",
        containerDefinitions=[
            {
                "name": "ops",
                "image": "public.ecr.aws/nginx/nginx:latest",
                "memory": 128,
                "portMappings": [
                    {"name": "http", "containerPort": 80, "protocol": "tcp"}
                ],
            }
        ],
    )["taskDefinition"]
    service_name = f"ops-ecs-gw-svc-{label}-{RUN}-{secrets.token_hex(2)}"
    ok(
        endpoint,
        "CreateService",
        cluster=cluster_name,
        serviceName=service_name,
        taskDefinition=task_definition["taskDefinitionArn"],
        desiredCount=0,
        gatewayConnectors=[{"portName": "http"}],
    )
    listed = ok(endpoint, "ListGatewayRoutes", gateway=name)
    assert listed["gatewayRoutes"], "the service created no gateway route"
    return cluster_name, name, listed["gatewayRoutes"][0]


def create_express_service(endpoint, label: str, **extra):
    cluster_name = f"ops-ecs-express-{label}-{RUN}-{secrets.token_hex(2)}"
    ensure_cluster(endpoint, cluster_name)
    service_name = f"ops-express-{label}-{RUN}-{secrets.token_hex(2)}"
    payload = {
        "cluster": cluster_name,
        "serviceName": service_name,
        "primaryContainer": {
            "image": "public.ecr.aws/nginx/nginx:latest",
            "containerPort": 80,
        },
        "cpu": "256",
        "memory": "512",
        "scalingTarget": {"minTaskCount": 0, "maxTaskCount": 1},
    }
    payload.update(extra)
    answer = ok(endpoint, "CreateExpressGatewayService", **payload)
    return cluster_name, service_name, answer["service"]


def test_create_gateway_answers_the_gateway(endpoint):
    requires("ecs", "CreateGateway")
    name, gateway = create_gateway(endpoint, "create")
    assert gateway["name"] == name
    assert gateway["status"] == "ACTIVE"
    described = ok(endpoint, "DescribeGateway", gateway=name)["gateway"]
    assert described["gatewayArn"] == gateway["gatewayArn"]


def test_describe_gateway_reads_it(endpoint):
    requires("ecs", "DescribeGateway")
    name, gateway = create_gateway(endpoint, "describe")
    described = ok(endpoint, "DescribeGateway", gateway=name)["gateway"]
    assert described["gatewayArn"] == gateway["gatewayArn"]
    assert described["name"] == name
    assert described["configuration"]["hostSharedAlb"]["protocol"] == "HTTPS"


def test_update_gateway_updates_its_configuration(endpoint):
    requires("ecs", "UpdateGateway")
    name, gateway = create_gateway(endpoint, "update")
    role = f"arn:aws:iam::{ACCOUNT}:role/ops-gateway"
    answer = ok(
        endpoint,
        "UpdateGateway",
        gateway=name,
        infrastructureRoleArn=role,
        configuration={"hostSharedAlb": {"maxAlbCount": 3, "httpDesync": "strictest"}},
        deletionProtection=False,
        propagateTags="SERVICE",
    )
    assert answer["gatewayArn"] == gateway["gatewayArn"]
    described = ok(endpoint, "DescribeGateway", gateway=name)["gateway"]
    shared = described["configuration"]["hostSharedAlb"]
    assert described["infrastructureRoleArn"] == role
    assert shared["maxAlbCount"] == 3
    assert shared["httpDesync"] == "strictest"
    assert described["propagateTags"] == "SERVICE"


def test_delete_gateway_removes_it(endpoint):
    requires("ecs", "DeleteGateway")
    name, gateway = create_gateway(endpoint, "delete")
    answer = ok(endpoint, "DeleteGateway", gateway=gateway["gatewayArn"])
    assert answer["status"] == "DELETED"
    listed = ok(endpoint, "ListGateways", names=[name])
    assert listed["gateways"] == []


def test_list_gateways_lists_it(endpoint):
    requires("ecs", "ListGateways")
    name, gateway = create_gateway(endpoint, "list")
    answer = ok(endpoint, "ListGateways", names=[name])
    assert [g["gatewayArn"] for g in answer["gateways"]] == [gateway["gatewayArn"]]


def test_describe_gateway_resources_answers_its_resources(endpoint):
    requires("ecs", "DescribeGatewayResources")
    name, gateway = create_gateway(endpoint, "resources")
    answer = ok(endpoint, "DescribeGatewayResources", gateway=name)
    assert answer["gatewayResources"]["gatewayArn"] == gateway["gatewayArn"]
    assert answer["gatewayResources"]["resources"]["hostSharedAlb"] == []


def test_associate_gateway_with_cluster_associates_them(endpoint):
    requires("ecs", "AssociateGatewayWithCluster")
    cluster_name = f"ops-ecs-gw-assoc-{RUN}-{secrets.token_hex(2)}"
    cluster = ensure_cluster(endpoint, cluster_name)
    name, gateway = create_gateway(endpoint, "assoc")
    answer = ok(
        endpoint, "AssociateGatewayWithCluster", gateway=name, cluster=cluster_name
    )
    assert answer["gatewayArn"] == gateway["gatewayArn"]
    assert answer["clusterArn"] == cluster["clusterArn"]
    assert answer["status"] == "ACTIVE"


def test_disassociate_gateway_from_cluster_removes_the_association(endpoint):
    requires("ecs", "DisassociateGatewayFromCluster")
    cluster_name = f"ops-ecs-gw-disassoc-{RUN}-{secrets.token_hex(2)}"
    cluster = ensure_cluster(endpoint, cluster_name)
    name, gateway = create_gateway(endpoint, "disassoc")
    ok(endpoint, "AssociateGatewayWithCluster", gateway=name, cluster=cluster_name)
    answer = ok(
        endpoint,
        "DisassociateGatewayFromCluster",
        gateway=name,
        cluster=cluster_name,
    )
    assert answer["gatewayArn"] == gateway["gatewayArn"]
    assert answer["clusterArn"] == cluster["clusterArn"]
    assert answer["status"] == "INACTIVE"
    listed = ok(endpoint, "ListGatewayClusterAssociations", gateway=name)
    assert listed["gatewayClusterAssociations"] == []


def test_list_gateway_cluster_associations_lists_them(endpoint):
    requires("ecs", "ListGatewayClusterAssociations")
    cluster_name = f"ops-ecs-gw-assoc-list-{RUN}-{secrets.token_hex(2)}"
    cluster = ensure_cluster(endpoint, cluster_name)
    name, gateway = create_gateway(endpoint, "assoc-list")
    ok(endpoint, "AssociateGatewayWithCluster", gateway=name, cluster=cluster_name)
    answer = ok(endpoint, "ListGatewayClusterAssociations", gateway=name)
    associations = answer["gatewayClusterAssociations"]
    assert len(associations) == 1
    assert associations[0]["gatewayArn"] == gateway["gatewayArn"]
    assert associations[0]["clusterArn"] == cluster["clusterArn"]
    assert associations[0]["status"] == "ACTIVE"


def test_gateway_with_cluster_association_cannot_be_deleted(endpoint):
    requires("ecs", "DeleteGateway")
    cluster_name = f"ops-ecs-gw-blocked-{RUN}-{secrets.token_hex(2)}"
    ensure_cluster(endpoint, cluster_name)
    name, gateway = create_gateway(endpoint, "blocked-delete")
    ok(endpoint, "AssociateGatewayWithCluster", gateway=name, cluster=cluster_name)
    status, text = call(endpoint, "DeleteGateway", gateway=gateway["gatewayArn"])
    assert status == 400
    error = json.loads(text)
    assert error["__type"] == "ClientException"
    assert "associations" in error["message"]
    ok(endpoint, "DisassociateGatewayFromCluster", gateway=name, cluster=cluster_name)
    ok(endpoint, "DeleteGateway", gateway=gateway["gatewayArn"])
    listed = ok(endpoint, "ListGateways", names=[name])
    assert listed["gateways"] == []


def test_gateway_deletion_protection_blocks_until_disabled(endpoint):
    requires("ecs", "DeleteGateway")
    name, gateway = create_gateway(endpoint, "protection", deletionProtection=True)
    status, text = call(endpoint, "DeleteGateway", gateway=gateway["gatewayArn"])
    assert status == 400
    error = json.loads(text)
    assert error["__type"] == "ClientException"
    assert "deletion protection" in error["message"]
    ok(
        endpoint,
        "UpdateGateway",
        gateway=name,
        infrastructureRoleArn=f"arn:aws:iam::{ACCOUNT}:role/ops-gateway",
        configuration={"hostSharedAlb": {}},
        deletionProtection=False,
    )
    ok(endpoint, "DeleteGateway", gateway=gateway["gatewayArn"])


def test_create_gateway_accepts_only_https_on_port_443(endpoint):
    requires("ecs", "CreateGateway")
    name = f"ops-gw-http-{RUN}-{secrets.token_hex(2)}"
    status, text = call(
        endpoint,
        "CreateGateway",
        name=name,
        configuration={"hostSharedAlb": {"protocol": "HTTP", "port": 443}},
    )
    assert status == 400
    error = json.loads(text)
    assert error["__type"] == "InvalidParameterException"
    assert "HTTPS" in error["message"]


# --- Gateway routes ---------------------------------------------------------


def test_list_gateway_routes_lists_the_route(endpoint):
    requires("ecs", "ListGatewayRoutes")
    cluster_name, gateway_name, route = create_gateway_route(endpoint, "list-routes")
    answer = ok(
        endpoint,
        "ListGatewayRoutes",
        gateway=gateway_name,
        cluster=cluster_name,
        serviceContainerPortName="http",
    )
    assert route["gatewayRouteArn"] in [
        item["gatewayRouteArn"] for item in answer["gatewayRoutes"]
    ]
    assert route["serviceContainerPortName"] == "http"
    assert route["status"] == "ACTIVE"


def test_describe_gateway_route_reads_it(endpoint):
    requires("ecs", "DescribeGatewayRoute")
    _cluster, _gateway, route = create_gateway_route(endpoint, "describe-route")
    answer = ok(endpoint, "DescribeGatewayRoute", gatewayRouteArn=route["gatewayRouteArn"])
    described = answer["gatewayRoute"]
    assert described["gatewayRouteArn"] == route["gatewayRouteArn"]
    assert described["status"] == "ACTIVE"
    assert described["serviceUrl"].startswith("https://")
    assert described["resources"]["hostSharedAlb"][0]["listenerRuleArn"]


# --- Express gateway services -----------------------------------------------


def test_create_express_gateway_service_answers_the_service(endpoint):
    requires("ecs", "CreateExpressGatewayService")
    cluster_name, service_name, service = create_express_service(endpoint, "create")
    assert service["serviceName"] == service_name
    assert service["status"]["statusCode"] == "ACTIVE"
    config = service["activeConfigurations"][0]
    assert config["primaryContainer"]["image"] == "public.ecr.aws/nginx/nginx:latest"
    described = ok(
        endpoint, "DescribeExpressGatewayService", serviceArn=service["serviceArn"]
    )["service"]
    assert described["serviceArn"] == service["serviceArn"]
    assert described["cluster"].endswith(f":cluster/{cluster_name}")


def test_describe_express_gateway_service_reads_it(endpoint):
    requires("ecs", "DescribeExpressGatewayService")
    _cluster, service_name, service = create_express_service(endpoint, "describe")
    answer = ok(
        endpoint, "DescribeExpressGatewayService", serviceArn=service["serviceArn"]
    )
    described = answer["service"]
    assert described["serviceName"] == service_name
    assert described["status"]["statusCode"] == "ACTIVE"
    config = described["activeConfigurations"][0]
    assert config["taskDefinitionArn"].startswith("arn:aws:ecs:")
    assert config["primaryContainer"]["containerPort"] == 80


def test_update_express_gateway_service_registers_a_new_revision(endpoint):
    requires("ecs", "UpdateExpressGatewayService")
    _cluster, _service_name, service = create_express_service(endpoint, "update")
    before = ok(
        endpoint, "DescribeExpressGatewayService", serviceArn=service["serviceArn"]
    )["service"]
    old_config = before["activeConfigurations"][0]
    answer = ok(
        endpoint,
        "UpdateExpressGatewayService",
        serviceArn=service["serviceArn"],
        cpu="512",
        memory="1024",
        primaryContainer={
            "image": "public.ecr.aws/nginx/nginx:latest",
            "containerPort": 8080,
        },
    )
    updated = answer["service"]
    assert updated["serviceArn"] == service["serviceArn"]
    assert updated["targetConfiguration"]["cpu"] == "512"
    assert updated["targetConfiguration"]["primaryContainer"]["containerPort"] == 8080
    after = ok(
        endpoint, "DescribeExpressGatewayService", serviceArn=service["serviceArn"]
    )["service"]
    new_config = after["activeConfigurations"][0]
    assert new_config["taskDefinitionArn"] != old_config["taskDefinitionArn"]
    assert new_config["cpu"] == "512"
    assert new_config["primaryContainer"]["containerPort"] == 8080


def test_delete_express_gateway_service_removes_it(endpoint):
    requires("ecs", "DeleteExpressGatewayService")
    cluster_name, service_name, service = create_express_service(endpoint, "delete")
    answer = ok(
        endpoint, "DeleteExpressGatewayService", serviceArn=service["serviceArn"]
    )
    assert answer["service"]["serviceArn"] == service["serviceArn"]
    described = ok(
        endpoint, "DescribeExpressGatewayService", serviceArn=service["serviceArn"]
    )["service"]
    assert described["status"]["statusCode"] == "DRAINING"
    services = ok(
        endpoint, "DescribeServices", cluster=cluster_name, services=[service_name]
    )["services"]
    assert services[0]["status"] == "INACTIVE"
