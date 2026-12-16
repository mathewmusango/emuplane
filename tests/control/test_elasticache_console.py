"""The ElastiCache console actions: each one answers, and the signed Query API sees the same state.

The console surface is `/api/exec`; the wire surface is the emulator's Query API
(`Version=2015-02-02`, XML), so a write made from the console is proven by a signed client
call and the other way round.
"""

from __future__ import annotations

import re
import secrets
from urllib.parse import urlencode

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"
VERSION = "2015-02-02"
FORM = {"Content-Type": "application/x-www-form-urlencoded"}
RUN = secrets.token_hex(4)

CLUSTER = f"console-ec-cluster-{RUN}"
REPLICATION_GROUP = f"console-ec-rg-{RUN}"
SUBNET_GROUP = f"console-ec-subnet-{RUN}"
PARAM_GROUP = f"console-ec-param-{RUN}"
USER = f"console-ec-user-{RUN}"
USER_TWO = f"console-ec-user2-{RUN}"
USER_GROUP = f"console-ec-usergroup-{RUN}"
SNAPSHOT = f"console-ec-snapshot-{RUN}"
SERVERLESS = f"console-ec-serverless-{RUN}"


def call(endpoint, action: str, **params):
    body = urlencode({"Action": action, "Version": VERSION, **params})
    return signed.request(
        endpoint, "elasticache", ACCOUNT, REGION, "POST", "/", body, FORM
    )


def wire_ok(endpoint, action: str, **params) -> str:
    status, text = call(endpoint, action, **params)
    assert status == 200, f"{action} answered {status}: {text[:500]}"
    return text


def wire_created(endpoint, action: str, **params) -> str:
    status, text = call(endpoint, action, **params)
    assert status == 200 or "AlreadyExist" in text, f"{action} answered {status}: {text[:500]}"
    return text


def field(text: str, tag: str) -> str:
    match = re.search(rf"<{tag}>([^<]*)</{tag}>", text)
    assert match, f"no <{tag}> in {text[:500]}"
    return match.group(1)


def exec_action(console, operation: str, **params):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "elasticache",
            "operation": operation,
            "params": params,
        },
    )


def action(console, operation: str, **params) -> str:
    status, payload = exec_action(console, operation, **params)
    assert status == 200, payload
    assert payload["ok"], payload
    return payload["body"]


def console_created(console, operation: str, **params) -> str:
    status, payload = exec_action(console, operation, **params)
    if status == 200 and payload.get("ok"):
        return payload["body"]
    text = str(payload.get("body") or "") + str(payload.get("error") or "")
    assert "AlreadyExist" in text, payload
    return text


def refused_console(console, operation: str, **params):
    return exec_action(console, operation, **params)


def subnet_ids(endpoint):
    body = urlencode({"Action": "DescribeSubnets", "Version": "2016-11-15"})
    status, text = signed.request(endpoint, "ec2", ACCOUNT, REGION, "POST", "/", body, FORM)
    assert status == 200, text[:300]
    ids = re.findall(r"<subnetId>([^<]+)</subnetId>", text)
    assert len(ids) >= 2, "EC2 has no default subnets"
    return ids[:2]


def ensure_cluster(console, endpoint, name=CLUSTER):
    console_created(console, "create-cache-cluster", CacheClusterId=name, Engine="redis")
    wire_created(endpoint, "CreateCacheCluster", CacheClusterId=name, Engine="redis")
    return wire_ok(endpoint, "DescribeCacheClusters", CacheClusterId=name)


def cluster_arn(console, endpoint, name=CLUSTER):
    return field(ensure_cluster(console, endpoint, name), "ARN")


def ensure_replication_group(console, endpoint, name=REPLICATION_GROUP):
    console_created(
        console,
        "create-replication-group",
        ReplicationGroupId=name,
        ReplicationGroupDescription="console replication group",
    )
    wire_created(
        endpoint,
        "CreateReplicationGroup",
        ReplicationGroupId=name,
        ReplicationGroupDescription="console replication group",
    )
    return wire_ok(endpoint, "DescribeReplicationGroups", ReplicationGroupId=name)


