// The DynamoDB console: dashboard, tables, create, table tabs, Explore items, PartiQL,
// backups, exports, imports, settings and integrations.

import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'

const TABLE = {
  TableName: 'metrics',
  TableStatus: 'ACTIVE',
  BillingModeSummary: { BillingMode: 'PAY_PER_REQUEST' },
  KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
  AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
  ItemCount: 1,
  TableSizeBytes: 128,
  TableArn: `arn:aws:dynamodb:us-east-1:${ACCOUNT}:table/metrics`,
  CreationDateTime: '2026-01-01T00:00:00Z',
  TableClassSummary: { TableClass: 'STANDARD' },
  DeletionProtectionEnabled: false,
  OnDemandThroughput: { MaxReadRequestUnits: 5, MaxWriteRequestUnits: 5 },
  WarmThroughput: { ReadUnitsPerSecond: 10, WriteUnitsPerSecond: 5, Status: 'ACTIVE' },
  SSEDescription: {
    Status: 'ENABLED',
    SSEType: 'KMS',
    KMSMasterKeyArn: `arn:aws:kms:us-east-1:${ACCOUNT}:alias/aws/dynamodb`,
  },
  GlobalSecondaryIndexes: [
    {
      IndexName: 'by-value',
      KeySchema: [{ AttributeName: 'value', KeyType: 'HASH' }],
      Projection: { ProjectionType: 'ALL' },
      IndexStatus: 'ACTIVE',
      ItemCount: 0,
      IndexSizeBytes: 0,
    },
  ],
  VectorIndexes: [
    {
      IndexName: 'by-embedding',
      VectorAttribute: { AttributeName: 'embedding' },
      Dimensions: 3,
      DistanceFunction: 'COSINE',
      Projection: { ProjectionType: 'ALL' },
      IndexStatus: 'ACTIVE',
    },
  ],
}

const ITEM = { id: { S: 'one' }, value: { S: 'kept' } }

const answer = (body) => ({ ok: true, status: 200, body: JSON.stringify(body), cli: '' })
const refused = (message, type = 'ValidationException') => ({
  ok: false,
  status: 400,
  body: JSON.stringify({ __type: type, message }),
  error: message,
})

