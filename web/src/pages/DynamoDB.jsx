// Amazon DynamoDB, laid out as AWS's console: dashboard, tables, a full create flow,
// table tabs, Explore items, PartiQL, backups, exports, imports, settings and integrations.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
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
import KeyValueEditor from '../components/KeyValueEditor'
import { emptyTagRows, filledTagRows, tagRowsToObject } from '../tags'
import CopyValue from '../components/CopyValue'
import { PolicyEditor } from '../components/PolicyEditor'
import { ResourceArnPicker, streamOptions, useBrowseRows } from '../components/ResourcePicker'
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

const TABLE_CLASSES = [
  { label: 'DynamoDB Standard', value: 'STANDARD' },
  { label: 'DynamoDB Standard-IA', value: 'STANDARD_INFREQUENT_ACCESS' },
]

const STREAM_VIEWS = [
  { label: 'Keys only', value: 'KEYS_ONLY' },
  { label: 'New image', value: 'NEW_IMAGE' },
  { label: 'Old image', value: 'OLD_IMAGE' },
  { label: 'New and old images', value: 'NEW_AND_OLD_IMAGES' },
]

const PROJECTIONS = [
  { label: 'All', value: 'ALL' },
  { label: 'Keys only', value: 'KEYS_ONLY' },
]

const DISTANCE_FUNCTIONS = [
  { label: 'Cosine', value: 'COSINE' },
  { label: 'Dot product', value: 'DOT_PRODUCT' },
  { label: 'Euclidean', value: 'EUCLIDEAN' },
]

const PRECISIONS = [
  { label: 'Millisecond', value: 'MILLISECOND' },
  { label: 'Microsecond', value: 'MICROSECOND' },
]

const FAVOURITES_KEY = 'emuplane:dynamodb:favourites'

const payloadOf = (answer) => {
  try {
    return JSON.parse(answer?.body || '{}')
  } catch {
    return {}
  }
}

const reply = (answer, what) =>
  answer?.ok ? '' : `Could not ${what}: ${answer?.error || `HTTP ${answer?.status}`}.`

const failed = (answer, what) => `Could not ${what}: ${answer?.error || `HTTP ${answer?.status}`}.`

const sizeText = (bytes) => {
  if (bytes === undefined || bytes === null) return '\u2014'
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const stamp = (value) => {
  if (value === undefined || value === null || value === '') return '\u2014'
  const number = Number(value)
  const millis = Number.isFinite(number) ? (number < 1e12 ? number * 1000 : number) : Date.parse(value)
  if (Number.isNaN(millis)) return String(value)
  return `${new Date(millis).toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

const plain = (value) => {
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

const keySchema = (table) => table?.KeySchema || []
const indexName = (index) => index.IndexName || index.LocalSecondaryIndexName

const attrType = (table, name) =>
  table?.AttributeDefinitions?.find((entry) => entry.AttributeName === name)?.AttributeType || 'S'

const indexKeys = (index, table) => {
  const partition = (index.KeySchema || []).find((entry) => entry.KeyType === 'HASH')
  const sort = (index.KeySchema || []).find((entry) => entry.KeyType === 'RANGE')
  return {
    partition: partition
      ? `${partition.AttributeName} (${attrType(table, partition.AttributeName)})`
      : '\u2014',
    sort: sort
      ? `${sort.AttributeName} (${attrType(table, sort.AttributeName)})`
      : '\u2014',
  }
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

function useFavourites() {
  const [favourites, setFavourites] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(FAVOURITES_KEY) || '[]')
      return Array.isArray(stored) ? stored : []
    } catch {
      return []
    }
  })
  const toggle = useCallback((name) => {
    setFavourites((all) => {
      const next = all.includes(name) ? all.filter((entry) => entry !== name) : [...all, name]
      try {
        localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next))
      } catch {
        // Private mode and disabled storage leave the selection in memory.
      }
      return next
    })
  }, [])
  return { favourites, toggle }
}

const tableRow = (table, fallbackName, region) => {
  const partition = (table.KeySchema || []).find((entry) => entry.KeyType === 'HASH')
  const sort = (table.KeySchema || []).find((entry) => entry.KeyType === 'RANGE')
  return {
    name: table.TableName || fallbackName,
    region,
    table,
    arn: table.TableArn || '',
    status: table.TableStatus || 'ACTIVE',
    billing: table.BillingModeSummary?.BillingMode || 'PROVISIONED',
    partition: partition
      ? `${partition.AttributeName} (${attrType(table, partition.AttributeName)})`
      : '\u2014',
    sort: sort ? `${sort.AttributeName} (${attrType(table, sort.AttributeName)})` : '\u2014',
    indexes:
      (table.GlobalSecondaryIndexes || []).length + (table.LocalSecondaryIndexes || []).length,
    replicas: (table.Replicas || []).length,
    deletionProtection: Boolean(table.DeletionProtectionEnabled),
    tableClass: table.TableClassSummary?.TableClass || 'STANDARD',
    count: table.ItemCount ?? 0,
    size: table.TableSizeBytes ?? 0,
  }
}

const runDynamo = (account, region, operation, params = {}) =>
  api.exec(
    { account, region, service: 'dynamodb', operation, params },
    { keepErrors: true },
  )

function useTables(account, region) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const listed = await runDynamo(account, region, 'list-tables')
      if (!listed.ok) {
        setError(reply(listed, 'list tables'))
        setRows([])
        return
      }
      const names = payloadOf(listed).TableNames || []
      const described = await Promise.all(
        names.map(async (name) => {
          const seen = await runDynamo(account, region, 'describe-table', { TableName: name })
          return tableRow(payloadOf(seen).Table || {}, name, region)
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

  return { rows, loading, error, reload: load }
}

function useBucketNames(account) {
  const [names, setNames] = useState([])
  useEffect(() => {
    if (!account) return undefined
    let live = true
    api
      .browse(account, 'all', 's3')
      .then((payload) => {
        if (live) setNames((payload.resources || []).map((row) => row.name).filter(Boolean))
      })
      .catch(() => {
        if (live) setNames([])
      })
    return () => {
      live = false
    }
  }, [account])
  return names
}

function useTable(account, region, name) {
  const [state, setState] = useState({
    table: null,
    ttl: null,
    pitr: null,
    tags: [],
    loading: true,
    error: '',
  })

  const exec = useCallback(
    (operation, params = {}) => runDynamo(account, region, operation, { TableName: name, ...params }),
    [account, region, name],
  )

  const load = useCallback(async () => {
    if (!account || !name) return
    setState((current) => ({ ...current, loading: true }))
    try {
      const [described, live, recovery, tagged] = await Promise.all([
        exec('describe-table'),
        exec('describe-ttl'),
        exec('describe-pitr'),
        exec('list-tags'),
      ])
      if (!described.ok) {
        setState({
          table: null,
          ttl: null,
          pitr: null,
          tags: [],
          loading: false,
          error: described.error || `HTTP ${described.status}`,
        })
        return
      }
      setState({
        table: payloadOf(described).Table || null,
        ttl: payloadOf(live).TimeToLiveDescription || null,
        pitr:
          payloadOf(recovery).ContinuousBackupsDescription?.PointInTimeRecoveryDescription || null,
        tags: payloadOf(tagged).Tags || [],
        loading: false,
        error: '',
      })
    } catch (err) {
      setState({
        table: null,
        ttl: null,
        pitr: null,
        tags: [],
        loading: false,
        error: err.message,
      })
    }
  }, [account, name, exec])

  useEffect(() => {
    load()
  }, [load])

  return { ...state, exec, reload: load }
}

const dynamoBreadcrumb = (region) => ({ text: 'DynamoDB', href: `/dynamodb/home?region=${region}` })

export function DynamoDBDashboard() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const { rows, loading, error, reload } = useTables(account, region)
  const { favourites, toggle } = useFavourites()
  const [alarms, setAlarms] = useState([])
  const [alarmNotice, setAlarmNotice] = useState('')

  const loadAlarms = useCallback(async () => {
    if (!account) return
    try {
      const answer = await api.exec(
        { account, region, service: 'monitoring', operation: 'describe-alarms', params: {} },
        { keepErrors: true },
      )
      if (answer?.ok) {
        const body = payloadOf(answer)
        setAlarms([...(body.MetricAlarms || []), ...(body.CompositeAlarms || [])])
        setAlarmNotice('')
      } else {
        setAlarms([])
        setAlarmNotice(
          'CloudWatch Metrics alarms are not available from this control plane yet. No custom alarms are shown.',
        )
      }
    } catch (err) {
      setAlarms([])
      setAlarmNotice(err.message)
    }
  }, [account, region])

  useEffect(() => {
    loadAlarms()
  }, [loadAlarms])

  const totalIndexes = rows.reduce((total, row) => total + row.indexes, 0)
  const totalSize = rows.reduce((total, row) => total + (row.size || 0), 0)
  const favouritesRows = rows.filter((row) => favourites.includes(row.name))

  return (
    <Shell breadcrumbs={[{ text: 'DynamoDB' }, { text: 'Dashboard' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Tables, indexes and alarms in this account and Region."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={() => { reload(); loadAlarms() }} />
                <Button variant="primary" onClick={() => navigate(`/dynamodb/create?region=${region}`)}>
                  Create table
                </Button>
              </SpaceBetween>
            }
          >
            Dashboard
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert type="error" header="Could not read DynamoDB">
              {error}
            </Alert>
          )}
          <ColumnLayout columns={2}>
            <Container header={<Header variant="h2">Regional summary</Header>}>
              <ColumnLayout columns={3} variant="text-grid">
                <div>
                  <Box variant="awsui-key-label">Table count</Box>
                  <Box fontSize="display-l">{rows.length}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Indexes</Box>
                  <Box fontSize="display-l">{totalIndexes}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Total table size</Box>
                  <Box fontSize="display-l">{sizeText(totalSize)}</Box>
                </div>
              </ColumnLayout>
              <Box margin={{ top: 'm' }} color="text-body-secondary">
                {loading ? 'Reading tables\u2026' : 'Summary of resources in the current Region.'}
              </Box>
            </Container>
            <Container header={<Header variant="h2">Create resources</Header>}>
              <SpaceBetween size="m">
                <Box>
                  Create a DynamoDB table for fast and predictable database performance at any
                  scale. Tables can be configured after creation.
                </Box>
                <Button variant="primary" onClick={() => navigate(`/dynamodb/create?region=${region}`)}>
                  Create table
                </Button>
              </SpaceBetween>
            </Container>
          </ColumnLayout>

          <Container
            header={
              <Header variant="h2" counter={`(${alarms.length})`}>
                Alarms
              </Header>
            }
          >
            <SpaceBetween size="m">
              {alarmNotice && <Alert type="info">{alarmNotice}</Alert>}
              <Table
                items={alarms}
                trackBy={(alarm) => alarm.AlarmName}
                columnDefinitions={[
                  { id: 'name', header: 'Alarm name', cell: (alarm) => alarm.AlarmName },
                  { id: 'state', header: 'Status', cell: (alarm) => alarm.StateValue || '\u2014' },
                  { id: 'metric', header: 'Metric', cell: (alarm) => alarm.MetricName || '\u2014' },
                ]}
                empty={<Box textAlign="center">No custom alarms.</Box>}
                variant="embedded"
              />
            </SpaceBetween>
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                counter={`(${favouritesRows.length})`}
                actions={
                  <Button onClick={() => navigate(`/dynamodb/tables?region=${region}`)}>
                    View all tables
                  </Button>
                }
              >
                Favorite tables
              </Header>
            }
          >
            <Table
              items={favouritesRows}
              trackBy={(row) => row.name}
              columnDefinitions={[
                {
                  id: 'name',
                  header: 'Table name',
                  cell: (row) => (
                    <Button
                      variant="inline-link"
                      onClick={() =>
                        navigate(`/dynamodb/tables/${encodeURIComponent(row.name)}?region=${row.region}`)
                      }
                    >
                      {row.name}
                    </Button>
                  ),
                },
                { id: 'mode', header: 'Capacity mode', cell: (row) => (row.billing === 'PAY_PER_REQUEST' ? 'On-demand' : 'Provisioned') },
                { id: 'indexes', header: 'Indexes', cell: (row) => row.indexes },
                { id: 'size', header: 'Total size', cell: (row) => sizeText(row.size) },
                {
                  id: 'favourite',
                  header: '',
                  cell: (row) => (
                    <Button
                      variant="inline-link"
                      ariaLabel={`Remove ${row.name} from favourites`}
                      onClick={() => toggle(row.name)}
                    >
                      Remove
                    </Button>
                  ),
                },
              ]}
              empty={
                <Box textAlign="center">
                  <SpaceBetween size="s">
                    <Box>No favorite tables</Box>
                    <Box color="text-body-secondary">
                      To get started, click the star icon on the Tables page to favorite a table.
                    </Box>
                    <Button onClick={() => navigate(`/dynamodb/tables?region=${region}`)}>
                      View all tables
                    </Button>
                  </SpaceBetween>
                </Box>
              }
              variant="embedded"
            />
          </Container>

          <Container header={<Header variant="h2">Caches and integrations</Header>}>
            <ColumnLayout columns={2} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">ElastiCache integration</Box>
                <Box margin={{ bottom: 's' }}>
                  Read the caches managed by the emulator in the ElastiCache integration view.
                </Box>
                <Button onClick={() => navigate(`/dynamodb/integrations?region=${region}`)}>
                  Open integrations
                </Button>
              </div>
              <div>
                <Box variant="awsui-key-label">Not offered by the emulator</Box>
                <Box color="text-body-secondary">
                  DAX clusters and zero-ETL integrations have no emulator operations, so the
                  console does not draw them.
                </Box>
              </div>
            </ColumnLayout>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function DynamoDBTables() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const { rows, loading, error, reload } = useTables(account, region)
  const { favourites, toggle } = useFavourites()
  const [selected, setSelected] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [confirmName, setConfirmName] = useState('')
  const [busy, setBusy] = useState(false)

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
      const answer = await runDynamo(account, deleting.region || region, 'delete-table', {
        TableName: deleting.name,
      })
      if (answer.ok) {
        addFlash('success', `Table ${deleting.name} deleted.`)
        setDeleting(null)
        setConfirmName('')
        setSelected([])
        await reload()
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
      breadcrumbs={[dynamoBreadcrumb(region), { text: 'Tables' }]}
      activeHref="/dynamodb/tables"
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Tables in this account and the Region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} />
                <Button variant="primary" onClick={() => navigate(`/dynamodb/create?region=${region}`)}>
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
            filterPlaceholder="Find tables"
            loading={loading}
            loadingText="Reading tables"
            trackBy={(item) => item.name}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Name',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/dynamodb/tables/${encodeURIComponent(item.name)}?region=${item.region || region}`,
                      )
                    }
                  >
                    {item.name}
                  </Button>
                ),
                sortingField: 'name',
              },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={item.status === 'ACTIVE' ? 'success' : 'in-progress'}>
                    {item.status === 'ACTIVE' ? 'Active' : item.status}
                  </StatusIndicator>
                ),
              },
              { id: 'partition', header: 'Partition key', cell: (item) => item.partition },
              { id: 'sort', header: 'Sort key', cell: (item) => item.sort },
              { id: 'indexes', header: 'Indexes', cell: (item) => item.indexes, width: 90 },
              { id: 'replicas', header: 'Replication Regions', cell: (item) => item.replicas, width: 150 },
              {
                id: 'protection',
                header: 'Deletion protection',
                cell: (item) => (item.deletionProtection ? 'On' : 'Off'),
              },
              {
                id: 'favourite',
                header: 'Favorite',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    ariaLabel={
                      favourites.includes(item.name)
                        ? `Remove ${item.name} from favourites`
                        : `Add ${item.name} to favourites`
                    }
                    onClick={() => toggle(item.name)}
                  >
                    {favourites.includes(item.name) ? '\u2605' : '\u2606'}
                  </Button>
                ),
              },
              {
                id: 'mode',
                header: 'Capacity mode',
                cell: (item) => (item.billing === 'PAY_PER_REQUEST' ? 'On-demand' : 'Provisioned'),
              },
              { id: 'size', header: 'Total size', cell: (item) => sizeText(item.size) },
              {
                id: 'class',
                header: 'Table class',
                cell: (item) =>
                  item.tableClass === 'STANDARD_INFREQUENT_ACCESS' ? 'Standard-IA' : 'Standard',
              },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <ButtonDropdown
                      disabled={selected.length !== 1}
                      items={[
                        { id: 'view', text: 'View details' },
                        { id: 'copy', text: 'Copy ARN', iconName: 'copy' },
                        { id: 'delete', text: 'Delete table' },
                      ]}
                      onItemClick={({ detail }) => {
                        if (detail.id === 'view') {
                          navigate(
                            `/dynamodb/tables/${encodeURIComponent(selected[0].name)}?region=${
                              selected[0].region || region
                            }`,
                          )
                          return
                        }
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
                    <Button
                      disabled={selected.length !== 1}
                      onClick={() => setDeleting(selected[0])}
                    >
                      Delete
                    </Button>
                  </SpaceBetween>
                }
              >
                Tables
              </Header>
            }
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">Nothing in this account yet.</Box>
                  <Button iconName="refresh" onClick={reload}>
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

