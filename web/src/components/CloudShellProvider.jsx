import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { renderTerminal } from '../terminal'

const POLL_MS = 150
const MAX_TRANSCRIPT = 200000
const MAX_QUEUE = 4096

const ShellSessionContext = createContext(null)

// A session the shell no longer serves (stopped, evicted or expired) is the plain "ended" state,
// not an error worth an alert: the reader already knows the terminal stopped.
const sessionGone = (message) => /no such CloudShell session|session expired/i.test(message || '')

export const useCloudShell = () => useContext(ShellSessionContext)

export default function CloudShellProvider({ children }) {
  const [session, setSession] = useState(null)
  const [output, setOutput] = useState('')
  const [cursor, setCursor] = useState({ row: 0, col: 0 })
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [minimized, setMinimized] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const raw = useRef('')
  const queue = useRef('')
  const inFlight = useRef(null)
  const sessionRef = useRef(null)
  sessionRef.current = session

  const apply = useCallback((text) => {
    raw.current = text
    const rendered = renderTerminal(text)
    setOutput(rendered.text)
    setCursor(rendered.cursor)
  }, [])

  const append = useCallback(
    (chunk) => {
      if (!chunk) return
      const joined = raw.current + chunk
      apply(joined.length > MAX_TRANSCRIPT ? joined.slice(joined.length - MAX_TRANSCRIPT) : joined)
    },
    [apply],
  )

  const flush = useCallback(async () => {
    const active = sessionRef.current
    if (!active || inFlight.current) return
    const input = queue.current
    queue.current = ''
    inFlight.current = active.id
    try {
      const answer = await api.cloudShellIo({
        account: active.account,
        region: active.region,
        id: active.id,
        input,
      })
      // The session may have been ended or replaced while the call was on the wire: its answer
      // (usually "session not found") belongs to a session that no longer exists, so drop it.
      if (sessionRef.current !== active) return
      append(answer.output)
      if (!answer.alive) {
        sessionRef.current = null
        setSession(null)
        setStatus('ended')
        if (answer.error && !sessionGone(answer.error)) setError(answer.error)
        else apply(`${raw.current}\nSession ended.\n`)
      }
    } catch (err) {
      if (sessionRef.current !== active) return
      sessionRef.current = null
      setSession(null)
      setStatus('ended')
      if (sessionGone(err.message)) apply(`${raw.current}\nSession ended.\n`)
      else setError(err.message)
    } finally {
      if (inFlight.current === active.id) inFlight.current = null
    }
  }, [append, apply])

  const stopSession = useCallback(async (active) => {
    if (!active) return
    try {
      await api.cloudShellStop(active.account, active.region, active.id)
    } catch {
      // The session may already have expired; ending it in the UI is what matters.
    }
  }, [])

  const open = useCallback(
    async (account, region) => {
      if (!account) return
      const active = sessionRef.current
      if (active && active.account === account && active.region === region) return
      if (active) {
        await stopSession(active)
        sessionRef.current = null
        setSession(null)
      }
      queue.current = ''
      inFlight.current = null
      setMinimized(false)
      setStatus('connecting')
      setError('')
      apply('')
      try {
        const started = await api.cloudShellStart(account, region)
        sessionRef.current = started
        setSession(started)
        setStatus('ready')
        apply(`Connected to ${started.account} · ${started.region}\n`)
      } catch (err) {
        sessionRef.current = null
        setSession(null)
        setStatus('error')
        setError(err.message)
      }
    },
    [apply, stopSession],
  )

  const closeAll = useCallback(async () => {
    const active = sessionRef.current
    if (active) await stopSession(active)
    sessionRef.current = null
    setSession(null)
    setStatus('idle')
    setMinimized(false)
    setPanelOpen(false)
    queue.current = ''
    apply('')
  }, [apply, stopSession])

  const startNew = useCallback(
    async (account, region) => {
      const active = sessionRef.current
      if (active) {
        await stopSession(active)
        sessionRef.current = null
        setSession(null)
      }
      setStatus('idle')
      await open(account, region)
    },
    [open, stopSession],
  )

  const end = useCallback(async () => {
    const active = sessionRef.current
    if (!active) return
    await stopSession(active)
    sessionRef.current = null
    setSession(null)
    setStatus('ended')
    setMinimized(false)
    setPanelOpen(false)
    apply(`${raw.current}\nSession ended.\n`)
  }, [apply, stopSession])

  const send = useCallback(
    (text) => {
      if (!text) return
      if (queue.current.length < MAX_QUEUE) queue.current += text
      flush()
    },
    [flush],
  )

  useEffect(() => {
    if (status !== 'ready' || !session) return undefined
    const timer = setInterval(() => {
      if (queue.current || document.visibilityState !== 'hidden') flush()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [status, session, flush])

  const value = {
    session,
    output,
    cursor,
    status,
    error,
    minimized,
    setMinimized,
    panelOpen,
    setPanelOpen,
    open,
    startNew,
    end,
    closeAll,
    send,
    append,
  }

  return <ShellSessionContext.Provider value={value}>{children}</ShellSessionContext.Provider>
}
