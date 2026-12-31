import { useEffect } from 'react'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Header from '@cloudscape-design/components/header'
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import { RotateCw, X } from 'lucide-react'
import { Shell } from '../components/Shell'
import { useCloudShell } from '../components/CloudShellProvider'
import CloudShellTerminal from '../components/CloudShellTerminal'
import { consoleUrl } from '../consoleUrl'
import { openTab } from '../openTab'
import { useSession } from '../context'

export default function CloudShell() {
  const { account, region } = useSession()
  const shell = useCloudShell()
  const {
    session,
    status,
    error,
    minimized,
    setMinimized,
    open,
    startNew,
    end,
  } = shell || {}

  useEffect(() => {
    if (!account) return
    open?.(account, region)
  }, [account, region, open])

  const indicator = {
    idle: { type: 'loading', text: 'Starting a session' },
    connecting: { type: 'loading', text: 'Starting a session' },
    ready: { type: 'success', text: 'Connected' },
    ended: { type: 'stopped', text: 'Session ended' },
    error: { type: 'error', text: 'Could not start' },
  }[status || 'idle']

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
                  onClick={() => startNew?.(account, region)}
                >
                  New session
                </Button>
                <Button disabled={!session} onClick={() => setMinimized?.(true)}>
                  Minimize
                </Button>
                <Button
                  href={consoleUrl('/shell/full')}
                  target="_blank"
                  rel="noreferrer"
                  onFollow={(event) => {
                    event.preventDefault()
                    shell?.closeAll?.()
                    openTab(consoleUrl('/shell/full'))
                  }}
                >
                  Open in new tab
                </Button>
                <Button disabled={!session} onClick={end}>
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
          {session && minimized ? (
            <Container
              header={
                <Header variant="h2">CloudShell is minimized</Header>
              }
            >
              <SpaceBetween size="m">
                <Box>
                  The session stays connected while you browse other pages; use the bar at the bottom of the
                  console, or restore it here.
                </Box>
                <Button onClick={() => setMinimized?.(false)}>Restore</Button>
                <Box color="text-status-inactive" fontSize="body-s">
                  {session.account} · {session.region}
                </Box>
              </SpaceBetween>
            </Container>
          ) : (
            <Container
              className="cloudshell-page-terminal"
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
              <CloudShellTerminal />
            </Container>
          )}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

const FULL_STATUS = {
  idle: 'Starting',
  connecting: 'Starting',
  ready: 'Connected',
  ended: 'Session ended',
  error: 'Could not start',
}

/** The new-tab CloudShell: the terminal alone, filling the window with no console chrome. */
export function CloudShellFull() {
  const { account, region } = useSession()
  const shell = useCloudShell()
  const { session, status, error, open, startNew, end } = shell || {}

  useEffect(() => {
    if (!account) return
    open?.(account, region)
  }, [account, region, open])

  return (
    <div className="cloudshell-full">
      <header className="cloudshell-full__bar">
        <div className="cloudshell-full__title">
          <strong>CloudShell</strong>
          <span className="cloudshell-panel__meta">
            {session ? `${session.account} · ${session.region} · ` : ''}
            {FULL_STATUS[status || 'idle'] || 'Starting'}
          </span>
        </div>
        <div className="cloudshell-panel__actions">
          {/* CloudShell is in the menu too, so this window is a view of the session rather than its
              owner: restart starts a new session and End stops the shell, leaving the tab open. */}
          <button
            type="button"
            className="cloudshell-icon"
            aria-label="Restart session"
            title="Restart session"
            disabled={status === 'connecting'}
            onClick={() => startNew?.(account, region)}
          >
            <RotateCw size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cloudshell-icon"
            aria-label="End session"
            title="End session"
            disabled={!session}
            onClick={end}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="cloudshell-full__body">
        {error && <Alert type="error">{error}</Alert>}
        <CloudShellTerminal />
      </div>
    </div>
  )
}
