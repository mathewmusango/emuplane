---
sidebar_position: 74
title: ElastiCache coverage
---

Every ElastiCache operation the emulator advertises, and what Emuplane does with it.
The control plane is the Query API (`Action=…`, XML answers) signed with the
`elasticache` credential scope. The console drives the whole Query API surface: the
Caches list and the Create cache wizard for serverless caches and node-based clusters,
cache and replication group detail views with modify, reboot, replica counts, tags and
snapshots, plus serverless caches, subnet groups, parameter groups and their parameters,
users, user groups, snapshots and events. Restore from backup, DynamoDB caching,
detailed monitoring and serverless snapshots are not supported by the emulator and are
disabled or omitted in the console.

With Docker the emulator starts real Redis/Valkey/Memcached containers; without it —
the usual case, and the one the tests run against — every cache, group and user is a
control-plane record whose endpoints point at the shared sidecar, so nothing here
waits on an image. Stable names carry the read, modify and tag rows; delete actions
make their own resource. A user group includes the built-in `default` user, which
Redis groups require, and default parameter groups cannot be deleted.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **41**
- Console actions (`/api/exec`, the create page): **41**
- Operations with an emuplane test: **41**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **41**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **12** of **12**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (41/41) · CLI 🟢 Complete (41/41)

- Group: **Infrastructure** · operations: **41** · Console actions: **41**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateCacheCluster` | create-cache-cluster | ElastiCache page › Create cache › Node-based cluster › Easy create | tests/control/test_elasticache_console.py |
| `DeleteCacheCluster` | delete-cache-cluster | ElastiCache page › Cache › Delete | tests/control/test_elasticache_console.py |
| `DescribeCacheClusters` | describe-cache-clusters | ElastiCache page › Caches | tests/control/test_elasticache_console.py |
| `ModifyCacheCluster` | modify-cache-cluster | ElastiCache page › Cache › Modify | tests/control/test_elasticache_console.py |
| `RebootCacheCluster` | reboot-cache-cluster | ElastiCache page › Cache › Reboot | tests/control/test_elasticache_console.py |
| `CreateReplicationGroup` | create-replication-group | ElastiCache page › Create cache › Node-based cluster › Cluster cache / Replication groups › Create replication group | tests/control/test_elasticache_console.py |
| `DeleteReplicationGroup` | delete-replication-group | ElastiCache page › Replication group › Delete | tests/control/test_elasticache_console.py |
| `DescribeReplicationGroups` | describe-replication-groups | ElastiCache page › Replication groups | tests/control/test_elasticache_console.py |
| `ModifyReplicationGroup` | modify-replication-group | ElastiCache page › Replication group › Modify | tests/control/test_elasticache_console.py |
| `IncreaseReplicaCount` | increase-replica-count | ElastiCache page › Replication group › Increase replica count | tests/control/test_elasticache_console.py |
| `DecreaseReplicaCount` | decrease-replica-count | ElastiCache page › Replication group › Decrease replica count | tests/control/test_elasticache_console.py |
| `CreateCacheSubnetGroup` | create-subnet-group | ElastiCache page › Subnet groups › Create subnet group / Create cache › Connectivity | tests/control/test_elasticache_console.py |
| `DescribeCacheSubnetGroups` | describe-subnet-groups | ElastiCache page › Subnet groups | tests/control/test_elasticache_console.py |
| `ModifyCacheSubnetGroup` | modify-subnet-group | ElastiCache page › Subnet groups › Actions › Modify | tests/control/test_elasticache_console.py |
| `DeleteCacheSubnetGroup` | delete-subnet-group | ElastiCache page › Subnet groups › Actions › Delete | tests/control/test_elasticache_console.py |
| `CreateCacheParameterGroup` | create-parameter-group | ElastiCache page › Parameter groups › Create parameter group | tests/control/test_elasticache_console.py |
| `DescribeCacheParameterGroups` | describe-parameter-groups | ElastiCache page › Parameter groups | tests/control/test_elasticache_console.py |
| `ModifyCacheParameterGroup` | modify-parameter-group | ElastiCache page › Parameter group › Modify parameters | tests/control/test_elasticache_console.py |
| `ResetCacheParameterGroup` | reset-parameter-group | ElastiCache page › Parameter group › Reset all parameters | tests/control/test_elasticache_console.py |
| `DeleteCacheParameterGroup` | delete-parameter-group | ElastiCache page › Parameter group › Delete | tests/control/test_elasticache_console.py |
| `DescribeCacheParameters` | describe-parameters | ElastiCache page › Parameter group › Parameters | tests/control/test_elasticache_console.py |
| `DescribeCacheEngineVersions` | describe-engine-versions | ElastiCache page › Create cache › Engine version | tests/control/test_elasticache_console.py |
| `CreateUser` | create-user | ElastiCache page › Users › Create user | tests/control/test_elasticache_console.py |
| `DescribeUsers` | describe-users | ElastiCache page › Users | tests/control/test_elasticache_console.py |
| `DeleteUser` | delete-user | ElastiCache page › Users › Actions › Delete | tests/control/test_elasticache_console.py |
| `ModifyUser` | modify-user | ElastiCache page › Users › Actions › Modify | tests/control/test_elasticache_console.py |
| `CreateUserGroup` | create-user-group | ElastiCache page › User groups › Create user group | tests/control/test_elasticache_console.py |
| `DescribeUserGroups` | describe-user-groups | ElastiCache page › User groups | tests/control/test_elasticache_console.py |
| `DeleteUserGroup` | delete-user-group | ElastiCache page › User groups › Actions › Delete | tests/control/test_elasticache_console.py |
| `ModifyUserGroup` | modify-user-group | ElastiCache page › User groups › Actions › Modify | tests/control/test_elasticache_console.py |
| `ListTagsForResource` | list-tags | ElastiCache page › Cache / Replication group / Serverless cache / Parameter group › Tags | tests/control/test_elasticache_console.py |
| `AddTagsToResource` | add-tags | ElastiCache page › Cache / Replication group / Serverless cache / Parameter group › Tags › Add tag | tests/control/test_elasticache_console.py |
| `RemoveTagsFromResource` | remove-tags | ElastiCache page › Cache / Replication group / Serverless cache / Parameter group › Tags › Remove | tests/control/test_elasticache_console.py |
| `CreateSnapshot` | create-snapshot | ElastiCache page › Snapshots › Create snapshot / Cache › Snapshots | tests/control/test_elasticache_console.py |
| `DeleteSnapshot` | delete-snapshot | ElastiCache page › Snapshots › Actions › Delete snapshot | tests/control/test_elasticache_console.py |
| `DescribeSnapshots` | describe-snapshots | ElastiCache page › Snapshots | tests/control/test_elasticache_console.py |
| `CreateServerlessCache` | create-serverless-cache | ElastiCache page › Create cache › Serverless | tests/control/test_elasticache_console.py |
| `DescribeServerlessCaches` | describe-serverless-caches | ElastiCache page › Serverless caches | tests/control/test_elasticache_console.py |
| `ModifyServerlessCache` | modify-serverless-cache | ElastiCache page › Serverless cache › Modify | tests/control/test_elasticache_console.py |
| `DeleteServerlessCache` | delete-serverless-cache | ElastiCache page › Serverless cache › Delete | tests/control/test_elasticache_console.py |
| `DescribeEvents` | describe-events | ElastiCache page › Events | tests/control/test_elasticache_console.py |

<!-- coverage:end -->
