// The CloudWatch console: the overview, Logs Insights, delivery surfaces and the group's tabs.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const REGION = 'us-east-1'
const GROUP = '/aws/lambda/metrics-writer'
const GROUP_ARN = `arn:aws:logs:${REGION}:${ACCOUNT}:log-group:${GROUP}`
const DESTINATION_ARN = `arn:aws:logs:${REGION}:${ACCOUNT}:delivery-destination:dd-1`
const POLICY = '{"Version":"2012-10-17","Statement":[]}'

const answer = (body) => ({
  ok: true,
  status: 200,
  body: JSON.stringify(body),
  cli: '',
})

const tagsOf = (text) =>
  Object.fromEntries(
    String(text || '')
      .split(',')
      .map((pair) => pair.split('='))
      .filter(([key]) => key)
      .map(([key, ...rest]) => [key.trim(), rest.join('=').trim()]),
  )

// One in-memory Logs and CloudWatch Metrics behind /api/exec.
const backend = (posts) => {
  const state = {
    groups: [
      {
        logGroupName: GROUP,
        arn: `${GROUP_ARN}:*`,
        logGroupArn: GROUP_ARN,
        retentionInDays: 30,
        storedBytes: 2048,
        creationTime: 1796000000000,
        metricFilterCount: 1,
      },
    ],
    streams: [{ logStreamName: '2026/12/01/[$LATEST]abc', lastEventTimestamp: 1796000001000 }],
    events: [
      { timestamp: 1796000001000, message: 'ERROR boom' },
      { timestamp: 1796000002000, message: 'INFO fine' },
    ],
    alarms: [
      {
        AlarmName: 'cpu-high',
        StateValue: 'ALARM',
        Namespace: 'AWS/EC2',
        MetricName: 'CPUUtilization',
      },
    ],
    metrics: [
      { Namespace: 'AWS/Lambda', MetricName: 'Invocations' },
      { Namespace: 'Ops/Logs', MetricName: 'ErrorCount' },
    ],
    dashboards: [{ DashboardName: 'ops', LastModified: 1796000000000, Size: 12 }],
    metricFilters: [
      {
        filterName: 'errors',
        filterPattern: 'ERROR',
        metricTransformations: [
          { metricName: 'ErrorCount', metricNamespace: 'Ops/Logs', metricValue: '1' },
        ],
      },
    ],
    subscriptionFilters: [
      {
        filterName: 'to-lambda',
        destinationArn: `arn:aws:lambda:${REGION}:${ACCOUNT}:function:metrics-writer`,
        filterPattern: '',
        distribution: 'ByLogStream',
      },
    ],
    tags: { team: 'ops' },
    destinations: [
      {
        destinationName: 'dest-1',
        targetArn: `arn:aws:kinesis:${REGION}:${ACCOUNT}:stream/ops`,
        roleArn: `arn:aws:iam::${ACCOUNT}:role/logs`,
        accessPolicy: POLICY,
      },
    ],
    deliverySources: [
      {
        name: 'src-1',
        arn: `arn:aws:logs:${REGION}:${ACCOUNT}:delivery-source:src-1`,
        service: 'appsync',
        logType: 'APPSYNC',
        resourceArns: ['arn:aws:appsync:us-east-1:111111111111:apis/abc'],
      },
    ],
    deliveryDestinations: [
      {
        name: 'dd-1',
        arn: DESTINATION_ARN,
        deliveryDestinationType: 'S3',
        outputFormat: 'json',
        deliveryDestinationConfiguration: { destinationResourceArn: 'arn:aws:s3:::logs-bucket' },
      },
    ],
    deliveries: [
      {
        id: 'del-1',
        arn: `arn:aws:logs:${REGION}:${ACCOUNT}:delivery:del-1`,
        deliverySourceName: 'src-1',
        deliveryDestinationArn: DESTINATION_ARN,
        deliveryDestinationType: 'S3',
      },
    ],
    resourcePolicies: [
      {
        policyName: 'allow-topic',
        policyDocument: POLICY,
        policyScope: 'ACCOUNT',
        revisionId: '1',
        lastUpdatedTime: 1796000000000,
      },
    ],
  }

  const response = (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const params = sent.params || {}
    if (sent.service === 'monitoring') {
      switch (sent.operation) {
        case 'describe-alarms':
          return answer({ MetricAlarms: state.alarms, CompositeAlarms: [] })
        case 'list-metrics':
          return answer({ Metrics: state.metrics })
        case 'list-dashboards':
          return answer({ DashboardEntries: state.dashboards })
        default:
          return answer({})
      }
    }
    if (sent.service !== 'logs') return answer({})
    switch (sent.operation) {
      case 'describe-log-groups':
        return answer({ logGroups: state.groups })
      case 'describe-log-streams':
        return answer({ logStreams: state.streams })
      case 'get-events':
      case 'filter-events':
        return answer({ events: state.events })
      case 'describe-metric-filters':
        return answer({ metricFilters: state.metricFilters })
      case 'put-metric-filter':
        state.metricFilters = [
          {
            filterName: params.filterName,
            filterPattern: params.filterPattern,
            metricTransformations: [
              {
                metricName: params.metricName,
                metricNamespace: params.metricNamespace,
                metricValue: params.metricValue,
              },
            ],
          },
        ]
        return answer({})
      case 'delete-metric-filter':
        state.metricFilters = state.metricFilters.filter(
          (filter) => filter.filterName !== params.filterName,
        )
        return answer({})
      case 'describe-subscription-filters':
        return answer({ subscriptionFilters: state.subscriptionFilters })
      case 'put-subscription-filter':
        state.subscriptionFilters = [
          { filterName: params.filterName, destinationArn: params.destinationArn, filterPattern: params.filterPattern },
        ]
        return answer({})
      case 'delete-subscription-filter':
        state.subscriptionFilters = state.subscriptionFilters.filter(
          (filter) => filter.filterName !== params.filterName,
        )
        return answer({})
      case 'list-tags-for-resource':
        return answer({ tags: state.tags })
      case 'tag-resource':
        state.tags = { ...state.tags, ...tagsOf(params.tags) }
        return answer({})
      case 'untag-resource':
        state.tags = { ...state.tags }
        for (const key of String(params.tagKeys || '').split(',')) delete state.tags[key.trim()]
        return answer({})
      case 'start-query':
        return answer({ queryId: 'q-1' })
      case 'get-query-results':
        return answer({
          status: 'Complete',
          results: [
            [
              { field: '@timestamp', value: '2026-01-01 00:00:00.000' },
              { field: '@message', value: 'ERROR boom' },
            ],
          ],
          statistics: { recordsMatched: 1, recordsScanned: 2, bytesScanned: 10 },
        })
      case 'stop-query':
        return answer({ success: true })
      case 'describe-destinations':
        return answer({ destinations: state.destinations })
      case 'put-destination':
        state.destinations = [
          ...state.destinations,
          {
            destinationName: params.destinationName,
            targetArn: params.targetArn,
            roleArn: params.roleArn,
            accessPolicy: '',
          },
        ]
        return answer({})
      case 'delete-destination':
        state.destinations = state.destinations.filter(
          (item) => item.destinationName !== params.destinationName,
        )
        return answer({})
      case 'put-destination-policy':
        state.destinations = state.destinations.map((item) =>
          item.destinationName === params.destinationName
            ? { ...item, accessPolicy: params.accessPolicy }
            : item,
        )
        return answer({})
      case 'describe-delivery-sources':
        return answer({ deliverySources: state.deliverySources })
      case 'put-delivery-source':
        state.deliverySources = [
          ...state.deliverySources,
          { name: params.name, arn: `arn:aws:logs:us-east-1:111111111111:delivery-source:${params.name}`, service: 'appsync', logType: params.logType },
        ]
        return answer({})
      case 'get-delivery-source':
        return answer({
          deliverySource: state.deliverySources.find((item) => item.name === params.name) || {},
        })
      case 'delete-delivery-source':
        state.deliverySources = state.deliverySources.filter((item) => item.name !== params.name)
        return answer({})
      case 'describe-delivery-destinations':
        return answer({ deliveryDestinations: state.deliveryDestinations })
      case 'put-delivery-destination':
        state.deliveryDestinations = [
          ...state.deliveryDestinations,
          {
            name: params.name,
            arn: DESTINATION_ARN,
            deliveryDestinationType: 'S3',
            outputFormat: params.outputFormat,
            deliveryDestinationConfiguration: {
              destinationResourceArn: params.destinationResourceArn,
            },
          },
        ]
        return answer({})
      case 'get-delivery-destination':
        return answer({
          deliveryDestination:
            state.deliveryDestinations.find((item) => item.name === params.name) || {},
        })
      case 'delete-delivery-destination':
        state.deliveryDestinations = state.deliveryDestinations.filter(
          (item) => item.name !== params.name,
        )
        return answer({})
      case 'get-delivery-destination-policy':
        return answer({ policy: { deliveryDestinationPolicy: POLICY } })
      case 'put-delivery-destination-policy':
      case 'delete-delivery-destination-policy':
        return answer({})
      case 'describe-deliveries':
        return answer({ deliveries: state.deliveries })
      case 'create-delivery':
        state.deliveries = [
          ...state.deliveries,
          {
            id: 'del-2',
            deliverySourceName: params.deliverySourceName,
            deliveryDestinationArn: params.deliveryDestinationArn,
            deliveryDestinationType: 'S3',
          },
        ]
        return answer({})
      case 'get-delivery':
        return answer({ delivery: state.deliveries.find((item) => item.id === params.id) || {} })
      case 'delete-delivery':
        state.deliveries = state.deliveries.filter((item) => item.id !== params.id)
        return answer({})
      case 'describe-resource-policies':
        return answer({ resourcePolicies: state.resourcePolicies })
      case 'put-resource-policy':
        state.resourcePolicies = [
          {
            policyName: params.policyName,
            policyDocument: params.policyDocument,
            policyScope: 'ACCOUNT',
            revisionId: '1',
          },
        ]
        return answer({})
      case 'delete-resource-policy':
        state.resourcePolicies = state.resourcePolicies.filter(
          (item) => item.policyName !== params.policyName,
        )
        return answer({})
      default:
        return answer({})
    }
  }
  return response
}

