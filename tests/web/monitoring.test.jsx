// The CloudWatch Metrics pages: metric explorer, alarms and dashboards.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const REGION = 'us-east-1'
const ARN = `arn:aws:cloudwatch:${REGION}:${ACCOUNT}:alarm:metric-alarm`

const answer = (body) => ({
  ok: true,
  status: 200,
  body: JSON.stringify(body),
  cli: '',
})

const refused = (message, status = 404) => ({
  ok: false,
  status,
  body: JSON.stringify({ message }),
  error: message,
})

const METRIC = {
  Namespace: 'Ops/Console',
  MetricName: 'Invocations',
  Dimensions: [{ Name: 'Env', Value: 'test' }],
}

const ALARM = {
  AlarmName: 'metric-alarm',
  AlarmArn: ARN,
  AlarmDescription: 'Watches invocations',
  Namespace: 'Ops/Console',
  MetricName: 'Invocations',
  Statistic: 'Average',
  Period: 60,
  EvaluationPeriods: 1,
  Threshold: 10,
  ComparisonOperator: 'GreaterThanThreshold',
  StateValue: 'OK',
  ActionsEnabled: true,
  Dimensions: [{ Name: 'Env', Value: 'test' }],
}

const COMPOSITE = {
  AlarmName: 'composite-alarm',
  AlarmArn: `arn:aws:cloudwatch:${REGION}:${ACCOUNT}:alarm:composite-alarm`,
  AlarmRule: 'ALARM("metric-alarm")',
  AlarmDescription: 'Combines the child',
  StateValue: 'OK',
  ActionsEnabled: true,
}

const DASHBOARD = {
  DashboardName: 'ops-dashboard',
  DashboardArn: `arn:aws:cloudwatch:${REGION}:${ACCOUNT}:dashboard/ops-dashboard`,
  DashboardBody: '{"widgets": []}',
  Size: 15,
  LastModified: 1796000000,
}

