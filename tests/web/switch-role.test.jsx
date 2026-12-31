// The Switch Role entry in the account menu and its standalone page.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import TopBar from '../../web/src/components/TopBar'
import { installFetch, renderAt } from './fixtures'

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

describe('Switch Role', () => {
  it('sits beside Add session in the account menu and opens its page in a new tab', () => {
    localStorage.setItem('emuplane:multi-session', 'on')
    const targets = []
    const opened = vi.spyOn(window, 'open').mockImplementation(() => ({
      opener: null,
      sessionStorage: { setItem: () => {} },
      location: { assign: (url) => targets.push(url) },
    }))
    render(<TopBar {...props} />)
    fireEvent.click(screen.getByRole('button', { name: /123456789012/ }))

    const addSession = screen.getByRole('button', { name: 'Add session' })
    const switchRole = screen.getByRole('button', { name: 'Switch Role' })
    expect(addSession.parentElement).toBe(switchRole.parentElement)
    expect(addSession.parentElement.className).toContain('topbar__footer-row--actions')

    fireEvent.click(switchRole)
    expect(opened).toHaveBeenCalledWith('', '_blank')
    expect(targets[0]).toContain('/switch-role')
    opened.mockRestore()
    localStorage.clear()
  })

  it('renders the AWS Switch Role form with the unavailable note', async () => {
    installFetch()
    renderAt(<App />, ['/switch-role?region=us-east-1'])

    expect(await screen.findByRole('heading', { name: 'Switch Role', level: 1 })).toBeTruthy()
    expect(screen.getByText('Switching roles is not available in this emulator')).toBeTruthy()
    expect(screen.getByText('Account ID')).toBeTruthy()
    expect(screen.getByText('IAM role name')).toBeTruthy()
    expect(screen.getByText('Display name - optional')).toBeTruthy()
    expect(screen.getByText('Display color - optional')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Switch Role' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Display color - optional/ }))
    expect(await screen.findByText('Orange')).toBeTruthy()
    expect(document.querySelectorAll('.switch-role__swatch').length).toBeGreaterThanOrEqual(6)
  })
})
