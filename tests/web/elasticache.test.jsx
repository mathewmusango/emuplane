// The ElastiCache pages: every list, form, detail tab and action against an in-memory XML backend.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { execResult, namedList } from '../../web/src/pages/elasticacheXml'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const esc = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const tag = (name, value) => `<${name}>${esc(value)}</${name}>`
const wrap = (name, inner = '') =>
  `<?xml version="1.0" encoding="UTF-8"?><${name}Response xmlns="http://elasticache.amazonaws.com/doc/2015-02-02/"><${name}Result>${inner}</${name}Result><ResponseMetadata><RequestId>req-1</RequestId></ResponseMetadata></${name}Response>`

const clusterXml = (c) => [
  tag('CacheClusterId', c.CacheClusterId),
  tag('CacheClusterStatus', c.CacheClusterStatus),
  tag('CacheClusterCreateTime', c.CacheClusterCreateTime || '2026-01-01T00:00:00.000Z'),
  tag('Engine', c.Engine),
  tag('EngineVersion', c.EngineVersion),
  tag('CacheNodeType', c.CacheNodeType),
  tag('NumCacheNodes', c.NumCacheNodes),
  tag('ARN', c.ARN),
  tag('PreferredAvailabilityZone', 'us-east-1a'),
  tag('PreferredMaintenanceWindow', 'sun:05:00-sun:06:00'),
  `<CacheParameterGroup>${tag('CacheParameterGroupName', c.CacheParameterGroup?.CacheParameterGroupName)}<ParameterApplyStatus>in-sync</ParameterApplyStatus></CacheParameterGroup>`,
  tag('CacheSubnetGroupName', c.CacheSubnetGroupName),
  tag('ReplicationGroupId', c.ReplicationGroupId || ''),
  `<SecurityGroups>${(c.SecurityGroups || []).map((s) => `<member>${tag('SecurityGroupId', s.SecurityGroupId)}<Status>active</Status></member>`).join('')}</SecurityGroups>`,
  tag('SnapshotRetentionLimit', c.SnapshotRetentionLimit ?? 0),
  tag('SnapshotWindow', c.SnapshotWindow || '05:00-06:00'),
  tag('AuthTokenEnabled', 'false'),
  tag('TransitEncryptionEnabled', String(Boolean(c.TransitEncryptionEnabled))),
  tag('AtRestEncryptionEnabled', String(Boolean(c.AtRestEncryptionEnabled))),
  `<CacheNodes>${(c.CacheNodes || []).map((n) => `<CacheNode>${tag('CacheNodeId', n.CacheNodeId)}${tag('CacheNodeStatus', n.CacheNodeStatus)}<Endpoint>${tag('Address', n.Endpoint.Address)}${tag('Port', n.Endpoint.Port)}</Endpoint>${tag('CustomerAvailabilityZone', n.CustomerAvailabilityZone)}</CacheNode>`).join('')}</CacheNodes>`,
].join('')

const rgXml = (g) => [
  tag('ReplicationGroupId', g.ReplicationGroupId),
  tag('Description', g.Description),
  tag('Status', g.Status),
  tag('Engine', g.Engine),
  tag('EngineVersion', g.EngineVersion),
  tag('CacheNodeType', g.CacheNodeType),
  tag('AutomaticFailover', 'disabled'),
  tag('AutoMinorVersionUpgrade', 'true'),
  tag('MultiAZ', 'disabled'),
  tag('ClusterEnabled', String(g.ClusterMode === 'enabled')),
  tag('ClusterMode', g.ClusterMode),
  tag('SnapshotRetentionLimit', g.SnapshotRetentionLimit ?? 0),
  tag('SnapshotWindow', '05:00-06:00'),
  `<NodeGroups>${(g.NodeGroups || []).map((ng) => `<NodeGroup>${tag('NodeGroupId', ng.NodeGroupId)}<Status>available</Status><PrimaryEndpoint>${tag('Address', ng.PrimaryEndpoint?.Address || 'localhost')}${tag('Port', ng.PrimaryEndpoint?.Port || 6379)}</PrimaryEndpoint><ReaderEndpoint>${tag('Address', ng.ReaderEndpoint?.Address || 'localhost')}${tag('Port', ng.ReaderEndpoint?.Port || 6379)}</ReaderEndpoint><NodeGroupMembers>${(ng.NodeGroupMembers || []).map((m) => `<NodeGroupMember>${tag('CacheClusterId', m.CacheClusterId)}${tag('CacheNodeId', m.CacheNodeId || '0001')}${tag('CurrentRole', m.CurrentRole)}${tag('PreferredAvailabilityZone', m.PreferredAvailabilityZone)}<ReadEndpoint>${tag('Address', 'localhost')}${tag('Port', 6379)}</ReadEndpoint></NodeGroupMember>`).join('')}</NodeGroupMembers></NodeGroup>`).join('')}</NodeGroups>`,
  `<MemberClusters>${(g.MemberClusters || []).map((id) => tag('ClusterId', id)).join('')}</MemberClusters>`,
  tag('ARN', g.ARN),
].join('')

const subnetXml = (sg) => [
  tag('CacheSubnetGroupName', sg.CacheSubnetGroupName),
  tag('CacheSubnetGroupDescription', sg.CacheSubnetGroupDescription),
  tag('VpcId', sg.VpcId || 'vpc-1'),
  `<Subnets>${(sg.Subnets || []).map((s) => `<Subnet>${tag('SubnetIdentifier', s.SubnetIdentifier)}<SubnetAvailabilityZone>${tag('Name', 'us-east-1a')}</SubnetAvailabilityZone></Subnet>`).join('')}</Subnets>`,
  tag('ARN', sg.ARN),
].join('')

const paramGroupXml = (pg) => [
  tag('CacheParameterGroupName', pg.CacheParameterGroupName),
  tag('CacheParameterGroupFamily', pg.CacheParameterGroupFamily),
  tag('Description', pg.Description),
  tag('ARN', pg.ARN),
].join('')

const parameterXml = (p) => [
  tag('ParameterName', p.ParameterName),
  tag('ParameterValue', p.ParameterValue),
  tag('Description', p.Description || ''),
  tag('Source', p.Source || 'system'),
  tag('DataType', p.DataType || 'string'),
  tag('AllowedValues', p.AllowedValues || ''),
  tag('IsModifiable', p.IsModifiable || 'true'),
  tag('MinimumEngineVersion', '5.0.0'),
].join('')

const userIdsXml = (items) => `<UserGroupIds>${items.map((id) => `<member>${esc(id)}</member>`).join('')}</UserGroupIds>`
const userXml = (u) => [
  tag('UserId', u.UserId),
  tag('UserName', u.UserName),
  tag('Engine', u.Engine),
  tag('Status', u.Status),
  tag('AccessString', u.AccessString),
  userIdsXml(u.UserGroupIds || []),
  `<Authentication>${tag('Type', u.Authentication?.Type || 'password')}${tag('PasswordCount', u.Authentication?.PasswordCount ?? 0)}</Authentication>`,
  tag('ARN', u.ARN),
].join('')

const memberListXml = (name, items) => `<${name}>${items.map((id) => `<member>${esc(id)}</member>`).join('')}</${name}>`
const userGroupXml = (g) => [
  tag('UserGroupId', g.UserGroupId),
  tag('Status', g.Status),
  tag('Engine', g.Engine),
  memberListXml('UserIds', g.UserIds || []),
  memberListXml('ReplicationGroups', g.ReplicationGroups || []),
  tag('ARN', g.ARN),
].join('')

const tagListXml = (tags) => `<TagList>${tags.map((t) => `<Tag>${tag('Key', t.Key)}${tag('Value', t.Value)}</Tag>`).join('')}</TagList>`