// One in-memory CloudWatch Metrics service behind /api/exec.
const monitoring = (posts, initial = {}) => {
  const state = {
    metrics: [{ ...METRIC }],
    alarms: { [ALARM.AlarmName]: { ...ALARM } },
    composites: { [COMPOSITE.AlarmName]: { ...COMPOSITE } },
    history: {
      [ALARM.AlarmName]: [
        {
          AlarmName: ALARM.AlarmName,
          Timestamp: 1796000000,
          HistoryItemType: 'StateUpdate',
          HistorySummary: 'Alarm updated from OK to ALARM',
        },
      ],
    },
    tags: { [ARN]: { team: 'platform' } },
    dashboards: initial.dashboards || { [DASHBOARD.DashboardName]: { ...DASHBOARD } },
  }

  return (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const params = sent.params || {}
    switch (sent.operation) {
      case 'list-metrics': {
        const filtered = state.metrics.filter(
          (entry) =>
            (!params.Namespace || entry.Namespace === params.Namespace) &&
            (!params.MetricName || entry.MetricName === params.MetricName),
        )
        return answer({ Metrics: filtered })
      }
      case 'put-metric-data': {
        if (
          !state.metrics.some(
            (entry) =>
              entry.Namespace === params.Namespace && entry.MetricName === params.MetricName,
          )
        ) {
          state.metrics = [
            ...state.metrics,
            {
              Namespace: params.Namespace,
              MetricName: params.MetricName,
              Dimensions: params.Dimensions
                ? [{ Name: 'Env', Value: 'test' }]
                : [],
            },
          ]
        }
        return answer({})
      }
      case 'get-metric-statistics':
        return answer({
          Label: params.MetricName,
          Datapoints: [
            {
              Timestamp: 1796000000,
              Unit: 'Count',
              Sum: 12,
              Average: 6,
              SampleCount: 2,
              Minimum: 5,
              Maximum: 7,
            },
          ],
        })
      case 'get-metric-data': {
        const queries = JSON.parse(params.QueriesJson || '[]')
        const metric = queries[0]?.MetricStat?.Metric || {}
        return answer({
          MetricDataResults: [
            {
              Id: queries[0]?.Id || 'm1',
              Label: metric.MetricName || 'metric',
              StatusCode: 'Complete',
              Timestamps: [1796000000, 1796000060],
              Values: [3, 4],
            },
          ],
        })
      }
      case 'describe-alarms': {
        const types = (params.AlarmTypes || 'MetricAlarm')
          .split(',')
          .map((value) => value.trim())
        const prefix = params.AlarmNamePrefix || ''
        return answer({
          MetricAlarms: types.includes('MetricAlarm')
            ? Object.values(state.alarms).filter((entry) =>
                entry.AlarmName.startsWith(prefix),
              )
            : [],
          CompositeAlarms: types.includes('CompositeAlarm')
            ? Object.values(state.composites).filter((entry) =>
                entry.AlarmName.startsWith(prefix),
              )
            : [],
        })
      }
      case 'put-metric-alarm': {
        const name = params.AlarmName
        state.alarms = {
          ...state.alarms,
          [name]: {
            AlarmName: name,
            AlarmArn: `arn:aws:cloudwatch:${REGION}:${ACCOUNT}:alarm:${name}`,
            AlarmDescription: params.AlarmDescription || '',
            Namespace: params.Namespace,
            MetricName: params.MetricName,
            Statistic: params.Statistic,
            Period: Number(params.Period),
            EvaluationPeriods: Number(params.EvaluationPeriods),
            Threshold: Number(params.Threshold),
            ComparisonOperator: params.ComparisonOperator,
            StateValue: 'INSUFFICIENT_DATA',
            ActionsEnabled: params.ActionsEnabled !== 'false',
          },
        }
        return answer({})
      }
      case 'put-composite-alarm': {
        const name = params.AlarmName
        state.composites = {
          ...state.composites,
          [name]: {
            AlarmName: name,
            AlarmArn: `arn:aws:cloudwatch:${REGION}:${ACCOUNT}:alarm:${name}`,
            AlarmRule: params.AlarmRule,
            AlarmDescription: params.AlarmDescription || '',
            StateValue: 'INSUFFICIENT_DATA',
            ActionsEnabled: params.ActionsEnabled !== 'false',
          },
        }
        return answer({})
      }
      case 'describe-alarms-for-metric':
        return answer({
          MetricAlarms: Object.values(state.alarms).filter(
            (entry) =>
              entry.Namespace === params.Namespace && entry.MetricName === params.MetricName,
          ),
        })
      case 'describe-alarm-history':
        return answer({
          AlarmHistoryItems: state.history[params.AlarmName] || [],
        })
      case 'set-alarm-state': {
        const target = state.alarms[params.AlarmName] || state.composites[params.AlarmName]
        if (!target) return refused('Alarm not found')
        target.StateValue = params.StateValue
        state.history[params.AlarmName] = [
          ...(state.history[params.AlarmName] || []),
          {
            AlarmName: params.AlarmName,
            Timestamp: 1796000100,
            HistoryItemType: 'StateUpdate',
            HistorySummary: `Set to ${params.StateValue}: ${params.StateReason}`,
          },
        ]
        return answer({})
      }
      case 'enable-alarm-actions':
      case 'disable-alarm-actions': {
        const enabled = sent.operation === 'enable-alarm-actions'
        for (const name of String(params.AlarmNames || '').split(',')) {
          const target = state.alarms[name.trim()] || state.composites[name.trim()]
          if (target) target.ActionsEnabled = enabled
        }
        return answer({})
      }
      case 'delete-alarms': {
        for (const name of String(params.AlarmNames || '').split(',')) {
          delete state.alarms[name.trim()]
          delete state.composites[name.trim()]
        }
        return answer({})
      }
      case 'tag-resource': {
        state.tags[params.ResourceARN] = state.tags[params.ResourceARN] || {}
        for (const pair of String(params.Tags || '').split(',')) {
          const [key, ...rest] = pair.split('=')
          if (key.trim()) state.tags[params.ResourceARN][key.trim()] = rest.join('=').trim()
        }
        return answer({})
      }
      case 'untag-resource': {
        for (const key of String(params.TagKeys || '').split(',')) {
          delete (state.tags[params.ResourceARN] || {})[key.trim()]
        }
        return answer({})
      }
      case 'list-tags-for-resource': {
        const tags = state.tags[params.ResourceARN] || {}
        return answer({
          Tags: Object.entries(tags).map(([Key, Value]) => ({ Key, Value })),
        })
      }
      case 'list-dashboards': {
        const prefix = params.DashboardNamePrefix || ''
        return answer({
          DashboardEntries: Object.values(state.dashboards).filter((entry) =>
            entry.DashboardName.startsWith(prefix),
          ),
        })
      }
      case 'get-dashboard': {
        const found = state.dashboards[params.DashboardName]
        if (!found) return refused(`Dashboard ${params.DashboardName} does not exist`)
        return answer({
          DashboardName: found.DashboardName,
          DashboardArn: found.DashboardArn,
          DashboardBody: found.DashboardBody,
        })
      }
      case 'put-dashboard': {
        const name = params.DashboardName
        state.dashboards[name] = {
          DashboardName: name,
          DashboardArn: `arn:aws:cloudwatch:${REGION}:${ACCOUNT}:dashboard/${name}`,
          DashboardBody: params.DashboardBody,
          Size: String(params.DashboardBody || '').length,
          LastModified: 1796000100,
        }
        return answer({ DashboardValidationMessages: [] })
      }
      case 'delete-dashboards': {
        for (const name of String(params.DashboardNames || '').split(',')) {
          delete state.dashboards[name.trim()]
        }
        return answer({})
      }
      default:
        return answer({})
    }
  }
}

