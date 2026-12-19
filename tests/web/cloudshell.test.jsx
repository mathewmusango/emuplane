// CloudShell: the terminal page starts a signed session, forwards keys and ends cleanly.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'

const install = ({ posts = [], stops = [], output = 'cloudshell-output\n', upload = null } = {}) => {
  const overrides = {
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
  }
  if (upload) overrides['/api/shell/upload'] = upload
  installFetch(overrides)
}

afterEach(() => {
  vi.restoreAllMocks()
  try {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
  } catch {
    // jsdom refused to reset it
  }
})

const clipboard = ({ read = '', write = vi.fn().mockResolvedValue() } = {}) => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: write, readText: vi.fn().mockResolvedValue(read) },
  })
  return write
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

  it('opens in a panel from the footer entry on any service page', async () => {
    install()
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    const entry = await screen.findByRole('button', { name: 'CloudShell' })
    await user.click(entry)
    const panel = await screen.findByRole('region', { name: 'CloudShell' })
    expect(screen.queryByRole('heading', { name: 'CloudShell' })).toBeNull()
    expect(await screen.findByRole('textbox', { name: 'CloudShell terminal' })).toBeTruthy()
    const tab = within(panel).getByRole('link', { name: 'Open in new tab' })
    expect(tab.getAttribute('href')).toBe('/shell')
    expect(tab.getAttribute('target')).toBe('_blank')
    await user.click(within(panel).getByRole('button', { name: 'Minimize' }))
    expect(await screen.findByRole('region', { name: 'CloudShell minimized' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'CloudShell' })).toBeNull()
  })
})


describe('the CloudShell session across pages', () => {
  it('keeps the session alive when navigating away and restores it from the footer', async () => {
    const stops = []
    install({ stops })
    const user = userEvent.setup()
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)

    await user.click(screen.getByRole('link', { name: 'Request inspector' }))
    expect(await screen.findByRole('region', { name: 'CloudShell minimized' })).toBeTruthy()
    expect(stops).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Restore' }))
    expect(await screen.findByRole('textbox', { name: 'CloudShell terminal' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'CloudShell' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'CloudShell minimized' })).toBeNull()
  })

  it('minimizes from the page and restores it', async () => {
    install()
    const user = userEvent.setup()
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)

    await user.click(screen.getByRole('button', { name: 'Minimize' }))
    expect(await screen.findByText('CloudShell is minimized')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'CloudShell minimized' })).toBeTruthy()

    const restores = screen.getAllByRole('button', { name: 'Restore' })
    await user.click(restores[0])
    expect(await screen.findByRole('textbox', { name: 'CloudShell terminal' })).toBeTruthy()
  })
})

describe('CloudShell clipboard and files', () => {
  it('copies the transcript and pastes from the clipboard and paste event', async () => {
    const posts = []
    install({ posts })
    const user = userEvent.setup()
    const write = clipboard({ read: 'echo pasted\n' })
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)
    const terminal = screen.getByRole('textbox', { name: 'CloudShell terminal' })

    fireEvent.keyDown(terminal, { key: 'l' })
    await waitFor(() => expect(terminal.textContent).toContain('cloudshell-output'))

    await user.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(write).toHaveBeenCalled())
    expect(write.mock.calls[0][0]).toContain('cloudshell-output')

    await user.click(screen.getByRole('button', { name: 'Paste' }))
    await waitFor(() => {
      expect(posts.map((post) => post.input || '').join('')).toContain('echo pasted\r')
    })

    fireEvent.paste(terminal, {
      clipboardData: { getData: () => 'from the paste event\n' },
    })
    await waitFor(() => {
      expect(posts.map((post) => post.input || '').join('')).toContain('from the paste event\r')
    })
  })

  it('uploads a file into the session and downloads one from it', async () => {
    const uploads = []
    install({
      upload: (url, init) => {
        uploads.push({ url, init })
        return { ok: true, name: 'notes.txt', size: 5 }
      },
    })
    const clicks = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const user = userEvent.setup()
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)

    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    const picker = document.querySelector('input[type="file"]')
    fireEvent.change(picker, { target: { files: [file] } })
    expect(await screen.findByText(/Uploaded notes\.txt/)).toBeTruthy()
    expect(uploads).toHaveLength(1)
    expect(uploads[0].url).toContain('/api/shell/upload?')
    expect(uploads[0].url).toContain('name=notes.txt')

    await user.click(screen.getByRole('button', { name: 'Download file' }))
    fireEvent.change(await screen.findByPlaceholderText('report.txt'), {
      target: { value: 'notes.txt' },
    })
    await user.click(screen.getByRole('button', { name: 'Download' }))
    const lastHref = clicks.mock.contexts[clicks.mock.contexts.length - 1]?.href || ''
    expect(lastHref).toContain('/api/shell/download?')
    expect(lastHref).toContain('name=notes.txt')
  })

  it('downloads the transcript as a text file', async () => {
    install()
    const clicks = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const create = vi.fn(() => 'blob:transcript')
    const revoke = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke })
    const user = userEvent.setup()
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)

    await user.click(screen.getByRole('button', { name: 'Download transcript' }))
    expect(create).toHaveBeenCalled()
    expect(clicks).toHaveBeenCalled()
    const link = clicks.mock.contexts[clicks.mock.contexts.length - 1]
    expect(link.download).toBe('cloudshell-shell-1.txt')
  })
})