const snapshotXml = (s) => [
  tag('SnapshotName', s.SnapshotName),
  tag('SnapshotStatus', s.SnapshotStatus),
  tag('SnapshotSource', s.SnapshotSource || 'manual'),
  tag('CacheClusterId', s.CacheClusterId || ''),
  tag('ReplicationGroupId', s.ReplicationGroupId || ''),
  tag('CacheNodeType', s.CacheNodeType || 'cache.t3.micro'),
  tag('Engine', s.Engine || 'redis'),
  tag('EngineVersion', s.EngineVersion || '7.0.12'),
  `<NodeSnapshots><NodeSnapshot>${tag('CacheNodeId', '0001')}<SnapshotCreateTime>1765900000</SnapshotCreateTime><CacheSize>0 MB</CacheSize></NodeSnapshot></NodeSnapshots>`,
  tag('ARN', s.ARN),
].join('')

const endpointXml = (endpoint) => `<Endpoint>${tag('Address', endpoint?.Address || 'localhost')}${tag('Port', endpoint?.Port || 6379)}</Endpoint>`
const serverlessXml = (c) => [
  tag('ServerlessCacheName', c.ServerlessCacheName),
  tag('Description', c.Description || ''),
  tag('CreateTime', '2026-01-01T00:00:00.000Z'),
  tag('Status', c.Status),
  tag('Engine', c.Engine),
  tag('MajorEngineVersion', c.MajorEngineVersion || '8'),
  tag('FullEngineVersion', c.FullEngineVersion || '8.1'),
  `<CacheUsageLimits>${c.CacheUsageLimits?.DataStorage ? `<DataStorage>${tag('Maximum', c.CacheUsageLimits.DataStorage.Maximum)}${tag('Unit', c.CacheUsageLimits.DataStorage.Unit || 'GB')}</DataStorage>` : ''}${c.CacheUsageLimits?.ECPUPerSecond ? `<ECPUPerSecond>${tag('Maximum', c.CacheUsageLimits.ECPUPerSecond.Maximum)}</ECPUPerSecond>` : ''}</CacheUsageLimits>`,
  tag('StorageEncryptionType', 'sse-elasticache'),
  `<SecurityGroupIds>${(c.SecurityGroupIds || []).map((id) => tag('SecurityGroupId', id)).join('')}</SecurityGroupIds>`,
  endpointXml(c.Endpoint),
  endpointXml(c.ReaderEndpoint),
  tag('ARN', c.ARN),
  tag('UserGroupId', c.UserGroupId || ''),
  `<SubnetIds>${(c.SubnetIds || []).map((id) => tag('SubnetId', id)).join('')}</SubnetIds>`,
  tag('SnapshotRetentionLimit', c.SnapshotRetentionLimit ?? 0),
  tag('DailySnapshotTime', c.DailySnapshotTime || ''),
  tag('NetworkType', 'ipv4'),
  tag('ConnectionType', 'vpc'),
].join('')

const eventXml = (e) => [
  tag('SourceIdentifier', e.SourceIdentifier),
  tag('SourceType', e.SourceType),
  tag('Message', e.Message),
  tag('Date', e.Date),
].join('')

const defaultState = () => ({
  clusters: [
    {
      CacheClusterId: 'analytics',
      CacheClusterStatus: 'available',
      Engine: 'valkey',
      EngineVersion: '8.1',
      CacheNodeType: 'cache.r7g.large',
      NumCacheNodes: '1',
      ARN: `arn:aws:elasticache:us-east-1:${ACCOUNT}:cluster:analytics`,
      CacheParameterGroup: { CacheParameterGroupName: 'default.valkey8' },
      CacheSubnetGroupName: 'default',
      SnapshotRetentionLimit: '1',
      SnapshotWindow: '05:00-06:00',
      PreferredMaintenanceWindow: 'sun:05:00-sun:06:00',
      SecurityGroups: [{ SecurityGroupId: 'sg-1' }],
      CacheNodes: [
        {
          CacheNodeId: '0001',
          CacheNodeStatus: 'available',
          Endpoint: { Address: 'localhost', Port: 6379 },
          CustomerAvailabilityZone: 'us-east-1a',
        },
      ],
    },
  ],
  replicationGroups: [
    {
      ReplicationGroupId: 'orders-rg',
      Description: 'Orders cache',
      Status: 'available',
      Engine: 'redis',
      EngineVersion: '7.0.12',
      CacheNodeType: 'cache.t3.micro',
      ClusterMode: 'disabled',
      ARN: `arn:aws:elasticache:us-east-1:${ACCOUNT}:replicationgroup:orders-rg`,
      NodeGroups: [
        {
          NodeGroupId: '0001',
          PrimaryEndpoint: { Address: 'localhost', Port: 6379 },
          ReaderEndpoint: { Address: 'localhost', Port: 6379 },
          NodeGroupMembers: [
            { CacheClusterId: 'orders-rg-0001-001', CurrentRole: 'primary', PreferredAvailabilityZone: 'us-east-1a' },
          ],
        },
      ],
      MemberClusters: ['orders-rg-0001-001'],
    },
  ],
  serverlessCaches: [
    {
      ServerlessCacheName: 'serverless-one',
      Description: 'Serverless cache',
      Status: 'available',
      Engine: 'valkey',
      MajorEngineVersion: '8',
      FullEngineVersion: '8.1',
      ARN: `arn:aws:elasticache:us-east-1:${ACCOUNT}:serverlesscache:serverless-one`,
      Endpoint: { Address: 'localhost', Port: 6379 },
      ReaderEndpoint: { Address: 'localhost', Port: 6379 },
      SubnetIds: ['subnet-1'],
      SecurityGroupIds: ['sg-1'],
      ConnectionType: 'vpc',
      NetworkType: 'ipv4',
      StorageEncryptionType: 'sse-elasticache',
      SnapshotRetentionLimit: '0',
    },
  ],
  subnetGroups: [
    {
      CacheSubnetGroupName: 'app-subnets',
      CacheSubnetGroupDescription: 'Application subnets',
      VpcId: 'vpc-1',
      ARN: `arn:aws:elasticache:us-east-1:${ACCOUNT}:subnetgroup:app-subnets`,
      Subnets: [{ SubnetIdentifier: 'subnet-1' }, { SubnetIdentifier: 'subnet-2' }],
    },
  ],
  parameterGroups: [
    {
      CacheParameterGroupName: 'custom-pg',
      CacheParameterGroupFamily: 'redis7',
      Description: 'Custom parameter group',
      ARN: `arn:aws:elasticache:us-east-1:${ACCOUNT}:parametergroup:custom-pg`,
    },
  ],
  parameters: {
    'custom-pg': [
      {
        ParameterName: 'maxmemory-policy',
        ParameterValue: 'allkeys-lru',
        Source: 'user',
        DataType: 'string',
        IsModifiable: 'true',
      },
    ],
  },
  users: [
    {
      UserId: 'app-user',
      UserName: 'app-user',
      Engine: 'redis',
      Status: 'active',
      AccessString: 'on ~* +@all',
      UserGroupIds: ['app-group'],
      Authentication: { Type: 'password', PasswordCount: 1 },
      ARN: `arn:aws:elasticache:us-east-1:${ACCOUNT}:user:app-user`,
    },
  ],
  userGroups: [
    {
      UserGroupId: 'app-group',
      Status: 'active',
      Engine: 'redis',
      UserIds: ['default', 'app-user'],
      ReplicationGroups: [],
      ARN: `arn:aws:elasticache:us-east-1:${ACCOUNT}:usergroup:app-group`,
    },
  ],
  tags: {
    [`arn:aws:elasticache:us-east-1:${ACCOUNT}:cluster:analytics`]: [{ Key: 'team', Value: 'ops' }],
  },
  snapshots: [
    {
      SnapshotName: 'daily',
      SnapshotStatus: 'available',
      SnapshotSource: 'manual',
      CacheClusterId: 'analytics',
      Engine: 'valkey',
      EngineVersion: '8.1',
      ARN: `arn:aws:elasticache:us-east-1:${ACCOUNT}:snapshot:daily`,
    },
  ],
  events: [
    {
      SourceIdentifier: 'analytics',
      SourceType: 'cache-cluster',
      Message: 'Cache cluster created',
      Date: '1765900000',
    },
  ],
})

