// Opening a console page in a new tab keeps the same per-tab session (and region/account) as this one.
const KEYS = ['emuplane:tab-session', 'emuplane:region', 'emuplane:account', 'emuplane:identity']

export function openTab(url) {
  let win
  try {
    win = window.open('', '_blank')
  } catch {
    win = null
  }
  if (!win) {
    window.location.assign(url)
    return null
  }
  try {
    for (const key of KEYS) {
      const value = sessionStorage.getItem(key)
      if (value !== null) win.sessionStorage.setItem(key, value)
    }
  } catch {
    // storage denied: the new tab falls back to the shared cookie
  }
  try {
    win.opener = null
  } catch {
    // older browsers refuse writing opener; the tab still has the copied session
  }
  win.location.assign(url)
  return win
}
