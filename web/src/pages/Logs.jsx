// CloudWatch Logs: the group list, a group's streams, and a bounded window of its events.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

// A refusal from the emulator is a result on these pages: read `ok` rather than catching the status.
const run = (payload) => api.exec(payload, { keepErrors: true })

const RANGES = [
  { label: 'Last 15 minutes', value: '15' },
  { label: 'Last hour', value: '60' },
  { label: 'Last 24 hours', value: '1440' },
  { label: 'Last 7 days', value: '10080' },
  { label: 'Last 30 days', value: '43200' },
  { label: 'All retained', value: '0' },
]
const ALL_RETAINED = RANGES[RANGES.length - 1]

function payloadOf(answer) {
  try {
    return JSON.parse(answer.body || '{}')
  } catch {
    return {}
  }
}

function reply(answer, what) {
  if (answer.ok) return null
  return `Could not ${what}: ${answer.error || `HTTP ${answer.status}`}.`
}

function millis(value) {
  const number = Number(value)
  if (!number) return 0
  return number < 1e12 ? number * 1000 : number
}

function stamp(value) {
  const number = millis(value)
  if (!number) return '\u2014'
  return `${new Date(number).toISOString().replace('T', ' ').slice(0, 23)} UTC`
}

function bytes(value) {
  const number = Number(value)
  if (!number) return '\u2014'
  if (number < 1024) return `${number} bytes`
  if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KB`
  return `${(number / 1024 / 1024).toFixed(1)} MB`
}

function retention(value) {
  return value ? `${value} days` : 'Never expire'
}

function useFlash() {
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
      setRows(payloadOf(answer).logGroups || [])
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

  return (
    <Shell breadcrumbs={[{ text: 'CloudWatch Logs' }, { text: 'Log groups' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Log groups in this account and the region the console is reading. A writer creates the group and its streams; the console sets retention and reads the events."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => setModal({ kind: 'create' })}>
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
          <ConsoleTable
            tableId="logs-groups"
            items={rows}
            paginated
            itemNoun="log groups"
            preferencesTitle="Log group preferences"
            filterPlaceholder="Find a log group by name"
            loading={loading}
            loadingText="Reading log groups"
            trackBy={(item) => item.logGroupName}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Log group',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/logs/groups/${encodeURIComponent(item.logGroupName)}?region=${region}`,
                      )
                    }
                  >
                    {item.logGroupName}
                  </Button>
                ),
                sortingField: 'logGroupName',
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
                    <Button
                      variant="inline-link"
                      onClick={() => setModal({ kind: 'retention', group: item })}
                    >
                      Retention
                    </Button>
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
            header={<Header counter={`(${rows.length})`}>Log groups</Header>}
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
        </SpaceBetween>
      </ContentLayout>

      <NameModal
        visible={modal?.kind === 'create'}
        busy={busy}
        title="Create a log group"
        label="Log group name"
        action="Create"
        onClose={() => setModal(null)}
        onSave={(name) => act('create-log-group', { logGroupName: name }, 'created the log group')}
      />
      <RetentionModal
        visible={modal?.kind === 'retention'}
        busy={busy}
        group={modal?.group}
        onClose={() => setModal(null)}
        onSave={(days) =>
          act(
            days === 'forever' ? 'delete-retention' : 'put-retention',
            days === 'forever'
              ? { logGroupName: modal.group.logGroupName }
              : { logGroupName: modal.group.logGroupName, retentionInDays: days },
            days === 'forever' ? 'cleared the retention policy' : 'set the retention policy',
          )
        }
      />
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