const fill = (dialog, label, value) =>
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } })

const openDialog = (name) => screen.findByRole('dialog', { name })

describe('CloudWatch overview', () => {
  it('reads alarms, log groups, metrics and dashboards into the cards', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/home?region=us-east-1'])

    expect(await screen.findByRole('heading', { name: 'CloudWatch overview' })).toBeTruthy()
    expect(await screen.findByText('cpu-high')).toBeTruthy()
    expect(screen.getByText('AWS/EC2/CPUUtilization')).toBeTruthy()
    expect(screen.getByRole('button', { name: GROUP })).toBeTruthy()
    expect(screen.getByText(/2 metric namespaces/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'describe-alarms')).toBe(true)
    expect(posts.some((post) => post.operation === 'list-metrics')).toBe(true)
    expect(posts.some((post) => post.operation === 'list-dashboards')).toBe(true)
  })
})

describe('CloudWatch Log anomalies', () => {
  it('lists the Logs submenu and opens Log anomalies', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/home?region=us-east-1'])
    const user = userEvent.setup()

    expect(await screen.findByRole('link', { name: 'Log management' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Log analytics' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Log delivery' })).toBeNull()
    await user.click(screen.getByRole('link', { name: 'Log anomalies' }))
    expect(await screen.findByRole('heading', { name: 'Log anomalies', level: 1 })).toBeTruthy()
    expect(screen.getByText(/does not implement the CloudWatch Logs anomaly/)).toBeTruthy()
  })

  it('opens AWS KMS in a new tab at the KMS keys page for this region', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/home?region=us-east-1'])
    const nav = await screen.findByRole('navigation', { name: 'Console navigation' })
    const link = within(nav).getByRole('link', { name: /^AWS KMS/ })
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('href')).toContain('/kms/keys?region=us-east-1')
  })
})

