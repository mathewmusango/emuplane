// The account dropdown offers the actions the console has, not AWS's whole menu.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TopBar from '../../web/src/components/TopBar'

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

  it('offers an icon size and applies it to the document', async () => {
    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))
    await user.click(screen.getByRole('button', { name: 'Large' }))

    expect(localStorage.getItem('emuplane:iconSize')).toBe('large')
    expect(document.documentElement.dataset.iconSize).toBe('large')
    expect(document.documentElement.style.getPropertyValue('--emu-icon-scale')).toBe('1.3')

    await user.click(screen.getByRole('button', { name: 'Medium' }))
    expect(document.documentElement.dataset.iconSize).toBe('medium')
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

    const user = userEvent.setup()
    render(<TopBar {...props} />)
    await user.click(screen.getByRole('button', { name: /123456789012/ }))

    expect(screen.queryByRole('button', { name: 'Switch Role' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Sign out all' }))

    const dialog = await screen.findByRole('dialog', { name: 'Sign out sessions' })
    await user.click(within(dialog).getByRole('button', { name: /^Sessions to end/ }))
    await user.click(await screen.findByRole('option', { name: 'Every session in this account' }))
    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }))

    await waitFor(() =>
      expect(posts.some((post) => post.url === '/api/auth/logout' && post.body?.scope === 'account')).toBe(true),
    )
    expect(replace.mock.calls[0][0]).toMatch(/\/logout$/)
  })
})
