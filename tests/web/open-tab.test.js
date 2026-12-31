// Opening a console page in a new tab carries this tab's pinned session.
import { describe, expect, it, vi } from 'vitest'
import { openTab } from '../../web/src/openTab'

describe('openTab', () => {
  it('copies the tab session and region into the new tab and navigates it', () => {
    sessionStorage.setItem('emuplane:tab-session', 'pinned-token')
    sessionStorage.setItem('emuplane:region', 'eu-west-1')
    const store = new Map()
    let assigned = ''
    const win = {
      opener: {},
      sessionStorage: { setItem: (key, value) => store.set(key, value) },
      location: { assign: (url) => { assigned = url } },
    }
    const spy = vi.spyOn(window, 'open').mockReturnValue(win)
    openTab('https://emuplane.example.com/console/kms/keys?region=us-east-1')
    expect(store.get('emuplane:tab-session')).toBe('pinned-token')
    expect(store.get('emuplane:region')).toBe('eu-west-1')
    expect(win.opener).toBe(null)
    expect(assigned).toBe('https://emuplane.example.com/console/kms/keys?region=us-east-1')
    spy.mockRestore()
    sessionStorage.clear()
  })
})