describe('CloudWatch Logs Insights', () => {
  it('runs a query and stops it', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/logs-insights?region=us-east-1'])

    expect(await screen.findByRole('heading', { name: 'Logs Insights' })).toBeTruthy()
    const user = userEvent.setup()
    await user.click(await screen.findByText('Choose log groups'))
    await user.click(await screen.findByRole('option', { name: new RegExp(GROUP) }))
    await user.click(screen.getByRole('button', { name: 'Run query' }))

    expect(await screen.findByText('ERROR boom')).toBeTruthy()
    expect(screen.getByText(/1 records matched/)).toBeTruthy()
    const started = posts.find((post) => post.operation === 'start-query')
    expect(started.params.logGroupNames).toBe(GROUP)
    expect(started.params.queryString).toContain('fields')
    expect(posts.some((post) => post.operation === 'get-query-results')).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Stop query' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'stop-query' && post.params.queryId === 'q-1')).toBe(true),
    )
    expect(await screen.findByText('Query stopped.')).toBeTruthy()
  })
})

describe('the log group tabs', () => {
  it('lists every tab and says when one is not available', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, [`/cloudwatch/log-groups/${encodeURIComponent(GROUP)}?region=us-east-1`])
    const user = userEvent.setup()

    await screen.findByRole('tab', { name: 'Log streams' })
    for (const label of [
      'Log streams',
      'Tags',
      'Data protection',
      'Anomaly detection',
      'Metric filters',
      'Subscription filters',
      'Contributor Insights',
      'Field indexes',
      'Transformer',
    ]) {
      expect(screen.getByRole('tab', { name: label })).toBeTruthy()
    }

    await user.click(screen.getByRole('tab', { name: 'Data protection' }))
    expect(
      await screen.findByText('Data protection is not available in this emulator'),
    ).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Transformer' }))
    expect(await screen.findByText('Transformer is not available in this emulator')).toBeTruthy()
  })

  it('creates and deletes a metric filter', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, [`/cloudwatch/log-groups/${encodeURIComponent(GROUP)}?region=us-east-1`])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Metric filters' }))
    expect(await screen.findByText('errors')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create metric filter' }))
    expect(
      await screen.findByRole('heading', { name: /Create metric filter/, level: 1 }),
    ).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(screen.getByPlaceholderText('Enter filter name'), 'warnings')
    await user.type(screen.getByPlaceholderText('Enter metric namespace'), 'Ops/Logs')
    await user.type(screen.getByPlaceholderText('Enter metric name'), 'WarningCount')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-metric-filter' && post.params.filterName === 'warnings')).toBe(true),
    )

    await waitFor(() =>
      expect(screen.getByText('warnings').closest('tr')).toBeTruthy(),
    )
    const row = screen.getByText('warnings').closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Delete' }))
    const confirm = await openDialog('Delete the metric filter')
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-metric-filter')).toBe(true))
  })

  it('creates and deletes a subscription filter', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, [`/cloudwatch/log-groups/${encodeURIComponent(GROUP)}?region=us-east-1`])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Subscription filters' }))
    expect(await screen.findByText('to-lambda')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create subscription filter' }))
    const dialog = await openDialog('Create subscription filter')
    fill(dialog, 'Filter name', 'to-kinesis')
    fill(dialog, 'Destination ARN', 'arn:aws:kinesis:us-east-1:111111111111:stream/ops')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-subscription-filter' && post.params.filterName === 'to-kinesis')).toBe(true),
    )

    await user.click((await screen.findAllByRole('button', { name: 'Delete' }))[0])
    const confirm = await openDialog('Delete the subscription filter')
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-subscription-filter')).toBe(true))
  })

  it('adds and removes a tag', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, [`/cloudwatch/log-groups/${encodeURIComponent(GROUP)}?region=us-east-1`])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('team')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    const dialog = await openDialog('Add tag')
    fill(dialog, 'Tag key 1', 'owner')
    fill(dialog, 'Tag value 1', 'ops')
    await user.click(within(dialog).getByRole('button', { name: 'Add tag' }))
    fill(dialog, 'Tag key 2', 'team')
    fill(dialog, 'Tag value 2', 'platform')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'tag-resource' &&
            post.params.tags === 'owner=ops, team=platform',
        ),
      ).toBe(true),
    )

    await user.click((await screen.findAllByRole('button', { name: 'Remove' }))[0])
    const confirm = await openDialog('Remove the tag')
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'untag-resource')).toBe(true))
  })
})

