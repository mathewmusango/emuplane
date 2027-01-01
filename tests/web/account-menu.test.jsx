// The account dropdown offers the actions the console has, not AWS's whole menu.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TopBar from '../../web/src/components/TopBar'

const left = () =>
  JSON.parse(localStorage.getItem('emuplane:identities') || '[]').map((item) => item.account)

const props = {
  me: { user: 'root', account: '123456789012' },
  account: '123456789012',
  accountName: 'acme',
  accountAlias: 'acme',
  regions: ['us-east-1'],
  region: 'us-east-1',
  onRegion: () => {},
  serviceNames: [],
  servicesOpen: false,
  onToggleServices: () => {},
  onPickService: () => {},
  onNavigate: () => {},
  dark: false,
  onToggleTheme: () => {},
}

describe('account menu', () => {
  it('offers the actions the console has, and not the ones it does not', () => {
    render(<TopBar {...props} />)
    fireEvent.click(screen.getByRole('button', { name: /123456789012/ }))

    expect(screen.getByRole('menuitem', { name: 'Account' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Security credentials' })).toBeTruthy()

    // Both pointed at the About page, which says nothing about quotas or billing.
    expect(screen.queryByRole('menuitem', { name: 'Service quotas' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Billing and Cost Management' })).toBeNull()
  })

  it('offers an icon size slider that scales the document', async () => {
    localStorage.removeItem('emuplane:iconSize')
    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    const slider = screen.getByRole('slider', { name: 'Icon size' })
    fireEvent.change(slider, { target: { value: '1.6' } })

    expect(localStorage.getItem('emuplane:iconSize')).toBe('1.6')
    expect(document.documentElement.dataset.iconSize).toBe('1.6')
    expect(document.documentElement.style.getPropertyValue('--emu-icon-scale')).toBe('1.6')

    fireEvent.change(slider, { target: { value: '2.5' } })
    expect(document.documentElement.dataset.iconSize).toBe('2')
    localStorage.clear()
  })

  it('offers a text size slider that scales the document', async () => {
    localStorage.removeItem('emuplane:fontScale')
    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    const slider = screen.getByRole('slider', { name: 'Text size' })
    fireEvent.change(slider, { target: { value: '1.2' } })

    expect(localStorage.getItem('emuplane:fontScale')).toBe('1.2')
    expect(document.documentElement.style.getPropertyValue('--emu-font-scale')).toBe('1.2')

    fireEvent.change(slider, { target: { value: '3' } })
    expect(document.documentElement.style.getPropertyValue('--emu-font-scale')).toBe('1.4')
    localStorage.clear()
  })

  it('offers a service documentation switch in the account menu', async () => {
    localStorage.removeItem('emuplane:documentation:global')
    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    const toggle = screen.getByRole('switch', { name: 'Service documentation' })
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    await user.click(toggle)
    expect(localStorage.getItem('emuplane:documentation:global')).toBe('off')
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    localStorage.clear()
  })
})

describe('signing out', () => {
  it('hides Switch Role and signs out every session in the account from the dialog', async () => {
    const posts = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        posts.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null })
        return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) }
      }),
    )
    const replace = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, replace, assign: vi.fn() },
    })

    // Two signed-in identities in one account: the switch list is what Sign out all acts on.
    localStorage.setItem('emuplane:multi-session', 'on')
    localStorage.setItem(
      'emuplane:identities',
      JSON.stringify([
        { token: 'one', user: 'root', alias: 'acme', account: '123456789012', role: 'root' },
        { token: 'two', user: 'jdoe', alias: 'acme', account: '123456789012', role: 'iam' },
      ]),
    )

    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))

    expect(screen.queryByRole('button', { name: 'Switch Role' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Sign out all' }))

    const scopes = await screen.findByRole('group', { name: 'Sign out all sessions' })
    expect(within(scopes).getByRole('button', { name: 'Every signed-in session of this user' })).toBeTruthy()
    expect(within(scopes).getByRole('button', { name: 'Cancel' })).toBeTruthy()
    await user.click(
      within(scopes).getByRole('button', { name: 'Every signed-in session of this account' }),
    )

    await waitFor(() =>
      expect(posts.some((post) => post.url === '/api/auth/logout' && post.body?.scope === 'account')).toBe(true),
    )
    expect(replace.mock.calls[0][0]).toMatch(/\/logout$/)
  })
})

