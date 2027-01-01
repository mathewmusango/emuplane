// CloudWatch Logs: the group list, a group's streams, events, filters and tags.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Autosuggest from '@cloudscape-design/components/autosuggest'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Multiselect from '@cloudscape-design/components/multiselect'
import SegmentedControl from '@cloudscape-design/components/segmented-control'
import TextInput from '@cloudscape-design/components/input'
import Input from '../components/SuggestionInput'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import Toggle from '@cloudscape-design/components/toggle'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import KeyValueEditor from '../components/KeyValueEditor'
import KmsKeyInput from '../components/KmsKeyInput'
import ArnValue from '../components/ArnValue'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { emptyTagRows, filledTagRows, tagRowsToText } from '../tags'
import { supports } from '../emulatorSupport'
import './cloudwatch-logs.css'

// A refusal from the emulator is a result on these pages: read `ok` rather than catching the status.
export const run = (payload) => api.exec(payload, { keepErrors: true })

export const RANGES = [
  { label: 'Last 15 minutes', value: '15' },
  { label: 'Last hour', value: '60' },
  { label: 'Last 24 hours', value: '1440' },
  { label: 'Last 7 days', value: '10080' },
  { label: 'Last 30 days', value: '43200' },
  { label: 'All retained', value: '0' },
]

export const RETENTION_OPTIONS = [
  { value: '0', label: 'Never expire' },
  ...[
    1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922,
    3288, 3653,
  ].map((days) => ({ value: String(days), label: days === 1 ? '1 day' : `${days} days` })),
]
const NEVER_EXPIRE = RETENTION_OPTIONS[0]
const GROUP_NAME = /^[.\-_/#A-Za-z0-9]{1,512}$/

export const LOG_GROUP_CLASSES = [
  { value: 'STANDARD', label: 'Standard' },
  { value: 'INFREQUENT_ACCESS', label: 'Infrequent Access' },
]
const STANDARD_CLASS = LOG_GROUP_CLASSES[0]
const CLASS_LABELS = { ...Object.fromEntries(LOG_GROUP_CLASSES.map((o) => [o.value, o.label])), DELIVERY: 'Delivery' }

export function logClassLabel(value) {
  return CLASS_LABELS[value] || 'Standard'
}

const ORDER_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
]
const NEWEST_FIRST = ORDER_OPTIONS[0]

export function payloadOf(answer) {
  try {
    return JSON.parse(answer.body || '{}')
  } catch {
    return {}
  }
}

export function reply(answer, what) {
  if (answer.ok) return null
  return `Could not ${what}: ${answer.error || `HTTP ${answer.status}`}.`
}

function millis(value) {
  const number = Number(value)
  if (!number) return 0
  return number < 1e12 ? number * 1000 : number
}

export function stamp(value) {
  const number = millis(value)
  if (!number) return '\u2014'
  return `${new Date(number).toISOString().replace('T', ' ').slice(0, 23)} UTC`
}

export function bytes(value) {
  const number = Number(value)
  if (!number) return '\u2014'
  if (number < 1024) return `${number} bytes`
  if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KB`
  return `${(number / 1024 / 1024).toFixed(1)} MB`
}

export function retention(value) {
  return value ? `${value} days` : 'Never expire'
}

export function useFlash() {
  const [flash, setFlash] = useState([])
  const add = useCallback((type, content) => {
    const id = `flash-${Date.now()}-${Math.random().toString(16).slice(2)}`
    setFlash((all) => [
      ...all,
      {
        id,
        type,
        content,
        dismissible: true,
        onDismiss: () => setFlash((items) => items.filter((item) => item.id !== id)),
      },
    ])
  }, [])
  return [flash, add]
}

export function LogGroups() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [selected, setSelected] = useState([])
  const [exact, setExact] = useState(false)
  const [tab, setTab] = useState('groups')
  const [bulk, setBulk] = useState(null)
  const [bulkDays, setBulkDays] = useState(NEVER_EXPIRE)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'describe-log-groups',
        params: {},
      })
      const groups = payloadOf(answer).logGroups || []
      setRows(groups)
      setSelected((current) =>
        current
          .map((item) => groups.find((entry) => entry.logGroupName === item.logGroupName))
          .filter(Boolean),
      )
      setError(reply(answer, 'read log groups') || '')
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

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await run({ account, region, service: 'logs', operation, params })
      const problem = reply(answer, done)
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', `${done.charAt(0).toUpperCase()}${done.slice(1)}.`)
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }


  const bulkDelete = async () => {
    setBusy(true)
    const names = selected.map((item) => item.logGroupName)
    const failed = []
    try {
      for (const logGroupName of names) {
        const answer = await run({
          account,
          region,
          service: 'logs',
          operation: 'delete-log-group',
          params: { logGroupName },
        })
        if (!answer.ok) {
          failed.push(`${logGroupName}: ${answer.error || `HTTP ${answer.status}`}`)
        }
      }
      if (failed.length) {
        addFlash('error', `Could not delete ${failed.length} log group(s): ${failed.join('; ')}`)
      } else {
        addFlash('success', `Deleted ${names.length} log group${names.length === 1 ? '' : 's'}.`)
      }
      setBulk(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const bulkRetention = async () => {
    setBusy(true)
    const days = Number(bulkDays.value)
    const names = selected.map((item) => item.logGroupName)
    const failed = []
    try {
      for (const logGroupName of names) {
        const answer = await run({
          account,
          region,
          service: 'logs',
          operation: days > 0 ? 'put-retention' : 'delete-retention',
          params: days > 0 ? { logGroupName, retentionInDays: days } : { logGroupName },
        })
        if (!answer.ok) {
          failed.push(`${logGroupName}: ${answer.error || `HTTP ${answer.status}`}`)
        }
      }
      if (failed.length) {
        addFlash('error', `Could not set retention on ${failed.length} log group(s): ${failed.join('; ')}`)
      } else if (days > 0) {
        addFlash('success', `Set retention to ${days} days on ${names.length} log group(s).`)
      } else {
        addFlash('success', `Cleared the retention policy on ${names.length} log group(s).`)
      }
      setBulk(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const openGroupTab = (tab, create) => {
    const group = selected.length === 1 ? selected[0] : null
    if (!group) return
    const query = new URLSearchParams({ region, tab })
    if (create) query.set('create', create)
    navigate(
      `/cloudwatch/log-groups/${encodeURIComponent(group.logGroupName)}?${query.toString()}`,
    )
  }

  const viewInsights = () => {
    const names = selected.map((item) => item.logGroupName).join(',')
    navigate(`/cloudwatch/logs-insights?region=${region}&logGroups=${encodeURIComponent(names)}`)
  }

  const startTailing = async () => {
    const group = selected.length === 1 ? selected[0] : null
    if (!group) return
    const answer = await run({
      account,
      region,
      service: 'logs',
      operation: 'describe-log-streams',
      params: { logGroupName: group.logGroupName },
    })
    const streams = payloadOf(answer).logStreams || []
    if (!streams.length) {
      addFlash('info', `No streams in ${group.logGroupName} yet; a writer creates them.`)
      return
    }
    const newest = [...streams].sort(
      (left, right) => Number(right.lastEventTimestamp || 0) - Number(left.lastEventTimestamp || 0),
    )[0]
    navigate(
      `/cloudwatch/log-groups/${encodeURIComponent(group.logGroupName)}/streams/${encodeURIComponent(newest.logStreamName)}?region=${region}&live=1`,
    )
  }

  const matchesGroup = (item, text) => {
    const needle = String(text || '').trim().toLowerCase()
    if (!needle) return true
    const name = String(item.logGroupName || '').toLowerCase()
    return exact ? name === needle : name.includes(needle)
  }

  const actionItems = [
    { id: 'delete', text: 'Delete log group(s)', disabled: selected.length === 0 },
    { id: 'deletion-protection', text: 'Edit deletion protection', disabled: true },
    { id: 'retention', text: 'Edit retention setting(s)', disabled: selected.length === 0 },
    { id: 'data-protection', text: 'Create data protection policy', disabled: true },
    {
      id: 'create-metric-filter',
      text: 'Create metric filter',
      disabled: selected.length !== 1,
    },
    { id: 'syslog', text: 'Create syslog configuration', disabled: true },
    { id: 'contributor-insights', text: 'Create contributor insights rules', disabled: true },
    { id: 'anomaly-detection', text: 'Anomaly detection', disabled: true },
    {
      id: 'create-subscription-filter',
      text: 'Subscription filters',
      disabled: selected.length !== 1,
    },
    { id: 'export-s3', text: 'Export data to Amazon S3', disabled: true },
    { id: 'view-exports', text: 'View all exports to Amazon S3', disabled: true },
  ]

  const onAction = ({ detail }) => {
    if (detail.id === 'create-metric-filter') openGroupTab('metric-filters', 'metric-filter')
    else if (detail.id === 'create-subscription-filter') {
      openGroupTab('subscription-filters', 'subscription-filter')
    } else if (detail.id === 'retention') {
      setBulkDays(NEVER_EXPIRE)
      setBulk({ kind: 'retention' })
    } else if (detail.id === 'delete') {
      setBulk({ kind: 'delete' })
    }
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Logs' },
        { text: 'Log management' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Log groups in this account and the region the console is reading. A writer creates the group and its streams; the console sets retention and reads the events."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <ButtonDropdown
                  items={actionItems}
                  onItemClick={onAction}
                  disabled={selected.length === 0}
                >
                  Actions
                </ButtonDropdown>
                <Button disabled={selected.length === 0} onClick={viewInsights}>
                  View in Logs Insights
                </Button>
                <Button disabled={selected.length !== 1} onClick={startTailing}>
                  Start tailing
                </Button>
                <Button
                  variant="primary"
                  onClick={() => navigate(`/cloudwatch/log-groups/create?region=${region}`)}
                >
                  Create log group
                </Button>
              </SpaceBetween>
            }
          >
            Log groups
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
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'groups',
                label: 'Log groups',
                content: (
          <ConsoleTable
            tableId="logs-groups"
            items={rows}
            paginated
            itemNoun="log groups"
            preferencesTitle="Log group preferences"
            filterPlaceholder="Filter log groups by name"
            filterFunction={matchesGroup}
            filterAddon={
              <Toggle
                checked={exact}
                onChange={({ detail }) => setExact(detail.checked)}
              >
                Exact match
              </Toggle>
            }
            loading={loading}
            loadingText="Reading log groups"
            trackBy={(item) => item.logGroupName}
            selectionType="multi"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Log group',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/cloudwatch/log-groups/${encodeURIComponent(item.logGroupName)}?region=${region}`,
                      )
                    }
                  >
                    {item.logGroupName}
                  </Button>
                ),
                sortingField: 'logGroupName',
              },
              {
                id: 'class',
                header: 'Log class',
                cell: (item) => logClassLabel(item.logGroupClass),
                sortingValue: (item) => logClassLabel(item.logGroupClass),
                width: 150,
              },
              {
                id: 'anomaly',
                header: 'Anomaly detection',
                cell: (item) =>
                  item.anomalyDetectionEnabled === true
                    ? 'On'
                    : item.anomalyDetectionEnabled === false
                      ? 'Off'
                      : '\u2014',
                width: 150,
              },
              {
                id: 'protection',
                header: 'Deletion protection',
                cell: (item) =>
                  item.deletionProtectionEnabled === true
                    ? 'On'
                    : item.deletionProtectionEnabled === false
                      ? 'Off'
                      : '\u2014',
                sortingValue: (item) => (item.deletionProtectionEnabled ? 1 : 0),
                width: 170,
              },
              {
                id: 'bearer',
                header: 'Bearer token',
                cell: (item) =>
                  item.bearerTokenAuthenticationEnabled === true
                    ? 'On'
                    : item.bearerTokenAuthenticationEnabled === false
                      ? 'Off'
                      : '\u2014',
                width: 130,
              },
              {
                id: 'data-protection',
                header: 'Data protection',
                cell: (item) => item.dataProtectionStatus || '\u2014',
                width: 150,
              },
              {
                id: 'account-retention',
                header: 'Account retention',
                cell: (item) => item.retentionPolicyName || '\u2014',
                width: 160,
              },
              {
                id: 'retention',
                header: 'Retention',
                cell: (item) => retention(item.retentionInDays),
                sortingValue: (item) => item.retentionInDays || 0,
                width: 150,
              },
              {
                id: 'stored',
                header: 'Stored',
                cell: (item) => bytes(item.storedBytes),
                sortingValue: (item) => item.storedBytes || 0,
                width: 130,
              },
              {
                id: 'filters',
                header: 'Metric filters',
                cell: (item) => item.metricFilterCount || 0,
                sortingValue: (item) => item.metricFilterCount || 0,
                width: 130,
              },
              {
                id: 'created',
                header: 'Created',
                cell: (item) => stamp(item.creationTime),
                sortingValue: (item) => millis(item.creationTime),
                width: 220,
              },
              {
                id: 'actions',
                header: '',
                cell: (item) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <CopyToClipboard
                      variant="icon"
                      textToCopy={
                        item.arn ||
                        item.logGroupArn ||
                        `arn:aws:logs:${region}:${account}:log-group:${item.logGroupName}`
                      }
                      copyButtonAriaLabel="Copy ARN"
                      copySuccessText="Log group ARN copied"
                      copyErrorText="Could not copy the ARN"
                      onCopySuccess={() => addFlash('success', 'Log group ARN copied.')}
                      onCopyFailure={() => addFlash('error', 'Could not copy the ARN.')}
                    />
                    <ButtonDropdown
                      items={RETENTION_OPTIONS.map((option) => ({
                        id: option.value,
                        text: option.label,
                      }))}
                      onItemClick={({ detail }) =>
                        act(
                          detail.id === '0' ? 'delete-retention' : 'put-retention',
                          detail.id === '0'
                            ? { logGroupName: item.logGroupName }
                            : { logGroupName: item.logGroupName, retentionInDays: Number(detail.id) },
                          detail.id === '0'
                            ? 'cleared the retention policy'
                            : 'set the retention policy',
                        )
                      }
                    >
                      Retention
                    </ButtonDropdown>
                    <Button
                      variant="inline-link"
                      onClick={() => setModal({ kind: 'delete', group: item })}
                    >
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
                width: 250,
              },
            ]}
            header={
              <Header
                counter={
                  selected.length ? `(${selected.length}/${rows.length})` : `(${rows.length})`
                }
              >
                Log groups
              </Header>
            }
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">
                    No log groups in this account.
                  </Box>
                  <Button iconName="refresh" onClick={load}>
                    Refresh
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
                ),
              },
              {
                id: 'data-sources',
                label: 'Data sources',
                content: <DataSourcesPanel onFlash={addFlash} />,
              },
              {
                id: 'summary',
                label: 'Summary',
                content: <LogSummaryPanel rows={rows} loading={loading} />,
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>

      <ConfirmModal
        visible={bulk?.kind === 'delete'}
        busy={busy}
        title="Delete the log groups"
        body={`Delete ${selected.length} log group${selected.length === 1 ? '' : 's'}? Their streams and events go with them.`}
        action="Delete"
        onClose={() => setBulk(null)}
        onSave={bulkDelete}
      />
      <Modal
        visible={bulk?.kind === 'retention'}
        onDismiss={() => setBulk(null)}
        header="Edit retention setting(s)"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setBulk(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={bulkRetention}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Set the retention for {selected.length} selected log group
            {selected.length === 1 ? '' : 's'}.
          </Box>
          <FormField label="Retention setting">
            <Select
              selectedOption={bulkDays}
              options={RETENTION_OPTIONS}
              onChange={({ detail }) => setBulkDays(detail.selectedOption)}
            />
          </FormField>
        </SpaceBetween>
      </Modal>
      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the log group"
        body={`Delete ${modal?.group?.logGroupName}? Its streams and events go with it.`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() => act('delete-log-group', { logGroupName: modal.group.logGroupName }, 'deleted the log group')}
      />
    </Shell>
  )
}

