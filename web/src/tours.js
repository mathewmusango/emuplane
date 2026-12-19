// The console's guided tours: every step points at a stable `data-tour` target, and a tour runs
// once for a new visitor or once for an upgrade that introduced it.

export const TOUR_STORAGE_KEY = 'emuplane:tour:v1'

export const TOURS = [
  {
    id: 'onboarding',
    introduced: null,
    title: 'Welcome to Emuplane',
    steps: [
      {
        target: '[data-tour="topbar-services"]',
        title: 'Service menu',
        body: 'Open the grid to reach every service console this installation answers.',
      },
      {
        target: '[data-tour="topbar-search"]',
        title: 'Search',
        body: 'Type a service name to jump to it; Enter opens the first match.',
      },
      {
        target: '[data-tour="topbar-region"]',
        title: 'Region',
        body: 'The pages show the region chosen here, and every link carries it.',
      },
      {
        target: '[data-tour="topbar-account"]',
        title: 'Account menu',
        body: 'The account ID, icon size, documentation switch and multi-session support live here.',
      },
      {
        target: '[data-tour="footer-shell"]',
        title: 'CloudShell',
        body: 'A terminal in the browser, signed as this account with short-lived credentials.',
      },
      {
        target: '[data-tour="footer-traffic"]',
        title: 'Request inspector',
        body: 'Every request the console makes, with the operation it reached.',
      },
      {
        target: '[data-tour="footer-tour"]',
        title: 'Take the tour again',
        body: 'Replay this guide from here whenever you want.',
      },
    ],
  },
  {
    id: 'whats-new-0.17.0',
    introduced: '0.17.0',
    title: "What's new in 0.17.0",
    steps: [
      {
        target: '[data-tour="footer-shell"]',
        title: 'CloudShell',
        body: 'Run AWS CLI commands in a browser terminal signed with one-hour credentials.',
      },
      {
        target: '[data-tour="topbar-services"]',
        title: 'New consoles',
        body: 'ACM, Route 53, CloudFront and API Gateway now have console pages; they are in the service menu.',
      },
      {
        target: '[data-tour="footer-traffic"]',
        title: 'Request inspector',
        body: 'Follow the console requests end to end, including the ones it sends through the gateway.',
      },
    ],
  },
]

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)/

export function compareVersions(left, right) {
  const a = SEMVER.exec(String(left || '').trim())
  const b = SEMVER.exec(String(right || '').trim())
  if (!a || !b) return 0
  for (let part = 1; part <= 3; part += 1) {
    const diff = Number(a[part]) - Number(b[part])
    if (diff) return diff < 0 ? -1 : 1
  }
  return 0
}

export function parseTourState(raw) {
  if (!raw) return null
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    return {
      lastSeen: typeof value.lastSeen === 'string' ? value.lastSeen : null,
      seen: Array.isArray(value.seen) ? value.seen.filter((id) => typeof id === 'string') : [],
      optedOut: value.optedOut === true,
    }
  } catch {
    return null
  }
}

export function loadTourState(storage = globalThis.localStorage) {
  try {
    return parseTourState(storage?.getItem(TOUR_STORAGE_KEY))
  } catch {
    return null
  }
}

export function saveTourState(state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(TOUR_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // storage denied: the tour simply shows again next visit
  }
}

// Fresh state (nothing stored) gets onboarding; a stored state gets the tours introduced after the
// version it last saw, bounded by the running version so a tour for a later release waits.
export function pendingTours(state, version) {
  if (!state) return TOURS.filter((tour) => !tour.introduced)
  if (state.optedOut) return []
  if (!state.lastSeen) {
    return TOURS.filter((tour) => !tour.introduced && !state.seen.includes(tour.id))
  }
  if (compareVersions(state.lastSeen, version) >= 0) return []
  return TOURS.filter(
    (tour) =>
      tour.introduced &&
      compareVersions(tour.introduced, state.lastSeen) > 0 &&
      compareVersions(tour.introduced, version) <= 0 &&
      !state.seen.includes(tour.id),
  )
}

// The version is stamped only once no tour from that upgrade is left waiting.
export function recordTour(state, { id, version = null, lastSeen = false, optedOut = false }) {
  const current = state || { lastSeen: null, seen: [], optedOut: false }
  const seen = current.seen.includes(id) ? current.seen : [...current.seen, id]
  return {
    lastSeen: lastSeen && version ? version : current.lastSeen,
    seen,
    optedOut: optedOut || current.optedOut,
  }
}
