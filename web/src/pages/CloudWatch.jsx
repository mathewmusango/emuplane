// CloudWatch: the overview, Logs Insights queries and the vended-log delivery surfaces.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Multiselect from '@cloudscape-design/components/multiselect'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import ArnValue from '../components/ArnValue'
import ConsoleTable from '../components/ConsoleTable'
import { PolicyEditor } from '../components/PolicyEditor'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { RANGES, ConfirmModal, bytes, payloadOf, reply, run, stamp, useFlash } from './Logs'

function useServiceCall() {
  const { account, region } = useSession()
  return useCallback(
    (service, operation, params = {}) =>
      run({ account, region, service, operation, params }),
    [account, region],
  )
}

function stateOf(alarm) {
  return alarm.StateValue || 'INSUFFICIENT_DATA'
}

function alarmMetric(alarm) {
  if (!alarm.MetricName) return 'Composite'
  return `${alarm.Namespace || ''}/${alarm.MetricName}`.replace(/^\//, '')
}

export function CloudWatchOverview() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const call = useServiceCall()
  const [flash] = useFlash()
  const [alarms, setAlarms] = useState([])
  const [groups, setGroups] = useState([])
  const [metrics, setMetrics] = useState([])
  const [dashboards, setDashboards] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [alarmAnswer, groupAnswer, metricAnswer, dashAnswer] = await Promise.all([
        call('monitoring', 'describe-alarms', {}),
        call('logs', 'describe-log-groups', {}),
        call('monitoring', 'list-metrics', {}),
        call('monitoring', 'list-dashboards', {}),
      ])
      const alarmBody = payloadOf(alarmAnswer)
      setAlarms([...(alarmBody.MetricAlarms || []), ...(alarmBody.CompositeAlarms || [])])
      setGroups(payloadOf(groupAnswer).logGroups || [])
      setMetrics(payloadOf(metricAnswer).Metrics || [])
      setDashboards(payloadOf(dashAnswer).DashboardEntries || [])
      setError(reply(alarmAnswer, 'read alarms') || reply(groupAnswer, 'read log groups') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, call])

  useEffect(() => {
    load()
  }, [load])

  const counts = useMemo(() => {
    const tally = { ALARM: 0, INSUFFICIENT_DATA: 0, OK: 0 }
    for (const alarm of alarms) tally[stateOf(alarm)] = (tally[stateOf(alarm)] || 0) + 1
    return tally
  }, [alarms])
  const stored = useMemo(
    () => groups.reduce((total, group) => total + Number(group.storedBytes || 0), 0),
    [groups],
  )
  const namespaces = useMemo(
    () => new Set(metrics.map((metric) => metric.Namespace).filter(Boolean)).size,
    [metrics],
  )
  const recentAlarms = useMemo(() => alarms.slice(0, 5), [alarms])
  const newestGroups = useMemo(
    () =>
      [...groups]
        .sort((left, right) => Number(right.creationTime || 0) - Number(left.creationTime || 0))
        .slice(0, 5),
    [groups],
  )

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Overview' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Logs, metrics, alarms and dashboards in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh CloudWatch overview" onClick={load} />
              </SpaceBetween>
            }
          >
            CloudWatch overview
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read CloudWatch">
              {error}
            </Alert>
          )}

          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <Button onClick={() => navigate(`/cloudwatch/alarms?region=${region}`)}>
                    View alarms
                  </Button>
                }
              >
                Alarms by state
              </Header>
            }
          >
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">In alarm</Box>
                <Box fontSize="display-l" fontWeight="bold">
                  {counts.ALARM || 0}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Insufficient data</Box>
                <Box fontSize="display-l" fontWeight="bold">
                  {counts.INSUFFICIENT_DATA || 0}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">OK</Box>
                <Box fontSize="display-l" fontWeight="bold">
                  {counts.OK || 0}
                </Box>
              </div>
            </ColumnLayout>
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button onClick={() => navigate(`/cloudwatch/log-groups?region=${region}`)}>
                      Log groups
                    </Button>
                    <Button onClick={() => navigate(`/cloudwatch/metrics?region=${region}`)}>
                      All metrics
                    </Button>
                    <Button onClick={() => navigate(`/cloudwatch/dashboards?region=${region}`)}>
                      Dashboards
                    </Button>
                  </SpaceBetween>
                }
              >
                Resources
              </Header>
            }
          >
            <ColumnLayout columns={4} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Log groups</Box>
                <Box fontSize="display-l" fontWeight="bold">
                  {loading ? '…' : groups.length}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Stored log data</Box>
                <Box fontSize="display-l" fontWeight="bold">
                  {bytes(stored)}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Metrics</Box>
                <Box fontSize="display-l" fontWeight="bold">
                  {loading ? '…' : metrics.length}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Dashboards</Box>
                <Box fontSize="display-l" fontWeight="bold">
                  {loading ? '…' : dashboards.length}
                </Box>
              </div>
            </ColumnLayout>
            <Box color="text-body-secondary" fontSize="body-s">
              {namespaces} metric namespace{namespaces === 1 ? '' : 's'} in this region.
            </Box>
          </Container>

          <ColumnLayout columns={2}>
            <Container
              header={
                <Header
                  variant="h2"
                  counter={`(${alarms.length})`}
                  actions={
                    <Button onClick={() => navigate(`/cloudwatch/alarms?region=${region}`)}>
                      View alarms
                    </Button>
                  }
                >
                  Recent alarms
                </Header>
              }
            >
              <Table
                items={recentAlarms}
                loading={loading}
                trackBy={(item) => item.AlarmName}
                columnDefinitions={[
                  {
                    id: 'name',
                    header: 'Name',
                    cell: (item) => (
                      <Button
                        variant="inline-link"
                        onClick={() => navigate(`/cloudwatch/alarms?region=${region}`)}
                      >
                        {item.AlarmName}
                      </Button>
                    ),
                  },
                  { id: 'state', header: 'State', cell: (item) => stateOf(item), width: 150 },
                  { id: 'metric', header: 'Metric', cell: (item) => alarmMetric(item) },
                ]}
                empty={<Box textAlign="center">No alarms. Create an alarm to watch a metric.</Box>}
              />
            </Container>

            <Container
              header={
                <Header
                  variant="h2"
                  counter={`(${groups.length})`}
                  actions={
                    <Button onClick={() => navigate(`/cloudwatch/log-groups?region=${region}`)}>
                      View all
                    </Button>
                  }
                >
                  Newest log groups
                </Header>
              }
            >
              <Table
                items={newestGroups}
                loading={loading}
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
                            `/cloudwatch/log-groups/${encodeURIComponent(item.logGroupName)}?region=${region}`,
                          )
                        }
                      >
                        {item.logGroupName}
                      </Button>
                    ),
                  },
                  {
                    id: 'created',
                    header: 'Creation time',
                    cell: (item) => stamp(item.creationTime),
                    width: 220,
                  },
                ]}
                empty={<Box textAlign="center">Log groups appear when your applications write logs.</Box>}
              />
            </Container>
          </ColumnLayout>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

