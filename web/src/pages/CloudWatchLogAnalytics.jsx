// CloudWatch Log Analytics: the unified log query console (Logs Insights, Live Tail and
// Contributor Insights in one view). Queries run through the emulator's Logs Insights
// operations; the newer playground, saved queries and schedule features say they are not
// available here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Textarea from '@cloudscape-design/components/textarea'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { bytes, payloadOf, reply, run } from './Logs'
import './cloudwatch-logs.css'

const ANALYTICS_WINDOWS = [
  { value: '5', label: '5m' },
  { value: '30', label: '30m' },
  { value: '60', label: '1h' },
  { value: '180', label: '3h' },
  { value: '720', label: '12h' },
  { value: '1440', label: '1d' },
  { value: '10080', label: '1w' },
]

const DEFAULT_QUERY = 'fields @timestamp, @message | sort @timestamp desc | limit 20'

const TRY_QUERIES = [
  {
    label: '25 most recently added log events',
    query: 'fields @timestamp, @message | sort @timestamp desc | limit 25',
  },
  {
    label: 'List of log events that are not exceptions',
    query: 'fields @message | filter @message like /INFO/ | limit 20',
  },
  {
    label: 'Format structured log lines with line_format',
    query: 'fields @message, @timestamp | sort @timestamp desc | limit 20',
  },
  {
    label: 'Find the least-frequent values of a field with rare',
    query: 'fields @message | limit 20',
  },
]

const INCLUDED = [
  { name: 'Playground', action: 'Launch' },
  { name: 'Saved queries', action: 'Start tutorial' },
  { name: 'Top N (Contributor Insights)', action: 'Start tutorial' },
  { name: 'Query history' },
  { name: 'Multi-tab Workflow' },
  { name: 'Live Tail' },
]