describe('Sign out all', () => {
  it('is offered only with multi-session on and more than one signed-in identity', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    expect(screen.queryByRole('button', { name: 'Sign out all' })).toBeNull()
    unmount()
    localStorage.clear()

    localStorage.setItem('emuplane:multi-session', 'on')
    localStorage.setItem(
      'emuplane:identities',
      JSON.stringify([
        { token: 'one', user: 'root', alias: 'acme', account: '123456789012', role: 'root' },
      ]),
    )
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    expect(screen.queryByRole('button', { name: 'Sign out all' })).toBeNull()
    localStorage.clear()
  })

  it('drops the signed-out identity from the switch list', async () => {
    localStorage.setItem('emuplane:multi-session', 'on')
    localStorage.setItem(
      'emuplane:identities',
      JSON.stringify([
        { token: 'one', user: 'root', alias: 'acme', account: '123456789012', role: 'root' },
        { token: 'two', user: 'root', alias: 'other', account: '210987654321', role: 'root' },
      ]),
    )
    sessionStorage.setItem('emuplane:tab-session', 'one')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, text: async () => '{"ok":true}' })),
    )
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, replace: vi.fn(), assign: vi.fn() },
    })

    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() => {
      const left = JSON.parse(localStorage.getItem('emuplane:identities') || '[]')
      expect(left.map((item) => item.account)).toEqual(['210987654321'])
    })
    expect(sessionStorage.getItem('emuplane:tab-session')).toBeNull()
    localStorage.clear()
    sessionStorage.clear()
  })
})

describe('signing out one identity while others are signed in', () => {
  it('carries on as the next signed-in identity instead of the sign-in screen', async () => {
    localStorage.setItem('emuplane:multi-session', 'on')
    localStorage.setItem(
      'emuplane:identities',
      JSON.stringify([
        { token: 'one', user: 'root', alias: 'acme', account: '123456789012', role: 'root' },
        { token: 'two', user: 'root', alias: 'other', account: '210987654321', role: 'root' },
      ]),
    )
    sessionStorage.setItem('emuplane:tab-session', 'one')
    const posts = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        posts.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null })
        if (String(url) === '/api/auth/switch') {
          return {
            ok: true,
            status: 200,
            text: async () =>
              JSON.stringify({
                token: 'two',
                user: 'root',
                alias: 'other',
                account: '210987654321',
                role: 'root',
              }),
          }
        }
        return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) }
      }),
    )
    const replace = vi.fn()
    const assign = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, replace, assign },
    })

    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() => expect(assign).toHaveBeenCalled())
    expect(posts.map((post) => post.url)).toEqual(['/api/auth/logout', '/api/auth/switch'])
    expect(posts[1].body).toEqual({ token: 'two' })
    expect(assign.mock.calls[0][0]).not.toMatch(/\/login$/)
    expect(replace).not.toHaveBeenCalled()
    expect(left()).toEqual(['210987654321'])
    localStorage.clear()
    sessionStorage.clear()
  })

  it('lands on the sign-in screen when no identity is left', async () => {
    localStorage.setItem('emuplane:multi-session', 'on')
    localStorage.setItem(
      'emuplane:identities',
      JSON.stringify([
        { token: 'one', user: 'root', alias: 'acme', account: '123456789012', role: 'root' },
      ]),
    )
    sessionStorage.setItem('emuplane:tab-session', 'one')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) })),
    )
    const replace = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, replace, assign: vi.fn() },
    })

    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace.mock.calls[0][0]).toMatch(/\/logout$/)
    expect(localStorage.getItem('emuplane:multi-session')).toBeNull()
    localStorage.clear()
    sessionStorage.clear()
  })
})
