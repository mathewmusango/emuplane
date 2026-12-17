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
