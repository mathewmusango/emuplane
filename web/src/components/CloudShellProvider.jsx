import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api'

const POLL_MS = 150
const MAX_TRANSCRIPT = 200000
const MAX_QUEUE = 4096
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g

export const clean = (text) =>
  String(text || '')
    .replace(ANSI, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')

const ShellSessionContext = createContext(null)

export const useCloudShell = () => useContext(ShellSessionContext)

export default function CloudShellProvider({ children }) {
  const [session, setSession] = useState(null)
  const [output, setOutput] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [minimized, setMinimized] = useState(false)
  const queue = useRef('')
  const inFlight = useRef(false)
  const sessionRef = useRef(null)
  sessionRef.current = session

  const append = useCallback((chunk) => {
    if (!chunk) return
    setOutput((current) => {
      const next = current + chunk
      return next.length > MAX_TRANSCRIPT ? next.slice(next.length - MAX_TRANSCRIPT) : next
    })
  }, [])

  const flush = useCallback(async () => {
    const active = sessionRef.current
    if (!active || inFlight.current) return
    const input = queue.current
    queue.current = ''
    inFlight.current = true
    try {
      const answer = await api.cloudShellIo({
        account: active.account,
        region: active.region,
        id: active.id,
        input,
      })
      append(clean(answer.output))
      if (!answer.alive) {
        sessionRef.current = null
        setSession(null)
        setStatus('ended')
        if (answer.error) setError(answer.error)
      }
    } catch (err) {
      sessionRef.current = null
      setSession(null)
      setStatus('ended')
      setError(err.message)
    } finally {
      inFlight.current = false
    }
  }, [append])

  const stopSession = useCallback(async (active) => {
    if (!active) return
    try {
      await api.cloudShellStop(active.account, active.region, active.id)
    } catch {
      // The session may already have expired; ending it in the UI is what matters.
    }
  }, [])

  const open = useCallback(async (account, region) => {
    if (!account) return
    const active = sessionRef.current
    if (active && active.account === account && active.region === region) return
    if (active) {
      await stopSession(active)
      sessionRef.current = null
      setSession(null)
    }
    queue.current = ''
    inFlight.current = false
    setMinimized(false)
    setStatus('connecting')
    setError('')
    setOutput('')
    try {
      const started = await api.cloudShellStart(account, region)
      sessionRef.current = started
      setSession(started)
      setStatus('ready')
      setOutput(`Connected to ${started.account} · ${started.region}\n`)
    } catch (err) {
      sessionRef.current = null
      setSession(null)
      setStatus('error')
      setError(err.message)
    }
  }, [stopSession])

  const startNew = useCallback(async (account, region) => {
    const active = sessionRef.current
    if (active) {
      await stopSession(active)
      sessionRef.current = null
      setSession(null)
    }
    setStatus('idle')
    await open(account, region)
  }, [open, stopSession])

  const end = useCallback(async () => {
    const active = sessionRef.current
    if (!active) return
    await stopSession(active)
    sessionRef.current = null
    setSession(null)
    setStatus('ended')
    setMinimized(false)
    setOutput((current) => `${current}\nSession ended.\n`)
  }, [stopSession])

  const send = useCallback((text) => {
    if (!text) return
    if (queue.current.length < MAX_QUEUE) queue.current += text
    flush()
  }, [flush])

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
    status,
    error,
    minimized,
    setMinimized,
    open,
    startNew,
    end,
    send,
    append,
  }

  return <ShellSessionContext.Provider value={value}>{children}</ShellSessionContext.Provider>
}

export function CloudShellDock() {
  const navigate = useNavigate()
  const location = useLocation()
  const shell = useCloudShell()
  if (!shell || !shell.session) return null
  const onShell = location.pathname === '/shell'
  if (onShell && !shell.minimized) return null
  const preview = String(shell.output || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .pop()
  const restore = () => {
    shell.setMinimized(false)
    if (!onShell) navigate('/shell')
  }
  return (
    <div className="cloudshell-dock" role="region" aria-label="CloudShell minimized">
      <div className="cloudshell-dock__text">
        <strong>CloudShell</strong>
        <span className="cloudshell-dock__meta">
          {shell.session.account} · {shell.session.region} · {shell.status}
        </span>
        {preview && <span className="cloudshell-dock__preview">{preview}</span>}
      </div>
      <div className="cloudshell-dock__actions">
        <button type="button" className="cloudshell-dock__button" onClick={restore}>
          Restore
        </button>
        <button type="button" className="cloudshell-dock__button" onClick={shell.end}>
          End
        </button>
      </div>
    </div>
  )
}