def ensure_subnet_group(console, endpoint):
    ids = subnet_ids(endpoint)
    params = {
        "CacheSubnetGroupName": SUBNET_GROUP,
        "CacheSubnetGroupDescription": "console subnet group",
        "SubnetIds": ", ".join(ids),
    }
    console_created(console, "create-subnet-group", **params)
    wire_created(
        endpoint,
        "CreateCacheSubnetGroup",
        CacheSubnetGroupName=SUBNET_GROUP,
        CacheSubnetGroupDescription="console subnet group",
        **{f"SubnetIds.member.{index}": value for index, value in enumerate(ids, 1)},
    )
    return wire_ok(endpoint, "DescribeCacheSubnetGroups", CacheSubnetGroupName=SUBNET_GROUP)


def ensure_param_group(console, endpoint, name=PARAM_GROUP):
    console_created(
        console,
        "create-parameter-group",
        CacheParameterGroupName=name,
        CacheParameterGroupFamily="redis7",
        Description="console parameter group",
    )
    wire_created(
        endpoint,
        "CreateCacheParameterGroup",
        CacheParameterGroupName=name,
        CacheParameterGroupFamily="redis7",
        Description="console parameter group",
    )
    return wire_ok(endpoint, "DescribeCacheParameterGroups", CacheParameterGroupName=name)


def ensure_user(console, endpoint, name=USER):
    console_created(
        console,
        "create-user",
        UserId=name,
        UserName=name,
        Engine="redis",
        AccessString="on ~* +@all",
        AuthenticationMode="password",
        Passwords="secret123",
    )
    wire_created(
        endpoint,
        "CreateUser",
        UserId=name,
        UserName=name,
        Engine="redis",
        AccessString="on ~* +@all",
        NoPasswordRequired="true",
    )
    return wire_ok(endpoint, "DescribeUsers", UserId=name)


def ensure_user_group(console, endpoint, name=USER_GROUP):
    ensure_user(console, endpoint)
    console_created(
        console,
        "create-user-group",
        UserGroupId=name,
        Engine="redis",
        UserIds=f"default, {USER}",
    )
    wire_created(
        endpoint,
        "CreateUserGroup",
        UserGroupId=name,
        Engine="redis",
        **{"UserIds.member.1": "default", "UserIds.member.2": USER},
    )
    return wire_ok(endpoint, "DescribeUserGroups", UserGroupId=name)


def ensure_snapshot(console, endpoint):
    ensure_cluster(console, endpoint)
    console_created(console, "create-snapshot", SnapshotName=SNAPSHOT, CacheClusterId=CLUSTER)
    wire_created(endpoint, "CreateSnapshot", SnapshotName=SNAPSHOT, CacheClusterId=CLUSTER)
    return wire_ok(endpoint, "DescribeSnapshots", SnapshotName=SNAPSHOT)


def ensure_serverless(console, endpoint):
    console_created(
        console,
        "create-serverless-cache",
        ServerlessCacheName=SERVERLESS,
        Engine="redis",
    )
    wire_created(endpoint, "CreateServerlessCache", ServerlessCacheName=SERVERLESS, Engine="redis")
    return wire_ok(endpoint, "DescribeServerlessCaches", ServerlessCacheName=SERVERLESS)


# --- Cache clusters ---------------------------------------------------------


def test_create_cache_cluster_on_both_surfaces(s3_endpoint, console):
    name = f"console-ec-create-cluster-{RUN}"
    console_created(console, "create-cache-cluster", CacheClusterId=name, Engine="valkey")
    assert field(wire_ok(s3_endpoint, "DescribeCacheClusters", CacheClusterId=name), "Engine") == "valkey"
    wire_name = f"wire-ec-create-cluster-{RUN}"
    wire_created(s3_endpoint, "CreateCacheCluster", CacheClusterId=wire_name, Engine="redis")
    answer = action(console, "describe-cache-clusters", CacheClusterId=wire_name)
    assert field(answer, "CacheClusterId") == wire_name


def test_describe_cache_clusters_reads_both_surfaces(s3_endpoint, console):
    ensure_cluster(console, s3_endpoint)
    console_answer = action(console, "describe-cache-clusters", CacheClusterId=CLUSTER)
    wire_answer = wire_ok(s3_endpoint, "DescribeCacheClusters", CacheClusterId=CLUSTER)
    assert field(console_answer, "CacheClusterId") == CLUSTER
    assert field(wire_answer, "CacheClusterId") == CLUSTER


