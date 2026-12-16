// The CloudWatch Logs pages: the group list, a group's streams, and a bounded window of events.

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

const answer = (body) => ({
  ok: true,
  status: 200,
  body: JSON.stringify(body),
  cli: '',
})

// One in-memory Logs behind /api/exec, so the page's own calls decide what it shows.
const logs = (posts) => {
  const state = { groups: [{ ...GROUP }], streams: [{ ...STREAM }] }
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
        state.groups = state.groups.map((group) => ({
          ...group,
          retentionInDays: Number(params.retentionInDays),
        }))
        return answer({})
      case 'delete-retention':
        state.groups = state.groups.map((group) => {
          const { retentionInDays, ...rest } = group
          return rest
        })
        return answer({})
      case 'delete-log-group':
        state.groups = state.groups.filter((group) => group.logGroupName !== params.logGroupName)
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

  it('reads a bounded window of events after a stream is chosen', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/logs/groups/%2Faws%2Flambda%2Fmetrics-writer?region=us-east-1'])

    await screen.findByText(STREAM.logStreamName)
    expect(
      await screen.findByText(
        /arn:aws:logs:us-east-1:111111111111:log-group:\/aws\/lambda\/metrics-writer:log-stream:/,
      ),
    ).toBeTruthy()
    fireEvent.click(screen.getAllByRole('radio')[0])
    await userEvent.click(screen.getByRole('button', { name: 'Read events' }))

    expect(await screen.findByText('ERROR boom')).toBeTruthy()
    expect(screen.getByText('INFO fine')).toBeTruthy()
    const read = posts.find((post) => post.operation === 'get-events')
    expect(read.params.logStreamName).toBe(STREAM.logStreamName)
    // The console reads all retained events by default so an old stream still shows its logs.
    expect(read.params.startTime).toBe('0')
  })

  it('filters the window with a pattern', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/logs/groups/%2Faws%2Flambda%2Fmetrics-writer?region=us-east-1'])

    await screen.findByText(STREAM.logStreamName)
    fireEvent.click(screen.getAllByRole('radio')[0])
    await userEvent.type(screen.getByLabelText('Filter pattern'), 'ERROR')
    await userEvent.click(screen.getByRole('button', { name: 'Read events' }))

    expect(await screen.findByText('ERROR boom')).toBeTruthy()
    expect(screen.queryByText('INFO fine')).toBeNull()
    expect(posts.some((post) => post.operation === 'filter-events')).toBe(true)
  })

  it('sets retention from the group row', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, ['/logs/home?region=us-east-1'])

    const row = await screen.findByRole('button', { name: '/aws/lambda/metrics-writer' })
    await userEvent.click(within(row.closest('tr')).getByRole('button', { name: 'Retention' }))
    const dialog = await screen.findByRole('dialog', { name: 'Set retention' })
    fireEvent.change(within(dialog).getByLabelText('Retention in days'), {
      target: { value: '7' },
    })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      const saved = posts.find((post) => post.operation === 'put-retention')
      expect(saved?.params.retentionInDays).toBe('7')
    })
    expect(await screen.findByText('7 days')).toBeTruthy()
  })
})