describe('CloudWatch log delivery', () => {
  it('creates and deletes a destination and saves its policy', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/log-delivery?region=us-east-1'])

    const user = userEvent.setup()
    expect(await screen.findByText('dest-1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create destination' }))
    const dialog = await openDialog('Create destination')
    fill(dialog, 'Destination name', 'dest-2')
    fill(dialog, 'Target ARN', 'arn:aws:kinesis:us-east-1:111111111111:stream/ops2')
    fill(dialog, 'Role ARN', 'arn:aws:iam::111111111111:role/logs')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-destination' && post.params.destinationName === 'dest-2')).toBe(true),
    )

    await user.click((await screen.findAllByRole('button', { name: 'Policy' }))[0])
    const policy = await openDialog('Access policy: dest-1')
    fill(policy, 'Access policy', POLICY)
    await user.click(within(policy).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-destination-policy')).toBe(true))

    await user.click((await screen.findAllByRole('button', { name: 'Delete' }))[0])
    const confirm = await openDialog('Delete the destination')
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-destination')).toBe(true))
  })

  it('reads, creates and deletes a delivery source', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/log-delivery?region=us-east-1'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Delivery sources' }))
    expect(await screen.findByText('src-1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Details' }))
    const detail = await openDialog('Delivery source: src-1')
    expect(within(detail).getByText(/APPSYNC/)).toBeTruthy()
    await user.click(within(detail).getByRole('button', { name: 'Close' }))

    await user.click(screen.getByRole('button', { name: 'Create delivery source' }))
    const dialog = await openDialog('Create delivery source')
    fill(dialog, 'Name', 'src-2')
    fill(dialog, 'Resource ARN', 'arn:aws:appsync:us-east-1:111111111111:apis/def')
    fill(dialog, 'Log type', 'APPSYNC')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-delivery-source')).toBe(true))

    await user.click((await screen.findAllByRole('button', { name: 'Delete' }))[0])
    const confirm = await openDialog('Delete the delivery source')
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-delivery-source')).toBe(true))
  })

  it('manages delivery destinations, deliveries and resource policies', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/log-delivery?region=us-east-1'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Delivery destinations' }))
    expect(await screen.findByText('dd-1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create delivery destination' }))
    let dialog = await openDialog('Create delivery destination')
    fill(dialog, 'Name', 'dd-2')
    fill(dialog, 'Destination resource ARN', 'arn:aws:s3:::ops-bucket')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-delivery-destination')).toBe(true))

    await user.click((await screen.findAllByRole('button', { name: 'Details' }))[0])
    const detail = await openDialog('Delivery destination: dd-1')
    expect(within(detail).getByText(/logs-bucket/)).toBeTruthy()
    await user.click(within(detail).getByRole('button', { name: 'Close' }))

    await user.click((await screen.findAllByRole('button', { name: 'Policy' }))[0])
    let policy = await openDialog('Delivery destination policy: dd-1')
    fill(policy, 'Delivery destination policy', POLICY)
    await user.click(within(policy).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-delivery-destination-policy')).toBe(true))
    await user.click((await screen.findAllByRole('button', { name: 'Policy' }))[0])
    policy = await openDialog('Delivery destination policy: dd-1')
    await user.click(within(policy).getByRole('button', { name: 'Delete policy' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-delivery-destination-policy')).toBe(true))

    await user.click(await screen.findByRole('tab', { name: 'Deliveries' }))
    expect(await screen.findByText('del-1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create delivery' }))
    dialog = await openDialog('Create delivery')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-delivery')).toBe(true))
    await user.click((await screen.findAllByRole('button', { name: 'Details' }))[0])
    const deliveryDetail = await openDialog('Delivery: del-1')
    expect(within(deliveryDetail).getByText(/src-1/)).toBeTruthy()
    await user.click(within(deliveryDetail).getByRole('button', { name: 'Close' }))
    await user.click((await screen.findAllByRole('button', { name: 'Delete' }))[0])
    const confirm = await openDialog('Delete the delivery')
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-delivery')).toBe(true))

    await user.click(await screen.findByRole('tab', { name: 'Resource policies' }))
    expect(await screen.findByText('allow-topic')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create resource policy' }))
    dialog = await openDialog('Create resource policy')
    fill(dialog, 'Policy name', 'allow-sink')
    fill(dialog, 'Policy document', POLICY)
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'put-resource-policy')).toBe(true))
    await user.click((await screen.findAllByRole('button', { name: 'Delete' }))[0])
    const policyConfirm = await openDialog('Delete the resource policy')
    await user.click(within(policyConfirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-resource-policy')).toBe(true))
  })
})

