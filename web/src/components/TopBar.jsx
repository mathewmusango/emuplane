import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Copy,
  Grip,
  Moon,
  Search,
  Sun,
} from 'lucide-react'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import FormField from '@cloudscape-design/components/form-field'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import { api } from '../api'
import { DEFAULT_ACCOUNT_COLOR } from '../accountColor'
import { consoleUrl } from '../consoleUrl'
import { openTab } from '../openTab'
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
import { supports } from '../emulatorSupport'
import {
  enableMultiSession,
  forget,
  forgetAccount,
  forgetIdentity,
  multiSessionEnabled,
  readIdentities,
  remember,
  setTabSession,
  tabSession,
} from '../identityStore'
import './topbar.css'

// Signing out ends this session, every session of this principal, or every session in the account.
const SIGN_OUT_SCOPES = [
  { value: 'user', label: 'Every signed-in session of this user' },
  { value: 'account', label: 'Every signed-in session of this account' },
]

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

// The ink that reads on the account's colour block.
const inkOn = (hex) => {
  const value = String(hex || '').replace('#', '')
  if (value.length !== 6) return '#ffffff'
  const linear = [0, 2, 4]
    .map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
    .map((channel) =>
      channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    )
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
  return luminance > 0.205 ? '#0b1b3f' : '#ffffff'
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
  onCloseServices,
  onPickService,
  onNavigate,
  dark,
  onToggleTheme,
}) {
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [accountOpen, setAccountOpen] = useState(false)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signOutScope, setSignOutScope] = useState(SIGN_OUT_SCOPES[0])
  const [signOutBusy, setSignOutBusy] = useState(false)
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
  const searchRef = useRef(null)
  const searchInput = useRef(null)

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
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setSearchOpen(false)
        setActive(-1)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  // Alt+S lands the cursor in the search box, the shortcut the field advertises.
  useEffect(() => {
    const onKey = (event) => {
      if (!event.altKey || event.key.toLowerCase() !== 's') return
      event.preventDefault()
      searchInput.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const query = search.trim().toLowerCase()
  const matches = serviceNames
    .filter((name) => {
      if (!query) return true
      return (
        name.toLowerCase().includes(query) ||
        serviceLabel(name).toLowerCase().includes(query)
      )
    })
    .sort((left, right) => serviceLabel(left).localeCompare(serviceLabel(right)))
  const isRoot = (me?.role || 'root') === 'root'
  const accountColour = accountColor || DEFAULT_ACCOUNT_COLOR
  const accountInk = inkOn(accountColour)
  const accountLabel = accountName || accountAlias || account || 'Account'
  const iamUser = isRoot ? 'root' : me?.user || 'IAM user'
  const iamTitle = `${iamUser}@${accountName || accountAlias || account || ''}`
  const toggleAccount = () => {
    setIdentities(readIdentities())
    setMulti(multiSessionEnabled())
    setAccountOpen((open) => !open)
  }

  const pick = (name) => {
    onPickService(name)
    setSearch('')
    setSearchOpen(false)
    setActive(-1)
  }

  const submit = (event) => {
    event.preventDefault()
    if (!search.trim()) return
    const name = (active >= 0 && matches[active]) || matches[0]
    if (name) pick(name)
  }

  const onSearchKey = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (search.trim()) setSearchOpen(true)
      setActive((index) => (matches.length ? Math.min(index + 1, matches.length - 1) : -1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, -1))
    } else if (event.key === 'Escape') {
      setSearchOpen(false)
      setActive(-1)
    }
  }

  const signOut = async (scope = 'session') => {
    const pinned = tabSession()
    const mine = { user: me?.user || 'root', account: me?.account || account || '' }
    if (pinned || scope !== 'session') {
      try {
        await api.signOut(scope === 'session' ? undefined : scope)
      } catch {
        // The sessions are already gone; the navigation still lands on sign-in.
      }
      setTabSession('')
    }
    // Whichever scope ended them, the identities it ended leave the switch list at once.
    if (pinned) forget(pinned)
    if (scope === 'account') forgetAccount(mine.account)
    else forgetIdentity(mine.user, mine.account)
    if (!readIdentities().length) enableMultiSession(false)

    const next = readIdentities()[0]
    if (next?.token) {
      // Another identity is still signed in, so the console carries on as it instead of asking
      // who you are.
      try {
        const switched = await api.switchIdentity(next.token)
        if (switched?.token) {
          setTabSession(switched.token)
          remember({
            token: switched.token,
            user: switched.user,
            alias: switched.alias,
            account: switched.account,
            role: switched.role,
          })
        }
        const landing = await landingAfter(returnTo(), {
          account: switched?.account,
          region,
        })
        if (landing.notice) noteFallback(landing.notice)
        window.location.assign(consoleUrl(landing.path))
        return
      } catch {
        // That identity is dead too: fall through to the sign-in screen.
        forget(next.token)
      }
    }
    if (pinned || scope !== 'session') {
      window.location.replace(consoleUrl('/logout'))
      return
    }
    // Replace, never push: a Back button must not re-enter the console or re-run the sign-out.
    window.location.replace(consoleUrl('/logout'))
  }

  const openSignOuts = () => {
    setAccountOpen(false)
    setSignOutScope(SIGN_OUT_SCOPES[0])
    setSignOutOpen(true)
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
    <header className="topbar" id="topbar" style={{ '--emu-account': accountColour }}>
      <span
        className="topbar__stripe"
        aria-hidden="true"
        style={{ backgroundColor: accountColour }}
      />
      <button
        type="button"
        className="topbar__logo"
        title="Console Home"
        onClick={() => onNavigate('/')}
      >
        <img src={consoleUrl('/emuplane.png')} alt="" />
        <span className="topbar__brand">Emuplane</span>
      </button>

      <button
        type="button"
        className={`topbar__icon topbar__service${servicesOpen ? ' is-active' : ''}`}
        title="Services"
        aria-label="Services"
        aria-expanded={servicesOpen}
        data-tour="topbar-services"
        onClick={onToggleServices}
      >
        <Grip size={18} />
      </button>

      <div className="topbar__search-wrap" ref={searchRef}>
        <form
          className="topbar__search"
          onSubmit={submit}
          role="search"
          data-tour="topbar-search"
          onClick={() => {
            if (servicesOpen) onCloseServices?.()
            searchInput.current?.focus()
          }}
        >
          <Search size={16} aria-hidden="true" />
          <input
            ref={searchInput}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setSearchOpen(event.target.value.trim().length > 0)
              setActive(-1)
            }}
            onKeyDown={onSearchKey}
            placeholder="Search services"
            aria-label="Search services"
            role="combobox"
            aria-expanded={searchOpen}
            aria-controls="topbar-search-menu"
            aria-autocomplete="list"
            aria-activedescendant={
              active >= 0 && matches[active] ? `topbar-search-option-${active}` : undefined
            }
            autoComplete="off"
          />
          <kbd>Alt+S</kbd>
        </form>
        {searchOpen && query && (
          <div
            className="topbar__search-menu"
            id="topbar-search-menu"
            role="listbox"
            aria-label="Services"
          >
            <p className="topbar__search-query" role="presentation">
              Search for <strong>"{search.trim()}"</strong>
            </p>
            {matches.length === 0 ? (
              <p className="topbar__search-empty" role="presentation">
                No matching services
              </p>
            ) : (
              <ul className="topbar__suggestions" role="presentation">
                {matches.map((name, index) => (
                  <li key={name} role="presentation">
                    <button
                      type="button"
                      role="option"
                      id={`topbar-search-option-${index}`}
                      aria-selected={index === active}
                      className={index === active ? 'is-active' : undefined}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => pick(name)}
                    >
                      <span className="topbar__suggestion-name">{serviceLabel(name)}</span>
                      <span className="topbar__suggestion-key">{name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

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
            style={{ backgroundColor: accountColour, color: accountInk }}
            aria-expanded={accountOpen}
            onClick={toggleAccount}
          >
            {accountLabel}
            {' ('}
            {account || '—'}
            {')'}
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            className="topbar__chip-label"
            title={iamTitle}
            aria-expanded={accountOpen}
            onClick={toggleAccount}
          >
            {iamUser}
          </button>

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
                          const next = await api.switchIdentity(item.token, true)
                          if (next?.token) {
                            setTabSession(next.token)
                            remember({
                              token: next.token,
                              user: next.user,
                              alias: next.alias,
                              account: next.account,
                              role: next.role,
                            })
                          }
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
                      const pin = tabSession()
                      if (pin) {
                        try {
                          // Hand this tab's identity to the shared cookie so turning the feature off keeps the page as it was.
                          await api.switchIdentity(pin)
                        } catch {
                          // The pinned token is gone; the shared cookie already carries an identity.
                        }
                      }
                      enableMultiSession(false)
                      setTabSession('')
                      setMulti(false)
                      setIdentities([])
                      setBusy(false)
                      return
                    }
                    // Turning it on stores this session, so switching works straight away.
                    try {
                      const current = await api.remember()
                      enableMultiSession(true)
                      if (current?.token) {
                        remember(current)
                        setTabSession(current.token)
                      }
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
                <div className="topbar__footer-row topbar__footer-row--actions">
                  {multi && (
                    <button
                      type="button"
                      className="topbar__box"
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
                  {supports('console:switch-role') && (
                  <button
                    type="button"
                    className="topbar__box"
                    onClick={() => {
                      setAccountOpen(false)
                      openTab(consoleUrl('/switch-role'))
                    }}
                  >
                    Switch Role
                  </button>
                  )}
                </div>
                <div className="topbar__footer-row">
                  {multi && identities.length > 1 && (
                    <button type="button" className="topbar__box" onClick={openSignOuts}>
                      Sign out all
                    </button>
                  )}
                  <button type="button" className="topbar__signout" onClick={() => signOut()}>
                    Sign out
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {signOutOpen && (
        <Modal
          visible
          onDismiss={() => setSignOutOpen(false)}
          header="Sign out sessions"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setSignOutOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={signOutBusy}
                  onClick={async () => {
                    setSignOutBusy(true)
                    await signOut(signOutScope.value)
                  }}
                >
                  Sign out
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Sessions to end">
              <Select
                selectedOption={signOutScope}
                options={SIGN_OUT_SCOPES}
                onChange={({ detail }) => setSignOutScope(detail.selectedOption)}
              />
            </FormField>
            <Box color="text-body-secondary">
              Ends the chosen signed-in sessions; this page is replaced, and a tab pinned to another
              identity is signed out with them.
            </Box>
          </SpaceBetween>
        </Modal>
      )}

    </header>
  )
}
