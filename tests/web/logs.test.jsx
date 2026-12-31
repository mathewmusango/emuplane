// The CloudWatch Logs pages: the group list, a group's streams, and a stream read like tail.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const GROUP = {
  logGroupName: '/aws/lambda/metrics-writer',
  arn: 'arn:aws:logs:us-east-1:111111111111:log-group:/aws/lambda/metrics-writer:*',
  retentionInDays: 30,
  storedBytes: 2048,
  creationTime: 1796000000000,
  logGroupClass: 'STANDARD',
  deletionProtectionEnabled: false,
}

const SECOND = {
  ...GROUP,
  logGroupName: '/aws/lambda/metrics-reader',
  logGroupClass: 'INFREQUENT_ACCESS',
  deletionProtectionEnabled: true,
  retentionInDays: 7,
}

const STREAM = {
  logStreamName: '2026/12/01/[$LATEST]abc123',
  firstEventTimestamp: 1796000001000,
  lastEventTimestamp: 1796000003000,
  storedBytes: 256,
}

const EVENTS = [
  { timestamp: 1796000001000, message: 'ERROR boom' },
  { timestamp: 1796000002000, message: 'INFO fine' },
]

const GROUP_URL = `/cloudwatch/log-groups/${encodeURIComponent(GROUP.logGroupName)}?region=us-east-1`
const STREAM_URL = `/cloudwatch/log-groups/${encodeURIComponent(GROUP.logGroupName)}/streams/${encodeURIComponent(STREAM.logStreamName)}?region=us-east-1`

const answer = (body) => ({
  ok: true,
  status: 200,
  body: JSON.stringify(body),
  cli: '',
})

// One in-memory Logs behind /api/exec, so the page's own calls decide what it shows.
const logs = (posts, initial = [GROUP]) => {
  const state = {
    groups: initial.map((group) => ({ ...group })),
    streams: [{ ...STREAM }],
    metricFilters: [],
  }
  return (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const params = sent.params || {}
    switch (sent.operation) {
      case 'describe-log-groups':
        return answer({ logGroups: state.groups })
      case 'describe-log-streams':
        return answer({ logStreams: state.streams })
      case 'get-events':
        return answer({ events: EVENTS })
      case 'filter-events':
        return answer({
          events: EVENTS.filter((event) => event.message.includes(params.filterPattern || '')),
        })
      case 'put-retention':
        state.groups = state.groups.map((group) =>
          group.logGroupName === params.logGroupName
            ? { ...group, retentionInDays: Number(params.retentionInDays) }
            : group,
        )
        return answer({})
      case 'delete-retention':
        state.groups = state.groups.map((group) => {
          if (group.logGroupName !== params.logGroupName) return group
          const { retentionInDays, ...rest } = group
          return rest
        })
        return answer({})
      case 'delete-log-group':
        state.groups = state.groups.filter((group) => group.logGroupName !== params.logGroupName)
        return answer({})
      case 'create-log-group':
        state.groups = [
          ...state.groups,
          {
            ...GROUP,
            logGroupName: params.logGroupName,
            logGroupClass: params.logGroupClass || 'STANDARD',
            deletionProtectionEnabled: Boolean(params.deletionProtectionEnabled),
            ...(params.kmsKeyId ? { kmsKeyId: params.kmsKeyId } : {}),
            storedBytes: 0,
          },
        ]
        return answer({})
      case 'create-log-stream':
        state.streams = [
          ...state.streams,
          { logStreamName: params.logStreamName, storedBytes: 0, lastEventTimestamp: 1796000009000 },
        ]
        return answer({})
      case 'delete-log-stream':
        state.streams = state.streams.filter(
          (entry) => entry.logStreamName !== params.logStreamName,
        )
        return answer({})
      case 'describe-metric-filters':
        return answer({ metricFilters: state.metricFilters })
      case 'put-metric-filter':
        state.metricFilters = [
          ...state.metricFilters.filter((entry) => entry.filterName !== params.filterName),
          {
            filterName: params.filterName,
            filterPattern: params.filterPattern,
            metricTransformations: [
              {
                metricName: params.metricName,
                metricNamespace: params.metricNamespace,
                metricValue: params.metricValue,
                ...(params.defaultValue ? { defaultValue: params.defaultValue } : {}),
                ...(params.unit ? { unit: params.unit } : {}),
                ...(params.dimensions
                  ? {
                      dimensions: params.dimensions.split(',').map((part) => ({
                        key: part.split('=')[0],
                        value: part.split('=').slice(1).join('='),
                      })),
                    }
                  : {}),
              },
            ],
          },
        ]
        return answer({})
      case 'delete-metric-filter':
        state.metricFilters = state.metricFilters.filter(
          (entry) => entry.filterName !== params.filterName,
        )
        return answer({})
      default:
        return answer({})
    }
  }
}

