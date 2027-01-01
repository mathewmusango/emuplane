import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { configureTelemetry } from './telemetry'
import { adoptTabHandoff, multiSessionEnabled, setTabSession, tabSession } from './identityStore'

import { useLocation } from 'react-router-dom'

const SessionContext = createContext(null)
const REGION_KEY = 'emuplane:region'
const ACCOUNT_KEY = 'emuplane:account'
const IDENTITY_KEY = 'emuplane:identity'

// Routes that exist without a session: `/api/meta` can only answer 401 there, so the console must not ask for it.
const SIGNED_OUT_ROUTES = ['/login', '/signin', '/forgot', '/reset']

export const useSession = () => useContext(SessionContext)

export function SessionProvider({ children }) {
  const location = useLocation()
  const signedOut = SIGNED_OUT_ROUTES.includes(location.pathname)
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  // The address bar wins over the stored region, so a copied link opens where it was copied.
  const [region, setRegionState] = useState(
    () =>
      new URLSearchParams(location.search).get('region') ||
      sessionStorage.getItem(REGION_KEY) ||
      'us-east-1',
  )
  const [account, setAccountState] = useState(
    () => sessionStorage.getItem(ACCOUNT_KEY) || '',
  )

  const refresh = useCallback(async () => {
    try {
      adoptTabHandoff()
      const next = await api.meta()
      configureTelemetry(next?.telemetry)
      setMeta(next)
      setError('')
      // A tab opened before multi-session was on pins itself to the identity it is showing.
      if (multiSessionEnabled() && !tabSession()) {
        api.remember()
          .then((current) => {
            if (current?.token && !tabSession()) setTabSession(current.token)
          })
          .catch(() => {})
      }
      // A new identity is a new account: the pages must not keep reading the one that was signed in before.
      const identity = `${next.me?.user || ''}:${next.me?.account || ''}`
      const previous = sessionStorage.getItem(IDENTITY_KEY)
      const switched = Boolean(previous) && previous !== identity
      sessionStorage.setItem(IDENTITY_KEY, identity)
      setAccountState((current) => {
        const known = !switched && next.accounts.some((item) => item.account_id === current)
        const chosen = known
          ? current
          : next.me?.account || next.accounts[0]?.account_id || ''
        sessionStorage.setItem(ACCOUNT_KEY, chosen)
        return chosen
      })
      setRegionState((current) => {
        // Selectable regions are the account's enabled ones; a node is not required (the emulator serves every region).
        const enabled = next.regions?.length ? next.regions : ['us-east-1']
        const chosen = enabled.includes(current) ? current : enabled[0]
        sessionStorage.setItem(REGION_KEY, chosen)
        return chosen
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (signedOut) {
      setLoading(false)
      return
    }
    refresh()
  }, [signedOut, location.pathname, refresh])

  useEffect(() => {
    const markActive = () => {
      const token = tabSession()
      if (token) setTabSession(token)
    }
    markActive()
    window.addEventListener('focus', markActive)
    const onVisibility = () => {
      if (!document.hidden) markActive()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', markActive)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // A page the browser restores from its back-forward cache never asks the control again, so a
  // session that ended meanwhile would still look signed in: read it back and let a 401 land on sign-in.
  useEffect(() => {
    const onRestore = (event) => {
      if (event.persisted && !signedOut) refresh()
    }
    window.addEventListener('pageshow', onRestore)
    return () => window.removeEventListener('pageshow', onRestore)
  }, [refresh, signedOut])

  const setRegion = useCallback((next) => {
    setRegionState(next)
    sessionStorage.setItem(REGION_KEY, next)
  }, [])

  // A `?region=` in the address bar is a request: honour it when the account has that region enabled.
  useEffect(() => {
    const named = new URLSearchParams(location.search).get('region')
    if (!named) return
    const enabled = meta?.regions?.length ? meta.regions : []
    if (enabled.length && !enabled.includes(named)) return
    setRegion(named)
  }, [location.search, meta, setRegion])

  const setAccount = useCallback((next) => {
    setAccountState(next)
    sessionStorage.setItem(ACCOUNT_KEY, next)
  }, [])

  const value = useMemo(
    () => ({
      meta,
      me: meta?.me,
      error,
      loading,
      refresh,
      region,
      setRegion,
      account,
      setAccount,
    }),
    [meta, error, loading, refresh, region, account, setRegion, setAccount],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