function DataSourcesPanel({ onFlash }) {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'describe-delivery-sources',
        params: {},
      })
      setRows(payloadOf(answer).deliverySources || [])
      const problem = reply(answer, 'read data sources')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, region, onFlash])

  useEffect(() => {
    load()
  }, [load])

  return (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${rows.length})`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh data sources" onClick={load} />
              <Button onClick={() => navigate(`/cloudwatch/log-delivery?region=${region}`)}>
                Manage log delivery
              </Button>
            </SpaceBetween>
          }
        >
          Data sources
        </Header>
      }
    >
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading data sources"
        trackBy={(item) => item.name || item.arn}
        columnDefinitions={[
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          {
            id: 'arn',
            header: 'ARN',
            cell: (item) => (
              <ArnValue
                value={item.arn}
                label="Data source ARN"
                onCopy={(text, tone) => onFlash(tone || 'success', text)}
              />
            ),
          },
          { id: 'service', header: 'Service', cell: (item) => item.service || '\u2014' },
          { id: 'logType', header: 'Log type', cell: (item) => item.logType || '\u2014' },
          {
            id: 'resources',
            header: 'Resource ARNs',
            cell: (item) =>
              (item.resourceArns || []).length ? (
                <SpaceBetween size="xxs">
                  {item.resourceArns.map((arn) => (
                    <ArnValue
                      key={arn}
                      value={arn}
                      label="Resource ARN"
                      onCopy={(text, tone) => onFlash(tone || 'success', text)}
                    />
                  ))}
                </SpaceBetween>
              ) : (
                '\u2014'
              ),
          },
        ]}
        empty={
          <Box textAlign="center">
            No log data sources; vended-log delivery sources appear here.
          </Box>
        }
      />
    </Container>
  )
}

function LogSummaryPanel({ rows, loading }) {
  const stored = rows.reduce((total, item) => total + Number(item.storedBytes || 0), 0)
  const withFilters = rows.filter((item) => Number(item.metricFilterCount || 0) > 0).length
  const protectedCount = rows.filter((item) => item.deletionProtectionEnabled).length
  const classes = useMemo(() => {
    const tally = new Map()
    for (const row of rows) {
      const label = logClassLabel(row.logGroupClass)
      tally.set(label, (tally.get(label) || 0) + 1)
    }
    return [...tally.entries()].map(([label, count]) => ({ label, count }))
  }, [rows])
  const retentionRows = useMemo(() => {
    const tally = new Map()
    for (const row of rows) {
      const label = retention(row.retentionInDays)
      tally.set(label, (tally.get(label) || 0) + 1)
    }
    return [...tally.entries()].map(([label, count]) => ({ label, count }))
  }, [rows])

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Summary</Header>}>
        <ColumnLayout columns={4} variant="text-grid">
          <div>
            <Box variant="awsui-key-label">Log groups</Box>
            <Box fontSize="heading-l" fontWeight="bold">
              {rows.length}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Stored log data</Box>
            <Box fontSize="heading-l" fontWeight="bold">
              {bytes(stored)}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Groups with metric filters</Box>
            <Box fontSize="heading-l" fontWeight="bold">
              {withFilters}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">Deletion protection on</Box>
            <Box fontSize="heading-l" fontWeight="bold">
              {protectedCount}
            </Box>
          </div>
        </ColumnLayout>
      </Container>
      <ColumnLayout columns={2}>
        <Container header={<Header variant="h2">Log classes</Header>}>
          <Table
            items={classes}
            loading={loading}
            trackBy={(item) => item.label}
            columnDefinitions={[
              { id: 'label', header: 'Log class', cell: (item) => item.label },
              { id: 'count', header: 'Log groups', cell: (item) => item.count, width: 120 },
            ]}
            empty={<Box textAlign="center">No log groups.</Box>}
          />
        </Container>
        <Container header={<Header variant="h2">Retention</Header>}>
          <Table
            items={retentionRows}
            loading={loading}
            trackBy={(item) => item.label}
            columnDefinitions={[
              { id: 'label', header: 'Retention', cell: (item) => item.label },
              { id: 'count', header: 'Log groups', cell: (item) => item.count, width: 120 },
            ]}
            empty={<Box textAlign="center">No log groups.</Box>}
          />
        </Container>
      </ColumnLayout>
    </SpaceBetween>
  )
}

export function LogGroup() {
  const { name } = useParams()
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const createParam = searchParams.get('create')
  const [tab, setTab] = useState(tabParam || 'streams')
  const [flash, addFlash] = useFlash()
  const [group, setGroup] = useState(null)
  const [streams, setStreams] = useState([])
  const [subFilters, setSubFilters] = useState(0)
  const [selected, setSelected] = useState([])
  const [exact, setExact] = useState(false)
  const [modal, setModal] = useState(null)
  const [busy, setBusy] = useState(false)
  const [streamName, setStreamName] = useState('')
  const [streamPrefix, setStreamPrefix] = useState('')
  const [prefixDraft, setPrefixDraft] = useState('')
  const [retentionOption, setRetentionOption] = useState(NEVER_EXPIRE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (tabParam) setTab(tabParam)
  }, [tabParam])

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [groups, listed, subscriptions] = await Promise.all([
        run({ account, region, service: 'logs', operation: 'describe-log-groups', params: {} }),
        run({
          account,
          region,
          service: 'logs',
          operation: 'describe-log-streams',
          params: {
            logGroupName: name,
            ...(streamPrefix.trim() ? { logStreamNamePrefix: streamPrefix.trim() } : {}),
          },
        }),
        run({
          account,
          region,
          service: 'logs',
          operation: 'describe-subscription-filters',
          params: { logGroupName: name },
        }),
      ])
      const found = (payloadOf(groups).logGroups || []).find(
        (entry) => entry.logGroupName === name,
      )
      setGroup(found || null)
      const nextStreams = payloadOf(listed).logStreams || []
      setStreams(nextStreams)
      setSelected((current) =>
        current
          .map((item) =>
            nextStreams.find((entry) => entry.logStreamName === item.logStreamName),
          )
          .filter(Boolean),
      )
      setSubFilters((payloadOf(subscriptions).subscriptionFilters || []).length)
      setError(reply(listed, 'read the streams') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, name, streamPrefix])

  useEffect(() => {
    load()
  }, [load])

  const groupArn = (
    group?.arn ||
    group?.logGroupArn ||
    `arn:aws:logs:${region}:${account}:log-group:${name}`
  ).replace(/:\*$/, '')

  const openStream = (streamNameValue) =>
    navigate(
      `/cloudwatch/log-groups/${encodeURIComponent(name)}/streams/${encodeURIComponent(streamNameValue)}?region=${region}`,
    )

  const openTab = (nextTab, create) => {
    const query = new URLSearchParams({ region, tab: nextTab })
    if (create) query.set('create', create)
    navigate(`/cloudwatch/log-groups/${encodeURIComponent(name)}?${query.toString()}`)
  }

  const viewInsights = () =>
    navigate(`/cloudwatch/logs-insights?region=${region}&logGroups=${encodeURIComponent(name)}`)

  const startTailing = async () => {
    if (!streams.length) {
      addFlash('info', 'No streams in this log group yet; a writer creates them.')
      return
    }
    const newest = [...streams].sort(
      (left, right) => Number(right.lastEventTimestamp || 0) - Number(left.lastEventTimestamp || 0),
    )[0]
    navigate(
      `/cloudwatch/log-groups/${encodeURIComponent(name)}/streams/${encodeURIComponent(newest.logStreamName)}?region=${region}&live=1`,
    )
  }

  const saveRetention = async () => {
    setBusy(true)
    try {
      const days = Number(retentionOption.value)
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: days > 0 ? 'put-retention' : 'delete-retention',
        params: days > 0 ? { logGroupName: name, retentionInDays: days } : { logGroupName: name },
      })
      const failure = reply(answer, days > 0 ? 'set the retention policy' : 'clear the retention policy')
      if (failure) {
        addFlash('error', failure)
        return
      }
      addFlash('success', days > 0 ? 'Retention policy saved.' : 'Retention policy cleared.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const deleteGroup = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'delete-log-group',
        params: { logGroupName: name },
      })
      const failure = reply(answer, 'delete the log group')
      if (failure) {
        addFlash('error', failure)
        return
      }
      navigate(`/cloudwatch/log-groups?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  const createStream = async () => {
    const trimmed = streamName.trim()
    if (!trimmed) return
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'create-log-stream',
        params: { logGroupName: name, logStreamName: trimmed },
      })
      const failure = reply(answer, 'create the log stream')
      if (failure) {
        addFlash('error', failure)
        return
      }
      addFlash('success', 'Created the log stream.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const deleteStreams = async () => {
    setBusy(true)
    const failed = []
    try {
      for (const entry of selected) {
        const answer = await run({
          account,
          region,
          service: 'logs',
          operation: 'delete-log-stream',
          params: { logGroupName: name, logStreamName: entry.logStreamName },
        })
        if (!answer.ok) {
          failed.push(`${entry.logStreamName}: ${answer.error || `HTTP ${answer.status}`}`)
        }
      }
      if (failed.length) {
        addFlash('error', `Could not delete ${failed.length} log stream(s): ${failed.join('; ')}`)
      } else {
        addFlash(
          'success',
          `Deleted ${selected.length} log stream${selected.length === 1 ? '' : 's'}.`,
        )
      }
      setSelected([])
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const matchesStream = (item, text) => {
    const needle = String(text || '').trim().toLowerCase()
    if (!needle) return true
    const streamValue = String(item.logStreamName || '').toLowerCase()
    return exact ? streamValue === needle : streamValue.includes(needle)
  }

  const groupActions = [
    { id: 'delete', text: 'Delete log group' },
    { id: 'deletion-protection', text: 'Edit deletion protection', disabled: true },
    { id: 'bearer-token', text: 'Edit bearer token authentication', disabled: true },
    { id: 'retention', text: 'Edit retention setting' },
    { id: 'subscription-filter', text: 'Subscription filters' },
    { id: 'data-protection', text: 'Create data protection policy', disabled: true },
    { id: 'metric-filter', text: 'Create metric filter' },
    { id: 'syslog', text: 'Create syslog configuration', disabled: true },
    { id: 'contributor-insights', text: 'Create Contributor Insights rule', disabled: true },
    { id: 'export-s3', text: 'Export data to Amazon S3', disabled: true },
    { id: 'view-exports', text: 'View all exports to Amazon S3', disabled: true },
  ]

  const onGroupAction = ({ detail }) => {
    if (detail.id === 'delete') setModal({ kind: 'delete-group' })
    else if (detail.id === 'retention') {
      setRetentionOption(
        RETENTION_OPTIONS.find((option) => Number(option.value) === Number(group?.retentionInDays)) ||
          NEVER_EXPIRE,
      )
      setModal({ kind: 'retention' })
    } else if (detail.id === 'metric-filter') {
      navigate(
        `/cloudwatch/log-groups/${encodeURIComponent(name)}/metric-filters/create?region=${region}`,
      )
    } else if (detail.id === 'subscription-filter') {
      openTab('subscription-filters', 'subscription-filter')
    }
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Log management', href: `/cloudwatch/log-groups?region=${region}` },
        { text: name },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={group ? `Retention: ${retention(group.retentionInDays)}` : 'A log group.'}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <ButtonDropdown items={groupActions} onItemClick={onGroupAction}>
                  Actions
                </ButtonDropdown>
                <Button onClick={viewInsights}>View in Logs Insights</Button>
                <Button onClick={startTailing}>Start tailing</Button>
                <Button onClick={viewInsights}>Search log group</Button>
              </SpaceBetween>
            }
          >
            {name}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read this log group">
              {error}
            </Alert>
          )}

          <Container header={<Header variant="h2">Log group details</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Log class</Box>
                <span>{logClassLabel(group?.logGroupClass)}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Log group ARN</Box>
                <ArnValue
                  value={groupArn}
                  label="Log group ARN"
                  onCopy={(text, tone) => addFlash(tone || 'success', text)}
                />
              </div>
              <div>
                <Box variant="awsui-key-label">Creation time</Box>
                <span>{stamp(group?.creationTime)}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Retention</Box>
                <span>{retention(group?.retentionInDays)}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Account retention policy</Box>
                <span>{group?.retentionPolicyName || '\u2014'}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Stored bytes</Box>
                <span>{bytes(group?.storedBytes)}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Metric filters</Box>
                <span>{group?.metricFilterCount ?? 0}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Subscription filters</Box>
                <span>{subFilters}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Contributor Insights rules</Box>
                <span>{'\u2014'}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">KMS key ID</Box>
                {group?.kmsKeyId ? (
                  group.kmsKeyId.startsWith('arn:') ? (
                    <ArnValue
                      value={group.kmsKeyId}
                      label="KMS key ARN"
                      onCopy={(text, tone) => addFlash(tone || 'success', text)}
                    />
                  ) : (
                    <span>{group.kmsKeyId}</span>
                  )
                ) : (
                  <span>{'\u2014'}</span>
                )}
              </div>
              <div>
                <Box variant="awsui-key-label">Deletion protection</Box>
                <span>{group?.deletionProtectionEnabled ? 'On' : 'Off'}</span>
              </div>
            </ColumnLayout>
          </Container>

          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'streams',
                label: 'Log streams',
                content: (
                  <ConsoleTable
                    tableId="logs-streams"
                    items={streams}
                    paginated
                    itemNoun="log streams"
                    preferencesTitle="Log stream preferences"
                    filterPlaceholder="Filter loaded log streams"
                    filterFunction={matchesStream}
                    filterAddon={
                      <SpaceBetween direction="horizontal" size="m">
                        <Toggle
                          checked={exact}
                          onChange={({ detail }) => setExact(detail.checked)}
                        >
                          Exact match
                        </Toggle>
                        <Toggle
                          checked={false}
                          disabled
                          onChange={() => {}}
                          description="The emulator does not expire log streams."
                        >
                          Show expired
                        </Toggle>
                      </SpaceBetween>
                    }
                    loading={loading}
                    loadingText="Reading log streams"
                    trackBy={(entry) => entry.logStreamName}
                    selectionType="multi"
                    selectedItems={selected}
                    onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
                    header={
                      <Header
                        variant="h2"
                        counter={
                          selected.length
                            ? `(${selected.length}/${streams.length})`
                            : `(${streams.length})`
                        }
                        actions={
                          <SpaceBetween direction="horizontal" size="xs">
                            <Button
                              iconName="refresh"
                              ariaLabel="Refresh log streams"
                              onClick={load}
                            />
                            <Button
                              disabled={selected.length === 0}
                              onClick={() => setModal({ kind: 'delete-streams' })}
                            >
                              Delete
                            </Button>
                            <Button
                              variant="primary"
                              onClick={() => {
                                setStreamName('')
                                setModal({ kind: 'create-stream' })
                              }}
                            >
                              Create log stream
                            </Button>
                            <Button
                              onClick={() => {
                                setPrefixDraft(streamPrefix)
                                setModal({ kind: 'search-streams' })
                              }}
                            >
                              Search all log streams
                            </Button>
                          </SpaceBetween>
                        }
                      >
                        Log streams
                      </Header>
                    }
                    columnDefinitions={[
                      {
                        id: 'name',
                        header: 'Log stream',
                        cell: (entry) => (
                          <Button
                            variant="inline-link"
                            onClick={() => openStream(entry.logStreamName)}
                          >
                            {entry.logStreamName}
                          </Button>
                        ),
                      },
                      {
                        id: 'last',
                        header: 'Last event time',
                        cell: (entry) => stamp(entry.lastEventTimestamp || entry.firstEventTimestamp),
                        width: 220,
                      },
                      {
                        id: 'stored',
                        header: 'Stored',
                        cell: (entry) => bytes(entry.storedBytes),
                        width: 120,
                      },
                    ]}
                    empty={
                      <Box textAlign="center">
                        No streams in this group; a writer or Create log stream creates them.
                      </Box>
                    }
                  />
                ),
              },
              {
                id: 'tags',
                label: 'Tags',
                content: <TagsPanel resourceArn={groupArn} onFlash={addFlash} />,
              },
              {
                id: 'data-protection',
                label: 'Data protection',
                surface: 'cloudwatch:data-protection',
                content: <DataProtectionTab groupName={name} />,
              },
              {
                id: 'anomaly-detection',
                label: 'Anomaly detection',
                surface: 'cloudwatch:anomaly-detection',
                content: <AnomalyDetectionPanel groupName={name} />,
              },
              {
                id: 'metric-filters',
                label: 'Metric filters',
                content: (
                  <MetricFiltersPanel
                    groupName={name}
                    onFlash={addFlash}
                    autoCreate={createParam === 'metric-filter'}
                  />
                ),
              },
              {
                id: 'subscription-filters',
                label: 'Subscription filters',
                content: (
                  <SubscriptionFiltersPanel
                    groupName={name}
                    onFlash={addFlash}
                    autoCreate={createParam === 'subscription-filter'}
                  />
                ),
              },
              {
                id: 'contributor-insights',
                label: 'Contributor Insights',
                surface: 'cloudwatch:contributor-insights',
                content: (
                  <Alert type="info" header="Contributor Insights is not available in this emulator">
                    The emulator does not implement the CloudWatch Contributor Insights rule
                    operations, so no rule can be read or created for this log group.
                  </Alert>
                ),
              },
              {
                id: 'field-indexes',
                label: 'Field indexes',
                surface: 'cloudwatch:field-indexes',
                content: (
                  <Alert type="info" header="Field indexes are not available in this emulator">
                    The emulator does not implement the index-policy operations
                    (DescribeFieldIndexes, PutIndexPolicy and DeleteIndexPolicy), so this group
                    has no field indexes to show.
                  </Alert>
                ),
              },
              {
                id: 'transformer',
                label: 'Transformer',
                surface: 'cloudwatch:transformers',
                content: <TransformerTab groupName={name} />,
              },
            ]
              .filter((tab) => supports(tab.surface))}
          />
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={modal?.kind === 'retention'}
        onDismiss={() => setModal(null)}
        header="Edit retention setting"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() => {
                  saveRetention()
                }}
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Retention setting">
            <Select
              selectedOption={retentionOption}
              options={RETENTION_OPTIONS}
              onChange={({ detail }) => setRetentionOption(detail.selectedOption)}
            />
          </FormField>
          <Box color="text-body-secondary">
            Never expire clears the retention policy; any other value sets it.
          </Box>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal?.kind === 'create-stream'}
        onDismiss={() => setModal(null)}
        header="Create log stream"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!streamName.trim()}
                onClick={() => {
                  createStream()
                }}
              >
                Create
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Log stream name">
            <TextInput
              value={streamName}
              placeholder="2026/12/01/app"
              onChange={({ detail }) => setStreamName(detail.value)}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal?.kind === 'search-streams'}
        onDismiss={() => setModal(null)}
        header="Search all log streams"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="link"
                onClick={() => {
                  setStreamPrefix('')
                  setModal(null)
                }}
              >
                Clear search
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setStreamPrefix(prefixDraft.trim())
                  setModal(null)
                }}
              >
                Search
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField
          label="Log stream prefix"
          description="Reads the streams whose names start with this prefix from the service."
        >
          <TextInput
            value={prefixDraft}
            placeholder="2026/12/"
            onChange={({ detail }) => setPrefixDraft(detail.value)}
          />
        </FormField>
      </Modal>

      <ConfirmModal
        visible={modal?.kind === 'delete-group'}
        busy={busy}
        title="Delete the log group"
        body={`Delete ${name}? Its streams and events go with it.`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() => {
          deleteGroup()
        }}
      />
      <ConfirmModal
        visible={modal?.kind === 'delete-streams'}
        busy={busy}
        title="Delete the log streams"
        body={`Delete ${selected.length} log stream${selected.length === 1 ? '' : 's'}? Their events go with them.`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() => {
          deleteStreams()
        }}
      />
    </Shell>
  )
}