const parsePairs = (text) =>
  Object.fromEntries(
    String(text || '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [key, ...rest] = part.split('=')
        return [key.trim(), rest.join('=').trim()]
      }),
  )

const elasticache = (posts, options = {}) => {
  const state = options.state || defaultState()
  const ok = (body) => ({ ok: true, status: 200, body, cli: '' })
  const fail = (message) => ({
    ok: false,
    status: 400,
    body: `<ErrorResponse><Error><Code>InvalidParameterValue</Code><Message>${esc(message)}</Message></Error></ErrorResponse>`,
    error: message,
  })

  return (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const p = sent.params || {}
    const arn = (type, name) => `arn:aws:elasticache:us-east-1:${ACCOUNT}:${type}:${name}`
    switch (sent.operation) {
      case 'describe-cache-clusters': {
        const rows = p.CacheClusterId
          ? state.clusters.filter((c) => c.CacheClusterId === p.CacheClusterId)
          : state.clusters
        if (p.CacheClusterId && rows.length === 0) return fail('Cluster not found')
        return ok(wrap('DescribeCacheClusters', `<CacheClusters>${rows.map((c) => `<CacheCluster>${clusterXml(c)}</CacheCluster>`).join('')}</CacheClusters>`))
      }
      case 'create-cache-cluster': {
        const created = {
          CacheClusterId: p.CacheClusterId,
          CacheClusterStatus: 'available',
          Engine: p.Engine || 'redis',
          EngineVersion: p.EngineVersion || '7.0.12',
          CacheNodeType: p.CacheNodeType || 'cache.t3.micro',
          NumCacheNodes: p.NumCacheNodes || '1',
          ARN: arn('cluster', p.CacheClusterId),
          CacheParameterGroup: { CacheParameterGroupName: p.CacheParameterGroupName || 'default.redis7' },
          CacheSubnetGroupName: p.CacheSubnetGroupName || 'default',
          CacheNodes: [{ CacheNodeId: '0001', CacheNodeStatus: 'available', Endpoint: { Address: 'localhost', Port: 6379 }, CustomerAvailabilityZone: 'us-east-1a' }],
          SecurityGroups: [],
        }
        state.clusters = [...state.clusters, created]
        state.events = [...state.events, { SourceIdentifier: p.CacheClusterId, SourceType: 'cache-cluster', Message: 'Cache cluster created', Date: '1765900001' }]
        return ok(wrap('CreateCacheCluster', `<CacheCluster>${clusterXml(created)}</CacheCluster>`))
      }
      case 'modify-cache-cluster': {
        const cluster = state.clusters.find((c) => c.CacheClusterId === p.CacheClusterId)
        if (!cluster) return fail('Cluster not found')
        Object.assign(cluster, p)
        return ok(wrap('ModifyCacheCluster', `<CacheCluster>${clusterXml(cluster)}</CacheCluster>`))
      }
      case 'reboot-cache-cluster': {
        const cluster = state.clusters.find((c) => c.CacheClusterId === p.CacheClusterId)
        if (!cluster) return fail('Cluster not found')
        state.events = [...state.events, { SourceIdentifier: p.CacheClusterId, SourceType: 'cache-cluster', Message: 'Cache cluster rebooted', Date: '1765900002' }]
        return ok(wrap('RebootCacheCluster', `<CacheCluster>${clusterXml(cluster)}</CacheCluster>`))
      }
      case 'delete-cache-cluster': {
        state.clusters = state.clusters.filter((c) => c.CacheClusterId !== p.CacheClusterId)
        state.events = [...state.events, { SourceIdentifier: p.CacheClusterId, SourceType: 'cache-cluster', Message: 'Cache cluster deleted', Date: '1765900003' }]
        return ok(wrap('DeleteCacheCluster', ''))
      }
      case 'describe-replication-groups': {
        const rows = p.ReplicationGroupId
          ? state.replicationGroups.filter((g) => g.ReplicationGroupId === p.ReplicationGroupId)
          : state.replicationGroups
        if (p.ReplicationGroupId && rows.length === 0) return fail('Replication group not found')
        return ok(wrap('DescribeReplicationGroups', `<ReplicationGroups>${rows.map((g) => `<ReplicationGroup>${rgXml(g)}</ReplicationGroup>`).join('')}</ReplicationGroups>`))
      }
      case 'create-replication-group': {
        const created = {
          ReplicationGroupId: p.ReplicationGroupId,
          Description: p.ReplicationGroupDescription || '',
          Status: 'available',
          Engine: p.Engine || 'redis',
          EngineVersion: p.EngineVersion || '7.0.12',
          CacheNodeType: p.CacheNodeType || 'cache.t3.micro',
          ClusterMode: p.ClusterMode || 'disabled',
          ARN: arn('replicationgroup', p.ReplicationGroupId),
          NodeGroups: [{ NodeGroupId: '0001', PrimaryEndpoint: { Address: 'localhost', Port: 6379 }, ReaderEndpoint: { Address: 'localhost', Port: 6379 }, NodeGroupMembers: [{ CacheClusterId: `${p.ReplicationGroupId}-0001-001`, CurrentRole: 'primary', PreferredAvailabilityZone: 'us-east-1a' }] }],
          MemberClusters: [`${p.ReplicationGroupId}-0001-001`],
        }
        state.replicationGroups = [...state.replicationGroups, created]
        state.events = [...state.events, { SourceIdentifier: p.ReplicationGroupId, SourceType: 'replication-group', Message: 'Replication group created', Date: '1765900004' }]
        return ok(wrap('CreateReplicationGroup', `<ReplicationGroup>${rgXml(created)}</ReplicationGroup>`))
      }
      case 'modify-replication-group': {
        const group = state.replicationGroups.find((g) => g.ReplicationGroupId === p.ReplicationGroupId)
        if (!group) return fail('Replication group not found')
        if (p.ReplicationGroupDescription) group.Description = p.ReplicationGroupDescription
        if (p.CacheNodeType) group.CacheNodeType = p.CacheNodeType
        return ok(wrap('ModifyReplicationGroup', `<ReplicationGroup>${rgXml(group)}</ReplicationGroup>`))
      }
      case 'increase-replica-count':
      case 'decrease-replica-count': {
        const group = state.replicationGroups.find((g) => g.ReplicationGroupId === p.ReplicationGroupId)
        if (!group) return fail('Replication group not found')
        return ok(wrap(sent.operation === 'increase-replica-count' ? 'IncreaseReplicaCount' : 'DecreaseReplicaCount', `<ReplicationGroup>${rgXml(group)}</ReplicationGroup>`))
      }
      case 'delete-replication-group': {
        state.replicationGroups = state.replicationGroups.filter((g) => g.ReplicationGroupId !== p.ReplicationGroupId)
        return ok(wrap('DeleteReplicationGroup', ''))
      }
      case 'describe-subnet-groups': {
        const rows = p.CacheSubnetGroupName
          ? state.subnetGroups.filter((g) => g.CacheSubnetGroupName === p.CacheSubnetGroupName)
          : state.subnetGroups
        if (p.CacheSubnetGroupName && rows.length === 0) return fail('Subnet group not found')
        return ok(wrap('DescribeCacheSubnetGroups', `<CacheSubnetGroups>${rows.map((g) => `<CacheSubnetGroup>${subnetXml(g)}</CacheSubnetGroup>`).join('')}</CacheSubnetGroups>`))
      }
      case 'create-subnet-group': {
        const created = {
          CacheSubnetGroupName: p.CacheSubnetGroupName,
          CacheSubnetGroupDescription: p.CacheSubnetGroupDescription || '',
          VpcId: 'vpc-1',
          ARN: arn('subnetgroup', p.CacheSubnetGroupName),
          Subnets: String(p.SubnetIds || '').split(',').map((v) => ({ SubnetIdentifier: v.trim() })).filter((v) => v.SubnetIdentifier),
        }
        state.subnetGroups = [...state.subnetGroups, created]
        return ok(wrap('CreateCacheSubnetGroup', `<CacheSubnetGroup>${subnetXml(created)}</CacheSubnetGroup>`))
      }
      case 'modify-subnet-group': {
        const group = state.subnetGroups.find((g) => g.CacheSubnetGroupName === p.CacheSubnetGroupName)
        if (!group) return fail('Subnet group not found')
        if (p.CacheSubnetGroupDescription) group.CacheSubnetGroupDescription = p.CacheSubnetGroupDescription
        if (p.SubnetIds) group.Subnets = String(p.SubnetIds).split(',').map((v) => ({ SubnetIdentifier: v.trim() })).filter((v) => v.SubnetIdentifier)
        return ok(wrap('ModifyCacheSubnetGroup', `<CacheSubnetGroup>${subnetXml(group)}</CacheSubnetGroup>`))
      }
      case 'delete-subnet-group': {
        state.subnetGroups = state.subnetGroups.filter((g) => g.CacheSubnetGroupName !== p.CacheSubnetGroupName)
        return ok(wrap('DeleteCacheSubnetGroup', ''))
      }
      case 'describe-parameter-groups': {
        const rows = p.CacheParameterGroupName
          ? state.parameterGroups.filter((g) => g.CacheParameterGroupName === p.CacheParameterGroupName)
          : state.parameterGroups
        if (p.CacheParameterGroupName && rows.length === 0) return fail('Parameter group not found')
        return ok(wrap('DescribeCacheParameterGroups', `<CacheParameterGroups>${rows.map((g) => `<CacheParameterGroup>${paramGroupXml(g)}</CacheParameterGroup>`).join('')}</CacheParameterGroups>`))
      }
      case 'create-parameter-group': {
        const created = {
          CacheParameterGroupName: p.CacheParameterGroupName,
          CacheParameterGroupFamily: p.CacheParameterGroupFamily,
          Description: p.Description || '',
          ARN: arn('parametergroup', p.CacheParameterGroupName),
        }
        state.parameterGroups = [...state.parameterGroups, created]
        state.parameters[p.CacheParameterGroupName] = [
          { ParameterName: 'maxmemory-policy', ParameterValue: 'volatile-lru', Source: 'system', DataType: 'string', IsModifiable: 'true' },
        ]
        return ok(wrap('CreateCacheParameterGroup', `<CacheParameterGroup>${paramGroupXml(created)}</CacheParameterGroup>`))
      }
      case 'describe-parameters':
        return ok(wrap('DescribeCacheParameters', `<Parameters>${(state.parameters[p.CacheParameterGroupName] || []).map((item) => `<Parameter>${parameterXml(item)}</Parameter>`).join('')}</Parameters>`))
      case 'modify-parameter-group': {
        const pairs = parsePairs(p.ParameterNameValues)
        const list = state.parameters[p.CacheParameterGroupName] || []
        for (const [name, value] of Object.entries(pairs)) {
          const found = list.find((item) => item.ParameterName === name)
          if (found) {
            found.ParameterValue = value
            found.Source = 'user'
          } else {
            list.push({ ParameterName: name, ParameterValue: value, Source: 'user', DataType: 'string', IsModifiable: 'true' })
          }
        }
        state.parameters[p.CacheParameterGroupName] = list
        return ok(wrap('ModifyCacheParameterGroup', tag('CacheParameterGroupName', p.CacheParameterGroupName)))
      }
      case 'reset-parameter-group':
        state.parameters[p.CacheParameterGroupName] = [
          { ParameterName: 'maxmemory-policy', ParameterValue: 'volatile-lru', Source: 'system', DataType: 'string', IsModifiable: 'true' },
        ]
        return ok(wrap('ResetCacheParameterGroup', tag('CacheParameterGroupName', p.CacheParameterGroupName)))
      case 'delete-parameter-group':
        state.parameterGroups = state.parameterGroups.filter((g) => g.CacheParameterGroupName !== p.CacheParameterGroupName)
        return ok(wrap('DeleteCacheParameterGroup', ''))
      case 'describe-engine-versions': {
        const versions = { valkey: ['8.1', '8.0', '7.2'], redis: ['7.0.12'], memcached: ['1.6.22'] }[p.Engine || 'redis'] || ['7.0.12']
        return ok(wrap('DescribeCacheEngineVersions', `<CacheEngineVersions>${versions.map((v) => `<CacheEngineVersion>${tag('Engine', p.Engine || 'redis')}${tag('EngineVersion', v)}${tag('CacheParameterGroupFamily', `${p.Engine || 'redis'}7`)}</CacheEngineVersion>`).join('')}</CacheEngineVersions>`))
      }
      case 'describe-users': {
        const rows = p.UserId ? state.users.filter((u) => u.UserId === p.UserId) : state.users
        if (p.UserId && rows.length === 0) return fail('User not found')
        return ok(wrap('DescribeUsers', `<Users>${rows.map((u) => `<member>${userXml(u)}</member>`).join('')}</Users>`))
      }
      case 'create-user': {
        const created = {
          UserId: p.UserId,
          UserName: p.UserName || p.UserId,
          Engine: p.Engine || 'redis',
          Status: 'active',
          AccessString: p.AccessString || 'on ~* +@all',
          UserGroupIds: [],
          Authentication: { Type: p.AuthenticationMode || 'no-password', PasswordCount: String(p.Passwords || '').split(',').filter(Boolean).length },
          ARN: arn('user', p.UserId),
        }
        state.users = [...state.users, created]
        return ok(wrap('CreateUser', userXml(created)))
      }
      case 'modify-user': {
        const user = state.users.find((u) => u.UserId === p.UserId)
        if (!user) return fail('User not found')
        if (p.AccessString) user.AccessString = p.AccessString
        if (p.AppendAccessString) user.AccessString = `${user.AccessString} ${p.AppendAccessString}`
        return ok(wrap('ModifyUser', userXml(user)))
      }
      case 'delete-user':
        state.users = state.users.filter((u) => u.UserId !== p.UserId)
        return ok(wrap('DeleteUser', ''))
      case 'describe-user-groups': {
        const rows = p.UserGroupId ? state.userGroups.filter((g) => g.UserGroupId === p.UserGroupId) : state.userGroups
        if (p.UserGroupId && rows.length === 0) return fail('User group not found')
        return ok(wrap('DescribeUserGroups', `<UserGroups>${rows.map((g) => `<member>${userGroupXml(g)}</member>`).join('')}</UserGroups>`))
      }
      case 'create-user-group': {
        const created = {
          UserGroupId: p.UserGroupId,
          Status: 'active',
          Engine: p.Engine || 'redis',
          UserIds: String(p.UserIds || '').split(',').map((v) => v.trim()).filter(Boolean),
          ReplicationGroups: [],
          ARN: arn('usergroup', p.UserGroupId),
        }
        state.userGroups = [...state.userGroups, created]
        return ok(wrap('CreateUserGroup', userGroupXml(created)))
      }
      case 'modify-user-group': {
        const group = state.userGroups.find((g) => g.UserGroupId === p.UserGroupId)
        if (!group) return fail('User group not found')
        for (const id of String(p.UserIdsToAdd || '').split(',').map((v) => v.trim()).filter(Boolean)) {
          if (!group.UserIds.includes(id)) group.UserIds = [...group.UserIds, id]
        }
        for (const id of String(p.UserIdsToRemove || '').split(',').map((v) => v.trim()).filter(Boolean)) {
          group.UserIds = group.UserIds.filter((item) => item !== id)
        }
        return ok(wrap('ModifyUserGroup', userGroupXml(group)))
      }
      case 'delete-user-group':
        state.userGroups = state.userGroups.filter((g) => g.UserGroupId !== p.UserGroupId)
        return ok(wrap('DeleteUserGroup', ''))
      case 'list-tags':
        return ok(wrap('ListTagsForResource', tagListXml(state.tags[p.ResourceName] || [])))
      case 'add-tags': {
        const added = Object.entries(parsePairs(p.Tags)).map(([Key, Value]) => ({ Key, Value }))
        const existing = state.tags[p.ResourceName] || []
        const merged = [...existing]
        for (const item of added) {
          const index = merged.findIndex((tag) => tag.Key === item.Key)
          if (index >= 0) merged[index] = item
          else merged.push(item)
        }
        state.tags[p.ResourceName] = merged
        return ok(wrap('AddTagsToResource', tagListXml(merged)))
      }
      case 'remove-tags': {
        const keys = String(p.TagKeys || '').split(',').map((v) => v.trim()).filter(Boolean)
        const remaining = (state.tags[p.ResourceName] || []).filter((item) => !keys.includes(item.Key))
        state.tags[p.ResourceName] = remaining
        return ok(wrap('RemoveTagsFromResource', tagListXml(remaining)))
      }
      case 'describe-snapshots': {
        const rows = state.snapshots.filter((s) => {
          if (p.SnapshotName && s.SnapshotName !== p.SnapshotName) return false
          if (p.CacheClusterId && s.CacheClusterId !== p.CacheClusterId) return false
          if (p.ReplicationGroupId && s.ReplicationGroupId !== p.ReplicationGroupId) return false
          return true
        })
        return ok(wrap('DescribeSnapshots', `<Snapshots>${rows.map((s) => `<Snapshot>${snapshotXml(s)}</Snapshot>`).join('')}</Snapshots>`))
      }
      case 'create-snapshot': {
        const created = {
          SnapshotName: p.SnapshotName,
          SnapshotStatus: 'available',
          SnapshotSource: 'manual',
          CacheClusterId: p.CacheClusterId || '',
          ReplicationGroupId: p.ReplicationGroupId || '',
          Engine: 'valkey',
          EngineVersion: '8.1',
          ARN: arn('snapshot', p.SnapshotName),
        }
        state.snapshots = [...state.snapshots, created]
        return ok(wrap('CreateSnapshot', `<Snapshot>${snapshotXml(created)}</Snapshot>`))
      }
      case 'delete-snapshot':
        state.snapshots = state.snapshots.filter((s) => s.SnapshotName !== p.SnapshotName)
        return ok(wrap('DeleteSnapshot', ''))
      case 'describe-serverless-caches': {
        const rows = p.ServerlessCacheName
          ? state.serverlessCaches.filter((c) => c.ServerlessCacheName === p.ServerlessCacheName)
          : state.serverlessCaches
        if (p.ServerlessCacheName && rows.length === 0) return fail('Serverless cache not found')
        return ok(wrap('DescribeServerlessCaches', `<ServerlessCaches>${rows.map((c) => `<member>${serverlessXml(c)}</member>`).join('')}</ServerlessCaches>`))
      }
      case 'create-serverless-cache': {
        const created = {
          ServerlessCacheName: p.ServerlessCacheName,
          Description: p.Description || '',
          Status: 'available',
          Engine: p.Engine || 'valkey',
          MajorEngineVersion: p.MajorEngineVersion || '8',
          FullEngineVersion: '8.1',
          ARN: arn('serverlesscache', p.ServerlessCacheName),
          Endpoint: { Address: 'localhost', Port: 6379 },
          ReaderEndpoint: { Address: 'localhost', Port: 6379 },
          SubnetIds: String(p.SubnetIds || '').split(',').map((v) => v.trim()).filter(Boolean),
          SecurityGroupIds: String(p.SecurityGroupIds || '').split(',').map((v) => v.trim()).filter(Boolean),
          CacheUsageLimits: {
            DataStorage: p.DataStorageMaximum ? { Maximum: p.DataStorageMaximum, Unit: p.DataStorageUnit || 'GB' } : undefined,
            ECPUPerSecond: p.ECPUPerSecondMaximum ? { Maximum: p.ECPUPerSecondMaximum } : undefined,
          },
        }
        state.serverlessCaches = [...state.serverlessCaches, created]
        return ok(wrap('CreateServerlessCache', `<ServerlessCache>${serverlessXml(created)}</ServerlessCache>`))
      }
      case 'modify-serverless-cache': {
        const cache = state.serverlessCaches.find((c) => c.ServerlessCacheName === p.ServerlessCacheName)
        if (!cache) return fail('Serverless cache not found')
        if (p.Description) cache.Description = p.Description
        if (p.UserGroupId) cache.UserGroupId = p.UserGroupId
        if (p.RemoveUserGroup === 'true') cache.UserGroupId = ''
        return ok(wrap('ModifyServerlessCache', `<ServerlessCache>${serverlessXml(cache)}</ServerlessCache>`))
      }
      case 'delete-serverless-cache':
        state.serverlessCaches = state.serverlessCaches.filter((c) => c.ServerlessCacheName !== p.ServerlessCacheName)
        return ok(wrap('DeleteServerlessCache', ''))
      case 'describe-events': {
        const rows = state.events.filter((e) => !p.SourceIdentifier || e.SourceIdentifier === p.SourceIdentifier)
        return ok(wrap('DescribeEvents', `<Events>${rows.map((e) => `<Event>${eventXml(e)}</Event>`).join('')}</Events>`))
      }
      default:
        return ok(wrap('Unknown', ''))
    }
  }
}

