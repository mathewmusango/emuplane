import { useCallback, useEffect, useRef, useState } from 'react'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Header from '@cloudscape-design/components/header'
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import { api } from '../api'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

const POLL_MS = 150
const MAX_TRANSCRIPT = 200000
const MAX_QUEUE = 4096
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g

const clean = (text) =>
  String(text || '')
    .replace(ANSI, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')

const keyData = (event) => {
  if (event.ctrlKey && event.key.length === 1) {
    const control = {
      c: '\u0003',
      d: '\u0004',
      l: '\u000c',
      u: '\u0015',
      z: '\u001a',
    }[event.key.toLowerCase()]
    return control || ''
  }
  if (event.metaKey || event.altKey) return ''
  if (event.key.length === 1) return event.key
  if (event.key === 'Enter') return '\r'
  if (event.key === 'Backspace') return '\u007f'
  if (event.key === 'Tab') return '\t'
  if (event.key === 'Escape') return '\u001b'
  if (event.key === 'ArrowUp') return '\u001b[A'
  if (event.key === 'ArrowDown') return '\u001b[B'
  if (event.key === 'ArrowRight') return '\u001b[C'
  if (event.key === 'ArrowLeft') return '\u001b[D'
  if (event.key === 'Delete') return '\u001b[3~'
  return ''
}

export default function CloudShell() {
  const { account, region } = useSession()
  const [session, setSession] = useState(null)
  const [output, setOutput] = useState('')
  const [status, setStatus] = useState('connecting')
  const [error, setError] = useState('')
  const [generation, setGeneration] = useState(0)
  const queue = useRef('')
  const inFlight = useRef(false)
  const sessionRef = useRef(null)
  const terminalRef = useRef(null)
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
        setStatus('ended')
        if (answer.error) setError(answer.error)
      }
    } catch (err) {
      setStatus('ended')
      setError(err.message)
    } finally {
      inFlight.current = false
    }
  }, [append])

  useEffect(() => {
    if (!account) return undefined
    let live = true
    let opened = null
    queue.current = ''
    inFlight.current = false
    setSession(null)
    setStatus('connecting')
    setError('')
    setOutput('')
    api
      .cloudShellStart(account, region)
      .then((started) => {
        opened = started
        if (!live) {
          api.cloudShellStop(account, region, started.id).catch(() => {})
          return
        }
        setSession(started)
        setStatus('ready')
        setOutput(`Connected to ${started.account} · ${started.region}\n`)
        terminalRef.current?.focus()
      })
      .catch((err) => {
        if (!live) return
        setStatus('error')
        setError(err.message)
      })
    return () => {
      live = false
      if (opened) api.cloudShellStop(account, region, opened.id).catch(() => {})
    }
  }, [account, region, generation])

  useEffect(() => {
    if (status !== 'ready') return undefined
    const timer = setInterval(() => {
      if (queue.current || document.visibilityState !== 'hidden') flush()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [status, flush])

  const onKeyDown = (event) => {
    if (status !== 'ready') return
    const data = keyData(event)
    if (!data) return
    event.preventDefault()
    if (queue.current.length < MAX_QUEUE) queue.current += data
    flush()
  }

  const endSession = async () => {
    const active = session
    if (!active) return
    try {
      await api.cloudShellStop(active.account, active.region, active.id)
    } catch {
      // The session may already have expired; ending it in the UI is what matters.
    }
    setSession(null)
    setStatus('ended')
    setOutput((current) => `${current}\nSession ended.\n`)
  }

  const indicator = {
    connecting: { type: 'loading', text: 'Starting a session' },
    ready: { type: 'success', text: 'Connected' },
    ended: { type: 'stopped', text: 'Session ended' },
    error: { type: 'error', text: 'Could not start' },
  }[status] || { type: 'stopped', text: status }

  return (
    <Shell
      activeHref="/shell"
      breadcrumbs={[{ text: 'CloudShell', href: '/shell' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="A terminal signed as the current account. Its AWS calls go through the gateway, so they appear in the Request inspector."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  iconName="refresh"
                  disabled={status === 'connecting'}
                  onClick={() => setGeneration((value) => value + 1)}
                >
                  New session
                </Button>
                <Button disabled={!session} onClick={endSession}>
                  End session
                </Button>
              </SpaceBetween>
            }
          >
            CloudShell
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && <Alert type="error">{error}</Alert>}
          {session && (
            <KeyValuePairs
              columns={3}
              items={[
                { label: 'Account', value: session.account },
                { label: 'Region', value: session.region },
                { label: 'Gateway', value: session.endpoint },
              ]}
            />
          )}
          <Container
            header={
              <Header
                variant="h2"
                description="Credentials are short-lived (one hour) and live only inside this session. Click the terminal, then type."
              >
                <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                  <span>Terminal</span>
                  <StatusIndicator type={indicator.type}>{indicator.text}</StatusIndicator>
                </SpaceBetween>
              </Header>
            }
          >
            <div
              ref={terminalRef}
              className="cloudshell-terminal"
              role="textbox"
              aria-label="CloudShell terminal"
              aria-multiline="true"
              tabIndex={0}
              onKeyDown={onKeyDown}
              onMouseDown={() => terminalRef.current?.focus()}
            >
              <pre className="cloudshell-terminal__output">{output || ' '}</pre>
            </div>
            <Box margin={{ top: 'xs' }} color="text-status-inactive" fontSize="body-s">
              Ctrl+C interrupts, Tab completes, the arrow keys and history are sent to the shell.
            </Box>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