const DEFAULT_QUERY = 'fields @timestamp, @message | sort @timestamp desc | limit 20'

function rowsOf(payload) {
  const rows = payload.results || []
  return rows.map((row) =>
    Object.fromEntries((row || []).map(({ field, value }) => [field || '', value])),
  )
}

function columnsOf(rows) {
  const keys = []
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!keys.includes(key)) keys.push(key)
    }
  }
  const order = ['@timestamp', '@message', '@logStream', '@log', '@ptr']
  return [...order.filter((key) => keys.includes(key)), ...keys.filter((key) => !order.includes(key))]
}

export function CloudWatchLogsInsights() {
  const { account, region } = useSession()
  const call = useServiceCall()
  const [searchParams] = useSearchParams()
  const requested = useMemo(
    () =>
      (searchParams.get('logGroups') || '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    [searchParams],
  )
  const prefilled = useRef(false)
  const [flash, addFlash] = useFlash()
  const [groups, setGroups] = useState([])
  const [selected, setSelected] = useState([])
  const [query, setQuery] = useState(DEFAULT_QUERY)
  const [range, setRange] = useState(RANGES[1])
  const [results, setResults] = useState([])
  const [statistics, setStatistics] = useState(null)
  const [queryId, setQueryId] = useState('')
  const [loadingGroups, setLoadingGroups] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')

  const loadGroups = useCallback(async () => {
    if (!account) return
    setLoadingGroups(true)
    try {
      const answer = await call('logs', 'describe-log-groups', {})
      const listed = payloadOf(answer).logGroups || []
      setGroups(listed)
      if (!prefilled.current && requested.length) {
        prefilled.current = true
        setSelected(
          listed
            .filter((group) => requested.includes(group.logGroupName))
            .map((group) => ({ label: group.logGroupName, value: group.logGroupName })),
        )
      }
    } finally {
      setLoadingGroups(false)
    }
  }, [account, call, requested])

  useEffect(() => {
    loadGroups()
  }, [loadGroups])

  const options = useMemo(
    () => groups.map((group) => ({ label: group.logGroupName, value: group.logGroupName })),
    [groups],
  )

  const runQuery = async () => {
    if (!selected.length) {
      setError('Choose at least one log group to query.')
      return
    }
    if (!query.trim()) {
      setError('Enter a query.')
      return
    }
    setError('')
    setRunning(true)
    try {
      const end = Math.floor(Date.now() / 1000) + 1
      const start = range.value === '0' ? 0 : end - Number(range.value) * 60
      const started = await call('logs', 'start-query', {
        logGroupNames: selected.map((option) => option.value).join(','),
        queryString: query,
        startTime: String(start),
        endTime: String(end),
      })
      const problem = reply(started, 'start the query')
      if (problem) {
        setError(problem)
        return
      }
      const startedBody = payloadOf(started)
      setQueryId(startedBody.queryId || '')
      const answer = await call('logs', 'get-query-results', {
        queryId: startedBody.queryId,
      })
      const resultProblem = reply(answer, 'read query results')
      if (resultProblem) {
        setError(resultProblem)
        return
      }
      const payload = payloadOf(answer)
      setResults(rowsOf(payload))
      setStatistics(payload.statistics || null)
      if (payload.status && payload.status !== 'Complete') {
        addFlash('info', `Query status: ${payload.status}.`)
      }
    } finally {
      setRunning(false)
    }
  }

  const stopQuery = async () => {
    if (!queryId) return
    setRunning(true)
    try {
      const answer = await call('logs', 'stop-query', { queryId })
      const problem = reply(answer, 'stop the query')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', 'Query stopped.')
    } finally {
      setRunning(false)
    }
  }

  const columns = columnsOf(results)

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Logs Insights' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Query one or more log groups with the CloudWatch Logs Insights query language. The emulator answers fields, chained filter, sort @timestamp and limit."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh log groups" onClick={loadGroups} />
              </SpaceBetween>
            }
          >
            Logs Insights
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button loading={running} disabled={!queryId} onClick={stopQuery}>
                      Stop query
                    </Button>
                    <Button variant="primary" loading={running} onClick={runQuery}>
                      Run query
                    </Button>
                  </SpaceBetween>
                }
              >
                Query
              </Header>
            }
          >
            <SpaceBetween size="m">
              <FormField label="Log groups" description="One or more groups to query.">
                <Multiselect
                  selectedOptions={selected}
                  options={options}
                  loadingText="Reading log groups"
                  statusType={loadingGroups ? 'loading' : undefined}
                  onChange={({ detail }) => setSelected(detail.selectedOptions)}
                  placeholder="Choose log groups"
                  tokenLimit={3}
                />
              </FormField>
              <FormField label="Time range">
                <Select
                  selectedOption={range}
                  options={RANGES}
                  onChange={({ detail }) => setRange(detail.selectedOption)}
                />
              </FormField>
              <FormField
                label="Query"
                description="fields @timestamp, @message | filter @message like /ERROR/ | sort @timestamp desc | limit 20"
              >
                <Textarea
                  rows={5}
                  value={query}
                  onChange={({ detail }) => setQuery(detail.value)}
                />
              </FormField>
              {error && (
                <Alert type="error" header="Could not run the query">
                  {error}
                </Alert>
              )}
            </SpaceBetween>
          </Container>

          <Container
            header={
              <Header variant="h2" counter={`(${results.length})`}>
                Results
              </Header>
            }
          >
            <SpaceBetween size="m">
              {statistics && (
                <Box color="text-body-secondary" fontSize="body-s">
                  {Number(statistics.recordsMatched || 0)} records matched ·{' '}
                  {Number(statistics.recordsScanned || 0)} scanned ·{' '}
                  {bytes(statistics.bytesScanned)} scanned
                </Box>
              )}
              <Table
                items={results}
                loading={running}
                trackBy={(item) => `${item['@timestamp'] || ''}-${item['@ptr'] || ''}-${item['@message'] || ''}`}
                columnDefinitions={columns.map((key) => ({
                  id: key,
                  header: key,
                  cell: (item) => item[key] ?? '',
                }))}
                empty={
                  <Box textAlign="center">
                    Run a query to read matching log events.
                  </Box>
                }
              />
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function CloudWatchLogAnomalies() {
  const { region } = useSession()
  const navigate = useNavigate()
  const [group, setGroup] = useState('anomalies')
  const create = () => navigate(`/cloudwatch/log-anomalies/create?region=${region}`)
  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Log Anomalies' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Anomalies detected across your log groups."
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
                    navigate(`/cloudwatch/logs-insights?region=${region}`)
                  }
                >
                  View in Logs Insights
                </Button>
                <Button variant="primary" onClick={create}>
                  Create anomaly detector
                </Button>
              </SpaceBetween>
            }
          >
            Log anomalies
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Alert type="info" header="Log anomalies are not available in this emulator">
            The emulator does not implement the CloudWatch Logs anomaly-detector operations
            (CreateLogAnomalyDetector, ListLogAnomalyDetectors and the rest), so there are no
            anomalies to read.
          </Alert>
          <ConsoleTable
            tableId="logs-log-anomalies"
            items={[]}
            itemNoun="anomalies"
            preferencesTitle="Anomaly preferences"
            filterPlaceholder="Filter anomalies by priority level, patterns or keywords"
            header={
              <Header
                variant="h2"
                counter="(0)"
                description="The latest 50 anomalies are automatically updated every 1 minute"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button disabled>Group by Time</Button>
                    <Button
                      variant={group === 'anomalies' ? 'primary' : 'normal'}
                      ariaPressed={group === 'anomalies'}
                      onClick={() => setGroup('anomalies')}
                    >
                      Anomalies
                    </Button>
                    <Button
                      variant={group === 'suppressed' ? 'primary' : 'normal'}
                      ariaPressed={group === 'suppressed'}
                      onClick={() => setGroup('suppressed')}
                    >
                      Suppressed
                    </Button>
                  </SpaceBetween>
                }
              >
                Log anomalies
              </Header>
            }
            columnDefinitions={[
              { id: 'inspect', header: 'Inspect', cell: () => '\u2014', width: 80 },
              { id: 'anomaly', header: 'Anomaly', cell: () => '\u2014' },
              { id: 'priority', header: 'Priority', cell: () => '\u2014' },
              { id: 'pattern', header: 'Log pattern', cell: () => '\u2014' },
              { id: 'trend', header: 'Anomaly log trend', cell: () => '\u2014' },
              { id: 'last', header: 'Last detection time', cell: () => '\u2014' },
              { id: 'first', header: 'First detection time', cell: () => '\u2014' },
              { id: 'accurate', header: 'Accurate?', cell: () => '\u2014' },
            ]}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="xs">
                  <Box variant="strong">Anomaly detection is not configured for your log groups yet</Box>
                  <Box>
                    Training completes in 5 minutes in most cases. For some large log groups, it
                    can take up to 2 hours.
                  </Box>
                  <Button onClick={create}>Create anomaly detector</Button>
                </SpaceBetween>
              </Box>
            }
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