const EVENT_WINDOWS = [
  { value: '1', label: '1m' },
  { value: '5', label: '5m' },
  { value: '30', label: '30m' },
  { value: '60', label: '1h' },
  { value: '720', label: '12h' },
]

export function matchesFilterPattern(message, pattern) {
  const line = String(message ?? '')
  const spec = String(pattern ?? '').trim()
  if (!spec) return true
  if (spec.startsWith('{')) {
    const checks = [...spec.matchAll(/\$\.([\w.@-]+)\s*=\s*"?([^"}]+)"?/g)]
    if (!checks.length) return line.includes(spec)
    return checks.every(([, key, value]) => {
      const needle = value.replace(/[*%]/g, '')
      return line.includes(needle) || (key && line.includes(`"${key}"`) && line.includes(needle))
    })
  }
  if (spec.startsWith('[')) {
    const tokens = spec
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
    return tokens.every((token) => {
      const value = token.includes('=') ? token.split('=').slice(1).join('=').trim() : token
      const regex = value.replace(/%([^%]*)%/g, '$1').replace(/\*/g, '.*')
      try {
        return new RegExp(regex).test(line)
      } catch {
        return line.includes(regex)
      }
    })
  }
  if (spec.startsWith('%') && spec.endsWith('%') && spec.length > 1) {
    return line.toLowerCase().includes(spec.slice(1, -1).toLowerCase())
  }
  return line.includes(spec.replace(/^"|"$/g, ''))
}

