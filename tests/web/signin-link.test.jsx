// A sign-in link names the account, so the IAM form opens ready to take a username.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import SignIn from '../../web/src/pages/SignIn'
import { renderAt } from './fixtures'

describe('sign-in link', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('opens the IAM form with the linked account filled in', async () => {
    renderAt(<SignIn />, ['/login?account=iamuicheck'])

    expect(await screen.findByText('IAM user sign in')).toBeTruthy()
    expect(screen.getByLabelText(/Account ID or alias/).value).toBe('iamuicheck')
  })

  it('opens the account chooser without an account link', async () => {
    renderAt(<SignIn />, ['/login'])

    expect(await screen.findByText('Sign In')).toBeTruthy()
    expect(screen.queryByText('IAM user sign in')).toBeNull()
  })

  it('loads the brand mark from the console root, not the emulator root', async () => {
    vi.stubEnv('BASE_URL', '/console/')
    renderAt(<SignIn />, ['/login'])

    const mark = await screen.findByAltText('Emuplane')
    expect(mark.getAttribute('src')).toBe('/console/emuplane.png')
  })
})