const install = (posts, options) =>
  installFetch({ '/api/exec': elasticache(posts, options) })

const open = (posts, route, options) => {
  install(posts, options)
  renderAt(<App />, [route])
}

const dialog = async (name) => {
  const dialogs = await screen.findAllByRole('dialog', { name })
  return dialogs[dialogs.length - 1]
}

const enabledButtons = (name) =>
  screen.getAllByRole('button', { name }).filter((button) => !button.disabled)

const openWith = async (user, name) => {
  const button = enabledButtons(name)[0]
  expect(button).toBeTruthy()
  await user.click(button)
}

const pickMany = async (user, container, placeholder, options) => {
  const trigger = within(container)
    .getAllByRole('button')
    .find((button) => button.textContent.trim() === placeholder)
  await user.click(trigger)
  for (const option of options) {
    await user.click(await screen.findByRole('option', { name: option }))
  }
  await user.click(trigger)
}

describe('the ElastiCache XML helper', () => {
  it('parses a result and its repeated list wrappers', () => {
    const answer = {
      ok: true,
      status: 200,
      body: '<DescribeCacheClustersResponse><DescribeCacheClustersResult><CacheClusters><CacheCluster><CacheClusterId>one</CacheClusterId></CacheCluster></CacheClusters></DescribeCacheClustersResult></DescribeCacheClustersResponse>',
    }
    const parsed = execResult(answer)
    expect(parsed.ok).toBe(true)
    expect(namedList(parsed.result, 'CacheClusters', 'CacheCluster')).toEqual([
      { CacheClusterId: 'one' },
    ])
  })

  it('turns an error answer into a message', () => {
    const parsed = execResult({ ok: false, status: 404, error: 'Cluster missing' })
    expect(parsed).toMatchObject({ ok: false, error: 'Cluster missing' })
  })
})

