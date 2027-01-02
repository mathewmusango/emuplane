// A session change is a change of identity, not a reset of location.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import TopBar from '../../web/src/components/TopBar'
import { FALLBACK_NOTICE } from '../../web/src/returnTo'
import { installFetch, renderAt } from './fixtures'

const props = {
  me: { user: 'mathewmusango', account: '111111111111', role: 'root' },
  account: '111111111111',
  accountName: 'mathewmusango',
  accountAlias: 'mathewmusango',
  regions: ['us-east-1', 'us-west-2'],
  region: 'us-east-1',
  regionFixed: false,
  onRegion: () => {},
  serviceNames: [],
  servicesOpen: false,
  onToggleServices: () => {},
  onPickService: () => {},
  onNavigate: () => {},
  dark: false,
  onToggleTheme: () => {},
}

const OTHER = {
  token: 'other-token',
  user: 'musangomathew',
  account: '161418427515',
  role: 'root',
  alias: 'musangomathew',
}

const SWITCHED = {
  ok: true,
  token: 'other-token',
  mfa_required: false,
  user: 'musangomathew',
  account: '161418427515',
  alias: 'musangomathew',
  role: 'root',
}

// The bar reads the real address bar, so the test gives it one and watches where it leaves for.
let assign
let originalLocation

const at = (address) => {
  const [pathname, search = ''] = address.split('?')
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      href: `http://console${address}`,
      pathname,
      search: search ? `?${search}` : '',
      origin: 'http://console',
      assign,
    },
  })
}

const openMenu = () => {
  fireEvent.click(screen.getByRole('button', { name: /111111111111/ }))
}

describe('identity switch', () => {
  beforeEach(() => {
    originalLocation = window.location
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem('emuplane:multi-session', 'on')
    localStorage.setItem('emuplane:identities', JSON.stringify([OTHER]))
    assign = vi.fn()
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
  })

  it('marks the identity currently in use', () => {
    localStorage.setItem(
      'emuplane:identities',
      JSON.stringify([
        {
          token: 'current-token',
          user: 'mathewmusango',
          account: '111111111111',
          role: 'root',
          alias: 'mathewmusango',
        },
        OTHER,
      ]),
    )
    at('/iam/users')
    renderAt(<TopBar {...props} />, ['/iam/users'])

    openMenu()
    const current = screen.getByRole('menuitem', { name: /mathewmusango/ })
    const other = screen.getByRole('menuitem', { name: /musangomathew/ })
    expect(current.className).toMatch(/is-current/)
    expect(current.getAttribute('aria-current')).toBe('true')
    expect(current.textContent).toMatch(/Current/)
    expect(other.className).not.toMatch(/is-current/)
  })

  it('keeps every session in a list of its own, so a long one scrolls instead of the menu', () => {
    const many = Array.from({ length: 5 }, (_, index) => ({
      token: `token-${index}`,
      user: `user${index}`,
      account: `11111111111${index}`,
      role: 'root',
      alias: `account${index}`,
    }))
    localStorage.setItem('emuplane:identities', JSON.stringify(many))
    at('/iam/users')
    renderAt(<TopBar {...props} />, ['/iam/users'])

    openMenu()
    const list = document.querySelector('.topbar__identities')
    expect(list).toBeTruthy()
    expect(list.querySelectorAll('[role="menuitem"]')).toHaveLength(5)
    expect(screen.getByRole('menuitem', { name: /user4/ })).toBeTruthy()
  })

  it('returns to the page it was on', async () => {
    installFetch({ '/api/auth/switch': SWITCHED })
    at('/iam/users')
    renderAt(<TopBar {...props} />, ['/iam/users'])

    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /musangomathew/ }))

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/iam/users'))
  })

  it('pins the tab to the identity it switched to', async () => {
    installFetch({ '/api/auth/switch': SWITCHED })
    at('/iam/users')
    renderAt(<TopBar {...props} />, ['/iam/users'])

    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /musangomathew/ }))

    await waitFor(() =>
      expect(sessionStorage.getItem('emuplane:tab-session')).toBe('other-token'),
    )
    const call = vi
      .mocked(fetch)
      .mock.calls.find(([url]) => String(url).includes('/api/auth/switch'))
    expect(JSON.parse(call[1].body)).toEqual({ token: 'other-token', tab: true })
  })

  it('keeps the region in the URL, and asks about the page in that region', async () => {
    installFetch({ '/api/auth/switch': SWITCHED })
    at('/s3/buckets/logs-bucket?region=us-west-2')
    renderAt(<TopBar {...props} />, ['/s3/buckets/logs-bucket?region=us-west-2'])

    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /musangomathew/ }))

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('/s3/buckets/logs-bucket?region=us-west-2'),
    )
    const head = vi.mocked(fetch).mock.calls.find(([url]) =>
      String(url).startsWith('/api/s3/bucket-head'),
    )
    expect(String(head[0])).toContain('region=us-west-2')
  })

  it('lands on Home with a notice when this identity cannot open the page', async () => {
    installFetch({
      '/api/auth/switch': SWITCHED,
      '/api/s3/bucket-head': { ok: true, exists: false, status: 404, region: 'us-west-2' },
    })
    at('/s3/buckets/west-bucket?region=us-west-2')
    renderAt(<TopBar {...props} />, ['/s3/buckets/west-bucket?region=us-west-2'])

    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /musangomathew/ }))

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    expect(sessionStorage.getItem('emuplane:identity-notice')).toBe(FALLBACK_NOTICE)

    // The bar that lands on Home reads the notice and shows it once.
    at('/')
    renderAt(<TopBar {...props} />)
    expect(await screen.findByText(FALLBACK_NOTICE)).toBeTruthy()
    expect(sessionStorage.getItem('emuplane:identity-notice')).toBeNull()
  })

  it('falls back for a repository this identity does not have either', async () => {
    installFetch({
      '/api/auth/switch': SWITCHED,
      '/api/browse': { account: '161418427515', region: 'us-west-2', service: 'ecr', resources: [] },
    })
    at('/ecr/repositories/reports?region=us-west-2')
    renderAt(<TopBar {...props} />, ['/ecr/repositories/reports?region=us-west-2'])

    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /musangomathew/ }))

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    expect(sessionStorage.getItem('emuplane:identity-notice')).toBe(FALLBACK_NOTICE)
  })

  it('comes back to this page after a session is added', () => {
    const open = vi.fn(() => null)
    const onNavigate = vi.fn()
    vi.stubGlobal('open', open)
    at('/iam/users?region=us-west-2')
    renderAt(<TopBar {...props} onNavigate={onNavigate} />, ['/iam/users?region=us-west-2'])

    openMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add session' }))

    expect(open).toHaveBeenCalledWith(
      '/login?add=1&popup=1&next=%2Fiam%2Fusers%3Fregion%3Dus-west-2',
      'emuplane-add-session',
      expect.any(String),
    )
    // A blocked popup adds the session in this tab, still naming the page to come back to.
    expect(onNavigate).toHaveBeenCalledWith('/login?add=1&next=%2Fiam%2Fusers%3Fregion%3Dus-west-2')
  })
})