function epochOf(text, fallback) {
  const value = String(text || '').trim()
  if (!value) return fallback
  if (/^\d+$/.test(value)) return Number(value)
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? fallback : parsed
}

export function LogStream() {
  const { name, stream } = useParams()
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [flash, addFlash] = useFlash()
  const [group, setGroup] = useState(null)
  const [info, setInfo] = useState(null)
  const [windowMinutes, setWindowMinutes] = useState(null)
  const [custom, setCustom] = useState({ start: '', end: '' })
  const [customDraft, setCustomDraft] = useState({ start: '', end: '' })
  const [modal, setModal] = useState(null)
  const [limit, setLimit] = useState('100')
  const [pattern, setPattern] = useState('')
  const [order, setOrder] = useState(NEWEST_FIRST)
  const [live, setLive] = useState(searchParams.get('live') === '1')
  const [timezone, setTimezone] = useState('UTC')
  const [columns, setColumns] = useState({ timestamp: true, message: true })
  const [events, setEvents] = useState([])
  const [eventsError, setEventsError] = useState('')
  const [eventsLoading, setEventsLoading] = useState(false)
  const readingRef = useRef(false)

  useEffect(() => {
    if (!account) return undefined
    let cancelled = false
    ;(async () => {
      const [groups, listed] = await Promise.all([
        run({ account, region, service: 'logs', operation: 'describe-log-groups', params: {} }),
        run({
          account,
          region,
          service: 'logs',
          operation: 'describe-log-streams',
          params: { logGroupName: name },
        }),
      ])
      if (cancelled) return
      setGroup(
        (payloadOf(groups).logGroups || []).find((entry) => entry.logGroupName === name) || null,
      )
      setInfo(
        (payloadOf(listed).logStreams || []).find((entry) => entry.logStreamName === stream) ||
          null,
      )
    })().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [account, region, name, stream])

  const read = useCallback(
    async (quiet = false) => {
      if (readingRef.current) return
      readingRef.current = true
      if (!quiet) setEventsLoading(true)
      try {
        const now = Date.now()
        const end = windowMinutes === 'custom' ? epochOf(custom.end, now) : now
        const start =
          windowMinutes === 'custom'
            ? epochOf(custom.start, 0)
            : windowMinutes === null
              ? 0
              : end - Number(windowMinutes) * 60 * 1000
        const filtering = pattern.trim() !== ''
        const answer = await run({
          account,
          region,
          service: 'logs',
          operation: filtering ? 'filter-events' : 'get-events',
          params: {
            logGroupName: name,
            ...(filtering
              ? { filterPattern: pattern.trim(), logStreamNames: stream }
              : { logStreamName: stream, startFromHead: order.value === 'oldest' }),
            startTime: String(start),
            endTime: String(end),
            limit,
          },
        })
        setEvents(payloadOf(answer).events || [])
        setEventsError(reply(answer, 'read the events') || '')
      } finally {
        readingRef.current = false
        setEventsLoading(false)
      }
    },
    [account, region, name, stream, windowMinutes, custom, limit, pattern, order],
  )

  useEffect(() => {
    read()
  }, [read])

  useEffect(() => {
    if (!live) return undefined
    const timer = setInterval(() => read(true), 3000)
    return () => clearInterval(timer)
  }, [live, read])

  const sorted = useMemo(
    () =>
      [...events].sort((left, right) =>
        order.value === 'oldest'
          ? (left.timestamp || 0) - (right.timestamp || 0)
          : (right.timestamp || 0) - (left.timestamp || 0),
      ),
    [events, order],
  )

  const groupArn = (
    group?.arn ||
    group?.logGroupArn ||
    `arn:aws:logs:${region}:${account}:log-group:${name}`
  ).replace(/:\*$/, '')
  const streamArn = `${groupArn}:log-stream:${stream}`

  const timeOf = (value) => {
    const number = millis(value)
    if (!number) return '\u2014'
    if (timezone === 'UTC') return new Date(number).toISOString().replace('T', ' ').slice(0, 23)
    return new Date(number).toLocaleString()
  }

  const columnDefinitions = [
    ...(columns.timestamp
      ? [
          {
            id: 'timestamp',
            header: 'Timestamp',
            cell: (entry) => timeOf(entry.timestamp),
            width: 240,
          },
        ]
      : []),
    ...(columns.message
      ? [
          {
            id: 'message',
            header: 'Message',
            cell: (entry) => String(entry.message ?? '').replace(/\n$/, ''),
          },
        ]
      : []),
  ]

  const windows = (
    <SpaceBetween direction="horizontal" size="xs">
      {EVENT_WINDOWS.map((option) => (
        <Button
          key={option.value}
          variant={windowMinutes === option.value ? 'primary' : 'normal'}
          ariaPressed={windowMinutes === option.value}
          onClick={() => setWindowMinutes(option.value)}
        >
          {option.label}
        </Button>
      ))}
      <Button
        variant={windowMinutes === 'custom' ? 'primary' : 'normal'}
        onClick={() => {
          setCustomDraft(custom)
          setModal({ kind: 'custom' })
        }}
      >
        Custom
      </Button>
      <ButtonDropdown
        items={[
          { id: 'utc', text: 'UTC timezone' },
          { id: 'local', text: 'Local timezone' },
        ]}
        onItemClick={({ detail }) => setTimezone(detail.id)}
      >
        {timezone === 'UTC' ? 'UTC timezone' : 'Local timezone'}
      </ButtonDropdown>
      <ButtonDropdown
        items={[
          { id: 'timestamp', text: `${columns.timestamp ? 'Hide' : 'Show'} Timestamp` },
          { id: 'message', text: `${columns.message ? 'Hide' : 'Show'} Message` },
        ]}
        onItemClick={({ detail }) =>
          setColumns((current) => ({ ...current, [detail.id]: !current[detail.id] }))
        }
      >
        Display
      </ButtonDropdown>
    </SpaceBetween>
  )

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Log management', href: `/cloudwatch/log-groups?region=${region}` },
        {
          text: name,
          href: `/cloudwatch/log-groups/${encodeURIComponent(name)}?region=${region}`,
        },
        { text: stream },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={`Log events in ${stream}.`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={() => read()} />
                <ButtonDropdown
                  items={[{ id: 'insights', text: 'View in Logs Insights' }]}
                  onItemClick={() =>
                    navigate(
                      `/cloudwatch/logs-insights?region=${region}&logGroups=${encodeURIComponent(name)}`,
                    )
                  }
                >
                  Actions
                </ButtonDropdown>
                <Button onClick={() => setLive((on) => !on)}>
                  {live ? 'Stop tailing' : 'Start tailing'}
                </Button>
                <Button
                  onClick={() =>
                    navigate(
                      `/cloudwatch/log-groups/${encodeURIComponent(name)}/metric-filters/create?region=${region}`,
                    )
                  }
                >
                  Create metric filter
                </Button>
              </SpaceBetween>
            }
          >
            Log events
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Container header={<Header variant="h2">Log stream details</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Log stream ARN</Box>
                <ArnValue
                  value={streamArn}
                  label="Log stream ARN"
                  onCopy={(text, tone) => addFlash(tone || 'success', text)}
                />
              </div>
              <div>
                <Box variant="awsui-key-label">First event</Box>
                <span>{stamp(info?.firstEventTimestamp)}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Last event</Box>
                <span>{stamp(info?.lastEventTimestamp)}</span>
              </div>
              <div>
                <Box variant="awsui-key-label">Stored bytes</Box>
                <span>{bytes(info?.storedBytes)}</span>
              </div>
            </ColumnLayout>
          </Container>
          <SpaceBetween size="m">
            <Box color="text-body-secondary">
              You can use the filter bar below to search for and match terms, phrases, or values in
              your log events.
            </Box>
            <div className="log-events-bar">
              <FormField label="Filter pattern" stretch>
                <Input
                  type="search"
                  value={pattern}
                  placeholder="Filter events - press enter to search"
                  onChange={({ detail }) => setPattern(detail.value)}
                  onKeyDown={({ detail }) => {
                    if (detail.key === 'Enter') read()
                  }}
                />
              </FormField>
              <div className="log-events-controls">
                {windows}
                <Button
                  iconName="refresh"
                  ariaLabel="Read events"
                  loading={eventsLoading}
                  onClick={() => read()}
                >
                  Refresh
                </Button>
              </div>
            </div>
            <div className="log-events-controls">
              <FormField label="Order">
                <Select
                  selectedOption={order}
                  options={ORDER_OPTIONS}
                  onChange={({ detail }) => setOrder(detail.selectedOption)}
                />
              </FormField>
              <FormField label="Limit">
                <TextInput
                  type="number"
                  value={limit}
                  onChange={({ detail }) => setLimit(detail.value)}
                />
              </FormField>
              <Toggle
                checked={live}
                onChange={({ detail }) => setLive(detail.checked)}
                description="Reads the stream again every 3 seconds while on."
              >
                Live tail
              </Toggle>
            </div>
            {eventsError && (
              <Alert type="info" header="Nothing to show">
                {eventsError}
              </Alert>
            )}
            <div className="log-events-table" aria-label="Log events">
              <Table
                items={sorted}
                loading={eventsLoading}
                loadingText="Reading log events"
                trackBy={(entry, index) => `${entry.eventId || entry.timestamp}-${index}`}
                columnDefinitions={columnDefinitions}
                empty={
                  <Box textAlign="center">
                    {eventsLoading ? 'Reading events\u2026' : 'No events in this window.'}
                  </Box>
                }
              />
            </div>
            <Box color="text-body-secondary" fontSize="body-s">
              {live ? (
                <>
                  No newer events at this moment. Auto retry paused.{' '}
                  <Button variant="link" onClick={() => read()}>
                    Resume
                  </Button>
                </>
              ) : (
                <>
                  No older events at this moment.{' '}
                  <Button variant="link" onClick={() => read()}>
                    Retry
                  </Button>
                </>
              )}
            </Box>
            <Box color="text-body-secondary" fontSize="body-s">
              Start tailing polls every 3 seconds; StartLiveTail, which holds a connection open, is
              over the wire only.
            </Box>
          </SpaceBetween>
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={modal?.kind === 'custom'}
        onDismiss={() => setModal(null)}
        header="Custom time range"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setCustom(customDraft)
                  setWindowMinutes('custom')
                  setModal(null)
                }}
              >
                Apply
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Start" description="An ISO 8601 time or epoch milliseconds; blank reads from the start.">
            <TextInput
              value={customDraft.start}
              placeholder="2026-12-01T00:00:00Z"
              onChange={({ detail }) => setCustomDraft((d) => ({ ...d, start: detail.value }))}
            />
          </FormField>
          <FormField label="End" description="An ISO 8601 time or epoch milliseconds; blank reads to now.">
            <TextInput
              value={customDraft.end}
              placeholder="2026-12-01T01:00:00Z"
              onChange={({ detail }) => setCustomDraft((d) => ({ ...d, end: detail.value }))}
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </Shell>
  )
}