describe('the CloudWatch Logs console', () => {
  it('lists the groups and opens one', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/logs/home?region=us-east-1'])

    const row = await screen.findByRole('button', { name: '/aws/lambda/metrics-writer' })
    expect(screen.getByText('30 days')).toBeTruthy()
    fireEvent.click(row)

    expect(await screen.findByText(STREAM.logStreamName)).toBeTruthy()
    expect(screen.getByText('Retention: 30 days')).toBeTruthy()
  })

  it('opens a stream from the group and reads its events like tail', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [GROUP_URL])

    const stream = await screen.findByRole('button', { name: STREAM.logStreamName })
    await userEvent.click(stream)

    expect(await screen.findByRole('heading', { name: 'Log events' })).toBeTruthy()
    expect(await screen.findByText('ERROR boom')).toBeTruthy()
    expect(screen.getByText('INFO fine')).toBeTruthy()
    expect(screen.getAllByText(STREAM.logStreamName).length).toBeGreaterThan(0)
    expect(
      screen.getByText(
        /arn:aws:logs:us-east-1:111111111111:log-group:\/aws\/lambda\/metrics-writer:log-stream:/,
      ),
    ).toBeTruthy()
    // The filter bar's time presets and display controls sit above the events table.
    for (const label of ['1m', '5m', '30m', '1h', '12h', 'Custom']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
    expect(screen.getByRole('button', { name: 'Start tailing' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create metric filter' })).toBeTruthy()
    expect(screen.getByText(/No older events at this moment/)).toBeTruthy()
    const read = posts.find((post) => post.operation === 'get-events')
    expect(read.params.logStreamName).toBe(STREAM.logStreamName)
    // The console reads all retained events by default so an old stream still shows its logs.
    expect(read.params.startTime).toBe('0')
  })

  it('filters the stream with a pattern', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [STREAM_URL])

    await screen.findByText('ERROR boom')
    await userEvent.type(screen.getByLabelText('Filter pattern'), 'ERROR')
    await userEvent.click(screen.getByRole('button', { name: 'Read events' }))

    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'filter-events' &&
            post.params.logStreamNames === STREAM.logStreamName,
        ),
      ).toBe(true),
    )
    expect(await screen.findByText('ERROR boom')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('INFO fine')).toBeNull())
  })

  it('sorts the stream newest or oldest first', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [STREAM_URL])
    const user = userEvent.setup()

    await screen.findByText('ERROR boom')
    const table = screen.getByRole('table')
    expect(table.textContent.indexOf('INFO fine')).toBeLessThan(table.textContent.indexOf('ERROR boom'))

    await user.click(screen.getByRole('button', { name: /^Order/ }))
    await user.click(await screen.findByRole('option', { name: 'Oldest first' }))

    await waitFor(() =>
      expect(table.textContent.indexOf('ERROR boom')).toBeLessThan(
        table.textContent.indexOf('INFO fine'),
      ),
    )
    await waitFor(() =>
      expect(
        posts.some(
          (post) => post.operation === 'get-events' && post.params.startFromHead === true,
        ),
      ).toBe(true),
    )
  })

  it('polls the stream while live tail is on', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [STREAM_URL])

    await screen.findByText('ERROR boom')
    const reads = () => posts.filter((post) => post.operation === 'get-events').length
    const before = reads()
    fireEvent.click(screen.getByRole('switch', { name: /Live tail/ }))

    await waitFor(() => expect(reads()).toBeGreaterThan(before), { timeout: 4500 })
  }, 10000)

  it('creates a log group with a retention setting', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Create log group' }))
    expect(await screen.findByRole('heading', { name: 'Create log group', level: 1 })).toBeTruthy()
    const name = screen.getByLabelText('Log group name')
    expect(name.getAttribute('placeholder')).toBe('/aws/lambda/my-function')
    expect(name.getAttribute('role')).toBeNull()
    fireEvent.change(name, { target: { value: '/aws/lambda/new-writer' } })
    await user.click(screen.getByRole('button', { name: /^Retention setting/ }))
    await user.click(await screen.findByRole('option', { name: '7 days' }))
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'create-log-group' &&
            post.params.logGroupName === '/aws/lambda/new-writer',
        ),
      ).toBe(true),
    )
    await waitFor(() =>
      expect(
        posts.find((post) => post.operation === 'put-retention')?.params.retentionInDays,
      ).toBe(7),
    )
  })

  it('sets retention from the group row menu', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/logs/home?region=us-east-1'])
    const user = userEvent.setup()

    const row = await screen.findByRole('button', { name: '/aws/lambda/metrics-writer' })
    await user.click(within(row.closest('tr')).getByRole('button', { name: 'Retention' }))
    await user.click(await screen.findByRole('menuitem', { name: '7 days' }))

    await waitFor(() => {
      const saved = posts.find((post) => post.operation === 'put-retention')
      expect(saved?.params.retentionInDays).toBe(7)
    })
    expect(await screen.findByText('7 days')).toBeTruthy()
  })

  const rowOf = (name) => screen.getByRole('button', { name }).closest('tr')

  it('selects log groups by checkbox and bulk deletes the selection', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts, [GROUP, SECOND]) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])
    const user = userEvent.setup()

    await screen.findByRole('button', { name: GROUP.logGroupName })
    expect(screen.getByText('(2)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Actions' }).disabled).toBe(true)

    fireEvent.click(within(rowOf(GROUP.logGroupName)).getByRole('checkbox'))
    expect(await screen.findByText('(1/2)')).toBeTruthy()
    fireEvent.click(within(rowOf(SECOND.logGroupName)).getByRole('checkbox'))
    expect(await screen.findByText('(2/2)')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete log group(s)' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete the log groups' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() =>
      expect(posts.filter((post) => post.operation === 'delete-log-group')).toHaveLength(2),
    )
    expect(await screen.findByText('Deleted 2 log groups.')).toBeTruthy()
    expect(await screen.findByText('(0)')).toBeTruthy()
  })

  it('edits the retention of the selected log groups from Actions', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts, [GROUP, SECOND]) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])
    const user = userEvent.setup()

    await screen.findByRole('button', { name: GROUP.logGroupName })
    fireEvent.click(within(rowOf(GROUP.logGroupName)).getByRole('checkbox'))
    fireEvent.click(within(rowOf(SECOND.logGroupName)).getByRole('checkbox'))
    await screen.findByText('(2/2)')

    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit retention setting(s)' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit retention setting(s)' })
    await user.click(within(dialog).getByRole('button', { name: /^Retention setting/ }))
    await user.click(await screen.findByRole('option', { name: '14 days' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(posts.filter((post) => post.operation === 'put-retention')).toHaveLength(2),
    )
    expect(
      posts
        .filter((post) => post.operation === 'put-retention')
        .every((post) => post.params.retentionInDays === 14),
    ).toBe(true)
    await waitFor(() =>
      expect(within(rowOf(GROUP.logGroupName)).getByText('14 days')).toBeTruthy(),
    )
    expect(within(rowOf(SECOND.logGroupName)).getByText('14 days')).toBeTruthy()
  })

  it('filters log groups with an exact match option', async () => {
    const posts = []
    const longer = { ...SECOND, logGroupName: `${GROUP.logGroupName}-two` }
    installFetch({ '/api/exec': logs(posts, [GROUP, longer]) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])

    const filter = await screen.findByPlaceholderText('Filter log groups by name')
    await userEvent.type(filter, GROUP.logGroupName)
    expect(screen.getByRole('button', { name: GROUP.logGroupName })).toBeTruthy()
    expect(screen.getByRole('button', { name: longer.logGroupName })).toBeTruthy()

    fireEvent.click(screen.getByRole('switch', { name: /Exact match/ }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: longer.logGroupName })).toBeNull(),
    )
    expect(screen.getByRole('button', { name: GROUP.logGroupName })).toBeTruthy()
  })

  it('creates a log group with a log class and deletion protection', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Create log group' }))
    const name = await screen.findByLabelText('Log group name')
    fireEvent.change(name, { target: { value: '/aws/lambda/protected-writer' } })
    await user.click(screen.getByRole('button', { name: /^Log class/ }))
    await user.click(await screen.findByRole('option', { name: 'Infrequent Access' }))
    fireEvent.change(screen.getByLabelText(/KMS key ARN/), {
      target: { value: 'arn:aws:kms:us-east-1:111111111111:key/abc' },
    })
    fireEvent.click(screen.getByRole('switch', { name: /Deletion protection/ }))
    await user.click(screen.getByRole('button', { name: 'Add new tag' }))
    fireEvent.change(screen.getByLabelText('new tag key 1'), { target: { value: 'team' } })
    fireEvent.change(screen.getByLabelText('new tag value 1'), { target: { value: 'ops' } })
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      const created = posts.find((post) => post.operation === 'create-log-group')
      expect(created?.params).toEqual({
        logGroupName: '/aws/lambda/protected-writer',
        logGroupClass: 'INFREQUENT_ACCESS',
        kmsKeyId: 'arn:aws:kms:us-east-1:111111111111:key/abc',
        deletionProtectionEnabled: true,
        tags: 'team=ops',
      })
    })
    expect(
      await screen.findByRole('heading', { name: '/aws/lambda/protected-writer', level: 1 }),
    ).toBeTruthy()
    expect(await screen.findByText('Infrequent Access')).toBeTruthy()
    expect(screen.getByText('On')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy KMS key ARN' })).toBeTruthy()
  })

  it('creates and deletes log streams on the group page', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [GROUP_URL])
    const user = userEvent.setup()

    await screen.findByRole('button', { name: STREAM.logStreamName })
    await user.click(screen.getByRole('button', { name: 'Create log stream' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create log stream' })
    fireEvent.change(within(dialog).getByLabelText('Log stream name'), {
      target: { value: '2026/12/31/new-stream' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'create-log-stream' &&
            post.params.logStreamName === '2026/12/31/new-stream',
        ),
      ).toBe(true),
    )
    const created = await screen.findByRole('button', { name: '2026/12/31/new-stream' })
    fireEvent.click(within(created.closest('tr')).getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const confirm = await screen.findByRole('dialog', { name: 'Delete the log streams' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))

    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'delete-log-stream' &&
            post.params.logStreamName === '2026/12/31/new-stream',
        ),
      ).toBe(true),
    )
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '2026/12/31/new-stream' })).toBeNull(),
    )
  })

  it('carries the Log groups, Data sources and Summary tabs and greys unsupported actions', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])
    const user = userEvent.setup()

    await screen.findByRole('button', { name: GROUP.logGroupName })
    for (const label of ['Log groups', 'Data sources', 'Summary']) {
      expect(screen.getByRole('tab', { name: label })).toBeTruthy()
    }
    expect(screen.getByRole('columnheader', { name: 'Anomaly detection' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Bearer token' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Data protection' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Account retention' })).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Data sources' }))
    expect(await screen.findByRole('heading', { level: 2, name: /Data sources/ })).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Summary' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Summary' })).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Log groups' }))

    const row = await screen.findByRole('button', { name: GROUP.logGroupName })
    fireEvent.click(within(row.closest('tr')).getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    const exportItem = await screen.findByRole('menuitem', { name: 'Export data to Amazon S3' })
    expect(exportItem.getAttribute('aria-disabled')).toBe('true')
  })

  it('opens the metric filter form for the single selected group', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])
    const user = userEvent.setup()

    const row = await screen.findByRole('button', { name: GROUP.logGroupName })
    fireEvent.click(within(row.closest('tr')).getByRole('checkbox'))
    expect(await screen.findByText('(1/1)')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Create metric filter' }))
    expect(
      await screen.findByRole('heading', { name: /Create metric filter/, level: 1 }),
    ).toBeTruthy()
    expect(await screen.findByRole('heading', { name: 'Define pattern', level: 2 })).toBeTruthy()
    expect(screen.getAllByText(GROUP.logGroupName).length).toBeGreaterThan(0)
  })

  it('carries the selected groups into Logs Insights', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])
    const user = userEvent.setup()

    const row = await screen.findByRole('button', { name: GROUP.logGroupName })
    fireEvent.click(within(row.closest('tr')).getByRole('checkbox'))
    await user.click(await screen.findByRole('button', { name: 'View in Logs Insights' }))
    expect(await screen.findByRole('heading', { name: 'Logs Insights', level: 1 })).toBeTruthy()
    expect(await screen.findByText(GROUP.logGroupName)).toBeTruthy()
  })

  it('starts tailing the newest stream of the single selected group', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/cloudwatch/log-groups?region=us-east-1'])
    const user = userEvent.setup()

    const row = await screen.findByRole('button', { name: GROUP.logGroupName })
    fireEvent.click(within(row.closest('tr')).getByRole('checkbox'))
    await user.click(await screen.findByRole('button', { name: 'Start tailing' }))
    expect(await screen.findByRole('heading', { name: 'Log events', level: 1 })).toBeTruthy()
    expect(screen.getAllByText(STREAM.logStreamName).length).toBeGreaterThan(0)
    await waitFor(() => expect(posts.some((post) => post.operation === 'get-events')).toBe(true))
  })

  it('shows the data protection policy page from the group tab', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [`${GROUP_URL}&tab=data-protection`])
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Configure data protection policy' }))
    expect(
      await screen.findByRole('heading', { name: /Data protection log group policy/, level: 1 }),
    ).toBeTruthy()
    expect(await screen.findByText('Managed data identifiers')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add custom data identifier' })).toBeTruthy()
    for (const label of [
      'Amazon CloudWatch Logs',
      'Amazon Data Firehose',
      'Amazon Simple Storage Service (Amazon S3)',
    ]) {
      expect(screen.getByRole('checkbox', { name: label })).toBeTruthy()
    }
    expect(screen.getByRole('button', { name: 'Activate data protection' }).disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Syntax' }))
    expect(await screen.findByText(/_data-protection-policy_|data-protection-policy/)).toBeTruthy()
  })

  it('shows the anomaly detection tab and its configuration page', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [`${GROUP_URL}&tab=anomaly-detection`])
    const user = userEvent.setup()

    expect(await screen.findByRole('heading', { name: /Anomaly detection/, level: 2 })).toBeTruthy()
    expect(
      screen.getByText('Anomaly detection is not configured for this log group'),
    ).toBeTruthy()
    const actions = screen.getAllByRole('button', { name: 'Actions' })
    await user.click(actions[actions.length - 1])
    const suppress = await screen.findByRole('menuitem', { name: 'Suppress anomaly' })
    expect(suppress.getAttribute('aria-disabled')).toBe('true')

    await user.click(screen.getByRole('button', { name: 'Create anomaly detector' }))
    expect(
      await screen.findByRole('heading', { name: /Anomaly detection configuration/, level: 1 }),
    ).toBeTruthy()
    expect(screen.getByText('Evaluation frequency')).toBeTruthy()
    for (const label of ['5 min', '10 min', '15 min', '30 min', '60 min']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
    expect(screen.getByLabelText('Maximum anomaly visibility period (days)')).toBeTruthy()
    expect(screen.getByLabelText(/KMS key ARN/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Activate anomaly detection' }).disabled).toBe(true)
  })

  it('shows metric filter tabs and creates one through the three-step wizard', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [`${GROUP_URL}&tab=metric-filters`])
    const user = userEvent.setup()

    expect(await screen.findByRole('heading', { name: /Metric filters/, level: 2 })).toBeTruthy()
    expect(
      await screen.findByText('There are no metric filters defined for this log group.'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Create alarm' }).disabled).toBe(true)

    await user.click(screen.getAllByRole('button', { name: 'Create metric filter' })[0])
    expect(
      await screen.findByRole('heading', { name: /Create metric filter/, level: 1 }),
    ).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Define pattern', level: 2 })).toBeTruthy()
    expect(screen.getByText('Create filter pattern')).toBeTruthy()
    expect(screen.getByLabelText(/Filter pattern/)).toBeTruthy()
    expect(screen.getByLabelText(/Field selection criteria/)).toBeTruthy()
    expect(screen.getByText('The test does not include the field selection criteria')).toBeTruthy()

    await user.type(screen.getByLabelText(/Filter pattern/), 'ERROR')
    await user.type(
      screen.getByLabelText('Log event messages'),
      'ERROR boom\nINFO fine',
    )
    await user.click(screen.getByRole('button', { name: 'Test pattern' }))
    expect(await screen.findByText(/1 of 2 log events matched the filter pattern/)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('heading', { name: 'Assign metric', level: 2 })).toBeTruthy()
    await user.type(screen.getByPlaceholderText('Enter filter name'), 'errors')
    await user.type(screen.getByPlaceholderText('Enter metric namespace'), 'Ops/Logs')
    await user.type(screen.getByPlaceholderText('Enter metric name'), 'ErrorCount')
    await user.click(screen.getByRole('checkbox', { name: '@aws.account' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(
      await screen.findByRole('heading', { name: 'Review and create', level: 2 }),
    ).toBeTruthy()
    expect(screen.getByText('errors')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-metric-filter')).toBe(true),
    )
    const put = posts.find((post) => post.operation === 'put-metric-filter')
    expect(put.params.filterName).toBe('errors')
    expect(put.params.metricNamespace).toBe('Ops/Logs')
    expect(put.params.metricName).toBe('ErrorCount')
    expect(put.params.dimensions).toBe('@aws.account=111111111111')
  })
})
