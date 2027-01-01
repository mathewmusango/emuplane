// CloudWatch Metrics: the Classic metrics graph and browse page, Query Studio, Explorer and
// Streams placeholders. Metrics come from list-metrics and graph through get-metric-data.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Autosuggest from '@cloudscape-design/components/autosuggest'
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
import RadioGroup from '@cloudscape-design/components/radio-group'
import SegmentedControl from '@cloudscape-design/components/segmented-control'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import Toggle from '@cloudscape-design/components/toggle'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import { MetricChart, dimensionText, payloadOf, reply } from '../components/Monitoring'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { supports } from '../emulatorSupport'
import './cloudwatch-logs.css'

const run = (payload) => api.exec(payload, { keepErrors: true })

const EXPLORER_TEMPLATES = [
  { value: 'empty', label: 'Empty Explorer' },
  {
    label: 'Generic templates',
    value: 'generic',
    options: [
      { value: 'ec2-type', label: 'EC2 instances by type' },
      { value: 'lambda-runtime', label: 'Lambda by runtime' },
    ],
  },
  {
    label: 'Service based templates',
    value: 'service',
    options: [
      { value: 'api-gateway', label: 'API Gateway' },
      { value: 'cloudfront', label: 'CloudFront' },
      { value: 'dynamodb', label: 'DynamoDB' },
      { value: 'ebs', label: 'Elastic Block Store (EBS)' },
      { value: 'ec2', label: 'EC2' },
      { value: 'kms', label: 'Key Management Service' },
      { value: 'lambda', label: 'Lambda' },
      { value: 'nat-gateway', label: 'VPC NAT Gateways' },
      { value: 's3', label: 'S3' },
      { value: 'step-functions', label: 'Step Functions' },
    ],
  },
]

const EXPLORER_CHARTS = {
  'ec2-type': { group: 't3.micro', metrics: ['CPUUtilization', 'NetworkIn', 'NetworkOut', 'StatusCheckFailed'] },
  'lambda-runtime': { group: 'python3.12', metrics: ['Duration', 'Errors', 'Invocations', 'Throttles'] },
  'api-gateway': { group: 'API', metrics: ['Count', '4XXError', '5XXError', 'Latency'] },
  cloudfront: { group: 'Distribution', metrics: ['Requests', 'BytesDownloaded', '4xxErrorRate', '5xxErrorRate'] },
  dynamodb: { group: 'Table', metrics: ['ConsumedReadCapacityUnits', 'ConsumedWriteCapacityUnits', 'ThrottledRequests', 'SuccessfulRequestLatency'] },
  ebs: { group: 'Volume', metrics: ['VolumeReadOps', 'VolumeWriteOps', 'VolumeQueueLength', 'BurstBalance'] },
  ec2: { group: 'Instance', metrics: ['CPUUtilization', 'NetworkIn', 'NetworkOut', 'DiskReadOps'] },
  kms: { group: 'Key', metrics: ['NumberOfRequests', 'Latency', 'ThrottledRequests', 'Errors'] },
  lambda: { group: 'Function', metrics: ['Invocations', 'Errors', 'Duration', 'ConcurrentExecutions'] },
  'nat-gateway': { group: 'NatGateway', metrics: ['BytesOutToDestination', 'BytesInFromSource', 'ActiveConnectionCount', 'ErrorPortAllocation'] },
  s3: { group: 'Bucket', metrics: ['NumberOfObjects', 'BucketSizeBytes', 'AllRequests', '4xxErrors'] },
  'step-functions': { group: 'StateMachine', metrics: ['ExecutionStarted', 'ExecutionSucceeded', 'ExecutionFailed', 'ExecutionTime'] },
}

const STREAM_STATISTICS = [
  'p99',
  'p95',
  'p90',
  'p80',
  'p70',
  'IQM',
  'tm99',
  'tc99',
  'ts99',
  'PR(nm)',
  'TC(10%:90%)',
  'TM(10%:90%)',
  'TS(10%:90%)',
  'WM(10%:90%)',
].map((value) => ({ value, label: value }))

const RECOMMENDED_METRICS = [
  { name: 'FirstByteLatency', namespace: 'AWS/S3' },
  { name: 'ActivityScheduleTime', namespace: 'AWS/States' },
  { name: 'ActivityTime', namespace: 'AWS/States' },
  { name: 'ExecutionTime', namespace: 'AWS/States' },
  { name: 'LambdaFunctionRunTime', namespace: 'AWS/States' },
  { name: 'LambdaFunctionScheduleTime', namespace: 'AWS/States' },
  { name: 'LambdaFunctionTime', namespace: 'AWS/States' },
  { name: 'IntegrationLatency', namespace: 'AWS/ApiGateway' },
]

function findOptionValue(options, value) {
  for (const entry of options) {
    if (entry.options) {
      const found = entry.options.find((option) => option.value === value)
      if (found) return found
    } else if (entry.value === value) {
      return entry
    }
  }
  return options[0]
}

