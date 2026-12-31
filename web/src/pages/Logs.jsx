// CloudWatch Logs: the group list, a group's streams, events, filters and tags.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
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
import ArnValue from '../components/ArnValue'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { emptyTagRows, filledTagRows, tagRowsToText } from '../tags'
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
const ALL_RETAINED = RANGES[RANGES.length - 1]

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
    } else if (detail.id === 'metric-filter') openTab('metric-filters', 'metric-filter')
    else if (detail.id === 'subscription-filter') {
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
                content: (
                  <Alert type="info" header="Data protection is not available in this emulator">
                    The emulator does not implement the CloudWatch Logs data-protection policy
                    operations (PutDataProtectionPolicy, GetDataProtectionPolicy and
                    DeleteDataProtectionPolicy), so this group carries no masking policy here.
                  </Alert>
                ),
              },
              {
                id: 'anomaly-detection',
                label: 'Anomaly detection',
                content: (
                  <Alert type="info" header="Anomaly detection is not available in this emulator">
                    The emulator does not implement the CloudWatch Logs anomaly-detector operations
                    (CreateLogAnomalyDetector, ListLogAnomalyDetectors and the rest), so this group
                    has no anomalies to read.
                  </Alert>
                ),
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
                content: (
                  <Alert type="info" header="Transformer is not available in this emulator">
                    The emulator does not implement the log transformer operations (PutTransformer,
                    GetTransformer, DeleteTransformer and TestTransformer), so this group has no
                    transformer to read.
                  </Alert>
                ),
              },
            ]}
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