describe('Log Analytics', () => {
  it('opens the unified Log Analytics page and runs a query', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/log-analytics?region=us-east-1'])
    const user = userEvent.setup()

    expect(await screen.findByRole('heading', { name: 'Log Analytics', level: 1 })).toBeTruthy()
    expect(screen.getByText('Welcome to the new Log Analytics experience.')).toBeTruthy()
    expect(screen.getByText('Try a query')).toBeTruthy()
    expect(screen.getByText(/What's included/)).toBeTruthy()
    expect(screen.getByText('Playground')).toBeTruthy()
    expect(screen.getAllByText('Saved queries').length).toBeGreaterThan(0)
    for (const label of ['5m', '30m', '1h', '3h', '12h', '1d', '1w', 'Custom']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy()
    }
    expect(screen.getByRole('button', { name: 'Query 1' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Live tail' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: /Log group/ }))
    await user.click(await screen.findByRole('option', { name: new RegExp(GROUP) }))
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText(GROUP)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Run' }))

    expect(await screen.findByText('ERROR boom')).toBeTruthy()
    expect(screen.getByText(/1 records matched/)).toBeTruthy()
    const started = posts.find((post) => post.operation === 'start-query')
    expect(started.params.logGroupNames).toBe(GROUP)
    expect(posts.some((post) => post.operation === 'get-query-results')).toBe(true)
  })

  it('opts out to Logs Insights from the welcome banner', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/log-analytics?region=us-east-1'])
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Opt out (Logs Insights)' }))
    expect(await screen.findByRole('heading', { name: 'Logs Insights' })).toBeTruthy()
  })
})

describe('Log anomalies and anomaly detector creation', () => {
  it('shows the anomalies table and opens Create anomaly detector', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, ['/cloudwatch/log-anomalies?region=us-east-1'])
    const user = userEvent.setup()

    expect(await screen.findByRole('heading', { name: 'Log anomalies', level: 1 })).toBeTruthy()
    for (const header of [
      'Inspect',
      'Anomaly',
      'Priority',
      'Log pattern',
      'Anomaly log trend',
      'Last detection time',
      'First detection time',
      'Accurate?',
    ]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeTruthy()
    }
    expect(screen.getByText('Anomaly detection is not configured for your log groups yet')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Group by Time' }).disabled).toBe(true)

    await user.click(screen.getAllByRole('button', { name: 'Create anomaly detector' })[0])
    expect(
      await screen.findByRole('heading', { name: /Anomaly detection configuration/, level: 1 }),
    ).toBeTruthy()
    expect(screen.getAllByText('Create Anomaly Detector').length).toBeGreaterThan(0)
    expect(await screen.findByDisplayValue('logs-anomaly-detector')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: /Log group selection/ }))
    await user.click(await screen.findByRole('option', { name: new RegExp(GROUP) }))
    expect(await screen.findByDisplayValue(`${GROUP}-anomaly-detector`)).toBeTruthy()
  })
})

