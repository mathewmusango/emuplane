---
sidebar_position: 73
title: RDS coverage
---

Every RDS operation the emulator advertises, and what Emuplane does with it. The
control plane is the Query API (`Action=…`, XML answers) signed with the `rds`
credential scope. There is no console action.

The emulator can back an instance or cluster with a real Postgres/MySQL container
when Docker is available; without it — the usual case, and the one the tests run
against — every resource is a control-plane record that provisions `available`. A
stable instance, cluster, snapshot, group and proxy carry the read, modify and tag
rows; delete and lifecycle actions make their own resource. Global clusters span two
regions under one account so switchover and failover have a secondary to promote.

One wire-shape caveat: the emulator wraps each global cluster in
`<GlobalClusterMember>` in `DescribeGlobalClusters`, where the service model expects
`<GlobalCluster>`, so a botocore client parses an empty list even though the clusters
are there. The coverage test reads the raw XML, which is also how the other RDS rows
are asserted.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **66**
- Console actions (`/api/exec`, the create page): **0**
- Operations with an emuplane test: **66**
- Operations blocked on a dependant: **0**
- Operations shown in the console: **0**
- Operations that are not console actions: **0**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **20**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/66) · CLI 🔴 Not started (0/66)

- Group: **Infrastructure** · operations: **66** · Console actions: **0**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateDBInstance` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBInstance` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBInstances` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyDBInstance` | N/A | not yet | tests/control/test_rds_operations.py |
| `StartDBInstance` | N/A | not yet | tests/control/test_rds_operations.py |
| `StopDBInstance` | N/A | not yet | tests/control/test_rds_operations.py |
| `RebootDBInstance` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBInstanceReadReplica` | N/A | not yet | tests/control/test_rds_operations.py |
| `RestoreDBInstanceFromDBSnapshot` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBClusters` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyDBCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `StartDBCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `StopDBCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `FailoverDBCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `SwitchoverGlobalCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `FailoverGlobalCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBSnapshot` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBSnapshot` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBSnapshots` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBClusterSnapshot` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBClusterSnapshots` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBClusterSnapshotAttributes` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBClusterSnapshot` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBSubnetGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBSubnetGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBSubnetGroups` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyDBSubnetGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBParameterGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBParameterGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBParameterGroups` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBParameters` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyDBParameterGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBClusterParameterGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBClusterParameterGroups` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBClusterParameterGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBClusterParameters` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyDBClusterParameterGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateOptionGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteOptionGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeOptionGroups` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeOptionGroupOptions` | N/A | not yet | tests/control/test_rds_operations.py |
| `ListTagsForResource` | N/A | not yet | tests/control/test_rds_operations.py |
| `AddTagsToResource` | N/A | not yet | tests/control/test_rds_operations.py |
| `RemoveTagsFromResource` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBEngineVersions` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeOrderableDBInstanceOptions` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateGlobalCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeGlobalClusters` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteGlobalCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `RemoveFromGlobalCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyGlobalCluster` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBProxy` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBProxies` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyDBProxy` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBProxy` | N/A | not yet | tests/control/test_rds_operations.py |
| `CreateDBProxyEndpoint` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBProxyEndpoints` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyDBProxyEndpoint` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeleteDBProxyEndpoint` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBProxyTargetGroups` | N/A | not yet | tests/control/test_rds_operations.py |
| `ModifyDBProxyTargetGroup` | N/A | not yet | tests/control/test_rds_operations.py |
| `RegisterDBProxyTargets` | N/A | not yet | tests/control/test_rds_operations.py |
| `DeregisterDBProxyTargets` | N/A | not yet | tests/control/test_rds_operations.py |
| `DescribeDBProxyTargets` | N/A | not yet | tests/control/test_rds_operations.py |

<!-- coverage:end -->