function RadioCards({ label, value, onChange, options }) {
  return (
    <div className="ms-cards" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={`ms-card${value === option.value ? ' is-selected' : ''}`}
          onClick={() => onChange(option.value)}
        >
          <span className="ms-card__dot" aria-hidden="true" />
          <span className="ms-card__body">
            <strong>{option.title}</strong>
            <span className="ms-card__desc">{option.description}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

const RANGE_WINDOWS = [
  { value: '60', label: '1h' },
  { value: '180', label: '3h' },
  { value: '720', label: '12h' },
  { value: '1440', label: '1d' },
  { value: '4320', label: '3d' },
  { value: '10080', label: '1w' },
]

const STUDIO_WINDOWS = [
  { value: '5', label: '5m' },
  { value: '30', label: '30m' },
  { value: '60', label: '1h' },
  { value: '180', label: '3h' },
  { value: '720', label: '12h' },
]

const STATISTICS = ['Average', 'Sum', 'Minimum', 'Maximum', 'SampleCount'].map((value) => ({
  value,
  label: value,
}))

const PERIODS = [
  { value: '60', label: '1 minute' },
  { value: '300', label: '5 minutes' },
  { value: '900', label: '15 minutes' },
  { value: '3600', label: '1 hour' },
]

const MATH_ITEMS = [
  'All functions',
  'Common',
  'Sort',
  'Filter',
  'Conditional',
  'SQL query',
  'Search',
  'Anomaly detection',
  'Database Performance Metrics - new',
  'Start with empty expression',
].map((text) => ({ id: text, text, disabled: true }))

const SOURCE_OPTIONS = [
  { value: 'metrics-insights', label: 'CloudWatch Metrics Insights' },
  {
    value: 'manage',
    label: 'Create and manage data sources',
    description:
      'Create more data sources such as Amazon OpenSearch, Amazon RDS, Amazon S3, Azure Monitor, Prometheus...',
    disabled: true,
  },
]

const STUDIO_SAMPLES = [
  {
    title: 'Average node CPU usage',
    query: 'avg(node_cpu_seconds_total)',
  },
  {
    title: 'HTTP request rate over 5 minutes',
    query: 'sum(rate(http_requests_total[5m]))',
  },
  {
    title: 'CPU utilization by instance',
    query: 'avg by(InstanceId) (histogram_avg(CPUUtilization{"@instrumentation.@name"="cloudwatch.aws.ec2"}))',
  },
  {
    title: 'Invocations by function',
    query: 'sum by (FunctionName) (Invocations{"@instrumentation.@name"="cloudwatch.aws/lambda"})',
  },
]

function useFlashLocal() {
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

function epochOf(text, fallbackSeconds) {
  const value = String(text || '').trim()
  if (!value) return fallbackSeconds
  if (/^\d+$/.test(value)) return Math.floor(Number(value) / 1000) || Number(value)
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? fallbackSeconds : Math.floor(parsed / 1000)
}

function metricKey(metric) {
  return `${metric.Namespace || ''}|${metric.MetricName || ''}|${dimensionText(metric.Dimensions)}`
}

function metricDimensions(metric) {
  return Object.fromEntries(
    (metric.Dimensions || []).map((entry) => [entry.Name, entry.Value]),
  )
}

function timeWindow(minutes, customStart = '', customEnd = '') {
  const now = Math.floor(Date.now() / 1000) + 1
  if (minutes === 'custom') {
    return {
      start: epochOf(customStart, now - 3600),
      end: epochOf(customEnd, now),
    }
  }
  return { start: now - Number(minutes) * 60, end: now }
}

export function CloudWatchMetrics() {
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [flash, addFlash] = useFlashLocal()
  const [metrics, setMetrics] = useState([])
  const [alarms, setAlarms] = useState([])
  const [loading, setLoading] = useState(true)
  const [namespace, setNamespace] = useState('')
  const [metricFilter, setMetricFilter] = useState('')
  const [selected, setSelected] = useState([])
  const [graphed, setGraphed] = useState([])
  const [tab, setTab] = useState('browse')
  const [range, setRange] = useState('60')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [customDraft, setCustomDraft] = useState({ start: '', end: '' })
  const [customOpen, setCustomOpen] = useState(false)
  const [timezone, setTimezone] = useState('UTC')
  const [graphTitle, setGraphTitle] = useState('Untitled graph')
  const [titleDraft, setTitleDraft] = useState('Untitled graph')
  const [titleOpen, setTitleOpen] = useState(false)
  const [statistic, setStatistic] = useState(STATISTICS[0])
  const [period, setPeriod] = useState(PERIODS[1])
  const [alarmRecommendations, setAlarmRecommendations] = useState(false)
  const [dataResults, setDataResults] = useState([])
  const [dataQueried, setDataQueried] = useState(false)
  const [querySource, setQuerySource] = useState('metrics-insights')
  const [queryMode, setQueryMode] = useState('builder')
  const [insights, setInsights] = useState({
    prompt: '',
    namespace: '',
    metricName: '',
    filterBy: '',
    groupBy: '',
    orderBy: '',
    limit: '',
    editor: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [metricAnswer, alarmAnswer] = await Promise.all([
        run({ account, region, service: 'monitoring', operation: 'list-metrics', params: {} }),
        run({ account, region, service: 'monitoring', operation: 'describe-alarms', params: {} }),
      ])
      const listed = payloadOf(metricAnswer).Metrics || []
      setMetrics(listed)
      const problem = reply(metricAnswer, 'list metrics')
      if (problem) addFlash('error', problem)
      const alarmBody = payloadOf(alarmAnswer)
      setAlarms([...(alarmBody.MetricAlarms || []), ...(alarmBody.CompositeAlarms || [])])
    } finally {
      setLoading(false)
    }
  }, [account, region, addFlash])

  useEffect(() => {
    load()
  }, [load])

  const namespaces = useMemo(() => {
    const tally = new Map()
    for (const metric of metrics) {
      const name = metric.Namespace || '(no namespace)'
      tally.set(name, (tally.get(name) || 0) + 1)
    }
    return [...tally.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((left, right) => left.name.localeCompare(right.name))
  }, [metrics])

  const inNamespace = useMemo(
    () => (namespace ? metrics.filter((metric) => metric.Namespace === namespace) : []),
    [metrics, namespace],
  )

  const visible = useMemo(() => {
    const needle = metricFilter.trim().toLowerCase()
    if (!needle) return inNamespace
    return inNamespace.filter((metric) => {
      const haystack = [
        metric.MetricName,
        metric.Namespace,
        dimensionText(metric.Dimensions),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(needle)
    })
  }, [inNamespace, metricFilter])

  const dimensionKeys = useMemo(() => {
    const keys = []
    for (const metric of inNamespace) {
      for (const dimension of metric.Dimensions || []) {
        if (!keys.includes(dimension.Name)) keys.push(dimension.Name)
      }
    }
    return keys
  }, [inNamespace])

  const chosenSelected = useMemo(
    () => selected.filter((item) => visible.some((metric) => metricKey(metric) === metricKey(item))),
    [selected, visible],
  )

  const alarmsFor = (metric) =>
    alarms.filter(
      (alarm) => alarm.Namespace === metric.Namespace && alarm.MetricName === metric.MetricName,
    )

  const addSelectedToGraph = () => {
    if (!selected.length) return
    setGraphed((current) => {
      const keys = new Set(current.map(metricKey))
      return [...current, ...selected.filter((metric) => !keys.has(metricKey(metric)))]
    })
    setTab('graphed')
  }

  const { start, end } = useMemo(
    () => timeWindow(range, customStart, customEnd),
    [range, customStart, customEnd],
  )

  useEffect(() => {
    if (!account || !graphed.length) {
      setDataResults([])
      setDataQueried(false)
      return undefined
    }
    let live = true
    ;(async () => {
      const queries = graphed.map((metric, index) => ({
        Id: `m${index}`,
        MetricStat: {
          Metric: {
            Namespace: metric.Namespace,
            MetricName: metric.MetricName,
            ...(metric.Dimensions?.length ? { Dimensions: metric.Dimensions } : {}),
          },
          Period: Number(period.value) || 300,
          Stat: statistic.value,
        },
      }))
      const answer = await run({
        account,
        region,
        service: 'monitoring',
        operation: 'get-metric-data',
        params: {
          QueriesJson: JSON.stringify(queries),
          StartTime: String(start),
          EndTime: String(end),
        },
      })
      if (!live) return
      setDataQueried(true)
      const problem = reply(answer, 'get metric data')
      if (problem) {
        addFlash('error', problem)
        setDataResults([])
        return
      }
      setDataResults(payloadOf(answer).MetricDataResults || [])
    })()
    return () => {
      live = false
    }
  }, [account, region, graphed, statistic, period, start, end, addFlash])

  const series = useMemo(
    () =>
      dataResults.map((result) => ({
        label: result.Label || result.Id,
        timestamps: result.Timestamps || [],
        values: result.Values || [],
      })),
    [dataResults],
  )

  const source = useMemo(
    () =>
      JSON.stringify(
        graphed.map((metric, index) => ({
          Id: `m${index}`,
          MetricStat: {
            Metric: {
              Namespace: metric.Namespace,
              MetricName: metric.MetricName,
              ...(metric.Dimensions?.length ? { Dimensions: metric.Dimensions } : {}),
            },
            Period: Number(period.value) || 300,
            Stat: statistic.value,
          },
          ReturnData: true,
        })),
        null,
        2,
      ),
    [graphed, period, statistic],
  )

  const setInsight = (field, value) => setInsights((current) => ({ ...current, [field]: value }))

  const timeControls = (
    <SpaceBetween direction="horizontal" size="xs">
      {RANGE_WINDOWS.map((window) => (
        <Button
          key={window.value}
          variant={range === window.value ? 'primary' : 'normal'}
          ariaPressed={range === window.value}
          onClick={() => setRange(window.value)}
        >
          {window.label}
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
        items={[
          { id: 'utc', text: 'UTC timezone' },
          { id: 'local', text: 'Local timezone' },
        ]}
        onItemClick={({ detail }) => setTimezone(detail.id)}
      >
        {timezone === 'UTC' ? 'UTC timezone' : 'Local timezone'}
      </ButtonDropdown>
      <Button iconName="refresh" ariaLabel="Refresh metrics" onClick={load} />
      <ButtonDropdown
        items={[
          { id: 'dashboard', text: 'Add to dashboard', disabled: true },
          { id: 'csv', text: 'Download as CSV', disabled: true },
        ]}
        onItemClick={() => {}}
      >
        Actions
      </ButtonDropdown>
      <Button disabled>Investigate</Button>
      <ButtonDropdown items={[{ id: 'line', text: 'Line' }]} onItemClick={() => {}}>
        Line
      </ButtonDropdown>
    </SpaceBetween>
  )

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Metrics' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Discover metrics and graph them with CloudWatch Metrics."
            actions={timeControls}
          >
            Metrics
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
                  <Button
                    variant="icon"
                    iconName="edit"
                    ariaLabel="Edit graph name"
                    onClick={() => {
                      setTitleDraft(graphTitle)
                      setTitleOpen(true)
                    }}
                  />
                }
              >
                {graphTitle}
              </Header>
            }
          >
            <SpaceBetween size="m">
              {graphed.length === 0 ? (
                <Box textAlign="center" padding="xxl">
                  <SpaceBetween size="xs">
                    <Box variant="strong">Your CloudWatch graph is empty.</Box>
                    <Box color="text-body-secondary">Select some metrics to appear here.</Box>
                  </SpaceBetween>
                </Box>
              ) : dataQueried && series.every((entry) => !(entry.values || []).length) ? (
                <Box textAlign="center" padding="xxl">
                  <SpaceBetween size="xs">
                    <Box variant="strong">No data available.</Box>
                    <Box color="text-body-secondary">Try adjusting the dashboard time range.</Box>
                  </SpaceBetween>
                </Box>
              ) : (
                <MetricChart series={series} title="CloudWatch metrics graph" />
              )}
            </SpaceBetween>
          </Container>

          <SpaceBetween direction="horizontal" size="xs" wrap>
            <Toggle
              checked={alarmRecommendations}
              onChange={({ detail }) => setAlarmRecommendations(detail.checked)}
            >
              Alarm recommendations
            </Toggle>
            <Button disabled>Download alarm code</Button>
            <Button onClick={() => navigate(`/cloudwatch/alarms?region=${region}`)}>
              Create alarm
            </Button>
            <Button disabled>Graph with SQL</Button>
            <Button disabled>Graph search</Button>
            <ButtonDropdown items={MATH_ITEMS} onItemClick={() => {}}>
              Add math
            </ButtonDropdown>
            <Button variant="primary" disabled={selected.length === 0} onClick={addSelectedToGraph}>
              Add query
            </Button>
          </SpaceBetween>

          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'browse',
                label: `Browse (${namespace ? inNamespace.length : metrics.length})`,
                content: (
                  <SpaceBetween size="m">
                    {!namespace ? (
                      <SpaceBetween size="m">
                        <Input
                          type="search"
                          value={metricFilter}
                          placeholder="Filter by any metric, dimension, resource id or account id"
                          ariaLabel="Filter metrics"
                          onChange={({ detail }) => setMetricFilter(detail.value)}
                        />
                        {loading ? (
                          <Box textAlign="center">Reading metrics…</Box>
                        ) : namespaces.length === 0 ? (
                          <Box textAlign="center">
                            No metrics in this account and region yet.
                          </Box>
                        ) : (
                          <div className="cw-metric-cards">
                            {namespaces
                              .filter((entry) =>
                                entry.name
                                  .toLowerCase()
                                  .includes(metricFilter.trim().toLowerCase()),
                              )
                              .map((entry) => (
                                <div key={entry.name} className="cw-metric-card">
                                  <SpaceBetween size="xs">
                                    <Box>
                                      <Button
                                        variant="inline-link"
                                        onClick={() => {
                                          setNamespace(entry.name)
                                          setSelected([])
                                          setMetricFilter('')
                                        }}
                                      >
                                        {entry.name}
                                      </Button>
                                    </Box>
                                    <Box>
                                      <Button variant="inline-link" disabled>
                                        View automatic dashboard
                                      </Button>
                                    </Box>
                                    <Box color="text-body-secondary" fontSize="body-s">
                                      {entry.count} metric{entry.count === 1 ? '' : 's'}
                                    </Box>
                                  </SpaceBetween>
                                </div>
                              ))}
                          </div>
                        )}
                      </SpaceBetween>
                    ) : (
                      <SpaceBetween size="m">
                        <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                          <Button
                            variant="inline-link"
                            onClick={() => {
                              setNamespace('')
                              setSelected([])
                              setMetricFilter('')
                            }}
                          >
                            All
                          </Button>
                          <span>/</span>
                          <Box variant="strong">{namespace}</Box>
                        </SpaceBetween>
                        <Input
                          type="search"
                          value={metricFilter}
                          placeholder="Search for any metric, dimension, resource id or account id"
                          ariaLabel="Search metrics in this namespace"
                          onChange={({ detail }) => setMetricFilter(detail.value)}
                        />
                        <Table
                          items={visible}
                          loading={loading}
                          trackBy={metricKey}
                          selectionType="multi"
                          selectedItems={chosenSelected}
                          onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
                          columnDefinitions={[
                            ...dimensionKeys.map((key) => ({
                              id: `dim-${key}`,
                              header: key,
                              cell: (item) => metricDimensions(item)[key] || '\u2014',
                            })),
                            {
                              id: 'metric',
                              header: 'Metric name',
                              cell: (item) => (
                                <Button
                                  variant="inline-link"
                                  onClick={() => {
                                    setSelected([item])
                                    setGraphed((current) =>
                                      current.some(
                                        (entry) => metricKey(entry) === metricKey(item),
                                      )
                                        ? current
                                        : [...current, item],
                                    )
                                  }}
                                >
                                  {item.MetricName}
                                </Button>
                              ),
                            },
                            {
                              id: 'alarms',
                              header: 'Alarms',
                              cell: (item) => {
                                const list = alarmsFor(item)
                                return list.length
                                  ? list.map((alarm) => alarm.AlarmName).join(', ')
                                  : 'No alarms'
                              },
                            },
                          ]}
                          empty={
                            <Box textAlign="center">
                              No metrics match this filter.
                            </Box>
                          }
                        />
                        <Box color="text-body-secondary" fontSize="body-s">
                          Selected {selected.length} metric{selected.length === 1 ? '' : 's'}; use
                          Add query to graph them.
                        </Box>
                      </SpaceBetween>
                    )}
                  </SpaceBetween>
                ),
              },
              {
                id: 'multi',
                label: 'Multi source query',
                surface: 'cloudwatch:metrics-insights',
                content: (
                  <SpaceBetween size="m">
                    <Alert type="info" header="Metrics Insights is not available in this emulator">
                      The emulator does not implement Metrics Insights query operations, so the
                      multi-source query builder cannot run a query here.
                    </Alert>
                    <FormField
                      label="Data source"
                      description="Choose a data source and query language for your metrics."
                    >
                      <Select
                        selectedOption={
                          SOURCE_OPTIONS.find((option) => option.value === querySource) ||
                          SOURCE_OPTIONS[0]
                        }
                        options={SOURCE_OPTIONS}
                        onChange={({ detail }) => setQuerySource(detail.selectedOption.value)}
                      />
                    </FormField>
                    <SpaceBetween direction="horizontal" size="s" alignItems="center">
                      <Box variant="strong">CloudWatch Metrics Insights - query builder</Box>
                      <SegmentedControl
                        selectedId={queryMode}
                        onChange={({ detail }) => setQueryMode(detail.selectedId)}
                        options={[
                          { id: 'builder', text: 'Builder' },
                          { id: 'editor', text: 'Editor' },
                        ]}
                      />
                    </SpaceBetween>
                    {queryMode === 'builder' ? (
                      <>
                        <FormField label="Query generator - generating queries using natural language input">
                          <Textarea
                            rows={2}
                            value={insights.prompt}
                            placeholder="Describe what you're querying for..."
                            onChange={({ detail }) => setInsight('prompt', detail.value)}
                          />
                        </FormField>
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button disabled>Generate new query</Button>
                          <Button disabled>Refine existing query</Button>
                        </SpaceBetween>
                        <Alert type="info">
                          New: Create tag-based queries using Filter by or Group by clauses. To get
                          started, enable tags from settings.
                        </Alert>
                        <FormField label="Namespace">
                          <Input
                            value={insights.namespace}
                            placeholder="Select a metric namespace with schema"
                            onChange={({ detail }) => setInsight('namespace', detail.value)}
                          />
                        </FormField>
                        <FormField label="Metric name">
                          <Input
                            value={insights.metricName}
                            placeholder="Select a metric name with aggregate function"
                            onChange={({ detail }) => setInsight('metricName', detail.value)}
                          />
                        </FormField>
                        <FormField label="Filter by">
                          <Input
                            value={insights.filterBy}
                            placeholder="Filter by properties"
                            onChange={({ detail }) => setInsight('filterBy', detail.value)}
                          />
                        </FormField>
                        <Box color="text-body-secondary" fontSize="body-s">
                          By default all properties are selected
                        </Box>
                        <FormField label="Group by">
                          <Input
                            value={insights.groupBy}
                            placeholder="Group by properties"
                            onChange={({ detail }) => setInsight('groupBy', detail.value)}
                          />
                        </FormField>
                        <Box color="text-body-secondary" fontSize="body-s">
                          Metrics are always pre-aggregated into a single time series.
                        </Box>
                        <ColumnLayout columns={2}>
                          <FormField label="Order by">
                            <Input
                              value={insights.orderBy}
                              placeholder="Select an ordering criteria"
                              onChange={({ detail }) => setInsight('orderBy', detail.value)}
                            />
                          </FormField>
                          <FormField label="Limit">
                            <Input
                              value={insights.limit}
                              placeholder="Select a limit"
                              onChange={({ detail }) => setInsight('limit', detail.value)}
                            />
                          </FormField>
                        </ColumnLayout>
                        <Box color="text-body-secondary" fontSize="body-s">
                          By default metrics are shown in ascending order
                        </Box>
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button disabled>Graph query</Button>
                          <Button disabled>Create alarm</Button>
                        </SpaceBetween>
                      </>
                    ) : (
                      <SpaceBetween size="m">
                        <FormField label="Query">
                          <Textarea
                            rows={5}
                            value={insights.editor}
                            placeholder="SELECT AVG(CPUUtilization) FROM SCHEMA(&quot;AWS/EC2&quot;, InstanceId)"
                            onChange={({ detail }) => setInsight('editor', detail.value)}
                          />
                        </FormField>
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button disabled>Graph query</Button>
                          <Button disabled>Create alarm</Button>
                        </SpaceBetween>
                      </SpaceBetween>
                    )}
                  </SpaceBetween>
                ),
              },
              {
                id: 'graphed',
                label: `Graphed metrics (${graphed.length})`,
                content: (
                  <SpaceBetween size="m">
                    <SpaceBetween direction="horizontal" size="xs" alignItems="center" wrap>
                      <Button disabled>Add dynamic label</Button>
                      <Box color="text-body-secondary" fontSize="body-s">
                        Metrics selected for this graph.
                      </Box>
                      <Select
                        selectedOption={statistic}
                        options={STATISTICS}
                        onChange={({ detail }) => setStatistic(detail.selectedOption)}
                      />
                      <Select
                        selectedOption={period}
                        options={PERIODS}
                        onChange={({ detail }) => setPeriod(detail.selectedOption)}
                      />
                      <Button
                        disabled={graphed.length === 0}
                        onClick={() => {
                          setGraphed([])
                          setSelected([])
                        }}
                      >
                        Clear graph
                      </Button>
                    </SpaceBetween>
                    <Table
                      items={graphed}
                      trackBy={metricKey}
                      columnDefinitions={[
                        {
                          id: 'label',
                          header: 'Label',
                          cell: (item) => item.MetricName,
                        },
                        {
                          id: 'details',
                          header: 'Details',
                          cell: (item) =>
                            `${item.Namespace} · ${item.MetricName}${
                              dimensionText(item.Dimensions)
                                ? ` · ${dimensionText(item.Dimensions)}`
                                : ''
                            }`,
                        },
                        {
                          id: 'statistic',
                          header: 'Statistic',
                          cell: () => statistic.value,
                        },
                        {
                          id: 'period',
                          header: 'Period',
                          cell: () => period.label,
                        },
                        { id: 'axis', header: 'Y axis', cell: () => '\u2014' },
                        {
                          id: 'actions',
                          header: 'Actions',
                          cell: (item) => (
                            <Button
                              variant="icon"
                              iconName="close"
                              ariaLabel={`Remove ${item.MetricName}`}
                              onClick={() =>
                                setGraphed((current) =>
                                  current.filter(
                                    (entry) => metricKey(entry) !== metricKey(item),
                                  ),
                                )
                              }
                            />
                          ),
                        },
                      ]}
                      empty={
                        <Box textAlign="center">
                          No metrics are graphed. Select metrics in Browse and use Add query.
                        </Box>
                      }
                    />
                  </SpaceBetween>
                ),
              },
              {
                id: 'options',
                label: 'Options',
                content: (
                  <SpaceBetween size="m">
                    <Toggle disabled checked={false} onChange={() => {}}>
                      Stacked graph
                    </Toggle>
                    <Box color="text-body-secondary">
                      No graph options are configured for this graph.
                    </Box>
                  </SpaceBetween>
                ),
              },
              {
                id: 'source',
                label: 'Source',
                content: (
                  <FormField label="Source">
                    <Textarea rows={10} value={source} readOnly />
                  </FormField>
                ),
              },
            ]
              .filter((entry) => supports(entry.surface))}
          />
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={titleOpen}
        onDismiss={() => setTitleOpen(false)}
        header="Edit graph name"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setTitleOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setGraphTitle(titleDraft.trim() || 'Untitled graph')
                  setTitleOpen(false)
                }}
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Graph name">
          <Input
            value={titleDraft}
            onChange={({ detail }) => setTitleDraft(detail.value)}
          />
        </FormField>
      </Modal>

      <Modal
        visible={customOpen}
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
              onChange={({ detail }) => setCustomDraft((d) => ({ ...d, start: detail.value }))}
            />
          </FormField>
          <FormField label="End" description="An ISO 8601 time or epoch milliseconds.">
            <Input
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

export function CloudWatchQueryStudio() {
  const { region } = useSession()
  const [flash, addFlash] = useFlashLocal()
  const [language, setLanguage] = useState({ value: 'promql', label: 'PromQL' })
  const [range, setRange] = useState('60')
  const [timezone, setTimezone] = useState('UTC')
  const [op, setOp] = useState({ value: '=', label: '=' })
  const [metricField, setMetricField] = useState('')
  const [labelName, setLabelName] = useState('')
  const [labelValue, setLabelValue] = useState('')
  const [queries, setQueries] = useState([])
  const [sampleMode, setSampleMode] = useState('promql')

  const addQuery = (text = '') => {
    const id = `${Date.now()}-${queries.length}`
    setQueries((current) => [...current, { id, text, language: language.value }])
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Metrics' },
        { text: 'Query Studio' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Choose a query language based on your data source. Use PromQL for OTel compatible metrics or SQL for CloudWatch Metrics."
          >
            CloudWatch Query Studio
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Alert type="info" header="Query Studio is not available in this emulator">
            The emulator does not execute PromQL or SQL metric queries; the query builder and
            sample queries are shown for reference.
          </Alert>
          <div className="qs-toolbar">
            <SpaceBetween direction="horizontal" size="xs" wrap>
              {STUDIO_WINDOWS.map((window) => (
                <Button
                  key={window.value}
                  variant={range === window.value ? 'primary' : 'normal'}
                  ariaPressed={range === window.value}
                  onClick={() => setRange(window.value)}
                >
                  {window.label}
                </Button>
              ))}
              <Button onClick={() => addFlash('info', 'A custom time range is not available here.')}>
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
            </SpaceBetween>
            <SpaceBetween direction="horizontal" size="xs" wrap>
              <Button iconName="refresh" ariaLabel="Refresh Query Studio" onClick={() => {}} />
              <Button disabled>Actions</Button>
              <Button disabled>Browse</Button>
              <Button variant="primary" onClick={() => addQuery()}>
                Add query
              </Button>
            </SpaceBetween>
          </div>

          <Container>
            <SpaceBetween size="s">
              <div className="qs-builder">
                <div className="qs-field qs-field--lang">
                  <span className="qs-field__label">Query language</span>
                  <Select
                    selectedOption={language}
                    options={[
                      { value: 'promql', label: 'PromQL' },
                      { value: 'sql', label: 'SQL' },
                    ]}
                    onChange={({ detail }) => setLanguage(detail.selectedOption)}
                  />
                </div>
                <div className="qs-field qs-field--grow">
                  <span className="qs-field__label">Metric</span>
                  <Input
                    value={metricField}
                    placeholder="Select metric name"
                    ariaLabel="Metric name"
                    onChange={({ detail }) => setMetricField(detail.value)}
                  />
                </div>
                <div className="qs-field qs-field--label">
                  <span className="qs-field__label">Label</span>
                  <Input
                    value={labelName}
                    placeholder="Label name"
                    ariaLabel="Label name"
                    onChange={({ detail }) => setLabelName(detail.value)}
                  />
                </div>
                <div className="qs-field qs-field--op">
                  <span className="qs-field__label">Operator</span>
                  <Select
                    selectedOption={op}
                    options={['=', '!=', '=~', '!~'].map((value) => ({ value, label: value }))}
                    onChange={({ detail }) => setOp(detail.selectedOption)}
                  />
                </div>
                <div className="qs-field qs-field--grow">
                  <span className="qs-field__label">Value</span>
                  <Input
                    value={labelValue}
                    placeholder="Label value"
                    ariaLabel="Label value"
                    onChange={({ detail }) => setLabelValue(detail.value)}
                  />
                </div>
                <div className="qs-builder__actions">
                  <Button
                    variant="icon"
                    iconName="close"
                    ariaLabel="Remove metric finder"
                    onClick={() => {
                      setMetricField('')
                      setLabelName('')
                      setLabelValue('')
                    }}
                  />
                  <Button
                    variant="icon"
                    iconName="add-plus"
                    ariaLabel="Add metric finder"
                    onClick={() =>
                      addFlash('info', 'Additional metric finders are not available here.')
                    }
                  />
                </div>
              </div>
              <Box color="text-body-secondary" fontSize="body-s">
                Options · Auto Step: 60
              </Box>
            </SpaceBetween>
          </Container>

          {queries.length === 0 ? (
            <Container>
              <SpaceBetween size="l">
                <div className="qs-welcome">
                  <span className="qs-welcome__glyph" aria-hidden="true">
                    <svg viewBox="0 0 48 48" width="48" height="48" role="presentation">
                      <rect x="4" y="4" width="40" height="40" rx="10" fill="currentColor" opacity="0.1" />
                      <polyline
                        points="14,30 20,22 26,27 34,16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <Header variant="h2">Run a query to visualize your metrics</Header>
                  <Box color="text-body-secondary">
                    Query OpenTelemetry and AWS metrics using PromQL, enriched with resource tags
                    and metadata.
                  </Box>
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      variant={sampleMode === 'promql' ? 'primary' : 'normal'}
                      ariaPressed={sampleMode === 'promql'}
                      onClick={() => setSampleMode('promql')}
                    >
                      PromQL
                    </Button>
                    <Button
                      variant={sampleMode === 'sql' ? 'primary' : 'normal'}
                      ariaPressed={sampleMode === 'sql'}
                      onClick={() => setSampleMode('sql')}
                    >
                      SQL
                    </Button>
                  </SpaceBetween>
                  <Button disabled>Enable OTel enrichment</Button>
                </div>
                <div className="qs-samples">
                  {STUDIO_SAMPLES.map((sample) => (
                    <div key={sample.title} className="qs-sample">
                      <Box variant="strong">{sample.title}</Box>
                      <pre className="qs-sample__query">{sample.query}</pre>
                      <div className="qs-sample__footer">
                        <Button onClick={() => addQuery(sample.query)}>Apply</Button>
                      </div>
                    </div>
                  ))}
                </div>
                <Box textAlign="center">
                  <Button variant="link" disabled>
                    View more sample queries
                  </Button>
                </Box>
              </SpaceBetween>
            </Container>
          ) : (
            <SpaceBetween size="m">
              {queries.map((query, index) => (
                <Container
                  key={query.id}
                  header={
                    <Header
                      variant="h2"
                      actions={
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button disabled>Run query</Button>
                          <Button
                            variant="link"
                            onClick={() =>
                              setQueries((current) =>
                                current.filter((entry) => entry.id !== query.id),
                              )
                            }
                          >
                            Remove
                          </Button>
                        </SpaceBetween>
                      }
                    >
                      Query {index + 1}
                    </Header>
                  }
                >
                  <SpaceBetween size="s">
                    <Box variant="awsui-key-label">
                      {query.language === 'sql' ? 'SQL' : 'PromQL'}
                    </Box>
                    <Textarea
                      rows={4}
                      value={query.text}
                      ariaLabel={`Query ${index + 1} text`}
                      onChange={({ detail }) => {
                        const value = detail.value
                        setQueries((current) =>
                          current.map((entry) =>
                            entry.id === query.id ? { ...entry, text: value } : entry,
                          ),
                        )
                      }}
                    />
                    <Box color="text-body-secondary" fontSize="body-s">
                      Estimate: run with a shorter window or add filters to reduce scanned data.
                    </Box>
                  </SpaceBetween>
                </Container>
              ))}
            </SpaceBetween>
          )}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function CloudWatchExplorer() {
  const { region } = useSession()
  const [templateValue, setTemplateValue] = useState('empty')
  const [range, setRange] = useState('60')
  const [metricField, setMetricField] = useState('')
  const [tagField, setTagField] = useState('')
  const [aggregate, setAggregate] = useState(null)
  const [splitBy, setSplitBy] = useState(null)
  const [period, setPeriod] = useState(null)
  const [graphKind, setGraphKind] = useState(null)
  const [legend, setLegend] = useState(null)
  const [columns, setColumns] = useState(null)
  const [rows, setRows] = useState(null)
  const selectedTemplate = findOptionValue(EXPLORER_TEMPLATES, templateValue)
  const charts = EXPLORER_CHARTS[templateValue]

  const chooseTemplate = (value) => {
    setTemplateValue(value)
    const preset = EXPLORER_CHARTS[value]
    setMetricField(preset ? `${preset.group}: ${preset.metrics[0]}` : '')
    setAggregate(preset ? { value: 'Average', label: 'Average' } : null)
    setSplitBy(preset ? { value: 'group', label: 'Group' } : null)
    setPeriod(preset ? { value: '5m', label: '5 minutes' } : null)
  }

  const options = (values, placeholderLabel = null) =>
    values.map((value) => ({ value, label: placeholderLabel ? value : value }))

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Explorer' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Metrics to explore."
            actions={
              <SpaceBetween direction="horizontal" size="xs" wrap>
                {RANGE_WINDOWS.map((window) => (
                  <Button
                    key={window.value}
                    variant={range === window.value ? 'primary' : 'normal'}
                    ariaPressed={range === window.value}
                    onClick={() => setRange(window.value)}
                  >
                    {window.label}
                  </Button>
                ))}
                <Button disabled>Custom</Button>
                <Button disabled>UTC timezone</Button>
                <Button iconName="refresh" ariaLabel="Refresh Explorer" onClick={() => {}} />
                <Button disabled>Add to dashboard</Button>
              </SpaceBetween>
            }
          >
            Explorer
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Alert type="info" header="Explorer is not available in this emulator">
            The emulator does not implement the CloudWatch metric explorer operations, so the
            templates and charts below are shown for reference and read no data.
          </Alert>
          <Select
            selectedOption={selectedTemplate}
            options={EXPLORER_TEMPLATES}
            onChange={({ detail }) => chooseTemplate(detail.selectedOption.value)}
            ariaLabel="Explorer template"
          />
          <div className="explorer-layout">
            <Container>
              <SpaceBetween size="m">
                <Header variant="h2">Metrics</Header>
                <Box color="text-body-secondary" fontSize="body-s">
                  Choose metrics to explore.
                </Box>
                <Input
                  type="search"
                  value={metricField}
                  placeholder="Enter metric on a resource"
                  ariaLabel="Metric to explore"
                  onChange={({ detail }) => setMetricField(detail.value)}
                />
                {charts && (
                  <SpaceBetween direction="horizontal" size="xs" wrap>
                    {charts.metrics.map((metric) => (
                      <span key={metric} className="log-analytics-chip">
                        {charts.group}: {metric}
                      </span>
                    ))}
                  </SpaceBetween>
                )}
                <SpaceBetween size="xxs">
                  <Box variant="strong">From</Box>
                  <Box color="text-body-secondary" fontSize="body-s">
                    Add resources by selecting their tags and properties.
                  </Box>
                  <Input
                    value={tagField}
                    placeholder="Choose tag"
                    ariaLabel="Tag"
                    onChange={({ detail }) => setTagField(detail.value)}
                  />
                </SpaceBetween>
                <SpaceBetween size="xxs">
                  <Box variant="strong">Aggregate by</Box>
                  <Box color="text-body-secondary" fontSize="body-s">
                    Combine time series using an aggregation function.
                  </Box>
                  <Select
                    selectedOption={aggregate}
                    options={options(['Average', 'Sum', 'Minimum', 'Maximum', 'SampleCount'])}
                    placeholder="Choose function"
                    ariaLabel="Aggregate function"
                    onChange={({ detail }) => setAggregate(detail.selectedOption)}
                  />
                </SpaceBetween>
                <SpaceBetween size="xxs">
                  <Box variant="strong">Split by</Box>
                  <Box color="text-body-secondary" fontSize="body-s">
                    Show separate graphs based on tag values.
                  </Box>
                  <Select
                    selectedOption={splitBy}
                    options={[{ value: 'none', label: 'None' }, { value: 'group', label: 'Group' }, { value: 'runtime', label: 'Runtime' }]}
                    placeholder="None"
                    ariaLabel="Split by"
                    onChange={({ detail }) => setSplitBy(detail.selectedOption)}
                  />
                </SpaceBetween>
                <Header variant="h3">Graph options</Header>
                <ColumnLayout columns={2}>
                  <FormField label="Period">
                    <Select
                      selectedOption={period}
                      options={[
                        { value: '1m', label: '1 minute' },
                        { value: '5m', label: '5 minutes' },
                        { value: '15m', label: '15 minutes' },
                        { value: '1h', label: '1 hour' },
                      ]}
                      placeholder="5 minutes"
                      onChange={({ detail }) => setPeriod(detail.selectedOption)}
                    />
                  </FormField>
                  <FormField label="Graphs">
                    <Select
                      selectedOption={graphKind}
                      options={options(['Line', 'Stacked area', 'Number', 'Bar', 'Pie'])}
                      placeholder="Line"
                      onChange={({ detail }) => setGraphKind(detail.selectedOption)}
                    />
                  </FormField>
                  <FormField label="Legend">
                    <Select
                      selectedOption={legend}
                      options={options(['Bottom', 'Right', 'Hidden'])}
                      placeholder="Bottom"
                      onChange={({ detail }) => setLegend(detail.selectedOption)}
                    />
                  </FormField>
                </ColumnLayout>
                <ColumnLayout columns={2}>
                  <FormField label="Layout columns">
                    <Select
                      selectedOption={columns}
                      options={options(['1', '2', '3'])}
                      placeholder="2"
                      onChange={({ detail }) => setColumns(detail.selectedOption)}
                    />
                  </FormField>
                  <FormField label="Layout rows">
                    <Select
                      selectedOption={rows}
                      options={options(['3', '4', '5'])}
                      placeholder="5"
                      onChange={({ detail }) => setRows(detail.selectedOption)}
                    />
                  </FormField>
                </ColumnLayout>
              </SpaceBetween>
            </Container>
            <div>
              {!charts ? (
                <Container>
                  <SpaceBetween size="xs">
                    <Box variant="strong">No charts</Box>
                    <Box color="text-body-secondary">
                      To start, choose a metric and then choose tags and properties in the From
                      box.
                    </Box>
                    <Box color="text-body-secondary">Read more about Explorer</Box>
                  </SpaceBetween>
                </Container>
              ) : (
                <div className="explorer-charts">
                  {charts.metrics.map((metric) => (
                    <Container
                      key={metric}
                      header={
                        <Header variant="h2">
                          {charts.group} - {metric}
                        </Header>
                      }
                    >
                      <SpaceBetween size="xs">
                        <Box textAlign="center" color="text-body-secondary">
                          No data available.
                        </Box>
                        <Box textAlign="center" color="text-body-secondary" fontSize="body-s">
                          Try adjusting the dashboard time range.
                        </Box>
                      </SpaceBetween>
                    </Container>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function CloudWatchStreams() {
  const { region } = useSession()
  const navigate = useNavigate()
  const [tab, setTab] = useState('streams')
  const create = () => navigate(`/cloudwatch/streams/create?region=${region}`)
  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Metric Streams' },
      ]}
    >
      <ContentLayout header={<Header variant="h1" description="Streams you have created.">Metric streams</Header>}>
        <SpaceBetween size="l">
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'streams',
                label: 'Metric streams',
                content: (
                  <SpaceBetween size="l">
                    <Alert type="info" header="Metric streams are not available in this emulator">
                      The emulator does not implement the CloudWatch metric stream operations
                      (ListMetricStreams, PutMetricStream and the rest), so no metric stream can
                      be created or read here.
                    </Alert>
                    <ConsoleTable
                      tableId="metric-streams"
                      items={[]}
                      itemNoun="metric streams"
                      preferencesTitle="Metric stream preferences"
                      filterPlaceholder="Find by name"
                      filterFunction={() => true}
                      header={
                        <Header
                          variant="h2"
                          counter="(0)"
                          description="Streams you have created"
                          actions={
                            <SpaceBetween direction="horizontal" size="xs">
                              <Button
                                iconName="refresh"
                                ariaLabel="Refresh metric streams"
                                onClick={() => {}}
                              />
                              <Button disabled>View details</Button>
                              <Button disabled>Stop</Button>
                              <Button disabled>Edit</Button>
                              <Button disabled>Delete</Button>
                              <Button variant="primary" onClick={create}>
                                Create metric stream
                              </Button>
                            </SpaceBetween>
                          }
                        >
                          Metric streams
                        </Header>
                      }
                      columnDefinitions={[
                        { id: 'name', header: 'Name', cell: () => '\u2014' },
                        { id: 'destination', header: 'Destination', cell: () => '\u2014' },
                        {
                          id: 'updated',
                          header: 'Last Updated Time (UTC)',
                          cell: () => '\u2014',
                        },
                        { id: 'status', header: 'Status', cell: () => '\u2014' },
                        { id: 'actions', header: 'Actions', cell: () => '\u2014', width: 100 },
                      ]}
                      empty={
                        <Box textAlign="center">
                          <SpaceBetween size="xs">
                            <Box variant="strong">No metric streams</Box>
                            <Box color="text-body-secondary">
                              You have not created any metric streams.
                            </Box>
                            <Box color="text-body-secondary">Read more about Metric Streams</Box>
                            <Button onClick={create}>Create metric stream</Button>
                          </SpaceBetween>
                        </Box>
                      }
                    />
                  </SpaceBetween>
                ),
              },
              {
                id: 'monitoring',
                label: 'Monitoring',
                content: (
                  <Alert type="info" header="Stream monitoring is not available in this emulator">
                    The emulator does not implement metric stream monitoring, so there is no
                    stream health to read here.
                  </Alert>
                ),
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function CreateMetricStream() {
  const { region } = useSession()
  const navigate = useNavigate()
  const [destination, setDestination] = useState('quick-s3')
  const [partner, setPartner] = useState(null)
  const [firehose, setFirehose] = useState(null)
  const [s3Mode, setS3Mode] = useState('new')
  const [s3Bucket, setS3Bucket] = useState(null)
  const [s3RoleMode, setS3RoleMode] = useState('default')
  const [firehoseRoleMode, setFirehoseRoleMode] = useState('default')
  const [existingRole, setExistingRole] = useState(null)
  const [outputFormat, setOutputFormat] = useState('json')
  const [metricsMode, setMetricsMode] = useState('all')
  const [metricsSelection, setMetricsSelection] = useState('exclude')
  const [recommended, setRecommended] = useState(RECOMMENDED_METRICS)
  const [statistic, setStatistic] = useState('')
  const [streamName, setStreamName] = useState('QuickFull-Hj6pF0')
  const [filter, setFilter] = useState('')

  const back = () => navigate(`/cloudwatch/streams?region=${region}`)
  const slug = streamName.trim().toLowerCase() || 'quickfull-hj6pf0'
  const roleOptions = []
  const destinationOptions = [
    {
      value: 'quick-s3',
      title: 'Quick S3 setup',
      description:
        'Stream your metrics to an S3 bucket with one click. By default, CloudWatch creates the resources for you and streams the metrics using the JSON format.',
    },
    {
      value: 'partner',
      title: 'Quick Amazon Web Services Partner setup',
      description:
        'Stream your metrics to an Amazon Web Services Partner with one click. CloudWatch creates all necessary resources for you and streams the metrics to the selected Amazon Web Services Partner destination.',
    },
    {
      value: 'firehose',
      title: 'Custom setup with Firehose',
      description:
        'Select an existing Amazon Data Firehose stream from the list, or set up a new Firehose stream to a destination of your choice. By default, CloudWatch streams these metrics using the OpenTelemetry format.',
    },
  ]

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Metric Streams', href: `/cloudwatch/streams?region=${region}` },
        { text: 'Create a metric stream' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Choose a destination, select the metrics to stream and name the stream."
          >
            Create a metric stream
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Alert type="info" header="Metric streams are not available in this emulator">
            The emulator does not implement PutMetricStream, ListMetricStreams or the rest, so
            this stream cannot be created.
          </Alert>
          <Container header={<Header variant="h2">Destination</Header>}>
            <SpaceBetween size="m">
              <RadioCards
                label="Destination"
                value={destination}
                onChange={setDestination}
                options={destinationOptions}
              />
              {destination === 'partner' && (
                <FormField
                  label="Select Amazon Web Services Partner destination"
                  description="Select the Amazon Web Services Partner you want to stream metrics to."
                >
                  <Select
                    selectedOption={partner}
                    options={[
                      'Datadog',
                      'Dynatrace',
                      'Elastic',
                      'Grafana Cloud',
                      'New Relic',
                      'Splunk Observability Cloud',
                      'Sumo Logic',
                    ].map((value) => ({ value, label: value }))}
                    placeholder="Choose the destination"
                    onChange={({ detail }) => setPartner(detail.selectedOption)}
                  />
                </FormField>
              )}
              {destination === 'firehose' && (
                <FormField
                  label="Select your Amazon Data Firehose stream"
                  description="Select the Amazon Data Firehose stream you would like to use to stream your metrics. Set up an Amazon Data Firehose stream"
                >
                  <Select
                    selectedOption={firehose}
                    options={[]}
                    placeholder="Choose your Amazon Data Firehose stream"
                    empty="Amazon Data Firehose streams could not be retrieved"
                    onChange={({ detail }) => setFirehose(detail.selectedOption)}
                  />
                </FormField>
              )}
            </SpaceBetween>
          </Container>

          {destination !== 'firehose' ? (
            <Container header={<Header variant="h2">Select existing resources - optional</Header>}>
              <SpaceBetween size="m">
                <Box color="text-body-secondary">
                  By default CloudWatch will create an S3 bucket for you and two IAM roles: one to
                  put artifacts in S3 and another one to write to Amazon Data Firehose.
                  Alternatively, you can select existing ones.
                </Box>
                <FormField label="S3 Bucket">
                  <RadioGroup
                    value={s3Mode}
                    onChange={({ detail }) => setS3Mode(detail.value)}
                    items={[
                      { value: 'new', label: 'Create and use a new S3 bucket' },
                      { value: 'existing', label: 'Use an existing S3 bucket' },
                    ]}
                  />
                </FormField>
                {s3Mode === 'existing' && (
                  <Select
                    selectedOption={s3Bucket}
                    options={[]}
                    placeholder="Select an S3 bucket from the list"
                    empty="S3 buckets could not be retrieved"
                    onChange={({ detail }) => setS3Bucket(detail.selectedOption)}
                  />
                )}
                <SpaceBetween size="xs">
                  <Box variant="strong">Service access to write to S3</Box>
                  <Box color="text-body-secondary" fontSize="body-s">
                    To access other AWS services and resources you need an IAM role. Choose a role
                    with the right permissions.
                  </Box>
                  <RadioGroup
                    value={s3RoleMode}
                    onChange={({ detail }) => setS3RoleMode(detail.value)}
                    items={[
                      { value: 'default', label: 'Create default role' },
                      { value: 'existing', label: 'Use another role' },
                    ]}
                  />
                  {s3RoleMode === 'existing' && (
                    <SpaceBetween direction="horizontal" size="xs">
                      <Select
                        selectedOption={existingRole}
                        options={roleOptions}
                        placeholder="Choose an existing role"
                        empty="No roles available"
                        onChange={({ detail }) => setExistingRole(detail.selectedOption)}
                      />
                      <Button iconName="refresh" ariaLabel="Refresh roles" onClick={() => {}} />
                      <Button>Create new role</Button>
                    </SpaceBetween>
                  )}
                  <Box color="text-body-secondary" fontSize="body-s">
                    A new role will be created with the necessary permissions.
                  </Box>
                </SpaceBetween>
                <SpaceBetween size="xs">
                  <Box variant="strong">Service access to write to Amazon Data Firehose</Box>
                  <Box color="text-body-secondary" fontSize="body-s">
                    To access other AWS services and resources you need an IAM role. Choose a role
                    with the right permissions.
                  </Box>
                  <RadioGroup
                    value={firehoseRoleMode}
                    onChange={({ detail }) => setFirehoseRoleMode(detail.value)}
                    items={[
                      { value: 'default', label: 'Create default role' },
                      { value: 'existing', label: 'Use another role' },
                    ]}
                  />
                  {firehoseRoleMode === 'existing' && (
                    <SpaceBetween direction="horizontal" size="xs">
                      <Select
                        selectedOption={existingRole}
                        options={roleOptions}
                        placeholder="Choose an existing role"
                        empty="No roles available"
                        onChange={({ detail }) => setExistingRole(detail.selectedOption)}
                      />
                      <Button iconName="refresh" ariaLabel="Refresh roles" onClick={() => {}} />
                      <Button>Create new role</Button>
                    </SpaceBetween>
                  )}
                  <Box color="text-body-secondary" fontSize="body-s">
                    A new role will be created with the necessary permissions.
                  </Box>
                </SpaceBetween>
              </SpaceBetween>
            </Container>
          ) : (
            <Container header={<Header variant="h2">Select existing service role - optional</Header>}>
              <Box color="text-body-secondary">
                By default CloudWatch will create an IAM role to write to Amazon Data Firehose.
                Alternatively, you can select an existing one.
              </Box>
            </Container>
          )}

          <Container header={<Header variant="h2">Change output format - optional</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary">
                By default CloudWatch will export your metrics using JSON format.
              </Box>
              <FormField label="Select output format">
                <RadioGroup
                  value={outputFormat}
                  onChange={({ detail }) => setOutputFormat(detail.value)}
                  items={[
                    {
                      value: 'json',
                      label: 'JSON',
                      description: 'JSON is an open standard human-readable text format.',
                    },
                    {
                      value: 'otel07',
                      label: 'OpenTelemetry 0.7',
                      description: 'OpenTelemetry is an open standard binary format.',
                    },
                    {
                      value: 'otel10',
                      label: 'OpenTelemetry 1.0',
                      description: 'OpenTelemetry is an open standard binary format.',
                    },
                  ]}
                />
              </FormField>
            </SpaceBetween>
          </Container>

          <Container header={<Header variant="h2">Metrics to be streamed</Header>}>
            <SpaceBetween size="m">
              <Box variant="strong">Select metrics you wish to stream</Box>
              <RadioCards
                label="Metric selection"
                value={metricsMode}
                onChange={setMetricsMode}
                options={[
                  {
                    value: 'all',
                    title: 'All metrics',
                    description:
                      'Stream 19 namespaces. All metrics will start streaming automatically.',
                  },
                  {
                    value: 'select',
                    title: 'Select metrics',
                    description:
                      'Select the metrics you want to stream. You can include or exclude specific namespaces and metrics.',
                  },
                ]}
              />
              {metricsMode === 'select' && (
                <SpaceBetween size="s">
                  <Box variant="strong">Select metrics - optional</Box>
                  <Box color="text-body-secondary" fontSize="body-s">
                    Select namespaces and metrics that you want to stream
                  </Box>
                  <RadioCards
                    label="Include or exclude"
                    value={metricsSelection}
                    onChange={setMetricsSelection}
                    options={[
                      {
                        value: 'exclude',
                        title: 'Exclude',
                        description: 'Stream all except your selection',
                      },
                      {
                        value: 'include',
                        title: 'Include',
                        description: 'Stream only selected metrics',
                      },
                    ]}
                  />
                  <SpaceBetween direction="horizontal" size="xs">
                    <Input
                      value={filter}
                      placeholder="Select namespace"
                      ariaLabel="Select namespace"
                      onChange={({ detail }) => setFilter(detail.value)}
                    />
                    <Input
                      value=""
                      placeholder="Select or type metrics"
                      ariaLabel="Select or type metrics"
                      disabled
                      onChange={() => {}}
                    />
                  </SpaceBetween>
                </SpaceBetween>
              )}
            </SpaceBetween>
          </Container>

          <Container header={<Header variant="h2">Add additional statistics - optional</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary">
                By default, metric streams include four statistics – Minimum, Maximum, Sample
                Count and Sum. You can add additional statistics for specific metrics for
                additional cost.
              </Box>
              <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                <Box variant="strong">Select metrics</Box>
                <Button onClick={() => setRecommended(RECOMMENDED_METRICS)}>
                  Add recommended metrics
                </Button>
              </SpaceBetween>
              <Box color="text-body-secondary" fontSize="body-s">
                Type in any namespace and metric combination, or choose Add recommended metrics to
                start.
              </Box>
              <SpaceBetween direction="horizontal" size="xs">
                <Input
                  value=""
                  placeholder="Select namespace"
                  ariaLabel="Statistic namespace"
                  onChange={() => {}}
                />
                <Input
                  value=""
                  placeholder="Select metric name"
                  ariaLabel="Statistic metric name"
                  onChange={() => {}}
                />
              </SpaceBetween>
              <SpaceBetween direction="horizontal" size="xs" wrap>
                {recommended.map((entry) => (
                  <span key={entry.name} className="log-analytics-chip">
                    <span>
                      {entry.name}
                      <span className="ms-chip__ns">{entry.namespace}</span>
                    </span>
                    <Button
                      variant="icon"
                      iconName="close"
                      ariaLabel={`Remove ${entry.name}`}
                      onClick={() =>
                        setRecommended((current) =>
                          current.filter((item) => item.name !== entry.name),
                        )
                      }
                    />
                  </span>
                ))}
              </SpaceBetween>
              <Box color="text-body-secondary" fontSize="body-s">
                Show more chosen options ({Math.max(0, 15 - recommended.length)})
              </Box>
              <FormField
                label="Select statistics"
                description="Select from a list or type in a value."
              >
                <Autosuggest
                  value={statistic}
                  options={STREAM_STATISTICS}
                  placeholder="Type in any statistic value"
                  ariaLabel="Statistic value"
                  onChange={({ detail }) => setStatistic(detail.value)}
                  filteringType="auto"
                  empty="No matching statistics"
                />
              </FormField>
              <Box color="text-body-secondary" fontSize="body-s">
                You can add up to 20 additional statistics.
              </Box>
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setStatistic('')}>Remove</Button>
                <Button>Add additional statistics</Button>
              </SpaceBetween>
            </SpaceBetween>
          </Container>

          <Container header={<Header variant="h2">Custom metric stream name</Header>}>
            <SpaceBetween size="m">
              <Box color="text-body-secondary">
                A unique name will be automatically generated for your stream. You can customize
                it if you wish.
              </Box>
              <FormField label="Metric stream name">
                <SpaceBetween direction="horizontal" size="xs">
                  <Input
                    value={streamName}
                    onChange={({ detail }) => setStreamName(detail.value)}
                  />
                  <Button onClick={() => setStreamName('QuickFull-Hj6pF0')}>Reset</Button>
                </SpaceBetween>
              </FormField>
              <Box color="text-body-secondary" fontSize="body-s">
                The stream name can include letters, numbers, and hyphens (-).
              </Box>
            </SpaceBetween>
          </Container>

          <Alert type="info" header="Resources will be added to your account">
            By clicking on &quot;Create metric stream&quot; button you give us permission to
            create the following resources in your account: S3 bucket: metricsstream-{slug}; S3
            write role: MetricStreams-FirehoseToS3; Firehose write role:
            MetricStreams-FirehosePutRecords; Firehose: MetricStreams-{streamName.trim() || slug}.
            We will add alphanumeric suffixes to the resources to make them unique.
          </Alert>

          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={back}>
                Cancel
              </Button>
              <Button variant="primary" disabled>
                Create metric stream
              </Button>
            </SpaceBetween>
          </Box>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