describe('CloudWatch Logs transformers', () => {
  it('shows the Transformer tab, manage transformer and account transformer pages', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, [`/cloudwatch/log-groups/${encodeURIComponent(GROUP)}?region=us-east-1&tab=transformer`])
    const user = userEvent.setup()

    expect(await screen.findByText('Transformer is not available in this emulator')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Log group transformer', level: 2 })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Account transformer', level: 2 })).toBeTruthy()
    expect(screen.getByText('No transformer defined for this log group')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Create log group transformer' }))
    expect(await screen.findByRole('heading', { name: 'Manage transformer', level: 1 })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Choose a parser (required processor type)', level: 2 })).toBeTruthy()
    expect(screen.getByText('Choose processors - optional')).toBeTruthy()
    expect(screen.getByLabelText('Parsers')).toBeTruthy()
    expect(screen.getByText('Match')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Load sample log' }))
    await waitFor(() =>
      expect(screen.getByDisplayValue(/ERROR boom/)).toBeTruthy(),
    )

    await user.click(screen.getByRole('button', { name: 'Add processor' }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'String Mutate Processors: Uppercase' }),
    )
    expect(await screen.findByRole('heading', { name: 'Uppercase', level: 3 })).toBeTruthy()
    expect(
      screen.getByText(/You can add up to 18 more processors/),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByRole('button', { name: 'View all account transformers' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'View all account transformers' }))
    expect(
      await screen.findByRole('heading', { name: 'Account level transformer policies', level: 1 }),
    ).toBeTruthy()
    expect(screen.getByText('No transformer policy in this document.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit' }).disabled).toBe(true)

    await user.click(screen.getAllByRole('button', { name: 'Create transformer policy' })[0])
    expect(await screen.findByRole('heading', { name: 'Create transformer', level: 1 })).toBeTruthy()
    expect(screen.getByLabelText('Transformer name')).toBeTruthy()
    expect(screen.getByText('All standard log groups')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true)

    await user.click(screen.getByLabelText('Log group(s) by prefix match'))
    expect(await screen.findByLabelText('Enter a prefix name')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Preview prefix matched log groups' }),
    ).toBeTruthy()
  })

  it('opens Create account transformer from the group tab', async () => {
    const posts = []
    installFetch({ '/api/exec': backend(posts) })
    renderAt(<App />, [`/cloudwatch/log-groups/${encodeURIComponent(GROUP)}?region=us-east-1&tab=transformer`])
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Create account transformer' }))
    expect(await screen.findByRole('heading', { name: 'Create transformer', level: 1 })).toBeTruthy()
  })
})