const EMPTY_POLICY = '{\n  "Version": "2012-10-17",\n  "Statement": []\n}'

function policyLabel(value) {
  if (!value) return '—'
  return String(value).length > 80 ? `${String(value).slice(0, 77)}...` : String(value)
}

function JsonModal({ detail, onClose }) {
  const rows = detail ? Object.entries(detail) : []
  return (
    <Modal
      visible={Boolean(detail)}
      onDismiss={onClose}
      header={detail?.title || 'Details'}
      size="large"
      footer={
        <Box float="right">
          <Button variant="link" onClick={onClose}>
            Close
          </Button>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {rows.map(([key, value]) => (
          <div key={key}>
            <Box variant="awsui-key-label">{key}</Box>
            <span className="mono">
              {typeof value === 'object' ? JSON.stringify(value) : String(value ?? '—')}
            </span>
          </div>
        ))}
      </SpaceBetween>
    </Modal>
  )
}

function DestinationsPanel({ onFlash }) {
  const { account } = useSession()
  const call = useServiceCall()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [policy, setPolicy] = useState(EMPTY_POLICY)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await call('logs', 'describe-destinations', {})
      setRows(payloadOf(answer).destinations || [])
      const problem = reply(answer, 'read destinations')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, call, onFlash])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await call('logs', operation, params)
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
                <Button iconName="refresh" ariaLabel="Refresh destinations" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setForm({ destinationName: '', targetArn: '', roleArn: '' })
                    setModal({ kind: 'create' })
                  }}
                >
                  Create destination
                </Button>
              </SpaceBetween>
            }
          >
            Destinations
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          trackBy={(item) => item.destinationName}
          columnDefinitions={[
            { id: 'name', header: 'Destination name', cell: (item) => item.destinationName },
            {
              id: 'target',
              header: 'Target ARN',
              cell: (item) => (
                <ArnValue
                  value={item.targetArn}
                  label="Target ARN"
                  onCopy={(text, tone) => onFlash(tone || 'success', text)}
                />
              ),
            },
            {
              id: 'role',
              header: 'Role ARN',
              cell: (item) => (
                <ArnValue
                  value={item.roleArn}
                  label="Role ARN"
                  onCopy={(text, tone) => onFlash(tone || 'success', text)}
                />
              ),
            },
            { id: 'policy', header: 'Access policy', cell: (item) => policyLabel(item.accessPolicy) },
            {
              id: 'actions',
              header: '',
              width: 200,
              cell: (item) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    variant="inline-link"
                    onClick={() => {
                      setPolicy(item.accessPolicy || EMPTY_POLICY)
                      setModal({ kind: 'policy', destination: item })
                    }}
                  >
                    Policy
                  </Button>
                  <Button
                    variant="inline-link"
                    onClick={() => setModal({ kind: 'delete', destination: item })}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No destinations in this account and region.</Box>}
        />
      </Container>

      <Modal
        visible={modal?.kind === 'create'}
        onDismiss={() => setModal(null)}
        header="Create destination"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!form.destinationName?.trim() || !form.targetArn?.trim() || !form.roleArn?.trim()}
                onClick={() =>
                  act(
                    'put-destination',
                    {
                      destinationName: form.destinationName.trim(),
                      targetArn: form.targetArn.trim(),
                      roleArn: form.roleArn.trim(),
                    },
                    'saved the destination',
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
          <FormField label="Destination name">
            <Input
              value={form.destinationName || ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, destinationName: detail.value }))}
            />
          </FormField>
          <FormField label="Target ARN">
            <Input
              value={form.targetArn || ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, targetArn: detail.value }))}
            />
          </FormField>
          <FormField label="Role ARN">
            <Input
              value={form.roleArn || ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, roleArn: detail.value }))}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal?.kind === 'policy'}
        onDismiss={() => setModal(null)}
        header={`Access policy: ${modal?.destination?.destinationName || ''}`}
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  act(
                    'put-destination-policy',
                    { destinationName: modal.destination.destinationName, accessPolicy: policy },
                    'saved the destination policy',
                  )
                }
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <PolicyEditor value={policy} onChange={setPolicy} label="Access policy" mode="resource" />
      </Modal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the destination"
        body={`Delete ${modal?.destination?.destinationName || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() =>
          act(
            'delete-destination',
            { destinationName: modal.destination.destinationName },
            'deleted the destination',
          )
        }
      />
    </SpaceBetween>
  )
}

function DeliverySourcesPanel({ onFlash }) {
  const { account } = useSession()
  const call = useServiceCall()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [detail, setDetail] = useState(null)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await call('logs', 'describe-delivery-sources', {})
      setRows(payloadOf(answer).deliverySources || [])
      const problem = reply(answer, 'read delivery sources')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, call, onFlash])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await call('logs', operation, params)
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

  const show = async (name) => {
    setBusy(true)
    try {
      const answer = await call('logs', 'get-delivery-source', { name })
      const problem = reply(answer, 'read the delivery source')
      if (problem) {
        onFlash('error', problem)
        return
      }
      const source = payloadOf(answer).deliverySource || {}
      setDetail({ title: `Delivery source: ${name}`, ...source })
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
                <Button iconName="refresh" ariaLabel="Refresh delivery sources" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setForm({ name: '', resourceArn: '', logType: '' })
                    setModal({ kind: 'create' })
                  }}
                >
                  Create delivery source
                </Button>
              </SpaceBetween>
            }
          >
            Delivery sources
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          trackBy={(item) => item.name}
          columnDefinitions={[
            { id: 'name', header: 'Name', cell: (item) => item.name },
            { id: 'service', header: 'Service', cell: (item) => item.service || '—' },
            { id: 'type', header: 'Log type', cell: (item) => item.logType || '—' },
            {
              id: 'arn',
              header: 'ARN',
              cell: (item) => (
                <ArnValue
                  value={item.arn}
                  label="ARN"
                  onCopy={(text, tone) => onFlash(tone || 'success', text)}
                />
              ),
            },
            {
              id: 'actions',
              header: '',
              width: 200,
              cell: (item) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="inline-link" loading={busy} onClick={() => show(item.name)}>
                    Details
                  </Button>
                  <Button
                    variant="inline-link"
                    onClick={() => setModal({ kind: 'delete', source: item })}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No delivery sources in this account and region.</Box>}
        />
      </Container>

      <Modal
        visible={modal?.kind === 'create'}
        onDismiss={() => setModal(null)}
        header="Create delivery source"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!form.name?.trim() || !form.resourceArn?.trim() || !form.logType?.trim()}
                onClick={() =>
                  act(
                    'put-delivery-source',
                    {
                      name: form.name.trim(),
                      resourceArn: form.resourceArn.trim(),
                      logType: form.logType.trim(),
                    },
                    'saved the delivery source',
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
          <FormField label="Name">
            <Input
              value={form.name || ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, name: detail.value }))}
            />
          </FormField>
          <FormField label="Resource ARN" description="The source service's resource, such as an AppSync API ARN.">
            <Input
              value={form.resourceArn || ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, resourceArn: detail.value }))}
            />
          </FormField>
          <FormField label="Log type">
            <Input
              value={form.logType || ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, logType: detail.value }))}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <JsonModal detail={detail} onClose={() => setDetail(null)} />

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the delivery source"
        body={`Delete ${modal?.source?.name || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() =>
          act('delete-delivery-source', { name: modal.source.name }, 'deleted the delivery source')
        }
      />
    </SpaceBetween>
  )
}