def test_modify_cache_cluster_on_both_surfaces(s3_endpoint, console):
    ensure_cluster(console, s3_endpoint)
    answer = action(
        console, "modify-cache-cluster", CacheClusterId=CLUSTER, CacheNodeType="cache.t3.small"
    )
    assert field(answer, "CacheNodeType") == "cache.t3.small"
    assert field(
        wire_ok(s3_endpoint, "DescribeCacheClusters", CacheClusterId=CLUSTER), "CacheNodeType"
    ) == "cache.t3.small"
    wire_ok(
        s3_endpoint, "ModifyCacheCluster", CacheClusterId=CLUSTER, CacheNodeType="cache.t3.medium"
    )
    assert field(
        action(console, "describe-cache-clusters", CacheClusterId=CLUSTER), "CacheNodeType"
    ) == "cache.t3.medium"


def test_reboot_cache_cluster_on_both_surfaces(s3_endpoint, console):
    ensure_cluster(console, s3_endpoint)
    assert field(
        action(console, "reboot-cache-cluster", CacheClusterId=CLUSTER), "CacheClusterId"
    ) == CLUSTER
    assert field(
        wire_ok(s3_endpoint, "RebootCacheCluster", CacheClusterId=CLUSTER), "CacheClusterId"
    ) == CLUSTER


def test_delete_cache_cluster_on_both_surfaces(s3_endpoint, console):
    name = f"console-ec-delete-cluster-{RUN}"
    console_created(console, "create-cache-cluster", CacheClusterId=name, Engine="redis")
    action(console, "delete-cache-cluster", CacheClusterId=name)
    assert call(s3_endpoint, "DescribeCacheClusters", CacheClusterId=name)[0] == 404
    wire_name = f"wire-ec-delete-cluster-{RUN}"
    wire_created(s3_endpoint, "CreateCacheCluster", CacheClusterId=wire_name, Engine="redis")
    wire_ok(s3_endpoint, "DeleteCacheCluster", CacheClusterId=wire_name)
    assert refused_console(console, "describe-cache-clusters", CacheClusterId=wire_name)[1]["ok"] is False


# --- Replication groups -----------------------------------------------------


def test_create_replication_group_on_both_surfaces(s3_endpoint, console):
    ensure_replication_group(console, s3_endpoint)
    assert field(
        action(console, "describe-replication-groups", ReplicationGroupId=REPLICATION_GROUP),
        "ReplicationGroupId",
    ) == REPLICATION_GROUP
    name = f"wire-ec-rg-create-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateReplicationGroup",
        ReplicationGroupId=name,
        ReplicationGroupDescription="wire group",
    )
    assert field(
        action(console, "describe-replication-groups", ReplicationGroupId=name),
        "ReplicationGroupId",
    ) == name


def test_describe_replication_groups_reads_both_surfaces(s3_endpoint, console):
    ensure_replication_group(console, s3_endpoint)
    assert field(
        wire_ok(s3_endpoint, "DescribeReplicationGroups", ReplicationGroupId=REPLICATION_GROUP),
        "ReplicationGroupId",
    ) == REPLICATION_GROUP


def test_modify_replication_group_on_both_surfaces(s3_endpoint, console):
    ensure_replication_group(console, s3_endpoint)
    action(
        console,
        "modify-replication-group",
        ReplicationGroupId=REPLICATION_GROUP,
        ReplicationGroupDescription="console modified",
    )
    assert field(
        wire_ok(s3_endpoint, "DescribeReplicationGroups", ReplicationGroupId=REPLICATION_GROUP),
        "Description",
    ) == "console modified"
    wire_ok(
        s3_endpoint,
        "ModifyReplicationGroup",
        ReplicationGroupId=REPLICATION_GROUP,
        ReplicationGroupDescription="wire modified",
    )
    assert field(
        action(console, "describe-replication-groups", ReplicationGroupId=REPLICATION_GROUP),
        "Description",
    ) == "wire modified"