const install = (posts, initial) => installFetch({ '/api/exec': monitoring(posts, initial) })

const rowOf = (text) => screen.findByText(text).then((node) => node.closest('tr'))

describe('the CloudWatch Metrics console', () => {
  it('lists metrics, reads statistics and metric data, and finds alarms for a metric', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/monitoring/home?region=us-east-1'])

    const metric = await screen.findByRole('button', { name: 'Invocations' })
    expect(screen.getByText('Ops/Console')).toBeTruthy()
    expect(screen.getByText('Env=test')).toBeTruthy()
    fireEvent.click(metric)

    await userEvent.click(screen.getByRole('button', { name: 'Get metric statistics' }))
    expect(await screen.findByText('12')).toBeTruthy()
    expect(posts.find((post) => post.operation === 'get-metric-statistics').params).toMatchObject({
      Namespace: 'Ops/Console',
      MetricName: 'Invocations',
      Statistics: 'Average',
    })

    await userEvent.click(screen.getByRole('button', { name: 'Get metric data' }))
    expect(await screen.findByText('4')).toBeTruthy()
    const dataCall = posts.find((post) => post.operation === 'get-metric-data')
    expect(JSON.parse(dataCall.params.QueriesJson)[0].MetricStat.Metric).toMatchObject({
      Namespace: 'Ops/Console',
      MetricName: 'Invocations',
    })

    await userEvent.click(screen.getByRole('button', { name: 'Alarms for metric' }))
    expect(await screen.findByText('metric-alarm')).toBeTruthy()
    expect(posts.some((post) => post.operation === 'describe-alarms-for-metric')).toBe(true)
  })

  it('filters metrics and publishes a new datum from the modal', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/home?region=us-east-1'])
    await screen.findByRole('button', { name: 'Invocations' })

    const filter = screen.getAllByLabelText('Namespace')[0]
    await user.clear(filter)
    await user.type(filter, 'Ops/Console')
    await user.click(screen.getByRole('button', { name: 'List metrics' }))
    await waitFor(() =>
      expect(
        posts.filter((post) => post.operation === 'list-metrics').at(-1).params,
      ).toEqual({ Namespace: 'Ops/Console' }),
    )

    await user.click(screen.getByRole('button', { name: 'Publish metric' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish metric' })
    const namespaceField = within(dialog).getByLabelText('Namespace')
    await user.clear(namespaceField)
    await user.type(namespaceField, 'Ops/Console')
    await user.type(within(dialog).getByLabelText('Metric name'), 'Latency')
    fireEvent.change(within(dialog).getByLabelText('Value'), { target: { value: '42' } })
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))

    await waitFor(() => {
      const saved = posts.find((post) => post.operation === 'put-metric-data')
      expect(saved?.params).toMatchObject({
        Namespace: 'Ops/Console',
        MetricName: 'Latency',
        Value: '42',
      })
    })
    expect(await screen.findByText(/Published Latency to Ops\/Console/)).toBeTruthy()
  })

  it('lists metric alarms and creates one', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/alarms?region=us-east-1'])

    const row = await rowOf('metric-alarm')
    expect(within(row).getByText('OK')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Create alarm' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create alarm' })
    await user.type(within(dialog).getByLabelText('Alarm name'), 'new-alarm')
    await user.type(within(dialog).getByLabelText('Namespace'), 'Ops/Console')
    await user.type(within(dialog).getByLabelText('Metric name'), 'Invocations')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-metric-alarm')).toBe(true),
    )
    expect(await screen.findByText('new-alarm')).toBeTruthy()
  })

  it('disables and enables alarm actions', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/alarms?region=us-east-1'])

    let row = await rowOf('metric-alarm')
    await user.click(within(row).getByRole('button', { name: 'Disable actions' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'disable-alarm-actions')).toBe(true),
    )
    expect(await screen.findByText('Disabled')).toBeTruthy()
    row = await rowOf('metric-alarm')
    await user.click(within(row).getByRole('button', { name: 'Enable actions' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'enable-alarm-actions')).toBe(true),
    )
    await waitFor(() => expect(screen.queryByText('Disabled')).toBeNull())
  })

  it('sets an alarm state from its row', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/alarms?region=us-east-1'])

    const row = await rowOf('metric-alarm')
    await user.click(within(row).getByRole('button', { name: 'Set state' }))
    const stateDialog = await screen.findByRole('dialog', { name: /Set alarm state/ })
    await user.click(within(stateDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const saved = posts.find((post) => post.operation === 'set-alarm-state')
      expect(saved?.params).toMatchObject({
        AlarmName: 'metric-alarm',
        StateValue: 'OK',
        StateReason: 'Set from the console',
      })
    })
  })

  it('deletes an alarm after confirmation', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/alarms?region=us-east-1'])

    const row = await rowOf('metric-alarm')
    await user.click(within(row).getByRole('button', { name: 'Delete' }))
    const confirm = await screen.findByRole('dialog', { name: 'Delete the alarm' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-alarms')).toBe(true),
    )
    await waitFor(() => expect(screen.queryByText('metric-alarm')).toBeNull())
  })

  it('reads alarm history and manages tags', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/alarms?region=us-east-1'])

    const row = await rowOf('metric-alarm')
    await user.click(within(row).getByRole('button', { name: 'History' }))
    const historyDialog = await screen.findByRole('dialog', { name: /Alarm history/ })
    expect(within(historyDialog).getByText('Alarm updated from OK to ALARM')).toBeTruthy()

    await user.click(within(historyDialog).getByRole('button', { name: 'Close' }))
    await user.click(within(row).getByRole('button', { name: 'Tags' }))
    const tagsDialog = await screen.findByRole('dialog', { name: /Alarm tags/ })
    expect(await within(tagsDialog).findByText('platform')).toBeTruthy()
    await user.type(within(tagsDialog).getByLabelText('Tag key'), 'env')
    await user.type(within(tagsDialog).getByLabelText('Tag value'), 'lab')
    await user.click(within(tagsDialog).getByRole('button', { name: 'Add tag' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'tag-resource')).toBe(true),
    )
    expect(await within(tagsDialog).findByText('env')).toBeTruthy()

    const removeButtons = within(tagsDialog).getAllByRole('button', { name: 'Remove' })
    await user.click(removeButtons[0])
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'untag-resource')).toBe(true),
    )
    expect(posts.some((post) => post.operation === 'list-tags-for-resource')).toBe(true)
  })

  it('lists composite alarms and creates one', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/alarms?region=us-east-1'])

    await user.click(await screen.findByRole('tab', { name: 'Composite alarms' }))
    expect(await screen.findByText('composite-alarm')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create composite alarm' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create composite alarm' })
    await user.type(within(dialog).getByLabelText('Alarm name'), 'combined')
    await user.type(within(dialog).getByLabelText('Alarm rule'), 'ALARM("metric-alarm")')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      const saved = posts.find((post) => post.operation === 'put-composite-alarm')
      expect(saved?.params).toMatchObject({
        AlarmName: 'combined',
        AlarmRule: 'ALARM("metric-alarm")',
      })
    })
    expect(await screen.findByText('combined')).toBeTruthy()
  })

  it('lists, views, creates, edits, searches and deletes dashboards', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/dashboards?region=us-east-1'])

    expect(await screen.findByText('ops-dashboard')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'ops-dashboard' }))
    const viewDialog = await screen.findByRole('dialog', { name: /Dashboard: ops-dashboard/ })
    expect(within(viewDialog).getByText('{"widgets": []}')).toBeTruthy()
    expect(posts.some((post) => post.operation === 'get-dashboard')).toBe(true)
    await user.click(within(viewDialog).getByRole('button', { name: 'Close' }))

    const row = await rowOf('ops-dashboard')
    await user.click(within(row).getByRole('button', { name: 'Edit' }))
    const editDialog = await screen.findByRole('dialog', { name: /Edit dashboard/ })
    fireEvent.change(within(editDialog).getByLabelText('Dashboard body (JSON)'), {
      target: { value: '{"widgets": [{"type": "metric"}]}' },
    })
    await user.click(within(editDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const saved = posts.find((post) => post.operation === 'put-dashboard')
      expect(saved?.params).toMatchObject({
        DashboardName: 'ops-dashboard',
        DashboardBody: '{"widgets": [{"type": "metric"}]}',
      })
    })

    await user.click(screen.getByRole('button', { name: 'Create dashboard' }))
    const createDialog = await screen.findByRole('dialog', { name: 'Create dashboard' })
    await user.type(within(createDialog).getByLabelText('Dashboard name'), 'second-dashboard')
    await user.click(within(createDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts.filter((post) => post.operation === 'put-dashboard').at(-1).params,
      ).toMatchObject({ DashboardName: 'second-dashboard' }),
    )
    expect(await screen.findByText('second-dashboard')).toBeTruthy()

    const search = screen.getByPlaceholderText('Dashboard name prefix')
    await user.type(search, 'ops-')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() =>
      expect(
        posts.filter((post) => post.operation === 'list-dashboards').at(-1).params,
      ).toEqual({ DashboardNamePrefix: 'ops-' }),
    )

    const deleteRow = await rowOf('ops-dashboard')
    await user.click(within(deleteRow).getByRole('button', { name: 'Delete' }))
    const confirm = await screen.findByRole('dialog', { name: 'Delete the dashboard' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-dashboards')).toBe(true),
    )
    await waitFor(() => expect(screen.queryByText('ops-dashboard')).toBeNull())
  })

  it('renders a dashboard body as widgets and charts', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/dashboards?region=us-east-1'])
    await screen.findByText('ops-dashboard')
    const row = await rowOf('ops-dashboard')
    await user.click(within(row).getByRole('button', { name: 'Edit' }))
    const editDialog = await screen.findByRole('dialog', { name: /Edit dashboard/ })
    const widget = {
      widgets: [
        {
          type: 'metric',
          properties: {
            title: 'Invocations widget',
            metrics: [['Ops/Console', 'Invocations', 'Env', 'test']],
          },
        },
      ],
    }
    fireEvent.change(within(editDialog).getByLabelText('Dashboard body (JSON)'), {
      target: { value: JSON.stringify(widget) },
    })
    await user.click(within(editDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-dashboard')).toBe(true))
    const updated = await rowOf('ops-dashboard')
    await user.click(within(updated).getByRole('button', { name: 'View' }))
    const dialog = await screen.findByRole('dialog', { name: /Dashboard: ops-dashboard/ })
    expect(await within(dialog).findByText('Invocations widget')).toBeTruthy()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-metric-data')).toBe(true),
    )
    expect(await within(dialog).findByRole('img', { name: 'Invocations widget' })).toBeTruthy()
  })
})

