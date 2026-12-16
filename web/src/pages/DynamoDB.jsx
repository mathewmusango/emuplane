// Amazon DynamoDB, laid out as its console is: tables, a create form, and a table's own tabs.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Pagination from '@cloudscape-design/components/pagination'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import Toggle from '@cloudscape-design/components/toggle'
import { useCollection } from '@cloudscape-design/collection-hooks'

import { api } from '../api'
import { copyText } from '../clipboard'
import ConsoleTable from '../components/ConsoleTable'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

const KEY_TYPES = [
  { label: 'String', value: 'S' },
  { label: 'Number', value: 'N' },
  { label: 'Binary', value: 'B' },
]

const TYPE_NAMES = {
  S: 'String',
  N: 'Number',
  B: 'Binary',
  BOOL: 'Boolean',
  NULL: 'Null',
  SS: 'String Set',
  NS: 'Number Set',
  BS: 'Binary Set',
  L: 'List',
  M: 'Map',
}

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
  if ('NS' in value) return value.NS.map(Number).join(', ')
  if ('L' in value) return `[${value.L.length} items]`
  if ('M' in value) return '{map}'
  if ('B' in value) return '(binary)'
  return JSON.stringify(value)
}

const typeOf = (value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? TYPE_NAMES[Object.keys(value)[0]] || 'Value'
    : 'Value'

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

const indexName = (index) => index.IndexName || index.LocalSecondaryIndexName

const indexKeys = (index, table) => {
  const typeOfKey = (key) =>
    table?.AttributeDefinitions?.find((entry) => entry.AttributeName === key?.AttributeName)
      ?.AttributeType || 'S'
  const partition = (index.KeySchema || []).find((entry) => entry.KeyType === 'HASH')
  const sort = (index.KeySchema || []).find((entry) => entry.KeyType === 'RANGE')
  return {
    partition: partition ? `${partition.AttributeName} (${typeOfKey(partition)})` : '\u2014',
    sort: sort ? `${sort.AttributeName} (${typeOfKey(sort)})` : '\u2014',
  }
}

const failed = (answer, what) => `Could not ${what}: ${answer?.error || `HTTP ${answer?.status}`}.`

const sizeText = (bytes) => {
  if (bytes === undefined || bytes === null) return '\u2014'
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function DynamoDBTables() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [confirmName, setConfirmName] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await api.browse(account, region, 'dynamodb')
      const listed = answer.resources || []
      const described = await Promise.all(
        listed.map(async (row) => {
          const seen = await api.exec(
            {
              account,
              region: row.region || region,
              service: 'dynamodb',
              operation: 'describe-table',
              params: { TableName: row.name },
            },
            { keepErrors: true },
          )
          const table = answerBody(seen).Table || {}
          return {
            ...row,
            arn: table.TableArn || '',
            billing: table.BillingModeSummary?.BillingMode || 'PROVISIONED',
            indexes:
              (table.GlobalSecondaryIndexes || []).length +
              (table.LocalSecondaryIndexes || []).length,
            count: table.ItemCount ?? 0,
            size: table.TableSizeBytes ?? 0,
          }
        }),
      )
      setRows(described)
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

  const copyArn = async () => {
    const row = selected[0]
    if (!row) return
    const arn =
      row.arn || `arn:aws:dynamodb:${row.region || region}:${account}:table/${row.name}`
    try {
      await copyText(arn)
      addFlash('success', 'Table ARN copied.')
    } catch (err) {
      addFlash('error', `Could not copy the ARN: ${err.message}`)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await api.exec(
        {
          account,
          region: deleting.region || region,
          service: 'dynamodb',
          operation: 'delete-table',
          params: { TableName: deleting.name },
        },
        { keepErrors: true },
      )
      if (answer.ok) {
        addFlash('success', `Table ${deleting.name} deleted.`)
        setDeleting(null)
        setConfirmName('')
        setSelected([])
        await load()
      } else {
        addFlash('error', failed(answer, `delete ${deleting.name}`))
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
          {flash.length > 0 && <Flashbar items={flash} />}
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
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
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
                id: 'billing',
                header: 'Capacity mode',
                cell: (item) =>
                  item.billing === 'PAY_PER_REQUEST' ? 'On-demand' : 'Provisioned',
                sortingField: 'billing',
                width: 150,
              },
              {
                id: 'indexes',
                header: 'Indexes',
                cell: (item) => item.indexes,
                sortingField: 'indexes',
                width: 100,
              },
              {
                id: 'count',
                header: 'Item count',
                cell: (item) => item.count,
                sortingField: 'count',
                width: 130,
              },
              {
                id: 'size',
                header: 'Total size',
                cell: (item) => sizeText(item.size),
                sortingValue: (item) => item.size,
                width: 140,
              },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[
                      { id: 'copy', text: 'Copy ARN' },
                      { id: 'delete', text: 'Delete table' },
                    ]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'copy') {
                        copyArn()
                        return
                      }
                      if (detail.id !== 'delete') return
                      setConfirmName('')
                      setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Tables
              </Header>
            }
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
          <Modal
            visible={Boolean(deleting)}
            onDismiss={() => setDeleting(null)}
            header={`Delete ${deleting?.name || 'table'}?`}
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setDeleting(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={confirmName !== deleting?.name}
                    onClick={remove}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <Box>
                Deleting a table cannot be undone. Type <code>{deleting?.name}</code> to confirm.
              </Box>
              <FormField label="Table name">
                <Input
                  value={confirmName}
                  onChange={({ detail }) => setConfirmName(detail.value)}
                  placeholder={deleting?.name || ''}
                />
              </FormField>
            </SpaceBetween>
          </Modal>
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
                  Billing mode is on-demand, the only mode this emulator offers.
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
  const [tab, setTab] = useState('settings')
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

  const copyTableArn = async () => {
    const arn = table?.TableArn || `arn:aws:dynamodb:${region}:${account}:table/${name}`
    try {
      await copyText(arn)
      addFlash('success', 'Table ARN copied.')
    } catch (err) {
      addFlash('error', `Could not copy the ARN: ${err.message}`)
    }
  }

  const header = (
    <Header
      variant="h1"
      description={<span className="mono">{table?.TableArn || name}</span>}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
          <Button onClick={copyTableArn}>Copy ARN</Button>
          <Button onClick={() => navigate(`/dynamodb/home?region=${region}`)}>
            Back to tables
          </Button>
          <Button variant="primary" onClick={() => setTab('explore')}>
            Explore table items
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
                    loading={loading}
                  />
                ),
              },
              {
                id: 'explore',
                label: 'Explore items',
                content: (
                  <Items table={table} exec={exec} addFlash={addFlash} loading={loading} />
                ),
              },
              {
                id: 'indexes',
                label: 'Indexes',
                content: <Indexes table={table} loading={loading} />,
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

function Settings({ table, ttl, pitr, tags, exec, addFlash, reload, loading }) {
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

  if (!table) return <Container>{loading ? 'Reading the table…' : 'No table to describe.'}</Container>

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

  const partition = keySchema(table).find((entry) => entry.KeyType === 'HASH')
  const sort = keySchema(table).find((entry) => entry.KeyType === 'RANGE')
  const typeOfKey = (key) =>
    table.AttributeDefinitions?.find((entry) => entry.AttributeName === key?.AttributeName)
      ?.AttributeType || ''
  const average = table.ItemCount
    ? Math.round((table.TableSizeBytes || 0) / table.ItemCount)
    : 0

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">General information</Header>}>
        <ColumnLayout columns={4} variant="text-grid">
          <div>
            <Box variant="awsui-key-label">Partition key</Box>
            <Box>
              {partition ? `${partition.AttributeName} (${typeOfKey(partition)})` : '\u2014'}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Sort key</Box>
            <Box>{sort ? `${sort.AttributeName} (${typeOfKey(sort)})` : 'None'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Capacity mode</Box>
            <Box>
              {table.BillingModeSummary?.BillingMode === 'PAY_PER_REQUEST'
                ? 'On-demand'
                : 'Provisioned'}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Table status</Box>
            <StatusIndicator type={table.TableStatus === 'ACTIVE' ? 'success' : 'in-progress'}>
              {table.TableStatus}
            </StatusIndicator>
          </div>
          <div>
            <Box variant="awsui-key-label">Item count</Box>
            <Box>{table.ItemCount ?? 0}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Table size</Box>
            <Box>{sizeText(table.TableSizeBytes)}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Average item size</Box>
            <Box>{average} bytes</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Point-in-time recovery</Box>
            <Box>{pitr?.PointInTimeRecoveryStatus === 'ENABLED' ? 'On' : 'Off'}</Box>
          </div>
        </ColumnLayout>
        <Box margin={{ top: 'm' }}>
          <Box variant="awsui-key-label">Amazon Resource Name (ARN)</Box>
          <span className="mono">{table.TableArn || '\u2014'}</span>
        </Box>
      </Container>

      <Container header={<Header variant="h2">Read/write capacity</Header>}>
        <ColumnLayout columns={3} variant="text-grid">
          <div>
            <Box variant="awsui-key-label">Capacity mode</Box>
            <Box>
              {table.BillingModeSummary?.BillingMode === 'PAY_PER_REQUEST'
                ? 'On-demand'
                : 'Provisioned'}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Read request units</Box>
            <Box>{table.ProvisionedThroughput?.ReadCapacityUnits ?? '\u2014'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Write request units</Box>
            <Box>{table.ProvisionedThroughput?.WriteCapacityUnits ?? '\u2014'}</Box>
          </div>
        </ColumnLayout>
        {table.StreamSpecification?.StreamEnabled && (
          <Box margin={{ top: 'm' }}>
            <Box variant="awsui-key-label">Stream</Box>
            <span className="mono">{table.LatestStreamArn || 'Enabled'}</span>
          </Box>
        )}
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            actions={
              <Button loading={busy} onClick={saveTtl}>
                Save TTL
              </Button>
            }
          >
            Time to Live (TTL)
          </Header>
        }
      >
        <SpaceBetween size="m">
          <Toggle checked={ttlOn} onChange={({ detail }) => setTtlOn(detail.checked)}>
            Automatically delete expired items from the table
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
        </SpaceBetween>
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            actions={
              <Button loading={busy} onClick={saveRecovery}>
                Save recovery
              </Button>
            }
          >
            Point-in-time recovery
          </Header>
        }
      >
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
            actions={<Button onClick={() => setTagging(true)}>Manage tags</Button>}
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

function Indexes({ table, loading }) {
  if (!table) return <Container>{loading ? 'Reading the table…' : 'No table to describe.'}</Container>

  const rows = [
    ...(table.GlobalSecondaryIndexes || []).map((index) => ({
      ...index,
      kind: 'Global secondary index',
    })),
    ...(table.LocalSecondaryIndexes || []).map((index) => ({
      ...index,
      kind: 'Local secondary index',
    })),
  ]

  const columns = [
    { id: 'name', header: 'Name', cell: (index) => indexName(index), sortingField: 'IndexName', width: 220 },
    {
      id: 'status',
      header: 'Status',
      cell: (index) => (
        <StatusIndicator type={index.IndexStatus === 'ACTIVE' ? 'success' : 'in-progress'}>
          {index.IndexStatus || 'ACTIVE'}
        </StatusIndicator>
      ),
      width: 120,
    },
    {
      id: 'partition',
      header: 'Partition key',
      cell: (index) => indexKeys(index, table).partition,
    },
    { id: 'sort', header: 'Sort key', cell: (index) => indexKeys(index, table).sort },
    {
      id: 'projection',
      header: 'Projected attributes',
      cell: (index) => index.Projection?.ProjectionType || 'ALL',
      width: 180,
    },
    {
      id: 'count',
      header: 'Item count',
      cell: (index) => index.ItemCount ?? 0,
      width: 120,
    },
    {
      id: 'size',
      header: 'Size',
      cell: (index) => sizeText(index.IndexSizeBytes),
      width: 120,
    },
  ]

  return (
    <SpaceBetween size="l">
      <Table
        items={rows}
        columnDefinitions={columns}
        trackBy={(index) => indexName(index)}
        header={<Header counter={`(${rows.length})`}>Secondary indexes</Header>}
        empty={<Box textAlign="center">No secondary indexes.</Box>}
      />
    </SpaceBetween>
  )
}

function Items({ table, exec, addFlash, loading }) {
  const [mode, setMode] = useState('scan')
  const [keys, setKeys] = useState({})
  const [items, setItems] = useState([])
  const [reading, setReading] = useState(false)
  const [returned, setReturned] = useState(null)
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

  const names = useMemo(() => keyNames(table), [table])

  const keyJson = (values) => {
    const entered = Object.fromEntries(
      Object.entries(values).filter(([, value]) => String(value).trim() !== ''),
    )
    return Object.keys(entered).length ? JSON.stringify(entered) : ''
  }

  const run = useCallback(async () => {
    if (!table) return
    if (mode === 'query' && !keyJson(keys)) return
    setReading(true)
    try {
      const answer =
        mode === 'query'
          ? await exec('query', { KeyJson: keyJson(keys) })
          : await exec('scan', {})
      if (answer.ok) {
        const body = answerBody(answer)
        setItems(body.Items || [])
        setReturned(body.Count ?? (body.Items || []).length)
      } else {
        addFlash('error', failed(answer, mode === 'query' ? 'query the table' : 'scan the table'))
      }
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setReading(false)
    }
  }, [table, mode, keys, exec, addFlash])

  useEffect(() => {
    run()
    // First read only: the table is the page's subject, not a dependency of the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table])

  const reset = () => {
    setKeys({})
    setItems([])
    setReturned(null)
    setFound('')
  }

  const get = async () => {
    setBusy(true)
    try {
      const answer = await exec('get-item', { KeyJson: keyJson(keys) })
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
        run()
      } else {
        addFlash('error', failed(answer, 'write the item'))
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
        run()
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
        run()
      } else {
        addFlash('error', failed(answer, 'write the batch'))
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async (item) => {
    const key = Object.fromEntries(names.map((entry) => [entry, plain(item[entry])]))
    setBusy(true)
    try {
      const answer = await exec('delete-item', { KeyJson: JSON.stringify(key) })
      if (answer.ok) {
        addFlash('success', 'Item deleted.')
        run()
      } else {
        addFlash('error', failed(answer, 'delete the item'))
      }
    } finally {
      setBusy(false)
    }
  }

  const columns = useMemo(() => {
    const seen = []
    for (const item of items) {
      for (const [name, value] of Object.entries(item)) {
        if (!seen.some((entry) => entry.name === name)) {
          seen.push({ name, type: typeOf(value) })
        }
      }
    }
    return [
      ...seen.map((entry) => ({
        id: entry.name,
        header: `${entry.name} (${entry.type})`,
        cell: (item) => <span className="mono">{show(plain(item[entry.name]))}</span>,
      })),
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
    ]
  }, [items, names])

  const collection = useCollection(items, { pagination: { pageSize: 10 } })

  if (loading || !table) {
    return <Container>Reading the table…</Container>
  }

  return (
    <SpaceBetween size="l">
      <Table
        items={[{ id: 'query' }]}
        columnDefinitions={[
          {
            id: 'query',
            header: (
              <span>
                Scan, query or search items
              </span>
            ),
            cell: () => (
              <SpaceBetween size="m">
                <RadioGroup
                  value={mode}
                  onChange={({ detail }) => setMode(detail.value)}
                  items={[
                    { value: 'scan', label: 'Scan' },
                    { value: 'query', label: 'Query' },
                  ]}
                />
                <ColumnLayout columns={2}>
                  <FormField label="Select a table or index">
                    <Select
                      selectedOption={{ label: `Table - ${table.TableName}`, value: 'table' }}
                      options={[{ label: `Table - ${table.TableName}`, value: 'table' }]}
                      onChange={() => {}}
                    />
                  </FormField>
                  <FormField label="Select attribute projection">
                    <Select
                      selectedOption={{ label: 'All attributes', value: 'all' }}
                      options={[{ label: 'All attributes', value: 'all' }]}
                      onChange={() => {}}
                    />
                  </FormField>
                </ColumnLayout>
                {mode === 'query' && (
                  <ColumnLayout columns={names.length || 1}>
                    {names.map((entry) => (
                      <FormField key={entry} label={entry} constraintText="Key value">
                        <Input
                          value={keys[entry] || ''}
                          onChange={({ detail }) =>
                            setKeys((current) => ({ ...current, [entry]: detail.value }))
                          }
                        />
                      </FormField>
                    ))}
                  </ColumnLayout>
                )}
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    variant="primary"
                    loading={reading}
                    disabled={mode === 'query' && !keyJson(keys)}
                    onClick={run}
                  >
                    Run
                  </Button>
                  <Button onClick={reset}>Reset</Button>
                  <Button onClick={get} disabled={!keyJson(keys)}>
                    Get item
                  </Button>
                </SpaceBetween>
              </SpaceBetween>
            ),
          },
        ]}
        variant="container"
      />

      {returned !== null && (
        <Alert type="info" header={`${mode === 'query' ? 'Query' : 'Scan'} returned ${returned} items`}>
          {mode === 'query'
            ? 'Only the partition named above is read.'
            : 'One page of the table, as the emulator answers it.'}
        </Alert>
      )}

      {found && <pre className="result-body">{found}</pre>}

      <Table
        {...collection.collectionProps}
        items={collection.items}
        columnDefinitions={columns}
        pagination={<Pagination {...collection.paginationProps} />}
        trackBy={(item) => JSON.stringify(names.map((entry) => item[entry]))}
        header={
          <Header
            counter={`(${items.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setBatching(true)}>Batch write</Button>
                <Button
                  onClick={() => {
                    setUpdateKey(keyJson(keys))
                    setUpdating(true)
                  }}
                >
                  Update item
                </Button>
                <Button variant="primary" onClick={() => setPutting(true)}>
                  Create item
                </Button>
              </SpaceBetween>
            }
          >
            Items
          </Header>
        }
        empty={<Box textAlign="center">No items on this read.</Box>}
      />

      <Modal
        visible={putting}
        onDismiss={() => setPutting(false)}
        header="Create item"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setPutting(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={put}>
                Create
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