def test_increase_and_decrease_replica_count_on_both_surfaces(s3_endpoint, console):
    ensure_replication_group(console, s3_endpoint)
    action(
        console,
        "increase-replica-count",
        ReplicationGroupId=REPLICATION_GROUP,
        NewReplicaCount="1",
    )
    answer = action(
        console,
        "decrease-replica-count",
        ReplicationGroupId=REPLICATION_GROUP,
        NewReplicaCount="0",
    )
    assert field(answer, "ReplicationGroupId") == REPLICATION_GROUP
    wire_ok(
        s3_endpoint,
        "IncreaseReplicaCount",
        ReplicationGroupId=REPLICATION_GROUP,
        NewReplicaCount="1",
    )
    wire_answer = wire_ok(
        s3_endpoint,
        "DecreaseReplicaCount",
        ReplicationGroupId=REPLICATION_GROUP,
        NewReplicaCount="0",
    )
    assert field(wire_answer, "ReplicationGroupId") == REPLICATION_GROUP


def test_delete_replication_group_on_both_surfaces(s3_endpoint, console):
    name = f"console-ec-delete-rg-{RUN}"
    console_created(
        console,
        "create-replication-group",
        ReplicationGroupId=name,
        ReplicationGroupDescription="delete me",
    )
    action(console, "delete-replication-group", ReplicationGroupId=name)
    assert call(s3_endpoint, "DescribeReplicationGroups", ReplicationGroupId=name)[0] == 404
    wire_name = f"wire-ec-delete-rg-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateReplicationGroup",
        ReplicationGroupId=wire_name,
        ReplicationGroupDescription="delete me",
    )
    wire_ok(s3_endpoint, "DeleteReplicationGroup", ReplicationGroupId=wire_name)
    assert refused_console(
        console, "describe-replication-groups", ReplicationGroupId=wire_name
    )[1]["ok"] is False


# --- Subnet groups ----------------------------------------------------------


def test_create_and_describe_subnet_group_on_both_surfaces(s3_endpoint, console):
    answer = ensure_subnet_group(console, s3_endpoint)
    assert field(answer, "CacheSubnetGroupName") == SUBNET_GROUP
    assert field(
        action(console, "describe-subnet-groups", CacheSubnetGroupName=SUBNET_GROUP),
        "CacheSubnetGroupName",
    ) == SUBNET_GROUP
    ids = subnet_ids(s3_endpoint)
    name = f"wire-ec-subnet-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateCacheSubnetGroup",
        CacheSubnetGroupName=name,
        CacheSubnetGroupDescription="wire subnet",
        **{f"SubnetIds.member.{index}": value for index, value in enumerate(ids, 1)},
    )
    assert field(
        action(console, "describe-subnet-groups", CacheSubnetGroupName=name),
        "CacheSubnetGroupName",
    ) == name


def test_modify_subnet_group_on_both_surfaces(s3_endpoint, console):
    ensure_subnet_group(console, s3_endpoint)
    action(
        console,
        "modify-subnet-group",
        CacheSubnetGroupName=SUBNET_GROUP,
        CacheSubnetGroupDescription="console updated",
    )
    assert field(
        wire_ok(s3_endpoint, "DescribeCacheSubnetGroups", CacheSubnetGroupName=SUBNET_GROUP),
        "CacheSubnetGroupDescription",
    ) == "console updated"
    wire_ok(
        s3_endpoint,
        "ModifyCacheSubnetGroup",
        CacheSubnetGroupName=SUBNET_GROUP,
        CacheSubnetGroupDescription="wire updated",
    )
    assert field(
        action(console, "describe-subnet-groups", CacheSubnetGroupName=SUBNET_GROUP),
        "CacheSubnetGroupDescription",
    ) == "wire updated"