describe('CloudWatch dashboard chart views', () => {
  it('renders line, bar, pie, single value, gauge, table and text widgets', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/monitoring/dashboards?region=us-east-1'])
    await screen.findByText('ops-dashboard')
    const row = await rowOf('ops-dashboard')
    await user.click(within(row).getByRole('button', { name: 'Edit' }))
    const editDialog = await screen.findByRole('dialog', { name: /Edit dashboard/ })
    const metrics = [['Ops/Console', 'Invocations', 'Env', 'test']]
    const body = {
      widgets: [
        { type: 'metric', properties: { title: 'Line widget', metrics } },
        { type: 'metric', properties: { title: 'Bar widget', view: 'bar', metrics } },
        { type: 'metric', properties: { title: 'Pie widget', view: 'pie', metrics } },
        { type: 'metric', properties: { title: 'Single widget', view: 'singleValue', metrics } },
        { type: 'metric', properties: { title: 'Gauge widget', view: 'gauge', max: 10, metrics } },
        { type: 'metric', properties: { title: 'Table widget', view: 'table', metrics } },
        { type: 'text', properties: { title: 'Notes widget', markdown: 'Dashboard notes' } },
      ],
    }
    fireEvent.change(within(editDialog).getByLabelText('Dashboard body (JSON)'), {
      target: { value: JSON.stringify(body) },
    })
    await user.click(within(editDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-dashboard')).toBe(true))
    const updated = await rowOf('ops-dashboard')
    await user.click(within(updated).getByRole('button', { name: 'View' }))
    const dialog = await screen.findByRole('dialog', { name: /Dashboard: ops-dashboard/ })

    expect(await within(dialog).findByRole('img', { name: 'Line widget' })).toBeTruthy()
    expect(await within(dialog).findByRole('img', { name: 'Bar widget' })).toBeTruthy()
    expect(await within(dialog).findByRole('img', { name: 'Pie widget' })).toBeTruthy()
    expect(within(dialog).getAllByText('4').length).toBeGreaterThan(0)
    expect(await within(dialog).findByRole('img', { name: 'Gauge widget' })).toBeTruthy()
    expect(await within(dialog).findByRole('columnheader', { name: 'Latest' })).toBeTruthy()
    expect(await within(dialog).findByText('Dashboard notes')).toBeTruthy()
  })
})

describe('CloudWatch dashboard page', () => {
  it('opens a dashboard as a full page instead of a pop-up and edits it there', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudwatch/dashboards?region=us-east-1'])

    expect(await screen.findByRole('heading', { name: 'Dashboards', level: 1 })).toBeTruthy()
    await user.click(await screen.findByRole('button', { name: 'ops-dashboard' }))
    expect(await screen.findByRole('heading', { name: 'ops-dashboard', level: 1 })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: /Dashboard: ops-dashboard/ })).toBeNull()
    expect(posts.some((post) => post.operation === 'get-dashboard')).toBe(true)
    for (const label of ['1h', '3h', '12h', '1d', '3d', '1w']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
    expect(screen.getByRole('button', { name: 'Add widget' }).disabled).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Edit dashboard' }))
    const editDialog = await screen.findByRole('dialog', { name: /Edit dashboard: ops-dashboard/ })
    const body = {
      widgets: [
        { type: 'text', width: 24, properties: { title: 'Notes', markdown: 'Full page notes' } },
        { type: 'metric', width: 12, properties: { title: 'Metric widget', metrics: [['Ops/Console', 'Invocations', 'Env', 'test']] } },
      ],
    }
    fireEvent.change(within(editDialog).getByLabelText('Dashboard body (JSON)'), {
      target: { value: JSON.stringify(body) },
    })
    await user.click(within(editDialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Full page notes')).toBeTruthy()
    expect(await screen.findByRole('img', { name: 'Metric widget' })).toBeTruthy()
  })
})

describe('CloudWatch dashboard widget editor', () => {
  const seeded = (widgets) => ({
    dashboards: {
      [DASHBOARD.DashboardName]: {
        ...DASHBOARD,
        DashboardBody: JSON.stringify({ widgets }),
      },
    },
  })
  const metricWidget = {
    type: 'metric',
    width: 12,
    height: 6,
    properties: {
      title: 'Invocations widget',
      view: 'timeSeries',
      metrics: [['Ops/Console', 'Invocations', 'Env', 'test', { stat: 'Average', period: 60 }]],
    },
  }
  const putBodies = (posts) =>
    posts.filter((post) => post.operation === 'put-dashboard').map((post) => post.params.DashboardBody)

  it('adds a metric widget through the visual editor', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudwatch/dashboards/ops-dashboard?region=us-east-1'])

    await screen.findByRole('heading', { name: 'ops-dashboard', level: 1 })
    await user.click(screen.getByRole('button', { name: 'Add widget' }))
    const dialog = await screen.findByRole('dialog', { name: /Add a widget to ops-dashboard/ })
    fireEvent.change(within(dialog).getByLabelText('Widget title'), {
      target: { value: 'Invocations widget' },
    })
    fireEvent.change(within(dialog).getByLabelText('Metric namespace'), {
      target: { value: 'Ops/Console' },
    })
    fireEvent.change(within(dialog).getByLabelText('Metric name'), {
      target: { value: 'Invocations' },
    })
    fireEvent.change(within(dialog).getByLabelText('Dimensions'), {
      target: { value: 'Env=test' },
    })
    fireEvent.change(within(dialog).getByLabelText('Label'), { target: { value: 'calls' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save widget' }))

    await waitFor(() => expect(putBodies(posts)).toHaveLength(1))
    expect(JSON.parse(putBodies(posts)[0])).toEqual({
      widgets: [
        {
          type: 'metric',
          width: 12,
          height: 6,
          properties: {
            title: 'Invocations widget',
            view: 'timeSeries',
            metrics: [
              ['Ops/Console', 'Invocations', 'Env', 'test', { stat: 'Average', period: 60, label: 'calls' }],
            ],
          },
        },
      ],
    })
  })

  it('adds a text widget, then edits and removes widgets from the widget list', async () => {
    const posts = []
    install(posts, seeded([metricWidget]))
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudwatch/dashboards/ops-dashboard?region=us-east-1'])

    await screen.findByRole('heading', { name: 'ops-dashboard', level: 1 })
    await user.click(screen.getByRole('button', { name: 'Edit dashboard' }))
    const dialog = await screen.findByRole('dialog', { name: /Edit dashboard: ops-dashboard/ })

    await user.click(within(dialog).getByRole('button', { name: 'Add widget' }))
    await user.click(within(dialog).getByRole('button', { name: /^Widget type/ }))
    await user.click(await screen.findByRole('option', { name: 'Text' }))
    fireEvent.change(within(dialog).getByLabelText('Widget title'), {
      target: { value: 'Notes widget' },
    })
    fireEvent.change(within(dialog).getByLabelText('Widget text'), {
      target: { value: 'Read this first' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Save widget' }))
    expect(within(dialog).getByText('Notes widget')).toBeTruthy()

    await user.click(within(dialog).getAllByRole('button', { name: 'Edit widget' })[0])
    fireEvent.change(within(dialog).getByLabelText('Widget title'), {
      target: { value: 'Renamed widget' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Save widget' }))
    expect(within(dialog).getByText('Renamed widget')).toBeTruthy()

    await user.click(within(dialog).getAllByRole('button', { name: 'Remove widget' })[0])
    expect(within(dialog).queryByText('Renamed widget')).toBeNull()

    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(putBodies(posts)).toHaveLength(1))
    const saved = JSON.parse(putBodies(posts)[0]).widgets
    expect(saved).toHaveLength(1)
    expect(saved[0].type).toBe('text')
    expect(saved[0].properties).toMatchObject({ title: 'Notes widget', markdown: 'Read this first' })
  })

  it('queries a custom time range instead of a preset window', async () => {
    const posts = []
    install(posts, seeded([metricWidget]))
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudwatch/dashboards/ops-dashboard?region=us-east-1'])

    await waitFor(() => expect(posts.some((post) => post.operation === 'get-metric-data')).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Custom' }))
    const dialog = await screen.findByRole('dialog', { name: 'Custom time range' })
    fireEvent.change(within(dialog).getByLabelText('Start'), {
      target: { value: '2026-12-01T00:00:00Z' },
    })
    fireEvent.change(within(dialog).getByLabelText('End'), {
      target: { value: '2026-12-01T01:00:00Z' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }))

    await waitFor(() => {
      const last = posts.filter((post) => post.operation === 'get-metric-data').at(-1)
      expect(last.params.StartTime).toBe('1796083200')
      expect(last.params.EndTime).toBe('1796086800')
    })
    expect(screen.getByRole('button', { name: 'Custom' })).toBeTruthy()
  })

  it('re-queries the widgets on refresh and schedules the auto-refresh interval', async () => {
    const posts = []
    install(posts, seeded([metricWidget]))
    const interval = vi.spyOn(globalThis, 'setInterval')
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudwatch/dashboards/ops-dashboard?region=us-east-1'])

    expect(await screen.findByRole('button', { name: 'Auto-refresh: Off' })).toBeTruthy()
    await waitFor(() => expect(posts.some((post) => post.operation === 'get-metric-data')).toBe(true))
    const queries = () => posts.filter((post) => post.operation === 'get-metric-data').length
    const before = queries()
    await user.click(screen.getByRole('button', { name: 'Refresh dashboard' }))
    await waitFor(() => expect(queries()).toBeGreaterThan(before))

    await user.click(screen.getByRole('button', { name: 'Auto-refresh: Off' }))
    await user.click(await screen.findByRole('menuitem', { name: '10s' }))
    expect(await screen.findByRole('button', { name: 'Auto-refresh: 10s' })).toBeTruthy()
    await waitFor(() => expect(interval).toHaveBeenCalledWith(expect.any(Function), 10000))
    interval.mockRestore()
  })
})