describe('ElastiCache caches', () => {
  it('lists caches and opens one', async () => {
    const posts = []
    open(posts, '/elasticache/home?region=us-east-1')
    const row = await screen.findByRole('button', { name: 'analytics' })
    expect(screen.getByText('valkey')).toBeTruthy()
    const nav = screen.getByRole('navigation', { name: 'Console navigation' })
    expect(within(nav).getByRole('link', { name: 'Serverless caches' })).toBeTruthy()
    fireEvent.click(row)
    await screen.findByText('General information')
    expect(screen.getByText('default.valkey8')).toBeTruthy()
    expect(screen.getByText(/arn:aws:elasticache:us-east-1:111111111111:cluster:analytics/)).toBeTruthy()
  })

  it('copies a cache ARN, reboots it and deletes it from the list', async () => {
    const copied = []
    const posts = []
    open(posts, '/elasticache/home?region=us-east-1')
    await screen.findByRole('button', { name: 'analytics' })
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (value) => (copied.push(value), Promise.resolve()) },
    })
    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Copy ARN' }))
    await waitFor(() => expect(copied).toContain('arn:aws:elasticache:us-east-1:111111111111:cluster:analytics'))
    expect(await screen.findByText('Cache ARN copied.')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Reboot' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'reboot-cache-cluster')).toBe(true))
    expect(await screen.findByText('Cache cluster analytics rebooted.')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete cache' }))
    const modal = await dialog('Delete analytics?')
    await user.type(within(modal).getByRole('textbox'), 'analytics')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-cache-cluster')).toBe(true))
    expect(await screen.findByText('Cache cluster analytics deleted.')).toBeTruthy()
  })

  it('creates a serverless cache from the Create cache wizard', async () => {
    const posts = []
    open(posts, '/elasticache/create?deployment=serverless&region=us-east-1')
    await screen.findByRole('heading', { name: 'Create cache' })
    await waitFor(() => expect(posts.some((post) => post.operation === 'describe-engine-versions')).toBe(true))
    expect(screen.getByRole('radio', { name: /Restore from backup/ }).disabled).toBe(true)
    const changes = (label, value) =>
      fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } })
    changes('Name', 'serverless-new')
    changes('Description - optional', 'from the wizard')
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Data storage maximum' }), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add new tag' }))
    changes('Tag key 1', 'team')
    changes('Tag value 1', 'ops')
    fireEvent.click(enabledButtons('Create')[0])
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-serverless-cache')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-serverless-cache').params).toMatchObject({
      ServerlessCacheName: 'serverless-new',
      Engine: 'valkey',
      MajorEngineVersion: '8',
      Description: 'from the wizard',
      DataStorageMaximum: '10',
      Tags: 'team=ops',
    })
    await screen.findByText('General information')
  })

  it('creates a node-based easy cluster and a new subnet group from the wizard', async () => {
    const posts = []
    open(posts, '/elasticache/create?region=us-east-1')
    await screen.findByRole('heading', { name: 'Create cache' })
    await waitFor(() => expect(posts.some((post) => post.operation === 'describe-engine-versions')).toBe(true))
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'cache-one')
    await user.click(screen.getByRole('radio', { name: 'Create a new subnet group' }))
    await user.type(screen.getByRole('textbox', { name: 'Subnet group name' }), 'new-subnets')
    await pickMany(user, document.body, 'Choose subnets', [
      /subnet-0123456789abcdef0/,
      /subnet-0123456789abcdef1/,
    ])
    await user.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-cache-cluster')).toBe(true))
    const ops = posts.map((post) => post.operation)
    expect(ops.indexOf('create-subnet-group')).toBeGreaterThan(-1)
    expect(ops.indexOf('create-subnet-group')).toBeLessThan(ops.indexOf('create-cache-cluster'))
    expect(posts.find((post) => post.operation === 'create-cache-cluster').params).toMatchObject({
      CacheClusterId: 'cache-one',
      CacheSubnetGroupName: 'new-subnets',
      Engine: 'valkey',
    })
  })

  it('creates a replication group from the cluster cache wizard', async () => {
    const posts = []
    open(posts, '/elasticache/create?region=us-east-1')
    await screen.findByRole('heading', { name: 'Create cache' })
    const user = userEvent.setup()
    await user.click(screen.getByRole('radio', { name: 'Cluster cache' }))
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'wizard-rg')
    await user.type(screen.getByRole('textbox', { name: 'Description - optional' }), 'cluster from wizard')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-replication-group')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-replication-group').params).toMatchObject({
      ReplicationGroupId: 'wizard-rg',
      ReplicationGroupDescription: 'cluster from wizard',
      ClusterMode: 'enabled',
      NumNodeGroups: '3',
      ReplicasPerNodeGroup: '2',
    })
  })
})