export function LogGroup() {
  const { name } = useParams()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [group, setGroup] = useState(null)
  const [streams, setStreams] = useState([])
  const [stream, setStream] = useState('')
  const [range, setRange] = useState(ALL_RETAINED)
  const [limit, setLimit] = useState('100')
  const [pattern, setPattern] = useState('')
  const [events, setEvents] = useState([])
  const [eventsError, setEventsError] = useState('')
  const [loading, setLoading] = useState(true)
  const [eventsLoading, setEventsLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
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
      const found = (payloadOf(groups).logGroups || []).find(
        (entry) => entry.logGroupName === name,
      )
      setGroup(found || null)
      const foundStreams = payloadOf(listed).logStreams || []
      setStreams(foundStreams)
      setError(reply(listed, 'read the streams') || '')
      setStream((current) =>
        current && foundStreams.some((entry) => entry.logStreamName === current)
          ? current
          : foundStreams[0]?.logStreamName || '',
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const groupArn = (
    group?.arn ||
    group?.logGroupArn ||
    `arn:aws:logs:${region}:${account}:log-group:${name}`
  ).replace(/:\*$/, '')
  const streamArn = stream ? `${groupArn}:log-stream:${stream}` : ''

  const read = useCallback(async () => {
    if (!stream) {
      setEvents([])
      setEventsError('Choose a stream to read.')
      return
    }
    setEventsLoading(true)
    try {
      const end = Date.now()
      const start = range.value === '0' ? 0 : end - Number(range.value) * 60 * 1000
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: pattern.trim() ? 'filter-events' : 'get-events',
        params: {
          logGroupName: name,
          ...(pattern.trim() ? {} : { logStreamName: stream }),
          ...(pattern.trim() ? { filterPattern: pattern.trim() } : {}),
          startTime: String(start),
          endTime: String(end),
          limit,
        },
      })
      setEvents(payloadOf(answer).events || [])
      setEventsError(reply(answer, 'read the events') || '')
    } finally {
      setEventsLoading(false)
    }
  }, [account, region, name, stream, range, limit, pattern])

  useEffect(() => {
    if (stream) read()
    // Selecting a stream reads its logs; the Refresh button re-reads with the current filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream])

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch Logs', href: `/logs/home?region=${region}` },
        { text: 'Log groups', href: `/logs/home?region=${region}` },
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
                <CopyToClipboard
                  variant="icon"
                  textToCopy={groupArn}
                  copyButtonAriaLabel="Copy ARN"
                  copySuccessText="Log group ARN copied"
                  copyErrorText="Could not copy the ARN"
                  onCopySuccess={() => addFlash('success', 'Log group ARN copied.')}
                  onCopyFailure={() => addFlash('error', 'Could not copy the ARN.')}
                />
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

          <Container header={<Header variant="h2" counter={`(${streams.length})`}>Streams</Header>}>
            <Table
              items={streams}
              loading={loading}
              selectionType="single"
              selectedItems={streams.filter((entry) => entry.logStreamName === stream)}
              onSelectionChange={({ detail }) =>
                setStream(detail.selectedItems[0]?.logStreamName || '')
              }
              trackBy={(entry) => entry.logStreamName}
              columnDefinitions={[
                {
                  id: 'name',
                  header: 'Log stream',
                  cell: (entry) => (
                    <Button
                      variant="inline-link"
                      onClick={() => setStream(entry.logStreamName)}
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
              empty={<Box textAlign="center">No streams in this group; a writer creates them.</Box>}
            />
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    {stream && (
                      <CopyToClipboard
                        variant="icon"
                        textToCopy={streamArn}
                        copyButtonAriaLabel="Copy stream ARN"
                        copySuccessText="Log stream ARN copied"
                        copyErrorText="Could not copy the ARN"
                        onCopySuccess={() => addFlash('success', 'Log stream ARN copied.')}
                        onCopyFailure={() => addFlash('error', 'Could not copy the ARN.')}
                      />
                    )}
                    <Button
                      iconName="refresh"
                      ariaLabel="Read events"
                      loading={eventsLoading}
                      disabled={!stream}
                      onClick={read}
                    >
                      Refresh
                    </Button>
                  </SpaceBetween>
                }
              >
                Events
              </Header>
            }
          >
            <SpaceBetween size="m">
              {stream && (
                <Box>
                  <Box variant="awsui-key-label">Log stream ARN</Box>
                  <span className="mono">{streamArn}</span>
                </Box>
              )}
              <ColumnLayout columns={3}>
                <FormField label="Time range">
                  <Select
                    selectedOption={range}
                    options={RANGES}
                    onChange={({ detail }) => setRange(detail.selectedOption)}
                  />
                </FormField>
                <FormField label="Limit" description="The newest N events in the window.">
                  <Input type="number" value={limit} onChange={({ detail }) => setLimit(detail.value)} />
                </FormField>
                <FormField label="Filter pattern" description="Empty reads the newest events; a pattern filters them.">
                  <Input value={pattern} onChange={({ detail }) => setPattern(detail.value)} />
                </FormField>
              </ColumnLayout>
              {eventsError && (
                <Alert type="info" header="Nothing to show">
                  {eventsError}
                </Alert>
              )}
              <Table
                items={events}
                loading={eventsLoading}
                trackBy={(entry) => `${entry.timestamp}-${entry.message}`}
                columnDefinitions={[
                  {
                    id: 'time',
                    header: 'Timestamp',
                    cell: (entry) => stamp(entry.timestamp),
                    width: 240,
                  },
                  { id: 'message', header: 'Message', cell: (entry) => entry.message },
                ]}
                empty={
                  <Box textAlign="center">
                    {stream
                      ? 'No events in this window. Refresh to read the newest ones.'
                      : 'Select a stream above.'}
                  </Box>
                }
              />
              <Box color="text-body-secondary" fontSize="body-s">
                A bounded read: the console asks for one page of the window and polls when you
                refresh. StartLiveTail, which holds a connection open, is over the wire only.
              </Box>
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

function NameModal({ visible, busy, title, label, action, onClose, onSave }) {
  const [name, setName] = useState('')
  useEffect(() => {
    if (visible) setName('')
  }, [visible])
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
            <Button
              variant="primary"
              loading={busy}
              disabled={!name.trim()}
              onClick={() => onSave(name.trim())}
            >
              {action}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <FormField label={label}>
        <Input value={name} onChange={({ detail }) => setName(detail.value)} />
      </FormField>
    </Modal>
  )
}

function RetentionModal({ visible, busy, group, onClose, onSave }) {
  const [days, setDays] = useState('30')
  useEffect(() => {
    if (visible) setDays(String(group?.retentionInDays || 30))
  }, [visible, group])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Set retention"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="normal" loading={busy} onClick={() => onSave('forever')}>
              Never expire
            </Button>
            <Button variant="primary" loading={busy} onClick={() => onSave(days)}>
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <FormField label="Retention in days" description="A retention policy is one of AWS's fixed values; the emulator stores whatever number it is given.">
        <Input type="number" value={days} onChange={({ detail }) => setDays(detail.value)} />
      </FormField>
    </Modal>
  )
}

function ConfirmModal({ visible, busy, title, body, action, onClose, onSave }) {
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