function rowsOf(payload) {
  return (payload.results || []).map((row) =>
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
  return [
    ...order.filter((key) => keys.includes(key)),
    ...keys.filter((key) => !order.includes(key)),
  ]
}

function epochOf(text, fallback) {
  const value = String(text || '').trim()
  if (!value) return fallback
  if (/^\d+$/.test(value)) return Number(value)
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? fallback : parsed
}

export default function CloudWatchLogAnalytics() {
  const { account, region } = useSession()
  const navigate = useNavigate()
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
  const [flash, addFlash] = useFlashLocal()
  const [showWelcome, setShowWelcome] = useState(true)
  const [groups, setGroups] = useState([])
  const [selected, setSelected] = useState([])
  const [groupChoice, setGroupChoice] = useState(null)
  const [tabs, setTabs] = useState([{ id: 1, query: DEFAULT_QUERY }])
  const [activeId, setActiveId] = useState(1)
  const [windowMinutes, setWindowMinutes] = useState('60')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [customDraft, setCustomDraft] = useState({ start: '', end: '' })
  const [customOpen, setCustomOpen] = useState(false)
  const [timezone, setTimezone] = useState('UTC')
  const [scopeFilter, setScopeFilter] = useState('')
  const [results, setResults] = useState([])
  const [statistics, setStatistics] = useState(null)
  const [queryId, setQueryId] = useState('')
  const [loadingGroups, setLoadingGroups] = useState(true)
  const [running, setRunning] = useState(false)
  const [live, setLive] = useState(false)
  const [error, setError] = useState('')
  const activeTab = tabs.find((tab) => tab.id === activeId) || tabs[0]

  const loadGroups = useCallback(async () => {
    if (!account) return
    setLoadingGroups(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'describe-log-groups',
        params: {},
      })
      const listed = payloadOf(answer).logGroups || []
      setGroups(listed)
      if (!prefilled.current && requested.length) {
        prefilled.current = true
        setSelected(
          listed
            .filter((group) => requested.includes(group.logGroupName))
            .map((group) => ({ value: group.logGroupName, label: group.logGroupName })),
        )
      }
    } finally {
      setLoadingGroups(false)
    }
  }, [account, region, requested])

  useEffect(() => {
    loadGroups()
  }, [loadGroups])

  const groupOptions = useMemo(
    () =>
      groups
        .map((group) => ({ value: group.logGroupName, label: group.logGroupName }))
        .filter((option) => !selected.some((item) => item.value === option.value)),
    [groups, selected],
  )

  const filteredGroups = useMemo(() => {
    const needle = scopeFilter.trim().toLowerCase()
    if (!needle) return groupOptions
    return groupOptions.filter((option) => option.value.toLowerCase().includes(needle))
  }, [groupOptions, scopeFilter])

  const setActiveQuery = (query) =>
    setTabs((current) =>
      current.map((tab) => (tab.id === activeId ? { ...tab, query } : tab)),
    )

  const addTab = () => {
    const id = Math.max(...tabs.map((tab) => tab.id)) + 1
    setTabs([...tabs, { id, query: DEFAULT_QUERY }])
    setActiveId(id)
  }

  const runQuery = useCallback(async () => {
    if (!selected.length) {
      setError('Choose at least one log group to query.')
      return
    }
    if (!activeTab.query.trim()) {
      setError('Enter a query.')
      return
    }
    setError('')
    setRunning(true)
    try {
      const end = Math.floor(Date.now() / 1000) + 1
      const start =
        windowMinutes === 'custom'
          ? Math.floor(
              epochOf(customStart, Date.now() / 1000 - Number(ANALYTICS_WINDOWS[2].value) * 60) /
                1000,
            )
          : end - Number(windowMinutes) * 60
      const queryEnd =
        windowMinutes === 'custom'
          ? Math.floor(epochOf(customEnd, Date.now()) / 1000)
          : end
      const started = await run({
        account,
        region,
        service: 'logs',
        operation: 'start-query',
        params: {
          logGroupNames: selected.map((option) => option.value).join(','),
          queryString: activeTab.query,
          startTime: String(start),
          endTime: String(queryEnd),
        },
      })
      const problem = reply(started, 'start the query')
      if (problem) {
        setError(problem)
        return
      }
      const startedBody = payloadOf(started)
      setQueryId(startedBody.queryId || '')
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'get-query-results',
        params: { queryId: startedBody.queryId },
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
  }, [
    account,
    region,
    selected,
    activeTab,
    windowMinutes,
    customStart,
    customEnd,
    addFlash,
  ])

  useEffect(() => {
    if (!live) return undefined
    const timer = setInterval(() => {
      runQuery()
    }, 3000)
    return () => clearInterval(timer)
  }, [live, runQuery])

  const stopQuery = async () => {
    if (!queryId) return
    setRunning(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'logs',
        operation: 'stop-query',
        params: { queryId },
      })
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

  const notAvailable = () =>
    addFlash('info', 'This Log Analytics feature is not available in this emulator.')

  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Log Analytics' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Queries, Live Tail and Contributor Insights in one console."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh log groups" onClick={loadGroups} />
              </SpaceBetween>
            }
          >
            Log Analytics
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {showWelcome && (
            <Alert
              type="info"
              header="Welcome to the new Log Analytics experience."
              action={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button onClick={() => setShowWelcome(false)}>OK</Button>
                  <Button onClick={notAvailable}>Open playground</Button>
                  <Button
                    onClick={() => navigate(`/cloudwatch/logs-insights?region=${region}`)}
                  >
                    Opt out (Logs Insights)
                  </Button>
                </SpaceBetween>
              }
            >
              Log Analytics combines Logs Insights, Live Tail, and Contributor Insights in a
              unified experience. Clicking OK sets Log Analytics as your default going forward.
            </Alert>
          )}

          <SpaceBetween direction="horizontal" size="xs">
            {tabs.map((tab, index) => (
              <Button
                key={tab.id}
                variant={tab.id === activeId ? 'primary' : 'normal'}
                ariaPressed={tab.id === activeId}
                onClick={() => setActiveId(tab.id)}
              >
                Query {index + 1}
              </Button>
            ))}
            <Button onClick={addTab}>+ Query</Button>
            <Button disabled>
              + Top N
            </Button>
          </SpaceBetween>

          <SpaceBetween direction="horizontal" size="xs">
            <Input
              value=""
              disabled
              placeholder="Ask AI to write a query..."
              ariaLabel="Ask AI to write a query"
              onChange={() => {}}
            />
            <Button onClick={notAvailable}>Saved queries</Button>
            <ButtonDropdown
              items={[{ id: 'schedules', text: 'Schedules and alarms', disabled: true }]}
              onItemClick={() => {}}
            >
              Schedules and alarms
            </ButtonDropdown>
            <Button onClick={notAvailable}>Query History</Button>
          </SpaceBetween>

          <div className="log-analytics-scope">
            <Box variant="aws-label">Query scope</Box>
            <SpaceBetween direction="horizontal" size="xs">
              <Input
                value={scopeFilter}
                placeholder="Search to add a filter..."
                ariaLabel="Filter log groups"
                onChange={({ detail }) => setScopeFilter(detail.value)}
              />
              {ANALYTICS_WINDOWS.map((window) => (
                <Button
                  key={window.value}
                  variant={windowMinutes === window.value ? 'primary' : 'normal'}
                  ariaPressed={windowMinutes === window.value}
                  onClick={() => setWindowMinutes(window.value)}
                >
                  {window.label}
                </Button>
              ))}
              <Button
                variant={windowMinutes === 'custom' ? 'primary' : 'normal'}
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
            </SpaceBetween>
            <SpaceBetween direction="horizontal" size="xs" alignItems="center">
              <Select
                selectedOption={groupChoice}
                options={filteredGroups}
                loadingText="Reading log groups"
                statusType={loadingGroups ? 'loading' : undefined}
                placeholder="Log group"
                filteringType="auto"
                onChange={({ detail }) => setGroupChoice(detail.selectedOption)}
              />
              <Button
                disabled={!groupChoice?.value}
                onClick={() => {
                  if (!groupChoice?.value) return
                  setSelected([...selected, groupChoice])
                  setGroupChoice(null)
                }}
              >
                Add
              </Button>
            </SpaceBetween>
            {selected.length > 0 && (
              <SpaceBetween direction="horizontal" size="xs">
                {selected.map((item) => (
                  <span key={item.value} className="log-analytics-chip">
                    {item.value}
                    <Button
                      variant="icon"
                      iconName="close"
                      ariaLabel={`Remove ${item.value}`}
                      onClick={() =>
                        setSelected(selected.filter((entry) => entry.value !== item.value))
                      }
                    />
                  </span>
                ))}
              </SpaceBetween>
            )}
          </div>

          <SpaceBetween size="xs">
            <FormField label="Query">
              <Textarea
                rows={6}
                value={activeTab.query}
                onChange={({ detail }) => setActiveQuery(detail.value)}
              />
            </FormField>
            <SpaceBetween direction="horizontal" size="xs" alignItems="center">
              <Button disabled>Add stats to visualize</Button>
              <Button disabled>Analyze patterns</Button>
              <Box color="text-body-secondary" fontSize="body-s">
                Estimated bytes scanned: click to estimate
              </Box>
              <Button
                variant={live ? 'primary' : 'normal'}
                ariaPressed={live}
                onClick={() => setLive((on) => !on)}
              >
                Live tail
              </Button>
              {running && (
                <Button disabled={!queryId} onClick={stopQuery}>
                  Stop
                </Button>
              )}
              <Button variant="primary" loading={running} onClick={runQuery}>
                Run
              </Button>
            </SpaceBetween>
          </SpaceBetween>

          {error && (
            <Alert type="error" header="Could not run the query">
              {error}
            </Alert>
          )}

          <SpaceBetween direction="horizontal" size="m">
            <Box variant="awsui-key-label">Discovered fields ({columns.length})</Box>
            <Box variant="awsui-key-label">Lookup tables</Box>
          </SpaceBetween>

          {results.length > 0 ? (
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
                trackBy={(item) =>
                  `${item['@timestamp'] || ''}-${item['@ptr'] || ''}-${item['@message'] || ''}`
                }
                columnDefinitions={columns.map((key) => ({
                  id: key,
                  header: key,
                  cell: (item) => item[key] ?? '',
                }))}
                empty={<Box textAlign="center">Run a query to read matching log events.</Box>}
              />
            </SpaceBetween>
          ) : (
            <SpaceBetween size="l">
              <Box textAlign="center">
                <Header variant="h2">Welcome to Log Analytics</Header>
                <Box color="text-body-secondary">
                  Bringing your CloudWatch log experiences together by combining Logs Insights,
                  Live Tail, and Contributor Insights into a unified console.
                </Box>
              </Box>
              <SpaceBetween size="s">
                <Box variant="strong">Try a query</Box>
                <div className="log-analytics-grid">
                  {TRY_QUERIES.map((item) => (
                    <Box key={item.label} padding="s">
                      <SpaceBetween size="xxs">
                        <Box variant="strong">{item.label}</Box>
                        <Box color="text-body-secondary" fontSize="body-s">
                          <span className="mono">{item.query}</span>
                        </Box>
                        <Button
                          variant="link"
                          onClick={() => setActiveQuery(item.query)}
                        >
                          Use this query
                        </Button>
                      </SpaceBetween>
                    </Box>
                  ))}
                </div>
              </SpaceBetween>
              <SpaceBetween size="s">
                <Box variant="strong">What&apos;s included</Box>
                <div className="log-analytics-grid">
                  {INCLUDED.map((item) => (
                    <Box key={item.name} padding="s">
                      <SpaceBetween size="xxs">
                        <Box variant="strong">{item.name}</Box>
                        <Button variant="link" onClick={notAvailable}>
                          {item.action || 'Open'}
                        </Button>
                      </SpaceBetween>
                    </Box>
                  ))}
                </div>
              </SpaceBetween>
            </SpaceBetween>
          )}
        </SpaceBetween>
      </ContentLayout>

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
                  setWindowMinutes('custom')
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
