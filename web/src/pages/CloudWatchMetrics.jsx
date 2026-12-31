// CloudWatch Metrics: the Classic metrics graph and browse page, Query Studio, Explorer and
// Streams placeholders. Metrics come from list-metrics and graph through get-metric-data.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
import SegmentedControl from '@cloudscape-design/components/segmented-control'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import Toggle from '@cloudscape-design/components/toggle'
import { api } from '../api'
import { MetricChart, dimensionText, payloadOf, reply } from '../components/Monitoring'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import './cloudwatch-logs.css'

const run = (payload) => api.exec(payload, { keepErrors: true })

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
            ]}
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
  const [showNote, setShowNote] = useState(false)

  const addQuery = (text = '') => {
    const id = `${Date.now()}-${queries.length}`
    setQueries((current) => [...current, { id, text, language: language.value }])
    setShowNote(true)
  }

  const controls = (
    <SpaceBetween direction="horizontal" size="xs">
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
      <Button iconName="refresh" ariaLabel="Refresh" onClick={() => {}} />
      <Button disabled>Actions</Button>
      <Button disabled>Browse</Button>
      <Button variant="primary" onClick={() => addQuery()}>
        Add query
      </Button>
    </SpaceBetween>
  )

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
            actions={controls}
          >
            CloudWatch Query Studio
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {showNote && (
            <Alert type="info" header="Query Studio is not available in this emulator">
              The emulator does not execute PromQL or SQL metric queries; the query builder and
              sample queries are shown for reference.
            </Alert>
          )}
          <Container>
            <SpaceBetween size="m">
              <SpaceBetween direction="horizontal" size="xs" alignItems="center" wrap>
                <Select
                  selectedOption={language}
                  options={[
                    { value: 'promql', label: 'PromQL' },
                    { value: 'sql', label: 'SQL' },
                  ]}
                  onChange={({ detail }) => setLanguage(detail.selectedOption)}
                />
                <Box variant="awsui-key-label">Metric</Box>
                <Input
                  value={metricField}
                  placeholder="Select metric name"
                  ariaLabel="Metric name"
                  onChange={({ detail }) => setMetricField(detail.value)}
                />
                <Box variant="awsui-key-label">Label</Box>
                <Input
                  value={labelName}
                  placeholder="Label name"
                  ariaLabel="Label name"
                  onChange={({ detail }) => setLabelName(detail.value)}
                />
                <Select
                  selectedOption={op}
                  options={['=', '!=', '=~', '!~'].map((value) => ({ value, label: value }))}
                  onChange={({ detail }) => setOp(detail.selectedOption)}
                />
                <Input
                  value={labelValue}
                  placeholder="Label value"
                  ariaLabel="Label value"
                  onChange={({ detail }) => setLabelValue(detail.value)}
                />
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
                  onClick={() => addFlash('info', 'Additional metric finders are not available here.')}
                />
              </SpaceBetween>
              <Box color="text-body-secondary" fontSize="body-s">
                Options Auto Step: 60
              </Box>
            </SpaceBetween>
          </Container>

          {queries.length === 0 ? (
            <SpaceBetween size="l">
              <Box textAlign="center" padding="xl">
                <SpaceBetween size="s">
                  <Header variant="h2">Run a query to visualize your metrics</Header>
                  <Box color="text-body-secondary">
                    Query OpenTelemetry and AWS metrics using PromQL, enriched with resource tags
                    and metadata.
                  </Box>
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      variant={sampleMode === 'promql' ? 'primary' : 'normal'}
                      onClick={() => setSampleMode('promql')}
                    >
                      PromQL
                    </Button>
                    <Button
                      variant={sampleMode === 'sql' ? 'primary' : 'normal'}
                      onClick={() => setSampleMode('sql')}
                    >
                      SQL
                    </Button>
                  </SpaceBetween>
                  <Box>
                    <Button disabled>Enable OTel enrichment</Button>
                  </Box>
                </SpaceBetween>
              </Box>
              <div className="log-analytics-grid">
                {STUDIO_SAMPLES.map((sample) => (
                  <Box key={sample.title} padding="s">
                    <SpaceBetween size="xs">
                      <Box variant="strong">{sample.title}</Box>
                      <Box color="text-body-secondary" fontSize="body-s">
                        <span className="mono">{sample.query}</span>
                      </Box>
                      <Button variant="link" onClick={() => addQuery(sample.query)}>
                        Apply
                      </Button>
                    </SpaceBetween>
                  </Box>
                ))}
              </div>
              <Box textAlign="center">
                <Button variant="link" disabled>
                  View more sample queries
                </Button>
              </Box>
            </SpaceBetween>
          ) : (
            <SpaceBetween size="m">
              {queries.map((query, index) => (
                <Container key={query.id} header={<Header variant="h2">Query {index + 1}</Header>}>
                  <SpaceBetween size="m">
                    <FormField label="Query">
                      <Textarea
                        rows={4}
                        value={query.text}
                        onChange={({ detail }) => {
                          const value = detail.value
                          setQueries((current) =>
                            current.map((entry) =>
                              entry.id === query.id ? { ...entry, text: value } : entry,
                            ),
                          )
                        }}
                      />
                    </FormField>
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
  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Metrics' },
        { text: 'Explorer' },
      ]}
    >
      <ContentLayout
        header={
          <Header variant="h1" description="Explore metrics across resources and services.">
            Explorer
          </Header>
        }
      >
        <Alert type="info" header="Explorer is not available in this emulator">
          The emulator does not implement the CloudWatch metric explorer operations, so there is
          no explorer data to read here.
        </Alert>
      </ContentLayout>
    </Shell>
  )
}

export function CloudWatchStreams() {
  const { region } = useSession()
  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Metrics' },
        { text: 'Streams' },
      ]}
    >
      <ContentLayout
        header={
          <Header variant="h1" description="Live metric streams across the account.">
            Streams
          </Header>
        }
      >
        <Alert type="info" header="Metric streams are not available in this emulator">
          The emulator does not implement CloudWatch metric streams, so there are no streams to
          read here.
        </Alert>
      </ContentLayout>
    </Shell>
  )
}
