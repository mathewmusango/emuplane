"""The ElastiCache SDK client: every advertised operation through botocore's elasticache client."""

from __future__ import annotations

import uuid

import botocore.exceptions
import pytest

PREFIX = f"ops-sdk-ec-{uuid.uuid4().hex[:8]}"


def names():
    return {
        "cluster": f"{PREFIX}-cluster",
        "delete_cluster": f"{PREFIX}-delete-cluster",
        "rg": f"{PREFIX}-rg",
        "delete_rg": f"{PREFIX}-delete-rg",
        "subnet_group": f"{PREFIX}-subnet",
        "delete_subnet_group": f"{PREFIX}-delete-subnet",
        "param_group": f"{PREFIX}-param",
        "delete_param_group": f"{PREFIX}-delete-param",
        "user": f"{PREFIX}-user",
        "user2": f"{PREFIX}-user2",
        "delete_user": f"{PREFIX}-delete-user",
        "user_group": f"{PREFIX}-ug",
        "delete_user_group": f"{PREFIX}-delete-ug",
        "snapshot": f"{PREFIX}-snapshot",
        "delete_snapshot": f"{PREFIX}-delete-snapshot",
        "serverless": f"{PREFIX}-serverless",
        "delete_serverless": f"{PREFIX}-delete-serverless",
    }


def subnet_ids(sdk):
    ec2 = sdk("ec2")
    found = ec2.describe_subnets()["Subnets"]
    ids = [item["SubnetId"] for item in found]
    assert len(ids) >= 2, "EC2 has no default subnets"
    return ids[:2]


