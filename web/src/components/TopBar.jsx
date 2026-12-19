import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Copy,
  LayoutGrid,
  Moon,
  Search,
  Sun,
} from 'lucide-react'
import { api } from '../api'
import { DEFAULT_ACCOUNT_COLOR } from '../accountColor'
import { consoleUrl } from '../consoleUrl'
import { useIconSize } from '../prefs'
import DocumentationSwitch from './DocumentationSwitch'
import {
  landingAfter,
  noteFallback,
  returnTo,
  signInPath,
  signInUrl,
  takeFallbackNote,
} from '../returnTo'
import { serviceLabel } from '../serviceLabels'
import {
  enableMultiSession,
  forgetIdentity,
  multiSessionEnabled,
  readIdentities,
  remember,
} from '../identityStore'
import './topbar.css'

// The console bar: mark, favourites, the services grid, search, then the operator cluster on the right.

const REGION_NAMES = {
  'us-east-1': 'N. Virginia',
  'us-east-2': 'Ohio',
  'us-west-1': 'N. California',
  'us-west-2': 'Oregon',
  'eu-west-1': 'Ireland',
  'eu-west-2': 'London',
  'eu-west-3': 'Paris',
  'eu-central-1': 'Frankfurt',
  'eu-north-1': 'Stockholm',
  'ap-south-1': 'Mumbai',
  'ap-southeast-1': 'Singapore',
  'ap-southeast-2': 'Sydney',
  'ap-northeast-1': 'Tokyo',
  'ap-northeast-2': 'Seoul',
  'sa-east-1': 'São Paulo',
  'ca-central-1': 'Canada Central',
  'af-south-1': 'Cape Town',
  'me-south-1': 'Bahrain',
  'il-central-1': 'Israel',
}

const groupId = (accountId) => {
  const id = (accountId || '').replace(/\D/g, '')
  if (id.length !== 12) return accountId || '—'
  return `${id.slice(0, 4)}-${id.slice(4, 8)}-${id.slice(8)}`
}

