// Reusable CloudWatch Metrics widgets: a metric explorer and an alarms panel.
// The Metrics page embeds both; Lambda Monitor and DynamoDB Monitor can reuse them.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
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
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import Toggle from '@cloudscape-design/components/toggle'
import { api } from '../api'
import { Shell } from './Shell'
import { useSession } from '../context'
import { DashboardEditor, WidgetEditor } from './DashboardEditor'
import { blankWidget, dashboardWindow, parseDashboard, serializeDashboard } from '../dashboard'

const run = (payload) => api.exec(payload, { keepErrors: true })

export const RANGES = [
  { label: 'Last 15 minutes', value: '15' },
  { label: 'Last hour', value: '60' },
  { label: 'Last 24 hours', value: '1440' },
  { label: 'Last 7 days', value: '10080' },
]

const STATISTICS = [
  { label: 'Average', value: 'Average' },
  { label: 'Sum', value: 'Sum' },
  { label: 'Minimum', value: 'Minimum' },
  { label: 'Maximum', value: 'Maximum' },
  { label: 'SampleCount', value: 'SampleCount' },
]

const COMPARISONS = [
  'GreaterThanThreshold',
  'GreaterThanOrEqualToThreshold',
  'LessThanThreshold',
  'LessThanOrEqualToThreshold',
]

const STATES = [
  { label: 'OK', value: 'OK' },
  { label: 'ALARM', value: 'ALARM' },
  { label: 'INSUFFICIENT_DATA', value: 'INSUFFICIENT_DATA' },
]

const ALARM_TYPES = ['MetricAlarm']

export function payloadOf(answer) {
  try {
    return JSON.parse(answer?.body || '{}')
  } catch {
    return {}
  }
}

export function reply(answer, what) {
  if (answer?.ok) return null
  return `Could not ${what}: ${answer?.error || `HTTP ${answer?.status}`}.`
}