function MetricFiltersPanel({ groupName, onFlash, autoCreate = false }) {
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState([])
  const [modal, setModal] = useState(null)
  const opened = useRef(false)
  const createUrl = `/cloudwatch/log-groups/${encodeURIComponent(groupName)}/metric-filters/create?region=${region}`

  useEffect(() => {
    if (!autoCreate || opened.current) return
    opened.current = true
    navigate(createUrl)
  }, [autoCreate, createUrl, navigate])

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'describe-metric-filters',
        params: { logGroupName: groupName },
      })
      const next = payloadOf(answer).metricFilters || []
      setRows(next)
      setSelected((current) =>
        current
          .map((item) => next.find((entry) => entry.filterName === item.filterName))
          .filter(Boolean),
      )
      const problem = reply(answer, 'read metric filters')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, region, groupName, onFlash])

  useEffect(() => {
    load()
  }, [load])

  const deleteFilter = async (filterNameValue) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'delete-metric-filter',
        params: { logGroupName: groupName, filterName: filterNameValue },
      })
      const problem = reply(answer, 'delete the metric filter')
      if (problem) {
        onFlash('error', problem)
        return
      }
      onFlash('success', `Deleted the metric filter ${filterNameValue}.`)
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const deleteSelected = async () => {
    setBusy(true)
    const failed = []
    try {
      for (const entry of selected) {
        const answer = await run({
          account,
          region,
          service: 'logs',
          operation: 'delete-metric-filter',
          params: { logGroupName: groupName, filterName: entry.filterName },
        })
        if (!answer.ok) failed.push(`${entry.filterName}: ${answer.error || `HTTP ${answer.status}`}`)
      }
      if (failed.length) {
        onFlash('error', `Could not delete ${failed.length} metric filter(s): ${failed.join('; ')}`)
      } else {
        onFlash(
          'success',
          `Deleted ${selected.length} metric filter${selected.length === 1 ? '' : 's'}.`,
        )
      }
      setSelected([])
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      <ConsoleTable
        tableId="logs-metric-filters"
        items={rows}
        paginated
        itemNoun="metric filters"
        preferencesTitle="Metric filter preferences"
        filterPlaceholder="Find metric filters"
        loading={loading}
        loadingText="Reading metric filters"
        trackBy={(entry) => entry.filterName}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled>Edit</Button>
                <Button
                  disabled={selected.length === 0}
                  onClick={() => setModal({ kind: 'delete' })}
                >
                  Delete
                </Button>
                <Button disabled>Create alarm</Button>
                <Button variant="primary" onClick={() => navigate(createUrl)}>
                  Create metric filter
                </Button>
              </SpaceBetween>
            }
          >
            Metric filters
          </Header>
        }
        columnDefinitions={[
          { id: 'name', header: 'Filter name', cell: (item) => item.filterName },
          { id: 'pattern', header: 'Filter pattern', cell: (item) => item.filterPattern || '\u2014' },
          {
            id: 'metric',
            header: 'Metric name',
            cell: (item) => item.metricTransformations?.[0]?.metricName || '\u2014',
          },
          {
            id: 'namespace',
            header: 'Metric namespace',
            cell: (item) => item.metricTransformations?.[0]?.metricNamespace || '\u2014',
          },
          {
            id: 'value',
            header: 'Metric value',
            cell: (item) => item.metricTransformations?.[0]?.metricValue || '\u2014',
          },
          {
            id: 'unit',
            header: 'Unit',
            cell: (item) => item.metricTransformations?.[0]?.unit || '\u2014',
          },
          {
            id: 'actions',
            header: '',
            width: 100,
            cell: (item) => (
              <Button
                variant="inline-link"
                onClick={() => setModal({ kind: 'delete-one', filter: item })}
              >
                Delete
              </Button>
            ),
          },
        ]}
        empty={
          <Box textAlign="center">
            <SpaceBetween size="xs">
              <Box variant="strong">No metric filters</Box>
              <Box>There are no metric filters defined for this log group.</Box>
              <Button onClick={() => navigate(createUrl)}>Create metric filter</Button>
            </SpaceBetween>
          </Box>
        }
      />

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the metric filters"
        body={`Delete ${selected.length} metric filter${selected.length === 1 ? '' : 's'}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() => {
          deleteSelected()
        }}
      />
      <ConfirmModal
        visible={modal?.kind === 'delete-one'}
        busy={busy}
        title="Delete the metric filter"
        body={`Delete ${modal?.filter?.filterName || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() => {
          deleteFilter(modal.filter.filterName)
        }}
      />
    </SpaceBetween>
  )
}