export function LogStream() {
  const { name, stream } = useParams()
  const { account, region } = useSession()
  const [searchParams] = useSearchParams()
  const [flash, addFlash] = useFlash()
  const [group, setGroup] = useState(null)
  const [info, setInfo] = useState(null)
  const [range, setRange] = useState(ALL_RETAINED)
  const [limit, setLimit] = useState('100')
  const [pattern, setPattern] = useState('')
  const [order, setOrder] = useState(NEWEST_FIRST)
  const [live, setLive] = useState(searchParams.get('live') === '1')
  const [events, setEvents] = useState([])
  const [eventsError, setEventsError] = useState('')
  const [eventsLoading, setEventsLoading] = useState(false)
  const tailRef = useRef(null)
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
        const end = Date.now()
        const start = range.value === '0' ? 0 : end - Number(range.value) * 60 * 1000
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
    [account, region, name, stream, range, limit, pattern, order],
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

  useEffect(() => {
    if (!live || order.value !== 'oldest' || !tailRef.current) return
    tailRef.current.scrollTop = tailRef.current.scrollHeight
  }, [live, order, sorted])

  const groupArn = (
    group?.arn ||
    group?.logGroupArn ||
    `arn:aws:logs:${region}:${account}:log-group:${name}`
  ).replace(/:\*$/, '')
  const streamArn = `${groupArn}:log-stream:${stream}`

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
            description={`Log stream in ${name}.`}
            actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={() => read()} />}
          >
            {stream}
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
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <Button
                    iconName="refresh"
                    ariaLabel="Read events"
                    loading={eventsLoading}
                    onClick={() => read()}
                  >
                    Refresh
                  </Button>
                }
              >
                Log events
              </Header>
            }
          >
            <SpaceBetween size="m">
              <ColumnLayout columns={4}>
                <FormField label="Time range">
                  <Select
                    selectedOption={range}
                    options={RANGES}
                    onChange={({ detail }) => setRange(detail.selectedOption)}
                  />
                </FormField>
                <FormField label="Limit" description="How many events to read from one end of the window.">
                  <TextInput
                    type="number"
                    value={limit}
                    onChange={({ detail }) => setLimit(detail.value)}
                  />
                </FormField>
                <FormField label="Filter pattern">
                  <Input value={pattern} onChange={({ detail }) => setPattern(detail.value)} />
                </FormField>
                <FormField label="Order">
                  <Select
                    selectedOption={order}
                    options={ORDER_OPTIONS}
                    onChange={({ detail }) => setOrder(detail.selectedOption)}
                  />
                </FormField>
              </ColumnLayout>
              <Toggle
                checked={live}
                onChange={({ detail }) => setLive(detail.checked)}
                description="Reads the stream again every 3 seconds while on."
              >
                Live tail
              </Toggle>
              {eventsError && (
                <Alert type="info" header="Nothing to show">
                  {eventsError}
                </Alert>
              )}
              <div
                className="log-tail"
                ref={tailRef}
                role="log"
                aria-live="off"
                aria-label="Log events"
                tabIndex={0}
              >
                {sorted.length === 0 ? (
                  <p className="log-tail__empty">
                    {eventsLoading ? 'Reading events…' : 'No events in this window.'}
                  </p>
                ) : (
                  sorted.map((entry, index) => (
                    <div className="log-tail__line" key={`${entry.timestamp}-${index}`}>
                      <span className="log-tail__time">{stamp(entry.timestamp)}</span>
                      <span className="log-tail__message">
                        {String(entry.message ?? '').replace(/\n$/, '')}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <Box color="text-body-secondary" fontSize="body-s">
                A bounded read shown like tail. Live tail polls every 3 seconds; StartLiveTail,
                which holds a connection open, is over the wire only.
              </Box>
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

function MetricFiltersPanel({ groupName, onFlash, autoCreate = false }) {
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
      filterPattern: '',
      metricName: '',
      metricNamespace: '',
      metricValue: '1',
      defaultValue: '',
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
        operation: 'describe-metric-filters',
        params: { logGroupName: groupName },
      })
      setRows(payloadOf(answer).metricFilters || [])
      const problem = reply(answer, 'read metric filters')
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
                <Button iconName="refresh" ariaLabel="Refresh metric filters" onClick={load} />
                <Button variant="primary" onClick={openCreate}>
                  Create metric filter
                </Button>
              </SpaceBetween>
            }
          >
            Metric filters
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          trackBy={(item) => item.filterName}
          columnDefinitions={[
            { id: 'name', header: 'Filter name', cell: (item) => item.filterName },
            { id: 'pattern', header: 'Filter pattern', cell: (item) => item.filterPattern || '\u2014' },
            {
              id: 'metric',
              header: 'Metric',
              cell: (item) => item.metricTransformations?.[0]?.metricName || '\u2014',
            },
            {
              id: 'namespace',
              header: 'Namespace',
              cell: (item) => item.metricTransformations?.[0]?.metricNamespace || '\u2014',
            },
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
          empty={<Box textAlign="center">No metric filters on this log group.</Box>}
        />
      </Container>

      <Modal
        visible={modal?.kind === 'create'}
        onDismiss={() => setModal(null)}
        header="Create metric filter"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!form.filterName?.trim() || !form.metricName?.trim() || !form.metricNamespace?.trim()}
                onClick={() =>
                  act(
                    'put-metric-filter',
                    {
                      logGroupName: groupName,
                      filterName: form.filterName.trim(),
                      filterPattern: form.filterPattern,
                      metricName: form.metricName.trim(),
                      metricNamespace: form.metricNamespace.trim(),
                      metricValue: form.metricValue || '1',
                      defaultValue: form.defaultValue,
                    },
                    'saved the metric filter',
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
          <FormField label="Filter pattern">
            <Textarea
              rows={3}
              value={form.filterPattern || ''}
              onChange={({ detail }) => set('filterPattern', detail.value)}
            />
          </FormField>
          <FormField label="Metric namespace">
            <Input
              value={form.metricNamespace || ''}
              onChange={({ detail }) => set('metricNamespace', detail.value)}
            />
          </FormField>
          <FormField label="Metric name">
            <Input value={form.metricName || ''} onChange={({ detail }) => set('metricName', detail.value)} />
          </FormField>
          <FormField label="Metric value" description="A literal or a $ extraction.">
            <Input value={form.metricValue || ''} onChange={({ detail }) => set('metricValue', detail.value)} />
          </FormField>
          <FormField label="Default value">
            <Input
              value={form.defaultValue || ''}
              onChange={({ detail }) => set('defaultValue', detail.value)}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the metric filter"
        body={`Delete ${modal?.filter?.filterName || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() =>
          act(
            'delete-metric-filter',
            { logGroupName: groupName, filterName: modal.filter.filterName },
            'deleted the metric filter',
          )
        }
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
                <TextInput
                  value={kmsKey}
                  placeholder="arn:aws:kms:us-east-1:111111111111:key/..."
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