// One in-memory DynamoDB (and its neighbours) behind /api/exec, so the page's calls decide what it shows.
const dynamo = (posts, options = {}) => {
  const state = {
    items: [{ ...ITEM }],
    tags: [{ Key: 'team', Value: 'platform' }],
    table: { ...TABLE },
    backups: [],
    exports: [],
    imports: [],
    destinations: [],
    policy: null,
    revision: '',
    contributor: 'DISABLED',
    alarmList: options.alarms || [],
    scanCalls: 0,
  }

  return (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const params = sent.params || {}
    if (sent.service === 'monitoring') {
      switch (sent.operation) {
        case 'list-metrics':
          return answer({
            Metrics: options.noMetrics
              ? []
              : [
                  {
                    MetricName: 'ConsumedReadCapacityUnits',
                    Namespace: 'AWS/DynamoDB',
                    Dimensions: [{ Name: 'TableName', Value: 'metrics' }],
                  },
                ],
          })
        case 'describe-alarms':
          return answer({ MetricAlarms: state.alarmList })
        case 'get-metric-statistics':
          return answer({ Datapoints: [{ Sum: 4, Timestamp: '2026-01-01T00:00:00Z' }] })
        case 'get-metric-data':
          return answer({ MetricDataResults: [{ Id: 'm1', Values: [4] }] })
        default:
          return answer({})
      }
    }
    if (sent.service === 'elasticache') {
      if (options.noElastiCache) {
        return refused('unknown action describe-cache-clusters for elasticache')
      }
      return answer({
        CacheClusters: [
          {
            CacheClusterId: 'cache-1',
            Engine: 'redis',
            EngineVersion: '7.0',
            CacheClusterStatus: 'available',
            CacheNodes: [{ Endpoint: { Address: 'cache.local', Port: 6379 } }],
          },
        ],
      })
    }
    switch (sent.operation) {
      case 'list-tables':
        return answer({ TableNames: options.tables || ['metrics'] })
      case 'describe-table':
        if (options.failDescribe) return refused('ResourceNotFoundException', 'ResourceNotFoundException')
        return answer({ Table: state.table })
      case 'describe-ttl':
        return answer({
          TimeToLiveDescription: { TimeToLiveStatus: 'ENABLED', AttributeName: 'expires_at' },
        })
      case 'describe-pitr':
        return answer({
          ContinuousBackupsDescription: {
            PointInTimeRecoveryDescription: { PointInTimeRecoveryStatus: 'DISABLED' },
          },
        })
      case 'list-tags':
        return answer({ Tags: state.tags })
      case 'scan':
      case 'query':
        state.scanCalls += 1
        if (options.paginate && !params.ExclusiveStartKeyJson) {
          return answer({
            Count: 1,
            Items: [{ ...ITEM }],
            LastEvaluatedKey: { id: { S: 'one' } },
          })
        }
        if (options.paginate && params.ExclusiveStartKeyJson) {
          return answer({
            Count: 1,
            Items: [{ id: { S: 'two' }, value: { S: 'second' } }],
          })
        }
        return answer({ Count: state.items.length, Items: state.items })
      case 'get-item':
        return answer({ Item: ITEM })
      case 'put-item':
        state.items = [...state.items, JSON.parse(params.ItemJson)]
        return answer({})
      case 'update-item':
        state.items = [{ ...ITEM, value: { S: 'second' } }]
        return answer({})
      case 'batch-write-item':
        state.items = [...state.items, { id: { S: 'fresh' }, value: { S: 'kept' } }]
        return answer({ UnprocessedItems: {} })
      case 'batch-get-item':
        return answer({ Responses: { metrics: [ITEM] } })
      case 'transact-get-items':
        return answer({ Responses: [{ Item: ITEM }] })
      case 'transact-write-items':
        return answer({})
      case 'delete-item':
        state.items = []
        return answer({})
      case 'update-ttl':
      case 'update-pitr':
        return answer({})
      case 'tag-resource':
        state.tags = [...state.tags, { Key: 'stage', Value: 'prod' }]
        return answer({})
      case 'untag-resource':
        state.tags = []
        return answer({})
      case 'create-table':
        return answer({ TableDescription: { TableName: params.TableName } })
      case 'delete-table':
        return answer({ TableDescription: { TableName: params.TableName } })
      case 'update-table':
        if (params.DeletionProtection !== undefined) {
          state.table = { ...state.table, DeletionProtectionEnabled: params.DeletionProtection }
        }
        if (params.TableClass) {
          state.table = { ...state.table, TableClassSummary: { TableClass: params.TableClass } }
        }
        if (params.StreamEnabled !== undefined) {
          state.table = {
            ...state.table,
            StreamSpecification: params.StreamEnabled
              ? { StreamEnabled: true, StreamViewType: params.StreamViewType || 'NEW_AND_OLD_IMAGES' }
              : null,
            LatestStreamArn: params.StreamEnabled ? `arn:stream/${Date.now()}` : state.table.LatestStreamArn,
          }
        }
        if (params.GlobalSecondaryIndexUpdatesJson) {
          const updates = JSON.parse(params.GlobalSecondaryIndexUpdatesJson)
          if (updates.some((entry) => entry.Delete)) state.table = { ...state.table, GlobalSecondaryIndexes: [] }
          if (updates.some((entry) => entry.Create)) {
            state.table = {
              ...state.table,
              GlobalSecondaryIndexes: [
                { ...updates[0].Create, IndexStatus: 'ACTIVE', ItemCount: 0, IndexSizeBytes: 0 },
              ],
            }
          }
        }
        if (params.VectorIndexUpdatesJson) {
          const updates = JSON.parse(params.VectorIndexUpdatesJson)
          const current = state.table.VectorIndexes || []
          if (updates.some((entry) => entry.Delete)) {
            state.table = { ...state.table, VectorIndexes: [] }
          } else if (updates.some((entry) => entry.Create)) {
            state.table = {
              ...state.table,
              VectorIndexes: [
                ...current,
                { ...updates[0].Create, IndexStatus: 'ACTIVE' },
              ],
            }
          }
        }
        if (params.ReplicaUpdatesJson) {
          const updates = JSON.parse(params.ReplicaUpdatesJson)
          const replicas = state.table.Replicas || []
          if (updates[0].Create) {
            state.table = {
              ...state.table,
              Replicas: [...replicas, { RegionName: updates[0].Create.RegionName, ReplicaStatus: 'ACTIVE' }],
            }
          } else if (updates[0].Delete) {
            state.table = {
              ...state.table,
              Replicas: replicas.filter((replica) => replica.RegionName !== updates[0].Delete.RegionName),
            }
          }
        }
        return answer({ TableDescription: state.table })
      case 'list-backups':
        return answer({ BackupSummaries: state.backups })
      case 'create-backup': {
        const backup = {
          BackupArn: `arn:aws:dynamodb:us-east-1:${ACCOUNT}:table/metrics/backup/${state.backups.length + 1}`,
          BackupName: params.BackupName,
          TableName: params.TableName,
          BackupStatus: 'AVAILABLE',
          BackupCreationDateTime: '2026-01-02T00:00:00Z',
          BackupSizeBytes: 128,
          BackupType: 'USER',
        }
        state.backups = [...state.backups, backup]
        return answer({ BackupDetails: backup })
      }
      case 'describe-backup': {
        const backup = state.backups.find((row) => row.BackupArn === params.BackupArn) || state.backups[0]
        return answer({ BackupDescription: { BackupDetails: backup } })
      }
      case 'delete-backup':
        state.backups = state.backups.filter((row) => row.BackupArn !== params.BackupArn)
        return answer({ BackupDescription: { BackupDetails: { BackupStatus: 'DELETED' } } })
      case 'restore-table-from-backup':
      case 'restore-table-to-point-in-time':
        return answer({ TableDescription: { TableName: params.TargetTableName } })
      case 'list-exports':
        return answer({
          ExportSummaries: state.exports.map((row) => ({
            ExportArn: row.ExportArn,
            ExportStatus: row.ExportStatus,
            ExportType: row.ExportType,
          })),
        })
      case 'export-table-to-point-in-time': {
        const exported = {
          ExportArn: `arn:aws:dynamodb:us-east-1:${ACCOUNT}:table/metrics/export/${state.exports.length + 1}`,
          ExportStatus: 'IN_PROGRESS',
          ExportType: 'FULL_EXPORT',
          TableArn: state.table.TableArn,
          S3Bucket: params.S3Bucket,
          ExportFormat: params.ExportFormat,
          StartTime: '2026-01-02T00:00:00Z',
        }
        state.exports = [...state.exports, exported]
        return answer({ ExportDescription: exported })
      }
      case 'describe-export': {
        const exported = state.exports.find((row) => row.ExportArn === params.ExportArn) || state.exports[0] || {}
        return answer({ ExportDescription: exported })
      }
      case 'list-imports':
        return answer({ ImportSummaryList: state.imports })
      case 'import-table': {
        const imported = {
          ImportArn: `arn:aws:dynamodb:us-east-1:${ACCOUNT}:table/${params.TableName}/import/1`,
          ImportStatus: 'IN_PROGRESS',
          TableArn: `arn:aws:dynamodb:us-east-1:${ACCOUNT}:table/${params.TableName}`,
          InputFormat: params.InputFormat,
          StartTime: '2026-01-02T00:00:00Z',
        }
        state.imports = [...state.imports, imported]
        return answer({ ImportTableDescription: imported })
      }
      case 'describe-import':
        return answer({ ImportTableDescription: state.imports[0] || {} })
      case 'describe-endpoints':
        return answer({
          Endpoints: [{ Address: 'localhost:4566', CachePeriodInMinutes: 1440 }],
        })
      case 'describe-limits':
        return answer({
          AccountMaxReadCapacityUnits: 80000,
          AccountMaxWriteCapacityUnits: 80000,
          TableMaxReadCapacityUnits: 40000,
          TableMaxWriteCapacityUnits: 40000,
        })
      case 'describe-contributor-insights':
        return answer({
          TableName: 'metrics',
          ContributorInsightsStatus: state.contributor,
          ContributorInsightsRuleList: [],
        })
      case 'update-contributor-insights':
        state.contributor = params.Action === 'ENABLE' ? 'ENABLED' : 'DISABLED'
        return answer({ ContributorInsightsStatus: state.contributor })
      case 'list-contributor-insights':
        return answer({
          ContributorInsightsSummaries: [
            { TableName: 'metrics', ContributorInsightsStatus: state.contributor },
          ],
        })
      case 'get-resource-policy':
        return state.policy
          ? answer({ Policy: state.policy, RevisionId: state.revision })
          : refused('Resource-based policy not found', 'PolicyNotFoundException')
      case 'put-resource-policy':
        state.policy = params.Policy
        state.revision = 'rev-2'
        return answer({ RevisionId: state.revision })
      case 'delete-resource-policy':
        state.policy = null
        state.revision = ''
        return answer({ RevisionId: 'rev-3' })
      case 'describe-kinesis-streaming':
        return answer({ KinesisDataStreamDestinations: state.destinations })
      case 'enable-kinesis-streaming':
        state.destinations = [
          {
            StreamArn: params.StreamArn,
            DestinationStatus: 'ACTIVE',
            ApproximateCreationDateTimePrecision: params.Precision || 'MILLISECOND',
          },
        ]
        return answer({ DestinationStatus: 'ENABLING' })
      case 'update-kinesis-streaming':
        state.destinations = state.destinations.map((row) => ({
          ...row,
          ApproximateCreationDateTimePrecision: params.Precision,
        }))
        return answer({ DestinationStatus: 'UPDATING' })
      case 'disable-kinesis-streaming':
        state.destinations = state.destinations.map((row) => ({
          ...row,
          DestinationStatus: 'DISABLED',
        }))
        return answer({ DestinationStatus: 'DISABLING' })
      case 'execute-statement':
        return answer({ Items: state.items, Count: state.items.length })
      case 'batch-execute-statement':
        return answer({ Responses: [{ Item: ITEM }, { Error: { Code: 'ConditionalCheckFailed' } }] })
      case 'execute-transaction':
        return answer({ Responses: [] })
      case 'search-vectors':
        return answer({ SearchResults: [{ Item: ITEM, Score: 0.5 }] })
      default:
        return answer({})
    }
  }
}

