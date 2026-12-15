---
sidebar_position: 74
title: ElastiCache coverage
---

Every ElastiCache operation the emulator advertises, and what Emuplane does with it.
The control plane is the Query API (`Action=…`, XML answers) signed with the
`elasticache` credential scope. There is no console action.

With Docker the emulator starts real Redis/Valkey/Memcached containers; without it —
the usual case, and the one the tests run against — every cache, group and user is a
control-plane record whose endpoints point at the shared sidecar, so nothing here
waits on an image. Stable names carry the read, modify and tag rows; delete actions
make their own resource. A user group includes the built-in `default` user, which
Redis groups require.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **41**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **41**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **12**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/41) · CLI 🔴 Not started (0/41)

- Group: **Infrastructure** · operations: **41** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateCacheCluster` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DeleteCacheCluster` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeCacheClusters` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ModifyCacheCluster` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `RebootCacheCluster` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `CreateReplicationGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DeleteReplicationGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeReplicationGroups` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ModifyReplicationGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `IncreaseReplicaCount` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DecreaseReplicaCount` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `CreateCacheSubnetGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeCacheSubnetGroups` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ModifyCacheSubnetGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DeleteCacheSubnetGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `CreateCacheParameterGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeCacheParameterGroups` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ModifyCacheParameterGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ResetCacheParameterGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DeleteCacheParameterGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeCacheParameters` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeCacheEngineVersions` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `CreateUser` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeUsers` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DeleteUser` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ModifyUser` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `CreateUserGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeUserGroups` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DeleteUserGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ModifyUserGroup` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `AddTagsToResource` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `RemoveTagsFromResource` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `CreateSnapshot` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DeleteSnapshot` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeSnapshots` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `CreateServerlessCache` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeServerlessCaches` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `ModifyServerlessCache` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DeleteServerlessCache` | N/A | not yet | tests/control/test_elasticache_operations.py |
| `DescribeEvents` | N/A | not yet | tests/control/test_elasticache_operations.py |

<!-- coverage:end -->