describe('an ElastiCache cache cluster', () => {
  it('modifies and reboots the cache', async () => {
    const posts = []
    open(posts, '/elasticache/caches/analytics?region=us-east-1')
    await screen.findByText('General information')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Modify' }))
    const modal = await dialog('Modify cache cluster')
    const nodeType = within(modal).getByRole('textbox', { name: 'Node type' })
    await user.clear(nodeType)
    await user.type(nodeType, 'cache.t3.small')
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-cache-cluster')).toBe(true))
    expect(posts.find((post) => post.operation === 'modify-cache-cluster').params).toMatchObject({
      CacheClusterId: 'analytics',
      CacheNodeType: 'cache.t3.small',
    })
    expect(await screen.findByText('Cache cluster modified.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Reboot' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'reboot-cache-cluster')).toBe(true))
    expect(await screen.findByText('Cache cluster rebooted.')).toBeTruthy()
  })

  it('adds and removes tags and creates and deletes snapshots', async () => {
    const posts = []
    open(posts, '/elasticache/caches/analytics?region=us-east-1')
    await screen.findByText('General information')
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('ops')).toBeTruthy()
    await openWith(user, 'Add tag')
    const addModal = await dialog('Add tag')
    await user.type(within(addModal).getByRole('textbox', { name: 'Tag key 1' }), 'env')
    await user.type(within(addModal).getByRole('textbox', { name: 'Tag value 1' }), 'dev')
    await user.click(within(addModal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'add-tags')).toBe(true))
    expect(posts.find((post) => post.operation === 'add-tags').params).toMatchObject({
      ResourceName: 'arn:aws:elasticache:us-east-1:111111111111:cluster:analytics',
      Tags: 'env=dev',
    })
    expect(await screen.findByText('Tags added.')).toBeTruthy()
    await user.click(enabledButtons('Remove')[0])
    await waitFor(() => expect(posts.some((post) => post.operation === 'remove-tags')).toBe(true))

    await user.click(screen.getByRole('tab', { name: 'Snapshots' }))
    expect(await screen.findByText('daily')).toBeTruthy()
    await openWith(user, 'Create snapshot')
    const snapModal = await dialog('Create snapshot')
    await user.type(within(snapModal).getByRole('textbox', { name: 'Snapshot name' }), 'adhoc')
    await user.click(within(snapModal).getByRole('button', { name: 'Create snapshot' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-snapshot')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-snapshot').params).toMatchObject({
      SnapshotName: 'adhoc',
      CacheClusterId: 'analytics',
    })
    expect(await screen.findByText('adhoc')).toBeTruthy()
    const inlineDelete = enabledButtons('Delete')
    await user.click(inlineDelete[inlineDelete.length - 1])
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-snapshot')).toBe(true))
  })

  it('deletes the cache cluster after its name is typed', async () => {
    const posts = []
    open(posts, '/elasticache/caches/analytics?region=us-east-1')
    await screen.findByText('General information')
    const user = userEvent.setup()
    await openWith(user, 'Delete')
    const modal = await dialog('Delete analytics?')
    await user.type(within(modal).getByRole('textbox'), 'analytics')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-cache-cluster')).toBe(true))
    expect(await screen.findByRole('heading', { name: 'Caches' })).toBeTruthy()
  })
})