function SubscriptionFiltersPanel({ groupName, onFlash, autoCreate = false }) {
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const opened = useRef(false)

  const openCreate = useCallback(() => {
    setForm({
      filterName: '',
      destinationArn: '',
      filterPattern: '',
      distribution: 'ByLogStream',
      roleArn: '',
    })
    setModal({ kind: 'create' })
  }, [])

  useEffect(() => {
    if (!autoCreate || opened.current) return
    opened.current = true
    openCreate()
  }, [autoCreate, openCreate])

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'describe-subscription-filters',
        params: { logGroupName: groupName },
      })
      setRows(payloadOf(answer).subscriptionFilters || [])
      const problem = reply(answer, 'read subscription filters')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, region, groupName, onFlash])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await run({ account, region, service: 'logs', operation, params })
      const problem = reply(answer, done)
      if (problem) {
        onFlash('error', problem)
        return
      }
      onFlash('success', `${done.charAt(0).toUpperCase()}${done.slice(1)}.`)
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }))

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh subscription filters" onClick={load} />
                <Button variant="primary" onClick={openCreate}>
                  Create subscription filter
                </Button>
              </SpaceBetween>
            }
          >
            Subscription filters
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          trackBy={(item) => item.filterName}
          columnDefinitions={[
            { id: 'name', header: 'Filter name', cell: (item) => item.filterName },
            {
              id: 'destination',
              header: 'Destination ARN',
              cell: (item) => (
                <ArnValue
                  value={item.destinationArn}
                  label="Destination ARN"
                  onCopy={(text, tone) => onFlash(tone || 'success', text)}
                />
              ),
            },
            { id: 'pattern', header: 'Filter pattern', cell: (item) => item.filterPattern || '\u2014' },
            { id: 'distribution', header: 'Distribution', cell: (item) => item.distribution || '\u2014' },
            {
              id: 'actions',
              header: '',
              width: 100,
              cell: (item) => (
                <Button
                  variant="inline-link"
                  onClick={() => setModal({ kind: 'delete', filter: item })}
                >
                  Delete
                </Button>
              ),
            },
          ]}
          empty={<Box textAlign="center">No subscription filters on this log group.</Box>}
        />
      </Container>

      <Modal
        visible={modal?.kind === 'create'}
        onDismiss={() => setModal(null)}
        header="Create subscription filter"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!form.filterName?.trim() || !form.destinationArn?.trim()}
                onClick={() =>
                  act(
                    'put-subscription-filter',
                    {
                      logGroupName: groupName,
                      filterName: form.filterName.trim(),
                      destinationArn: form.destinationArn.trim(),
                      filterPattern: form.filterPattern,
                      distribution: form.distribution,
                      roleArn: form.roleArn,
                    },
                    'saved the subscription filter',
                  )
                }
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Filter name">
            <Input value={form.filterName || ''} onChange={({ detail }) => set('filterName', detail.value)} />
          </FormField>
          <FormField label="Destination ARN" description="A Lambda function, Kinesis stream or Firehose delivery stream.">
            <Input
              value={form.destinationArn || ''}
              onChange={({ detail }) => set('destinationArn', detail.value)}
            />
          </FormField>
          <FormField label="Filter pattern">
            <Textarea
              rows={3}
              value={form.filterPattern || ''}
              onChange={({ detail }) => set('filterPattern', detail.value)}
            />
          </FormField>
          <FormField label="Distribution">
            <Select
              selectedOption={{ label: form.distribution || 'ByLogStream', value: form.distribution || 'ByLogStream' }}
              options={[
                { label: 'ByLogStream', value: 'ByLogStream' },
                { label: 'Random', value: 'Random' },
              ]}
              onChange={({ detail }) => set('distribution', detail.selectedOption.value)}
            />
          </FormField>
          <FormField label="Role ARN">
            <Input value={form.roleArn || ''} onChange={({ detail }) => set('roleArn', detail.value)} />
          </FormField>
        </SpaceBetween>
      </Modal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the subscription filter"
        body={`Delete ${modal?.filter?.filterName || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() =>
          act(
            'delete-subscription-filter',
            { logGroupName: groupName, filterName: modal.filter.filterName },
            'deleted the subscription filter',
          )
        }
      />
    </SpaceBetween>
  )
}

function TagsPanel({ resourceArn, onFlash }) {
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [tagRows, setTagRows] = useState(emptyTagRows())

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'list-tags-for-resource',
        params: { resourceArn },
      })
      const tags = payloadOf(answer).tags || {}
      setRows(Object.entries(tags).map(([key, value]) => ({ key, value })))
      const problem = reply(answer, 'read tags')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, region, resourceArn, onFlash])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await run({ account, region, service: 'logs', operation, params })
      const problem = reply(answer, done)
      if (problem) {
        onFlash('error', problem)
        return
      }
      onFlash('success', `${done.charAt(0).toUpperCase()}${done.slice(1)}.`)
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh tags" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setTagRows(emptyTagRows())
                    setModal({ kind: 'add' })
                  }}
                >
                  Add tag
                </Button>
              </SpaceBetween>
            }
          >
            Tags
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          trackBy={(item) => item.key}
          columnDefinitions={[
            { id: 'key', header: 'Key', cell: (item) => item.key },
            { id: 'value', header: 'Value', cell: (item) => item.value || '\u2014' },
            {
              id: 'actions',
              header: '',
              width: 100,
              cell: (item) => (
                <Button
                  variant="inline-link"
                  onClick={() => setModal({ kind: 'remove', tag: item })}
                >
                  Remove
                </Button>
              ),
            },
          ]}
          empty={<Box textAlign="center">No tags on this log group.</Box>}
        />
      </Container>

{modal?.kind === 'add' && (
      <Modal
        visible={modal?.kind === 'add'}
        onDismiss={() => setModal(null)}
        header="Add tag"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!filledTagRows(tagRows).length}
                onClick={() =>
                  act(
                    'tag-resource',
                    { resourceArn, tags: tagRowsToText(tagRows) },
                    'added the tags',
                  )
                }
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

      <ConfirmModal
        visible={modal?.kind === 'remove'}
        busy={busy}
        title="Remove the tag"
        body={`Remove ${modal?.tag?.key || ''} from this log group?`}
        action="Remove"
        onClose={() => setModal(null)}
        onSave={() =>
          act('untag-resource', { resourceArn, tagKeys: modal.tag.key }, 'removed the tag')
        }
      />
    </SpaceBetween>
  )
}

export function CreateLogGroup() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [name, setName] = useState('')
  const [retentionOption, setRetentionOption] = useState(NEVER_EXPIRE)
  const [logClassOption, setLogClassOption] = useState(STANDARD_CLASS)
  const [kmsKey, setKmsKey] = useState('')
  const [protect, setProtect] = useState(false)
  const [tags, setTags] = useState([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setProblem('Enter a log group name.')
      return
    }
    if (!GROUP_NAME.test(trimmed)) {
      setProblem('Use letters, numbers and the characters . - _ / #')
      return
    }
    setBusy(true)
    try {
      const tagMap = tags
        .map((row) => `${String(row.key || '').trim()}=${String(row.value || '').trim()}`)
        .filter((pair) => !pair.startsWith('='))
      const created = await run({
        account,
        region,
        service: 'logs',
        operation: 'create-log-group',
        params: {
          logGroupName: trimmed,
          ...(logClassOption.value !== 'STANDARD' ? { logGroupClass: logClassOption.value } : {}),
          ...(kmsKey.trim() ? { kmsKeyId: kmsKey.trim() } : {}),
          ...(protect ? { deletionProtectionEnabled: true } : {}),
          ...(tagMap.length ? { tags: tagMap.join(',') } : {}),
        },
      })
      const failure = reply(created, 'create the log group')
      if (failure) {
        addFlash('error', failure)
        return
      }
      if (Number(retentionOption.value) > 0) {
        const retained = await run({
          account,
          region,
          service: 'logs',
          operation: 'put-retention',
          params: { logGroupName: trimmed, retentionInDays: Number(retentionOption.value) },
        })
        const retentionProblem = reply(retained, 'set the retention policy')
        if (retentionProblem) addFlash('error', retentionProblem)
      }
      navigate(`/cloudwatch/log-groups/${encodeURIComponent(trimmed)}?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Log management', href: `/cloudwatch/log-groups?region=${region}` },
        { text: 'Create log group' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Create a log group with its class, retention, encryption key and tags."
          >
            Create log group
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Container header={<Header variant="h2">Log group details</Header>}>
            <SpaceBetween size="l">
              <Alert type="info" header="Log classes">
                CloudWatch Logs offers three log classes: Standard, Infrequent Access and Delivery.
              </Alert>
              <FormField label="Log group name" errorText={problem}>
                <TextInput
                  value={name}
                  autoFocus
                  placeholder="/aws/lambda/my-function"
                  onChange={({ detail }) => {
                    setName(detail.value)
                    setProblem('')
                  }}
                />
              </FormField>
              <FormField
                label="Retention setting"
                description="How long the group keeps its events. You can change this later."
              >
                <Select
                  selectedOption={retentionOption}
                  options={RETENTION_OPTIONS}
                  onChange={({ detail }) => setRetentionOption(detail.selectedOption)}
                />
              </FormField>
              <FormField
                label="Log class"
                description="The storage class the group is created in. It cannot be changed later."
              >
                <Select
                  selectedOption={logClassOption}
                  options={LOG_GROUP_CLASSES}
                  onChange={({ detail }) => setLogClassOption(detail.selectedOption)}
                />
              </FormField>
              <FormField
                label="KMS key ARN – optional"
                description="Encrypt the group's log data with this KMS key."
              >
                <KmsKeyInput
                  value={kmsKey}
                  onChange={({ detail }) => setKmsKey(detail.value)}
                />
              </FormField>
              <Toggle
                checked={protect}
                onChange={({ detail }) => setProtect(detail.checked)}
                description="Deletion protection is off by default; it prevents accidental deletion."
              >
                Deletion protection
              </Toggle>
            </SpaceBetween>
          </Container>
          <Container header={<Header variant="h2">Tags</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary">
                A tag has a key and an optional value. You can add up to 50 tags.
              </Box>
              <KeyValueEditor items={tags} onChange={setTags} noun="new tag" />
            </SpaceBetween>
          </Container>
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => navigate(`/cloudwatch/log-groups?region=${region}`)}
              >
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={create}>
                Create
              </Button>
            </SpaceBetween>
          </Box>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

const MANAGED_DATA_IDENTIFIERS = [
  { name: 'Address', category: 'Personal' },
  { name: 'AwsSecretKey', category: 'Credentials' },
  { name: 'BankAccountNumber-DE', category: 'Financial' },
  { name: 'BankAccountNumber-ES', category: 'Financial' },
  { name: 'BankAccountNumber-FR', category: 'Financial' },
  { name: 'BankAccountNumber-GB', category: 'Financial' },
  { name: 'BankAccountNumber-IT', category: 'Financial' },
  { name: 'BankAccountNumber-US', category: 'Financial' },
  { name: 'CepCode-BR', category: 'Personal' },
  { name: 'Cnpj-BR', category: 'Personal' },
  { name: 'CpfCode-BR', category: 'Personal' },
  { name: 'CreditCardExpiration', category: 'Financial' },
  { name: 'CreditCardMagneticStripe', category: 'Financial' },
  { name: 'CreditCardNumber', category: 'Financial' },
  { name: 'CreditCardSecurityCode', category: 'Financial' },
  { name: 'DateOfBirth', category: 'Personal' },
  { name: 'DriverId-US', category: 'Personal' },
  { name: 'EmailAddress', category: 'Personal' },
  { name: 'IbanCode', category: 'Financial' },
  { name: 'Name', category: 'Personal' },
  { name: 'PassportNumber-US', category: 'Personal' },
  { name: 'PhoneNumber', category: 'Personal' },
  { name: 'PostalCode', category: 'Personal' },
  { name: 'Ssn-US', category: 'Personal' },
]

const AUDIT_DESTINATIONS = [
  { id: 'logs', label: 'Amazon CloudWatch Logs' },
  { id: 'firehose', label: 'Amazon Data Firehose' },
  { id: 's3', label: 'Amazon Simple Storage Service (Amazon S3)' },
]

const METRIC_UNITS = [
  'Seconds',
  'Microseconds',
  'Milliseconds',
  'Bytes',
  'Kilobytes',
  'Megabytes',
  'Gigabytes',
  'Terabytes',
  'Bits',
  'Kilobits',
  'Megabits',
  'Gigabits',
  'Terabits',
  'Percent',
  'Count',
  'Bytes/Second',
  'Kilobytes/Second',
  'Megabytes/Second',
  'Gigabytes/Second',
  'Terabytes/Second',
  'Bits/Second',
  'Kilobits/Second',
  'Megabits/Second',
  'Gigabits/Second',
  'Terabits/Second',
  'Count/Second',
  'None',
].map((unit) => ({ value: unit, label: unit }))

const METRIC_FILTER_PATTERNS = [
  { value: 'ERROR', label: 'ERROR', description: 'Match log events that contain a term' },
  { value: '%ERROR%', label: '%ERROR%', description: 'Match log events that contain a term' },
  { value: '"[INFO]"', label: '"[INFO]"', description: 'Match log events that contain a term' },
  { value: '"Warning"', label: '"Warning"', description: 'Match log events that contain a term' },
  {
    value: '[host, logName, user, timestamp, request, statusCode=4*, size]',
    label: '[host, logName, user, timestamp, request, statusCode=4*, size]',
    description: 'Match log events with 400 level HTTP response',
  },
  {
    value: '[uuid, level, timestamp, statusCode=%[4-9][2]%]',
    label: '[uuid, level, timestamp, statusCode=%[4-9][2]%]',
    description: 'Match log events with 400 level HTTP response',
  },
  {
    value: '{ $.errorCode = "AccessDenied" }',
    label: '{ $.errorCode = "AccessDenied" }',
    description: 'Match JSON log events',
  },
  {
    value: '{ $.statusCode = %[4-9][2]% }',
    label: '{ $.statusCode = %[4-9][2]% }',
    description: 'Match JSON log events',
  },
]

const WIZARD_STEPS = ['Define pattern', 'Assign metric', 'Review and create']
const EVAL_FREQUENCIES = ['5', '10', '15', '30', '60']

function TransformerTab({ groupName }) {
  const { region } = useSession()
  const navigate = useNavigate()
  const description =
    'Standardize log events in JSON structure to improve log analytics at scale with consistent, and context-rich format.'
  return (
    <SpaceBetween size="l">
      <Alert type="info" header="Transformer is not available in this emulator">
        The emulator does not implement the CloudWatch Logs transformer operations (PutTransformer,
        GetTransformer, DeleteTransformer and TestTransformer), so this group carries no
        transformer and the pages below cannot save one.
      </Alert>
      <Box color="text-body-secondary">
        {description} You can set up an account-level transformer policy across multiple log
        groups, or use a log-group-level transformer for this log group. A log-group-level
        transformer overrides the account transformer.
      </Box>
      <Container
        header={
          <Header
            variant="h2"
            description={description}
            actions={
              <Button
                onClick={() =>
                  navigate(
                    `/cloudwatch/log-groups/${encodeURIComponent(groupName)}/transformer?region=${region}`,
                  )
                }
              >
                Create log group transformer
              </Button>
            }
          >
            Log group transformer
          </Header>
        }
      >
        <SpaceBetween size="xs">
          <Box textAlign="center" variant="strong">
            No transformer defined for this log group
          </Box>
          <Box textAlign="center" color="text-body-secondary">
            A log-group-level transformer overrides the account-level transformer. If a log group
            has its own transformer, it ignores the account-level transformer policy.
          </Box>
        </SpaceBetween>
      </Container>
      <Container
        header={
          <Header
            variant="h2"
            description={description}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  onClick={() =>
                    navigate(`/cloudwatch/settings/logs/transformer-policies?region=${region}`)
                  }
                >
                  View all account transformers
                </Button>
                <Button
                  onClick={() =>
                    navigate(`/cloudwatch/settings/logs/transformer-create?region=${region}`)
                  }
                >
                  Create account transformer
                </Button>
              </SpaceBetween>
            }
          >
            Account transformer
          </Header>
        }
      >
        <SpaceBetween size="xs">
          <Box textAlign="center" variant="strong">
            No account transformer available
          </Box>
          <Box textAlign="center" color="text-body-secondary">
            Account transformers are defined as part of account settings
          </Box>
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  )
}

function DataProtectionTab({ groupName }) {
  const { region } = useSession()
  const navigate = useNavigate()
  return (
    <SpaceBetween size="m">
      <Alert type="info" header="Data protection is not available in this emulator">
        The emulator does not implement the CloudWatch Logs data-protection policy operations
        (PutDataProtectionPolicy, GetDataProtectionPolicy and DeleteDataProtectionPolicy), so this
        group carries no masking policy here.
      </Alert>
      <Box>
        <Button
          onClick={() =>
            navigate(
              `/cloudwatch/log-groups/${encodeURIComponent(groupName)}/data-protection?region=${region}`,
            )
          }
        >
          Configure data protection policy
        </Button>
      </Box>
    </SpaceBetween>
  )
}

function AnomalyDetectionPanel({ groupName }) {
  const { region } = useSession()
  const navigate = useNavigate()
  const openConfig = () =>
    navigate(
      `/cloudwatch/log-groups/${encodeURIComponent(groupName)}/anomaly-detection/configuration?region=${region}`,
    )
  return (
    <SpaceBetween size="m">
      <ConsoleTable
        tableId="logs-anomalies"
        items={[]}
        itemNoun="anomalies"
        preferencesTitle="Anomaly preferences"
        filterPlaceholder="Filter anomalies by priority level, patterns or keywords"
        columnDefinitions={[
          { id: 'inspect', header: 'Inspect', cell: () => '\u2014', width: 80 },
          { id: 'anomaly', header: 'Anomaly', cell: () => '\u2014' },
          { id: 'priority', header: 'Priority', cell: () => '\u2014' },
          { id: 'pattern', header: 'Log pattern', cell: () => '\u2014' },
          { id: 'trend', header: 'Anomaly log trend', cell: () => '\u2014' },
          { id: 'lastDetected', header: 'Last detected', cell: () => '\u2014' },
          { id: 'accurate', header: 'Accurate?', cell: () => '\u2014' },
        ]}
        header={
          <Header
            variant="h2"
            counter="(0)"
            description="The latest 50 anomalies are automatically updated every 1 minute"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled>Create alarm</Button>
                <ButtonDropdown
                  items={[
                    { id: 'suppress', text: 'Suppress anomaly', disabled: true },
                    { id: 'unsuppress', text: 'Unsuppress anomaly', disabled: true },
                  ]}
                  onItemClick={() => {}}
                >
                  Actions
                </ButtonDropdown>
                <Button
                  onClick={() =>
                    navigate(
                      `/cloudwatch/logs-insights?region=${region}&logGroups=${encodeURIComponent(groupName)}`,
                    )
                  }
                >
                  View in Logs Insights
                </Button>
              </SpaceBetween>
            }
          >
            Anomaly detection
          </Header>
        }
        empty={
          <Box textAlign="center">
            <SpaceBetween size="xs">
              <Box>Anomaly detection is not configured for this log group</Box>
              <Button onClick={openConfig}>Create anomaly detector</Button>
            </SpaceBetween>
          </Box>
        }
      />
      <Alert type="info" header="Anomaly detection is not available in this emulator">
        The emulator does not implement the CloudWatch Logs anomaly-detector operations
        (CreateLogAnomalyDetector, ListLogAnomalyDetectors and the rest), so this group has no
        anomalies to read.
      </Alert>
    </SpaceBetween>
  )
}

function PatternTest({ groupName, messages, onMessages, streams, logData, onLogData, results, onTest }) {
  const { account, region } = useSession()
  const messagesRef = useRef(onMessages)
  messagesRef.current = onMessages
  const options = useMemo(
    () => [
      { value: 'custom', label: 'Custom log data' },
      ...streams.map((stream) => ({ value: stream, label: stream })),
    ],
    [streams],
  )
  const selected = options.find((option) => option.value === logData) || options[0]

  useEffect(() => {
    if (logData === 'custom' || !account) return undefined
    let live = true
    ;(async () => {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'get-events',
        params: {
          logGroupName: groupName,
          logStreamName: logData,
          startFromHead: false,
          limit: '100',
        },
      })
      if (!live) return
      const events = payloadOf(answer).events || []
      messagesRef.current(
        events.map((event) => String(event.message ?? '').replace(/\n$/, '')).join('\n'),
      )
    })().catch(() => {})
    return () => {
      live = false
    }
  }, [logData, account, region, groupName])

  return (
    <SpaceBetween size="m">
      <Alert type="warning">The test does not include the field selection criteria</Alert>
      <FormField
        label="Select log data to test"
        description="All log data fetched will be in original log format"
      >
        <Select
          selectedOption={selected}
          options={options}
          onChange={({ detail }) => onLogData(detail.selectedOption.value)}
        />
      </FormField>
      <FormField
        label="Log event messages"
        description="Type log data to test with your Filter Pattern. Please use line breaks to separate log events."
      >
        <Textarea
          rows={5}
          value={messages}
          onChange={({ detail }) => onMessages(detail.value)}
        />
      </FormField>
      <Button onClick={onTest}>Test pattern</Button>
      <div>
        <Box variant="awsui-key-label">Results</Box>
        {results ? (
          <SpaceBetween size="xxs">
            <Box>
              {results.matched.length} of {results.total} log event
              {results.total === 1 ? '' : 's'} matched the filter pattern.
            </Box>
            {results.matched.map((line, index) => (
              <Box key={index} variant="code">
                {line}
              </Box>
            ))}
          </SpaceBetween>
        ) : (
          <Box color="text-body-secondary">
            Please select log event messages above and click "Test pattern" to see results.
          </Box>
        )}
      </div>
    </SpaceBetween>
  )
}

