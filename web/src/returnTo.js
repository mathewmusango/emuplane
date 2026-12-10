// Where an identity change lands: the page that was open, or Home with a one-line notice when the new identity cannot open it.

import { api } from './api'
import { consoleRoute, consoleUrl } from './consoleUrl'

const NOTICE_KEY = 'emuplane:identity-notice'

export const FALLBACK_NOTICE =
  'That page is not available to this identity, so the console opened Home.'

/** The address bar as a console path: `pathname + search`, with the mount prefix removed. */
export const returnTo = (location = window.location) =>
  `${consoleRoute(location.pathname)}${location.search || ''}`

/** A landing is a path inside the console only, never another origin. */
export const safePath = (value) =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/'

/** A sign-in link carries the page it was opened from, so the flow comes back to it. */
export const signInPath = (path, params = {}) => {
  const search = new URLSearchParams(params)
  search.set('next', safePath(path))
  return `/login?${search.toString()}`
}

export const signInUrl = (path, params = {}) => consoleUrl(signInPath(path, params))

/** The one-line notice Home shows when a page could not be restored; the bar reads it once. */
export const noteFallback = (text = FALLBACK_NOTICE) => {
  try {
    sessionStorage.setItem(NOTICE_KEY, text)
  } catch {
    // storage denied: the notice is lost, the landing is not
  }
}

export const takeFallbackNote = () => {
  try {
    const text = sessionStorage.getItem(NOTICE_KEY) || ''
    sessionStorage.removeItem(NOTICE_KEY)
    return text
  } catch {
    return ''
  }
}

const searchOf = (target) => new URLSearchParams((target.split('?')[1] || ''))

/** A deep link that names one resource is the shape a switch can check before it lands. */
export const canOpen = async (target, { account, region } = {}) => {
  const path = safePath(target).split('?')[0]
  const wanted = searchOf(target).get('region') || region || ''
  if (!account || !wanted) return true
  try {
    const bucket = /^\/s3\/buckets\/([^/]+)$/.exec(path)
    if (bucket) {
      const answer = await api.headBucket(account, wanted, decodeURIComponent(bucket[1]))
      return answer?.exists !== false
    }
    const repository = /^\/ecr\/repositories\/([^/]+)$/.exec(path)
    if (repository) {
      const answer = await api.browse(account, wanted, 'ecr')
      const name = decodeURIComponent(repository[1])
      return (answer?.resources || []).some((item) => item.name === name)
    }
  } catch {
    // A check that cannot answer leaves the page to report its own state: a switch never guesses.
    return true
  }
  return true
}

/** Where the switch lands: the page when this identity can open it, Home with the notice when it cannot. */
export const landingAfter = async (target, session) =>
  (await canOpen(target, session))
    ? { path: safePath(target) }
    : { path: '/', notice: FALLBACK_NOTICE }