describe('ElastiCache replication groups', () => {
  it('lists them and creates one from the modal', async () => {
    const posts = []
    open(posts, '/elasticache/replication-groups?region=us-east-1')
    expect(await screen.findByText('Orders cache')).toBeTruthy()
    expect(screen.getByText('orders-rg')).toBeTruthy()
    const user = userEvent.setup()
    await openWith(user, 'Create replication group')
    const modal = await dialog('Create replication group')
    await user.type(within(modal).getByRole('textbox', { name: 'Replication group ID' }), 'new-rg')
    await user.type(within(modal).getByRole('textbox', { name: 'Description' }), 'new group')
    await user.click(within(modal).getByRole('button', { name: 'Create replication group' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-replication-group')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-replication-group').params).toMatchObject({
      ReplicationGroupId: 'new-rg',
      ReplicationGroupDescription: 'new group',
    })
    await screen.findByText('General information')
  })

  it('modifies, changes replicas, tags and deletes a replication group', async () => {
    const posts = []
    open(posts, '/elasticache/replication-groups/orders-rg?region=us-east-1')
    await screen.findByText('General information')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Modify' }))
    const modal = await dialog('Modify replication group')
    const description = within(modal).getByRole('textbox', { name: 'Description' })
    await user.clear(description)
    await user.type(description, 'Orders updated')
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-replication-group')).toBe(true))
    expect(posts.find((post) => post.operation === 'modify-replication-group').params).toMatchObject({
      ReplicationGroupId: 'orders-rg',
      ReplicationGroupDescription: 'Orders updated',
    })

    await user.click(screen.getByRole('button', { name: 'Increase replica count' }))
    const increase = await dialog('Increase replica count')
    await user.click(within(increase).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'increase-replica-count')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Decrease replica count' }))
    const decrease = await dialog('Decrease replica count')
    await user.click(within(decrease).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'decrease-replica-count')).toBe(true))
    expect(posts.find((post) => post.operation === 'decrease-replica-count').params).toMatchObject({
      ReplicationGroupId: 'orders-rg',
    })

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    await openWith(user, 'Add tag')
    const tagModal = await dialog('Add tag')
    await user.type(within(tagModal).getByRole('textbox', { name: 'Tag key 1' }), 'owner')
    await user.type(within(tagModal).getByRole('textbox', { name: 'Tag value 1' }), 'team')
    await user.click(within(tagModal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'add-tags')).toBe(true))
    await user.click(enabledButtons('Remove')[0])
    await waitFor(() => expect(posts.some((post) => post.operation === 'remove-tags')).toBe(true))

    await openWith(user, 'Delete')
    const deleteModal = await dialog('Delete orders-rg?')
    await user.type(within(deleteModal).getByRole('textbox'), 'orders-rg')
    await user.click(within(deleteModal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-replication-group')).toBe(true))
    expect(await screen.findByRole('heading', { name: 'Replication groups' })).toBeTruthy()
  })
})

describe('ElastiCache serverless caches', () => {
  it('lists serverless caches, modifies one and deletes it', async () => {
    const posts = []
    open(posts, '/elasticache/serverless?region=us-east-1')
    expect(await screen.findByRole('button', { name: 'serverless-one' })).toBeTruthy()
    expect(screen.getByText('8.1')).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'serverless-one' }))
    await screen.findByText('General information')
    expect(screen.getByText('sse-elasticache')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Modify' }))
    const modal = await dialog('Modify serverless cache')
    const description = within(modal).getByRole('textbox', { name: 'Description' })
    await user.clear(description)
    await user.type(description, 'Updated serverless')
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-serverless-cache')).toBe(true))
    expect(posts.find((post) => post.operation === 'modify-serverless-cache').params).toMatchObject({
      ServerlessCacheName: 'serverless-one',
      Description: 'Updated serverless',
    })

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    await openWith(user, 'Add tag')
    const tagModal = await dialog('Add tag')
    await user.type(within(tagModal).getByRole('textbox', { name: 'Tag key 1' }), 'env')
    await user.type(within(tagModal).getByRole('textbox', { name: 'Tag value 1' }), 'dev')
    await user.click(within(tagModal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'add-tags')).toBe(true))

    await openWith(user, 'Delete')
    const deleteModal = await dialog('Delete serverless-one?')
    await user.type(within(deleteModal).getByRole('textbox'), 'serverless-one')
    await user.click(within(deleteModal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-serverless-cache')).toBe(true))
    expect(await screen.findByRole('heading', { name: 'Serverless caches' })).toBeTruthy()
  })

  it('deletes a serverless cache from the list', async () => {
    const posts = []
    open(posts, '/elasticache/serverless?region=us-east-1')
    await screen.findByRole('button', { name: 'serverless-one' })
    const user = userEvent.setup()
    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const modal = await dialog('Delete serverless-one?')
    await user.type(within(modal).getByRole('textbox'), 'serverless-one')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-serverless-cache')).toBe(true))
  })
})