function DeliveryDestinationsPanel({ onFlash }) {
  const { account } = useSession()
  const call = useServiceCall()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [policy, setPolicy] = useState(EMPTY_POLICY)
  const [detail, setDetail] = useState(null)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await call('logs', 'describe-delivery-destinations', {})
      setRows(payloadOf(answer).deliveryDestinations || [])
      const problem = reply(answer, 'read delivery destinations')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, call, onFlash])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await call('logs', operation, params)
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

  const show = async (name) => {
    setBusy(true)
    try {
      const answer = await call('logs', 'get-delivery-destination', { name })
      const problem = reply(answer, 'read the delivery destination')
      if (problem) {
        onFlash('error', problem)
        return
      }
      const destination = payloadOf(answer).deliveryDestination || {}
      setDetail({ title: `Delivery destination: ${name}`, ...destination })
    } finally {
      setBusy(false)
    }
  }

  const openPolicy = async (item) => {
    setBusy(true)
    try {
      const answer = await call('logs', 'get-delivery-destination-policy', {
        deliveryDestinationName: item.name,
      })
      setPolicy(
        payloadOf(answer)?.policy?.deliveryDestinationPolicy || EMPTY_POLICY,
      )
      setModal({ kind: 'policy', destination: item })
    } finally {
      setBusy(false)
    }
  }

  const removePolicy = async () => {
    setBusy(true)
    try {
      const answer = await call('logs', 'delete-delivery-destination-policy', {
        deliveryDestinationName: modal.destination.name,
      })
      const problem = reply(answer, 'delete the delivery destination policy')
      if (problem) {
        onFlash('error', problem)
        return
      }
      onFlash('success', 'Deleted the delivery destination policy.')
      setModal(null)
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
                <Button iconName="refresh" ariaLabel="Refresh delivery destinations" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setForm({ name: '', destinationResourceArn: '', outputFormat: 'json' })
                    setModal({ kind: 'create' })
                  }}
                >
                  Create delivery destination
                </Button>
              </SpaceBetween>
            }
          >
            Delivery destinations
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          trackBy={(item) => item.name}
          columnDefinitions={[
            { id: 'name', header: 'Name', cell: (item) => item.name },
            { id: 'type', header: 'Type', cell: (item) => item.deliveryDestinationType || '—' },
            { id: 'format', header: 'Output format', cell: (item) => item.outputFormat || '—' },
            {
              id: 'resource',
              header: 'Destination resource ARN',
              cell: (item) => (
                <ArnValue
                  value={item.deliveryDestinationConfiguration?.destinationResourceArn}
                  label="Destination resource ARN"
                  onCopy={(text, tone) => onFlash(tone || 'success', text)}
                />
              ),
            },
            {
              id: 'actions',
              header: '',
              width: 260,
              cell: (item) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="inline-link" loading={busy} onClick={() => show(item.name)}>
                    Details
                  </Button>
                  <Button variant="inline-link" loading={busy} onClick={() => openPolicy(item)}>
                    Policy
                  </Button>
                  <Button
                    variant="inline-link"
                    onClick={() => setModal({ kind: 'delete', destination: item })}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No delivery destinations in this account and region.</Box>}
        />
      </Container>

      <Modal
        visible={modal?.kind === 'create'}
        onDismiss={() => setModal(null)}
        header="Create delivery destination"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!form.name?.trim() || !form.destinationResourceArn?.trim()}
                onClick={() =>
                  act(
                    'put-delivery-destination',
                    {
                      name: form.name.trim(),
                      destinationResourceArn: form.destinationResourceArn.trim(),
                      outputFormat: form.outputFormat || 'json',
                    },
                    'saved the delivery destination',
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
          <FormField label="Name">
            <Input
              value={form.name || ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, name: detail.value }))}
            />
          </FormField>
          <FormField label="Destination resource ARN" description="An S3 bucket, CloudWatch Logs log group or Firehose delivery stream ARN.">
            <Input
              value={form.destinationResourceArn || ''}
              onChange={({ detail }) =>
                setForm((current) => ({ ...current, destinationResourceArn: detail.value }))
              }
            />
          </FormField>
          <FormField label="Output format">
            <Select
              selectedOption={{
                label: form.outputFormat || 'json',
                value: form.outputFormat || 'json',
              }}
              options={['json', 'plain', 'w3c', 'raw', 'parquet'].map((value) => ({
                label: value,
                value,
              }))}
              onChange={({ detail }) =>
                setForm((current) => ({ ...current, outputFormat: detail.selectedOption.value }))
              }
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal?.kind === 'policy'}
        onDismiss={() => setModal(null)}
        header={`Delivery destination policy: ${modal?.destination?.name || ''}`}
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button loading={busy} onClick={removePolicy}>
                Delete policy
              </Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  act(
                    'put-delivery-destination-policy',
                    {
                      deliveryDestinationName: modal.destination.name,
                      policy,
                    },
                    'saved the delivery destination policy',
                  )
                }
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <PolicyEditor
          value={policy}
          onChange={setPolicy}
          label="Delivery destination policy"
          mode="resource"
        />
      </Modal>

      <JsonModal detail={detail} onClose={() => setDetail(null)} />

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the delivery destination"
        body={`Delete ${modal?.destination?.name || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() =>
          act(
            'delete-delivery-destination',
            { name: modal.destination.name },
            'deleted the delivery destination',
          )
        }
      />
    </SpaceBetween>
  )
}

function DeliveriesPanel({ onFlash }) {
  const { account } = useSession()
  const call = useServiceCall()
  const [rows, setRows] = useState([])
  const [sources, setSources] = useState([])
  const [destinations, setDestinations] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [detail, setDetail] = useState(null)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [delivered, sourceAnswer, destinationAnswer] = await Promise.all([
        call('logs', 'describe-deliveries', {}),
        call('logs', 'describe-delivery-sources', {}),
        call('logs', 'describe-delivery-destinations', {}),
      ])
      setRows(payloadOf(delivered).deliveries || [])
      setSources(payloadOf(sourceAnswer).deliverySources || [])
      setDestinations(payloadOf(destinationAnswer).deliveryDestinations || [])
      const problem = reply(delivered, 'read deliveries')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, call, onFlash])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await call('logs', operation, params)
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

  const show = async (id) => {
    setBusy(true)
    try {
      const answer = await call('logs', 'get-delivery', { id })
      const problem = reply(answer, 'read the delivery')
      if (problem) {
        onFlash('error', problem)
        return
      }
      const delivery = payloadOf(answer).delivery || {}
      setDetail({ title: `Delivery: ${id}`, ...delivery })
    } finally {
      setBusy(false)
    }
  }

  const openCreate = () => {
    setForm({
      deliverySourceName: sources[0]?.name || '',
      deliveryDestinationArn: destinations[0]?.arn || '',
      recordFields: '',
      fieldDelimiter: '',
    })
    setModal({ kind: 'create' })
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
                <Button iconName="refresh" ariaLabel="Refresh deliveries" onClick={load} />
                <Button variant="primary" onClick={openCreate}>
                  Create delivery
                </Button>
              </SpaceBetween>
            }
          >
            Deliveries
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          trackBy={(item) => item.id}
          columnDefinitions={[
            { id: 'id', header: 'Delivery ID', cell: (item) => item.id },
            { id: 'source', header: 'Source', cell: (item) => item.deliverySourceName || '—' },
            {
              id: 'destination',
              header: 'Destination ARN',
              cell: (item) => (
                <ArnValue
                  value={item.deliveryDestinationArn}
                  label="Destination ARN"
                  onCopy={(text, tone) => onFlash(tone || 'success', text)}
                />
              ),
            },
            { id: 'type', header: 'Type', cell: (item) => item.deliveryDestinationType || '—' },
            {
              id: 'actions',
              header: '',
              width: 200,
              cell: (item) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="inline-link" loading={busy} onClick={() => show(item.id)}>
                    Details
                  </Button>
                  <Button
                    variant="inline-link"
                    onClick={() => setModal({ kind: 'delete', delivery: item })}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No deliveries in this account and region.</Box>}
        />
      </Container>

      <Modal
        visible={modal?.kind === 'create'}
        onDismiss={() => setModal(null)}
        header="Create delivery"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!form.deliverySourceName || !form.deliveryDestinationArn}
                onClick={() =>
                  act(
                    'create-delivery',
                    {
                      deliverySourceName: form.deliverySourceName,
                      deliveryDestinationArn: form.deliveryDestinationArn,
                      recordFields: form.recordFields,
                      fieldDelimiter: form.fieldDelimiter,
                    },
                    'created the delivery',
                  )
                }
              >
                Create
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Delivery source">
            <Select
              selectedOption={
                form.deliverySourceName
                  ? { label: form.deliverySourceName, value: form.deliverySourceName }
                  : null
              }
              placeholder="Choose a delivery source"
              options={sources.map((source) => ({ label: source.name, value: source.name }))}
              onChange={({ detail }) =>
                setForm((current) => ({ ...current, deliverySourceName: detail.selectedOption.value }))
              }
            />
          </FormField>
          <FormField label="Delivery destination">
            <Select
              selectedOption={
                form.deliveryDestinationArn
                  ? {
                      label: destinations.find((item) => item.arn === form.deliveryDestinationArn)?.name || form.deliveryDestinationArn,
                      value: form.deliveryDestinationArn,
                    }
                  : null
              }
              placeholder="Choose a delivery destination"
              options={destinations.map((destination) => ({
                label: destination.name,
                value: destination.arn,
              }))}
              onChange={({ detail }) =>
                setForm((current) => ({
                  ...current,
                  deliveryDestinationArn: detail.selectedOption.value,
                }))
              }
            />
          </FormField>
          <FormField label="Record fields" description="Comma-separated field names to keep.">
            <Input
              value={form.recordFields || ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, recordFields: detail.value }))}
            />
          </FormField>
          <FormField label="Field delimiter">
            <Input
              value={form.fieldDelimiter || ''}
              onChange={({ detail }) =>
                setForm((current) => ({ ...current, fieldDelimiter: detail.value }))
              }
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <JsonModal detail={detail} onClose={() => setDetail(null)} />

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the delivery"
        body={`Delete ${modal?.delivery?.id || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() =>
          act('delete-delivery', { id: modal.delivery.id }, 'deleted the delivery')
        }
      />
    </SpaceBetween>
  )
}