function IndexModal({ kind, onClose, onAdd }) {
  const vector = kind === 'vector'
  const [name, setName] = useState('')
  const [partitionKey, setPartitionKey] = useState('')
  const [partitionType, setPartitionType] = useState(KEY_TYPES[0])
  const [sortKey, setSortKey] = useState('')
  const [sortType, setSortType] = useState(KEY_TYPES[0])
  const [projection, setProjection] = useState(PROJECTIONS[0])
  const [vectorAttribute, setVectorAttribute] = useState('embedding')
  const [dimensions, setDimensions] = useState('3')
  const [distance, setDistance] = useState(DISTANCE_FUNCTIONS[0])
  const label = kind === 'gsi' ? 'global secondary index' : kind === 'lsi' ? 'local secondary index' : 'vector index'

  const save = () => {
    if (vector) {
      onAdd({
        IndexName: name.trim(),
        VectorAttribute: { AttributeName: vectorAttribute.trim() },
        Dimensions: Number(dimensions),
        DistanceFunction: distance.value,
        Projection: { ProjectionType: projection.value },
      })
      return
    }
    const schema = [{ AttributeName: partitionKey.trim(), KeyType: 'HASH' }]
    const definitions = [
      { AttributeName: partitionKey.trim(), AttributeType: partitionType.value },
    ]
    if (sortKey.trim()) {
      schema.push({ AttributeName: sortKey.trim(), KeyType: 'RANGE' })
      definitions.push({ AttributeName: sortKey.trim(), AttributeType: sortType.value })
    }
    onAdd(
      {
        IndexName: name.trim(),
        KeySchema: schema,
        Projection: { ProjectionType: projection.value },
      },
      definitions,
    )
  }

  const valid = vector
    ? name.trim() && vectorAttribute.trim() && Number(dimensions) > 0
    : name.trim() && partitionKey.trim()

  return (
    <Modal
      visible
      onDismiss={onClose}
      header={`Create ${label}`}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!valid} onClick={save}>
              Create index
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Index name" constraintText="Required">
          <Input value={name} onChange={({ detail }) => setName(detail.value)} />
        </FormField>
        {vector ? (
          <>
            <ColumnLayout columns={2}>
              <FormField label="Vector attribute" constraintText="Required">
                <Input
                  value={vectorAttribute}
                  onChange={({ detail }) => setVectorAttribute(detail.value)}
                />
              </FormField>
              <FormField label="Dimensions" constraintText="Required">
                <Input value={dimensions} onChange={({ detail }) => setDimensions(detail.value)} />
              </FormField>
            </ColumnLayout>
            <ColumnLayout columns={2}>
              <FormField label="Distance function">
                <Select
                  selectedOption={distance}
                  onChange={({ detail }) => setDistance(detail.selectedOption)}
                  options={DISTANCE_FUNCTIONS}
                />
              </FormField>
              <FormField label="Projection type">
                <Select
                  selectedOption={projection}
                  onChange={({ detail }) => setProjection(detail.selectedOption)}
                  options={PROJECTIONS}
                />
              </FormField>
            </ColumnLayout>
          </>
        ) : (
          <>
            <ColumnLayout columns={2}>
              <FormField label="Partition key" constraintText="Required">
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
              <FormField label="Sort key">
                <Input value={sortKey} onChange={({ detail }) => setSortKey(detail.value)} />
              </FormField>
              <FormField label="Sort key type">
                <Select
                  selectedOption={sortType}
                  onChange={({ detail }) => setSortType(detail.selectedOption)}
                  options={KEY_TYPES}
                />
              </FormField>
            </ColumnLayout>
            <FormField label="Projection type">
              <Select
                selectedOption={projection}
                onChange={({ detail }) => setProjection(detail.selectedOption)}
                options={PROJECTIONS}
              />
            </FormField>
          </>
        )}
      </SpaceBetween>
    </Modal>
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
  const [settings, setSettings] = useState('default')
  const [tableClass, setTableClass] = useState(TABLE_CLASSES[0])
  const [billingMode, setBillingMode] = useState('PAY_PER_REQUEST')
  const [readUnits, setReadUnits] = useState('5')
  const [writeUnits, setWriteUnits] = useState('5')
  const [maxRead, setMaxRead] = useState('')
  const [maxWrite, setMaxWrite] = useState('')
  const [warmRead, setWarmRead] = useState('')
  const [warmWrite, setWarmWrite] = useState('')
  const [encryption, setEncryption] = useState('AWS_OWNED')
  const [kmsKey, setKmsKey] = useState('')
  const [deletionProtection, setDeletionProtection] = useState(false)
  const [streamEnabled, setStreamEnabled] = useState(false)
  const [streamView, setStreamView] = useState(STREAM_VIEWS[3])
  const [policy, setPolicy] = useState('')
  const [tags, setTags] = useState([{ Key: '', Value: '' }])
  const [gsis, setGsis] = useState([])
  const [lsis, setLsis] = useState([])
  const [vectorIndexes, setVectorIndexes] = useState([])
  const [definitions, setDefinitions] = useState([])
  const [indexModal, setIndexModal] = useState(null)

  const customized = settings === 'customize'

  const addIndex = (kind) => (index, defs = []) => {
    if (kind === 'gsi') setGsis((all) => [...all, index])
    else if (kind === 'lsi') setLsis((all) => [...all, index])
    else setVectorIndexes((all) => [...all, index])
    if (defs.length) {
      setDefinitions((all) => {
        const map = new Map(all.map((entry) => [entry.AttributeName, entry]))
        for (const entry of defs) map.set(entry.AttributeName, entry)
        return [...map.values()]
      })
    }
    setIndexModal(null)
  }

  const updateTag = (index, field, value) =>
    setTags((all) => all.map((tag, position) => (position === index ? { ...tag, [field]: value } : tag)))

  const create = async () => {
    setBusy(true)
    try {
      const params = {
        TableName: name.trim(),
        PartitionKey: partitionKey.trim(),
        PartitionKeyType: partitionType.value,
        SortKey: sortKey.trim(),
        SortKeyType: sortType.value,
      }
      if (customized) {
        params.BillingMode = billingMode
        if (billingMode === 'PROVISIONED') {
          params.ReadCapacityUnits = readUnits
          params.WriteCapacityUnits = writeUnits
        } else {
          if (maxRead.trim()) params.OnDemandMaxRead = maxRead.trim()
          if (maxWrite.trim()) params.OnDemandMaxWrite = maxWrite.trim()
        }
        if (warmRead.trim()) params.WarmReadUnitsPerSecond = warmRead.trim()
        if (warmWrite.trim()) params.WarmWriteUnitsPerSecond = warmWrite.trim()
        params.TableClass = tableClass.value
        if (deletionProtection) params.DeletionProtection = true
        if (encryption === 'AWS_MANAGED') params.SSEType = 'KMS'
        if (encryption === 'CUSTOMER') {
          params.SSEType = 'KMS'
          params.KMSMasterKeyId = kmsKey.trim()
        }
        if (streamEnabled) {
          params.StreamEnabled = true
          params.StreamViewType = streamView.value
        }
        if (definitions.length) params.AttributeDefinitionsJson = JSON.stringify(definitions)
        if (gsis.length) params.GlobalSecondaryIndexesJson = JSON.stringify(gsis)
        if (lsis.length) params.LocalSecondaryIndexesJson = JSON.stringify(lsis)
        if (vectorIndexes.length) params.VectorIndexesJson = JSON.stringify(vectorIndexes)
        if (policy.trim()) params.ResourcePolicy = policy.trim()
        const entered = tags.filter((tag) => tag.Key.trim())
        if (entered.length) {
          params.TagsJson = JSON.stringify(
            Object.fromEntries(entered.map((tag) => [tag.Key.trim(), tag.Value])),
          )
        }
      }
      const answer = await runDynamo(account, region, 'create-table', params)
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

  const indexesSummary = [
    ...gsis.map((index) => ({ ...index, type: 'GSI' })),
    ...lsis.map((index) => ({ ...index, type: 'LSI' })),
  ]

  return (
    <Shell
      breadcrumbs={[
        dynamoBreadcrumb(region),
        { text: 'Tables', href: `/dynamodb/tables?region=${region}` },
        { text: 'Create table' },
      ]}
    >
      <ContentLayout header={<Header variant="h1">Create table</Header>}>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => navigate(`/dynamodb/tables?region=${region}`)}>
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
            <SpaceBetween size="l">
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
                </SpaceBetween>
              </Container>

              <Container header={<Header variant="h2">Table settings</Header>}>
                <SpaceBetween size="m">
                  <RadioGroup
                    value={settings}
                    onChange={({ detail }) => setSettings(detail.value)}
                    items={[
                      {
                        value: 'default',
                        label: 'Default settings',
                        description:
                          'The fastest way to create your table. You can modify most of these settings after creation.',
                      },
                      {
                        value: 'customize',
                        label: 'Customize settings',
                        description: 'Use these advanced features to make DynamoDB work better for your needs.',
                      },
                    ]}
                  />
                  <Table
                    items={[
                      { setting: 'Table class', value: customized ? tableClass.label : 'DynamoDB Standard', editable: 'Yes' },
                      { setting: 'Capacity mode', value: customized ? (billingMode === 'PAY_PER_REQUEST' ? 'On-demand' : 'Provisioned') : 'On-demand', editable: 'Yes' },
                      { setting: 'Global secondary indexes (GSI)', value: gsis.length ? String(gsis.length) : '-', editable: 'Yes' },
                      { setting: 'Local secondary indexes (LSI)', value: lsis.length ? String(lsis.length) : '-', editable: 'No' },
                      { setting: 'Vector indexes', value: vectorIndexes.length ? String(vectorIndexes.length) : '-', editable: 'Yes' },
                      { setting: 'Encryption key management', value: customized && encryption !== 'AWS_OWNED' ? (encryption === 'CUSTOMER' ? 'Customer managed key' : 'AWS managed key') : 'AWS owned key', editable: 'Yes' },
                      { setting: 'Deletion protection', value: customized && deletionProtection ? 'On' : 'Off', editable: 'Yes' },
                      { setting: 'Resource-based policy', value: customized && policy.trim() ? 'Active' : 'Not active', editable: 'Yes' },
                    ]}
                    trackBy={(row) => row.setting}
                    columnDefinitions={[
                      { id: 'setting', header: 'Setting', cell: (row) => row.setting },
                      { id: 'value', header: 'Value', cell: (row) => row.value },
                      { id: 'editable', header: 'Editable after creation', cell: (row) => row.editable },
                    ]}
                    variant="embedded"
                  />
                </SpaceBetween>
              </Container>

              {customized && (
                <>
                  <Container header={<Header variant="h2">Table class</Header>}>
                    <FormField label="Choose table class">
                      <Select
                        selectedOption={tableClass}
                        onChange={({ detail }) => setTableClass(detail.selectedOption)}
                        options={TABLE_CLASSES}
                      />
                    </FormField>
                  </Container>

                  <Container header={<Header variant="h2">Read/write capacity settings</Header>}>
                    <SpaceBetween size="m">
                      <FormField label="Capacity mode">
                        <RadioGroup
                          value={billingMode}
                          onChange={({ detail }) => setBillingMode(detail.value)}
                          items={[
                            { value: 'PAY_PER_REQUEST', label: 'On-demand' },
                            { value: 'PROVISIONED', label: 'Provisioned' },
                          ]}
                        />
                      </FormField>
                      {billingMode === 'PROVISIONED' ? (
                        <ColumnLayout columns={2}>
                          <FormField label="Read capacity units">
                            <Input value={readUnits} onChange={({ detail }) => setReadUnits(detail.value)} />
                          </FormField>
                          <FormField label="Write capacity units">
                            <Input value={writeUnits} onChange={({ detail }) => setWriteUnits(detail.value)} />
                          </FormField>
                        </ColumnLayout>
                      ) : (
                        <ColumnLayout columns={2}>
                          <FormField label="Max read request units">
                            <Input value={maxRead} onChange={({ detail }) => setMaxRead(detail.value)} />
                          </FormField>
                          <FormField label="Max write request units">
                            <Input value={maxWrite} onChange={({ detail }) => setMaxWrite(detail.value)} />
                          </FormField>
                        </ColumnLayout>
                      )}
                      <ColumnLayout columns={2}>
                        <FormField label="Warm read units per second">
                          <Input value={warmRead} onChange={({ detail }) => setWarmRead(detail.value)} />
                        </FormField>
                        <FormField label="Warm write units per second">
                          <Input value={warmWrite} onChange={({ detail }) => setWarmWrite(detail.value)} />
                        </FormField>
                      </ColumnLayout>
                    </SpaceBetween>
                  </Container>

                  <Container
                    header={
                      <Header
                        variant="h2"
                        counter={`(${indexesSummary.length})`}
                        actions={
                          <SpaceBetween direction="horizontal" size="xs">
                            <Button onClick={() => setIndexModal('gsi')}>Create global index</Button>
                            <Button onClick={() => setIndexModal('lsi')}>Create local index</Button>
                          </SpaceBetween>
                        }
                      >
                        Secondary indexes
                      </Header>
                    }
                  >
                    <Table
                      items={indexesSummary}
                      trackBy={(index) => `${index.type}-${index.IndexName}`}
                      columnDefinitions={[
                        { id: 'name', header: 'Name', cell: (index) => index.IndexName },
                        { id: 'type', header: 'Type', cell: (index) => index.type },
                        {
                          id: 'keys',
                          header: 'Key schema',
                          cell: (index) =>
                            index.KeySchema.map(
                              (key) => `${key.AttributeName} (${key.KeyType === 'HASH' ? 'HASH' : 'RANGE'})`,
                            ).join(', '),
                        },
                        { id: 'projection', header: 'Projected attributes', cell: (index) => index.Projection?.ProjectionType || 'ALL' },
                      ]}
                      empty={<Box textAlign="center">No indexes</Box>}
                      variant="embedded"
                    />
                  </Container>

                  <Container
                    header={
                      <Header
                        variant="h2"
                        counter={`(${vectorIndexes.length})`}
                        actions={<Button onClick={() => setIndexModal('vector')}>Create vector index</Button>}
                      >
                        Vector indexes
                      </Header>
                    }
                  >
                    <Table
                      items={vectorIndexes}
                      trackBy={(index) => index.IndexName}
                      columnDefinitions={[
                        { id: 'name', header: 'Name', cell: (index) => index.IndexName },
                        { id: 'attribute', header: 'Vector attribute', cell: (index) => index.VectorAttribute?.AttributeName },
                        { id: 'dimensions', header: 'Dimensions', cell: (index) => index.Dimensions },
                        { id: 'distance', header: 'Distance function', cell: (index) => index.DistanceFunction },
                      ]}
                      empty={<Box textAlign="center">No vector indexes</Box>}
                      variant="embedded"
                    />
                  </Container>

                  <Container header={<Header variant="h2">Encryption at rest</Header>}>
                    <SpaceBetween size="m">
                      <FormField label="Encryption key management">
                        <RadioGroup
                          value={encryption}
                          onChange={({ detail }) => setEncryption(detail.value)}
                          items={[
                            { value: 'AWS_OWNED', label: 'AWS-owned key' },
                            { value: 'AWS_MANAGED', label: 'AWS managed key' },
                            { value: 'CUSTOMER', label: 'Customer managed key' },
                          ]}
                        />
                      </FormField>
                      {encryption === 'CUSTOMER' && (
                        <FormField label="KMS key ID">
                          <Input value={kmsKey} onChange={({ detail }) => setKmsKey(detail.value)} />
                        </FormField>
                      )}
                    </SpaceBetween>
                  </Container>

                  <Container header={<Header variant="h2">Deletion protection</Header>}>
                    <FormField label="Deletion protection">
                      <Toggle
                        ariaLabel="Deletion protection"
                        checked={deletionProtection}
                        onChange={({ detail }) => setDeletionProtection(detail.checked)}
                      >
                        Turn on deletion protection
                      </Toggle>
                    </FormField>
                  </Container>

                  <Container header={<Header variant="h2">Streams</Header>}>
                    <SpaceBetween size="m">
                      <FormField label="DynamoDB stream">
                        <Toggle
                          ariaLabel="DynamoDB stream"
                          checked={streamEnabled}
                          onChange={({ detail }) => setStreamEnabled(detail.checked)}
                        >
                          Enable DynamoDB stream
                        </Toggle>
                      </FormField>
                      {streamEnabled && (
                        <FormField label="Stream view type">
                          <Select
                            selectedOption={streamView}
                            onChange={({ detail }) => setStreamView(detail.selectedOption)}
                            options={STREAM_VIEWS}
                          />
                        </FormField>
                      )}
                    </SpaceBetween>
                  </Container>

                  <Container header={<Header variant="h2">Resource-based policy</Header>}>
                    <PolicyEditor
                      value={policy}
                      onChange={setPolicy}
                      label="Resource-based policy JSON"
                      constraintText="Optional. The policy helps manage access to this table."
                      rows={6}
                      mode="resource"
                    />
                  </Container>

                  <Container header={<Header variant="h2">Tags</Header>}>
                    <SpaceBetween size="m">
                      {tags.map((tag, index) => (
                        <ColumnLayout columns={3} key={`tag-row-${index}`}>
                          <FormField label={`Tag key ${index + 1}`}>
                            <Input
                              value={tag.Key}
                              onChange={({ detail }) => updateTag(index, 'Key', detail.value)}
                            />
                          </FormField>
                          <FormField label={`Tag value ${index + 1}`}>
                            <Input
                              value={tag.Value}
                              onChange={({ detail }) => updateTag(index, 'Value', detail.value)}
                            />
                          </FormField>
                          <Box padding={{ top: 'l' }}>
                            <Button
                              variant="inline-link"
                              onClick={() => setTags((all) => all.filter((_, position) => position !== index))}
                            >
                              Remove tag
                            </Button>
                          </Box>
                        </ColumnLayout>
                      ))}
                      <Button onClick={() => setTags((all) => [...all, { Key: '', Value: '' }])}>
                        Add tag
                      </Button>
                    </SpaceBetween>
                  </Container>
                </>
              )}
            </SpaceBetween>
          </Form>
        </SpaceBetween>
      </ContentLayout>
      {indexModal && (
        <IndexModal kind={indexModal} onClose={() => setIndexModal(null)} onAdd={addIndex(indexModal)} />
      )}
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
  const [tab, setTab] = useState(searchParams.get('tab') || 'overview')
  const [flash, addFlash] = useFlash()
  const { table, ttl, pitr, tags, loading, error, exec, reload } = useTable(account, region, name)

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

  const tableArn =
    table?.TableArn || `arn:aws:dynamodb:${region}:${account}:table/${name}`

  const header = (
    <Header
      variant="h1"
      description={<span className="mono">{table?.TableArn || name}</span>}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} />
          <CopyToClipboard
            variant="icon"
            textToCopy={tableArn}
            copyButtonAriaLabel="Copy ARN"
            copySuccessText="Table ARN copied"
            copyErrorText="Could not copy the ARN"
            onCopySuccess={() => addFlash('success', 'Table ARN copied.')}
            onCopyFailure={() => addFlash('error', 'Could not copy the ARN.')}
          />
          <Button onClick={() => navigate(`/dynamodb/tables?region=${region}`)}>Back to tables</Button>
          <Button
            variant="primary"
            onClick={() =>
              navigate(`/dynamodb/explore?region=${region}&table=${encodeURIComponent(name)}`)
            }
          >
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
          dynamoBreadcrumb(region),
          { text: 'Tables', href: `/dynamodb/tables?region=${region}` },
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
        dynamoBreadcrumb(region),
        { text: 'Tables', href: `/dynamodb/tables?region=${region}` },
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
                content: (
                  <Settings
                    table={table}
                    ttl={ttl}
                    pitr={pitr}
                    tags={tags}
                    exec={exec}
                    addFlash={addFlash}
                    reload={reload}
                    loading={loading}
                  />
                ),
              },
              {
                id: 'indexes',
                label: 'Indexes',
                content: (
                  <Indexes
                    table={table}
                    exec={exec}
                    addFlash={addFlash}
                    reload={reload}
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
                id: 'monitor',
                label: 'Monitor',
                content: (
                  <Monitor table={table} account={account} region={region} exec={exec} />
                ),
              },
              {
                id: 'global',
                label: 'Global tables',
                content: (
                  <GlobalTables
                    table={table}
                    region={region}
                    exec={exec}
                    addFlash={addFlash}
                    reload={reload}
                  />
                ),
              },
              {
                id: 'backups',
                label: 'Backups',
                content: (
                  <TableBackups table={table} exec={exec} addFlash={addFlash} />
                ),
              },
              {
                id: 'exports',
                label: 'Exports and streams',
                content: (
                  <ExportsAndStreams
                    table={table}
                    account={account}
                    region={region}
                    exec={exec}
                    addFlash={addFlash}
                    reload={reload}
                  />
                ),
              },
              {
                id: 'permissions',
                label: 'Permissions',
                content: (
                  <Permissions table={table} exec={exec} addFlash={addFlash} />
                ),
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

function encryptionChoice(table) {
  const sse = table?.SSEDescription
  if (!sse || sse.Status !== 'ENABLED') return 'AWS_OWNED'
  const arn = sse.KMSMasterKeyArn || ''
  return arn.includes(':alias/aws/dynamodb') ? 'AWS_MANAGED' : 'CUSTOMER'
}

function EditTableModal({ table, exec, addFlash, reload, onClose }) {
  const currentBilling = table.BillingModeSummary?.BillingMode || 'PROVISIONED'
  const [billingMode, setBillingMode] = useState(currentBilling)
  const [readUnits, setReadUnits] = useState(String(table.ProvisionedThroughput?.ReadCapacityUnits || 5))
  const [writeUnits, setWriteUnits] = useState(String(table.ProvisionedThroughput?.WriteCapacityUnits || 5))
  const [maxRead, setMaxRead] = useState(
    table.OnDemandThroughput?.MaxReadRequestUnits > 0
      ? String(table.OnDemandThroughput.MaxReadRequestUnits)
      : '',
  )
  const [maxWrite, setMaxWrite] = useState(
    table.OnDemandThroughput?.MaxWriteRequestUnits > 0
      ? String(table.OnDemandThroughput.MaxWriteRequestUnits)
      : '',
  )
  const [warmRead, setWarmRead] = useState(
    table.WarmThroughput?.ReadUnitsPerSecond ? String(table.WarmThroughput.ReadUnitsPerSecond) : '',
  )
  const [warmWrite, setWarmWrite] = useState(
    table.WarmThroughput?.WriteUnitsPerSecond ? String(table.WarmThroughput.WriteUnitsPerSecond) : '',
  )
  const currentClass = table.TableClassSummary?.TableClass || 'STANDARD'
  const [tableClass, setTableClass] = useState(
    TABLE_CLASSES.find((option) => option.value === currentClass) || TABLE_CLASSES[0],
  )
  const [deletion, setDeletion] = useState(Boolean(table.DeletionProtectionEnabled))
  const currentEncryption = encryptionChoice(table)
  const [encryption, setEncryption] = useState(currentEncryption)
  const [kmsKey, setKmsKey] = useState(table.SSEDescription?.KMSMasterKeyArn || '')
  const currentStream = Boolean(table.StreamSpecification?.StreamEnabled)
  const [streamEnabled, setStreamEnabled] = useState(currentStream)
  const [streamView, setStreamView] = useState(
    STREAM_VIEWS.find((option) => option.value === table.StreamSpecification?.StreamViewType) ||
      STREAM_VIEWS[3],
  )
  const [busy, setBusy] = useState(false)

  const save = async () => {
    const params = {}
    if (billingMode !== currentBilling) {
      params.BillingMode = billingMode
      if (billingMode === 'PROVISIONED') {
        params.ReadCapacityUnits = readUnits
        params.WriteCapacityUnits = writeUnits
      }
    } else if (
      currentBilling === 'PROVISIONED' &&
      (Number(readUnits) !== Number(table.ProvisionedThroughput?.ReadCapacityUnits ?? 5) ||
        Number(writeUnits) !== Number(table.ProvisionedThroughput?.WriteCapacityUnits ?? 5))
    ) {
      params.ReadCapacityUnits = readUnits
      params.WriteCapacityUnits = writeUnits
    }
    if (billingMode === 'PAY_PER_REQUEST') {
      const oldRead = table.OnDemandThroughput?.MaxReadRequestUnits > 0 ? String(table.OnDemandThroughput.MaxReadRequestUnits) : ''
      const oldWrite = table.OnDemandThroughput?.MaxWriteRequestUnits > 0 ? String(table.OnDemandThroughput.MaxWriteRequestUnits) : ''
      if (maxRead !== oldRead) params.OnDemandMaxRead = maxRead || '-1'
      if (maxWrite !== oldWrite) params.OnDemandMaxWrite = maxWrite || '-1'
    }
    const oldWarmRead = table.WarmThroughput?.ReadUnitsPerSecond ? String(table.WarmThroughput.ReadUnitsPerSecond) : ''
    const oldWarmWrite = table.WarmThroughput?.WriteUnitsPerSecond ? String(table.WarmThroughput.WriteUnitsPerSecond) : ''
    if (warmRead !== oldWarmRead) params.WarmReadUnitsPerSecond = warmRead || '0'
    if (warmWrite !== oldWarmWrite) params.WarmWriteUnitsPerSecond = warmWrite || '0'
    if (tableClass.value !== currentClass) params.TableClass = tableClass.value
    if (deletion !== Boolean(table.DeletionProtectionEnabled)) {
      params.DeletionProtection = deletion
    }
    if (encryption !== currentEncryption || (encryption === 'CUSTOMER' && kmsKey !== (table.SSEDescription?.KMSMasterKeyArn || ''))) {
      if (encryption === 'AWS_OWNED') {
        params.SSEEnabled = false
      } else {
        params.SSEEnabled = true
        params.SSEType = 'KMS'
        if (encryption === 'CUSTOMER') params.KMSMasterKeyId = kmsKey.trim()
      }
    }
    if (streamEnabled !== currentStream) {
      params.StreamEnabled = streamEnabled
      if (streamEnabled) params.StreamViewType = streamView.value
    }
    if (!Object.keys(params).length) {
      addFlash('info', 'No changes to save.')
      onClose()
      return
    }
    setBusy(true)
    try {
      const answer = await exec('update-table', params)
      if (answer.ok) {
        addFlash('success', 'Table settings saved.')
        onClose()
        await reload()
      } else {
        addFlash('error', failed(answer, 'update the table'))
      }
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      visible
      onDismiss={onClose}
      header="Edit table"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={save}>
              Save changes
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Capacity mode">
          <RadioGroup
            value={billingMode}
            onChange={({ detail }) => setBillingMode(detail.value)}
            items={[
              { value: 'PAY_PER_REQUEST', label: 'On-demand' },
              { value: 'PROVISIONED', label: 'Provisioned' },
            ]}
          />
        </FormField>
        {billingMode === 'PROVISIONED' ? (
          <ColumnLayout columns={2}>
            <FormField label="Read capacity units">
              <Input value={readUnits} onChange={({ detail }) => setReadUnits(detail.value)} />
            </FormField>
            <FormField label="Write capacity units">
              <Input value={writeUnits} onChange={({ detail }) => setWriteUnits(detail.value)} />
            </FormField>
          </ColumnLayout>
        ) : (
          <ColumnLayout columns={2}>
            <FormField label="Max read request units">
              <Input value={maxRead} onChange={({ detail }) => setMaxRead(detail.value)} />
            </FormField>
            <FormField label="Max write request units">
              <Input value={maxWrite} onChange={({ detail }) => setMaxWrite(detail.value)} />
            </FormField>
          </ColumnLayout>
        )}
        <ColumnLayout columns={2}>
          <FormField label="Warm read units per second">
            <Input value={warmRead} onChange={({ detail }) => setWarmRead(detail.value)} />
          </FormField>
          <FormField label="Warm write units per second">
            <Input value={warmWrite} onChange={({ detail }) => setWarmWrite(detail.value)} />
          </FormField>
        </ColumnLayout>
        <FormField label="Table class">
          <Select
            selectedOption={tableClass}
            onChange={({ detail }) => setTableClass(detail.selectedOption)}
            options={TABLE_CLASSES}
          />
        </FormField>
        <FormField label="Deletion protection">
          <Toggle
            ariaLabel="Deletion protection"
            checked={deletion}
            onChange={({ detail }) => setDeletion(detail.checked)}
          >
            Turn on deletion protection
          </Toggle>
        </FormField>
        <FormField label="Encryption key management">
          <RadioGroup
            value={encryption}
            onChange={({ detail }) => setEncryption(detail.value)}
            items={[
              { value: 'AWS_OWNED', label: 'AWS-owned key' },
              { value: 'AWS_MANAGED', label: 'AWS managed key' },
              { value: 'CUSTOMER', label: 'Customer managed key' },
            ]}
          />
        </FormField>
        {encryption === 'CUSTOMER' && (
          <FormField label="KMS key ID">
            <Input value={kmsKey} onChange={({ detail }) => setKmsKey(detail.value)} />
          </FormField>
        )}
        <FormField label="DynamoDB stream">
          <Toggle
            ariaLabel="DynamoDB stream"
            checked={streamEnabled}
            onChange={({ detail }) => setStreamEnabled(detail.checked)}
          >
            Enable DynamoDB stream
          </Toggle>
        </FormField>
        {streamEnabled && !currentStream && (
          <FormField label="Stream view type">
            <Select
              selectedOption={streamView}
              onChange={({ detail }) => setStreamView(detail.selectedOption)}
              options={STREAM_VIEWS}
            />
          </FormField>
        )}
      </SpaceBetween>
    </Modal>
  )
}

function Settings({ table, ttl, pitr, tags, exec, addFlash, reload, loading }) {
  const [ttlOn, setTtlOn] = useState(Boolean(ttl?.TimeToLiveStatus === 'ENABLED'))
  const [ttlAttribute, setTtlAttribute] = useState(ttl?.AttributeName || 'expires_at')
  const [recoveryOn, setRecoveryOn] = useState(
    Boolean(pitr?.PointInTimeRecoveryStatus === 'ENABLED'),
  )
  const [tagging, setTagging] = useState(false)
  const [tagRows, setTagRows] = useState(emptyTagRows())
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    setTtlOn(Boolean(ttl?.TimeToLiveStatus === 'ENABLED'))
    setTtlAttribute(ttl?.AttributeName || 'expires_at')
  }, [ttl])

  useEffect(() => {
    setRecoveryOn(Boolean(pitr?.PointInTimeRecoveryStatus === 'ENABLED'))
  }, [pitr])

  if (!table) return <Container>{loading ? 'Reading the table\u2026' : 'No table to describe.'}</Container>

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
    if (!filledTagRows(tagRows).length) return
    setBusy(true)
    try {
      const answer = await exec('tag-resource', {
        TagsJson: JSON.stringify(tagRowsToObject(tagRows)),
      })
      if (answer.ok) {
        addFlash('success', 'Tags added.')
        setTagging(false)
        setTagRows(emptyTagRows())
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
  const average = table.ItemCount ? Math.round((table.TableSizeBytes || 0) / table.ItemCount) : 0

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={<Button onClick={() => setEditing(true)}>Edit table</Button>}
          >
            General information
          </Header>
        }
      >
        <ColumnLayout columns={4} variant="text-grid">
          <div>
            <Box variant="awsui-key-label">Partition key</Box>
            <Box>{partition ? `${partition.AttributeName} (${attrType(table, partition.AttributeName)})` : '\u2014'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Sort key</Box>
            <Box>{sort ? `${sort.AttributeName} (${attrType(table, sort.AttributeName)})` : 'None'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Capacity mode</Box>
            <Box>{table.BillingModeSummary?.BillingMode === 'PAY_PER_REQUEST' ? 'On-demand' : 'Provisioned'}</Box>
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
            <Box variant="awsui-key-label">Deletion protection</Box>
            <Box>{table.DeletionProtectionEnabled ? 'On' : 'Off'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Table class</Box>
            <Box>
              {table.TableClassSummary?.TableClass === 'STANDARD_INFREQUENT_ACCESS'
                ? 'Standard-IA'
                : 'Standard'}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Encryption at rest</Box>
            <Box>{table.SSEDescription?.Status === 'ENABLED' ? (table.SSEDescription.SSEType || 'KMS') : 'AWS owned key'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Point-in-time recovery</Box>
            <Box>{pitr?.PointInTimeRecoveryStatus === 'ENABLED' ? 'On' : 'Off'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Creation date</Box>
            <Box>{stamp(table.CreationDateTime)}</Box>
          </div>
        </ColumnLayout>
        <Box margin={{ top: 'm' }}>
          <Box variant="awsui-key-label">Amazon Resource Name (ARN)</Box>
          <span className="mono">{table.TableArn || '\u2014'}</span>
        </Box>
      </Container>

      <Container header={<Header variant="h2">Read/write capacity</Header>}>
        <ColumnLayout columns={4} variant="text-grid">
          <div>
            <Box variant="awsui-key-label">Capacity mode</Box>
            <Box>{table.BillingModeSummary?.BillingMode === 'PAY_PER_REQUEST' ? 'On-demand' : 'Provisioned'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Read request units</Box>
            <Box>{table.ProvisionedThroughput?.ReadCapacityUnits ?? '\u2014'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Write request units</Box>
            <Box>{table.ProvisionedThroughput?.WriteCapacityUnits ?? '\u2014'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Warm throughput</Box>
            <Box>
              {table.WarmThroughput
                ? `${table.WarmThroughput.ReadUnitsPerSecond ?? 0} read / ${table.WarmThroughput.WriteUnitsPerSecond ?? 0} write`
                : '\u2014'}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Max read request units</Box>
            <Box>{table.OnDemandThroughput?.MaxReadRequestUnits ?? '\u2014'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Max write request units</Box>
            <Box>{table.OnDemandThroughput?.MaxWriteRequestUnits ?? '\u2014'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Stream</Box>
            <Box>{table.StreamSpecification?.StreamEnabled ? table.StreamSpecification.StreamViewType : 'Disabled'}</Box>
          </div>
        </ColumnLayout>
        {table.StreamSpecification?.StreamEnabled && (
          <Box margin={{ top: 'm' }}>
            <Box variant="awsui-key-label">Stream ARN</Box>
            <span className="mono">{table.LatestStreamArn || 'Enabled'}</span>
          </Box>
        )}
      </Container>

      <Container
        header={
          <Header variant="h2" actions={<Button loading={busy} onClick={saveTtl}>Save TTL</Button>}>
            Time to Live (TTL)
          </Header>
        }
      >
        <SpaceBetween size="m">
          <Toggle checked={ttlOn} onChange={({ detail }) => setTtlOn(detail.checked)}>
            Automatically delete expired items from the table
          </Toggle>
          <FormField label="TTL attribute">
            <Input value={ttlAttribute} onChange={({ detail }) => setTtlAttribute(detail.value)} />
          </FormField>
          <Box color="text-body-secondary">
            Status: {ttl?.TimeToLiveStatus || 'DISABLED'}
            {ttl?.AttributeName ? ` \u00b7 ${ttl.AttributeName}` : ''}
          </Box>
        </SpaceBetween>
      </Container>

      <Container
        header={
          <Header variant="h2" actions={<Button loading={busy} onClick={saveRecovery}>Save recovery</Button>}>
            Point-in-time recovery
          </Header>
        }
      >
        <SpaceBetween size="m">
          <Toggle checked={recoveryOn} onChange={({ detail }) => setRecoveryOn(detail.checked)}>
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
            actions={
              <Button
                onClick={() => {
                  setTagRows(emptyTagRows())
                  setTagging(true)
                }}
              >
                Manage tags
              </Button>
            }
          >
            Tags
          </Header>
        }
        empty={<Box textAlign="center">No tags on this table.</Box>}
      />

{tagging && (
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
                disabled={!filledTagRows(tagRows).length}
                onClick={addTag}
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <KeyValueEditor items={tagRows} onChange={setTagRows} noun="Tag" />
      </Modal>
)}

      {editing && (
        <EditTableModal
          table={table}
          exec={exec}
          addFlash={addFlash}
          reload={reload}
          onClose={() => setEditing(false)}
        />
      )}
    </SpaceBetween>
  )
}

function Indexes({ table, exec, addFlash, reload, loading }) {
  const [indexModal, setIndexModal] = useState(null)
  const [busy, setBusy] = useState(false)

  if (!table) return <Container>{loading ? 'Reading the table\u2026' : 'No table to describe.'}</Container>

  const secondary = [
    ...(table.GlobalSecondaryIndexes || []).map((index) => ({ ...index, kind: 'Global secondary index', global: true })),
    ...(table.LocalSecondaryIndexes || []).map((index) => ({ ...index, kind: 'Local secondary index', global: false })),
  ]
  const vectorIndexes = table.VectorIndexes || []

  const updateTable = async (params, success) => {
    setBusy(true)
    try {
      const answer = await exec('update-table', params)
      if (answer.ok) {
        addFlash('success', success)
        await reload()
        return true
      }
      addFlash('error', failed(answer, 'update the indexes'))
      return false
    } catch (err) {
      addFlash('error', err.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const addIndex = (kind) => async (index, defs = []) => {
    const params = {}
    if (kind === 'gsi') {
      if (defs.length) params.AttributeDefinitionsJson = JSON.stringify(defs)
      params.GlobalSecondaryIndexUpdatesJson = JSON.stringify([{ Create: index }])
    } else if (kind === 'vector') {
      params.VectorIndexUpdatesJson = JSON.stringify([{ Create: index }])
    }
    const done = await updateTable(params, `Index ${index.IndexName} created.`)
    if (done) setIndexModal(null)
  }

  const deleteGsi = async (name) => {
    await updateTable(
      { GlobalSecondaryIndexUpdatesJson: JSON.stringify([{ Delete: { IndexName: name } }]) },
      `Index ${name} deleted.`,
    )
  }

  const deleteVector = async (name) => {
    await updateTable(
      { VectorIndexUpdatesJson: JSON.stringify([{ Delete: { IndexName: name } }]) },
      `Vector index ${name} deleted.`,
    )
  }

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${secondary.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button loading={busy} onClick={() => setIndexModal('gsi')}>
                  Create global index
                </Button>
                <Button loading={busy} onClick={() => setIndexModal('lsi')}>
                  Create local index
                </Button>
              </SpaceBetween>
            }
          >
            Secondary indexes
          </Header>
        }
      >
        <Table
          items={secondary}
          trackBy={(index) => indexName(index)}
          columnDefinitions={[
            { id: 'name', header: 'Name', cell: (index) => indexName(index), width: 200 },
            { id: 'kind', header: 'Type', cell: (index) => index.kind, width: 170 },
            {
              id: 'status',
              header: 'Status',
              cell: (index) => (
                <StatusIndicator type={index.IndexStatus === 'ACTIVE' || !index.IndexStatus ? 'success' : 'in-progress'}>
                  {index.IndexStatus || 'ACTIVE'}
                </StatusIndicator>
              ),
              width: 120,
            },
            { id: 'partition', header: 'Partition key', cell: (index) => indexKeys(index, table).partition },
            { id: 'sort', header: 'Sort key', cell: (index) => indexKeys(index, table).sort },
            { id: 'projection', header: 'Projected attributes', cell: (index) => index.Projection?.ProjectionType || 'ALL' },
            { id: 'count', header: 'Item count', cell: (index) => index.ItemCount ?? 0, width: 110 },
            { id: 'size', header: 'Size', cell: (index) => sizeText(index.IndexSizeBytes), width: 110 },
            {
              id: 'actions',
              header: '',
              cell: (index) =>
                index.global ? (
                  <Button variant="inline-link" onClick={() => deleteGsi(indexName(index))}>
                    Delete
                  </Button>
                ) : (
                  <Box color="text-body-secondary">Cannot delete</Box>
                ),
            },
          ]}
          empty={<Box textAlign="center">No secondary indexes.</Box>}
        />
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            counter={`(${vectorIndexes.length})`}
            actions={<Button loading={busy} onClick={() => setIndexModal('vector')}>Create vector index</Button>}
          >
            Vector indexes
          </Header>
        }
      >
        <Table
          items={vectorIndexes}
          trackBy={(index) => index.IndexName}
          columnDefinitions={[
            { id: 'name', header: 'Name', cell: (index) => index.IndexName },
            { id: 'attribute', header: 'Vector attribute', cell: (index) => index.VectorAttribute?.AttributeName },
            { id: 'dimensions', header: 'Dimensions', cell: (index) => index.Dimensions },
            { id: 'distance', header: 'Distance function', cell: (index) => index.DistanceFunction },
            { id: 'status', header: 'Status', cell: (index) => index.IndexStatus || 'ACTIVE' },
            {
              id: 'actions',
              header: '',
              cell: (index) => (
                <Button variant="inline-link" onClick={() => deleteVector(index.IndexName)}>
                  Delete
                </Button>
              ),
            },
          ]}
          empty={<Box textAlign="center">No vector indexes.</Box>}
        />
      </Container>

      {indexModal && (
        <IndexModal
          kind={indexModal}
          onClose={() => setIndexModal(null)}
          onAdd={addIndex(indexModal)}
        />
      )}
    </SpaceBetween>
  )
}

function Monitor({ table, account, region, exec }) {
  const [metrics, setMetrics] = useState([])
  const [alarms, setAlarms] = useState([])
  const [metricError, setMetricError] = useState('')
  const [alarmError, setAlarmError] = useState('')
  const [metricName, setMetricName] = useState('ConsumedReadCapacityUnits')
  const [namespace, setNamespace] = useState('AWS/DynamoDB')
  const [stats, setStats] = useState(null)
  const [metricData, setMetricData] = useState(null)
  const [dataError, setDataError] = useState('')
  const [ciStatus, setCiStatus] = useState('DISABLED')
  const [ciNotice, setCiNotice] = useState('')
  const [ciSummaries, setCiSummaries] = useState([])
  const [busy, setBusy] = useState(false)

  const monitoring = useCallback(
    (operation, params = {}) =>
      api.exec(
        { account, region, service: 'monitoring', operation, params },
        { keepErrors: true },
      ),
    [account, region],
  )

  const load = useCallback(async () => {
    if (!account || !table) return
    const [listed, described] = await Promise.all([
      monitoring('list-metrics', {}),
      monitoring('describe-alarms', {}),
    ])
    if (listed?.ok) {
      const found = payloadOf(listed).Metrics || []
      setMetrics(found)
      setMetricError('')
      if (found.length) {
        setMetricName(found[0].MetricName || metricName)
        setNamespace(found[0].Namespace || namespace)
      }
    } else {
      setMetrics([])
      setMetricError(
        listed?.error || 'CloudWatch Metrics is not available from this control plane yet.',
      )
    }
    if (described?.ok) {
      const body = payloadOf(described)
      setAlarms([...(body.MetricAlarms || []), ...(body.CompositeAlarms || [])])
      setAlarmError('')
    } else {
      setAlarms([])
      setAlarmError(
        described?.error || 'CloudWatch alarms are not available from this control plane yet.',
      )
    }
  }, [account, table, monitoring, metricName, namespace])

  const loadContributor = useCallback(async () => {
    if (!table) return
    try {
      const described = await exec('describe-contributor-insights')
      if (described.ok) {
        setCiStatus(payloadOf(described).ContributorInsightsStatus || 'DISABLED')
        setCiNotice('')
      } else {
        setCiStatus('DISABLED')
        setCiNotice(described.error || 'Contributor Insights is not available.')
      }
      const listed = await exec('list-contributor-insights')
      setCiSummaries(listed.ok ? payloadOf(listed).ContributorInsightsSummaries || [] : [])
    } catch (err) {
      setCiNotice(err.message)
    }
  }, [table, exec])

  useEffect(() => {
    load()
    loadContributor()
    // Read once per table: the tab is the page's subject, not the metric form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table])

  const loadMetricData = async () => {
    setBusy(true)
    try {
      const end = new Date()
      const start = new Date(end.getTime() - 60 * 60 * 1000)
      const dimensions = JSON.stringify([{ Name: 'TableName', Value: table.TableName }])
      const common = {
        Namespace: namespace.trim(),
        MetricName: metricName.trim(),
        StartTime: start.toISOString(),
        EndTime: end.toISOString(),
      }
      const [statistics, data] = await Promise.all([
        monitoring('get-metric-statistics', {
          ...common,
          Period: '300',
          Statistics: JSON.stringify(['Sum']),
          Dimensions: dimensions,
        }),
        monitoring('get-metric-data', {
          ...common,
          Period: '300',
          MetricDataQueriesJson: JSON.stringify([
            {
              Id: 'm1',
              MetricStat: {
                Metric: {
                  Namespace: namespace.trim(),
                  MetricName: metricName.trim(),
                  Dimensions: [{ Name: 'TableName', Value: table.TableName }],
                },
                Period: 300,
                Stat: 'Sum',
              },
            },
          ]),
        }),
      ])
      if (statistics?.ok) {
        setStats(payloadOf(statistics))
        setDataError('')
      } else {
        setStats(null)
        setDataError(
          statistics?.error || 'Metric statistics are not available from this control plane yet.',
        )
      }
      setMetricData(data?.ok ? payloadOf(data) : null)
    } finally {
      setBusy(false)
    }
  }

  const toggleContributor = async () => {
    setBusy(true)
    try {
      const action = ciStatus === 'ENABLED' ? 'DISABLE' : 'ENABLE'
      const answer = await exec('update-contributor-insights', { Action: action })
      if (answer.ok) {
        setCiStatus(
          action === 'ENABLE' ? 'ENABLED' : 'DISABLED',
        )
        await loadContributor()
      } else {
        setCiNotice(answer.error || `HTTP ${answer.status}`)
      }
    } finally {
      setBusy(false)
    }
  }

  if (!table) return <Container>Reading the table…</Container>

  const datapoints =
    stats?.Datapoints || metricData?.MetricDataResults?.flatMap((result) => result.Values || []) || []

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Metrics</Header>}>
        <SpaceBetween size="m">
          {metricError && <Alert type="info">{metricError}</Alert>}
          <Table
            items={metrics}
            trackBy={(metric) => `${metric.Namespace}-${metric.MetricName}`}
            columnDefinitions={[
              { id: 'namespace', header: 'Namespace', cell: (metric) => metric.Namespace || '\u2014' },
              { id: 'name', header: 'Metric name', cell: (metric) => metric.MetricName || '\u2014' },
              {
                id: 'dimensions',
                header: 'Dimensions',
                cell: (metric) =>
                  (metric.Dimensions || [])
                    .map((dimension) => `${dimension.Name}=${dimension.Value}`)
                    .join(', ') || '\u2014',
              },
            ]}
            empty={
              <Box textAlign="center">
                {metricError
                  ? 'No metrics could be read.'
                  : 'No metrics are published for this table yet.'}
              </Box>
            }
            variant="embedded"
          />
          <ColumnLayout columns={2}>
            <FormField label="Namespace">
              <Input value={namespace} onChange={({ detail }) => setNamespace(detail.value)} />
            </FormField>
            <FormField label="Metric name">
              <Input value={metricName} onChange={({ detail }) => setMetricName(detail.value)} />
            </FormField>
          </ColumnLayout>
          <SpaceBetween direction="horizontal" size="xs">
            <Button loading={busy} onClick={loadMetricData}>
              Load metric data
            </Button>
            <Button onClick={() => { load() }}>
              Refresh metrics
            </Button>
          </SpaceBetween>
          {dataError && <Alert type="info">{dataError}</Alert>}
          {datapoints.length > 0 ? (
            <pre className="result-body">{JSON.stringify({ statistics: stats, metricData }, null, 2)}</pre>
          ) : (
            <Box color="text-body-secondary">No datapoints are published for this metric.</Box>
          )}
        </SpaceBetween>
      </Container>

      <Container header={<Header variant="h2" counter={`(${alarms.length})`}>Alarms</Header>}>
        <SpaceBetween size="m">
          {alarmError && <Alert type="info">{alarmError}</Alert>}
          <Table
            items={alarms}
            trackBy={(alarm) => alarm.AlarmName}
            columnDefinitions={[
              { id: 'name', header: 'Alarm name', cell: (alarm) => alarm.AlarmName },
              { id: 'state', header: 'Status', cell: (alarm) => alarm.StateValue || '\u2014' },
              { id: 'metric', header: 'Metric', cell: (alarm) => alarm.MetricName || '\u2014' },
            ]}
            empty={<Box textAlign="center">No custom alarms.</Box>}
            variant="embedded"
          />
        </SpaceBetween>
      </Container>

      <Container header={<Header variant="h2">Contributor Insights</Header>}>
        <SpaceBetween size="m">
          {ciNotice && <Alert type="info">{ciNotice}</Alert>}
          <Box>
            Status: <strong>{ciStatus}</strong>
          </Box>
          <SpaceBetween direction="horizontal" size="xs">
            <Button loading={busy} onClick={toggleContributor}>
              {ciStatus === 'ENABLED' ? 'Disable Contributor Insights' : 'Enable Contributor Insights'}
            </Button>
            <Button onClick={loadContributor}>Refresh Contributor Insights</Button>
          </SpaceBetween>
          <Table
            items={ciSummaries}
            trackBy={(row) => `${row.TableName}-${row.IndexName || 'table'}`}
            columnDefinitions={[
              { id: 'table', header: 'Table name', cell: (row) => row.TableName },
              { id: 'index', header: 'Index name', cell: (row) => row.IndexName || '\u2014' },
              { id: 'status', header: 'Status', cell: (row) => row.ContributorInsightsStatus || '\u2014' },
            ]}
            empty={<Box textAlign="center">No Contributor Insights are recorded.</Box>}
            variant="embedded"
          />
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  )
}

function GlobalTables({ table, region, exec, addFlash, reload }) {
  const [replicaRegion, setReplicaRegion] = useState('')
  const [busy, setBusy] = useState(false)

  if (!table) return <Container>Reading the table…</Container>

  const replicas = table.Replicas || []

  const change = async (action, targetRegion) => {
    if (!targetRegion) return
    setBusy(true)
    try {
      const updates = [{ [action]: { RegionName: targetRegion } }]
      const answer = await exec('update-table', { ReplicaUpdatesJson: JSON.stringify(updates) })
      if (answer.ok) {
        addFlash('success', `${action === 'Create' ? 'Added' : 'Removed'} replica in ${targetRegion}.`)
        setReplicaRegion('')
        await reload()
      } else {
        addFlash('error', failed(answer, 'update the global table'))
      }
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Container header={<Header variant="h2">Global tables</Header>}>
      <SpaceBetween size="m">
        <Box color="text-body-secondary">
          A global table replicates writes to the Regions listed here. The current Region ({region})
          is a replica by definition.
        </Box>
        <Table
          items={[
            { RegionName: region, ReplicaStatus: 'ACTIVE', primary: true },
            ...replicas.map((replica) => ({ ...replica, primary: false })),
          ]}
          trackBy={(replica) => replica.RegionName}
          columnDefinitions={[
            { id: 'region', header: 'Region', cell: (replica) => replica.RegionName },
            { id: 'status', header: 'Status', cell: (replica) => replica.ReplicaStatus || 'ACTIVE' },
            {
              id: 'actions',
              header: '',
              cell: (replica) =>
                replica.primary ? (
                  <Box color="text-body-secondary">Current Region</Box>
                ) : (
                  <Button
                    variant="inline-link"
                    ariaLabel={`Delete replica ${replica.RegionName}`}
                    disabled={busy}
                    onClick={() => change('Delete', replica.RegionName)}
                  >
                    Delete
                  </Button>
                ),
            },
          ]}
          empty={<Box textAlign="center">This table is not a global table.</Box>}
          variant="embedded"
        />
        <FormField label="Replica region">
          <Input
            value={replicaRegion}
            onChange={({ detail }) => setReplicaRegion(detail.value)}
            placeholder="us-west-2"
          />
        </FormField>
        <Button
          variant="primary"
          loading={busy}
          disabled={!replicaRegion.trim()}
          onClick={() => change('Create', replicaRegion.trim())}
        >
          Add replica
        </Button>
      </SpaceBetween>
    </Container>
  )
}

function TableBackups({ table, exec, addFlash }) {
  const [backups, setBackups] = useState([])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [details, setDetails] = useState(null)
  const [restoring, setRestoring] = useState(null)
  const [target, setTarget] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [pitrTarget, setPitrTarget] = useState('')
  const [useLatest, setUseLatest] = useState(true)
  const [restoreTime, setRestoreTime] = useState('')

  const load = useCallback(async () => {
    const answer = await exec('list-backups')
    if (answer.ok) setBackups(payloadOf(answer).BackupSummaries || [])
  }, [exec])

  useEffect(() => {
    load()
  }, [load])

  const create = async () => {
    setBusy(true)
    try {
      const answer = await exec('create-backup', { BackupName: name.trim() })
      if (answer.ok) {
        addFlash('success', `Backup ${name.trim()} created.`)
        setName('')
        await load()
      } else {
        addFlash('error', failed(answer, 'create the backup'))
      }
    } finally {
      setBusy(false)
    }
  }

  const describe = async (backup) => {
    const answer = await exec('describe-backup', { BackupArn: backup.BackupArn })
    setDetails(
      answer.ok
        ? JSON.stringify(payloadOf(answer).BackupDescription || payloadOf(answer), null, 2)
        : failed(answer, 'describe the backup'),
    )
  }

  const restore = async () => {
    if (!restoring) return
    setBusy(true)
    try {
      const answer = await exec('restore-table-from-backup', {
        BackupArn: restoring.BackupArn,
        TargetTableName: target.trim(),
      })
      if (answer.ok) {
        addFlash('success', `Restore started for ${target.trim()}.`)
        setRestoring(null)
        setTarget('')
      } else {
        addFlash('error', failed(answer, 'restore the table'))
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await exec('delete-backup', { BackupArn: deleting.BackupArn })
      if (answer.ok) {
        addFlash('success', `Backup ${deleting.BackupName || deleting.BackupArn} deleted.`)
        setDeleting(null)
        await load()
      } else {
        addFlash('error', failed(answer, 'delete the backup'))
      }
    } finally {
      setBusy(false)
    }
  }

  const restorePointInTime = async () => {
    setBusy(true)
    try {
      const params = {
        SourceTableName: table.TableName,
        TargetTableName: pitrTarget.trim(),
        UseLatestRestorableTime: useLatest,
      }
      if (!useLatest && restoreTime.trim()) params.RestoreDateTime = restoreTime.trim()
      const answer = await exec('restore-table-to-point-in-time', params)
      if (answer.ok) {
        addFlash('success', `Restore started for ${pitrTarget.trim()}.`)
        setPitrTarget('')
        setRestoreTime('')
      } else {
        addFlash('error', failed(answer, 'restore the table to a point in time'))
      }
    } finally {
      setBusy(false)
    }
  }

  if (!table) return <Container>Reading the table…</Container>

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${backups.length})`}
            actions={<Button iconName="refresh" ariaLabel="Refresh backups" onClick={load} />}
          >
            Backups
          </Header>
        }
      >
        <SpaceBetween size="m">
          <ColumnLayout columns={2}>
            <FormField label="Backup name" constraintText="Required">
              <Input value={name} onChange={({ detail }) => setName(detail.value)} />
            </FormField>
            <Box padding={{ top: 'l' }}>
              <Button
                variant="primary"
                loading={busy}
                disabled={!name.trim()}
                onClick={create}
              >
                Create backup
              </Button>
            </Box>
          </ColumnLayout>
          <Table
            items={backups}
            trackBy={(backup) => backup.BackupArn}
            columnDefinitions={[
              { id: 'name', header: 'Name', cell: (backup) => backup.BackupName },
              { id: 'table', header: 'Table', cell: (backup) => backup.TableName || table.TableName },
              { id: 'status', header: 'Status', cell: (backup) => backup.BackupStatus },
              { id: 'created', header: 'Creation time', cell: (backup) => stamp(backup.BackupCreationDateTime) },
              { id: 'arn', header: 'ARN', cell: (backup) => <span className="mono">{backup.BackupArn}</span> },
              { id: 'size', header: 'Size', cell: (backup) => sizeText(backup.BackupSizeBytes) },
              { id: 'type', header: 'Type', cell: (backup) => backup.BackupType || 'USER' },
              {
                id: 'actions',
                header: '',
                cell: (backup) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant="inline-link" onClick={() => describe(backup)}>
                      Details
                    </Button>
                    <Button
                      variant="inline-link"
                      onClick={() => {
                        setTarget('')
                        setRestoring(backup)
                      }}
                    >
                      Restore
                    </Button>
                    <Button variant="inline-link" onClick={() => setDeleting(backup)}>
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
              },
            ]}
            empty={<Box textAlign="center">No backups</Box>}
            variant="embedded"
          />
        </SpaceBetween>
      </Container>

      <Container header={<Header variant="h2">Restore to a point in time</Header>}>
        <SpaceBetween size="m">
          <Box color="text-body-secondary">
            Restores this table to its latest restorable time or a chosen time. Point-in-time recovery must be enabled.
          </Box>
          <FormField label="Point-in-time target table name" constraintText="Required">
            <Input
              value={pitrTarget}
              onChange={({ detail }) => setPitrTarget(detail.value)}
              placeholder="restored-table"
            />
          </FormField>
          <FormField label="Use latest restorable time">
            <Toggle checked={useLatest} onChange={({ detail }) => setUseLatest(detail.checked)}>
              Restore to the latest restorable time
            </Toggle>
          </FormField>
          {!useLatest && (
            <FormField label="Restore date and time" constraintText="Required">
              <Input
                value={restoreTime}
                onChange={({ detail }) => setRestoreTime(detail.value)}
                placeholder="2026-01-01T00:00:00Z"
              />
            </FormField>
          )}
          <Button
            loading={busy}
            disabled={!pitrTarget.trim() || (!useLatest && !restoreTime.trim())}
            onClick={restorePointInTime}
          >
            Restore to point in time
          </Button>
        </SpaceBetween>
      </Container>

      {details !== null && (
        <Modal visible onDismiss={() => setDetails(null)} header="Backup details" footer={
          <Box float="right">
            <Button onClick={() => setDetails(null)}>Close</Button>
          </Box>
        }>
          <pre className="result-body">{details}</pre>
        </Modal>
      )}
      {restoring && (
        <Modal
          visible
          onDismiss={() => setRestoring(null)}
          header="Restore table"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setRestoring(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!target.trim()}
                  onClick={restore}
                >
                  Restore table
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Target table name" constraintText="Required">
            <Input value={target} onChange={({ detail }) => setTarget(detail.value)} />
          </FormField>
        </Modal>
      )}
      {deleting && (
        <Modal
          visible
          onDismiss={() => setDeleting(null)}
          header="Delete backup?"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(null)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} onClick={remove}>
                  Delete backup
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Box>
            Deleting {deleting.BackupName || deleting.BackupArn} cannot be undone.
          </Box>
        </Modal>
      )}
    </SpaceBetween>
  )
}

function ExportsAndStreams({ table, account, region, exec, addFlash, reload }) {
  const [exports, setExports] = useState([])
  const bucketNames = useBucketNames(account)
  const [bucketChoice, setBucketChoice] = useState(null)
  const [prefix, setPrefix] = useState('')
  const [format, setFormat] = useState({ label: 'DynamoDB JSON', value: 'DYNAMODB_JSON' })
  const [exportDetails, setExportDetails] = useState(null)
  const [destinations, setDestinations] = useState([])
  const [streamArn, setStreamArn] = useState('')
  const [precision, setPrecision] = useState(PRECISIONS[0])
  const [streamView, setStreamView] = useState(STREAM_VIEWS[3])
  const [busy, setBusy] = useState(false)
  const streamRows = useBrowseRows('kinesis', region)
  const streams = useMemo(() => streamOptions(streamRows), [streamRows])

  const load = useCallback(async () => {
    const [exported, listing] = await Promise.all([
      exec('list-exports'),
      exec('describe-kinesis-streaming'),
    ])
    if (exported.ok) setExports(payloadOf(exported).ExportSummaries || [])
    if (listing.ok) setDestinations(payloadOf(listing).KinesisDataStreamDestinations || [])
  }, [exec])

  useEffect(() => {
    load()
    // The table is the page's subject; the export form is not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table])

  useEffect(() => {
    if (!streamArn && streams.length) setStreamArn(streams[0].value)
  }, [streams, streamArn])

  if (!table) return <Container>Reading the table…</Container>

  const exportTable = async () => {
    setBusy(true)
    try {
      const answer = await exec('export-table-to-point-in-time', {
        S3Bucket: bucketChoice?.value || '',
        S3Prefix: prefix.trim(),
        ExportFormat: format.value,
      })
      if (answer.ok) {
        addFlash('success', 'Export started.')
        setBucketChoice(null)
        setPrefix('')
        await load()
      } else {
        addFlash('error', failed(answer, 'export the table'))
      }
    } finally {
      setBusy(false)
    }
  }

  const describeExport = async (summary) => {
    const answer = await exec('describe-export', { ExportArn: summary.ExportArn })
    setExportDetails(
      answer.ok
        ? JSON.stringify(payloadOf(answer).ExportDescription || payloadOf(answer), null, 2)
        : failed(answer, 'describe the export'),
    )
  }

  const changeStream = async (enabled) => {
    setBusy(true)
    try {
      const params = { StreamEnabled: enabled }
      if (enabled) params.StreamViewType = streamView.value
      const answer = await exec('update-table', params)
      if (answer.ok) {
        addFlash('success', enabled ? 'Stream enabled.' : 'Stream disabled.')
        await reload()
      } else {
        addFlash('error', failed(answer, 'update the stream'))
      }
    } finally {
      setBusy(false)
    }
  }

  const destination = async (operation, params = {}) => {
    setBusy(true)
    try {
      const answer = await exec(operation, { StreamArn: streamArn.trim(), ...params })
      if (answer.ok) {
        addFlash('success', 'Streaming destination updated.')
        await load()
      } else {
        addFlash('error', failed(answer, 'update the streaming destination'))
      }
    } finally {
      setBusy(false)
    }
  }

  const streamOn = Boolean(table.StreamSpecification?.StreamEnabled)

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${exports.length})`}
            actions={<Button iconName="refresh" ariaLabel="Refresh exports" onClick={load} />}
          >
            Exports to S3
          </Header>
        }
      >
        <SpaceBetween size="m">
          <ColumnLayout columns={3}>
            <FormField label="S3 bucket" constraintText="Required">
              <Select
                selectedOption={bucketChoice}
                onChange={({ detail }) => setBucketChoice(detail.selectedOption)}
                options={bucketNames.map((name) => ({ label: name, value: name }))}
                placeholder="Choose a bucket (e.g. my-export-bucket)"
                filteringType="auto"
                filteringAriaLabel="Filter S3 buckets"
                empty="No S3 buckets in this account"
              />
            </FormField>
            <FormField label="S3 prefix">
              <Input
                value={prefix}
                onChange={({ detail }) => setPrefix(detail.value)}
                placeholder="exports/2026/"
              />
            </FormField>
            <FormField label="Export format">
              <Select
                selectedOption={format}
                onChange={({ detail }) => setFormat(detail.selectedOption)}
                options={[
                  { label: 'DynamoDB JSON', value: 'DYNAMODB_JSON' },
                  { label: 'Ion', value: 'ION' },
                ]}
              />
            </FormField>
          </ColumnLayout>
          <Button
            variant="primary"
            loading={busy}
            disabled={!bucketChoice?.value}
            onClick={exportTable}
          >
            Export to S3
          </Button>
          <Table
            items={exports}
            trackBy={(row) => row.ExportArn}
            columnDefinitions={[
              { id: 'arn', header: 'Export ARN', cell: (row) => <span className="mono">{row.ExportArn}</span> },
              { id: 'status', header: 'Status', cell: (row) => row.ExportStatus },
              { id: 'type', header: 'Export type', cell: (row) => row.ExportType || 'FULL_EXPORT' },
              {
                id: 'actions',
                header: '',
                cell: (row) => (
                  <Button variant="inline-link" onClick={() => describeExport(row)}>
                    Details
                  </Button>
                ),
              },
            ]}
            empty={<Box textAlign="center">No exports</Box>}
            variant="embedded"
          />
        </SpaceBetween>
      </Container>

      {exportDetails !== null && (
        <Modal visible onDismiss={() => setExportDetails(null)} header="Export details" footer={
          <Box float="right">
            <Button onClick={() => setExportDetails(null)}>Close</Button>
          </Box>
        }>
          <pre className="result-body">{exportDetails}</pre>
        </Modal>
      )}

      <Container header={<Header variant="h2">DynamoDB Streams</Header>}>
        <SpaceBetween size="m">
          <ColumnLayout columns={2} variant="text-grid">
            <div>
              <Box variant="awsui-key-label">Stream status</Box>
              <Box>{streamOn ? 'Enabled' : 'Disabled'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Stream ARN</Box>
              <Box>{table.LatestStreamArn || '\u2014'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">View type</Box>
              <Box>{table.StreamSpecification?.StreamViewType || '\u2014'}</Box>
            </div>
          </ColumnLayout>
          {!streamOn && (
            <FormField label="Stream view type">
              <Select
                selectedOption={streamView}
                onChange={({ detail }) => setStreamView(detail.selectedOption)}
                options={STREAM_VIEWS}
              />
            </FormField>
          )}
          {streamOn ? (
            <Button loading={busy} onClick={() => changeStream(false)}>
              Disable stream
            </Button>
          ) : (
            <Button loading={busy} onClick={() => changeStream(true)}>
              Enable stream
            </Button>
          )}
        </SpaceBetween>
      </Container>

      <Container header={<Header variant="h2">Kinesis streaming destinations</Header>}>
        <SpaceBetween size="m">
          <ResourceArnPicker
            label="Kinesis stream ARN"
            value={streamArn}
            onChange={setStreamArn}
            options={streams}
            placeholder="Choose a stream"
            constraintText="Required"
          />
          <FormField label="Approximate creation date time precision">
            <Select
              selectedOption={precision}
              onChange={({ detail }) => setPrecision(detail.selectedOption)}
              options={PRECISIONS}
            />
          </FormField>
          <SpaceBetween direction="horizontal" size="xs">
            <Button
              loading={busy}
              disabled={!streamArn.trim()}
              onClick={() => destination('enable-kinesis-streaming', { Precision: precision.value })}
            >
              Enable destination
            </Button>
            <Button
              loading={busy}
              disabled={!streamArn.trim()}
              onClick={() => destination('update-kinesis-streaming', { Precision: precision.value })}
            >
              Update destination
            </Button>
            <Button
              loading={busy}
              disabled={!streamArn.trim()}
              onClick={() => destination('disable-kinesis-streaming')}
            >
              Disable destination
            </Button>
            <Button onClick={load}>Refresh destinations</Button>
          </SpaceBetween>
          <Table
            items={destinations}
            trackBy={(row) => row.StreamArn}
            columnDefinitions={[
              { id: 'arn', header: 'Stream ARN', cell: (row) => <span className="mono">{row.StreamArn}</span> },
              { id: 'status', header: 'Status', cell: (row) => row.DestinationStatus },
              {
                id: 'precision',
                header: 'Precision',
                cell: (row) => row.ApproximateCreationDateTimePrecision || 'MILLISECOND',
              },
            ]}
            empty={<Box textAlign="center">No Kinesis streaming destinations.</Box>}
            variant="embedded"
          />
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  )
}

function Permissions({ table, exec, addFlash }) {
  const [policy, setPolicy] = useState('')
  const [revision, setRevision] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const answer = await exec('get-resource-policy')
    if (answer.ok) {
      const body = payloadOf(answer)
      setPolicy(body.Policy || '')
      setRevision(body.RevisionId || '')
      setNotice('')
    } else {
      setPolicy('')
      setRevision('')
      setNotice(answer.error || 'No resource-based policy is attached to this table.')
    }
  }, [exec])

  useEffect(() => {
    load()
  }, [load])

  if (!table) return <Container>Reading the table…</Container>

  const save = async () => {
    setBusy(true)
    try {
      const params = { Policy: policy }
      if (revision) params.ExpectedRevisionId = revision
      const answer = await exec('put-resource-policy', params)
      if (answer.ok) {
        setRevision(payloadOf(answer).RevisionId || revision)
        addFlash('success', 'Resource-based policy saved.')
        await load()
      } else {
        addFlash('error', failed(answer, 'save the resource-based policy'))
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const params = {}
      if (revision) params.ExpectedRevisionId = revision
      const answer = await exec('delete-resource-policy', params)
      if (answer.ok) {
        addFlash('success', 'Resource-based policy deleted.')
        setPolicy('')
        setRevision('')
        await load()
      } else {
        addFlash('error', failed(answer, 'delete the resource-based policy'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Container header={<Header variant="h2">Resource-based policy</Header>}>
      <SpaceBetween size="m">
        {notice && <Alert type="info">{notice}</Alert>}
        <Box>
          The resource-based policy, written in JSON, helps manage access to this DynamoDB table.
        </Box>
        {revision && (
          <Box>
            Revision ID: <span className="mono">{revision}</span>
          </Box>
        )}
        <PolicyEditor
          value={policy}
          onChange={setPolicy}
          label="Resource-based policy"
          rows={12}
          mode="resource"
        />
        <SpaceBetween direction="horizontal" size="xs">
          <Button variant="primary" loading={busy} onClick={save}>
            Save policy
          </Button>
          <Button loading={busy} onClick={remove}>
            Delete policy
          </Button>
          <Button onClick={load}>Reload policy</Button>
        </SpaceBetween>
      </SpaceBetween>
    </Container>
  )
}

function Items({ table, exec, addFlash, loading }) {
  const [mode, setMode] = useState('scan')
  const [keys, setKeys] = useState({})
  const [items, setItems] = useState([])
  const [searchResults, setSearchResults] = useState([])
  const [reading, setReading] = useState(false)
  const [returned, setReturned] = useState(null)
  const [nextKey, setNextKey] = useState(null)
  const [found, setFound] = useState('')
  const [selectedIndex, setSelectedIndex] = useState({ label: '', value: '' })
  const [projectionMode, setProjectionMode] = useState({ label: 'All attributes', value: 'all' })
  const [projectionExpression, setProjectionExpression] = useState('')
  const [filterExpression, setFilterExpression] = useState('')
  const [filterValues, setFilterValues] = useState('')
  const [filterNames, setFilterNames] = useState('')
  const [limit, setLimit] = useState('')
  const [vectorIndex, setVectorIndex] = useState('')
  const [searchVector, setSearchVector] = useState('')
  const [topK, setTopK] = useState('10')
  const [searchCondition, setSearchCondition] = useState('')
  const [putting, setPutting] = useState(false)
  const [itemJson, setItemJson] = useState('{\n  \n}')
  const [updating, setUpdating] = useState(false)
  const [updateKey, setUpdateKey] = useState('')
  const [updateAttrs, setUpdateAttrs] = useState('{\n  \n}')
  const [batching, setBatching] = useState(false)
  const [batchItems, setBatchItems] = useState('[]')
  const [batchDeletes, setBatchDeletes] = useState('[]')
  const [batchGetting, setBatchGetting] = useState(false)
  const [batchKeys, setBatchKeys] = useState('[]')
  const [transactGetting, setTransactGetting] = useState(false)
  const [transactGetItems, setTransactGetItems] = useState('[]')
  const [transactWriting, setTransactWriting] = useState(false)
  const [transactWriteItems, setTransactWriteItems] = useState('[]')
  const [busy, setBusy] = useState(false)

  const indexOptions = useMemo(() => {
    if (!table) return []
    return [
      { label: `Table - ${table.TableName}`, value: '' },
      ...(table.GlobalSecondaryIndexes || []).map((index) => ({
        label: `Index - ${index.IndexName}`,
        value: index.IndexName,
      })),
      ...(table.LocalSecondaryIndexes || []).map((index) => ({
        label: `Index - ${index.IndexName}`,
        value: index.IndexName,
      })),
    ]
  }, [table])

  const vectorOptions = useMemo(
    () => (table?.VectorIndexes || []).map((index) => ({ label: index.IndexName, value: index.IndexName })),
    [table],
  )

  useEffect(() => {
    if (!table) return
    setSelectedIndex({ label: `Table - ${table.TableName}`, value: '' })
    setVectorIndex(table.VectorIndexes?.[0]?.IndexName || '')
  }, [table])

  const activeIndex = useMemo(() => {
    if (!table) return null
    return [...(table.GlobalSecondaryIndexes || []), ...(table.LocalSecondaryIndexes || [])].find(
      (index) => indexName(index) === selectedIndex.value,
    )
  }, [table, selectedIndex.value])

  const readKeyNames = useMemo(() => {
    if (!table) return []
    const schema = activeIndex ? activeIndex.KeySchema || [] : keySchema(table)
    return schema.map((entry) => entry.AttributeName)
  }, [table, activeIndex])

  const keyJson = (values) => {
    const entered = Object.fromEntries(
      Object.entries(values).filter(([, value]) => String(value).trim() !== ''),
    )
    return Object.keys(entered).length ? JSON.stringify(entered) : ''
  }

  const run = useCallback(
    async (fromNext = false) => {
      if (!table) return
      if (mode === 'scan' || mode === 'query') {
        if (mode === 'query' && !keyJson(keys)) return
      }
      setReading(true)
      try {
        let answer
        if (mode === 'vector') {
          answer = await exec('search-vectors', {
            IndexName: vectorIndex,
            SearchVectorJson: searchVector,
            TopK: topK,
            ...(searchCondition.trim() ? { SearchConditionExpression: searchCondition.trim() } : {}),
          })
        } else {
          const params = {}
          if (limit.trim()) params.Limit = limit.trim()
          if (selectedIndex.value) params.IndexName = selectedIndex.value
          if (projectionMode.value === 'specific' && projectionExpression.trim()) {
            params.ProjectionExpression = projectionExpression.trim()
          }
          if (filterExpression.trim()) {
            params.FilterExpression = filterExpression.trim()
            if (filterValues.trim()) params.ExpressionAttributeValuesJson = filterValues.trim()
            if (filterNames.trim()) params.ExpressionAttributeNamesJson = filterNames.trim()
          }
          if (mode === 'query') params.KeyJson = keyJson(keys)
          if (fromNext && nextKey) params.ExclusiveStartKeyJson = JSON.stringify(nextKey)
          answer = await exec(mode === 'query' ? 'query' : 'scan', params)
        }
        if (answer.ok) {
          const body = payloadOf(answer)
          if (mode === 'vector') {
            setSearchResults(body.SearchResults || [])
            setReturned((body.SearchResults || []).length)
            setNextKey(null)
          } else {
            const page = body.Items || []
            setItems((current) => (fromNext ? [...current, ...page] : page))
            setReturned(body.Count ?? page.length)
            setNextKey(body.LastEvaluatedKey || null)
            setSearchResults([])
          }
        } else {
          addFlash(
            'error',
            failed(
              answer,
              mode === 'query'
                ? 'query the table'
                : mode === 'vector'
                  ? 'search vectors'
                  : 'scan the table',
            ),
          )
        }
      } catch (err) {
        addFlash('error', err.message)
      } finally {
        setReading(false)
      }
    },
    [
      table,
      mode,
      keys,
      exec,
      addFlash,
      limit,
      selectedIndex,
      projectionMode,
      projectionExpression,
      filterExpression,
      filterValues,
      filterNames,
      nextKey,
      vectorIndex,
      searchVector,
      topK,
      searchCondition,
    ],
  )

  useEffect(() => {
    run()
    // First read only: the table is the page's subject, not a dependency of the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table])

  const reset = () => {
    setKeys({})
    setItems([])
    setSearchResults([])
    setReturned(null)
    setNextKey(null)
    setFound('')
    setFilterExpression('')
    setFilterValues('')
    setFilterNames('')
    setProjectionExpression('')
    setLimit('')
  }

  const get = async () => {
    setBusy(true)
    try {
      const answer = await exec('get-item', { KeyJson: keyJson(keys) })
      if (answer.ok) {
        const item = payloadOf(answer).Item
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

  const batchGet = async () => {
    setBusy(true)
    try {
      const answer = await exec('batch-get-item', { KeysJson: batchKeys })
      if (answer.ok) {
        setFound(JSON.stringify(payloadOf(answer), null, 2))
        setBatchGetting(false)
      } else {
        addFlash('error', failed(answer, 'get the items'))
      }
    } finally {
      setBusy(false)
    }
  }

  const transactGet = async () => {
    setBusy(true)
    try {
      const answer = await exec('transact-get-items', {
        TransactItemsJson: transactGetItems,
      })
      if (answer.ok) {
        setFound(JSON.stringify(payloadOf(answer), null, 2))
        setTransactGetting(false)
      } else {
        addFlash('error', failed(answer, 'run the transaction read'))
      }
    } finally {
      setBusy(false)
    }
  }

  const transactWrite = async () => {
    setBusy(true)
    try {
      const answer = await exec('transact-write-items', {
        TransactItemsJson: transactWriteItems,
      })
      if (answer.ok) {
        addFlash('success', 'Transaction written.')
        setTransactWriting(false)
        run()
      } else {
        addFlash('error', failed(answer, 'run the transaction write'))
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async (item) => {
    const names = readKeyNames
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
    // The key names and the callback are derived from the table and the read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, readKeyNames])

  const collection = useCollection(items, { pagination: { pageSize: 10 } })

  if (loading || !table) {
    return <Container>Reading the table…</Container>
  }

  const modes = [
    { value: 'scan', label: 'Scan' },
    { value: 'query', label: 'Query' },
  ]
  if (vectorOptions.length) modes.push({ value: 'vector', label: 'Vector search' })

  return (
    <SpaceBetween size="l">
      <Table
        items={[{ id: 'query' }]}
        columnDefinitions={[
          {
            id: 'query',
            header: <span>Scan, query or search items</span>,
            cell: () => (
              <SpaceBetween size="m">
                <RadioGroup
                  value={mode}
                  onChange={({ detail }) => setMode(detail.value)}
                  items={modes}
                />
                {mode !== 'vector' ? (
                  <>
                    <ColumnLayout columns={2}>
                      <FormField label="Select a table or index">
                        <Select
                          selectedOption={selectedIndex}
                          options={indexOptions}
                          onChange={({ detail }) => setSelectedIndex(detail.selectedOption)}
                        />
                      </FormField>
                      <FormField label="Select attribute projection">
                        <Select
                          selectedOption={projectionMode}
                          options={[
                            { label: 'All attributes', value: 'all' },
                            { label: 'Specific attributes', value: 'specific' },
                          ]}
                          onChange={({ detail }) => setProjectionMode(detail.selectedOption)}
                        />
                      </FormField>
                    </ColumnLayout>
                    {projectionMode.value === 'specific' && (
                      <FormField label="Projection expression">
                        <Input
                          value={projectionExpression}
                          onChange={({ detail }) => setProjectionExpression(detail.value)}
                          placeholder="id, value"
                        />
                      </FormField>
                    )}
                    {mode === 'query' && (
                      <ColumnLayout columns={readKeyNames.length || 1}>
                        {readKeyNames.map((entry) => (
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
                    <ColumnLayout columns={3}>
                      <FormField label="Filter expression">
                        <Input
                          value={filterExpression}
                          onChange={({ detail }) => setFilterExpression(detail.value)}
                          placeholder="attribute = :v"
                        />
                      </FormField>
                      <FormField label="Filter values (JSON)">
                        <Input
                          value={filterValues}
                          onChange={({ detail }) => setFilterValues(detail.value)}
                          placeholder='{":v": {"S": "x"}}'
                        />
                      </FormField>
                      <FormField label="Limit">
                        <Input value={limit} onChange={({ detail }) => setLimit(detail.value)} />
                      </FormField>
                    </ColumnLayout>
                    {filterExpression.trim() && (
                      <FormField label="Expression attribute names (JSON)">
                        <Input
                          value={filterNames}
                          onChange={({ detail }) => setFilterNames(detail.value)}
                          placeholder='{"#n": "name"}'
                        />
                      </FormField>
                    )}
                  </>
                ) : (
                  <>
                    <FormField label="Vector index">
                      <Select
                        selectedOption={
                          vectorOptions.find((option) => option.value === vectorIndex) ||
                          vectorOptions[0]
                        }
                        options={vectorOptions}
                        onChange={({ detail }) => setVectorIndex(detail.selectedOption.value)}
                      />
                    </FormField>
                    <ColumnLayout columns={2}>
                      <FormField label="Search vector (JSON)" constraintText="Required">
                        <Input
                          value={searchVector}
                          onChange={({ detail }) => setSearchVector(detail.value)}
                          placeholder="[0.1, 0.2, 0.3]"
                        />
                      </FormField>
                      <FormField label="Top K">
                        <Input value={topK} onChange={({ detail }) => setTopK(detail.value)} />
                      </FormField>
                    </ColumnLayout>
                    <FormField label="Search condition expression">
                      <Input
                        value={searchCondition}
                        onChange={({ detail }) => setSearchCondition(detail.value)}
                      />
                    </FormField>
                  </>
                )}
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    variant="primary"
                    loading={reading}
                    disabled={
                      (mode === 'query' && !keyJson(keys)) ||
                      (mode === 'vector' && (!vectorIndex || !searchVector.trim()))
                    }
                    onClick={() => run(false)}
                  >
                    Run
                  </Button>
                  <Button onClick={reset}>Reset</Button>
                  <Button onClick={get} disabled={mode === 'vector' || !keyJson(keys)}>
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
        <Alert
          type="info"
          header={`${
            mode === 'query' ? 'Query' : mode === 'vector' ? 'Search' : 'Scan'
          } returned ${returned} items`}
          action={
            nextKey ? (
              <Button onClick={() => run(true)}>
                Retrieve next page
              </Button>
            ) : undefined
          }
        >
          {mode === 'query'
            ? 'Only the partition named above is read.'
            : mode === 'vector'
              ? 'Similarity search results from the selected vector index.'
              : 'One page of the table, as the emulator answers it.'}
        </Alert>
      )}

      {found && <pre className="result-body">{found}</pre>}

      {mode === 'vector' ? (
        <Table
          items={searchResults}
          trackBy={(row, index) => `${index}-${JSON.stringify(row.Item)}`}
          columnDefinitions={[
            { id: 'item', header: 'Item', cell: (row) => <pre className="result-body">{JSON.stringify(row.Item, null, 2)}</pre> },
            { id: 'score', header: 'Score', cell: (row) => row.Score },
          ]}
          header={<Header counter={`(${searchResults.length})`}>Search results</Header>}
          empty={<Box textAlign="center">No search results.</Box>}
        />
      ) : (
        <Table
          {...collection.collectionProps}
          items={collection.items}
          columnDefinitions={columns}
          pagination={<Pagination {...collection.paginationProps} />}
          trackBy={(item) => JSON.stringify(readKeyNames.map((entry) => item[entry]))}
          header={
            <Header
              counter={`(${items.length})`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button onClick={() => setBatching(true)}>Batch write</Button>
                  <Button onClick={() => setBatchGetting(true)}>Batch get</Button>
                  <Button onClick={() => setTransactGetting(true)}>Transact get</Button>
                  <Button onClick={() => setTransactWriting(true)}>Transact write</Button>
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
      )}

      {putting && (
        <Modal
          visible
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
        </Modal>
      )}

      {updating && (
        <Modal
          visible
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
      )}

      {batching && (
        <Modal
          visible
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
            <FormField label="Items to put (JSON array of objects)">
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
      )}

      {batchGetting && (
        <Modal
          visible
          onDismiss={() => setBatchGetting(false)}
          header="Batch get"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setBatchGetting(false)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} onClick={batchGet}>
                  Get items
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Keys (JSON array)" constraintText="Required">
            <Textarea
              value={batchKeys}
              onChange={({ detail }) => setBatchKeys(detail.value)}
              rows={6}
            />
          </FormField>
        </Modal>
      )}

      {transactGetting && (
        <Modal
          visible
          onDismiss={() => setTransactGetting(false)}
          header="Transact get"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setTransactGetting(false)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} onClick={transactGet}>
                  Run transaction
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Transact items (JSON array)" constraintText="Required">
            <Textarea
              value={transactGetItems}
              onChange={({ detail }) => setTransactGetItems(detail.value)}
              rows={8}
            />
          </FormField>
        </Modal>
      )}

      {transactWriting && (
        <Modal
          visible
          onDismiss={() => setTransactWriting(false)}
          header="Transact write"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setTransactWriting(false)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} onClick={transactWrite}>
                  Run transaction
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Transact items (JSON array)" constraintText="Required">
            <Textarea
              value={transactWriteItems}
              onChange={({ detail }) => setTransactWriteItems(detail.value)}
              rows={8}
            />
          </FormField>
        </Modal>
      )}
    </SpaceBetween>
  )
}

export function DynamoDBExplore() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { account, region: sessionRegion } = useSession()
  const region = searchParams.get('region') || sessionRegion
  const chosen = searchParams.get('table') || ''
  const { rows } = useTables(account, region)
  const { table, loading, error, exec } = useTable(account, region, chosen)
  const [flash, addFlash] = useFlash()
  const [selection, setSelection] = useState(null)

  const options = rows.map((row) => ({ label: row.name, value: row.name }))
  const selected =
    selection || (chosen ? { label: chosen, value: chosen } : undefined)

  const pick = (option) => {
    setSelection(option)
    navigate(
      `/dynamodb/explore?region=${region}&table=${encodeURIComponent(option.value)}`,
    )
  }

  return (
    <Shell
      breadcrumbs={[dynamoBreadcrumb(region), { text: 'Explore items' }]}
      activeHref="/dynamodb/explore"
    >
      <ContentLayout
        header={
          <Header variant="h1" description="Scan, query or search the items in a table.">
            Explore items
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Container>
            <FormField label="Select a table">
              <Select
                selectedOption={selected}
                options={options}
                onChange={({ detail }) => pick(detail.selectedOption)}
                placeholder="Choose a table"
              />
            </FormField>
          </Container>
          {error && (
            <Alert type="error" header="Could not read this table">
              {error}
            </Alert>
          )}
          {chosen ? (
            <Items table={table} exec={exec} addFlash={addFlash} loading={loading} />
          ) : (
            <Container>
              <Box textAlign="center" color="text-body-secondary">
                Choose a table to explore its items.
              </Box>
            </Container>
          )}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function DynamoDBPartiQL() {
  const { account, region } = useSession()
  const { rows } = useTables(account, region)
  const [flash, addFlash] = useFlash()
  const [statement, setStatement] = useState('')
  const [result, setResult] = useState(null)
  const [resultItems, setResultItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchJson, setBatchJson] = useState('[\n  {"Statement": "SELECT * FROM metrics"}\n]')
  const [transactionOpen, setTransactionOpen] = useState(false)
  const [transactionJson, setTransactionJson] = useState('[\n  {"Statement": "SELECT * FROM metrics"}\n]')

  const runStatement = async () => {
    setBusy(true)
    try {
      const answer = await runDynamo(account, region, 'execute-statement', {
        Statement: statement.trim(),
      })
      if (answer.ok) {
        const body = payloadOf(answer)
        setResult(JSON.stringify(body, null, 2))
        setResultItems(body.Items || [])
      } else {
        setResult(null)
        setResultItems([])
        addFlash('error', failed(answer, 'run the statement'))
      }
    } finally {
      setBusy(false)
    }
  }

  const runBatch = async () => {
    setBusy(true)
    try {
      const answer = await runDynamo(account, region, 'batch-execute-statement', {
        StatementsJson: batchJson,
      })
      if (answer.ok) {
        const body = payloadOf(answer)
        setResult(JSON.stringify(body, null, 2))
        setResultItems([])
        setBatchOpen(false)
      } else {
        addFlash('error', failed(answer, 'run the batch'))
      }
    } finally {
      setBusy(false)
    }
  }

  const runTransaction = async () => {
    setBusy(true)
    try {
      const answer = await runDynamo(account, region, 'execute-transaction', {
        TransactStatementsJson: transactionJson,
      })
      if (answer.ok) {
        const body = payloadOf(answer)
        setResult(JSON.stringify(body, null, 2))
        setResultItems([])
        setTransactionOpen(false)
      } else {
        addFlash('error', failed(answer, 'run the transaction'))
      }
    } finally {
      setBusy(false)
    }
  }

  const columns = useMemo(() => {
    const names = []
    for (const item of resultItems) {
      for (const name of Object.keys(item)) {
        if (!names.includes(name)) names.push(name)
      }
    }
    return names.map((name) => ({
      id: name,
      header: name,
      cell: (item) => <span className="mono">{show(plain(item[name]))}</span>,
    }))
  }, [resultItems])

  return (
    <Shell
      breadcrumbs={[dynamoBreadcrumb(region), { text: 'PartiQL editor' }]}
      activeHref="/dynamodb/partiql"
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Run PartiQL statements against the tables in this account and Region."
          >
            PartiQL editor
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <div className="partiql-layout">
            <div className="partiql-panel">
              <Container fitHeight header={<Header variant="h2" counter={`(${rows.length})`}>Tables</Header>}>
                <div className="partiql-tables">
                  {rows.length ? (
                    <SpaceBetween size="xs">
                      {rows.map((row) => (
                        <Button
                          key={row.name}
                          variant="inline-link"
                          onClick={() => setStatement(`SELECT * FROM "${row.name}"`)}
                        >
                          {row.name}
                        </Button>
                      ))}
                    </SpaceBetween>
                  ) : (
                    <Box color="text-body-secondary">No tables yet.</Box>
                  )}
                </div>
              </Container>
            </div>
            <div className="partiql-panel">
              <Container
                fitHeight
                header={
                  <Header
                    variant="h2"
                    actions={
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button onClick={() => setBatchOpen(true)}>Run batch</Button>
                        <Button onClick={() => setTransactionOpen(true)}>Run transaction</Button>
                      </SpaceBetween>
                    }
                  >
                    Query
                  </Header>
                }
              >
                <SpaceBetween size="m">
                  <FormField label="PartiQL query" constraintText="Required">
                    <Textarea
                      value={statement}
                      onChange={({ detail }) => setStatement(detail.value)}
                      rows={8}
                      placeholder='SELECT * FROM "metrics"'
                    />
                  </FormField>
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      variant="primary"
                      loading={busy}
                      disabled={!statement.trim()}
                      onClick={runStatement}
                    >
                      Run
                    </Button>
                    <Button
                      onClick={() => {
                        setStatement('')
                        setResult(null)
                        setResultItems([])
                      }}
                    >
                      Clear
                    </Button>
                  </SpaceBetween>
                </SpaceBetween>
              </Container>
            </div>
          </div>

          <Container header={<Header variant="h2">Results</Header>}>
            <SpaceBetween size="m">
              <Table
                items={resultItems}
                trackBy={(row, index) => index}
                columnDefinitions={columns}
                empty={<Box textAlign="center">No results. Run a query to get started.</Box>}
                variant="embedded"
              />
              {result && <pre className="result-body">{result}</pre>}
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </ContentLayout>

      {batchOpen && (
        <Modal
          visible
          onDismiss={() => setBatchOpen(false)}
          header="Batch PartiQL"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setBatchOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} onClick={runBatch}>
                  Execute batch
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Statements (JSON array)" constraintText="Required">
            <Textarea
              value={batchJson}
              onChange={({ detail }) => setBatchJson(detail.value)}
              rows={8}
            />
          </FormField>
        </Modal>
      )}

      {transactionOpen && (
        <Modal
          visible
          onDismiss={() => setTransactionOpen(false)}
          header="PartiQL transaction"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setTransactionOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} onClick={runTransaction}>
                  Execute transaction
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Transact statements (JSON array)" constraintText="Required">
            <Textarea
              value={transactionJson}
              onChange={({ detail }) => setTransactionJson(detail.value)}
              rows={8}
            />
          </FormField>
        </Modal>
      )}
    </Shell>
  )
}

export function DynamoDBBackups() {
  const { account, region } = useSession()
  const { rows: tables } = useTables(account, region)
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const [tableChoice, setTableChoice] = useState(null)
  const [backupName, setBackupName] = useState('')
  const [restoring, setRestoring] = useState(null)
  const [target, setTarget] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [details, setDetails] = useState(null)
  const [pitrOpen, setPitrOpen] = useState(false)
  const [sourceChoice, setSourceChoice] = useState(null)
  const [pitrTarget, setPitrTarget] = useState('')
  const [useLatest, setUseLatest] = useState(true)
  const [restoreTime, setRestoreTime] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await runDynamo(account, region, 'list-backups')
      if (answer.ok) {
        setRows(payloadOf(answer).BackupSummaries || [])
      } else {
        addFlash('error', failed(answer, 'list backups'))
        setRows([])
      }
    } finally {
      setLoading(false)
    }
  }, [account, region, addFlash])

  useEffect(() => {
    load()
    // Read once on mount; the table is the page's subject, not a form dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, region])

  const create = async () => {
    setBusy(true)
    try {
      const answer = await runDynamo(account, region, 'create-backup', {
        TableName: tableChoice?.value || '',
        BackupName: backupName.trim(),
      })
      if (answer.ok) {
        addFlash('success', `Backup ${backupName.trim()} created.`)
        setCreating(false)
        setTableChoice(null)
        setBackupName('')
        await load()
      } else {
        addFlash('error', failed(answer, 'create the backup'))
      }
    } finally {
      setBusy(false)
    }
  }

  const describe = async (row) => {
    const answer = await runDynamo(account, region, 'describe-backup', {
      BackupArn: row.BackupArn,
    })
    setDetails(
      answer.ok
        ? JSON.stringify(payloadOf(answer).BackupDescription || payloadOf(answer), null, 2)
        : failed(answer, 'describe the backup'),
    )
  }

  const restore = async () => {
    if (!restoring) return
    setBusy(true)
    try {
      const answer = await runDynamo(account, region, 'restore-table-from-backup', {
        BackupArn: restoring.BackupArn,
        TargetTableName: target.trim(),
      })
      if (answer.ok) {
        addFlash('success', `Restore started for ${target.trim()}.`)
        setRestoring(null)
        setTarget('')
      } else {
        addFlash('error', failed(answer, 'restore the table'))
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await runDynamo(account, region, 'delete-backup', {
        BackupArn: deleting.BackupArn,
      })
      if (answer.ok) {
        addFlash('success', `Backup ${deleting.BackupName || deleting.BackupArn} deleted.`)
        setDeleting(null)
        await load()
      } else {
        addFlash('error', failed(answer, 'delete the backup'))
      }
    } finally {
      setBusy(false)
    }
  }

  const restorePointInTime = async () => {
    setBusy(true)
    try {
      const params = {
        SourceTableName: sourceChoice?.value || '',
        TargetTableName: pitrTarget.trim(),
        UseLatestRestorableTime: useLatest,
      }
      if (!useLatest && restoreTime.trim()) params.RestoreDateTime = restoreTime.trim()
      const answer = await runDynamo(account, region, 'restore-table-to-point-in-time', params)
      if (answer.ok) {
        addFlash('success', `Restore started for ${pitrTarget.trim()}.`)
        setPitrOpen(false)
        setSourceChoice(null)
        setPitrTarget('')
      } else {
        addFlash('error', failed(answer, 'restore the table to a point in time'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell breadcrumbs={[dynamoBreadcrumb(region), { text: 'Backups' }]} activeHref="/dynamodb/backups">
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Backups of the tables in this account and Region."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh backups" onClick={load} />
                <Button onClick={() => setPitrOpen(true)}>Restore to point in time</Button>
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Create backup
                </Button>
              </SpaceBetween>
            }
          >
            Backups
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Table
            items={rows}
            loading={loading}
            loadingText="Reading backups"
            trackBy={(row) => row.BackupArn}
            columnDefinitions={[
              { id: 'name', header: 'Name', cell: (row) => row.BackupName },
              { id: 'table', header: 'Table', cell: (row) => row.TableName },
              { id: 'status', header: 'Status', cell: (row) => row.BackupStatus },
              { id: 'created', header: 'Creation time', cell: (row) => stamp(row.BackupCreationDateTime) },
              { id: 'arn', header: 'ARN', cell: (row) => <span className="mono">{row.BackupArn}</span> },
              { id: 'size', header: 'Size', cell: (row) => sizeText(row.BackupSizeBytes) },
              { id: 'type', header: 'Type', cell: (row) => row.BackupType || 'USER' },
              {
                id: 'actions',
                header: '',
                cell: (row) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant="inline-link" onClick={() => describe(row)}>
                      Details
                    </Button>
                    <Button
                      variant="inline-link"
                      onClick={() => {
                        setTarget('')
                        setRestoring(row)
                      }}
                    >
                      Restore
                    </Button>
                    <Button variant="inline-link" onClick={() => setDeleting(row)}>
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
              },
            ]}
            header={<Header counter={`(${rows.length})`}>Backups</Header>}
            empty={<Box textAlign="center">No backups</Box>}
          />
        </SpaceBetween>
      </ContentLayout>

      {creating && (
        <Modal
          visible
          onDismiss={() => setCreating(false)}
          header="Create backup"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!tableChoice?.value || !backupName.trim()}
                  onClick={create}
                >
                  Create backup
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Table name" constraintText="Required">
              <Select
                selectedOption={tableChoice}
                onChange={({ detail }) => setTableChoice(detail.selectedOption)}
                options={tables.map((row) => ({ label: row.name, value: row.name }))}
                placeholder="Choose a table"
                filteringType="auto"
                filteringAriaLabel="Filter tables"
                empty="No tables in this account and Region"
              />
            </FormField>
            <FormField label="Backup name" constraintText="Required">
              <Input value={backupName} onChange={({ detail }) => setBackupName(detail.value)} />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}

      {restoring && (
        <Modal
          visible
          onDismiss={() => setRestoring(null)}
          header="Restore table"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setRestoring(null)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} disabled={!target.trim()} onClick={restore}>
                  Restore table
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Target table name" constraintText="Required">
            <Input value={target} onChange={({ detail }) => setTarget(detail.value)} />
          </FormField>
        </Modal>
      )}

      {deleting && (
        <Modal
          visible
          onDismiss={() => setDeleting(null)}
          header="Delete backup?"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(null)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} onClick={remove}>
                  Delete backup
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Box>Deleting {deleting.BackupName || deleting.BackupArn} cannot be undone.</Box>
        </Modal>
      )}

      {details !== null && (
        <Modal
          visible
          onDismiss={() => setDetails(null)}
          header="Backup details"
          footer={
            <Box float="right">
              <Button onClick={() => setDetails(null)}>Close</Button>
            </Box>
          }
        >
          <pre className="result-body">{details}</pre>
        </Modal>
      )}

      {pitrOpen && (
        <Modal
          visible
          onDismiss={() => setPitrOpen(false)}
          header="Restore to point in time"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setPitrOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!sourceChoice?.value || !pitrTarget.trim()}
                  onClick={restorePointInTime}
                >
                  Restore to point in time
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Source table name" constraintText="Required">
              <Select
                selectedOption={sourceChoice}
                onChange={({ detail }) => setSourceChoice(detail.selectedOption)}
                options={tables.map((row) => ({ label: row.name, value: row.name }))}
                placeholder="Choose a table"
                filteringType="auto"
                filteringAriaLabel="Filter tables"
                empty="No tables in this account and Region"
              />
            </FormField>
            <FormField label="Target table name" constraintText="Required">
              <Input value={pitrTarget} onChange={({ detail }) => setPitrTarget(detail.value)} />
            </FormField>
            <FormField label="Use latest restorable time">
              <Toggle checked={useLatest} onChange={({ detail }) => setUseLatest(detail.checked)}>
                Restore to the latest restorable time
              </Toggle>
            </FormField>
            {!useLatest && (
              <FormField label="Restore date and time">
                <Input
                  value={restoreTime}
                  onChange={({ detail }) => setRestoreTime(detail.value)}
                  placeholder="2026-01-01T00:00:00Z"
                />
              </FormField>
            )}
          </SpaceBetween>
        </Modal>
      )}
    </Shell>
  )
}

export function DynamoDBExports() {
  const { account, region } = useSession()
  const { rows: tables } = useTables(account, region)
  const bucketNames = useBucketNames(account)
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const [tableChoice, setTableChoice] = useState(null)
  const [bucketChoice, setBucketChoice] = useState(null)
  const [prefix, setPrefix] = useState('')
  const [format, setFormat] = useState({ label: 'DynamoDB JSON', value: 'DYNAMODB_JSON' })
  const [details, setDetails] = useState(null)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await runDynamo(account, region, 'list-exports')
      if (!answer.ok) {
        addFlash('error', failed(answer, 'list exports'))
        setRows([])
        return
      }
      const summaries = payloadOf(answer).ExportSummaries || []
      const described = await Promise.all(
        summaries.map(async (summary) => {
          const detail = await runDynamo(account, region, 'describe-export', {
            ExportArn: summary.ExportArn,
          })
          return { ...summary, description: detail.ok ? payloadOf(detail).ExportDescription || {} : {} }
        }),
      )
      setRows(described)
    } finally {
      setLoading(false)
    }
  }, [account, region, addFlash])

  useEffect(() => {
    load()
    // Read once on mount; the table is the page's subject, not a form dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, region])

  const create = async () => {
    setBusy(true)
    try {
      const answer = await runDynamo(account, region, 'export-table-to-point-in-time', {
        TableName: tableChoice?.value || '',
        S3Bucket: bucketChoice?.value || '',
        S3Prefix: prefix.trim(),
        ExportFormat: format.value,
      })
      if (answer.ok) {
        addFlash('success', 'Export started.')
        setCreating(false)
        setTableChoice(null)
        setBucketChoice(null)
        setPrefix('')
        await load()
      } else {
        addFlash('error', failed(answer, 'start the export'))
      }
    } finally {
      setBusy(false)
    }
  }

  const tableOf = (arn) => {
    const match = String(arn || '').match(/table\/([^/]+)/)
    return match ? match[1] : '\u2014'
  }

  return (
    <Shell breadcrumbs={[dynamoBreadcrumb(region), { text: 'Exports to S3' }]} activeHref="/dynamodb/exports">
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Export jobs from the last 90 days."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh exports" onClick={load} />
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Export to S3
                </Button>
              </SpaceBetween>
            }
          >
            Exports to S3
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Table
            items={rows}
            loading={loading}
            loadingText="Reading exports"
            trackBy={(row) => row.ExportArn}
            columnDefinitions={[
              { id: 'arn', header: 'Export ARN', cell: (row) => <span className="mono">{row.ExportArn}</span> },
              {
                id: 'table',
                header: 'Table name',
                cell: (row) => tableOf(row.description?.TableArn) || tableOf(row.ExportArn),
              },
              {
                id: 'bucket',
                header: 'Destination S3 bucket',
                cell: (row) => row.description?.S3Bucket || '\u2014',
              },
              { id: 'status', header: 'Status', cell: (row) => row.ExportStatus },
              {
                id: 'started',
                header: 'Export job start time',
                cell: (row) => stamp(row.description?.StartTime),
              },
              { id: 'type', header: 'Export type', cell: (row) => row.ExportType || row.description?.ExportType || 'FULL_EXPORT' },
              {
                id: 'actions',
                header: '',
                cell: (row) => (
                  <Button
                    variant="inline-link"
                    onClick={() => setDetails(JSON.stringify(row.description || row, null, 2))}
                  >
                    View details
                  </Button>
                ),
              },
            ]}
            header={<Header counter={`(${rows.length})`}>Exports</Header>}
            empty={<Box textAlign="center">No exports</Box>}
          />
        </SpaceBetween>
      </ContentLayout>

      {creating && (
        <Modal
          visible
          onDismiss={() => setCreating(false)}
          header="Export to S3"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!tableChoice?.value || !bucketChoice?.value}
                  onClick={create}
                >
                  Export to S3
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Table name" constraintText="Required">
              <Select
                selectedOption={tableChoice}
                onChange={({ detail }) => setTableChoice(detail.selectedOption)}
                options={tables.map((row) => ({ label: row.name, value: row.name }))}
                placeholder="Choose a table"
                filteringType="auto"
                filteringAriaLabel="Filter tables"
                empty="No tables in this account and Region"
              />
            </FormField>
            <FormField label="S3 bucket" constraintText="Required">
              <Select
                selectedOption={bucketChoice}
                onChange={({ detail }) => setBucketChoice(detail.selectedOption)}
                options={bucketNames.map((name) => ({ label: name, value: name }))}
                placeholder="Choose a bucket (e.g. my-export-bucket)"
                filteringType="auto"
                filteringAriaLabel="Filter S3 buckets"
                empty="No S3 buckets in this account"
              />
            </FormField>
            <FormField label="S3 prefix">
              <Input
                value={prefix}
                onChange={({ detail }) => setPrefix(detail.value)}
                placeholder="exports/2026/"
              />
            </FormField>
            <FormField label="Export format">
              <Select
                selectedOption={format}
                onChange={({ detail }) => setFormat(detail.selectedOption)}
                options={[
                  { label: 'DynamoDB JSON', value: 'DYNAMODB_JSON' },
                  { label: 'Ion', value: 'ION' },
                ]}
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}

      {details !== null && (
        <Modal
          visible
          onDismiss={() => setDetails(null)}
          header="Export details"
          footer={
            <Box float="right">
              <Button onClick={() => setDetails(null)}>Close</Button>
            </Box>
          }
        >
          <pre className="result-body">{details}</pre>
        </Modal>
      )}
    </Shell>
  )
}

export function DynamoDBImports() {
  const { account, region } = useSession()
  useTables(account, region)
  const bucketNames = useBucketNames(account)
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const [tableName, setTableName] = useState('')
  const [partitionKey, setPartitionKey] = useState('id')
  const [partitionType, setPartitionType] = useState(KEY_TYPES[0])
  const [sortKey, setSortKey] = useState('')
  const [sortType, setSortType] = useState(KEY_TYPES[0])
  const [bucketChoice, setBucketChoice] = useState(null)
  const [prefix, setPrefix] = useState('')
  const [format, setFormat] = useState({ label: 'DynamoDB JSON', value: 'DYNAMODB_JSON' })
  const [details, setDetails] = useState(null)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await runDynamo(account, region, 'list-imports')
      if (answer.ok) setRows(payloadOf(answer).ImportSummaryList || [])
      else {
        addFlash('error', failed(answer, 'list imports'))
        setRows([])
      }
    } finally {
      setLoading(false)
    }
  }, [account, region, addFlash])

  useEffect(() => {
    load()
    // Read once on mount; the table is the page's subject, not a form dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, region])

  const create = async () => {
    setBusy(true)
    try {
      const answer = await runDynamo(account, region, 'import-table', {
        TableName: tableName.trim(),
        PartitionKey: partitionKey.trim(),
        PartitionKeyType: partitionType.value,
        SortKey: sortKey.trim(),
        ...(sortKey.trim() ? { SortKeyType: sortType.value } : {}),
        S3Bucket: bucketChoice?.value || '',
        S3KeyPrefix: prefix.trim(),
        InputFormat: format.value,
      })
      if (answer.ok) {
        addFlash('success', 'Import started.')
        setCreating(false)
        setTableName('')
        setBucketChoice(null)
        setPrefix('')
        await load()
      } else {
        addFlash('error', failed(answer, 'start the import'))
      }
    } finally {
      setBusy(false)
    }
  }

  const describe = async (row) => {
    const answer = await runDynamo(account, region, 'describe-import', {
      ImportArn: row.ImportArn,
    })
    setDetails(
      answer.ok
        ? JSON.stringify(payloadOf(answer).ImportTableDescription || payloadOf(answer), null, 2)
        : failed(answer, 'describe the import'),
    )
  }

  const tableOf = (arn) => {
    const match = String(arn || '').match(/table\/([^/]+)/)
    return match ? match[1] : '\u2014'
  }

  return (
    <Shell breadcrumbs={[dynamoBreadcrumb(region), { text: 'Imports from S3' }]} activeHref="/dynamodb/imports">
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Import jobs from the last 90 days."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh imports" onClick={load} />
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Import from S3
                </Button>
              </SpaceBetween>
            }
          >
            Imports from S3
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Table
            items={rows}
            loading={loading}
            loadingText="Reading imports"
            trackBy={(row) => row.ImportArn}
            columnDefinitions={[
              { id: 'id', header: 'Import ID', cell: (row) => <span className="mono">{row.ImportArn}</span> },
              { id: 'table', header: 'Table', cell: (row) => tableOf(row.TableArn) },
              { id: 'format', header: 'Format', cell: (row) => row.InputFormat || '\u2014' },
              { id: 'status', header: 'Status', cell: (row) => row.ImportStatus },
              { id: 'start', header: 'Import job start time', cell: (row) => stamp(row.StartTime) },
              { id: 'end', header: 'End time', cell: (row) => stamp(row.EndTime) },
              {
                id: 'actions',
                header: '',
                cell: (row) => (
                  <Button variant="inline-link" onClick={() => describe(row)}>
                    View details
                  </Button>
                ),
              },
            ]}
            header={<Header counter={`(${rows.length})`}>Imports</Header>}
            empty={<Box textAlign="center">No imports</Box>}
          />
        </SpaceBetween>
      </ContentLayout>

      {creating && (
        <Modal
          visible
          onDismiss={() => setCreating(false)}
          header="Import from S3"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!tableName.trim() || !partitionKey.trim() || !bucketChoice?.value}
                  onClick={create}
                >
                  Import from S3
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Table name" constraintText="Required">
              <Input
                value={tableName}
                onChange={({ detail }) => setTableName(detail.value)}
                placeholder="metrics-copy"
              />
            </FormField>
            <ColumnLayout columns={2}>
              <FormField label="Partition key" constraintText="Required">
                <Input value={partitionKey} onChange={({ detail }) => setPartitionKey(detail.value)} />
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
              <FormField label="Sort key">
                <Input value={sortKey} onChange={({ detail }) => setSortKey(detail.value)} />
              </FormField>
              <FormField label="Sort key type">
                <Select
                  selectedOption={sortType}
                  onChange={({ detail }) => setSortType(detail.selectedOption)}
                  options={KEY_TYPES}
                />
              </FormField>
            </ColumnLayout>
            <FormField label="S3 bucket" constraintText="Required">
              <Select
                selectedOption={bucketChoice}
                onChange={({ detail }) => setBucketChoice(detail.selectedOption)}
                options={bucketNames.map((name) => ({ label: name, value: name }))}
                placeholder="Choose a bucket (e.g. my-import-bucket)"
                filteringType="auto"
                filteringAriaLabel="Filter S3 buckets"
                empty="No S3 buckets in this account"
              />
            </FormField>
            <FormField label="S3 key prefix">
              <Input
                value={prefix}
                onChange={({ detail }) => setPrefix(detail.value)}
                placeholder="logs/2026/"
              />
            </FormField>
            <FormField label="Input format">
              <Select
                selectedOption={format}
                onChange={({ detail }) => setFormat(detail.selectedOption)}
                options={[
                  { label: 'DynamoDB JSON', value: 'DYNAMODB_JSON' },
                  { label: 'CSV', value: 'CSV' },
                  { label: 'Ion', value: 'ION' },
                ]}
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}

      {details !== null && (
        <Modal
          visible
          onDismiss={() => setDetails(null)}
          header="Import details"
          footer={
            <Box float="right">
              <Button onClick={() => setDetails(null)}>Close</Button>
            </Box>
          }
        >
          <pre className="result-body">{details}</pre>
        </Modal>
      )}
    </Shell>
  )
}

export function DynamoDBSettings() {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [endpoints, setEndpoints] = useState([])
  const [limits, setLimits] = useState(null)
  const [insights, setInsights] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [describedEndpoints, describedLimits, listed] = await Promise.all([
        runDynamo(account, region, 'describe-endpoints'),
        runDynamo(account, region, 'describe-limits'),
        runDynamo(account, region, 'list-contributor-insights'),
      ])
      setEndpoints(describedEndpoints.ok ? payloadOf(describedEndpoints).Endpoints || [] : [])
      setLimits(describedLimits.ok ? payloadOf(describedLimits) : null)
      setInsights(listed.ok ? payloadOf(listed).ContributorInsightsSummaries || [] : [])
      if (!describedEndpoints.ok) addFlash('error', failed(describedEndpoints, 'read endpoints'))
      if (!describedLimits.ok) addFlash('error', failed(describedLimits, 'read limits'))
    } finally {
      setLoading(false)
    }
  }, [account, region, addFlash])

  useEffect(() => {
    load()
    // Read once on mount; the table is the page's subject, not a form dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, region])

  return (
    <Shell breadcrumbs={[dynamoBreadcrumb(region), { text: 'Settings' }]} activeHref="/dynamodb/settings">
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Endpoints, account limits and Contributor Insights."
            actions={
              <Button iconName="refresh" ariaLabel="Refresh settings" onClick={load} />
            }
          >
            Settings
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Container
            header={
              <Header
                variant="h2"
                counter={`(${endpoints.length})`}
                actions={<Button iconName="refresh" ariaLabel="Refresh endpoints" onClick={load} />}
              >
                Service endpoints
              </Header>
            }
          >
            <Table
              items={endpoints}
              loading={loading}
              loadingText="Reading endpoints"
              trackBy={(endpoint) => endpoint.Address}
              columnDefinitions={[
                { id: 'address', header: 'Address', cell: (endpoint) => <CopyValue value={endpoint.Address} label="endpoint address" /> },
                {
                  id: 'cache',
                  header: 'Cache period in minutes',
                  cell: (endpoint) => endpoint.CachePeriodInMinutes,
                },
              ]}
              empty={<Box textAlign="center">No endpoints reported.</Box>}
              variant="embedded"
            />
          </Container>

          <Container header={<Header variant="h2">Account limits</Header>}>
            {limits ? (
              <ColumnLayout columns={4} variant="text-grid">
                <div>
                  <Box variant="awsui-key-label">Account max read capacity units</Box>
                  <Box>{limits.AccountMaxReadCapacityUnits}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Account max write capacity units</Box>
                  <Box>{limits.AccountMaxWriteCapacityUnits}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Table max read capacity units</Box>
                  <Box>{limits.TableMaxReadCapacityUnits}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Table max write capacity units</Box>
                  <Box>{limits.TableMaxWriteCapacityUnits}</Box>
                </div>
              </ColumnLayout>
            ) : (
              <Box color="text-body-secondary">
                {loading ? 'Reading account limits\u2026' : 'No account limits reported.'}
              </Box>
            )}
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                counter={`(${insights.length})`}
                actions={
                  <Button iconName="refresh" ariaLabel="Refresh Contributor Insights" onClick={load} />
                }
              >
                Contributor Insights
              </Header>
            }
          >
            <Table
              items={insights}
              loading={loading}
              loadingText="Reading Contributor Insights"
              trackBy={(row) => `${row.TableName}-${row.IndexName || 'table'}`}
              columnDefinitions={[
                { id: 'table', header: 'Table name', cell: (row) => row.TableName },
                { id: 'index', header: 'Index name', cell: (row) => row.IndexName || '\u2014' },
                { id: 'status', header: 'Status', cell: (row) => row.ContributorInsightsStatus || '\u2014' },
              ]}
              empty={<Box textAlign="center">No Contributor Insights are recorded.</Box>}
              variant="embedded"
            />
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function DynamoDBIntegrations() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [clusters, setClusters] = useState([])
  const [available, setAvailable] = useState(false)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await api.exec(
        {
          account,
          region,
          service: 'elasticache',
          operation: 'describe-cache-clusters',
          params: {},
        },
        { keepErrors: true },
      )
      if (answer?.ok) {
        const body = payloadOf(answer)
        setClusters(body.CacheClusters || body.cache_clusters || [])
        setAvailable(true)
        setNotice('')
      } else {
        setClusters([])
        setAvailable(false)
        setNotice(
          answer?.error ||
            'ElastiCache console actions are not available from this control plane yet.',
        )
      }
    } catch (err) {
      setAvailable(false)
      setNotice(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  const endpoint = (cluster) =>
    cluster.CacheNodes?.[0]?.Endpoint?.Address
      ? `${cluster.CacheNodes[0].Endpoint.Address}:${cluster.CacheNodes[0].Endpoint.Port}`
      : cluster.ConfigurationEndpoint?.Address
        ? `${cluster.ConfigurationEndpoint.Address}:${cluster.ConfigurationEndpoint.Port}`
        : '\u2014'

  return (
    <Shell
      breadcrumbs={[dynamoBreadcrumb(region), { text: 'Integrations' }]}
      activeHref="/dynamodb/integrations"
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Connect DynamoDB tables with other services the emulator answers."
            actions={
              <Button iconName="refresh" ariaLabel="Refresh integrations" onClick={load} />
            }
          >
            Integrations
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">ElastiCache integration</Header>}>
            <SpaceBetween size="m">
              <Box>
                DynamoDB console integrations with ElastiCache manage caches that application
                code reads beside a table. The emulator exposes the cache itself through
                ElastiCache; this view reads the clusters the emulator holds.
              </Box>
              <Button onClick={() => navigate(`/elasticache/home?region=${region}`)}>
                Open ElastiCache
              </Button>
              {!available && !loading && (
                <Alert type="info" header="ElastiCache console actions are not available">
                  ElastiCache console actions are not available from this control plane yet.
                  {notice ? ` ${notice}` : ''}
                </Alert>
              )}
              <Table
                items={clusters}
                loading={loading}
                loadingText="Reading caches"
                trackBy={(cluster) => cluster.CacheClusterId}
                columnDefinitions={[
                  { id: 'id', header: 'Cache name', cell: (cluster) => cluster.CacheClusterId },
                  { id: 'engine', header: 'Engine', cell: (cluster) => cluster.Engine || '\u2014' },
                  { id: 'version', header: 'Engine version', cell: (cluster) => cluster.EngineVersion || '\u2014' },
                  { id: 'status', header: 'Status', cell: (cluster) => cluster.CacheClusterStatus || '\u2014' },
                  { id: 'endpoint', header: 'Endpoint', cell: (cluster) => <CopyValue value={endpoint(cluster)} label="endpoint" /> },
                ]}
                empty={
                  <Box textAlign="center">
                    {available ? 'No ElastiCache clusters yet.' : 'No caches can be read.'}
                  </Box>
                }
                variant="embedded"
              />
            </SpaceBetween>
          </Container>

          <Container header={<Header variant="h2">Not offered by the emulator</Header>}>
            <SpaceBetween size="s">
              <Box>
                <strong>DAX clusters</strong> have no emulator operations, so there is no cluster
                view or create flow.
              </Box>
              <Box>
                <strong>Zero-ETL integrations</strong> (OpenSearch, Redshift and S3) have no
                emulator operations, so the integrations table is not drawn.
              </Box>
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