describe('ElastiCache subnet groups', () => {
  it('creates, modifies and deletes a subnet group', async () => {
    const posts = []
    open(posts, '/elasticache/subnet-groups?region=us-east-1')
    expect(await screen.findByText('app-subnets')).toBeTruthy()
    expect(screen.getByText('Application subnets')).toBeTruthy()
    const user = userEvent.setup()
    await openWith(user, 'Create subnet group')
    const createModal = await dialog('Create subnet group')
    const fill = (label, value) =>
      fireEvent.change(within(createModal).getByRole('textbox', { name: label }), {
        target: { value },
      })
    fill('Name', 'new-subnets')
    fill('Description', 'New subnets')
    await pickMany(user, createModal, 'Choose subnets', [
      /subnet-0123456789abcdef0/,
      /subnet-0123456789abcdef1/,
    ])
    await user.click(within(createModal).getByRole('button', { name: 'Create subnet group' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-subnet-group')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-subnet-group').params).toMatchObject({
      CacheSubnetGroupName: 'new-subnets',
      SubnetIds: 'subnet-0123456789abcdef0, subnet-0123456789abcdef1',
    })
    expect(await screen.findByText('new-subnets')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Modify' }))
    const modifyModal = await dialog('Modify subnet group')
    const description = within(modifyModal).getByRole('textbox', { name: 'Description' })
    fireEvent.change(description, { target: { value: 'Updated subnets' } })
    await user.click(within(modifyModal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-subnet-group')).toBe(true))

    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const deleteModal = await dialog('Delete app-subnets?')
    await user.click(within(deleteModal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-subnet-group')).toBe(true))
  })
})

describe('ElastiCache parameter groups', () => {
  it('lists them and creates one from the modal', async () => {
    const posts = []
    open(posts, '/elasticache/parameter-groups?region=us-east-1')
    expect(await screen.findByRole('button', { name: 'custom-pg' })).toBeTruthy()
    const user = userEvent.setup()
    await openWith(user, 'Create parameter group')
    const modal = await dialog('Create parameter group')
    await user.type(within(modal).getByRole('textbox', { name: 'Name' }), 'new-pg')
    await user.type(within(modal).getByRole('textbox', { name: 'Description' }), 'New parameter group')
    await user.click(within(modal).getByRole('button', { name: 'Create parameter group' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-parameter-group')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-parameter-group').params).toMatchObject({
      CacheParameterGroupName: 'new-pg',
      CacheParameterGroupFamily: 'redis7',
    })
    await screen.findByText('maxmemory-policy')
  })

  it('modifies parameters, resets them, manages tags and deletes a parameter group', async () => {
    const posts = []
    open(posts, '/elasticache/parameter-groups/custom-pg?region=us-east-1')
    expect(await screen.findByText('maxmemory-policy')).toBeTruthy()
    expect(screen.getByText('allkeys-lru')).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Modify parameters' }))
    const modal = await dialog('Modify parameters')
    const textarea = within(modal).getByRole('textbox', { name: /Parameters/ })
    fireEvent.change(textarea, { target: { value: 'maxmemory-policy=allkeys-lru, timeout=60' } })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-parameter-group')).toBe(true))
    expect(posts.find((post) => post.operation === 'modify-parameter-group').params).toMatchObject({
      CacheParameterGroupName: 'custom-pg',
      ParameterNameValues: 'maxmemory-policy=allkeys-lru, timeout=60',
    })
    expect(await screen.findByText('timeout')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Reset all parameters' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'reset-parameter-group')).toBe(true))
    expect(await screen.findByText('Parameter group reset to default values.')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    await openWith(user, 'Add tag')
    const tagModal = await dialog('Add tag')
    await user.type(within(tagModal).getByRole('textbox', { name: 'Tag key 1' }), 'team')
    await user.type(within(tagModal).getByRole('textbox', { name: 'Tag value 1' }), 'ops')
    await user.click(within(tagModal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'add-tags')).toBe(true))

    await openWith(user, 'Delete')
    const deleteModal = await dialog('Delete custom-pg?')
    await user.click(within(deleteModal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-parameter-group')).toBe(true))
    expect(await screen.findByRole('heading', { name: 'Parameter groups' })).toBeTruthy()
  })
})

describe('ElastiCache users and user groups', () => {
  it('creates, modifies and deletes a user', async () => {
    const posts = []
    open(posts, '/elasticache/users?region=us-east-1')
    expect((await screen.findAllByText('app-user')).length).toBeGreaterThan(0)
    const user = userEvent.setup()
    await openWith(user, 'Create user')
    const createModal = await dialog('Create user')
    await user.type(within(createModal).getByRole('textbox', { name: 'User ID' }), 'new-user')
    await user.type(within(createModal).getByRole('textbox', { name: 'Passwords' }), 'secret123')
    await user.click(within(createModal).getByRole('button', { name: 'Create user' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-user')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-user').params).toMatchObject({
      UserId: 'new-user',
      UserName: 'new-user',
      Engine: 'redis',
      AuthenticationMode: 'password',
      Passwords: 'secret123',
    })
    expect((await screen.findAllByText('new-user')).length).toBeGreaterThan(0)

    const userRadios = screen.getAllByRole('radio')
    fireEvent.click(userRadios[userRadios.length - 1])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Modify' }))
    const modifyModal = await dialog('Modify user')
    const access = within(modifyModal).getByRole('textbox', { name: 'Access string' })
    await user.clear(access)
    await user.type(access, 'on ~* +@read')
    await user.click(within(modifyModal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-user')).toBe(true))
    expect(posts.find((post) => post.operation === 'modify-user').params).toMatchObject({
      UserId: 'new-user',
      AccessString: 'on ~* +@read',
    })

    const deleteRadios = screen.getAllByRole('radio')
    fireEvent.click(deleteRadios[deleteRadios.length - 1])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const deleteModal = await dialog('Delete new-user?')
    await user.click(within(deleteModal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-user')).toBe(true))
  })

  it('creates, modifies and deletes a user group', async () => {
    const posts = []
    open(posts, '/elasticache/user-groups?region=us-east-1')
    expect(await screen.findByText('app-group')).toBeTruthy()
    const user = userEvent.setup()
    await openWith(user, 'Create user group')
    const createModal = await dialog('Create user group')
    await user.type(within(createModal).getByRole('textbox', { name: 'User group ID' }), 'new-group')
    const userIds = within(createModal).getByRole('textbox', { name: 'User IDs' })
    await user.clear(userIds)
    await user.type(userIds, 'default, app-user')
    await user.click(within(createModal).getByRole('button', { name: 'Create user group' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-user-group')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-user-group').params).toMatchObject({
      UserGroupId: 'new-group',
      Engine: 'redis',
      UserIds: 'default, app-user',
    })
    expect(await screen.findByText('new-group')).toBeTruthy()

    const groupRadios = screen.getAllByRole('radio')
    fireEvent.click(groupRadios[groupRadios.length - 1])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Modify' }))
    const modifyModal = await dialog('Modify user group')
    await user.type(within(modifyModal).getByRole('textbox', { name: 'User IDs to add' }), 'other-user')
    await user.type(within(modifyModal).getByRole('textbox', { name: 'User IDs to remove' }), 'app-user')
    await user.click(within(modifyModal).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-user-group')).toBe(true))
    expect(posts.find((post) => post.operation === 'modify-user-group').params).toMatchObject({
      UserGroupId: 'new-group',
      UserIdsToAdd: 'other-user',
      UserIdsToRemove: 'app-user',
    })

    const deleteGroupRadios = screen.getAllByRole('radio')
    fireEvent.click(deleteGroupRadios[deleteGroupRadios.length - 1])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const deleteModal = await dialog('Delete new-group?')
    await user.click(within(deleteModal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-user-group')).toBe(true))
  })
})

describe('ElastiCache snapshots and events', () => {
  it('lists snapshots, creates one and deletes one', async () => {
    const posts = []
    open(posts, '/elasticache/snapshots?region=us-east-1')
    expect(await screen.findByText('daily')).toBeTruthy()
    const user = userEvent.setup()
    await openWith(user, 'Create snapshot')
    const createModal = await dialog('Create snapshot')
    await user.type(within(createModal).getByRole('textbox', { name: 'Snapshot name' }), 'adhoc')
    await user.type(within(createModal).getByRole('combobox', { name: 'Cache cluster ID' }), 'analytics')
    await user.click(within(createModal).getByRole('button', { name: 'Create snapshot' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-snapshot')).toBe(true))
    expect(posts.find((post) => post.operation === 'create-snapshot').params).toMatchObject({
      SnapshotName: 'adhoc',
      CacheClusterId: 'analytics',
    })
    expect(await screen.findByText('adhoc')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete snapshot' }))
    const deleteModal = await dialog('Delete daily?')
    await user.click(within(deleteModal).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-snapshot')).toBe(true))
    expect(await screen.findByText('Snapshot daily deleted.')).toBeTruthy()
  })

  it('lists events and filters them by source', async () => {
    const posts = []
    open(posts, '/elasticache/events?region=us-east-1')
    expect(await screen.findByText('Cache cluster created')).toBeTruthy()
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Source identifier' }), 'analytics')
    await user.click(screen.getByRole('button', { name: 'Apply filter' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'describe-events' &&
            post.params.SourceIdentifier === 'analytics',
        ),
      ).toBe(true),
    )
    expect(await screen.findByText('Cache cluster created')).toBeTruthy()
  })
})
