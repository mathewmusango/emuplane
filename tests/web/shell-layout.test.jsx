// The shell keeps navigation usable when collapsed and lets the reader size the icons.

import { beforeEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-icon-size')
  document.documentElement.style.removeProperty('--emu-icon-scale')
  installFetch()
})

describe('console shell', () => {
  it('collapses the sidebar to an icon rail instead of hiding it', async () => {
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    const nav = await screen.findByRole('navigation', { name: 'Console navigation' })

    await user.click(screen.getByRole('button', { name: 'Collapse navigation' }))
    expect(await screen.findByRole('button', { name: 'Expand navigation' })).toBeTruthy()
    expect(within(nav).getByRole('link', { name: 'File Systems' })).toBeTruthy()
    expect(document.querySelector('[class*="disable-body-scroll"]')).toBeTruthy()
    expect(document.querySelector('.console-layout').className).toContain(
      'console-layout--collapsed',
    )
    expect(document.querySelector('.side-nav').className).toContain('root--collapsed')

    await user.click(screen.getByRole('button', { name: 'Expand navigation' }))
    expect(screen.queryByRole('button', { name: 'Expand navigation' })).toBeNull()
    expect(document.querySelector('.console-layout').className).not.toContain(
      'console-layout--collapsed',
    )
  })

  it('keeps the shell mounted while the route changes', async () => {
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    const nav = await screen.findByRole('navigation', { name: 'Console navigation' })
    const chip = document.querySelector('button.topbar__chip')
    expect(chip).toBeTruthy()
    await user.click(within(nav).getByRole('link', { name: 'All services' }))
    expect(await screen.findByText('Services by category')).toBeTruthy()
    expect(document.querySelector('button.topbar__chip')).toBe(chip)
  })

  it('navigates the sidebar link itself through the router instead of a full page load', async () => {
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    const nav = await screen.findByRole('navigation', { name: 'Console navigation' })
    const link = within(nav).getByRole('link', { name: 'All services' })
    expect(link.getAttribute('href')).toMatch(/\/services$/)
    let prevented = null
    const onClick = (event) => {
      prevented = event.defaultPrevented
    }
    document.addEventListener('click', onClick)
    try {
      await user.click(link)
    } finally {
      document.removeEventListener('click', onClick)
    }
    expect(await screen.findByText('Services by category')).toBeTruthy()
    expect(prevented).toBe(true)
  })

  it('pins a persistent footer below the scrolling content on both nav shapes', async () => {
    const first = renderAt(<App />, ['/s3/home?region=us-east-1'])
    await screen.findByRole('navigation', { name: 'Console navigation' })
    const shell = document.querySelector('.console-shell')
    const offset = document.querySelector('.console-offset')
    const footer = document.getElementById('console-footer')
    expect(shell).toBeTruthy()
    expect(footer.tagName).toBe('FOOTER')
    expect(shell.contains(offset)).toBe(true)
    expect(shell.contains(footer)).toBe(true)
    expect(offset.contains(footer)).toBe(false)
    expect(shell.lastElementChild).toBe(footer)
    expect(document.querySelector('[class*="disable-body-scroll"]')).toBeTruthy()
    expect(footer.textContent).toContain('Emuplane 0.7.0')
    first.unmount()

    renderAt(<App />, ['/'])
    expect(await screen.findByText(/Emuplane is the control plane/)).toBeTruthy()
    const nav = await screen.findByRole('navigation', { name: 'Console navigation' })
    expect(within(nav).getByRole('link', { name: 'Account' })).toBeTruthy()
    expect(within(nav).getByRole('link', { name: 'About' })).toBeTruthy()
    expect(document.getElementById('console-footer')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Request inspector' })).toBeTruthy()
  })

  it('opens the request inspector from the footer through the router', async () => {
    installFetch({ '/api/traffic': { entries: [], latest: 0, capacity: 500, buffered: 0 } })
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/home?region=us-east-1'])
    await screen.findByRole('navigation', { name: 'Console navigation' })
    const link = screen.getByRole('link', { name: 'Request inspector' })
    expect(link.getAttribute('href')).toBe('/traffic')
    expect(link.getAttribute('aria-label')).toBe('Request inspector')
    expect(link.tabIndex).toBeGreaterThanOrEqual(0)
    link.focus()
    expect(document.activeElement).toBe(link)

    let prevented = null
    const onClick = (event) => {
      prevented = event.defaultPrevented
    }
    document.addEventListener('click', onClick)
    try {
      await user.click(link)
    } finally {
      document.removeEventListener('click', onClick)
    }
    expect(await screen.findByRole('heading', { name: 'Request inspector' })).toBeTruthy()
    expect(prevented).toBe(true)
  })

  it('keeps the collapsed rail after moving to another service', async () => {
    const user = userEvent.setup()
    const first = renderAt(<App />, ['/s3/home?region=us-east-1'])
    await screen.findByRole('navigation', { name: 'Console navigation' })
    await user.click(screen.getByRole('button', { name: 'Collapse navigation' }))
    expect(localStorage.getItem('emuplane:navCollapsed')).toBe('1')
    first.unmount()

    renderAt(<App />, ['/iam/dashboard?region=us-east-1'])
    expect(await screen.findByRole('button', { name: 'Expand navigation' })).toBeTruthy()
    expect(document.querySelector('.console-layout').className).toContain(
      'console-layout--collapsed',
    )
  })
})