function ResourcePoliciesPanel({ onFlash }) {
  const { account } = useSession()
  const call = useServiceCall()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [policyName, setPolicyName] = useState('')
  const [document, setDocument] = useState(EMPTY_POLICY)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await call('logs', 'describe-resource-policies', { policyScope: 'ACCOUNT' })
      setRows(payloadOf(answer).resourcePolicies || [])
      const problem = reply(answer, 'read resource policies')
      if (problem) onFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, call, onFlash])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await call('logs', operation, params)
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
                <Button iconName="refresh" ariaLabel="Refresh resource policies" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setPolicyName('')
                    setDocument(EMPTY_POLICY)
                    setModal({ kind: 'create' })
                  }}
                >
                  Create resource policy
                </Button>
              </SpaceBetween>
            }
          >
            Resource policies
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          trackBy={(item) => item.policyName}
          columnDefinitions={[
            { id: 'name', header: 'Policy name', cell: (item) => item.policyName || '—' },
            { id: 'scope', header: 'Scope', cell: (item) => item.policyScope || 'ACCOUNT' },
            {
              id: 'document',
              header: 'Policy document',
              cell: (item) => policyLabel(item.policyDocument),
            },
            {
              id: 'updated',
              header: 'Last updated',
              cell: (item) => stamp(item.lastUpdatedTime),
              width: 220,
            },
            {
              id: 'actions',
              header: '',
              width: 100,
              cell: (item) => (
                <Button
                  variant="inline-link"
                  onClick={() => setModal({ kind: 'delete', policy: item })}
                >
                  Delete
                </Button>
              ),
            },
          ]}
          empty={<Box textAlign="center">No account resource policies in this region.</Box>}
        />
      </Container>

      <Modal
        visible={modal?.kind === 'create'}
        onDismiss={() => setModal(null)}
        header="Create resource policy"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!policyName.trim() || !document.trim()}
                onClick={() =>
                  act(
                    'put-resource-policy',
                    { policyName: policyName.trim(), policyDocument: document },
                    'saved the resource policy',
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
          <FormField label="Policy name">
            <Input value={policyName} onChange={({ detail }) => setPolicyName(detail.value)} />
          </FormField>
          <PolicyEditor
            value={document}
            onChange={setDocument}
            label="Policy document"
            mode="resource"
          />
        </SpaceBetween>
      </Modal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the resource policy"
        body={`Delete ${modal?.policy?.policyName || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() =>
          act(
            'delete-resource-policy',
            {
              policyName: modal.policy.policyName,
              expectedRevisionId: modal.policy.revisionId || '',
            },
            'deleted the resource policy',
          )
        }
      />
    </SpaceBetween>
  )
}

export function CloudWatchLogDelivery() {
  const { region } = useSession()
  const [flash, addFlash] = useFlash()
  const [tab, setTab] = useState('destinations')
  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Logs' },
        { text: 'Log delivery' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Destinations, delivery sources, delivery destinations, deliveries and resource policies that ship logs to other services."
          >
            Log delivery
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'destinations',
                label: 'Destinations',
                content: <DestinationsPanel onFlash={addFlash} />,
              },
              {
                id: 'sources',
                label: 'Delivery sources',
                content: <DeliverySourcesPanel onFlash={addFlash} />,
              },
              {
                id: 'delivery-destinations',
                label: 'Delivery destinations',
                content: <DeliveryDestinationsPanel onFlash={addFlash} />,
              },
              {
                id: 'deliveries',
                label: 'Deliveries',
                content: <DeliveriesPanel onFlash={addFlash} />,
              },
              {
                id: 'policies',
                label: 'Resource policies',
                content: <ResourcePoliciesPanel onFlash={addFlash} />,
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
