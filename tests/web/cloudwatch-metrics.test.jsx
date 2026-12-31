// The CloudWatch Metrics console: Classic metrics browsing and graphing, Query Studio and the
// Metrics menu placeholders.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const answer = (body) => ({
  ok: true,
  status: 200,
  body: JSON.stringify(body),
  cli: '',
})

const METRICS = [
  {
    Namespace: 'ApiGateway',
    MetricName: 'DataProcessed',
    Dimensions: [
      { Name: 'ApiId', Value: '53apeemw4c' },
      { Name: 'Stage', Value: '$default' },
    ],
  },
  {
    Namespace: 'ApiGateway',
    MetricName: 'Latency',
    Dimensions: [
      { Name: 'ApiId', Value: '53apeemw4c' },
      { Name: 'Stage', Value: '$default' },
    ],
  },
  {
    Namespace: 'Lambda',
    MetricName: 'Invocations',
    Dimensions: [{ Name: 'FunctionName', Value: 'writer' }],
  },
]

const monitoring = (posts) => (_url, init) => {
  const sent = JSON.parse(init.body)
  posts.push(sent)
  if (sent.service === 'monitoring') {
    switch (sent.operation) {
      case 'list-metrics':
        return answer({ Metrics: METRICS })
      case 'describe-alarms':
        return answer({ MetricAlarms: [], CompositeAlarms: [] })
      case 'get-metric-data': {
        const queries = JSON.parse(sent.params.QueriesJson || '[]')
        return answer({
          MetricDataResults: queries.map((query) => ({
            Id: query.Id,
            Label: query.MetricStat?.Metric?.MetricName || query.Id,
            Timestamps: [1796000000, 1796000060],
            Values: [1, 2],
          })),
        })
      }
      default:
        return answer({})
    }
  }
  return answer({})
}

describe('CloudWatch Classic metrics', () => {
  it('browses namespaces, graphs a metric and shows the source', async () => {
    const posts = []
    installFetch({ '/api/exec': monitoring(posts) })
    renderAt(<App />, ['/cloudwatch/metrics?region=us-east-1'])
    const user = userEvent.setup()

    expect(await screen.findByRole('heading', { name: 'Metrics', level: 1 })).toBeTruthy()
    expect(await screen.findByText('Your CloudWatch graph is empty.')).toBeTruthy()
    expect(screen.getByText('Untitled graph')).toBeTruthy()
    for (const label of ['1h', '3h', '12h', '1d', '3d', '1w', 'Custom']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
    expect(screen.getByRole('button', { name: 'Add math' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add query' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Graph with SQL' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Graph search' }).disabled).toBe(true)

    expect(await screen.findByRole('button', { name: 'ApiGateway' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Lambda' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Browse (3)' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Multi source query' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Graphed metrics (0)' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Options' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Source' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'ApiGateway' }))
    expect(await screen.findByText('DataProcessed')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'ApiId' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Stage' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Alarms' })).toBeTruthy()

    const row = screen.getByText('DataProcessed').closest('tr')
    expect(within(row).getByText('No alarms')).toBeTruthy()
    fireEvent.click(within(row).getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Add query' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-metric-data')).toBe(true),
    )
    const call = posts.find((post) => post.operation === 'get-metric-data')
    expect(JSON.parse(call.params.QueriesJson)[0].MetricStat.Metric).toMatchObject({
      Namespace: 'ApiGateway',
      MetricName: 'DataProcessed',
    })

    expect(await screen.findByRole('img', { name: 'CloudWatch metrics graph' })).toBeTruthy()
    expect(await screen.findByRole('tab', { name: 'Graphed metrics (1)' })).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Source' }))
    expect(await screen.findByDisplayValue(/DataProcessed/)).toBeTruthy()
  })

  it('shows the Metrics Insights builder as not available', async () => {
    const posts = []
    installFetch({ '/api/exec': monitoring(posts) })
    renderAt(<App />, ['/cloudwatch/metrics?region=us-east-1'])
    const user = userEvent.setup()

    await screen.findByRole('heading', { name: 'Metrics', level: 1 })
    await user.click(screen.getByRole('tab', { name: 'Multi source query' }))
    expect(
      await screen.findByText('Metrics Insights is not available in this emulator'),
    ).toBeTruthy()
    expect(screen.getByLabelText('Namespace')).toBeTruthy()
    expect(screen.getByText(/tag-based queries using Filter by or Group by/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Graph query' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Generate new query' }).disabled).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Editor' }))
    expect(await screen.findByLabelText('Query')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Graph query' })[0].disabled).toBe(true)
  })
})

describe('CloudWatch Query Studio', () => {
  it('shows the PromQL builder, sample queries and the not-available note', async () => {
    installFetch({ '/api/exec': monitoring([]) })
    renderAt(<App />, ['/cloudwatch/query-studio?region=us-east-1'])
    const user = userEvent.setup()

    expect(
      await screen.findByRole('heading', { name: 'CloudWatch Query Studio', level: 1 }),
    ).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Run a query to visualize your metrics' })).toBeTruthy()
    expect(screen.getByText('Average node CPU usage')).toBeTruthy()
    expect(screen.getByText('CPU utilization by instance')).toBeTruthy()
    expect(screen.getByText('Invocations by function')).toBeTruthy()

    await user.click(screen.getAllByRole('button', { name: 'Apply' })[0])
    expect(await screen.findByRole('heading', { name: 'Query 1', level: 2 })).toBeTruthy()
    expect(screen.getByDisplayValue('avg(node_cpu_seconds_total)')).toBeTruthy()
    expect(screen.getByText('Query Studio is not available in this emulator')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Run query' }).disabled).toBe(true)
  })
})

describe('CloudWatch Metrics menu placeholders', () => {
  it('shows the Explorer and Streams notices and keeps only KMS as a related service', async () => {
    const posts = []
    installFetch({ '/api/exec': monitoring(posts) })
    renderAt(<App />, ['/cloudwatch/metrics?region=us-east-1'])
    const user = userEvent.setup()

    await screen.findByRole('heading', { name: 'Metrics', level: 1 })
    const nav = await screen.findByRole('navigation', { name: 'Console navigation' })
    expect(within(nav).getByRole('link', { name: /^AWS KMS/ })).toBeTruthy()
    expect(within(nav).queryByRole('link', { name: /^AWS Lambda/ })).toBeNull()
    expect(within(nav).queryByRole('link', { name: /^AWS CloudFormation/ })).toBeNull()

    await user.click(within(nav).getByRole('link', { name: 'Explorer' }))
    expect(await screen.findByText('Explorer is not available in this emulator')).toBeTruthy()
    await user.click(within(nav).getByRole('link', { name: 'Streams' }))
    expect(await screen.findByText('Metric streams are not available in this emulator')).toBeTruthy()
  })
})
