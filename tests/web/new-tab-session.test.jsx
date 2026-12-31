// A new tab (right-click Open in new tab) adopts the session the last active tab handed off.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import App from '../../web/src/App'
import { recentTabSession, setTabSession } from '../../web/src/identityStore'
import { installFetch, renderAt } from './fixtures'

describe('new-tab session handoff', () => {
  afterEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('writes a handoff when the tab session is set and clears it with the same tab', () => {
    setTabSession('handoff-token')
    expect(recentTabSession()).toBe('handoff-token')
    setTabSession('')
    expect(recentTabSession()).toBe('')
  })

  it('a new tab with no pin adopts the handed-off session token', async () => {
    localStorage.setItem('emuplane:multi-session', 'on')
    localStorage.setItem(
      'emuplane:identities',
      JSON.stringify([
        {
          token: 'handoff-token',
          user: 'jdoe',
          alias: 'jdoe',
          account: '111111111111',
          role: 'root',
        },
      ]),
    )
    localStorage.setItem('emuplane:tab-handoff', 'handoff-token')
    installFetch()
    renderAt(<App />, ['/kms/keys?region=us-east-1'])

    await waitFor(() =>
      expect(sessionStorage.getItem('emuplane:tab-session')).toBe('handoff-token'),
    )
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some(
          ([, init]) => init?.headers?.['X-Emuplane-Session'] === 'handoff-token',
        ),
    ).toBe(true)
  })
})
