import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import { GripVertical, Trash2 } from 'lucide-react'
import Select from '@cloudscape-design/components/select'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Header from '@cloudscape-design/components/header'
import Link from '@cloudscape-design/components/link'
import Modal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import { api } from '../api'
import { consoleUrl } from '../consoleUrl'
import { useSession } from '../context'
import { useRecent } from '../prefs'
import { useEmulatorRetry } from '../retry'
import { Shell, loadCatalogue } from '../components/Shell'
import CopyValue from '../components/CopyValue'
import { ServiceIcon } from '../serviceIcons'
import { serviceLabel } from '../serviceLabels'
import { serviceHref } from '../serviceRoutes'

// Console Home is a grid of remembered widgets; "Reset to default layout" brings every widget back.

const HIDDEN_KEY = 'emuplane:widgets:hidden'
const ORDER_KEY = 'emuplane:widgets:order'
const REFRESH_KEY = 'emuplane:home:refresh'
const REFRESH_SECONDS_KEY = 'emuplane:home:refresh:seconds'
const REFRESH_CHOICES = [
  { value: '0', label: 'Off' },
  { value: '10', label: 'Every 10 seconds' },
  { value: '30', label: 'Every 30 seconds' },
  { value: '60', label: 'Every minute' },
  { value: '300', label: 'Every 5 minutes' },
  { value: 'custom', label: 'Custom (seconds)' },
]

const WIDGETS = [
  { id: 'recent', title: 'Recently visited' },
  { id: 'welcome', title: 'Welcome to Emuplane' },
  { id: 'usage', title: 'Usage' },
  { id: 'endpoints', title: 'Endpoints' },
]

const DEFAULT_ORDER = WIDGETS.map((widget) => widget.id)

const readOrder = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(ORDER_KEY) || 'null')
    if (!Array.isArray(raw)) return DEFAULT_ORDER
    const kept = raw.filter((id) => DEFAULT_ORDER.includes(id))
    return [...new Set([...kept, ...DEFAULT_ORDER])]
  } catch {
    return DEFAULT_ORDER
  }
}

const readHidden = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]')
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

