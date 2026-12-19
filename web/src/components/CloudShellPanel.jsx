import { useEffect } from 'react'
import Alert from '@cloudscape-design/components/alert'
import { useLocation } from 'react-router-dom'
import { useCloudShell } from './CloudShellProvider'
import CloudShellTerminal from './CloudShellTerminal'
import { consoleUrl } from '../consoleUrl'
import { useSession } from '../context'

const STATUS_TEXT = {
  idle: 'Starting',
  connecting: 'Starting',
  ready: 'Connected',
  ended: 'Session ended',
  error: 'Could not start',
}

export default function CloudShellPanel() {
  const location = useLocation()
  const { account, region } = useSession()
  const shell = useCloudShell()
  const panelOpen = Boolean(shell?.panelOpen)
  const open = shell?.open

  useEffect(() => {
    if (!panelOpen || !account || !open) return
    open(account, region)
  }, [panelOpen, account, region, open])

  if (!shell || !panelOpen || location.pathname === '/shell') return null
  const status = STATUS_TEXT[shell.status || 'idle'] || 'Starting'

  return (
    <section className="cloudshell-panel" aria-label="CloudShell">
      <div className="cloudshell-panel__bar">
        <div className="cloudshell-panel__title">
          <strong>CloudShell</strong>
          <span className="cloudshell-panel__meta">
            {shell.session ? `${shell.session.account} · ${shell.session.region} · ` : ''}
            {status}
          </span>
        </div>
        <div className="cloudshell-panel__actions">
          <button
            type="button"
            className="cloudshell-panel__button"
            onClick={() => shell.setPanelOpen?.(false)}
          >
            Minimize
          </button>
          <a
            className="cloudshell-panel__button"
            href={consoleUrl('/shell')}
            target="_blank"
            rel="noreferrer"
          >
            Open in new tab
          </a>
          <button
            type="button"
            className="cloudshell-panel__button"
            disabled={!shell.session}
            onClick={shell.end}
          >
            End
          </button>
        </div>
      </div>
      <div className="cloudshell-panel__body">
        {shell.error && <Alert type="error">{shell.error}</Alert>}
        <CloudShellTerminal />
      </div>
    </section>
  )
}