function testMessages(messages, pattern) {
  const lines = String(messages || '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '')
  return { total: lines.length, matched: lines.filter((line) => matchesFilterPattern(line, pattern)) }
}

export function LogGroupDataProtectionPolicy() {
  const { name } = useParams()
  const { region } = useSession()
  const navigate = useNavigate()
  const [view, setView] = useState('details')
  const [identifiers, setIdentifiers] = useState([])
  const [custom, setCustom] = useState([])
  const [audit, setAudit] = useState({ logs: false, firehose: false, s3: false })
  const [modal, setModal] = useState(null)
  const [draft, setDraft] = useState({ name: '', regex: '' })

  const options = useMemo(
    () =>
      MANAGED_DATA_IDENTIFIERS.map((item) => ({
        value: item.name,
        label: item.name,
        description: `Category: ${item.category}`,
      })),
    [],
  )

  const policy = useMemo(
    () =>
      JSON.stringify(
        {
          Version: '2012-10-17',
          Statement: [
            {
              Sid: 'data-protection-policy',
              DataIdentifier: identifiers.map((item) => item.value),
              CustomDataIdentifier: custom.map((item) => item.name),
              Operation: {
                Audit: {
                  FindingsDestination: Object.fromEntries(
                    AUDIT_DESTINATIONS.filter((item) => audit[item.id]).map((item) => [
                      item.id === 'logs' ? 'CloudWatchLogs' : item.id === 'firehose' ? 'Firehose' : 'S3',
                      {},
                    ]),
                  ),
                },
              },
            },
          ],
        },
        null,
        2,
      ),
    [identifiers, custom, audit],
  )

  const back = () =>
    navigate(
      `/cloudwatch/log-groups/${encodeURIComponent(name)}?region=${region}&tab=data-protection`,
    )

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Log management', href: `/cloudwatch/log-groups?region=${region}` },
        {
          text: name,
          href: `/cloudwatch/log-groups/${encodeURIComponent(name)}?region=${region}`,
        },
        { text: 'Data protection log group policy' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Sensitive data protection configuration for this log group. The two policies are cumulative: any sensitive term specified in either the account-level or the log-group-level policy is masked."
          >
            Data protection log group policy
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Alert type="info" header="Data protection policies are not available in this emulator">
            The emulator does not implement PutDataProtectionPolicy, GetDataProtectionPolicy or
            DeleteDataProtectionPolicy, so this policy cannot be saved.
          </Alert>
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <SegmentedControl
                    selectedId={view}
                    onChange={({ detail }) => setView(detail.selectedId)}
                    options={[
                      { id: 'details', text: 'Details' },
                      { id: 'syntax', text: 'Syntax' },
                    ]}
                  />
                }
              >
                Log group policy
              </Header>
            }
          >
            {view === 'details' ? (
              <SpaceBetween size="l">
                <Box color="text-body-secondary">
                  Use the following policy to set up your data protection configurations.
                </Box>
                <SpaceBetween size="s">
                  <Header variant="h3">Data protection configuration</Header>
                  <FormField label="Managed data identifiers">
                    <Multiselect
                      selectedOptions={identifiers}
                      options={options}
                      placeholder="Select the data identifiers"
                      onChange={({ detail }) => setIdentifiers(detail.selectedOptions)}
                      filteringType="auto"
                      tokenLimit={3}
                    />
                  </FormField>
                </SpaceBetween>
                <SpaceBetween size="s">
                  <Header variant="h3">Custom Data Identifier configuration</Header>
                  <Box color="text-body-secondary">
                    Define Custom Data Identifiers that can be used in data protection policy
                  </Box>
                  <Button
                    onClick={() => {
                      setDraft({ name: '', regex: '' })
                      setModal({ kind: 'custom' })
                    }}
                  >
                    Add custom data identifier
                  </Button>
                  {custom.length > 0 && (
                    <SpaceBetween size="xxs">
                      {custom.map((item) => (
                        <Box key={item.name}>
                          <strong>{item.name}</strong> <span className="mono">{item.regex}</span>
                        </Box>
                      ))}
                    </SpaceBetween>
                  )}
                </SpaceBetween>
                <SpaceBetween size="s">
                  <Header variant="h3">Audit destinations - optional</Header>
                  <Box color="text-body-secondary">
                    Select the AWS services where you want to send audit findings.
                  </Box>
                  {AUDIT_DESTINATIONS.map((item) => (
                    <Checkbox
                      key={item.id}
                      checked={audit[item.id]}
                      onChange={({ detail }) =>
                        setAudit((current) => ({ ...current, [item.id]: detail.checked }))
                      }
                    >
                      {item.label}
                    </Checkbox>
                  ))}
                </SpaceBetween>
              </SpaceBetween>
            ) : (
              <pre className="log-policy-syntax">{policy}</pre>
            )}
          </Container>
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={back}>
                Cancel
              </Button>
              <Button variant="primary" disabled>
                Activate data protection
              </Button>
            </SpaceBetween>
          </Box>
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={modal?.kind === 'custom'}
        onDismiss={() => setModal(null)}
        header="Add custom data identifier"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!draft.name.trim() || !draft.regex.trim()}
                onClick={() => {
                  setCustom((current) => [
                    ...current,
                    { name: draft.name.trim(), regex: draft.regex.trim() },
                  ])
                  setModal(null)
                }}
              >
                Add
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Custom data identifier name">
            <TextInput
              value={draft.name}
              onChange={({ detail }) => setDraft((d) => ({ ...d, name: detail.value }))}
            />
          </FormField>
          <FormField label="Custom data identifier regex">
            <TextInput
              value={draft.regex}
              onChange={({ detail }) => setDraft((d) => ({ ...d, regex: detail.value }))}
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </Shell>
  )
}