export default function TopBar({
  me,
  account,
  accountName,
  accountAlias,
  accountColor,
  regions,
  region,
  regionFixed,
  onRegion,
  serviceNames,
  servicesOpen,
  onToggleServices,
  onPickService,
  onNavigate,
  dark,
  onToggleTheme,
}) {
  const [search, setSearch] = useState('')
  const [accountOpen, setAccountOpen] = useState(false)
  const [regionOpen, setRegionOpen] = useState(false)
  const { size: iconSize, setSize: setIconSize } = useIconSize()
  // Read once on arrival: Home explains itself when a switch could not restore the page.
  const [notice] = useState(() => takeFallbackNote())

  // A page that fixes the region closes a menu that was already open, so it cannot be picked from.
  useEffect(() => {
    if (regionFixed) setRegionOpen(false)
  }, [regionFixed])
  const [copied, setCopied] = useState(false)
  const [multi, setMulti] = useState(() => multiSessionEnabled())
  const [identities, setIdentities] = useState(() => readIdentities())
  const [busy, setBusy] = useState(false)
  const copiedTimer = useRef(null)
  const accountRef = useRef(null)
  const regionRef = useRef(null)

  // A session added in another window is stored there and shared by the cookie, so a reload is the honest way to show it.
  useEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.type !== 'emuplane:identity-added') return
      setIdentities(readIdentities())
      setMulti(multiSessionEnabled())
      window.location.reload()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => () => window.clearTimeout(copiedTimer.current), [])

  useEffect(() => {
    const onClick = (event) => {
      if (accountRef.current && !accountRef.current.contains(event.target)) {
        setAccountOpen(false)
      }
      if (regionRef.current && !regionRef.current.contains(event.target)) {
        setRegionOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  const matches = serviceNames
    .filter((name) => name.includes(search.trim().toLowerCase()))
    .slice(0, 6)
  const isRoot = (me?.role || 'root') === 'root'

  const submit = (event) => {
    event.preventDefault()
    if (!search.trim()) return
    if (matches.length) onPickService(matches[0])
    setSearch('')
  }

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(account || '')
      setCopied(true)
      window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // clipboard denied: the ID is on screen anyway
    }
  }

  return (
    <header className="topbar" id="topbar">
      <button
        type="button"
        className="topbar__logo"
        aria-label="Console Home"
        onClick={() => onNavigate('/')}
      >
        <img src={consoleUrl('/emuplane.png')} alt="Emuplane" />
      </button>

      <button
        type="button"
        className={`topbar__icon${servicesOpen ? ' is-active' : ''}`}
        title="Services"
        aria-label="Services"
        aria-expanded={servicesOpen}
        data-tour="topbar-services"
        onClick={onToggleServices}
      >
        <LayoutGrid size={18} />
      </button>

      <form className="topbar__search" onSubmit={submit} role="search" data-tour="topbar-search">
        <Search size={16} aria-hidden="true" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search"
          aria-label="Search services"
        />
        <kbd>Alt+S</kbd>
      </form>

      {notice && (
        <p
          role="status"
          style={{
            margin: 0,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: '0.8rem',
            color: '#414d5c',
          }}
        >
          {notice}
        </p>
      )}

      <div className="topbar__right">
        <button
          type="button"
          className="topbar__icon"
          title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={onToggleTheme}
        >
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div className="topbar__region" ref={regionRef} data-tour="topbar-region">
          <button
            type="button"
            className="topbar__text"
            aria-expanded={regionOpen}
            disabled={regionFixed}
            title={
              regionFixed
                ? 'This page shows a resource that belongs to one region'
                : undefined
            }
            onClick={() => setRegionOpen((open) => !open)}
          >
            {REGION_NAMES[region] || region} <ChevronDown size={14} />
          </button>
          {regionOpen && !regionFixed && (
            <ul className="topbar__menu topbar__menu--region" role="menu">
              {(regions || []).map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    role="menuitem"
                    className={name === region ? 'is-current' : ''}
                    onClick={() => {
                      onRegion(name)
                      setRegionOpen(false)
                    }}
                  >
                    {REGION_NAMES[name] || name} <span>{name}</span>
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNavigate('/Account')
                    setRegionOpen(false)
                  }}
                >
                  Manage regions
                </button>
              </li>
            </ul>
          )}
        </div>

        <div className="topbar__account" ref={accountRef} data-tour="topbar-account">
          <button
            type="button"
            className="topbar__chip"
            aria-expanded={accountOpen}
            onClick={() => {
              setIdentities(readIdentities())
              setMulti(multiSessionEnabled())
              setAccountOpen((open) => !open)
            }}
          >
            {accountName || accountAlias || 'Account'}
            {' ('}
            {account || '—'}
            {')'}
            <ChevronDown size={14} />
          </button>
          <span className="topbar__chip-label">
            <i
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: 8,
                height: 8,
                borderRadius: '50%',
                marginRight: 6,
                backgroundColor: accountColor || DEFAULT_ACCOUNT_COLOR,
              }}
            />
            {isRoot
              ? accountAlias || accountName || 'Account'
              : me?.user || 'IAM user'}
          </span>

          {accountOpen && (
            <div className="topbar__menu topbar__menu--account" role="menu">
              {/* Both identities lead with the account's identity; an IAM user adds its own name underneath. */}
              <div className="topbar__field">
                <span>Account ID</span>
                <div className="topbar__copy">
                  <code>{groupId(account)}</code>
                  <button
                    type="button"
                    aria-label={copied ? 'Copied' : 'Copy account ID'}
                    title={copied ? 'Copied' : 'Copy account ID'}
                    onClick={copyId}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                  {copied && (
                    <span className="topbar__copied" role="status">
                      Copied
                    </span>
                  )}
                </div>
              </div>
              <div className="topbar__field">
                <span>Account name</span>
                <strong>{accountName || accountAlias || account || '—'}</strong>
              </div>
              <div className="topbar__field">
                <span>Account colour</span>
                <strong className="topbar__colour">
                  <i
                    aria-hidden="true"
                    style={{ backgroundColor: accountColor || DEFAULT_ACCOUNT_COLOR }}
                  />
                </strong>
              </div>
              <div className="topbar__field">
                <span>Account alias</span>
                <strong>{accountAlias || account || '—'}</strong>
              </div>
              {!isRoot && (
                <div className="topbar__field">
                  <span>IAM user</span>
                  <strong>{me?.user || '—'}</strong>
                </div>
              )}
              <div className="topbar__field">
                <span>Icon size</span>
                <div className="topbar__sizes" role="group" aria-label="Icon size">
                  {['small', 'medium', 'large'].map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={option === iconSize ? 'is-current' : ''}
                      aria-pressed={option === iconSize}
                      onClick={() => setIconSize(option)}
                    >
                      {option[0].toUpperCase() + option.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="topbar__field">
                <span>Service documentation</span>
                <div className="topbar__switch">
                  <DocumentationSwitch />
                </div>
              </div>

              <hr />
              <button type="button" role="menuitem" onClick={() => onNavigate('/Account')}>
                Account
              </button>
              <button type="button" role="menuitem" onClick={() => onNavigate('/about')}>
                Organization
              </button>
              <button type="button" role="menuitem" onClick={() => onNavigate('/credentials')}>
                Security credentials
              </button>
              {multi && identities.length > 0 && (
                <>
                  <hr />
                  <div className="topbar__field">
                    <span>Switch identity</span>
                  </div>
                  {identities.map((item) => {
                    const current = item.account === account && item.user === me?.user
                    return (
                    <button
                      key={`${item.account}:${item.user}`}
                      type="button"
                      role="menuitem"
                      className={`topbar__identity${current ? ' is-current' : ''}`}
                      aria-current={current ? 'true' : undefined}
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true)
                        const from = returnTo()
                        try {
                          const next = await api.switchIdentity(item.token)
                          const landing = await landingAfter(from, {
                            account: next?.account,
                            region,
                          })
                          if (landing.notice) noteFallback(landing.notice)
                          window.location.assign(consoleUrl(landing.path))
                        } catch {
                          // The token died (signed out elsewhere): forget it.
                          forgetIdentity(item.user, item.account)
                          setIdentities(readIdentities())
                          setBusy(false)
                        }
                      }}
                    >
                      {item.user}
                      <span>
                        {current ? 'Current · ' : ''}
                        {item.role} · {item.alias || item.account}
                      </span>
                    </button>
                    )
                  })}
                </>
              )}

              <hr />
              <div className="topbar__footer">
                <button
                  type="button"
                  className="topbar__box topbar__box--wide"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true)
                    if (multi) {
                      enableMultiSession(false)
                      setMulti(false)
                      setIdentities([])
                      setBusy(false)
                      return
                    }
                    // Turning it on stores this session, so switching works straight away.
                    try {
                      const current = await api.remember()
                      enableMultiSession(true)
                      if (current?.token) remember(current)
                      setMulti(true)
                      setIdentities(readIdentities())
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  {multi
                    ? 'Turn off multi-session support'
                    : 'Turn on multi-session support'}
                </button>
                {multi && (
                  <button
                    type="button"
                    className="topbar__box topbar__box--wide"
                    // Signing in again adds an identity rather than replacing this one: the current token stays in the switch list.
                    onClick={() => {
                      setAccountOpen(false)
                      const from = returnTo()
                      const opened = window.open(
                        signInUrl(from, { add: '1', popup: '1' }),
                        'emuplane-add-session',
                        'width=520,height=780',
                      )
                      if (!opened) {
                        // Popup blocked: fall back to this tab.
                        onNavigate(signInPath(from, { add: '1' }))
                      }
                    }}
                  >
                    Add session
                  </button>
                )}
                <div className="topbar__footer-row">
                  {!isRoot && (
                    <button
                      type="button"
                      className="topbar__box"
                      onClick={() => window.location.assign(consoleUrl('/logout'))}
                    >
                      Switch role
                    </button>
                  )}
                  <button
                    type="button"
                    className="topbar__signout"
                    onClick={() => window.location.assign(consoleUrl('/logout'))}
                  >
                    Sign out
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* The search box shows what Enter will open, the way the console's does. */}
      {search.trim() && matches.length > 0 && (
        <ul className="topbar__suggestions">
          {matches.map((name) => (
            <li key={name}>
              <button
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault()
                  onPickService(name)
                  setSearch('')
                }}
              >
                {serviceLabel(name)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </header>
  )
}
