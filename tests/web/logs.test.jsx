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

  it('opens a stream from the group and reads its events like tail', async () => {
    const posts = []
    installFetch({ '/api/exec': logs(posts) })
    renderAt(<App />, [GROUP_URL])

    const stream = await screen.findByRole('button', { name: STREAM.logStreamName })
    await userEvent.click(stream)

    expect(await screen.findByRole('heading', { name: STREAM.logStreamName })).toBeTruthy()
    expect(await screen.findByText('ERROR boom')).toBeTruthy()
    expect(screen.getByText('INFO fine')).toBeTruthy()
    expect(
      screen.getByText(
        /arn:aws:logs:us-east-1:111111111111:log-group:\/aws\/lambda\/metrics-writer:log-stream:/,
      ),
    ).toBeTruthy()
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
    const view = screen.getByRole('log', { name: 'Log events' })
    expect(view.textContent.indexOf('INFO fine')).toBeLessThan(view.textContent.indexOf('ERROR boom'))

    await user.click(screen.getByRole('button', { name: /^Order/ }))
    await user.click(await screen.findByRole('option', { name: 'Oldest first' }))

    await waitFor(() =>
      expect(view.textContent.indexOf('ERROR boom')).toBeLessThan(
        view.textContent.indexOf('INFO fine'),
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
    const dialog = await screen.findByRole('dialog', { name: 'Create log group' })
    const name = within(dialog).getByLabelText('Log group name')
    expect(name.getAttribute('placeholder')).toBe('/aws/lambda/my-function')
    expect(name.getAttribute('role')).toBeNull()
    fireEvent.change(name, { target: { value: '/aws/lambda/new-writer' } })
    await user.click(within(dialog).getByRole('button', { name: /^Retention setting/ }))
    await user.click(await screen.findByRole('option', { name: '7 days' }))
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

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
})