def test_the_elasticache_client_runs_the_full_lifecycle(sdk):
    ec = sdk("elasticache")
    n = names()

    versions = ec.describe_cache_engine_versions(Engine="redis")["CacheEngineVersions"]
    assert any(item["Engine"] == "redis" for item in versions)

    subnets = subnet_ids(sdk)
    subnet_group = ec.create_cache_subnet_group(
        CacheSubnetGroupName=n["subnet_group"],
        CacheSubnetGroupDescription="sdk subnet group",
        SubnetIds=subnets,
    )["CacheSubnetGroup"]
    assert subnet_group["CacheSubnetGroupName"] == n["subnet_group"]
    listed_subnets = ec.describe_cache_subnet_groups(
        CacheSubnetGroupName=n["subnet_group"]
    )["CacheSubnetGroups"]
    assert listed_subnets[0]["CacheSubnetGroupName"] == n["subnet_group"]
    modified_subnet = ec.modify_cache_subnet_group(
        CacheSubnetGroupName=n["subnet_group"],
        CacheSubnetGroupDescription="sdk subnet group updated",
    )["CacheSubnetGroup"]
    assert modified_subnet["CacheSubnetGroupDescription"] == "sdk subnet group updated"

    cluster = ec.create_cache_cluster(
        CacheClusterId=n["cluster"],
        Engine="redis",
        CacheNodeType="cache.t3.micro",
        NumCacheNodes=1,
        CacheSubnetGroupName=n["subnet_group"],
    )["CacheCluster"]
    assert cluster["CacheClusterId"] == n["cluster"]
    assert cluster["CacheClusterStatus"] in {"available", "creating"}
    described = ec.describe_cache_clusters(CacheClusterId=n["cluster"])["CacheClusters"]
    assert described[0]["CacheClusterId"] == n["cluster"]
    modified = ec.modify_cache_cluster(
        CacheClusterId=n["cluster"], CacheNodeType="cache.t3.small"
    )["CacheCluster"]
    assert modified["CacheNodeType"] == "cache.t3.small"
    rebooted = ec.reboot_cache_cluster(
        CacheClusterId=n["cluster"], CacheNodeIdsToReboot=["0001"]
    )["CacheCluster"]
    assert rebooted["CacheClusterId"] == n["cluster"]
    cluster_arn = described[0]["ARN"]
    assert cluster_arn.endswith(f":cluster:{n['cluster']}")

    ec.add_tags_to_resource(
        ResourceName=cluster_arn,
        Tags=[
            {"Key": "project", "Value": "emuplane"},
            {"Key": "temporary", "Value": "yes"},
        ],
    )
    tags = ec.list_tags_for_resource(ResourceName=cluster_arn)["TagList"]
    assert {"Key": "project", "Value": "emuplane"} in tags
    ec.remove_tags_from_resource(ResourceName=cluster_arn, TagKeys=["temporary"])
    tags = ec.list_tags_for_resource(ResourceName=cluster_arn)["TagList"]
    assert all(tag["Key"] != "temporary" for tag in tags)

    snapshot = ec.create_snapshot(
        SnapshotName=n["snapshot"], CacheClusterId=n["cluster"]
    )["Snapshot"]
    assert snapshot["SnapshotName"] == n["snapshot"]
    snapshots = ec.describe_snapshots(SnapshotName=n["snapshot"])["Snapshots"]
    assert snapshots[0]["SnapshotName"] == n["snapshot"]
    throwaway_snapshot = n["delete_snapshot"]
    ec.create_snapshot(SnapshotName=throwaway_snapshot, CacheClusterId=n["cluster"])
    ec.delete_snapshot(SnapshotName=throwaway_snapshot)
    assert all(
        item["SnapshotName"] != throwaway_snapshot
        for item in ec.describe_snapshots()["Snapshots"]
    )

    replication_group = ec.create_replication_group(
        ReplicationGroupId=n["rg"],
        ReplicationGroupDescription="sdk replication group",
        Engine="redis",
        CacheNodeType="cache.t3.micro",
        NumNodeGroups=1,
        ReplicasPerNodeGroup=1,
        CacheSubnetGroupName=n["subnet_group"],
    )["ReplicationGroup"]
    assert replication_group["ReplicationGroupId"] == n["rg"]
    groups = ec.describe_replication_groups(ReplicationGroupId=n["rg"])["ReplicationGroups"]
    assert groups[0]["ReplicationGroupId"] == n["rg"]
    modified_rg = ec.modify_replication_group(
        ReplicationGroupId=n["rg"],
        ReplicationGroupDescription="sdk replication group updated",
    )["ReplicationGroup"]
    assert modified_rg["Description"] == "sdk replication group updated"
    increased = ec.increase_replica_count(
        ReplicationGroupId=n["rg"], NewReplicaCount=2, ApplyImmediately=True
    )["ReplicationGroup"]
    assert increased["ReplicationGroupId"] == n["rg"]
    decreased = ec.decrease_replica_count(
        ReplicationGroupId=n["rg"], NewReplicaCount=1, ApplyImmediately=True
    )["ReplicationGroup"]
    assert decreased["ReplicationGroupId"] == n["rg"]

    param_group = ec.create_cache_parameter_group(
        CacheParameterGroupName=n["param_group"],
        CacheParameterGroupFamily="redis7",
        Description="sdk parameter group",
    )["CacheParameterGroup"]
    assert param_group["CacheParameterGroupName"] == n["param_group"]
    param_groups = ec.describe_cache_parameter_groups(
        CacheParameterGroupName=n["param_group"]
    )["CacheParameterGroups"]
    assert param_groups[0]["CacheParameterGroupName"] == n["param_group"]
    ec.modify_cache_parameter_group(
        CacheParameterGroupName=n["param_group"],
        ParameterNameValues=[
            {"ParameterName": "maxmemory-policy", "ParameterValue": "allkeys-lru"}
        ],
    )
    parameters = ec.describe_cache_parameters(
        CacheParameterGroupName=n["param_group"]
    )["Parameters"]
    assert any(
        item["ParameterName"] == "maxmemory-policy"
        and item["ParameterValue"] == "allkeys-lru"
        for item in parameters
    )
    ec.reset_cache_parameter_group(
        CacheParameterGroupName=n["param_group"], ResetAllParameters=True
    )
    parameters = ec.describe_cache_parameters(
        CacheParameterGroupName=n["param_group"]
    )["Parameters"]
    assert any(
        item["ParameterName"] == "maxmemory-policy"
        and item["ParameterValue"] == "volatile-lru"
        for item in parameters
    )

    created_user = ec.create_user(
        UserId=n["user"],
        UserName=n["user"],
        Engine="redis",
        AccessString="on ~* +@all",
        AuthenticationMode={"Type": "password", "Passwords": ["secret123"]},
    )
    assert created_user["UserId"] == n["user"]
    assert created_user["Authentication"]["Type"] == "password"
    users = ec.describe_users(UserId=n["user"])["Users"]
    assert users[0]["UserId"] == n["user"]
    modified_user = ec.modify_user(
        UserId=n["user"], AccessString="on ~* +@read"
    )
    assert "+@read" in modified_user["AccessString"]
    ec.create_user(
        UserId=n["user2"],
        UserName=n["user2"],
        Engine="redis",
        AccessString="on ~* +@all",
        AuthenticationMode={"Type": "no-password-required"},
    )

    created_group = ec.create_user_group(
        UserGroupId=n["user_group"],
        Engine="redis",
        UserIds=["default", n["user"]],
    )
    assert created_group["UserGroupId"] == n["user_group"]
    user_groups = ec.describe_user_groups(
        UserGroupId=n["user_group"]
    )["UserGroups"]
    assert user_groups[0]["UserGroupId"] == n["user_group"]
    modified_group = ec.modify_user_group(
        UserGroupId=n["user_group"], UserIdsToAdd=[n["user2"]]
    )
    assert modified_group["UserGroupId"] == n["user_group"]
    ec.modify_user_group(
        UserGroupId=n["user_group"], UserIdsToRemove=[n["user2"]]
    )
    user_groups = ec.describe_user_groups(
        UserGroupId=n["user_group"]
    )["UserGroups"]
    assert n["user2"] not in user_groups[0]["UserIds"]

    serverless = ec.create_serverless_cache(
        ServerlessCacheName=n["serverless"],
        Engine="redis",
        MajorEngineVersion="7",
        Description="sdk serverless",
        SubnetIds=subnets,
    )["ServerlessCache"]
    assert serverless["ServerlessCacheName"] == n["serverless"]
    caches = ec.describe_serverless_caches(
        ServerlessCacheName=n["serverless"]
    )["ServerlessCaches"]
    assert caches[0]["ServerlessCacheName"] == n["serverless"]
    modified_cache = ec.modify_serverless_cache(
        ServerlessCacheName=n["serverless"], Description="sdk serverless updated"
    )["ServerlessCache"]
    assert modified_cache["Description"] == "sdk serverless updated"

    # The emulator rejects restoring a serverless cache from an ARN it cannot serve.
    with pytest.raises(botocore.exceptions.ClientError) as refused:
        ec.create_serverless_cache(
            ServerlessCacheName=f"{PREFIX}-restore",
            Engine="redis",
            SnapshotArnsToRestore=[
                "arn:aws:elasticache:us-east-1:111111111111:serverlesscache-snapshot:missing"
            ],
        )
    assert refused.value.response["Error"]["Code"] == "InvalidParameterValue"

    events = ec.describe_events(MaxRecords=100)["Events"]
    assert events
    assert any(event["SourceType"] in {"cache-cluster", "replication-group"} for event in events)

    # Delete operations work on resources of their own, so the read rows above stay inspectable.
    ec.create_cache_cluster(CacheClusterId=n["delete_cluster"], Engine="redis")
    ec.delete_cache_cluster(CacheClusterId=n["delete_cluster"])
    with pytest.raises(botocore.exceptions.ClientError) as missing:
        ec.describe_cache_clusters(CacheClusterId=n["delete_cluster"])
    assert missing.value.response["Error"]["Code"] == "CacheClusterNotFound"

    ec.create_replication_group(
        ReplicationGroupId=n["delete_rg"],
        ReplicationGroupDescription="delete me",
    )
    ec.delete_replication_group(ReplicationGroupId=n["delete_rg"])
    with pytest.raises(botocore.exceptions.ClientError):
        ec.describe_replication_groups(ReplicationGroupId=n["delete_rg"])

    ec.create_cache_subnet_group(
        CacheSubnetGroupName=n["delete_subnet_group"],
        CacheSubnetGroupDescription="delete me",
        SubnetIds=subnets,
    )
    ec.delete_cache_subnet_group(CacheSubnetGroupName=n["delete_subnet_group"])
    with pytest.raises(botocore.exceptions.ClientError):
        ec.describe_cache_subnet_groups(
            CacheSubnetGroupName=n["delete_subnet_group"]
        )

    ec.create_cache_parameter_group(
        CacheParameterGroupName=n["delete_param_group"],
        CacheParameterGroupFamily="redis7",
        Description="delete me",
    )
    ec.delete_cache_parameter_group(CacheParameterGroupName=n["delete_param_group"])
    with pytest.raises(botocore.exceptions.ClientError):
        ec.describe_cache_parameter_groups(
            CacheParameterGroupName=n["delete_param_group"]
        )
    # Seeded default parameter groups are protected.
    with pytest.raises(botocore.exceptions.ClientError) as protected:
        ec.delete_cache_parameter_group(CacheParameterGroupName="default.redis7")
    assert protected.value.response["Error"]["Code"] == "InvalidCacheParameterGroupState"

    ec.create_user(
        UserId=n["delete_user"],
        UserName=n["delete_user"],
        Engine="redis",
        AccessString="on ~* +@all",
        AuthenticationMode={"Type": "no-password-required"},
    )
    ec.delete_user(UserId=n["delete_user"])
    with pytest.raises(botocore.exceptions.ClientError):
        ec.describe_users(UserId=n["delete_user"])

    ec.create_user_group(
        UserGroupId=n["delete_user_group"],
        Engine="redis",
        UserIds=["default"],
    )
    ec.delete_user_group(UserGroupId=n["delete_user_group"])
    with pytest.raises(botocore.exceptions.ClientError):
        ec.describe_user_groups(UserGroupId=n["delete_user_group"])

    ec.create_serverless_cache(
        ServerlessCacheName=n["delete_serverless"],
        Engine="redis",
    )
    ec.delete_serverless_cache(ServerlessCacheName=n["delete_serverless"])
    with pytest.raises(botocore.exceptions.ClientError):
        ec.describe_serverless_caches(
            ServerlessCacheName=n["delete_serverless"]
        )