def test_delete_subnet_group_on_both_surfaces(s3_endpoint, console):
    ids = subnet_ids(s3_endpoint)
    name = f"console-ec-delete-subnet-{RUN}"
    console_created(
        console,
        "create-subnet-group",
        CacheSubnetGroupName=name,
        CacheSubnetGroupDescription="delete me",
        SubnetIds=", ".join(ids),
    )
    action(console, "delete-subnet-group", CacheSubnetGroupName=name)
    assert call(s3_endpoint, "DescribeCacheSubnetGroups", CacheSubnetGroupName=name)[0] == 400
    wire_name = f"wire-ec-delete-subnet-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateCacheSubnetGroup",
        CacheSubnetGroupName=wire_name,
        CacheSubnetGroupDescription="delete me",
        **{f"SubnetIds.member.{index}": value for index, value in enumerate(ids, 1)},
    )
    wire_ok(s3_endpoint, "DeleteCacheSubnetGroup", CacheSubnetGroupName=wire_name)
    assert refused_console(
        console, "describe-subnet-groups", CacheSubnetGroupName=wire_name
    )[1]["ok"] is False


# --- Parameter groups -------------------------------------------------------


def test_create_and_describe_parameter_groups_on_both_surfaces(s3_endpoint, console):
    answer = ensure_param_group(console, s3_endpoint)
    assert field(answer, "CacheParameterGroupName") == PARAM_GROUP
    assert field(
        action(console, "describe-parameter-groups", CacheParameterGroupName=PARAM_GROUP),
        "CacheParameterGroupName",
    ) == PARAM_GROUP
    name = f"wire-ec-param-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateCacheParameterGroup",
        CacheParameterGroupName=name,
        CacheParameterGroupFamily="valkey8",
        Description="wire param",
    )
    assert field(
        action(console, "describe-parameter-groups", CacheParameterGroupName=name),
        "CacheParameterGroupName",
    ) == name


def test_describe_parameters_on_both_surfaces(s3_endpoint, console):
    ensure_param_group(console, s3_endpoint)
    console_answer = action(console, "describe-parameters", CacheParameterGroupName=PARAM_GROUP)
    wire_answer = wire_ok(s3_endpoint, "DescribeCacheParameters", CacheParameterGroupName=PARAM_GROUP)
    assert "<Parameter>" in console_answer
    assert "<Parameter>" in wire_answer


def parameter_value(text: str, name: str = "maxmemory-policy") -> str:
    match = re.search(
        rf"<ParameterName>{name}</ParameterName>\s*<ParameterValue>([^<]*)</ParameterValue>",
        text,
    )
    assert match, text[:500]
    return match.group(1)


def test_modify_and_reset_parameter_group_on_both_surfaces(s3_endpoint, console):
    ensure_param_group(console, s3_endpoint)
    action(
        console,
        "modify-parameter-group",
        CacheParameterGroupName=PARAM_GROUP,
        ParameterNameValues="maxmemory-policy=allkeys-lru",
    )
    wire_text = wire_ok(
        s3_endpoint, "DescribeCacheParameters", CacheParameterGroupName=PARAM_GROUP
    )
    assert parameter_value(wire_text) == "allkeys-lru"
    wire_ok(
        s3_endpoint,
        "ModifyCacheParameterGroup",
        CacheParameterGroupName=PARAM_GROUP,
        **{
            "ParameterNameValues.ParameterNameValue.1.ParameterName": "maxmemory-policy",
            "ParameterNameValues.ParameterNameValue.1.ParameterValue": "allkeys-random",
        },
    )
    console_text = action(console, "describe-parameters", CacheParameterGroupName=PARAM_GROUP)
    assert parameter_value(console_text) == "allkeys-random"
    action(
        console,
        "reset-parameter-group",
        CacheParameterGroupName=PARAM_GROUP,
        ResetAllParameters="true",
    )
    assert parameter_value(
        action(console, "describe-parameters", CacheParameterGroupName=PARAM_GROUP)
    ) == "volatile-lru"
    wire_ok(
        s3_endpoint,
        "ResetCacheParameterGroup",
        CacheParameterGroupName=PARAM_GROUP,
        ResetAllParameters="true",
    )
    assert parameter_value(
        action(console, "describe-parameters", CacheParameterGroupName=PARAM_GROUP)
    ) == "volatile-lru"


