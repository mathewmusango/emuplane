// A new tab (right-click Open in new tab) adopts the session the last active tab handed off.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import App from '../../web/src/App'
import { recentTabSession, setTabSession } from '../../web/src/identityStore'
import { RESPONSES, installFetch, renderAt } from './fixtures'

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

  it('a new tab with no pin adopts the handed-off session token, even after an identity switch', async () => {
    localStorage.setItem('emuplane:multi-session', 'on')
    // The switched identity's fresh token is not the older one in the identities list.
    localStorage.setItem(
      'emuplane:identities',
      JSON.stringify([
        {
          token: 'older-token',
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

  it('an existing pinned tab writes its session as the handoff on load', async () => {
    localStorage.setItem('emuplane:multi-session', 'on')
    sessionStorage.setItem('emuplane:tab-session', 'pinned-token')
    installFetch()
    renderAt(<App />, ['/kms/keys?region=us-east-1'])

    await waitFor(() =>
      expect(localStorage.getItem('emuplane:tab-handoff')).toBe('pinned-token'),
    )
  })
})

describe('a console page restored from the back-forward cache', () => {
  it('reads the session back instead of trusting the page the browser cached', async () => {
    let metas = 0
    installFetch({
      '/api/meta': () => {
        metas += 1
        return RESPONSES['/api/meta']
      },
    })
    renderAt(<App />, ['/kms/keys?region=us-east-1'])
    await waitFor(() => expect(metas).toBe(1))

    const restored = new Event('pageshow')
    restored.persisted = true
    window.dispatchEvent(restored)

    await waitFor(() => expect(metas).toBeGreaterThan(1))
  })
})
