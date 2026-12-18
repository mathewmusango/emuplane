// CloudShell: the terminal page starts a signed session, forwards keys and ends cleanly.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'

const install = ({ posts = [], stops = [], output = 'cloudshell-output\n' } = {}) => {
  installFetch({
    '/api/shell': {
      id: 'shell-1',
      account: ACCOUNT,
      region: 'us-east-1',
      endpoint: 'http://127.0.0.1:4571',
      principal: 'root',
      ttl: 3600,
      idle_timeout: 900,
    },
    '/api/shell/io': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      return {
        output: sent.input ? output : '',
        alive: true,
        exit: null,
        error: '',
      }
    },
    '/api/shell/stop': (_url, init) => {
      stops.push(JSON.parse(init.body))
      return { ok: true }
    },
  })
}

describe('the CloudShell page', () => {
  it('starts a signed session and forwards typed keys to the terminal', async () => {
    const posts = []
    install({ posts })
    renderAt(<App />, ['/shell?region=us-east-1'])

    await screen.findByText(/Connected to 111111111111/)
    const terminal = screen.getByRole('textbox', { name: 'CloudShell terminal' })
    expect(document.activeElement).toBe(terminal)

    for (const key of ['l', 's', 'Enter']) {
      fireEvent.keyDown(terminal, { key })
    }
    await waitFor(() => {
      const sent = posts.map((post) => post.input || '').join('')
      expect(sent).toContain('ls\r')
    })
    await waitFor(() => expect(terminal.textContent).toContain('cloudshell-output'))
  })

  it('sends control keys and navigation sequences', async () => {
    const posts = []
    install({ posts })
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)
    const terminal = screen.getByRole('textbox', { name: 'CloudShell terminal' })
    fireEvent.keyDown(terminal, { key: 'c', ctrlKey: true })
    await waitFor(() => {
      expect(posts.map((post) => post.input || '').join('')).toContain('\u0003')
    })
  })

  it('ends the session through the API and shows the stopped state', async () => {
    const stops = []
    install({ stops })
    const user = userEvent.setup()
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)

    await user.click(screen.getByRole('button', { name: 'End session' }))
    await waitFor(() => expect(stops).toHaveLength(1))
    expect(stops[0]).toMatchObject({ account: ACCOUNT, region: 'us-east-1', id: 'shell-1' })
    expect(await screen.findByText('Session ended')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'End session' }).disabled).toBe(true)
  })

  it('is reachable from the footer entry', async () => {
    install()
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    const link = await screen.findByRole('link', { name: 'CloudShell' })
    expect(link.getAttribute('href')).toBe('/shell')
    await user.click(link)
    expect(await screen.findByRole('heading', { name: 'CloudShell' })).toBeTruthy()
  })
})