def test_delete_parameter_group_on_both_surfaces_and_default_protected(s3_endpoint, console):
    name = f"console-ec-delete-param-{RUN}"
    console_created(
        console,
        "create-parameter-group",
        CacheParameterGroupName=name,
        CacheParameterGroupFamily="redis7",
        Description="delete me",
    )
    action(console, "delete-parameter-group", CacheParameterGroupName=name)
    status, payload = refused_console(
        console, "describe-parameter-groups", CacheParameterGroupName=name
    )
    assert status == 400 and payload["ok"] is False
    wire_name = f"wire-ec-delete-param-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateCacheParameterGroup",
        CacheParameterGroupName=wire_name,
        CacheParameterGroupFamily="redis7",
        Description="delete me",
    )
    wire_ok(s3_endpoint, "DeleteCacheParameterGroup", CacheParameterGroupName=wire_name)
    assert refused_console(
        console, "describe-parameter-groups", CacheParameterGroupName=wire_name
    )[1]["ok"] is False
    # The seeded default parameter group cannot be deleted on either surface.
    status, payload = refused_console(
        console, "delete-parameter-group", CacheParameterGroupName="default.redis7"
    )
    assert status == 400 and payload["ok"] is False
    assert call(s3_endpoint, "DeleteCacheParameterGroup", CacheParameterGroupName="default.redis7")[0] == 400


def test_describe_engine_versions_on_both_surfaces(s3_endpoint, console):
    console_text = action(console, "describe-engine-versions", Engine="valkey")
    wire_text = wire_ok(s3_endpoint, "DescribeCacheEngineVersions", Engine="valkey")
    assert "<CacheEngineVersion>" in console_text
    assert "<CacheEngineVersion>" in wire_text
    assert field(console_text, "Engine") == "valkey"
    assert field(wire_text, "Engine") == "valkey"


# --- Users ------------------------------------------------------------------


def test_create_and_describe_users_on_both_surfaces(s3_endpoint, console):
    answer = ensure_user(console, s3_endpoint)
    assert field(answer, "UserId") == USER
    assert field(action(console, "describe-users", UserId=USER), "UserId") == USER
    name = f"wire-ec-user-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateUser",
        UserId=name,
        UserName=name,
        Engine="redis",
        AccessString="on ~* +@all",
        NoPasswordRequired="true",
    )
    assert field(action(console, "describe-users", UserId=name), "UserId") == name


def test_modify_user_on_both_surfaces(s3_endpoint, console):
    ensure_user(console, s3_endpoint)
    action(
        console,
        "modify-user",
        UserId=USER,
        AccessString="on ~* +@read",
    )
    assert "+@read" in wire_ok(s3_endpoint, "DescribeUsers", UserId=USER)
    wire_ok(s3_endpoint, "ModifyUser", UserId=USER, AccessString="on ~* +@all")
    assert "+@all" in action(console, "describe-users", UserId=USER)


def test_delete_user_on_both_surfaces(s3_endpoint, console):
    name = f"console-ec-delete-user-{RUN}"
    console_created(
        console,
        "create-user",
        UserId=name,
        UserName=name,
        Engine="redis",
        AccessString="on ~* +@all",
        NoPasswordRequired="true",
    )
    action(console, "delete-user", UserId=name)
    assert call(s3_endpoint, "DescribeUsers", UserId=name)[0] == 404
    wire_name = f"wire-ec-delete-user-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateUser",
        UserId=wire_name,
        UserName=wire_name,
        Engine="redis",
        AccessString="on ~* +@all",
        NoPasswordRequired="true",
    )
    wire_ok(s3_endpoint, "DeleteUser", UserId=wire_name)
    assert refused_console(console, "describe-users", UserId=wire_name)[1]["ok"] is False


# --- User groups ------------------------------------------------------------


def test_create_and_describe_user_groups_on_both_surfaces(s3_endpoint, console):
    answer = ensure_user_group(console, s3_endpoint)
    assert field(answer, "UserGroupId") == USER_GROUP
    assert field(action(console, "describe-user-groups", UserGroupId=USER_GROUP), "UserGroupId") == USER_GROUP
    name = f"wire-ec-usergroup-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateUserGroup",
        UserGroupId=name,
        Engine="redis",
        **{"UserIds.member.1": "default"},
    )
    assert field(action(console, "describe-user-groups", UserGroupId=name), "UserGroupId") == name