const install = (posts, options = {}) => {
  installFetch({
    '/api/exec': dynamo(posts, options),
  })
}

const openTable = (posts, options = {}, route = '/dynamodb/tables/metrics?region=us-east-1') => {
  install(posts, options)
  renderAt(<App />, [route])
}

const dialogWith = (name) =>
  screen
    .getAllByRole('dialog')
    .find((dialog) => within(dialog).queryByRole('button', { name }))

const pick = async (user, container, placeholder, option) => {
  const trigger = within(container)
    .getAllByRole('button')
    .find((button) => button.textContent.trim() === placeholder)
  await user.click(trigger)
  await user.click(await screen.findByRole('option', { name: option }))
}

beforeEach(() => {
  localStorage.clear()
})

describe('DynamoDB dashboard and tables', () => {
  it('shows the dashboard summary, alarms, favourites and integrations link', async () => {
    const posts = []
    install(posts, {
      alarms: [{ AlarmName: 'high-reads', StateValue: 'OK', MetricName: 'ConsumedReadCapacityUnits' }],
    })
    renderAt(<App />, ['/dynamodb/home?region=us-east-1'])
    expect(await screen.findByText('Regional summary')).toBeTruthy()
    expect(screen.getByText('Table count')).toBeTruthy()
    expect(screen.getByText('Total table size')).toBeTruthy()
    expect(await screen.findByText('high-reads')).toBeTruthy()
    expect(screen.getByText('Favorite tables')).toBeTruthy()
    expect(screen.getByText('Caches and integrations')).toBeTruthy()
    expect(posts.some((post) => post.service === 'monitoring' && post.operation === 'describe-alarms')).toBe(true)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Open integrations' }))
    expect(await screen.findByRole('heading', { name: 'Integrations' })).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Open ElastiCache' })).toBeTruthy()
  })

  it('lists tables with columns, filter, favourites and actions', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/dynamodb/tables?region=us-east-1'])
    expect(await screen.findByText('metrics')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Capacity mode' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Deletion protection' })).toBeTruthy()
    expect(screen.getByPlaceholderText('Find tables')).toBeTruthy()
    expect(screen.getByLabelText('Find tables')).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Add metrics to favourites' }))
    expect(await screen.findByRole('button', { name: 'Remove metrics from favourites' })).toBeTruthy()
    expect(posts.some((post) => post.operation === 'create-table')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Create table' }))
    expect(await screen.findByRole('heading', { name: 'Create table' })).toBeTruthy()
  })

  it('copies the table ARN from the list and the table page', async () => {
    const copied = []
    const posts = []
    install(posts)
    renderAt(<App />, ['/dynamodb/tables?region=us-east-1'])
    await screen.findByText('metrics')
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (value) => (copied.push(value), Promise.resolve()) },
    })
    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Copy ARN' }))
    await waitFor(() => expect(copied).toContain(TABLE.TableArn))
    expect(await screen.findByText('Table ARN copied.')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'metrics' }))
    await screen.findByText('General information')
    await user.click(screen.getByRole('button', { name: 'Copy ARN' }))
    await waitFor(() => expect(copied.length).toBeGreaterThanOrEqual(2))
  })

  it('deletes the selected table after its name is typed', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/dynamodb/tables?region=us-east-1'])
    await screen.findByText('metrics')
    fireEvent.click(screen.getAllByRole('radio')[0])
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete table' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete metrics?' })
    await user.type(within(dialog).getByRole('textbox'), 'metrics')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-table')).toBe(true),
    )
    expect(await screen.findByText('Table metrics deleted.')).toBeTruthy()
  })

  it('reports a table it cannot read', async () => {
    openTable([], { failDescribe: true })
    expect(await screen.findByText('Could not read this table')).toBeTruthy()
  })
})