function Widget({ title, description, actions, children, unlocked, onHandleDown, onHandleUp, onDelete }) {
  return (
    <Container
      header={
        <Header
          variant="h2"
          description={description}
          actions={
            unlocked ? (
              <SpaceBetween direction="horizontal" size="xs">
                {actions}
                <Button
                  variant="icon"
                  ariaLabel={`Delete ${title}`}
                  title="Delete widget"
                  onClick={onDelete}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </SpaceBetween>
            ) : (
              actions
            )
          }
        >
          <span className="home-widget__title">
            {unlocked && (
              <button
                type="button"
                className="home-widget__handle"
                aria-label={`Drag ${title} to rearrange`}
                title="Drag to rearrange"
                onPointerDown={onHandleDown}
                onPointerUp={onHandleUp}
                onBlur={onHandleUp}
              >
                <GripVertical size={14} aria-hidden="true" />
              </button>
            )}
            {title}
          </span>
        </Header>
      }
    >
      {children}
    </Container>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { meta, account, region, refresh: refreshMeta } = useSession()
  const { recent } = useRecent(account)
  const [counts, setCounts] = useState({})
  const [catalogue, setCatalogue] = useState(null)
  const [hidden, setHidden] = useState(readHidden)
  const [order, setOrder] = useState(readOrder)
  const [dragId, setDragId] = useState(null)
  const [armedId, setArmedId] = useState(null)
  const [unlocked, setUnlocked] = useState(
    () => localStorage.getItem('emuplane:widgets:unlocked') === 'on',
  )
  const [customSeconds, setCustomSeconds] = useState(
    () => localStorage.getItem(REFRESH_SECONDS_KEY) || '30',
  )
  const [refreshEvery, setRefreshEvery] = useState(
    () => localStorage.getItem(REFRESH_KEY) || '0',
  )
  const [choosing, setChoosing] = useState(false)
  const [welcomeDismissed, setWelcomeDismissed] = useState(
    () => localStorage.getItem('emuplane:welcome') === 'seen',
  )

  const load = useCallback(async () => {
    const [cat, countData] = await Promise.all([
      loadCatalogue(),
      account && region ? api.counts(account, region) : Promise.resolve({ counts: {} }),
    ])
    setCatalogue(cat)
    setCounts(countData?.counts || {})
  }, [account, region])
  const { error, retrying, run } = useEmulatorRetry(load)

  useEffect(() => {
    run()
  }, [run, load])

  useEffect(() => {
    try {
      localStorage.setItem('emuplane:widgets:unlocked', unlocked ? 'on' : 'off')
    } catch {
      // storage denied: the layout holds this page's lock state
    }
  }, [unlocked])

  useEffect(() => {
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(order))
    } catch {
      // storage denied: the order holds for this page's lifetime
    }
  }, [order])

  useEffect(() => {
    try {
      localStorage.setItem(REFRESH_KEY, refreshEvery)
    } catch {
      // storage denied: the choice holds for this page's lifetime
    }
  }, [refreshEvery])

  // The same read the Refresh button does, on a timer the reader picks.
  useEffect(() => {
    try {
      localStorage.setItem(REFRESH_SECONDS_KEY, customSeconds)
    } catch {
      // storage denied: the interval holds for this page's lifetime
    }
  }, [customSeconds])

  useEffect(() => {
    const seconds =
      refreshEvery === 'custom' ? Number(customSeconds) : Number(refreshEvery)
    if (!Number.isFinite(seconds) || seconds <= 0) return undefined
    const timer = window.setInterval(() => {
      run()
      refreshMeta()
    }, seconds * 1000)
    return () => window.clearInterval(timer)
  }, [refreshEvery, customSeconds, run, refreshMeta])

  // Where the pointer lands decides the slot: before the target's middle, or after it.
  const moveWidget = (from, to, after) =>
    setOrder((current) => {
      if (from === to) return current
      const next = current.filter((item) => item !== from)
      let index = next.indexOf(to)
      if (index < 0) return current
      if (after) index += 1
      next.splice(index, 0, from)
      return next
    })

  const hide = (id) => {
    const next = [...new Set([...hidden, id])]
    setHidden(next)
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next))
    } catch {
      // storage denied: the choice just does not survive the session
    }
  }

  const resetLayout = () => {
    setHidden([])
    setOrder(DEFAULT_ORDER)
    try {
      localStorage.removeItem(HIDDEN_KEY)
      localStorage.removeItem(ORDER_KEY)
    } catch {
      // ignore
    }
  }

  const actionServices = Object.keys(catalogue?.services || {}).length
  const totalResources = Object.values(counts).reduce(
    (sum, value) => sum + (Number(value) || 0),
    0,
  )

  const dismissWelcome = () => {
    setWelcomeDismissed(true)
    try {
      localStorage.setItem('emuplane:welcome', 'seen')
    } catch {
      // ignore
    }
  }

  // Services read as a two-column list: icon, name, and an underline on hover.
  const shortcuts = (names) => (
    <ul className="home-links">
      {names.map((name) => (
        <li key={name}>
          <a
            href={consoleUrl(serviceHref(name))}
            onClick={(event) => {
              event.preventDefault()
              navigate(serviceHref(name))
            }}
          >
            <ServiceIcon name={name} />
            {serviceLabel(name)}
          </a>
        </li>
      ))}
    </ul>
  )

  const recentList = recent.slice(0, meta?.recent_limit || 5)

  const show = (id) => !hidden.includes(id)
  const visible = order.filter(show)

  return (
    <Shell activeHref="/" breadcrumbs={[]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="One backend, every region and every account."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Select
                  ariaLabel="Auto-refresh"
                  selectedOption={
                    REFRESH_CHOICES.find((choice) => choice.value === refreshEvery) ||
                    REFRESH_CHOICES[0]
                  }
                  options={REFRESH_CHOICES}
                  onChange={({ detail }) => setRefreshEvery(detail.selectedOption.value)}
                />
                {refreshEvery === 'custom' && (
                  <span className="home-refresh__custom">
                    Every
                    <input
                      type="number"
                      className="home-refresh__seconds"
                      aria-label="Auto-refresh seconds"
                      min="1"
                      value={customSeconds}
                      onChange={(event) => setCustomSeconds(event.target.value)}
                    />
                    seconds
                  </span>
                )}
                <Button iconName="refresh" onClick={() => { run(); refreshMeta() }}>
                  Refresh
                </Button>
                <Button onClick={() => setUnlocked((was) => !was)}>
                  {unlocked ? 'Lock layout' : 'Unlock layout'}
                </Button>
                {unlocked && (
                  <>
                    <Button onClick={resetLayout}>Reset to default layout</Button>
                    <Button variant="primary" onClick={() => setChoosing(true)}>
                      Add widgets
                    </Button>
                  </>
                )}
              </SpaceBetween>
            }
          >
            Home
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert type="error" header="Could not reach the control plane">
              <SpaceBetween size="xs">
                <Box>{error.message || String(error)}</Box>
                {retrying && <Box variant="small">Retrying…</Box>}
              </SpaceBetween>
            </Alert>
          )}

          <div className="home-grid">
            {visible.map((id) => (
              <div
                key={id}
                className={`home-widget${dragId === id ? ' is-dragging' : ''}`}
                draggable={unlocked && armedId === id}
                onDragStart={() => setDragId(id)}
                onDragEnd={() => {
                  setDragId(null)
                  setArmedId(null)
                }}
                onDragOver={(event) => {
                  event.preventDefault()
                  if (!dragId || dragId === id) return
                  const rect = event.currentTarget.getBoundingClientRect()
                  const after =
                    event.clientY > rect.top + rect.height / 2 ||
                    event.clientX > rect.left + rect.width / 2
                  moveWidget(dragId, id, after)
                }}
                onDrop={(event) => event.preventDefault()}
              >
                {id === 'recent' && (
                  <Widget
                    unlocked={unlocked}
                    onDelete={() => hide(id)}
                    onHandleDown={() => setArmedId(id)}
                    onHandleUp={() => setArmedId((current) => (current === id ? null : current))}
                    title="Recently visited"
                    description="Services you opened on this browser."
                    actions={
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button onClick={() => navigate('/services')}>All services</Button>
                        <Button
                          variant="icon"
                          iconName="close"
                          ariaLabel="Remove this widget"
                          onClick={() => hide('recent')}
                        />
                      </SpaceBetween>
                    }
                  >
                    {recentList.length ? (
                      shortcuts(recentList)
                    ) : (
                      <Box color="text-body-secondary">
                        Nothing yet. Open a service from All services and it lands here.
                      </Box>
                    )}
              </Widget>
                )}

                {id === 'welcome' && (
                  <Widget
                    unlocked={unlocked}
                    onDelete={() => hide(id)}
                    onHandleDown={() => setArmedId(id)}
                    onHandleUp={() => setArmedId((current) => (current === id ? null : current))}
                    title="Welcome to Emuplane"
                    actions={
                      <SpaceBetween direction="horizontal" size="xs">
                        {!welcomeDismissed && (
                          <Button onClick={dismissWelcome}>Got it</Button>
                        )}
                        <Button
                          variant="icon"
                          iconName="close"
                          ariaLabel="Remove this widget"
                          onClick={() => hide('welcome')}
                        />
                      </SpaceBetween>
                    }
                  >
                    <SpaceBetween size="m">
                      <Box>
                        Emuplane is the control plane in front of an AWS-compatible
                        backend. Every page here maps to real API calls against it.
                      </Box>
                      <SpaceBetween size="xs">
                        <Link
                          href={consoleUrl('/services')}
                          onFollow={(event) => {
                            event.preventDefault()
                            navigate('/services')
                          }}
                        >
                          Browse all services
                        </Link>
                        <Link
                          href={consoleUrl('/Account')}
                          onFollow={(event) => {
                            event.preventDefault()
                            navigate('/Account')
                          }}
                        >
                          Create an access key for the CLI
                        </Link>
                        <Link
                          href={consoleUrl('/about')}
                          onFollow={(event) => {
                            event.preventDefault()
                            navigate('/about')
                          }}
                        >
                          Read what this instance is
                        </Link>
                      </SpaceBetween>
                    </SpaceBetween>
                  </Widget>
                    )}

                {id === 'usage' && (
                  <Widget
                    unlocked={unlocked}
                    onDelete={() => hide(id)}
                    onHandleDown={() => setArmedId(id)}
                    onHandleUp={() => setArmedId((current) => (current === id ? null : current))}
                    title="Usage"
                    description={`Account ${account || '—'} · ${region}`}
                    actions={
                      <Button
                        variant="icon"
                        iconName="close"
                        ariaLabel="Remove this widget"
                        onClick={() => hide('usage')}
                      />
                    }
                  >
                    <ColumnLayout columns={2} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">Total resources</Box>
                        <Box fontSize="heading-l">{totalResources}</Box>
                        <Box color="text-body-secondary" fontSize="body-s">
                          {actionServices} with console actions
                        </Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Console actions</Box>
                        <Box fontSize="heading-l">{actionServices}</Box>
                        <Box color="text-body-secondary" fontSize="body-s">
                          across the catalogue
                        </Box>
                      </div>
                    </ColumnLayout>
                  </Widget>
                    )}

                {id === 'endpoints' && (
                  <Widget
                    unlocked={unlocked}
                    onDelete={() => hide(id)}
                    onHandleDown={() => setArmedId(id)}
                    onHandleUp={() => setArmedId((current) => (current === id ? null : current))}
                    unlocked={unlocked}
                    onDelete={() => hide('endpoints')}
                    onHandleDown={() => setArmedId('endpoints')}
                    onHandleUp={() => setArmedId((current) => (current === 'endpoints' ? null : current))}
                    title="Endpoints"
                    actions={
                      <Button
                        variant="icon"
                        iconName="close"
                        ariaLabel="Remove this widget"
                        onClick={() => hide('endpoints')}
                      />
                    }
                  >
                    <ColumnLayout columns={2} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">Console</Box>
                        {meta?.console ? (
                          <CopyValue
                            value={meta.console}
                            label="console URL"
                            display={
                              <Link href={meta.console} external>
                                {meta.console}
                              </Link>
                            }
                          />
                        ) : (
                          <Link href={meta?.console} external>
                            {meta?.console || '—'}
                          </Link>
                        )}
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Gateway</Box>
                        {meta?.gateway ? (
                          <CopyValue
                            value={meta.gateway}
                            label="gateway URL"
                            display={
                              <Link href={meta.gateway} external>
                                {meta.gateway}
                              </Link>
                            }
                          />
                        ) : (
                          <Link href={meta?.gateway} external>
                            {meta?.gateway || '—'}
                          </Link>
                        )}
                      </div>
                    </ColumnLayout>
                  </Widget>
                    )}
              </div>
            ))}
          </div>
        </SpaceBetween>
      </ContentLayout>

      {choosing && (
      <Modal
        visible
        onDismiss={() => setChoosing(false)}
        header="Add widgets"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={resetLayout}>Reset to default layout</Button>
              <Button variant="primary" onClick={() => setChoosing(false)}>
                Done
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="s">
          {WIDGETS.map((widget) => (
            <Checkbox
              key={widget.id}
              checked={show(widget.id)}
              onChange={({ detail }) => {
                if (detail.checked) {
                  const next = hidden.filter((id) => id !== widget.id)
                  setHidden(next)
                  try {
                    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next))
                  } catch {
                    // ignore
                  }
                } else {
                  hide(widget.id)
                }
              }}
            >
              {widget.title}
            </Checkbox>
          ))}
        </SpaceBetween>
      </Modal>
      )}

    </Shell>
  )
}