def test_modify_user_group_on_both_surfaces(s3_endpoint, console):
    ensure_user_group(console, s3_endpoint)
    ensure_user(console, s3_endpoint, USER_TWO)
    action(
        console,
        "modify-user-group",
        UserGroupId=USER_GROUP,
        UserIdsToAdd=USER_TWO,
    )
    assert USER_TWO in wire_ok(s3_endpoint, "DescribeUserGroups", UserGroupId=USER_GROUP)
    action(
        console,
        "modify-user-group",
        UserGroupId=USER_GROUP,
        UserIdsToRemove=USER_TWO,
    )
    assert USER_TWO not in wire_ok(s3_endpoint, "DescribeUserGroups", UserGroupId=USER_GROUP)
    wire_ok(
        s3_endpoint,
        "ModifyUserGroup",
        UserGroupId=USER_GROUP,
        **{"UserIdsToAdd.member.1": USER_TWO},
    )
    assert USER_TWO in action(console, "describe-user-groups", UserGroupId=USER_GROUP)
    wire_ok(
        s3_endpoint,
        "ModifyUserGroup",
        UserGroupId=USER_GROUP,
        **{"UserIdsToRemove.member.1": USER_TWO},
    )


def test_delete_user_group_on_both_surfaces(s3_endpoint, console):
    name = f"console-ec-delete-usergroup-{RUN}"
    console_created(
        console,
        "create-user-group",
        UserGroupId=name,
        Engine="redis",
        UserIds="default",
    )
    action(console, "delete-user-group", UserGroupId=name)
    assert call(s3_endpoint, "DescribeUserGroups", UserGroupId=name)[0] == 404
    wire_name = f"wire-ec-delete-usergroup-{RUN}"
    wire_created(
        s3_endpoint,
        "CreateUserGroup",
        UserGroupId=wire_name,
        Engine="redis",
        **{"UserIds.member.1": "default"},
    )
    wire_ok(s3_endpoint, "DeleteUserGroup", UserGroupId=wire_name)
    assert refused_console(console, "describe-user-groups", UserGroupId=wire_name)[1]["ok"] is False


# --- Tags -------------------------------------------------------------------


def test_tags_add_list_remove_on_both_surfaces(s3_endpoint, console):
    arn = cluster_arn(console, s3_endpoint)
    action(console, "add-tags", ResourceName=arn, Tags="console=yes, team=ops")
    listed = wire_ok(s3_endpoint, "ListTagsForResource", ResourceName=arn)
    assert "console" in listed and "team" in listed
    wire_ok(
        s3_endpoint,
        "AddTagsToResource",
        ResourceName=arn,
        **{"Tags.member.1.Key": "wire", "Tags.member.1.Value": "yes"},
    )
    console_list = action(console, "list-tags", ResourceName=arn)
    assert "wire" in console_list
    action(console, "remove-tags", ResourceName=arn, TagKeys="console, wire")
    assert "wire" not in wire_ok(s3_endpoint, "ListTagsForResource", ResourceName=arn)
    wire_ok(
        s3_endpoint,
        "AddTagsToResource",
        ResourceName=arn,
        **{"Tags.member.1.Key": "removed", "Tags.member.1.Value": "yes"},
    )
    wire_ok(
        s3_endpoint,
        "RemoveTagsFromResource",
        ResourceName=arn,
        **{"TagKeys.member.1": "removed"},
    )
    assert "removed" not in action(console, "list-tags", ResourceName=arn)


# --- Snapshots --------------------------------------------------------------


def test_create_describe_delete_snapshot_on_both_surfaces(s3_endpoint, console):
    answer = ensure_snapshot(console, s3_endpoint)
    assert field(answer, "SnapshotName") == SNAPSHOT
    assert field(
        action(console, "describe-snapshots", SnapshotName=SNAPSHOT), "SnapshotName"
    ) == SNAPSHOT
    name = f"console-ec-delete-snapshot-{RUN}"
    console_created(console, "create-snapshot", SnapshotName=name, CacheClusterId=CLUSTER)
    action(console, "delete-snapshot", SnapshotName=name)
    assert name not in wire_ok(s3_endpoint, "DescribeSnapshots", SnapshotName=name)
    wire_name = f"wire-ec-delete-snapshot-{RUN}"
    wire_created(s3_endpoint, "CreateSnapshot", SnapshotName=wire_name, CacheClusterId=CLUSTER)
    wire_ok(s3_endpoint, "DeleteSnapshot", SnapshotName=wire_name)
    assert wire_name not in action(console, "describe-snapshots", SnapshotName=wire_name)