export function stamp(value) {
  if (value === undefined || value === null || value === '') return '\u2014'
  let number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) {
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) return String(value)
    number = parsed.getTime() / 1000
  }
  if (number > 1e11) number /= 1000
  return `${new Date(number * 1000).toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

export function dimensionText(dimensions) {
  return (dimensions || []).map((entry) => `${entry.Name}=${entry.Value}`).join(', ')
}

export function parseDimensions(text) {
  return String(text || '')
    .split(',')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const [name, ...rest] = pair.split('=')
      return { Name: name.trim(), Value: rest.join('=').trim() }
    })
    .filter((entry) => entry.Name)
}

function windowFor(rangeValue) {
  const minutes = Number(rangeValue) || 60
  const end = Math.floor(Date.now() / 1000) + 1
  return { start: end - minutes * 60, end }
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

function stateIndicator(value) {
  const type = value === 'ALARM' ? 'error' : value === 'OK' ? 'success' : 'warning'
  return <StatusIndicator type={type}>{value || '\u2014'}</StatusIndicator>
}

const CHART_COLORS = ['#0972d3', '#037f0c', '#d13212', '#ff9900']

/** A small line chart for metric series: no chart library, just the points the API returned. */
export function MetricChart({ series = [], title = 'Metric chart' }) {
  const usable = (series || []).filter((entry) => (entry.values || []).length > 0)
  if (!usable.length) {
    return (
      <Box color="text-body-secondary">
        No datapoints in this window. Adjust the time range or publish a point.
      </Box>
    )
  }
  const points = usable.flatMap((entry) =>
    (entry.timestamps || []).map((timestamp, index) => ({
      timestamp: Number(timestamp),
      value: Number(entry.values[index]),
    })),
  )
  const stamps = points.map((point) => point.timestamp).filter(Number.isFinite)
  const values = points.map((point) => point.value).filter(Number.isFinite)
  const minTs = Math.min(...stamps)
  const maxTs = Math.max(...stamps)
  const span = maxTs - minTs || 1
  const maxValue = Math.max(...values, 0)
  const minValue = Math.min(...values, 0)
  const valueSpan = maxValue - minValue || 1
  const x = (timestamp) => 40 + ((Number(timestamp) - minTs) / span) * 520
  const y = (value) => 130 - ((Number(value) - minValue) / valueSpan) * 110
  return (
    <SpaceBetween size="xs">
      <svg role="img" aria-label={title} viewBox="0 0 600 150" style={{ width: '100%', maxHeight: 180 }}>
        <line x1="40" y1="130" x2="560" y2="130" stroke="#8d9198" strokeWidth="1" />
        <line x1="40" y1="20" x2="40" y2="130" stroke="#8d9198" strokeWidth="1" />
        {usable.map((entry, index) => {
          const timestamps = entry.timestamps || []
          const values = entry.values || []
          if (!timestamps.length) return null
          const line = timestamps
            .map((timestamp, point) => `${x(timestamp)},${y(values[point])}`)
            .join(' ')
          return (
            <polyline
              key={entry.label || entry.id || index}
              fill="none"
              stroke={CHART_COLORS[index % CHART_COLORS.length]}
              strokeWidth="2"
              points={line}
            />
          )
        })}
      </svg>
      <SpaceBetween direction="horizontal" size="s">
        {usable.map((entry, index) => (
          <span key={entry.label || entry.id || index} style={{ fontSize: 12 }}>
            <span
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                background: CHART_COLORS[index % CHART_COLORS.length],
                marginRight: 4,
              }}
            />
            {entry.label || entry.id || `Series ${index + 1}`}
          </span>
        ))}
      </SpaceBetween>
    </SpaceBetween>
  )
}

export function MetricsPanel({
  initialNamespace = '',
  initialMetricName = '',
  initialDimensions = '',
  title = 'Metrics',
  description = 'Discover metrics in this account and region, then query a series or publish a datum.',
  showPublisher = true,
  filter,
  autoQuery = false,
}) {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [namespace, setNamespace] = useState(initialNamespace)
  const [metricName, setMetricName] = useState(initialMetricName)
  const [dimensions, setDimensions] = useState(initialDimensions)
  const [metrics, setMetrics] = useState([])
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [period, setPeriod] = useState('60')
  const [statistic, setStatistic] = useState(STATISTICS[0])
  const [range, setRange] = useState(RANGES[1])
  const [statResults, setStatResults] = useState([])
  const [statQueried, setStatQueried] = useState(false)
  const [dataResults, setDataResults] = useState([])
  const [dataQueried, setDataQueried] = useState(false)
  const [metricAlarms, setMetricAlarms] = useState([])
  const [alarmsQueried, setAlarmsQueried] = useState(false)
  const [publishing, setPublishing] = useState(false)

  const fetchMetrics = useCallback(
    async (filters = {}) => {
      if (!account) return
      setLoading(true)
      try {
        const params = {}
        for (const [key, value] of [
          ['Namespace', filters.namespace],
          ['MetricName', filters.metricName],
          ['Dimensions', filters.dimensions],
        ]) {
          if (String(value || '').trim()) params[key] = String(value).trim()
        }
        const answer = await run({
          account,
          region,
          service: 'monitoring',
          operation: 'list-metrics',
          params,
        })
        const payload = payloadOf(answer)
        const found = (payload.Metrics || []).filter((entry) => (filter ? filter(entry) : true))
        setMetrics(found)
        const problem = reply(answer, 'list metrics')
        if (problem) addFlash('error', problem)
        setSelected((current) =>
          current &&
          found.some(
            (entry) =>
              entry.Namespace === current.Namespace &&
              entry.MetricName === current.MetricName &&
              dimensionText(entry.Dimensions) === dimensionText(current.Dimensions),
          )
            ? current
            : null,
        )
      } finally {
        setLoading(false)
      }
    },
    [account, region, filter, addFlash],
  )

  useEffect(() => {
    fetchMetrics({
      namespace: initialNamespace,
      metricName: initialMetricName,
      dimensions: initialDimensions,
    })
    // The panel reloads when the account, region or caller-supplied metric changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, region, initialNamespace, initialMetricName, initialDimensions])

  const runStatistics = useCallback(async (metric) => {
    if (!metric) return
    setBusy(true)
    try {
      const { start, end } = windowFor(range.value)
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'get-metric-statistics',
        params: {
          Namespace: metric.Namespace,
          MetricName: metric.MetricName,
          ...(dimensionText(metric.Dimensions)
            ? { Dimensions: dimensionText(metric.Dimensions) }
            : {}),
          StartTime: String(start),
          EndTime: String(end),
          Period: period,
          Statistics: statistic.value,
        },
      })
      setStatQueried(true)
      const problem = reply(answer, 'get metric statistics')
      if (problem) {
        addFlash('error', problem)
        setStatResults([])
        return
      }
      setStatResults(payloadOf(answer).Datapoints || [])
    } finally {
      setBusy(false)
    }
  }, [account, region, range, period, statistic, addFlash])

  const runData = useCallback(async (metric) => {
    if (!metric) return
    setBusy(true)
    try {
      const { start, end } = windowFor(range.value)
      const dims = metric.Dimensions || []
      const query = [
        {
          Id: 'm1',
          MetricStat: {
            Metric: {
              Namespace: metric.Namespace,
              MetricName: metric.MetricName,
              ...(dims.length ? { Dimensions: dims } : {}),
            },
            Period: Number(period) || 60,
            Stat: statistic.value,
          },
        },
      ]
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'get-metric-data',
        params: {
          QueriesJson: JSON.stringify(query),
          StartTime: String(start),
          EndTime: String(end),
        },
      })
      setDataQueried(true)
      const problem = reply(answer, 'get metric data')
      if (problem) {
        addFlash('error', problem)
        setDataResults([])
        return
      }
      setDataResults(payloadOf(answer).MetricDataResults || [])
    } finally {
      setBusy(false)
    }
  }, [account, region, range, period, statistic, addFlash])

  useEffect(() => {
    if (!autoQuery || !selected) return
    runData(selected)
    // Auto-query only when the caller asks for a preselected metric.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoQuery, selected])

  const choose = (metric) => {
    setSelected(metric)
    setMetricAlarms([])
    setAlarmsQueried(false)
  }

  const findAlarms = async () => {
    if (!selected) {
      addFlash('error', 'Choose a metric first.')
      return
    }
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'describe-alarms-for-metric',
        params: {
          Namespace: selected.Namespace,
          MetricName: selected.MetricName,
          ...(dimensionText(selected.Dimensions)
            ? { Dimensions: dimensionText(selected.Dimensions) }
            : {}),
        },
      })
      setAlarmsQueried(true)
      const problem = reply(answer, 'list alarms for this metric')
      if (problem) {
        addFlash('error', problem)
        setMetricAlarms([])
        return
      }
      setMetricAlarms(payloadOf(answer).MetricAlarms || [])
    } finally {
      setBusy(false)
    }
  }

  const statSeries = useMemo(() => {
    if (!statResults.length) return []
    const key =
      statistic.value in statResults[0]
        ? statistic.value
        : ['Average', 'Sum', 'Minimum', 'Maximum', 'SampleCount'].find(
            (name) => name in statResults[0],
          ) || statistic.value
    return [
      {
        label: `${selected?.MetricName || 'Metric'} (${key})`,
        timestamps: statResults.map((point) => point.Timestamp),
        values: statResults.map((point) => point[key]),
      },
    ]
  }, [statResults, statistic, selected])

  const dataSeries = useMemo(
    () =>
      (dataResults || []).map((result) => ({
        label: result.Label || result.Id,
        timestamps: result.Timestamps || [],
        values: result.Values || [],
      })),
    [dataResults],
  )

  const statColumns = useMemo(() => {
    const keys = new Set(
      statResults.flatMap((point) =>
        Object.keys(point).filter((key) => !['Timestamp', 'Unit', 'ExtendedStatistics'].includes(key)),
      ),
    )
    if (statResults.some((point) => point.ExtendedStatistics)) keys.add('ExtendedStatistics')
    return [
      { id: 'Timestamp', header: 'Timestamp', cell: (point) => stamp(point.Timestamp), width: 220 },
      { id: 'Unit', header: 'Unit', cell: (point) => point.Unit || '\u2014', width: 110 },
      ...[...keys].map((key) => ({
        id: key,
        header: key,
        cell: (point) =>
          key === 'ExtendedStatistics'
            ? JSON.stringify(point[key] || {})
            : point[key] === undefined
              ? '\u2014'
              : String(point[key]),
      })),
    ]
  }, [statResults])

  const dataRows = useMemo(
    () =>
      dataResults.flatMap((result) => {
        const timestamps = result.Timestamps || []
        const values = result.Values || []
        if (!timestamps.length) {
          return [
            {
              id: result.Id,
              label: result.Label || result.Id,
              timestamp: '',
              value: '\u2014',
              status: result.StatusCode || '\u2014',
            },
          ]
        }
        return timestamps.map((timestamp, index) => ({
          id: `${result.Id}-${index}`,
          label: result.Label || result.Id,
          timestamp,
          value: values[index],
          status: result.StatusCode || '\u2014',
        }))
      }),
    [dataResults],
  )

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      <Container
        header={
          <Header
            variant="h2"
            description={description}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  iconName="refresh"
                  ariaLabel="Refresh metrics"
                  onClick={() => fetchMetrics({ namespace, metricName, dimensions })}
                >
                  Refresh
                </Button>
                {showPublisher && (
                  <Button variant="primary" onClick={() => setPublishing(true)}>
                    Publish metric
                  </Button>
                )}
              </SpaceBetween>
            }
          >
            {title}{' '}
            {metrics.length > 0 && <span style={{ fontWeight: 400 }}>({metrics.length})</span>}
          </Header>
        }
        >
        <SpaceBetween size="m">
          <ColumnLayout columns={3}>
            <FormField label="Namespace">
              <Input
                value={namespace}
                placeholder="AWS/Lambda"
                onChange={({ detail }) => setNamespace(detail.value)}
              />
            </FormField>
            <FormField label="Metric name">
              <Input
                value={metricName}
                onChange={({ detail }) => setMetricName(detail.value)}
              />
            </FormField>
            <FormField label="Dimensions">
              <Input
                value={dimensions}
                placeholder="FunctionName=writer"
                onChange={({ detail }) => setDimensions(detail.value)}
              />
            </FormField>
          </ColumnLayout>
          <SpaceBetween direction="horizontal" size="xs">
            <Button loading={loading} onClick={() => fetchMetrics({ namespace, metricName, dimensions })}>
              List metrics
            </Button>
          </SpaceBetween>
          <Table
            items={metrics}
            loading={loading}
            trackBy={(item) => `${item.Namespace}/${item.MetricName}/${dimensionText(item.Dimensions)}`}
            selectionType="single"
            selectedItems={selected ? [selected] : []}
            onSelectionChange={({ detail }) => {
              const next = detail.selectedItems[0]
              if (next) choose(next)
              else setSelected(null)
            }}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Metric',
                cell: (item) => (
                  <Button variant="inline-link" onClick={() => choose(item)}>
                    {item.MetricName}
                  </Button>
                ),
              },
              { id: 'namespace', header: 'Namespace', cell: (item) => item.Namespace },
              {
                id: 'dimensions',
                header: 'Dimensions',
                cell: (item) => dimensionText(item.Dimensions) || '\u2014',
              },
            ]}
            empty={
              <Box textAlign="center">
                No metrics match this filter. Publish a metric or widen the namespace.
              </Box>
            }
          />
        </SpaceBetween>
      </Container>

      {selected && (
        <Container
          header={
            <Header
              variant="h2"
              description={`${selected.Namespace} / ${selected.MetricName}${
                dimensionText(selected.Dimensions)
                  ? ` (${dimensionText(selected.Dimensions)})`
                  : ''
              }`}
            >
              Query a metric
            </Header>
          }
        >
          <SpaceBetween size="m">
            <ColumnLayout columns={3}>
              <FormField label="Statistic">
                <Select
                  selectedOption={statistic}
                  options={STATISTICS}
                  onChange={({ detail }) => setStatistic(detail.selectedOption)}
                />
              </FormField>
              <FormField label="Period (seconds)">
                <Input
                  type="number"
                  value={period}
                  onChange={({ detail }) => setPeriod(detail.value)}
                />
              </FormField>
              <FormField label="Time range">
                <Select
                  selectedOption={range}
                  options={RANGES}
                  onChange={({ detail }) => setRange(detail.selectedOption)}
                />
              </FormField>
            </ColumnLayout>
            <SpaceBetween direction="horizontal" size="xs">
              <Button loading={busy} onClick={() => runStatistics(selected)}>
                Get metric statistics
              </Button>
              <Button loading={busy} onClick={() => runData(selected)}>
                Get metric data
              </Button>
              <Button loading={busy} onClick={findAlarms}>
                Alarms for metric
              </Button>
            </SpaceBetween>

            {statQueried && (
              <SpaceBetween size="s">
                <Header variant="h3">Metric statistics</Header>
                <MetricChart series={statSeries} title="Metric statistics chart" />
                <Table
                  items={statResults}
                  trackBy={(item) => `${item.Timestamp}-${item.Unit}`}
                  columnDefinitions={statColumns}
                  empty={<Box textAlign="center">No datapoints in this window.</Box>}
                />
              </SpaceBetween>
            )}

            {dataQueried && (
              <SpaceBetween size="s">
                <Header variant="h3">Metric data</Header>
                <MetricChart series={dataSeries} title="Metric data chart" />
                <Table
                  items={dataRows}
                  trackBy={(item) => item.id}
                  columnDefinitions={[
                    { id: 'label', header: 'Series', cell: (item) => item.label },
                    { id: 'timestamp', header: 'Timestamp', cell: (item) => stamp(item.timestamp), width: 220 },
                    { id: 'value', header: 'Value', cell: (item) => String(item.value ?? '\u2014') },
                    { id: 'status', header: 'Status', cell: (item) => item.status },
                  ]}
                  empty={<Box textAlign="center">No metric data in this window.</Box>}
                />
              </SpaceBetween>
            )}

            {alarmsQueried && (
              <SpaceBetween size="s">
                <Header variant="h3">Alarms for this metric</Header>
                <Table
                  items={metricAlarms}
                  trackBy={(item) => item.AlarmName}
                  columnDefinitions={[
                    { id: 'name', header: 'Alarm', cell: (item) => item.AlarmName },
                    {
                      id: 'state',
                      header: 'State',
                      cell: (item) => stateIndicator(item.StateValue),
                    },
                    {
                      id: 'threshold',
                      header: 'Threshold',
                      cell: (item) =>
                        item.Threshold === undefined
                          ? '\u2014'
                          : `${item.Statistic || ''} ${item.ComparisonOperator || ''} ${item.Threshold}`,
                    },
                  ]}
                  empty={<Box textAlign="center">No alarms target this metric.</Box>}
                />
              </SpaceBetween>
            )}
          </SpaceBetween>
        </Container>
      )}

      <PublishMetricModal
        visible={publishing}
        busy={busy}
        account={account}
        region={region}
        namespace={selected?.Namespace || namespace}
        metricName={selected?.MetricName || metricName}
        dimensions={dimensionText(selected?.Dimensions) || dimensions}
        onClose={() => setPublishing(false)}
        onPublish={async (params) => {
          setBusy(true)
          try {
            const answer = await run({
              account,
              region,
              service: 'monitoring',
              operation: 'put-metric-data',
              params,
            })
            const problem = reply(answer, 'publish the metric')
            if (problem) {
              addFlash('error', problem)
              return
            }
            addFlash('success', `Published ${params.MetricName} to ${params.Namespace}.`)
            setPublishing(false)
            await fetchMetrics({ namespace, metricName, dimensions })
          } finally {
            setBusy(false)
          }
        }}
      />
    </SpaceBetween>
  )
}

function PublishMetricModal({
  visible,
  busy,
  namespace: defaultNamespace,
  metricName: defaultMetricName,
  dimensions: defaultDimensions,
  onClose,
  onPublish,
}) {
  const [namespace, setNamespace] = useState('')
  const [metricName, setMetricName] = useState('')
  const [value, setValue] = useState('1')
  const [unit, setUnit] = useState('Count')
  const [dimensions, setDimensions] = useState('')
  const [timestamp, setTimestamp] = useState('')

  useEffect(() => {
    if (!visible) return
    setNamespace(defaultNamespace || '')
    setMetricName(defaultMetricName || '')
    setValue('1')
    setUnit('Count')
    setDimensions(defaultDimensions || '')
    setTimestamp('')
  }, [visible, defaultNamespace, defaultMetricName, defaultDimensions])

  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Publish metric"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!namespace.trim() || !metricName.trim() || value === ''}
              onClick={() =>
                onPublish({
                  Namespace: namespace.trim(),
                  MetricName: metricName.trim(),
                  Value: String(value),
                  ...(unit.trim() ? { Unit: unit.trim() } : {}),
                  ...(dimensions.trim() ? { Dimensions: dimensions.trim() } : {}),
                  ...(timestamp.trim() ? { Timestamp: timestamp.trim() } : {}),
                })
              }
            >
              Publish
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <ColumnLayout columns={2}>
          <FormField label="Namespace">
            <Input value={namespace} onChange={({ detail }) => setNamespace(detail.value)} />
          </FormField>
          <FormField label="Metric name">
            <Input value={metricName} onChange={({ detail }) => setMetricName(detail.value)} />
          </FormField>
          <FormField label="Value">
            <Input type="number" value={value} onChange={({ detail }) => setValue(detail.value)} />
          </FormField>
          <FormField label="Unit">
            <Input value={unit} onChange={({ detail }) => setUnit(detail.value)} />
          </FormField>
          <FormField label="Dimensions">
            <Input
              value={dimensions}
              placeholder="Name=Value, Env=ops"
              onChange={({ detail }) => setDimensions(detail.value)}
            />
          </FormField>
          <FormField label="Timestamp" description="Optional: epoch seconds or ISO-8601.">
            <Input value={timestamp} onChange={({ detail }) => setTimestamp(detail.value)} />
          </FormField>
        </ColumnLayout>
      </SpaceBetween>
    </Modal>
  )
}

export function AlarmsPanel({
  alarmTypes = ALARM_TYPES,
  alarmNamePrefix = '',
  title = 'Alarms',
  description = 'Metric and composite alarms in this account and region.',
  showCreate = true,
  filter,
}) {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [alarms, setAlarms] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [tags, setTags] = useState([])
  const [tagKey, setTagKey] = useState('')
  const [tagValue, setTagValue] = useState('')
  const [tagLoading, setTagLoading] = useState(false)
  const [stateValue, setStateValue] = useState(STATES[1])
  const [stateReason, setStateReason] = useState('Set from the console')
  const typesKey = alarmTypes.join(',')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const params = { AlarmTypes: typesKey }
      if (alarmNamePrefix.trim()) params.AlarmNamePrefix = alarmNamePrefix.trim()
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'describe-alarms',
        params,
      })
      const payload = payloadOf(answer)
      const listed = [...(payload.MetricAlarms || []), ...(payload.CompositeAlarms || [])]
      setAlarms(filter ? listed.filter(filter) : listed)
      const problem = reply(answer, 'list alarms')
      if (problem) addFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, region, typesKey, alarmNamePrefix, filter, addFlash])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, message) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation,
        params,
      })
      const problem = reply(answer, message)
      if (problem) {
        addFlash('error', problem)
        return false
      }
      addFlash('success', `${message.charAt(0).toUpperCase()}${message.slice(1)}.`)
      setModal(null)
      await load()
      return true
    } finally {
      setBusy(false)
    }
  }

  const openHistory = async (alarm) => {
    setModal({ kind: 'history', alarm })
    setHistory([])
    setHistoryLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'describe-alarm-history',
        params: {
          AlarmName: alarm.AlarmName,
          AlarmTypes: alarm.AlarmRule ? 'CompositeAlarm' : 'MetricAlarm',
          MaxRecords: '50',
        },
      })
      const problem = reply(answer, 'read the alarm history')
      if (problem) addFlash('error', problem)
      setHistory(payloadOf(answer).AlarmHistoryItems || [])
    } finally {
      setHistoryLoading(false)
    }
  }

  const openTags = async (alarm) => {
    setModal({ kind: 'tags', alarm })
    setTags([])
    setTagKey('')
    setTagValue('')
    setTagLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'list-tags-for-resource',
        params: { ResourceARN: alarmArn(alarm, account, region) },
      })
      const problem = reply(answer, 'read the alarm tags')
      if (problem) addFlash('error', problem)
      setTags(payloadOf(answer).Tags || [])
    } finally {
      setTagLoading(false)
    }
  }

  const reloadTags = async (alarm) => {
    const answer = await run({
      account,
      region,
      service: 'monitoring',
      operation: 'list-tags-for-resource',
      params: { ResourceARN: alarmArn(alarm, account, region) },
    })
    setTags(payloadOf(answer).Tags || [])
  }

  const createParams = (values) => values

  const compositeOnly = typesKey === 'CompositeAlarm'
  const createLabel = compositeOnly ? 'Create composite alarm' : 'Create alarm'

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      <Container
        header={
          <Header
            variant="h2"
            description={description}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh alarms" onClick={load}>
                  Refresh
                </Button>
                {showCreate && (
                  <Button
                    variant="primary"
                    onClick={() =>
                      setModal({ kind: compositeOnly ? 'create-composite' : 'create-alarm' })
                    }
                  >
                    {createLabel}
                  </Button>
                )}
              </SpaceBetween>
            }
          >
            {title} {alarms.length > 0 && <span style={{ fontWeight: 400 }}>({alarms.length})</span>}
          </Header>
        }
        >
        <Table
          items={alarms}
          loading={loading}
          trackBy={(item) => item.AlarmName}
          columnDefinitions={[
            {
              id: 'name',
              header: 'Alarm name',
              cell: (item) => (
                <SpaceBetween size="xxs">
                  <Box fontWeight="bold">{item.AlarmName}</Box>
                  {item.AlarmDescription && (
                    <Box color="text-body-secondary" fontSize="body-s">
                      {item.AlarmDescription}
                    </Box>
                  )}
                </SpaceBetween>
              ),
            },
            { id: 'state', header: 'State', cell: (item) => stateIndicator(item.StateValue) },
            {
              id: 'target',
              header: 'Metric or rule',
              cell: (item) =>
                item.AlarmRule ? (
                  <span className="mono">{item.AlarmRule}</span>
                ) : (
                  <SpaceBetween size="xxs">
                    <span>
                      {item.Namespace || '\u2014'} / {item.MetricName || '\u2014'}
                    </span>
                    <Box color="text-body-secondary" fontSize="body-s">
                      {item.Statistic || ''} {item.ComparisonOperator || ''} {item.Threshold}
                    </Box>
                  </SpaceBetween>
                ),
            },
            {
              id: 'actionsEnabled',
              header: 'Actions',
              cell: (item) => (item.ActionsEnabled === false ? 'Disabled' : 'Enabled'),
              width: 120,
            },
            {
              id: 'rowActions',
              header: '',
              cell: (item) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="inline-link" onClick={() => openHistory(item)}>
                    History
                  </Button>
                  <Button
                    variant="inline-link"
                    onClick={() => {
                      setStateValue(STATES.find((choice) => choice.value === item.StateValue) || STATES[1])
                      setStateReason('Set from the console')
                      setModal({ kind: 'state', alarm: item })
                    }}
                  >
                    Set state
                  </Button>
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      act(
                        item.ActionsEnabled === false
                          ? 'enable-alarm-actions'
                          : 'disable-alarm-actions',
                        { AlarmNames: item.AlarmName },
                        item.ActionsEnabled === false
                          ? 'enabled alarm actions'
                          : 'disabled alarm actions',
                      )
                    }
                  >
                    {item.ActionsEnabled === false ? 'Enable actions' : 'Disable actions'}
                  </Button>
                  <Button variant="inline-link" onClick={() => openTags(item)}>
                    Tags
                  </Button>
                  <Button
                    variant="inline-link"
                    onClick={() => setModal({ kind: 'delete', alarm: item })}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              ),
              width: 420,
            },
          ]}
          empty={
            <Box textAlign="center">
              No alarms in this account and region. Create one to watch a metric.
            </Box>
          }
        />
      </Container>

      <AlarmFormModal
        visible={modal?.kind === 'create-alarm'}
        kind="metric"
        busy={busy}
        onClose={() => setModal(null)}
        onSave={(params) =>
          act('put-metric-alarm', createParams(params), 'created the alarm')
        }
      />
      <AlarmFormModal
        visible={modal?.kind === 'create-composite'}
        kind="composite"
        busy={busy}
        onClose={() => setModal(null)}
        onSave={(params) =>
          act('put-composite-alarm', createParams(params), 'created the composite alarm')
        }
      />

      <Modal
        visible={modal?.kind === 'history'}
        onDismiss={() => setModal(null)}
        header={`Alarm history${modal?.alarm ? `: ${modal.alarm.AlarmName}` : ''}`}
        size="large"
        footer={
          <Box float="right">
            <Button variant="link" onClick={() => setModal(null)}>
              Close
            </Button>
          </Box>
        }
        >
        <Table
          items={history}
          loading={historyLoading}
          trackBy={(item) => `${item.Timestamp}-${item.HistorySummary}`}
          columnDefinitions={[
            { id: 'timestamp', header: 'Timestamp', cell: (item) => stamp(item.Timestamp), width: 220 },
            { id: 'type', header: 'Type', cell: (item) => item.HistoryItemType || '\u2014' },
            { id: 'summary', header: 'Summary', cell: (item) => item.HistorySummary || '\u2014' },
          ]}
          empty={<Box textAlign="center">No history for this alarm.</Box>}
        />
      </Modal>

      <Modal
        visible={modal?.kind === 'state'}
        onDismiss={() => setModal(null)}
        header={`Set alarm state${modal?.alarm ? `: ${modal.alarm.AlarmName}` : ''}`}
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
                    'set-alarm-state',
                    {
                      AlarmName: modal.alarm.AlarmName,
                      StateValue: stateValue.value,
                      StateReason: stateReason.trim() || 'Set from the console',
                    },
                    'set the alarm state',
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
          <FormField label="State">
            <Select
              selectedOption={stateValue}
              options={STATES}
              onChange={({ detail }) => setStateValue(detail.selectedOption)}
            />
          </FormField>
          <FormField label="Reason">
            <Input value={stateReason} onChange={({ detail }) => setStateReason(detail.value)} />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal?.kind === 'tags'}
        onDismiss={() => setModal(null)}
        header={`Alarm tags${modal?.alarm ? `: ${modal.alarm.AlarmName}` : ''}`}
        size="large"
        footer={
          <Box float="right">
            <Button variant="link" onClick={() => setModal(null)}>
              Close
            </Button>
          </Box>
        }
        >
        <SpaceBetween size="m">
          <ColumnLayout columns={2}>
            <FormField label="Tag key">
              <Input value={tagKey} onChange={({ detail }) => setTagKey(detail.value)} />
            </FormField>
            <FormField label="Tag value">
              <Input value={tagValue} onChange={({ detail }) => setTagValue(detail.value)} />
            </FormField>
          </ColumnLayout>
          <Button
            variant="primary"
            loading={busy}
            disabled={!tagKey.trim()}
            onClick={async () => {
              const alarm = modal.alarm
              const ok = await act(
                'tag-resource',
                {
                  ResourceARN: alarmArn(alarm, account, region),
                  Tags: `${tagKey.trim()}=${tagValue.trim()}`,
                },
                'added the tag',
              )
              if (ok === false) return
              setModal({ kind: 'tags', alarm })
              setTagKey('')
              setTagValue('')
              await reloadTags(alarm)
            }}
          >
            Add tag
          </Button>
          <Table
            items={tags}
            loading={tagLoading}
            trackBy={(item) => item.Key}
            columnDefinitions={[
              { id: 'key', header: 'Key', cell: (item) => item.Key },
              { id: 'value', header: 'Value', cell: (item) => item.Value },
              {
                id: 'remove',
                header: '',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={async () => {
                      const alarm = modal.alarm
                      setTagLoading(true)
                      try {
                        const answer = await run({
                          account,
                          region,
                          service: 'monitoring',
                          operation: 'untag-resource',
                          params: {
                            ResourceARN: alarmArn(alarm, account, region),
                            TagKeys: item.Key,
                          },
                        })
                        const problem = reply(answer, 'remove the tag')
                        if (problem) {
                          addFlash('error', problem)
                          return
                        }
                        addFlash('success', `Tag ${item.Key} removed.`)
                        await reloadTags(alarm)
                      } finally {
                        setTagLoading(false)
                      }
                    }}
                  >
                    Remove
                  </Button>
                ),
              },
            ]}
            empty={<Box textAlign="center">No tags on this alarm.</Box>}
          />
        </SpaceBetween>
      </Modal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the alarm"
        body={`Delete ${modal?.alarm?.AlarmName || ''}? Its history and tags go with it.`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={() =>
          act('delete-alarms', { AlarmNames: modal.alarm.AlarmName }, 'deleted the alarm')
        }
      />
    </SpaceBetween>
  )
}

function alarmArn(alarm, account, region) {
  return alarm?.AlarmArn || `arn:aws:cloudwatch:${region}:${account}:alarm:${alarm?.AlarmName || ''}`
}

function AlarmFormModal({ visible, kind, busy, onClose, onSave }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [namespace, setNamespace] = useState('')
  const [metricName, setMetricName] = useState('')
  const [statistic, setStatistic] = useState(STATISTICS[0])
  const [period, setPeriod] = useState('60')
  const [evaluationPeriods, setEvaluationPeriods] = useState('1')
  const [threshold, setThreshold] = useState('10')
  const [comparison, setComparison] = useState({
    label: 'GreaterThanThreshold',
    value: 'GreaterThanThreshold',
  })
  const [dimensions, setDimensions] = useState('')
  const [alarmRule, setAlarmRule] = useState('')
  const [alarmActions, setAlarmActions] = useState('')
  const [okActions, setOkActions] = useState('')
  const [actionsEnabled, setActionsEnabled] = useState(true)

  useEffect(() => {
    if (!visible) return
    setName('')
    setDescription('')
    setNamespace('')
    setMetricName('')
    setStatistic(STATISTICS[0])
    setPeriod('60')
    setEvaluationPeriods('1')
    setThreshold('10')
    setComparison({ label: 'GreaterThanThreshold', value: 'GreaterThanThreshold' })
    setDimensions('')
    setAlarmRule('')
    setAlarmActions('')
    setOkActions('')
    setActionsEnabled(true)
  }, [visible, kind])

  const composite = kind === 'composite'
  const ready = composite
    ? name.trim() && alarmRule.trim()
    : name.trim() && namespace.trim() && metricName.trim() && threshold !== ''

  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={composite ? 'Create composite alarm' : 'Create alarm'}
      size="large"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!ready}
              onClick={() =>
                onSave(
                  composite
                    ? {
                        AlarmName: name.trim(),
                        AlarmRule: alarmRule.trim(),
                        ...(description.trim() ? { AlarmDescription: description.trim() } : {}),
                        ActionsEnabled: String(actionsEnabled),
                        ...(alarmActions.trim() ? { AlarmActions: alarmActions.trim() } : {}),
                        ...(okActions.trim() ? { OKActions: okActions.trim() } : {}),
                      }
                    : {
                        AlarmName: name.trim(),
                        ...(description.trim() ? { AlarmDescription: description.trim() } : {}),
                        Namespace: namespace.trim(),
                        MetricName: metricName.trim(),
                        Statistic: statistic.value,
                        Period: period,
                        EvaluationPeriods: evaluationPeriods,
                        Threshold: threshold,
                        ComparisonOperator: comparison.value,
                        ActionsEnabled: String(actionsEnabled),
                        ...(dimensions.trim() ? { Dimensions: dimensions.trim() } : {}),
                        ...(alarmActions.trim() ? { AlarmActions: alarmActions.trim() } : {}),
                        ...(okActions.trim() ? { OKActions: okActions.trim() } : {}),
                      },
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
        <ColumnLayout columns={2}>
          <FormField label="Alarm name">
            <Input value={name} onChange={({ detail }) => setName(detail.value)} />
          </FormField>
          <FormField label="Description">
            <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
          </FormField>
          {composite ? (
            <FormField label="Alarm rule" description='For example ALARM("child-alarm").'>
              <Input value={alarmRule} onChange={({ detail }) => setAlarmRule(detail.value)} />
            </FormField>
          ) : (
            <>
              <FormField label="Namespace">
                <Input value={namespace} onChange={({ detail }) => setNamespace(detail.value)} />
              </FormField>
              <FormField label="Metric name">
                <Input value={metricName} onChange={({ detail }) => setMetricName(detail.value)} />
              </FormField>
              <FormField label="Statistic">
                <Select
                  selectedOption={statistic}
                  options={STATISTICS}
                  onChange={({ detail }) => setStatistic(detail.selectedOption)}
                />
              </FormField>
              <FormField label="Period (seconds)">
                <Input type="number" value={period} onChange={({ detail }) => setPeriod(detail.value)} />
              </FormField>
              <FormField label="Evaluation periods">
                <Input
                  type="number"
                  value={evaluationPeriods}
                  onChange={({ detail }) => setEvaluationPeriods(detail.value)}
                />
              </FormField>
              <FormField label="Threshold">
                <Input type="number" value={threshold} onChange={({ detail }) => setThreshold(detail.value)} />
              </FormField>
              <FormField label="Comparison operator">
                <Select
                  selectedOption={comparison}
                  options={COMPARISONS.map((value) => ({ label: value, value }))}
                  onChange={({ detail }) => setComparison(detail.selectedOption)}
                />
              </FormField>
              <FormField label="Dimensions">
                <Input
                  value={dimensions}
                  placeholder="Name=Value"
                  onChange={({ detail }) => setDimensions(detail.value)}
                />
              </FormField>
            </>
          )}
          <FormField label="Alarm actions" description="Comma-separated SNS topic ARNs.">
            <Input value={alarmActions} onChange={({ detail }) => setAlarmActions(detail.value)} />
          </FormField>
          <FormField label="OK actions" description="Comma-separated SNS topic ARNs.">
            <Input value={okActions} onChange={({ detail }) => setOkActions(detail.value)} />
          </FormField>
        </ColumnLayout>
        <FormField label="Actions enabled">
          <Toggle
            checked={actionsEnabled}
            onChange={({ detail }) => setActionsEnabled(detail.checked)}
          >
            {actionsEnabled ? 'Alarm actions are enabled' : 'Alarm actions are disabled'}
          </Toggle>
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function dashboardQueries(widget) {
  const metrics = widget?.properties?.metrics
  if (!Array.isArray(metrics)) return []
  return metrics
    .map((metric, index) => {
      if (!Array.isArray(metric) || metric.length < 2) return null
      const [namespace, metricName, ...rest] = metric
      const dimensions = []
      let stat = 'Average'
      let period = 60
      let label = ''
      for (let i = 0; i < rest.length; i += 1) {
        const part = rest[i]
        if (part && typeof part === 'object') {
          if (part.stat) stat = part.stat
          if (part.period) period = Number(part.period) || 60
          if (part.label) label = String(part.label)
          continue
        }
        const value = rest[i + 1]
        if (typeof value === 'string') {
          dimensions.push({ Name: String(part), Value: value })
          i += 1
        }
      }
      return {
        Id: `m${index}`,
        ...(label ? { Label: label } : {}),
        MetricStat: {
          Metric: {
            Namespace: namespace,
            MetricName: metricName,
            ...(dimensions.length ? { Dimensions: dimensions } : {}),
          },
          Period: period,
          Stat: stat,
        },
        ReturnData: true,
      }
    })
    .filter(Boolean)
}

const DASHBOARD_COLORS = [
  '#0972d3',
  '#037f0c',
  '#d13212',
  '#ff9900',
  '#7d3ac1',
  '#0e8a8a',
  '#c41e6a',
  '#5c6f84',
]

function seriesLatest(series) {
  const values = series?.values || []
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = Number(values[index])
    if (Number.isFinite(value)) return value
  }
  return null
}

function signedValues(series = []) {
  return series
    .map((entry) => ({ label: entry.label || entry.id || 'Series', value: seriesLatest(entry) }))
    .filter((entry) => entry.value !== null)
}

function DashboardNoData() {
  return (
    <Box textAlign="center" padding="m" color="text-body-secondary">
      No data available. Try adjusting the dashboard time range.
    </Box>
  )
}

function DashboardBarChart({ series, title }) {
  const values = signedValues(series)
  if (!values.length) return <DashboardNoData />
  const max = Math.max(...values.map((entry) => Math.abs(entry.value)), 1)
  const row = 30
  const height = values.length * row + 16
  return (
    <SpaceBetween size="xs">
      <svg
        role="img"
        aria-label={title}
        viewBox={`0 0 480 ${height}`}
        style={{ width: '100%', maxHeight: 280 }}
        >
        {values.map((entry, index) => {
          const width = Math.max(2, (Math.abs(entry.value) / max) * 330)
          const y = 8 + index * row
          return (
            <g key={entry.label}>
              <text x="0" y={y + 15} fontSize="11" fill="currentColor">
                {String(entry.label).slice(0, 18)}
              </text>
              <rect
                x="150"
                y={y + 2}
                width={width}
                height="18"
                rx="3"
                fill={DASHBOARD_COLORS[index % DASHBOARD_COLORS.length]}
              />
              <text x={158 + width} y={y + 15} fontSize="11" fill="currentColor">
                {Number(entry.value).toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </text>
            </g>
          )
        })}
      </svg>
      <SpaceBetween direction="horizontal" size="s">
        {values.map((entry, index) => (
          <span key={entry.label} style={{ fontSize: 12 }}>
            <span
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                borderRadius: 2,
                background: DASHBOARD_COLORS[index % DASHBOARD_COLORS.length],
                marginRight: 4,
              }}
            />
            {entry.label}
          </span>
        ))}
      </SpaceBetween>
    </SpaceBetween>
  )
}

function DashboardPieChart({ series, title }) {
  const values = signedValues(series).filter((entry) => entry.value > 0)
  if (!values.length) return <DashboardNoData />
  const total = values.reduce((sum, entry) => sum + entry.value, 0)
  let angle = -Math.PI / 2
  const radius = 70
  const center = 100
  const slices = values.map((entry, index) => {
    const sweep = (entry.value / total) * Math.PI * 2
    const start = angle
    const end = angle + sweep
    angle = end
    const x1 = center + radius * Math.cos(start)
    const y1 = center + radius * Math.sin(start)
    const x2 = center + radius * Math.cos(end)
    const y2 = center + radius * Math.sin(end)
    const large = sweep > Math.PI ? 1 : 0
    const path =
      values.length === 1
        ? `M ${center} ${center - radius} A ${radius} ${radius} 0 1 1 ${center - 0.01} ${center - radius} Z`
        : `M ${center} ${center} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`
    return {
      ...entry,
      percent: (entry.value / total) * 100,
      path,
      color: DASHBOARD_COLORS[index % DASHBOARD_COLORS.length],
    }
  })
  return (
    <SpaceBetween direction="horizontal" size="l" alignItems="center">
      <svg role="img" aria-label={title} viewBox="0 0 200 200" width="180" height="180">
        {slices.map((slice) => (
          <path key={slice.label} d={slice.path} fill={slice.color} stroke="#ffffff" strokeWidth="1" />
        ))}
      </svg>
      <SpaceBetween size="xs">
        {slices.map((slice) => (
          <span key={slice.label} style={{ fontSize: 12 }}>
            <span
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                borderRadius: 2,
                background: slice.color,
                marginRight: 6,
              }}
            />
            {slice.label} — {slice.value.toLocaleString(undefined, { maximumFractionDigits: 2 })} (
            {slice.percent.toFixed(1)}%)
          </span>
        ))}
      </SpaceBetween>
    </SpaceBetween>
  )
}

function DashboardGauge({ series, title, maximum }) {
  const first = signedValues(series)[0]
  if (!first) return <DashboardNoData />
  const max = Number(maximum) > 0 ? Number(maximum) : Math.max(first.value * 1.25, 100)
  const ratio = Math.max(0, Math.min(1, first.value / max))
  const radius = 70
  const centerX = 100
  const centerY = 100
  const startAngle = Math.PI
  const endAngle = Math.PI - ratio * Math.PI
  const x1 = centerX + radius * Math.cos(startAngle)
  const y1 = centerY - radius * Math.sin(startAngle)
  const x2 = centerX + radius * Math.cos(endAngle)
  const y2 = centerY - radius * Math.sin(endAngle)
  return (
    <SpaceBetween size="xs" alignItems="center">
      <svg role="img" aria-label={title} viewBox="0 0 200 130" width="220" height="143">
        <path
          d={`M ${centerX - radius} ${centerY} A ${radius} ${radius} 0 0 1 ${centerX + radius} ${centerY}`}
          fill="none"
          stroke="#d5dde8"
          strokeWidth="14"
        />
        <path
          d={`M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`}
          fill="none"
          stroke={first.value > max * 0.8 ? '#d13212' : '#037f0c'}
          strokeWidth="14"
        />
        <text x={centerX} y={centerY - 10} textAnchor="middle" fontSize="20" fill="currentColor">
          {first.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
        </text>
        <text x={centerX} y={centerY + 14} textAnchor="middle" fontSize="11" fill="currentColor">
          {first.label}
        </text>
      </svg>
      <Box color="text-body-secondary" fontSize="body-s">
        {first.value.toLocaleString(undefined, { maximumFractionDigits: 2 })} / {max.toLocaleString()}
      </Box>
    </SpaceBetween>
  )
}

function DashboardSingleValue({ series }) {
  const values = signedValues(series)
  if (!values.length) return <DashboardNoData />
  return (
    <SpaceBetween size="s">
      {values.map((entry, index) => (
        <div key={entry.label} style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: values.length === 1 ? '3rem' : '2rem',
              fontWeight: 700,
              lineHeight: 1.1,
              color: DASHBOARD_COLORS[index % DASHBOARD_COLORS.length],
            }}
          >
            {entry.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </div>
          <Box color="text-body-secondary" fontSize="body-s">
            {entry.label}
          </Box>
        </div>
      ))}
    </SpaceBetween>
  )
}

function DashboardTable({ series }) {
  const rows = signedValues(series).map((entry) => {
    const source = series.find((item) => (item.label || item.id) === entry.label) || {}
    const numbers = (source.values || []).map(Number).filter(Number.isFinite)
    return {
      label: entry.label,
      latest: entry.value,
      minimum: numbers.length ? Math.min(...numbers) : null,
      maximum: numbers.length ? Math.max(...numbers) : null,
      average: numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null,
    }
  })
  if (!rows.length) return <DashboardNoData />
  const format = (value) =>
    value === null
      ? '\u2014'
      : value.toLocaleString(undefined, { maximumFractionDigits: 2 })
  return (
    <Table
      items={rows}
      trackBy={(item) => item.label}
      columnDefinitions={[
        { id: 'label', header: 'Label', cell: (item) => item.label },
        { id: 'latest', header: 'Latest', cell: (item) => format(item.latest) },
        { id: 'minimum', header: 'Min', cell: (item) => format(item.minimum) },
        { id: 'maximum', header: 'Max', cell: (item) => format(item.maximum) },
        { id: 'average', header: 'Average', cell: (item) => format(item.average) },
      ]}
      empty={<Box textAlign="center">No datapoints.</Box>}
    />
  )
}

function DashboardWidget({
  widget,
  account,
  region,
  index,
  range = '1440',
  rangeStart = '',
  rangeEnd = '',
  refreshTick = 0,
}) {
  const title = widget?.properties?.title || widget?.type || `Widget ${index + 1}`
  const queries = useMemo(() => dashboardQueries(widget), [widget])
  const [series, setSeries] = useState([])
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (!queries.length) return undefined
    let live = true
    const { start, end } = dashboardWindow(range, rangeStart, rangeEnd)
    run({
      account,
      region,
      service: 'monitoring',
      operation: 'get-metric-data',
      params: {
        QueriesJson: JSON.stringify(queries),
        StartTime: String(start),
        EndTime: String(end),
      },
    }).then((answer) => {
      if (!live) return
      const issue = reply(answer, 'read the dashboard widget')
      if (issue) {
        setProblem(issue)
        setSeries([])
        return
      }
      setProblem('')
      setSeries(
        (payloadOf(answer).MetricDataResults || []).map((result) => ({
          id: result.Id,
          label: result.Label || result.Id,
          timestamps: result.Timestamps || [],
          values: result.Values || [],
        })),
      )
    })
    return () => {
      live = false
    }
  }, [account, region, queries, range, rangeStart, rangeEnd, refreshTick])

  const text = widget?.properties?.markdown || widget?.properties?.text
  const view = widget?.properties?.view || 'timeSeries'
  const body =
    widget?.type === 'text' && text ? (
      <Box>
        <span style={{ whiteSpace: 'pre-wrap' }}>{text}</span>
      </Box>
    ) : queries.length ? (
      <SpaceBetween size="s">
        {problem && <Alert type="error">{problem}</Alert>}
        {view === 'bar' ? (
          <DashboardBarChart series={series} title={title} />
        ) : view === 'pie' ? (
          <DashboardPieChart series={series} title={title} />
        ) : view === 'gauge' ? (
          <DashboardGauge
            series={series}
            title={title}
            maximum={widget?.properties?.max}
          />
        ) : view === 'singleValue' || view === 'number' ? (
          <DashboardSingleValue series={series} />
        ) : view === 'table' ? (
          <DashboardTable series={series} />
        ) : (
          <MetricChart series={series} title={title} />
        )}
      </SpaceBetween>
    ) : (
      <pre className="result-body">{JSON.stringify(widget, null, 2)}</pre>
    )
  return <Container header={<Header variant="h2">{title}</Header>}>{body}</Container>
}

export function DashboardView({
  body,
  account,
  region,
  range = '1440',
  rangeStart = '',
  rangeEnd = '',
  refreshTick = 0,
}) {
  const parsed = useMemo(() => {
    try {
      return JSON.parse(body || '{}')
    } catch {
      return null
    }
  }, [body])
  const widgets = Array.isArray(parsed?.widgets) ? parsed.widgets : []
  if (!widgets.length) {
    return <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{body || '\u2014'}</pre>
  }
  return (
    <div className="dashboard-widgets">
      {widgets.map((widget, index) => (
        <div
          key={`${widget?.properties?.title || widget?.type || 'widget'}-${index}`}
          className={`dashboard-widget${Number(widget?.width) >= 23 ? ' dashboard-widget--wide' : ''}`}
        >
          <DashboardWidget
            widget={widget}
            account={account}
            region={region}
            index={index}
            range={range}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            refreshTick={refreshTick}
          />
        </div>
      ))}
    </div>
  )
}

export function DashboardsPanel({
  title = 'Dashboards',
  description = 'CloudWatch dashboards in this account and region. The emulator stores the body as JSON.',
  pageBase = '',
}) {
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [flash, addFlash] = useFlash()
  const [dashboards, setDashboards] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [body, setBody] = useState('')
  const [detail, setDetail] = useState(null)
  const [prefix, setPrefix] = useState('')

  const load = useCallback(async (namePrefix = '') => {
    if (!account) return
    setLoading(true)
    try {
      const params = namePrefix.trim() ? { DashboardNamePrefix: namePrefix.trim() } : {}
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'list-dashboards',
        params,
      })
      const payload = payloadOf(answer)
      setDashboards(payload.DashboardEntries || [])
      const problem = reply(answer, 'list dashboards')
      if (problem) addFlash('error', problem)
    } finally {
      setLoading(false)
    }
  }, [account, region, addFlash])

  useEffect(() => {
    load()
  }, [load])

  const openDashboard = (dashboard) => {
    if (pageBase) {
      navigate(
        `${pageBase}/${encodeURIComponent(dashboard.DashboardName)}?region=${encodeURIComponent(region)}`,
      )
      return
    }
    view(dashboard)
  }

  const view = async (dashboard) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'get-dashboard',
        params: { DashboardName: dashboard.DashboardName },
      })
      const problem = reply(answer, 'read the dashboard')
      if (problem) {
        addFlash('error', problem)
        return
      }
      setDetail(payloadOf(answer))
      setModal({ kind: 'view', dashboard })
    } finally {
      setBusy(false)
    }
  }

  const edit = async (dashboard) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'get-dashboard',
        params: { DashboardName: dashboard.DashboardName },
      })
      const problem = reply(answer, 'read the dashboard')
      if (problem) {
        addFlash('error', problem)
        return
      }
      const found = payloadOf(answer)
      setBody(found.DashboardBody || '{"widgets": []}')
      setModal({ kind: 'edit', dashboard })
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      <Container
        header={
          <Header
            variant="h2"
            description={description}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh dashboards" onClick={() => load(prefix)}>
                  Refresh
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setBody('{"widgets": []}')
                    setModal({ kind: 'create' })
                  }}
                >
                  Create dashboard
                </Button>
              </SpaceBetween>
            }
          >
            {title} {dashboards.length > 0 && <span style={{ fontWeight: 400 }}>({dashboards.length})</span>}
          </Header>
        }
        >
        <SpaceBetween size="m">
          <SpaceBetween direction="horizontal" size="xs">
            <Input
              value={prefix}
              ariaLabel="Dashboard name prefix"
              placeholder="Dashboard name prefix"
              onChange={({ detail }) => setPrefix(detail.value)}
            />
            <Button loading={loading} onClick={() => load(prefix)}>
              Search
            </Button>
          </SpaceBetween>
          <Table
            items={dashboards}
            loading={loading}
            trackBy={(item) => item.DashboardName}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Dashboard name',
                cell: (item) => (
                  <Button variant="inline-link" onClick={() => openDashboard(item)}>
                    {item.DashboardName}
                  </Button>
                ),
              },
              {
                id: 'modified',
                header: 'Last modified',
                cell: (item) => stamp(item.LastModified),
                width: 220,
              },
              { id: 'size', header: 'Size', cell: (item) => item.Size ?? '\u2014', width: 100 },
              {
                id: 'actions',
                header: '',
                cell: (item) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant="inline-link" onClick={() => openDashboard(item)}>
                      View
                    </Button>
                    <Button variant="inline-link" onClick={() => edit(item)}>
                      Edit
                    </Button>
                    <Button variant="inline-link" onClick={() => setModal({ kind: 'delete', dashboard: item })}>
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
                width: 220,
              },
            ]}
            empty={<Box textAlign="center">No dashboards in this account and region.</Box>}
          />
        </SpaceBetween>
      </Container>

      <Modal
        visible={modal?.kind === 'create' || modal?.kind === 'edit'}
        onDismiss={() => setModal(null)}
        header={modal?.kind === 'edit' ? `Edit dashboard: ${modal.dashboard.DashboardName}` : 'Create dashboard'}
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
                disabled={!body.trim() || (modal?.kind === 'create' && !modal?.dashboard?.name)}
                onClick={async () => {
                  const name =
                    modal?.kind === 'edit'
                      ? modal.dashboard.DashboardName
                      : modal?.dashboard?.name?.trim()
                  setBusy(true)
                  try {
                    const answer = await run({
                      account,
                      region,
                      service: 'monitoring',
                      operation: 'put-dashboard',
                      params: { DashboardName: name, DashboardBody: body },
                    })
                    const problem = reply(answer, 'save the dashboard')
                    if (problem) {
                      addFlash('error', problem)
                      return
                    }
                    addFlash('success', `Dashboard ${name} saved.`)
                    setModal(null)
                    await load(prefix)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
        >
        <SpaceBetween size="m">
          {(modal?.kind === 'create' || modal?.kind === 'edit') && (
            <FormField label="Dashboard name">
              <Input
                value={
                  modal?.kind === 'edit'
                    ? modal.dashboard.DashboardName
                    : modal?.dashboard?.name || ''
                }
                disabled={modal?.kind === 'edit'}
                onChange={({ detail }) =>
                  setModal({ kind: 'create', dashboard: { name: detail.value } })
                }
              />
            </FormField>
          )}
          <DashboardEditor body={body} onChange={setBody} />
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal?.kind === 'view'}
        onDismiss={() => setModal(null)}
        header={`Dashboard: ${detail?.DashboardName || modal?.dashboard?.DashboardName || ''}`}
        size="large"
        footer={
          <Box float="right">
            <Button variant="link" onClick={() => setModal(null)}>
              Close
            </Button>
          </Box>
        }
        >
        <SpaceBetween size="m">
          <Box variant="awsui-key-label">Dashboard ARN</Box>
          <span className="mono">{detail?.DashboardArn || '\u2014'}</span>
          <DashboardView
            body={detail?.DashboardBody}
            account={account}
            region={region}
          />
        </SpaceBetween>
      </Modal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        busy={busy}
        title="Delete the dashboard"
        body={`Delete ${modal?.dashboard?.DashboardName || ''}?`}
        action="Delete"
        onClose={() => setModal(null)}
        onSave={async () => {
          setBusy(true)
          try {
            const answer = await run({
              account,
              region,
              service: 'monitoring',
              operation: 'delete-dashboards',
              params: { DashboardNames: modal.dashboard.DashboardName },
            })
            const problem = reply(answer, 'delete the dashboard')
            if (problem) {
              addFlash('error', problem)
              return
            }
            addFlash('success', `Dashboard ${modal.dashboard.DashboardName} deleted.`)
            setModal(null)
            await load(prefix)
          } finally {
            setBusy(false)
          }
        }}
      />
    </SpaceBetween>
  )
}

const DASHBOARD_RANGES = [
  { value: '60', label: '1h' },
  { value: '180', label: '3h' },
  { value: '720', label: '12h' },
  { value: '1440', label: '1d' },
  { value: '4320', label: '3d' },
  { value: '10080', label: '1w' },
]

const AUTO_REFRESH = [
  { label: 'Off', value: '0' },
  { label: '10s', value: '10' },
  { label: '30s', value: '30' },
  { label: '1m', value: '60' },
  { label: '5m', value: '300' },
]

export function CloudWatchDashboard() {
  const { name } = useParams()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [range, setRange] = useState('1440')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [customDraft, setCustomDraft] = useState({ start: '', end: '' })
  const [customOpen, setCustomOpen] = useState(false)
  const [autoRefresh, setAutoRefresh] = useState(AUTO_REFRESH[0])
  const [refreshTick, setRefreshTick] = useState(0)
  const [modal, setModal] = useState(null)
  const [body, setBody] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'get-dashboard',
        params: { DashboardName: name },
      })
      const problem = reply(answer, 'read the dashboard')
      if (problem) {
        addFlash('error', problem)
        setDetail(null)
        return
      }
      setDetail(payloadOf(answer))
    } finally {
      setLoading(false)
    }
  }, [account, region, name, addFlash])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const seconds = Number(autoRefresh.value)
    if (!seconds) return undefined
    const timer = setInterval(() => setRefreshTick((value) => value + 1), seconds * 1000)
    return () => clearInterval(timer)
  }, [autoRefresh])

  const openEdit = () => {
    setBody(detail?.DashboardBody || '{"widgets": []}')
    setModal({ kind: 'edit' })
  }

  // PutDashboard for a widget edit made on the page itself, then re-read the dashboard.
  const saveBody = async (nextBody, message) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'put-dashboard',
        params: { DashboardName: name, DashboardBody: nextBody },
      })
      const problem = reply(answer, 'save the dashboard')
      if (problem) {
        addFlash('error', problem)
        return false
      }
      addFlash('success', message)
      setModal(null)
      await load()
      return true
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Dashboards', href: `/cloudwatch/dashboards?region=${region}` },
        { text: name },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="CloudWatch dashboard."
            actions={
              <SpaceBetween direction="horizontal" size="xs" wrap>
                {DASHBOARD_RANGES.map((option) => (
                  <Button
                    key={option.value}
                    variant={range === option.value ? 'primary' : 'normal'}
                    ariaPressed={range === option.value}
                    onClick={() => setRange(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
                <Button
                  variant={range === 'custom' ? 'primary' : 'normal'}
                  onClick={() => {
                    setCustomDraft({ start: customStart, end: customEnd })
                    setCustomOpen(true)
                  }}
                >
                  Custom
                </Button>
                <ButtonDropdown
                  items={AUTO_REFRESH.map((option) => ({
                    id: option.value,
                    text: option.label,
                    disabled: option.value === autoRefresh.value,
                  }))}
                  onItemClick={({ detail: picked }) =>
                    setAutoRefresh(
                      AUTO_REFRESH.find((option) => option.value === picked.id) || AUTO_REFRESH[0],
                    )
                  }
                >
                  {`Auto-refresh: ${autoRefresh.label}`}
                </ButtonDropdown>
                <Button
                  iconName="refresh"
                  ariaLabel="Refresh dashboard"
                  onClick={() => {
                    load()
                    setRefreshTick((value) => value + 1)
                  }}
                />
                <Button onClick={openEdit}>Edit dashboard</Button>
                <Button
                  onClick={() => {
                    setModal({ kind: 'add' })
                  }}
                >
                  Add widget
                </Button>
              </SpaceBetween>
            }
          >
            {name}
          </Header>
        }
        >
        <SpaceBetween size="m">
          {flash.length > 0 && <Flashbar items={flash} />}
          {loading ? (
            <Box textAlign="center" padding="l">
              Reading dashboard…
            </Box>
          ) : !detail ? (
            <Alert type="error" header="Could not read this dashboard">
              {name} is missing or could not be read.
            </Alert>
          ) : (
            <DashboardView
              body={detail.DashboardBody}
              account={account}
              region={region}
              range={range}
              rangeStart={customStart}
              rangeEnd={customEnd}
              refreshTick={refreshTick}
            />
          )}
        </SpaceBetween>
      </ContentLayout>

      {modal?.kind === 'edit' && (
        <Modal
          visible
          onDismiss={() => setModal(null)}
          header={`Edit dashboard: ${name}`}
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
                  disabled={!body.trim()}
                  onClick={() => saveBody(body, `Dashboard ${name} saved.`)}
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <DashboardEditor body={body} onChange={setBody} />
        </Modal>
      )}

      {modal?.kind === 'add' && (
        <Modal
          visible
          onDismiss={() => setModal(null)}
          header={`Add a widget to ${name}`}
          size="large"
        >
          <WidgetEditor
            widget={blankWidget('metric')}
            onCancel={() => setModal(null)}
            onSave={(widget) =>
              saveBody(
                serializeDashboard([...parseDashboard(detail?.DashboardBody), widget]),
                'Widget added.',
              )
            }
          />
        </Modal>
      )}

      {customOpen && (
        <Modal
          visible
          onDismiss={() => setCustomOpen(false)}
          header="Custom time range"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setCustomOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setCustomStart(customDraft.start)
                    setCustomEnd(customDraft.end)
                    setRange('custom')
                    setCustomOpen(false)
                  }}
                >
                  Apply
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Start" description="An ISO 8601 time or epoch milliseconds.">
              <Input
                value={customDraft.start}
                placeholder="2026-12-01T00:00:00Z"
                onChange={({ detail: next }) =>
                  setCustomDraft((draft) => ({ ...draft, start: next.value }))
                }
              />
            </FormField>
            <FormField label="End" description="An ISO 8601 time or epoch milliseconds.">
              <Input
                value={customDraft.end}
                placeholder="2026-12-01T01:00:00Z"
                onChange={({ detail: next }) =>
                  setCustomDraft((draft) => ({ ...draft, end: next.value }))
                }
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
    </Shell>
  )
}

export function ConfirmModal({ visible, busy, title, body, action, onClose, onSave }) {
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
