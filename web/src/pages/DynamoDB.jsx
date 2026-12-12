// Amazon DynamoDB, laid out as its console is: tables, a create form, and a table's own tabs.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import Toggle from '@cloudscape-design/components/toggle'

import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

const KEY_TYPES = [
  { label: 'String (S)', value: 'S' },
  { label: 'Number (N)', value: 'N' },
  { label: 'Binary (B)', value: 'B' },
]

function useFlash() {
  const [flash, setFlash] = useState([])
  const add = useCallback((type, content) => {
    const id = `flash-${Date.now()}-${Math.random().toString(16).slice(2)}`
    setFlash([
      {
        id,
        type,
        content,
        dismissible: true,
        onDismiss: () => setFlash((all) => all.filter((item) => item.id !== id)),
      },
    ])
  }, [])
  return [flash, add]
}

// A stored attribute as the page prints it.
function plain(value) {
  if (!value || typeof value !== 'object') return value ?? ''
  if ('S' in value) return value.S
  if ('N' in value) return Number(value.N)
  if ('BOOL' in value) return value.BOOL
  if ('NULL' in value) return null
  if ('SS' in value) return value.SS.join(', ')
  if ('NS' in value) return value.NS.join(', ')
  if ('L' in value) return `[${value.L.length} items]`
  if ('M' in value) return '{map}'
  return JSON.stringify(value)
}

const show = (value) => (value === null ? 'null' : String(value ?? ''))

const answerBody = (answer) => {
  try {
    return JSON.parse(answer?.body || '{}')
  } catch {
    return {}
  }
}

const keySchema = (table) => table?.KeySchema || []

const keyNames = (table) => keySchema(table).map((entry) => entry.AttributeName)

const failed = (answer, what) => `Could not ${what}: ${answer?.error || `HTTP ${answer?.status}`}.`