# --- Serverless caches ------------------------------------------------------


def test_create_describe_serverless_on_both_surfaces(s3_endpoint, console):
    answer = ensure_serverless(console, s3_endpoint)
    assert field(answer, "ServerlessCacheName") == SERVERLESS
    assert field(
        action(console, "describe-serverless-caches", ServerlessCacheName=SERVERLESS),
        "ServerlessCacheName",
    ) == SERVERLESS
    name = f"wire-ec-serverless-{RUN}"
    wire_created(s3_endpoint, "CreateServerlessCache", ServerlessCacheName=name, Engine="redis")
    assert field(
        action(console, "describe-serverless-caches", ServerlessCacheName=name),
        "ServerlessCacheName",
    ) == name


def test_modify_serverless_cache_on_both_surfaces(s3_endpoint, console):
    ensure_serverless(console, s3_endpoint)
    action(
        console,
        "modify-serverless-cache",
        ServerlessCacheName=SERVERLESS,
        Description="console updated",
    )
    assert field(
        wire_ok(s3_endpoint, "DescribeServerlessCaches", ServerlessCacheName=SERVERLESS),
        "Description",
    ) == "console updated"
    wire_ok(
        s3_endpoint,
        "ModifyServerlessCache",
        ServerlessCacheName=SERVERLESS,
        Description="wire updated",
    )
    assert field(
        action(console, "describe-serverless-caches", ServerlessCacheName=SERVERLESS),
        "Description",
    ) == "wire updated"


def test_delete_serverless_cache_on_both_surfaces(s3_endpoint, console):
    name = f"console-ec-delete-serverless-{RUN}"
    console_created(console, "create-serverless-cache", ServerlessCacheName=name, Engine="redis")
    action(console, "delete-serverless-cache", ServerlessCacheName=name)
    assert call(s3_endpoint, "DescribeServerlessCaches", ServerlessCacheName=name)[0] == 404
    wire_name = f"wire-ec-delete-serverless-{RUN}"
    wire_created(s3_endpoint, "CreateServerlessCache", ServerlessCacheName=wire_name, Engine="redis")
    wire_ok(s3_endpoint, "DeleteServerlessCache", ServerlessCacheName=wire_name)
    assert refused_console(
        console, "describe-serverless-caches", ServerlessCacheName=wire_name
    )[1]["ok"] is False
    # Restoring a serverless cache from an ARN is refused by the emulator.
    status, _text = call(
        s3_endpoint,
        "CreateServerlessCache",
        ServerlessCacheName=f"restore-{RUN}",
        Engine="redis",
        **{"SnapshotArnsToRestore.member.1": "arn:aws:elasticache:us-east-1:111111111111:serverlesscache-snapshot:missing"},
    )
    assert status == 400


# --- Events -----------------------------------------------------------------


def test_describe_events_on_both_surfaces(s3_endpoint, console):
    ensure_cluster(console, s3_endpoint)
    console_text = action(console, "describe-events", MaxRecords="20")
    wire_text = wire_ok(s3_endpoint, "DescribeEvents", MaxRecords="20")
    assert "<Event>" in console_text
    assert "<Event>" in wire_text


# --- Console routes ---------------------------------------------------------


def test_elasticache_deep_links_are_console_routes(control):
    assert control.is_console_route("/elasticache/home")
    assert control.is_console_route("/elasticache/create")
    assert control.is_console_route("/elasticache/caches/analytics")
    assert control.is_console_route("/elasticache/replication-groups/orders-rg")
    assert control.is_console_route("/elasticache/serverless/serverless-one")
    assert control.is_console_route("/elasticache/parameter-groups/custom-pg")
    assert "elasticache" in control.BROWSE_SERVICES
    assert not control.is_console_route("/api/exec")