describe('creating a DynamoDB table', () => {
  it('creates a table with the basic keys and opens it', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/dynamodb/create?region=us-east-1'])
    await user.type(screen.getByRole('textbox', { name: 'Table name' }), 'metrics')
    await user.click(screen.getByRole('button', { name: 'Create table' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-table')).toBe(true),
    )
    expect(posts.find((post) => post.operation === 'create-table')).toMatchObject({
      params: { TableName: 'metrics', PartitionKey: 'id', PartitionKeyType: 'S' },
    })
    expect(await screen.findByText('ACTIVE')).toBeTruthy()
  })

  it('creates a table with customized settings, indexes, encryption, streams, policy and tags', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/dynamodb/create?region=us-east-1'])
    await user.type(screen.getByRole('textbox', { name: 'Table name' }), 'custom-table')
    await user.click(screen.getByRole('radio', { name: 'Customize settings' }))

    await user.click(screen.getByRole('radio', { name: 'Provisioned' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Read capacity units' }), {
      target: { value: '12' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Write capacity units' }), {
      target: { value: '8' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Warm read units per second' }), {
      target: { value: '100' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Warm write units per second' }), {
      target: { value: '50' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Deletion protection' }))
    await user.click(screen.getByRole('radio', { name: 'Customer managed key' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'KMS key ID' }), {
      target: { value: 'alias/custom' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'DynamoDB stream' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Resource-based policy JSON' }), {
      target: { value: '{"Version":"2012-10-17","Statement":[]}' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Tag key 1' }), {
      target: { value: 'team' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Tag value 1' }), {
      target: { value: 'ops' },
    })

    await user.click(screen.getByRole('button', { name: 'Create global index' }))
    let dialog = dialogWith('Create index')
    await user.type(within(dialog).getByRole('textbox', { name: 'Index name' }), 'by-value')
    await user.type(within(dialog).getByRole('textbox', { name: 'Partition key' }), 'value')
    await user.click(within(dialog).getByRole('button', { name: 'Create index' }))

    await user.click(screen.getByRole('button', { name: 'Create vector index' }))
    dialog = dialogWith('Create index')
    await user.type(within(dialog).getByRole('textbox', { name: 'Index name' }), 'by-embedding')
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Dimensions' }), {
      target: { value: '3' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create index' }))

    await user.click(screen.getByRole('button', { name: 'Create table' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-table')).toBe(true),
    )
    const sent = posts.find((post) => post.operation === 'create-table').params
    expect(sent).toMatchObject({
      TableName: 'custom-table',
      BillingMode: 'PROVISIONED',
      ReadCapacityUnits: '12',
      WriteCapacityUnits: '8',
      WarmReadUnitsPerSecond: '100',
      WarmWriteUnitsPerSecond: '50',
      DeletionProtection: true,
      SSEType: 'KMS',
      KMSMasterKeyId: 'alias/custom',
      StreamEnabled: true,
      StreamViewType: 'NEW_AND_OLD_IMAGES',
      ResourcePolicy: '{"Version":"2012-10-17","Statement":[]}',
      TagsJson: '{"team":"ops"}',
    })
    expect(JSON.parse(sent.GlobalSecondaryIndexesJson)[0].IndexName).toBe('by-value')
    expect(JSON.parse(sent.VectorIndexesJson)[0].IndexName).toBe('by-embedding')
    expect(JSON.parse(sent.AttributeDefinitionsJson)).toContainEqual({
      AttributeName: 'value',
      AttributeType: 'S',
    })
  })
})

describe('a DynamoDB table', () => {
  it('shows the table, its keys and its indexes', async () => {
    openTable([])
    const user = userEvent.setup()
    expect(await screen.findByText('ACTIVE')).toBeTruthy()
    expect(screen.getByText('id (S)')).toBeTruthy()
    expect(screen.getAllByText('On-demand').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('tab', { name: 'Indexes' }))
    expect(await screen.findByText('by-value')).toBeTruthy()
    expect(screen.getByText('by-embedding')).toBeTruthy()
  })

  it('edits table settings through update-table', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit table' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit table' })
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Deletion protection' }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Max read request units' }), {
      target: { value: '40' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-table')).toBe(true),
    )
    expect(posts.find((post) => post.operation === 'update-table').params).toMatchObject({
      TableName: 'metrics',
      DeletionProtection: true,
      OnDemandMaxRead: '40',
    })
    expect(await screen.findByText('Table settings saved.')).toBeTruthy()
  })

  it('creates and deletes secondary and vector indexes through update-table', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Indexes' }))
    await user.click(await screen.findByRole('button', { name: 'Create global index' }))
    const dialog = dialogWith('Create index')
    await user.type(within(dialog).getByRole('textbox', { name: 'Index name' }), 'by-stage')
    await user.type(within(dialog).getByRole('textbox', { name: 'Partition key' }), 'stage')
    await user.click(within(dialog).getByRole('button', { name: 'Create index' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-table' && post.params.GlobalSecondaryIndexUpdatesJson)).toBe(true),
    )
    const create = posts.find((post) => post.operation === 'update-table' && post.params.GlobalSecondaryIndexUpdatesJson)
    expect(JSON.parse(create.params.GlobalSecondaryIndexUpdatesJson)[0].Create.IndexName).toBe('by-stage')

    // Delete the GSI now that the mock has refreshed it away; the first row's Delete is the GSI.
    const [deleteSecondary] = await screen.findAllByRole('button', { name: 'Delete' })
    await user.click(deleteSecondary)
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'update-table' &&
            post.params.GlobalSecondaryIndexUpdatesJson &&
            JSON.parse(post.params.GlobalSecondaryIndexUpdatesJson)[0].Delete,
        ),
      ).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Create vector index' }))
    const vectorDialog = dialogWith('Create index')
    await user.type(within(vectorDialog).getByRole('textbox', { name: 'Index name' }), 'by-text')
    await user.click(within(vectorDialog).getByRole('button', { name: 'Create index' }))
    await waitFor(() =>
      expect(posts.some((post) => post.params.VectorIndexUpdatesJson)).toBe(true),
    )
  })

  it('reads items by scan, query, get, put, update, batch and delete', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Explore items' }))
    expect(await screen.findByText('kept')).toBeTruthy()

    await user.click(screen.getByRole('radio', { name: 'Query' }))
    await user.type(screen.getByRole('textbox', { name: 'id' }), 'one')
    await user.click(screen.getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'query')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Get item' }))
    expect(await screen.findByText(/"S": "kept"/)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Create item' }))
    const put = dialogWith('Create')
    fireEvent.change(within(put).getByRole('textbox', { name: 'Item (JSON object)' }), {
      target: { value: '{"id": "two"}' },
    })
    await user.click(within(put).getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-item')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Update item' }))
    const update = dialogWith('Update')
    fireEvent.change(
      within(update).getByRole('textbox', { name: 'Attributes to set (JSON object)' }),
      { target: { value: '{"value": "second"}' } },
    )
    await user.click(within(update).getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'update-item')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Batch write' }))
    const batch = dialogWith('Write batch')
    await user.click(within(batch).getByRole('button', { name: 'Write batch' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'batch-write-item')).toBe(true),
    )

    const [deleteItem] = screen.getAllByRole('button', { name: 'Delete' })
    await user.click(deleteItem)
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-item')).toBe(true))
  })

  it('batch gets, transacts and pages through items with index and filter inputs', async () => {
    const posts = []
    openTable(posts, { paginate: true })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Explore items' }))
    expect(await screen.findByText('kept')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Retrieve next page' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Retrieve next page' }))
    await waitFor(() => expect(posts.some((post) => post.params.ExclusiveStartKeyJson)).toBe(true))
    expect(await screen.findByText('second')).toBeTruthy()

    fireEvent.change(screen.getByRole('textbox', { name: 'Filter expression' }), {
      target: { value: 'value = :v' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Limit' }), { target: { value: '5' } })
    await user.click(screen.getByRole('button', { name: 'Run' }))
    await waitFor(() =>
      expect(
        posts.some((post) => post.operation === 'scan' && post.params.FilterExpression === 'value = :v'),
      ).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Batch get' }))
    const batchDialog = dialogWith('Get items')
    await user.click(within(batchDialog).getByRole('button', { name: 'Get items' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'batch-get-item')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Transact get' }))
    const getDialog = dialogWith('Run transaction')
    await user.click(within(getDialog).getByRole('button', { name: 'Run transaction' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'transact-get-items')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Transact write' }))
    const writeDialog = dialogWith('Run transaction')
    await user.click(within(writeDialog).getByRole('button', { name: 'Run transaction' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'transact-write-items')).toBe(true))
  })

  it('searches vectors from Explore items', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Explore items' }))
    await user.click(screen.getByRole('radio', { name: 'Vector search' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Search vector (JSON)' }), {
      target: { value: '[1, 0, 0]' },
    })
    await user.click(screen.getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'search-vectors')).toBe(true))
    expect(await screen.findByText('Search results')).toBeTruthy()
  })

  it('saves TTL, recovery and tags', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    expect(await screen.findByText('Status: ENABLED · expires_at')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save TTL' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'update-ttl')).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Save recovery' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'update-pitr')).toBe(true))
    expect(screen.getByText('team')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Manage tags' }))
    const tag = dialogWith('Add tag')
    await user.type(within(tag).getByRole('textbox', { name: 'Tag key 1' }), 'stage')
    await user.type(within(tag).getByRole('textbox', { name: 'Tag value 1' }), 'prod')
    await user.click(within(tag).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'tag-resource')).toBe(true))
    const [remove] = screen.getAllByRole('button', { name: 'Remove' })
    await user.click(remove)
    await waitFor(() => expect(posts.some((post) => post.operation === 'untag-resource')).toBe(true))
  })

  it('monitors metrics, alarms and contributor insights', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Monitor' }))
    expect(await screen.findByText('ConsumedReadCapacityUnits')).toBeTruthy()
    expect(await screen.findByText('No custom alarms.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Load metric data' }))
    await waitFor(() =>
      expect(posts.some((post) => post.service === 'monitoring' && post.operation === 'get-metric-statistics')).toBe(true),
    )
    expect(posts.some((post) => post.service === 'monitoring' && post.operation === 'get-metric-data')).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Enable Contributor Insights' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'update-contributor-insights')).toBe(true))
    expect((await screen.findAllByText('ENABLED')).length).toBeGreaterThan(0)
  })

  it('adds and deletes global table replicas', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Global tables' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Replica region' }), {
      target: { value: 'us-west-2' },
    })
    await user.click(screen.getByRole('button', { name: 'Add replica' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-table' && post.params.ReplicaUpdatesJson)).toBe(true),
    )
    expect(JSON.parse(posts.find((post) => post.params.ReplicaUpdatesJson).params.ReplicaUpdatesJson)[0].Create.RegionName).toBe('us-west-2')
    await user.click(await screen.findByRole('button', { name: 'Delete replica us-west-2' }))
    await waitFor(() =>
      expect(
        posts.some((post) => {
          if (!post.params.ReplicaUpdatesJson) return false
          return Boolean(JSON.parse(post.params.ReplicaUpdatesJson)[0].Delete)
        }),
      ).toBe(true),
    )
  })

  it('creates, describes, restores and deletes backups from the table tab', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Backups' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Backup name' }), {
      target: { value: 'nightly' },
    })
    await user.click(screen.getByRole('button', { name: 'Create backup' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-backup')).toBe(true))
    expect(await screen.findByText('nightly')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Details' }))
    expect(await screen.findByRole('dialog', { name: 'Backup details' })).toBeTruthy()
    await user.click(within(screen.getByRole('dialog', { name: 'Backup details' })).getByRole('button', { name: 'Close' }))

    await user.click(screen.getByRole('button', { name: 'Restore' }))
    const restoreDialog = await screen.findByRole('dialog', { name: 'Restore table' })
    await user.type(within(restoreDialog).getByRole('textbox', { name: 'Target table name' }), 'restored')
    await user.click(within(restoreDialog).getByRole('button', { name: 'Restore table' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'restore-table-from-backup')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const deleteDialog = await screen.findByRole('dialog', { name: 'Delete backup?' })
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete backup' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-backup')).toBe(true))

    fireEvent.change(screen.getByRole('textbox', { name: 'Point-in-time target table name' }), {
      target: { value: 'pitr-restored' },
    })
    await user.click(screen.getByRole('button', { name: 'Restore to point in time' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'restore-table-to-point-in-time')).toBe(true),
    )
    fireEvent.click(screen.getByRole('switch', { name: /restorable time/i }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Point-in-time target table name' }), {
      target: { value: 'pitr-at-time' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Restore date and time' }), {
      target: { value: '2026-01-01T00:00:00Z' },
    })
    await user.click(screen.getByRole('button', { name: 'Restore to point in time' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'restore-table-to-point-in-time' &&
            post.params.RestoreDateTime === '2026-01-01T00:00:00Z',
        ),
      ).toBe(true),
    )
  })

  it('exports to S3, manages streams and Kinesis destinations from the table tab', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Exports and streams' }))
    await pick(user, document.body, 'Choose a bucket (e.g. my-export-bucket)', 'logs-bucket')
    fireEvent.change(screen.getByRole('textbox', { name: 'S3 prefix' }), {
      target: { value: 'exports/' },
    })
    await user.click(screen.getByRole('button', { name: 'Export to S3' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'export-table-to-point-in-time')).toBe(true))
    expect(await screen.findByText(/Export ARN/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Details' }))
    expect(await screen.findByRole('dialog', { name: 'Export details' })).toBeTruthy()
    await user.click(within(screen.getByRole('dialog', { name: 'Export details' })).getByRole('button', { name: 'Close' }))

    await user.click(screen.getByRole('button', { name: 'Enable stream' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'update-table' && post.params.StreamEnabled === true)).toBe(true))
    await user.click(await screen.findByRole('button', { name: 'Disable stream' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'update-table' && post.params.StreamEnabled === false)).toBe(true))

    fireEvent.change(screen.getByRole('textbox', { name: 'Kinesis stream ARN' }), {
      target: { value: 'arn:aws:kinesis:us-east-1:111111111111:stream/events' },
    })
    await user.click(screen.getByRole('button', { name: 'Enable destination' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'enable-kinesis-streaming')).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Update destination' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'update-kinesis-streaming')).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Disable destination' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'disable-kinesis-streaming')).toBe(true))
  })

  it('reads, saves and deletes the resource-based policy on the Permissions tab', async () => {
    const posts = []
    openTable(posts)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Permissions' }))
    expect(await screen.findByRole('textbox', { name: 'Resource-based policy' })).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Resource-based policy' }), {
      target: { value: '{"Version":"2012-10-17","Statement":[]}' },
    })
    await user.click(screen.getByRole('button', { name: 'Save policy' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-resource-policy')).toBe(true))
    expect(await screen.findByText('Resource-based policy saved.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Delete policy' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-resource-policy')).toBe(true))
  })
})

describe('the DynamoDB service pages', () => {
  it('explores a table from the top-level Explore items page', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/dynamodb/explore?region=us-east-1&table=metrics'])
    expect(await screen.findByText('kept')).toBeTruthy()
    expect(screen.getByText('Scan, query or search items')).toBeTruthy()
  })

  it('runs PartiQL statements, batches and transactions', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/dynamodb/partiql?region=us-east-1'])
    await user.click(await screen.findByRole('button', { name: 'metrics' }))
    await user.click(screen.getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'execute-statement')).toBe(true))
    expect(posts.find((post) => post.operation === 'execute-statement').params.Statement).toContain('metrics')

    await user.click(screen.getByRole('button', { name: 'Run batch' }))
    const batchDialog = await screen.findByRole('dialog', { name: 'Batch PartiQL' })
    await user.click(within(batchDialog).getByRole('button', { name: 'Execute batch' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'batch-execute-statement')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Run transaction' }))
    const txnDialog = await screen.findByRole('dialog', { name: 'PartiQL transaction' })
    await user.click(within(txnDialog).getByRole('button', { name: 'Execute transaction' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'execute-transaction')).toBe(true))
  })

  it('creates, describes, restores and deletes backups on the Backups page', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/dynamodb/backups?region=us-east-1'])
    await user.click(await screen.findByRole('button', { name: 'Create backup' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create backup' })
    await pick(user, dialog, 'Choose a table', 'metrics')
    await user.type(within(dialog).getByRole('textbox', { name: 'Backup name' }), 'nightly')
    await user.click(within(dialog).getByRole('button', { name: 'Create backup' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-backup')).toBe(true))
    expect(await screen.findByText('nightly')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Details' }))
    expect(await screen.findByRole('dialog', { name: 'Backup details' })).toBeTruthy()
    await user.click(within(screen.getByRole('dialog', { name: 'Backup details' })).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Restore' }))
    const restoreDialog = await screen.findByRole('dialog', { name: 'Restore table' })
    await user.type(within(restoreDialog).getByRole('textbox', { name: 'Target table name' }), 'restored')
    await user.click(within(restoreDialog).getByRole('button', { name: 'Restore table' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'restore-table-from-backup')).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const deleteDialog = await screen.findByRole('dialog', { name: 'Delete backup?' })
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete backup' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-backup')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Restore to point in time' }))
    const pitrDialog = await screen.findByRole('dialog', { name: 'Restore to point in time' })
    await pick(user, pitrDialog, 'Choose a table', 'metrics')
    await user.type(within(pitrDialog).getByRole('textbox', { name: 'Target table name' }), 'pitr')
    await user.click(within(pitrDialog).getByRole('button', { name: 'Restore to point in time' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'restore-table-to-point-in-time')).toBe(true))
  })

  it('exports a table and shows export details on the Exports to S3 page', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/dynamodb/exports?region=us-east-1'])
    await user.click(await screen.findByRole('button', { name: 'Export to S3' }))
    const dialog = await screen.findByRole('dialog', { name: 'Export to S3' })
    await pick(user, dialog, 'Choose a table', 'metrics')
    await pick(user, dialog, 'Choose a bucket (e.g. my-export-bucket)', 'logs-bucket')
    await user.click(within(dialog).getByRole('button', { name: 'Export to S3' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'export-table-to-point-in-time')).toBe(true))
    expect(await screen.findByText('logs-bucket')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'View details' }))
    expect(await screen.findByRole('dialog', { name: 'Export details' })).toBeTruthy()
  })

  it('imports a table and shows import details on the Imports from S3 page', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/dynamodb/imports?region=us-east-1'])
    await user.click(await screen.findByRole('button', { name: 'Import from S3' }))
    const dialog = await screen.findByRole('dialog', { name: 'Import from S3' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Table name' }), 'imported-table')
    await pick(user, dialog, 'Choose a bucket (e.g. my-import-bucket)', 'logs-bucket')
    await user.click(within(dialog).getByRole('button', { name: 'Import from S3' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'import-table')).toBe(true))
    expect(await screen.findByText('imported-table')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'View details' }))
    expect(await screen.findByRole('dialog', { name: 'Import details' })).toBeTruthy()
  })

  it('shows endpoints, limits and contributor insights on the Settings page', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/dynamodb/settings?region=us-east-1'])
    expect(await screen.findByText('localhost:4566')).toBeTruthy()
    expect((await screen.findAllByText('80000')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('40000')).length).toBeGreaterThan(0)
    expect(posts.some((post) => post.operation === 'describe-endpoints')).toBe(true)
    expect(posts.some((post) => post.operation === 'describe-limits')).toBe(true)
  })

  it('lists ElastiCache clusters on the Integrations page with a graceful empty state', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/dynamodb/integrations?region=us-east-1'])
    expect(await screen.findByText('cache-1')).toBeTruthy()
    expect(screen.getByText('cache.local:6379')).toBeTruthy()
    expect(screen.getByText(/Zero-ETL/)).toBeTruthy()
  })

  it('shows the honest integration notice when ElastiCache actions are unavailable', async () => {
    install([], { noElastiCache: true })
    renderAt(<App />, ['/dynamodb/integrations?region=us-east-1'])
    expect(
      (await screen.findAllByText(/ElastiCache console actions are not available/i)).length,
    ).toBeGreaterThan(0)
  })
})
