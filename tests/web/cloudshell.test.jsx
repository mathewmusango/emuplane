// CloudShell: the terminal page starts a signed session, forwards keys and ends cleanly.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'

const install = ({ posts = [], stops = [], output = 'cloudshell-output\n', upload = null, io = null } = {}) => {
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
  if (io) overrides['/api/shell/io'] = io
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
    const footer = within(document.querySelector('#console-footer'))
    const entry = await footer.findByRole('button', { name: 'CloudShell' })
    await user.click(entry)
    const panel = await screen.findByRole('region', { name: 'CloudShell' })
    expect(screen.queryByRole('heading', { name: 'CloudShell' })).toBeNull()
    // The panel is fixed to the viewport, so it must hang off the shell rather than the
    // scrolling layout: anything inside the layout's content slot scrolls with the page.
    expect(panel.parentElement.className).toContain('console-shell')
    expect(document.querySelector('.console-offset').contains(panel)).toBe(false)
    expect(await screen.findByRole('textbox', { name: 'CloudShell terminal' })).toBeTruthy()
    const tab = within(panel).getByRole('link', { name: 'Open in new tab' })
    expect(tab.getAttribute('href')).toBe('/shell/full')
    expect(tab.getAttribute('target')).toBe('_blank')
    const grip = within(panel).getByRole('separator', { name: 'Resize CloudShell' })
    fireEvent.keyDown(grip, { key: 'ArrowUp' })
    await waitFor(() => expect(panel.style.height).toBe('352px'))
    await user.click(within(panel).getByRole('button', { name: 'Minimize' }))
    expect(await screen.findByRole('region', { name: 'CloudShell minimized' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'CloudShell' })).toBeNull()
  })

  it('docks the panel from the top bar icon, beside the separator and the theme switch', async () => {
    install()
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    await screen.findByRole('navigation', { name: 'Console navigation' })

    const bar = document.querySelector('#topbar')
    const icon = within(bar).getByRole('button', { name: 'CloudShell' })
    expect(icon.getAttribute('aria-pressed')).toBe('false')
    expect(icon.nextElementSibling.tagName).toBe('SPAN')
    await user.click(icon)

    expect(await screen.findByRole('region', { name: 'CloudShell' })).toBeTruthy()
    expect(icon.getAttribute('aria-pressed')).toBe('true')
    expect(icon.className).toContain('is-active')
    await user.click(icon)
    expect(screen.queryByRole('region', { name: 'CloudShell' })).toBeNull()
  })

  it('spans the window by default and drags its left and right edges to set the width', async () => {
    install()
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    await screen.findByRole('navigation', { name: 'Console navigation' })
    await user.click(
      within(document.querySelector('#console-footer')).getByRole('button', {
        name: 'CloudShell',
        exact: true,
      }),
    )
    const panel = await screen.findByRole('region', { name: 'CloudShell' })
    expect(panel.style.left).toBe('')
    expect(panel.style.right).toBe('')

    const left = within(panel).getByRole('separator', { name: 'Resize CloudShell from the left' })
    const right = within(panel).getByRole('separator', { name: 'Resize CloudShell from the right' })
    fireEvent.keyDown(left, { key: 'ArrowRight' })
    fireEvent.keyDown(right, { key: 'ArrowLeft' })
    await waitFor(() => {
      expect(panel.style.left).toBe('24px')
      expect(panel.style.right).toBe('24px')
    })
    expect(localStorage.getItem('emuplane:cloudshell-insets')).toBe('{"left":24,"right":24}')

    fireEvent.keyDown(left, { key: 'ArrowLeft' })
    fireEvent.keyDown(right, { key: 'ArrowRight' })
    await waitFor(() => {
      expect(panel.style.left).toBe('')
      expect(panel.style.right).toBe('')
    })
  })

  it('gives the page trailing space while the panel is docked so its last rows can scroll clear', async () => {
    install()
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    await screen.findByRole('navigation', { name: 'Console navigation' })
    const host = document.querySelector('.console-shell')
    expect(host.style.getPropertyValue('--cloudshell-height')).toBe('')

    await user.click(
      within(document.querySelector('#console-footer')).getByRole('button', {
        name: 'CloudShell',
        exact: true,
      }),
    )
    await screen.findByRole('region', { name: 'CloudShell' })
    expect(host.style.getPropertyValue('--cloudshell-height')).toMatch(/px$/)

    await user.click(screen.getByRole('button', { name: 'Minimize', exact: true }))
    await waitFor(() =>
      expect(host.style.getPropertyValue('--cloudshell-height')).toBe(''),
    )
  })

  it('opens the terminal full width in a new tab, keeping the top bar and footer', async () => {
    install()
    renderAt(<App />, ['/shell/full?region=us-east-1'])

    expect(await screen.findByRole('textbox', { name: 'CloudShell terminal' })).toBeTruthy()
    expect(await screen.findByText(/Connected to 111111111111/)).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Console navigation' })).toBeNull()
    expect(document.querySelector('#topbar')).toBeTruthy()
    expect(document.querySelector('#console-footer')).toBeTruthy()
  })

  it('restarts and ends the session from the new-tab view without closing the tab', async () => {
    const stops = []
    install({ stops })
    const close = vi.spyOn(window, 'close').mockImplementation(() => {})
    const user = userEvent.setup()
    renderAt(<App />, ['/shell/full?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Restart session' }))
    await waitFor(() => expect(stops.length).toBe(1))
    expect(await screen.findByText(/Connected to 111111111111/)).toBeTruthy()
    expect(close).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'End session' }))
    await waitFor(() => expect(stops.length).toBe(2))
    expect(await screen.findByText('Session ended')).toBeTruthy()
    expect(close).not.toHaveBeenCalled()
  })

  it('treats a session the shell no longer serves as ended rather than an error', async () => {
    install({
      io: () => {
        throw new Error('no such CloudShell session (request ID: 7d1f)')
      },
    })
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)

    await waitFor(() => expect(screen.getByText('Session ended')).toBeTruthy())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/no such CloudShell session/)).toBeNull()
  })

  it('drops a late answer from a session that was ended while the call was on the wire', async () => {
    let resolveIo
    const pending = new Promise((resolve) => {
      resolveIo = resolve
    })
    const stops = []
    install({ stops, io: () => pending })
    const user = userEvent.setup()
    renderAt(<App />, ['/shell?region=us-east-1'])
    await screen.findByText(/Connected to 111111111111/)

    fireEvent.keyDown(screen.getByRole('textbox', { name: 'CloudShell terminal' }), { key: 'l' })
    await user.click(screen.getByRole('button', { name: 'End session' }))
    await waitFor(() => expect(stops.length).toBe(1))

    resolveIo({ output: '', alive: false, exit: 1, error: 'session not found' })
    await waitFor(() => expect(screen.getByText('Session ended')).toBeTruthy())
    expect(screen.queryByText('session not found')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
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