export function DynamoDBTables() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await api.browse(account, region, 'dynamodb')
      setRows(answer.resources || [])
      setError('')
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  return (
    <Shell
      breadcrumbs={[
        { text: 'DynamoDB', href: `/dynamodb/home?region=${region}` },
        { text: 'Tables' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Tables in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => navigate('/dynamodb/create')}>
                  Create table
                </Button>
              </SpaceBetween>
            }
          >
            Tables
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert type="error" header="Could not read this service">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="dynamodb-tables"
            items={rows}
            paginated
            itemNoun="tables"
            preferencesTitle="Table preferences"
            filterPlaceholder="Find a table by name"
            loading={loading}
            loadingText="Reading tables"
            trackBy={(item) => item.name}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Table name',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/dynamodb/tables/${encodeURIComponent(item.name)}?region=${
                          item.region || region
                        }`,
                      )
                    }
                  >
                    {item.name}
                  </Button>
                ),
                sortingField: 'name',
              },
              {
                id: 'region',
                header: 'Region',
                cell: (item) => item.region || region,
                sortingField: 'region',
                width: 220,
              },
            ]}
            header={<Header counter={`(${rows.length})`}>Tables</Header>}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">Nothing in this account yet.</Box>
                  <Button iconName="refresh" onClick={load}>
                    Refresh
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function DynamoDBCreate() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [partitionKey, setPartitionKey] = useState('id')
  const [partitionType, setPartitionType] = useState(KEY_TYPES[0])
  const [sortKey, setSortKey] = useState('')
  const [sortType, setSortType] = useState(KEY_TYPES[0])

  const create = async () => {
    setBusy(true)
    try {
      const answer = await api.exec(
        {
          account,
          region,
          service: 'dynamodb',
          operation: 'create-table',
          params: {
            TableName: name.trim(),
            PartitionKey: partitionKey.trim(),
            PartitionKeyType: partitionType.value,
            SortKey: sortKey.trim(),
            SortKeyType: sortType.value,
          },
        },
        { keepErrors: true },
      )
      if (answer.ok) {
        navigate(`/dynamodb/tables/${encodeURIComponent(name.trim())}?region=${region}`, {
          state: { created: name.trim() },
        })
      } else {
        addFlash('error', failed(answer, 'create the table'))
      }
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'DynamoDB', href: `/dynamodb/home?region=${region}` },
        { text: 'Tables', href: `/dynamodb/home?region=${region}` },
        { text: 'Create table' },
      ]}
    >
      <ContentLayout header={<Header variant="h1">Create table</Header>}>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  variant="link"
                  onClick={() => navigate(`/dynamodb/home?region=${region}`)}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!name.trim() || !partitionKey.trim()}
                  onClick={create}
                >
                  Create table
                </Button>
              </SpaceBetween>
            }
          >
            <Container header={<Header variant="h2">Table details</Header>}>
              <SpaceBetween size="m">
                <FormField label="Table name" constraintText="Required">
                  <Input
                    value={name}
                    onChange={({ detail }) => setName(detail.value)}
                    placeholder="metrics"
                  />
                </FormField>
                <ColumnLayout columns={2}>
                  <FormField
                    label="Partition key"
                    constraintText="The hash key every item carries"
                  >
                    <Input
                      value={partitionKey}
                      onChange={({ detail }) => setPartitionKey(detail.value)}
                    />
                  </FormField>
                  <FormField label="Partition key type">
                    <Select
                      selectedOption={partitionType}
                      onChange={({ detail }) => setPartitionType(detail.selectedOption)}
                      options={KEY_TYPES}
                    />
                  </FormField>
                </ColumnLayout>
                <ColumnLayout columns={2}>
                  <FormField
                    label="Sort key"
                    constraintText="Optional: the range key inside a partition"
                  >
                    <Input
                      value={sortKey}
                      onChange={({ detail }) => setSortKey(detail.value)}
                    />
                  </FormField>
                  <FormField label="Sort key type">
                    <Select
                      selectedOption={sortType}
                      onChange={({ detail }) => setSortType(detail.selectedOption)}
                      options={KEY_TYPES}
                    />
                  </FormField>
                </ColumnLayout>
                <Box color="text-body-secondary">
                  Billing mode is pay-per-request, the only mode this emulator offers.
                </Box>
              </SpaceBetween>
            </Container>
          </Form>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function DynamoDBTable() {
  const { name } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const { account, region: sessionRegion } = useSession()
  const region = searchParams.get('region') || sessionRegion
  const [tab, setTab] = useState('overview')
  const [flash, addFlash] = useFlash()
  const [loading, setLoading] = useState(true)
  const [table, setTable] = useState(null)
  const [ttl, setTtl] = useState(null)
  const [pitr, setPitr] = useState(null)
  const [tags, setTags] = useState([])
  const [error, setError] = useState('')

  const exec = useCallback(
    (operation, params = {}) =>
      api.exec(
        { account, region, service: 'dynamodb', operation, params: { TableName: name, ...params } },
        { keepErrors: true },
      ),
    [account, region, name],
  )

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [described, live, recovery, tagged] = await Promise.all([
        exec('describe-table'),
        exec('describe-ttl'),
        exec('describe-pitr'),
        exec('list-tags'),
      ])
      if (!described.ok) {
        setError(described.error || `HTTP ${described.status}`)
        setTable(null)
      } else {
        setTable(answerBody(described).Table || null)
        setTtl(answerBody(live).TimeToLiveDescription || null)
        setPitr(
          answerBody(recovery).ContinuousBackupsDescription?.PointInTimeRecoveryDescription ||
            null,
        )
        setTags(answerBody(tagged).Tags || [])
        setError('')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, exec])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const created = location.state?.created
    if (!created) return
    addFlash('success', `Table ${created} created.`)
    navigate(`/dynamodb/tables/${encodeURIComponent(name)}?region=${region}`, {
      replace: true,
      state: null,
    })
    // Mount only: the flash belongs to the navigation that brought us here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const header = (
    <Header
      variant="h1"
      description={<span className="mono">{table?.TableArn || name}</span>}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
          <Button onClick={() => navigate(`/dynamodb/home?region=${region}`)}>
            Back to tables
          </Button>
        </SpaceBetween>
      }
    >
      {name}
    </Header>
  )

  if (error) {
    return (
      <Shell
        breadcrumbs={[
          { text: 'DynamoDB', href: `/dynamodb/home?region=${region}` },
          { text: 'Tables', href: `/dynamodb/home?region=${region}` },
          { text: name },
        ]}
      >
        <ContentLayout header={header}>
          <Alert type="error" header="Could not read this table">
            {error}
          </Alert>
        </ContentLayout>
      </Shell>
    )
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'DynamoDB', href: `/dynamodb/home?region=${region}` },
        { text: 'Tables', href: `/dynamodb/home?region=${region}` },
        { text: name },
      ]}
    >
      <ContentLayout header={header}>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'overview',
                label: 'Overview',
                content: <Overview table={table} loading={loading} />,
              },
              {
                id: 'items',
                label: 'Explore items',
                content: (
                  <Items
                    table={table}
                    exec={exec}
                    addFlash={addFlash}
                    loading={loading}
                  />
                ),
              },
              {
                id: 'settings',
                label: 'Settings',
                content: (
                  <Settings
                    table={table}
                    ttl={ttl}
                    pitr={pitr}
                    tags={tags}
                    exec={exec}
                    addFlash={addFlash}
                    reload={load}
                  />
                ),
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

function Overview({ table, loading }) {
  if (!table) {
    return <Container>{loading ? 'Reading the table…' : 'No table to describe.'}</Container>
  }
  const indexes = [...(table.GlobalSecondaryIndexes || []), ...(table.LocalSecondaryIndexes || [])]
  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Table details</Header>}>
        <ColumnLayout columns={3} variant="text-grid">
          <div>
            <Box variant="awsui-key-label">Status</Box>
            <StatusIndicator type={table.TableStatus === 'ACTIVE' ? 'success' : 'in-progress'}>
              {table.TableStatus}
            </StatusIndicator>
          </div>
          <div>
            <Box variant="awsui-key-label">Billing mode</Box>
            <Box>{table.BillingModeSummary?.BillingMode || 'PROVISIONED'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Items</Box>
            <Box>{table.ItemCount ?? 0}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Table size</Box>
            <Box>{table.TableSizeBytes ?? 0} bytes</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Created</Box>
            <Box>{table.CreationDateTime || '\u2014'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Stream</Box>
            <Box>{table.LatestStreamArn || 'None'}</Box>
          </div>
        </ColumnLayout>
      </Container>

      <Container header={<Header variant="h2">Keys</Header>}>
        <SpaceBetween size="xs">
          {keySchema(table).map((key) => {
            const type =
              table.AttributeDefinitions?.find(
                (entry) => entry.AttributeName === key.AttributeName,
              )?.AttributeType || ''
            return (
              <Box key={key.AttributeName}>
                <span className="mono">{key.AttributeName}</span>{' '}
                <Box variant="span" color="text-body-secondary">
                  {key.KeyType === 'HASH' ? 'partition key' : 'sort key'} · {type}
                </Box>
              </Box>
            )
          })}
        </SpaceBetween>
      </Container>

      <Container header={<Header variant="h2">Indexes</Header>}>
        {indexes.length ? (
          <SpaceBetween size="xs">
            {indexes.map((index) => (
              <Box key={index.IndexName}>
                <span className="mono">{index.IndexName}</span>{' '}
                <Box variant="span" color="text-body-secondary">
                  {(index.Projection?.ProjectionType || 'ALL') + ' · '}
                  {index.KeySchema.map(
                    (key) => `${key.AttributeName} (${key.KeyType === 'HASH' ? 'HASH' : 'RANGE'})`,
                  ).join(', ')}
                </Box>
              </Box>
            ))}
          </SpaceBetween>
        ) : (
          <Box color="text-body-secondary">No secondary indexes.</Box>
        )}
      </Container>
    </SpaceBetween>
  )
}

function Items({ table, exec, addFlash, loading }) {
  const [items, setItems] = useState([])
  const [reading, setReading] = useState(true)
  const [limit, setLimit] = useState('25')
  const [keyJson, setKeyJson] = useState('')
  const [found, setFound] = useState('')
  const [putting, setPutting] = useState(false)
  const [itemJson, setItemJson] = useState('{\n  \n}')
  const [updating, setUpdating] = useState(false)
  const [updateKey, setUpdateKey] = useState('')
  const [updateAttrs, setUpdateAttrs] = useState('{\n  \n}')
  const [batching, setBatching] = useState(false)
  const [batchItems, setBatchItems] = useState('[]')
  const [batchDeletes, setBatchDeletes] = useState('[]')
  const [busy, setBusy] = useState(false)

  const keys = keyNames(table)

  const read = useCallback(async () => {
    if (!table) return
    setReading(true)
    try {
      const answer = await exec('scan', limit ? { Limit: limit } : {})
      if (answer.ok) {
        setItems(answerBody(answer).Items || [])
      } else {
        addFlash('error', failed(answer, 'scan the table'))
      }
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setReading(false)
    }
  }, [table, exec, limit, addFlash])

  useEffect(() => {
    read()
  }, [read])

  const query = async () => {
    setBusy(true)
    try {
      const answer = await exec('query', { KeyJson: keyJson })
      if (answer.ok) {
        const body = answerBody(answer)
        setItems(body.Items || [])
        addFlash('success', `Query returned ${body.Count ?? 0} items.`)
      } else {
        addFlash('error', failed(answer, 'query the table'))
      }
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  const get = async () => {
    setBusy(true)
    try {
      const answer = await exec('get-item', { KeyJson: keyJson })
      if (answer.ok) {
        const item = answerBody(answer).Item
        setFound(item ? JSON.stringify(item, null, 2) : 'No item with that key.')
      } else {
        addFlash('error', failed(answer, 'read the item'))
      }
    } finally {
      setBusy(false)
    }
  }

  const put = async () => {
    setBusy(true)
    try {
      const answer = await exec('put-item', { ItemJson: itemJson })
      if (answer.ok) {
        addFlash('success', 'Item written.')
        setPutting(false)
        read()
      } else {
        addFlash('error', failed(answer, 'write the item'))
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async (item) => {
    const key = Object.fromEntries(keys.map((entry) => [entry, plain(item[entry])]))
    setBusy(true)
    try {
      const answer = await exec('delete-item', { KeyJson: JSON.stringify(key) })
      if (answer.ok) {
        addFlash('success', 'Item deleted.')
        read()
      } else {
        addFlash('error', failed(answer, 'delete the item'))
      }
    } finally {
      setBusy(false)
    }
  }

  const update = async () => {
    setBusy(true)
    try {
      const answer = await exec('update-item', {
        KeyJson: updateKey,
        AttributesJson: updateAttrs,
      })
      if (answer.ok) {
        addFlash('success', 'Item updated.')
        setUpdating(false)
        read()
      } else {
        addFlash('error', failed(answer, 'update the item'))
      }
    } finally {
      setBusy(false)
    }
  }

  const batch = async () => {
    setBusy(true)
    try {
      const answer = await exec('batch-write-item', {
        ItemsJson: batchItems,
        DeleteKeysJson: batchDeletes,
      })
      if (answer.ok) {
        addFlash('success', 'Batch written.')
        setBatching(false)
        read()
      } else {
        addFlash('error', failed(answer, 'write the batch'))
      }
    } finally {
      setBusy(false)
    }
  }

  const columns = useMemo(
    () => [
      {
        id: 'key',
        header: keys.join(' + '),
        cell: (item) => (
          <span className="mono">
            {keys.map((entry) => show(plain(item[entry]))).join(' \u00b7 ')}
          </span>
        ),
        sortingValue: (item) => keys.map((entry) => show(plain(item[entry]))).join(' '),
      },
      {
        id: 'item',
        header: 'Item',
        cell: (item) => (
          <span className="mono">
            {JSON.stringify(
              Object.fromEntries(
                Object.entries(item).map(([entry, value]) => [entry, plain(value)]),
              ),
            )}
          </span>
        ),
        sortingValue: (item) => JSON.stringify(item),
      },
      {
        id: 'remove',
        header: '',
        width: 90,
        cell: (item) => (
          <Button variant="inline-link" onClick={() => remove(item)}>
            Delete
          </Button>
        ),
      },
    ],
    [keys],
  )

  if (loading || !table) {
    return <Container>Reading the table…</Container>
  }

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Read items</Header>}>
        <SpaceBetween size="m">
          <ColumnLayout columns={2}>
            <FormField
              label="Key (JSON object)"
              constraintText="Every key attribute, as values: a query matches what you name"
            >
              <Textarea
                value={keyJson}
                onChange={({ detail }) => setKeyJson(detail.value)}
                placeholder={JSON.stringify(
                  Object.fromEntries(keys.map((entry) => [entry, 'value'])),
                )}
                rows={3}
              />
            </FormField>
            <SpaceBetween size="xs">
              <FormField label="Limit">
                <Input
                  type="number"
                  value={limit}
                  onChange={({ detail }) => setLimit(detail.value)}
                />
              </FormField>
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={read} loading={reading}>
                  Scan
                </Button>
                <Button onClick={query} loading={busy} disabled={!keyJson.trim()}>
                  Query
                </Button>
                <Button onClick={get} loading={busy} disabled={!keyJson.trim()}>
                  Get item
                </Button>
                <Button variant="primary" onClick={() => setPutting(true)}>
                  Put item
                </Button>
                <Button
                  onClick={() => {
                    setUpdateKey(keyJson)
                    setUpdating(true)
                  }}
                >
                  Update item
                </Button>
                <Button onClick={() => setBatching(true)}>Batch write</Button>
              </SpaceBetween>
            </SpaceBetween>
          </ColumnLayout>
          {found && <pre className="result-body">{found}</pre>}
        </SpaceBetween>
      </Container>

      <ConsoleTable
        tableId="dynamodb-items"
        items={items}
        paginated
        itemNoun="items"
        preferencesTitle="Item preferences"
        filterPlaceholder="Find an item"
        loading={reading}
        loadingText="Scanning the table"
        trackBy={(item) => JSON.stringify(keys.map((entry) => item[entry]))}
        columnDefinitions={columns}
        header={<Header counter={`(${items.length})`}>Items</Header>}
        empty={<Box textAlign="center">No items on this scan.</Box>}
      />

      <Modal
        visible={putting}
        onDismiss={() => setPutting(false)}
        header="Put item"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setPutting(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={put}>
                Put
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField
            label="Item (JSON object)"
            constraintText="Strings, numbers and booleans; the key attributes are required"
          >
            <Textarea
              value={itemJson}
              onChange={({ detail }) => setItemJson(detail.value)}
              rows={10}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={updating}
        onDismiss={() => setUpdating(false)}
        header="Update item"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setUpdating(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!updateKey.trim() || !updateAttrs.trim()}
                onClick={update}
              >
                Update
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Key (JSON object)" constraintText="Required">
            <Textarea
              value={updateKey}
              onChange={({ detail }) => setUpdateKey(detail.value)}
              rows={3}
            />
          </FormField>
          <FormField
            label="Attributes to set (JSON object)"
            constraintText="Written with SET; existing attributes not named here stay"
          >
            <Textarea
              value={updateAttrs}
              onChange={({ detail }) => setUpdateAttrs(detail.value)}
              rows={6}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={batching}
        onDismiss={() => setBatching(false)}
        header="Batch write"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setBatching(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={batch}>
                Write batch
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField
            label="Items to put (JSON array of objects)"
            constraintText="One flat object per item"
          >
            <Textarea
              value={batchItems}
              onChange={({ detail }) => setBatchItems(detail.value)}
              rows={6}
            />
          </FormField>
          <FormField label="Keys to delete (JSON array of key objects)">
            <Textarea
              value={batchDeletes}
              onChange={({ detail }) => setBatchDeletes(detail.value)}
              rows={4}
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

function Settings({ table, ttl, pitr, tags, exec, addFlash, reload }) {
  const [ttlOn, setTtlOn] = useState(Boolean(ttl?.TimeToLiveStatus === 'ENABLED'))
  const [ttlAttribute, setTtlAttribute] = useState(ttl?.AttributeName || 'expires_at')
  const [recoveryOn, setRecoveryOn] = useState(
    Boolean(pitr?.PointInTimeRecoveryStatus === 'ENABLED'),
  )
  const [tagging, setTagging] = useState(false)
  const [tagKey, setTagKey] = useState('')
  const [tagValue, setTagValue] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setTtlOn(Boolean(ttl?.TimeToLiveStatus === 'ENABLED'))
    setTtlAttribute(ttl?.AttributeName || 'expires_at')
  }, [ttl])

  useEffect(() => {
    setRecoveryOn(Boolean(pitr?.PointInTimeRecoveryStatus === 'ENABLED'))
  }, [pitr])

  if (!table) return <Container>Reading the table…</Container>

  const saveTtl = async () => {
    setBusy(true)
    try {
      const answer = await exec('update-ttl', {
        Enabled: String(ttlOn),
        AttributeName: ttlAttribute,
      })
      if (answer.ok) {
        addFlash('success', 'Time to live saved.')
        reload()
      } else {
        addFlash('error', failed(answer, 'save time to live'))
      }
    } finally {
      setBusy(false)
    }
  }

  const saveRecovery = async () => {
    setBusy(true)
    try {
      const answer = await exec('update-pitr', { Enabled: String(recoveryOn) })
      if (answer.ok) {
        addFlash('success', 'Point-in-time recovery saved.')
        reload()
      } else {
        addFlash('error', failed(answer, 'save point-in-time recovery'))
      }
    } finally {
      setBusy(false)
    }
  }

  const addTag = async () => {
    setBusy(true)
    try {
      const answer = await exec('tag-resource', {
        TagsJson: JSON.stringify({ [tagKey.trim()]: tagValue }),
      })
      if (answer.ok) {
        addFlash('success', `Tag ${tagKey.trim()} added.`)
        setTagging(false)
        setTagKey('')
        setTagValue('')
        reload()
      } else {
        addFlash('error', failed(answer, 'tag the table'))
      }
    } finally {
      setBusy(false)
    }
  }

  const removeTag = async (key) => {
    setBusy(true)
    try {
      const answer = await exec('untag-resource', { TagKeys: key })
      if (answer.ok) {
        addFlash('success', `Tag ${key} removed.`)
        reload()
      } else {
        addFlash('error', failed(answer, 'remove the tag'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Time to live (TTL)</Header>}>
        <SpaceBetween size="m">
          <Toggle checked={ttlOn} onChange={({ detail }) => setTtlOn(detail.checked)}>
            Expire items from an attribute
          </Toggle>
          <FormField label="TTL attribute">
            <Input
              value={ttlAttribute}
              onChange={({ detail }) => setTtlAttribute(detail.value)}
            />
          </FormField>
          <Box color="text-body-secondary">
            Status: {ttl?.TimeToLiveStatus || 'DISABLED'}
            {ttl?.AttributeName ? ` · ${ttl.AttributeName}` : ''}
          </Box>
          <Box>
            <Button variant="primary" loading={busy} onClick={saveTtl}>
              Save TTL
            </Button>
          </Box>
        </SpaceBetween>
      </Container>

      <Container header={<Header variant="h2">Point-in-time recovery</Header>}>
        <SpaceBetween size="m">
          <Toggle
            checked={recoveryOn}
            onChange={({ detail }) => setRecoveryOn(detail.checked)}
          >
            Enable point-in-time recovery
          </Toggle>
          <Box color="text-body-secondary">
            Status: {pitr?.PointInTimeRecoveryStatus || 'DISABLED'}
          </Box>
          <Box>
            <Button variant="primary" loading={busy} onClick={saveRecovery}>
              Save recovery
            </Button>
          </Box>
        </SpaceBetween>
      </Container>

      <ConsoleTable
        tableId="dynamodb-tags"
        items={tags}
        itemNoun="tags"
        preferencesTitle="Tag preferences"
        filterPlaceholder="Find a tag"
        trackBy={(tag) => tag.Key}
        columnDefinitions={[
          { id: 'key', header: 'Key', cell: (tag) => tag.Key, sortingField: 'Key' },
          { id: 'value', header: 'Value', cell: (tag) => tag.Value, sortingField: 'Value' },
          {
            id: 'remove',
            header: '',
            width: 90,
            cell: (tag) => (
              <Button variant="inline-link" onClick={() => removeTag(tag.Key)}>
                Remove
              </Button>
            ),
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${tags.length})`}
            actions={<Button onClick={() => setTagging(true)}>Add tag</Button>}
          >
            Tags
          </Header>
        }
        empty={<Box textAlign="center">No tags on this table.</Box>}
      />

      <Modal
        visible={tagging}
        onDismiss={() => setTagging(false)}
        header="Add tag"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setTagging(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!tagKey.trim()}
                onClick={addTag}
              >
                Add tag
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Key" constraintText="Required">
            <Input value={tagKey} onChange={({ detail }) => setTagKey(detail.value)} />
          </FormField>
          <FormField label="Value">
            <Input value={tagValue} onChange={({ detail }) => setTagValue(detail.value)} />
          </FormField>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}
