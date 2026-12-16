// The DynamoDB pages: the table list, the create form, a table's tabs and its item paths.

import { describe, expect, it } from 'vitest'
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
  GlobalSecondaryIndexes: [
    {
      IndexName: 'by-value',
      KeySchema: [{ AttributeName: 'value', KeyType: 'HASH' }],
      Projection: { ProjectionType: 'ALL' },
    },
  ],
}

const ITEM = { id: { S: 'one' }, value: { S: 'kept' } }

const answer = (body) => ({ ok: true, status: 200, body: JSON.stringify(body), cli: '' })
const refused = (message) => ({
  ok: false,
  status: 400,
  body: JSON.stringify({ message }),
  error: message,
})

// One in-memory DynamoDB behind /api/exec, so the page's own calls decide what it shows.
const dynamo = (posts, { failDescribe = false } = {}) => {
  const state = { items: [{ ...ITEM }], tags: [{ Key: 'team', Value: 'platform' }] }

  return (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const params = sent.params || {}
    switch (sent.operation) {
      case 'describe-table':
        return failDescribe ? refused('ResourceNotFoundException') : answer({ Table: TABLE })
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
      default:
        return answer({})
    }
  }
}

const install = (posts, options) =>
  installFetch({
    '/api/browse': () => ({
      account: ACCOUNT,
      region: 'us-east-1',
      regions: ['us-east-1', 'us-west-2'],
      service: 'dynamodb',
      resources: [{ name: 'metrics', kind: 'table', region: 'us-east-1', detail: {} }],
    }),
    '/api/exec': dynamo(posts, options),
  })

const open = (posts, options) => {
  install(posts, options)
  renderAt(<App />, ['/dynamodb/tables/metrics?region=us-east-1'])
}

// Closed Cloudscape modals stay in the DOM, so a dialog is picked by the action it carries.
const dialogWith = (name) =>
  screen
    .getAllByRole('dialog')
    .find((dialog) => within(dialog).queryByRole('button', { name }))

describe('DynamoDB tables', () => {
  it('lists the tables and opens the create form', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/dynamodb/home?region=us-east-1'])

    expect(await screen.findByText('metrics')).toBeTruthy()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Create table' }))
    expect(await screen.findByRole('heading', { name: 'Create table' })).toBeTruthy()
  })

  it('copies the table ARN from the list and the table page', async () => {
    const copied = []
    const posts = []
    install(posts)
    renderAt(<App />, ['/dynamodb/home?region=us-east-1'])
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
    renderAt(<App />, ['/dynamodb/home?region=us-east-1'])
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
    expect(posts.find((post) => post.operation === 'delete-table')).toMatchObject({
      service: 'dynamodb',
      params: { TableName: 'metrics' },
    })
    expect(await screen.findByText('Table metrics deleted.')).toBeTruthy()
  })

  it('creates a table and opens it', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/dynamodb/create?region=us-east-1'])

    await user.type(screen.getByRole('textbox', { name: 'Table name' }), 'metrics')
    await user.click(screen.getByRole('button', { name: 'Create table' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-table')).toBe(true),
    )
    expect(await screen.findByText('ACTIVE')).toBeTruthy()
  })
})

describe('a DynamoDB table', () => {
  it('shows the table, its keys and its indexes', async () => {
    open([])
    const user = userEvent.setup()

    expect(await screen.findByText('ACTIVE')).toBeTruthy()
    expect(screen.getAllByText('On-demand').length).toBeGreaterThan(0)
    expect(screen.getByText('id (S)')).toBeTruthy()
    expect(screen.getAllByText(TABLE.TableArn).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('tab', { name: 'Indexes' }))
    expect(await screen.findByText('by-value')).toBeTruthy()
    expect(screen.getByText('value (S)')).toBeTruthy()
  })

  it('reads items by scan, query, get, put, update, batch and delete', async () => {
    const posts = []
    open(posts)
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

  it('saves TTL, recovery and tags', async () => {
    const posts = []
    open(posts)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('tab', { name: 'Settings' }))
    expect(await screen.findByText('Status: ENABLED · expires_at')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Save TTL' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'update-ttl')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Save recovery' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-pitr')).toBe(true),
    )

    expect(screen.getByText('team')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Manage tags' }))
    const tag = dialogWith('Add tag')
    await user.type(within(tag).getByRole('textbox', { name: 'Key' }), 'stage')
    await user.type(within(tag).getByRole('textbox', { name: 'Value' }), 'prod')
    await user.click(within(tag).getByRole('button', { name: 'Add tag' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'tag-resource')).toBe(true),
    )

    const [remove] = screen.getAllByRole('button', { name: 'Remove' })
    await user.click(remove)
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'untag-resource')).toBe(true),
    )
  })

  it('reports a table it cannot read', async () => {
    open([], { failDescribe: true })
    expect(await screen.findByText('Could not read this table')).toBeTruthy()
  })
})
