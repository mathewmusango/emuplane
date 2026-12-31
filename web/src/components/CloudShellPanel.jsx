import { useEffect, useRef, useState } from 'react'
import { openTab } from '../openTab'
import Alert from '@cloudscape-design/components/alert'
import { ExternalLink, Minus, X } from 'lucide-react'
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

const HEIGHT_KEY = 'emuplane:cloudshell-height'
const INSET_KEY = 'emuplane:cloudshell-insets'
const MIN_HEIGHT = 180
const MIN_WIDTH = 420
const clampHeight = (value) =>
  Math.min(Math.max(value, MIN_HEIGHT), Math.round(window.innerHeight * 0.9))
// The panel spans the window by default; each side drags its own edge inward, keeping MIN_WIDTH.
const clampInset = (value, other) =>
  Math.min(Math.max(0, Math.round(value)), Math.max(0, window.innerWidth - other - MIN_WIDTH))

const storedHeight = () => {
  try {
    const value = Number(localStorage.getItem(HEIGHT_KEY))
    return Number.isFinite(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

const storedInsets = () => {
  try {
    const value = JSON.parse(localStorage.getItem(INSET_KEY) || '{}')
    const left = Number(value.left)
    const right = Number(value.right)
    return {
      left: Number.isFinite(left) && left > 0 ? left : 0,
      right: Number.isFinite(right) && right > 0 ? right : 0,
    }
  } catch {
    return { left: 0, right: 0 }
  }
}

export default function CloudShellPanel() {
  const location = useLocation()
  const { account, region } = useSession()
  const shell = useCloudShell()
  const panelOpen = Boolean(shell?.panelOpen)
  const open = shell?.open
  const [height, setHeight] = useState(storedHeight)
  const [insets, setInsets] = useState(storedInsets)
  const panel = useRef(null)
  const drag = useRef(null)

  useEffect(() => {
    if (!panelOpen || !account || !open) return
    open(account, region)
  }, [panelOpen, account, region, open])

  useEffect(() => {
    if (!height) return
    try {
      localStorage.setItem(HEIGHT_KEY, String(Math.round(height)))
    } catch {
      // storage denied: the panel keeps the height for this page's lifetime
    }
  }, [height])

  useEffect(() => {
    try {
      localStorage.setItem(INSET_KEY, JSON.stringify(insets))
    } catch {
      // storage denied: the panel keeps its width for this page's lifetime
    }
  }, [insets])

  useEffect(() => {
    const onResize = () =>
      setInsets((current) => {
        const left = clampInset(current.left, current.right)
        return { left, right: clampInset(current.right, left) }
      })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const onPointerDown = (event) => {
    event.preventDefault()
    const startY = event.clientY
    const startHeight = panel.current?.getBoundingClientRect().height || height || 320
    drag.current = { startY, startHeight }
    const onMove = (moveEvent) => {
      if (!drag.current) return
      const delta = drag.current.startY - moveEvent.clientY
      setHeight(clampHeight(drag.current.startHeight + delta))
    }
    const onUp = () => {
      drag.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const onGripKey = (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const step = event.key === 'ArrowUp' ? 32 : -32
    setHeight((current) =>
      clampHeight((current || panel.current?.getBoundingClientRect().height || 320) + step),
    )
  }

  const onSideDown = (side) => (event) => {
    event.preventDefault()
    const startX = event.clientX
    const start = { ...insets }
    const onMove = (moveEvent) => {
      const delta = moveEvent.clientX - startX
      setInsets((current) => {
        if (side === 'left') {
          return { ...current, left: clampInset(start.left + delta, current.right) }
        }
        return { ...current, right: clampInset(start.right - delta, current.left) }
      })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const onSideKey = (side) => (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const step = event.key === 'ArrowRight' ? 24 : -24
    setInsets((current) => {
      if (side === 'left') {
        return { ...current, left: clampInset(current.left + step, current.right) }
      }
      return { ...current, right: clampInset(current.right - step, current.left) }
    })
  }

  const resetWidth = () => setInsets({ left: 0, right: 0 })

  const hidden =
    !shell ||
    !panelOpen ||
    location.pathname === '/shell' ||
    location.pathname === '/shell/full'

  // While the panel is docked, the page content gets that much trailing space so its last rows
  // can still be scrolled up into view above the panel.
  useEffect(() => {
    if (hidden) return undefined
    const element = panel.current
    const host = element?.parentElement
    if (!element || !host) return undefined
    const apply = () => {
      host.style.setProperty(
        '--cloudshell-height',
        `${Math.round(element.getBoundingClientRect().height)}px`,
      )
    }
    apply()
    if (typeof ResizeObserver === 'undefined') {
      return () => host.style.removeProperty('--cloudshell-height')
    }
    const observer = new ResizeObserver(apply)
    observer.observe(element)
    return () => {
      observer.disconnect()
      host.style.removeProperty('--cloudshell-height')
    }
  }, [hidden, height])

  if (hidden) return null
  const status = STATUS_TEXT[shell.status || 'idle'] || 'Starting'
  const panelStyle = {
    ...(height ? { height } : {}),
    ...(insets.left ? { left: insets.left } : {}),
    ...(insets.right ? { right: insets.right } : {}),
  }

  return (
    <section
      className="cloudshell-panel"
      aria-label="CloudShell"
      ref={panel}
      style={panelStyle}
    >
      <div
        className="cloudshell-panel__grip cloudshell-panel__grip--side cloudshell-panel__grip--left"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize CloudShell from the left"
        tabIndex={0}
        onPointerDown={onSideDown('left')}
        onKeyDown={onSideKey('left')}
        onDoubleClick={resetWidth}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </div>
      <div
        className="cloudshell-panel__grip cloudshell-panel__grip--side cloudshell-panel__grip--right"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize CloudShell from the right"
        tabIndex={0}
        onPointerDown={onSideDown('right')}
        onKeyDown={onSideKey('right')}
        onDoubleClick={resetWidth}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </div>
      <div
        className="cloudshell-panel__grip"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize CloudShell"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onKeyDown={onGripKey}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </div>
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
            className="cloudshell-icon"
            aria-label="Minimize"
            title="Minimize"
            onClick={() => shell.setPanelOpen?.(false)}
          >
            <Minus size={16} aria-hidden="true" />
          </button>
          <a
            className="cloudshell-icon"
            href={consoleUrl('/shell/full')}
            target="_blank"
            rel="noreferrer"
            aria-label="Open in new tab"
            title="Open in new tab"
            onClick={(event) => {
              event.preventDefault()
              shell.closeAll?.()
              openTab(consoleUrl('/shell/full'))
            }}
          >
            <ExternalLink size={15} aria-hidden="true" />
          </a>
          <button
            type="button"
            className="cloudshell-icon"
            aria-label="End"
            title="End session"
            disabled={!shell.session}
            onClick={shell.end}
          >
            <X size={16} aria-hidden="true" />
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