export function AnomalyDetectionConfiguration() {
  const { name } = useParams()
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [groups, setGroups] = useState([])
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [detectorName, setDetectorName] = useState(
    name ? `${name}-anomaly-detector` : 'logs-anomaly-detector',
  )
  const [frequency, setFrequency] = useState('5')
  const [pattern, setPattern] = useState('')
  const [streams, setStreams] = useState([])
  const [logData, setLogData] = useState('custom')
  const [messages, setMessages] = useState('')
  const [results, setResults] = useState(null)
  const [visibilityDays, setVisibilityDays] = useState('21')
  const [kmsKeyId, setKmsKeyId] = useState('')

  const groupName = name || selectedGroup?.value || ''

  useEffect(() => {
    if (name || !account) return undefined
    let live = true
    ;(async () => {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'describe-log-groups',
        params: {},
      })
      if (!live) return
      setGroups(
        (payloadOf(answer).logGroups || []).map((entry) => ({
          value: entry.logGroupName,
          label: entry.logGroupName,
        })),
      )
    })().catch(() => {})
    return () => {
      live = false
    }
  }, [account, region, name])

  useEffect(() => {
    if (!account || !groupName) return undefined
    let live = true
    ;(async () => {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'describe-log-streams',
        params: { logGroupName: groupName },
      })
      if (!live) return
      setStreams((payloadOf(answer).logStreams || []).map((entry) => entry.logStreamName))
    })().catch(() => {})
    return () => {
      live = false
    }
  }, [account, region, groupName])

  const back = () =>
    navigate(
      name
        ? `/cloudwatch/log-groups/${encodeURIComponent(name)}?region=${region}&tab=anomaly-detection`
        : `/cloudwatch/log-anomalies?region=${region}`,
    )

  return (
    <Shell
      breadcrumbs={
        name
          ? [
              { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
              { text: 'Log management', href: `/cloudwatch/log-groups?region=${region}` },
              {
                text: name,
                href: `/cloudwatch/log-groups/${encodeURIComponent(name)}?region=${region}`,
              },
              { text: 'Anomaly detection configuration' },
            ]
          : [
              { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
              { text: 'Log anomalies', href: `/cloudwatch/log-anomalies?region=${region}` },
              { text: 'Create Anomaly Detector' },
            ]
      }
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Activate an anomaly detection policy to begin continuous pattern recognition and anomaly detection for this log group."
          >
            Anomaly detection configuration
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Alert type="info" header="Anomaly detection is not available in this emulator">
            The emulator does not implement the CloudWatch Logs anomaly-detector operations
            (CreateLogAnomalyDetector, UpdateLogAnomalyDetector and the rest), so this
            configuration cannot be activated.
          </Alert>
          <Container header={<Header variant="h2">Primary configuration</Header>}>
            <SpaceBetween size="m">
              <FormField label="Log group selection">
                {name ? (
                  <TextInput value={name} readOnly />
                ) : (
                  <Select
                    selectedOption={selectedGroup}
                    options={groups}
                    placeholder="Search and select log group"
                    filteringType="auto"
                    onChange={({ detail }) => {
                      setSelectedGroup(detail.selectedOption)
                      if (detail.selectedOption?.value) {
                        setDetectorName(`${detail.selectedOption.value}-anomaly-detector`)
                      }
                    }}
                  />
                )}
              </FormField>
              <FormField
                label="Anomaly detector name"
                description="This name will be used to generate metrics for the anomaly detector. Anomaly detector names can only consist of the following characters: a-z, A-Z, 0-9, '-', '.' and '_'."
              >
                <TextInput
                  value={detectorName}
                  onChange={({ detail }) => setDetectorName(detail.value)}
                />
              </FormField>
              <FormField
                label="Evaluation frequency"
                description="Evaluation frequency determines how often logs are analyzed for anomalies. A smaller value may result in more noise."
              >
                <SpaceBetween direction="horizontal" size="xs">
                  {EVAL_FREQUENCIES.map((minutes) => (
                    <Button
                      key={minutes}
                      variant={frequency === minutes ? 'primary' : 'normal'}
                      ariaPressed={frequency === minutes}
                      onClick={() => setFrequency(minutes)}
                    >
                      {minutes} min
                    </Button>
                  ))}
                </SpaceBetween>
              </FormField>
            </SpaceBetween>
          </Container>
          <Container
            header={
              <Header variant="h2" description="Use filters to process only specific log events for anomaly detection.">
                Filter patterns - optional
              </Header>
            }
          >
            <SpaceBetween size="m">
              <FormField
                label="Anomaly detection filter pattern - optional"
                description="Specify the filter conditions to apply on your log data as it gets evaluated for anomaly detection."
              >
                <TextInput
                  value={pattern}
                  placeholder="Enter filter pattern"
                  onChange={({ detail }) => setPattern(detail.value)}
                />
              </FormField>
              <PatternTest
                groupName={groupName}
                messages={messages}
                onMessages={setMessages}
                streams={streams}
                logData={logData}
                onLogData={setLogData}
                results={results}
                onTest={() => setResults(testMessages(messages, pattern))}
              />
            </SpaceBetween>
          </Container>
          <Container
            header={
              <Header variant="h2" description="We recommend to stick with the default values unless they do not fit your specific needs.">
                Advanced configuration - optional
              </Header>
            }
          >
            <SpaceBetween size="m">
              <FormField
                label="Maximum anomaly visibility period (days)"
                description="Anomalies that continue to occur after this period will automatically be baselined."
              >
                <TextInput
                  type="number"
                  value={visibilityDays}
                  onChange={({ detail }) => setVisibilityDays(detail.value)}
                />
              </FormField>
              <FormField label="KMS key ARN – optional">
                <KmsKeyInput value={kmsKeyId} onChange={({ detail }) => setKmsKeyId(detail.value)} />
              </FormField>
            </SpaceBetween>
          </Container>
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={back}>
                Cancel
              </Button>
              <Button variant="primary" disabled>
                Activate anomaly detection
              </Button>
            </SpaceBetween>
          </Box>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function CreateMetricFilter() {
  const { name } = useParams()
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [flash, addFlash] = useFlash()
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [streams, setStreams] = useState([])
  const [logData, setLogData] = useState('custom')
  const [results, setResults] = useState(null)
  const [criteriaMode, setCriteriaMode] = useState('builder')
  const [form, setForm] = useState({
    pattern: '',
    criteria: '',
    messages: '',
    filterName: '',
    namespace: '',
    createNew: false,
    metricName: '',
    metricValue: '1',
    defaultValue: '',
    unit: null,
    account: false,
    metricRegion: false,
  })

  useEffect(() => {
    if (!account) return undefined
    let live = true
    ;(async () => {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'describe-log-streams',
        params: { logGroupName: name },
      })
      if (!live) return
      setStreams((payloadOf(answer).logStreams || []).map((entry) => entry.logStreamName))
    })().catch(() => {})
    return () => {
      live = false
    }
  }, [account, region, name])

  const set = (field, value) => setForm((current) => ({ ...current, [field]: value }))
  const effectivePattern = [form.pattern.trim(), form.criteria.trim()].filter(Boolean).join(' ')

  const criteriaOptions = useMemo(() => {
    const text = form.criteria.trim()
    if (!text) return [
      { value: 'Account', label: 'Account', description: 'Properties' },
      { value: 'Region', label: 'Region', description: 'Properties' },
    ]
    if (/^(Account|Region)$/.test(text)) return [
      { value: `${text} =`, label: `${text} =`, description: 'Equals' },
      { value: `${text} !=`, label: `${text} !=`, description: 'Does not equal' },
      { value: `${text}:`, label: `${text}:`, description: 'Contains' },
      { value: `${text} !`, label: `${text} !`, description: 'Does not contain' },
    ]
    return []
  }, [form.criteria])

  const back = () =>
    navigate(
      `/cloudwatch/log-groups/${encodeURIComponent(name)}?region=${region}&tab=metric-filters`,
    )

  const create = async () => {
    setBusy(true)
    try {
      const dimensions = [
        form.account ? `@aws.account=${account}` : '',
        form.metricRegion ? `@aws.region=${region}` : '',
      ]
        .filter(Boolean)
        .join(',')
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'put-metric-filter',
        params: {
          logGroupName: name,
          filterName: form.filterName.trim(),
          filterPattern: effectivePattern,
          metricName: form.metricName.trim(),
          metricNamespace: form.namespace.trim(),
          metricValue: form.metricValue.trim() || '1',
          defaultValue: form.defaultValue.trim(),
          unit: form.unit?.value || '',
          dimensions,
        },
      })
      const failure = reply(answer, 'create the metric filter')
      if (failure) {
        addFlash('error', failure)
        return
      }
      back()
    } finally {
      setBusy(false)
    }
  }

  const ready = form.filterName.trim() && form.metricName.trim() && form.namespace.trim()

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Log management', href: `/cloudwatch/log-groups?region=${region}` },
        {
          text: name,
          href: `/cloudwatch/log-groups/${encodeURIComponent(name)}?region=${region}`,
        },
        { text: 'Create metric filter' },
      ]}
    >
      <ContentLayout header={<Header variant="h1">Create metric filter</Header>}>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <div className="cw-wizard">
            <ol className="cw-wizard__steps">
              {WIZARD_STEPS.map((label, index) => (
                <li
                  key={label}
                  className={`cw-wizard__step${index === step ? ' is-active' : ''}${index < step ? ' is-done' : ''}`}
                  aria-current={index === step ? 'step' : undefined}
                >
                  <span className="cw-wizard__dot" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span>
                    Step {index + 1}
                    <br />
                    <strong>{label}</strong>
                  </span>
                </li>
              ))}
            </ol>
            <div className="cw-wizard__body">
              <SpaceBetween size="l">
                <Header variant="h2">{WIZARD_STEPS[step]}</Header>

                {step === 0 && (
                  <>
                    <Container header={<Header variant="h2">Create filter pattern</Header>}>
                      <SpaceBetween size="m">
                        <Box color="text-body-secondary">
                          You can use metric filters to monitor events in a log group as they are
                          sent to CloudWatch Logs. You can monitor and count specific terms or
                          extract values from log events and associate the results with a metric.
                        </Box>
                        <FormField
                          label="Filter pattern"
                          description="Specify the terms or pattern to match in your log events to create metrics."
                        >
                          <Autosuggest
                            value={form.pattern}
                            placeholder="Enter filter pattern"
                            options={METRIC_FILTER_PATTERNS}
                            filteringType="auto"
                            onChange={({ detail }) => set('pattern', detail.value)}
                            i18nStrings={{
                              enteredTextLabel: (text) => `Use "${text}"`,
                            }}
                          />
                        </FormField>
                        <Toggle
                          checked={false}
                          disabled
                          onChange={() => {}}
                          description="When enabled, metric filter will be applied to transformed logs. When disabled, metric filter will be applied to original logs."
                        >
                          Enable metric filter on transformed logs
                        </Toggle>
                        <div className="cw-criteria">
                          <FormField
                            label="Field selection criteria - optional"
                            description="Filtering options based on account and region provided for centralized log groups"
                            stretch
                          >
                            {criteriaMode === 'builder' ? (
                              <SpaceBetween size="xxs">
                                <Autosuggest
                                  value={form.criteria}
                                  placeholder="Search and select Field selection criteria"
                                  options={criteriaOptions}
                                  filteringType="auto"
                                  onChange={({ detail }) => set('criteria', detail.value)}
                                  empty={
                                    form.criteria.trim()
                                      ? 'Type the field value'
                                      : 'Select Account or Region'
                                  }
                                  i18nStrings={{
                                    enteredTextLabel: (text) => `Use "${text}"`,
                                  }}
                                />
                                {/^(Account|Region)\s*(=|!=|:|!)$/.test(form.criteria.trim()) && (
                                  <Box color="text-body-secondary" fontSize="body-s">
                                    Use: &quot;{form.criteria.trim()}&quot; — type the value next.
                                  </Box>
                                )}
                              </SpaceBetween>
                            ) : (
                              <Textarea
                                rows={2}
                                value={form.criteria}
                                ariaLabel="Field selection criteria editor"
                                placeholder="Account = 111122223333"
                                onChange={({ detail }) => set('criteria', detail.value)}
                              />
                            )}
                          </FormField>
                          <SegmentedControl
                            selectedId={criteriaMode}
                            onChange={({ detail }) => setCriteriaMode(detail.selectedId)}
                            options={[
                              { id: 'builder', text: 'Builder' },
                              { id: 'editor', text: 'Editor' },
                            ]}
                          />
                        </div>
                      </SpaceBetween>
                    </Container>
                    <Container header={<Header variant="h2">Test pattern</Header>}>
                      <PatternTest
                        groupName={name}
                        messages={form.messages}
                        onMessages={(value) => set('messages', value)}
                        streams={streams}
                        logData={logData}
                        onLogData={setLogData}
                        results={results}
                        onTest={() => setResults(testMessages(form.messages, effectivePattern))}
                      />
                    </Container>
                  </>
                )}

                {step === 1 && (
                  <>
                    <Container header={<Header variant="h2">Create filter name</Header>}>
                      <SpaceBetween size="m">
                        <Box color="text-body-secondary">
                          Log events that match the pattern you define are recorded to the metric
                          that you specify. You can graph the metric and set alarms to notify you.
                        </Box>
                        <FormField label="Filter name">
                          <TextInput
                            value={form.filterName}
                            placeholder="Enter filter name"
                            onChange={({ detail }) => set('filterName', detail.value)}
                          />
                        </FormField>
                        <FormField label="Filter pattern">
                          <TextInput value={effectivePattern} readOnly />
                        </FormField>
                        <Toggle
                          checked={false}
                          disabled
                          onChange={() => {}}
                          description="When enabled, metric filter will be applied to transformed logs. When disabled, metric filter will be applied to original logs."
                        >
                          Enable metric filter on transformed logs
                        </Toggle>
                      </SpaceBetween>
                    </Container>
                    <Container header={<Header variant="h2">Metric details</Header>}>
                      <SpaceBetween size="m">
                        <FormField
                          label="Metric namespace"
                          description="Namespaces let you group similar metrics."
                        >
                          <div className="cw-inline-field">
                            <TextInput
                              value={form.namespace}
                              placeholder="Enter metric namespace"
                              onChange={({ detail }) => set('namespace', detail.value)}
                            />
                            <Toggle
                              checked={form.createNew}
                              onChange={({ detail }) => set('createNew', detail.checked)}
                            >
                              Create new
                            </Toggle>
                          </div>
                        </FormField>
                        <Box color="text-body-secondary" fontSize="body-s">
                          Namespaces can be up to 255 characters long; all characters are valid
                          except for colon(:) at the start of the name.
                        </Box>
                        <FormField
                          label="Metric name"
                          description="Metric name identifies this metric, and must be unique within the namespace."
                        >
                          <TextInput
                            value={form.metricName}
                            placeholder="Enter metric name"
                            onChange={({ detail }) => set('metricName', detail.value)}
                          />
                        </FormField>
                        <Box color="text-body-secondary" fontSize="body-s">
                          Metric name can be up to 255 characters long; all characters are valid
                          except for colon(:), asterisk(*), dollar($), and space( ).
                        </Box>
                        <FormField
                          label="Metric value"
                          description="Metric value is the value published to the metric name when a Filter Pattern match occurs."
                        >
                          <TextInput
                            value={form.metricValue}
                            placeholder="Enter metric value"
                            onChange={({ detail }) => set('metricValue', detail.value)}
                          />
                        </FormField>
                        <FormField
                          label="Default value - optional"
                          description="The default value is published to the metric when the pattern does not match. If you leave this blank, no value is published when there is no match."
                        >
                          <TextInput
                            value={form.defaultValue}
                            placeholder="Enter default value"
                            onChange={({ detail }) => set('defaultValue', detail.value)}
                          />
                        </FormField>
                        <FormField label="Unit - optional">
                          <Select
                            selectedOption={form.unit}
                            placeholder="Select a unit"
                            options={METRIC_UNITS}
                            onChange={({ detail }) => set('unit', detail.selectedOption)}
                          />
                        </FormField>
                        <Header variant="h3">Dimensions</Header>
                        <Box color="text-body-secondary">
                          A dimension is a name/value pair that is a part of the identity of a
                          metric. You can assign up to 3 dimensions to a metric.
                        </Box>
                        <Box variant="awsui-key-label">System fields</Box>
                        <Checkbox
                          checked={form.account}
                          onChange={({ detail }) => set('account', detail.checked)}
                        >
                          @aws.account
                        </Checkbox>
                        <Checkbox
                          checked={form.metricRegion}
                          onChange={({ detail }) => set('metricRegion', detail.checked)}
                        >
                          @aws.region
                        </Checkbox>
                      </SpaceBetween>
                    </Container>
                  </>
                )}

                {step === 2 && (
                  <Container header={<Header variant="h2">Filter review</Header>}>
                    <ColumnLayout columns={2} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">Filter name</Box>
                        <span>{form.filterName.trim() || '\u2014'}</span>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Filter pattern</Box>
                        <span className="mono">{effectivePattern || '\u2014'}</span>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Metric namespace</Box>
                        <span>{form.namespace.trim() || '\u2014'}</span>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Metric name</Box>
                        <span>{form.metricName.trim() || '\u2014'}</span>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Metric value</Box>
                        <span>{form.metricValue.trim() || '1'}</span>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Default value</Box>
                        <span>{form.defaultValue.trim() || '\u2014'}</span>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Unit</Box>
                        <span>{form.unit?.value || '\u2014'}</span>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Dimensions</Box>
                        <span>
                          {[
                            form.account ? '@aws.account' : '',
                            form.metricRegion ? '@aws.region' : '',
                          ]
                            .filter(Boolean)
                            .join(', ') || '\u2014'}
                        </span>
                      </div>
                    </ColumnLayout>
                  </Container>
                )}

                <Box float="right">
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant="link" onClick={back}>
                      Cancel
                    </Button>
                    {step > 0 && (
                      <Button onClick={() => setStep((current) => current - 1)}>Previous</Button>
                    )}
                    {step < 2 ? (
                      <Button
                        variant="primary"
                        disabled={step === 1 && !ready}
                        onClick={() => setStep((current) => current + 1)}
                      >
                        Next
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        loading={busy}
                        disabled={!ready}
                        onClick={() => {
                          create()
                        }}
                      >
                        Create
                      </Button>
                    )}
                  </SpaceBetween>
                </Box>
              </SpaceBetween>
            </div>
          </div>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ConfirmModal({ visible, busy, title, body, action, onClose, onSave }) {
  if (!visible) return null
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={title}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={onSave}>
              {action}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <Box>{body}</Box>
    </Modal>
  )
}
