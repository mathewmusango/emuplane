import { useCallback, useEffect, useState } from 'react'
import { applyFontScale } from './theme'
import { applyMode, Mode } from '@cloudscape-design/global-styles'

const FAV_PREFIX = 'emuplane:favorites'
const FAV_EVENT = 'emuplane:favorites-changed'

// Browser state is scoped to the signed-in account, so a new account starts with an empty list.
const keyFor = (prefix, scope) => `${prefix}:${scope || 'anon'}`

function readFavorites(key) {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) : []
  } catch {
    return []
  }
}

// Service-level favorites, mirrored in every hook instance and the top-nav pins.
export function useFavorites(scope) {
  const key = keyFor(FAV_PREFIX, scope)
  const [favorites, setFavorites] = useState(() => readFavorites(key))

  useEffect(() => {
    setFavorites(readFavorites(key))
    const sync = () => setFavorites(readFavorites(key))
    window.addEventListener(FAV_EVENT, sync)
    return () => window.removeEventListener(FAV_EVENT, sync)
  }, [key])

  const toggleFavorite = useCallback((service) => {
    const current = readFavorites(key)
    const next = current.includes(service)
      ? current.filter((item) => item !== service)
      : [...current, service]
    localStorage.setItem(key, JSON.stringify(next))
    window.dispatchEvent(new Event(FAV_EVENT))
  }, [key])

  const isFavorite = useCallback(
    (service) => favorites.includes(service),
    [favorites],
  )

  return { favorites, toggleFavorite, isFavorite }
}

export function applyTheme(theme) {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  const dark = theme === 'dark' || (theme === 'system' && prefersDark)
  applyMode(dark ? Mode.Dark : Mode.Light)
}

const ICON_SIZE_KEY = 'emuplane:iconSize'
const ICON_SIZE_EVENT = 'emuplane:icon-size-changed'
// The named sizes of the first cut still resolve, so a stored preference keeps its look.
const LEGACY_SCALE = { small: 0.95, medium: 1.25, large: 1.3 }
export const ICON_SCALE_MIN = 0.8
export const ICON_SCALE_MAX = 2
export const ICON_SCALE_STEP = 0.02
export const DEFAULT_ICON_SCALE = 1.25

export const clampIconScale = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return DEFAULT_ICON_SCALE
  return Math.min(Math.max(Number(number.toFixed(2)), ICON_SCALE_MIN), ICON_SCALE_MAX)
}

const readIconScale = (stored) => {
  if (stored && stored in LEGACY_SCALE) return LEGACY_SCALE[stored]
  return clampIconScale(stored)
}

export function applyIconScale(scale) {
  if (typeof document === 'undefined') return
  const value = readIconScale(scale)
  document.documentElement.dataset.iconSize = String(value)
  document.documentElement.style.setProperty('--emu-icon-scale', String(value))
}

export function useIconSize() {
  const [scale, setScaleState] = useState(() => readIconScale(localStorage.getItem(ICON_SIZE_KEY)))

  useEffect(() => {
    const sync = () => setScaleState(readIconScale(localStorage.getItem(ICON_SIZE_KEY)))
    window.addEventListener(ICON_SIZE_EVENT, sync)
    return () => window.removeEventListener(ICON_SIZE_EVENT, sync)
  }, [])

  const setScale = useCallback((next) => {
    const value = clampIconScale(next)
    localStorage.setItem(ICON_SIZE_KEY, String(value))
    applyIconScale(value)
    window.dispatchEvent(new Event(ICON_SIZE_EVENT))
    setScaleState(value)
  }, [])

  return { scale, setScale }
}

const FONT_SCALE_KEY = 'emuplane:fontScale'
const FONT_SCALE_EVENT = 'emuplane:font-scale-changed'
export const FONT_SCALE_MIN = 0.85
export const FONT_SCALE_MAX = 1.4
export const FONT_SCALE_STEP = 0.02
export const DEFAULT_FONT_SCALE = 1

export const clampFontScale = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return DEFAULT_FONT_SCALE
  return Math.min(Math.max(Number(number.toFixed(2)), FONT_SCALE_MIN), FONT_SCALE_MAX)
}

export function useFontScale() {
  const [scale, setScaleState] = useState(() =>
    clampFontScale(localStorage.getItem(FONT_SCALE_KEY) ?? DEFAULT_FONT_SCALE),
  )

  useEffect(() => {
    const sync = () =>
      setScaleState(clampFontScale(localStorage.getItem(FONT_SCALE_KEY) ?? DEFAULT_FONT_SCALE))
    window.addEventListener(FONT_SCALE_EVENT, sync)
    return () => window.removeEventListener(FONT_SCALE_EVENT, sync)
  }, [])

  const setScale = useCallback((next) => {
    const value = clampFontScale(next)
    localStorage.setItem(FONT_SCALE_KEY, String(value))
    applyFontScale(value)
    window.dispatchEvent(new Event(FONT_SCALE_EVENT))
    setScaleState(value)
  }, [])

  return { scale, setScale }
}

const RECENT_PREFIX = 'emuplane:recent'
const RECENT_EVENT = 'emuplane:recent-changed'

function readRecent(key) {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) : []
  } catch {
    return []
  }
}

// Recently visited services, newest first, shared by the dashboard and shell.
export function useRecent(scope) {
  const key = keyFor(RECENT_PREFIX, scope)
  const [recent, setRecent] = useState(() => readRecent(key))

  useEffect(() => {
    setRecent(readRecent(key))
    const sync = () => setRecent(readRecent(key))
    window.addEventListener(RECENT_EVENT, sync)
    return () => window.removeEventListener(RECENT_EVENT, sync)
  }, [key])

  const addRecent = useCallback((service) => {
    const current = readRecent(key)
    // Already the most recent visit: nothing to move, and no event for every page in the service.
    if (current[0] === service) return
    const next = [service, ...current.filter((item) => item !== service)].slice(0, 8)
    localStorage.setItem(key, JSON.stringify(next))
    window.dispatchEvent(new Event(RECENT_EVENT))
  }, [key])

  return { recent, addRecent }
}

const TABLE_PREFIX = 'emuplane:table-preferences'
const TABLE_EVENT = 'emuplane:table-preferences-changed'

function readJson(key) {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) : null
  } catch {
    return null
  }
}

/**
 * What is stored, over today's defaults: a column or a setting added since the preference was saved
 * still appears, and a preference the stored copy lacks still has a value.
 */
export function mergePreferences(stored, defaults) {
  if (!stored || typeof stored !== 'object') return defaults
  const merged = { ...defaults, ...stored }
  if (Array.isArray(defaults.contentDisplay)) {
    const held = Array.isArray(stored.contentDisplay) ? stored.contentDisplay : []
    const known = new Set(defaults.contentDisplay.map((item) => item.id))
    const kept = held
      .filter((item) => known.has(item.id))
      .map((item) => ({ ...item, visible: item.visible !== false }))
    const seen = new Set(kept.map((item) => item.id))
    merged.contentDisplay = [
      ...kept,
      ...defaults.contentDisplay.filter((item) => !seen.has(item.id)),
    ]
  }
  return merged
}

// A table's collection preferences (page size, density, visible columns and their order), kept per
// account like the rest of the browser state. `defaults` must be stable across renders — pass a
// module constant — because the effect reads it only when the key changes.
export function useTablePreferences(table, defaults, scope) {
  const key = keyFor(`${TABLE_PREFIX}:${table}`, scope)
  const [preferences, setPreferencesState] = useState(() =>
    mergePreferences(readJson(key), defaults),
  )

  useEffect(() => {
    const sync = () => setPreferencesState(mergePreferences(readJson(key), defaults))
    sync()
    window.addEventListener(TABLE_EVENT, sync)
    return () => window.removeEventListener(TABLE_EVENT, sync)
    // `defaults` is a module constant at every call site: the key is the only thing that changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const setPreferences = useCallback(
    (next) => {
      localStorage.setItem(key, JSON.stringify(next))
      window.dispatchEvent(new Event(TABLE_EVENT))
    },
    [key],
  )

  return [preferences, setPreferences]
}

const DOC_PREFIX = 'emuplane:documentation'
const DOC_EVENT = 'emuplane:documentation-changed'
const DOC_GLOBAL_KEY = 'emuplane:documentation:global'

// The documentation panel at the top of a resource's pages, kept per service: hiding S3's guide
// leaves ECR's alone. Dismissing the panel and the toggle in Resource preferences share this value.
export function useResourceDocumentation(service) {
  const key = keyFor(DOC_PREFIX, service)
  const [shown, setShownState] = useState(() => localStorage.getItem(key) !== 'off')

  useEffect(() => {
    const sync = () => setShownState(localStorage.getItem(key) !== 'off')
    sync()
    window.addEventListener(DOC_EVENT, sync)
    return () => window.removeEventListener(DOC_EVENT, sync)
  }, [key])

  const setShown = useCallback(
    (next) => {
      localStorage.setItem(key, next ? 'on' : 'off')
      window.dispatchEvent(new Event(DOC_EVENT))
    },
    [key],
  )

  return { shown, setShown }
}

export function useGlobalDocumentation() {
  const [shown, setShownState] = useState(
    () => localStorage.getItem(DOC_GLOBAL_KEY) !== 'off',
  )

  useEffect(() => {
    const sync = () => setShownState(localStorage.getItem(DOC_GLOBAL_KEY) !== 'off')
    window.addEventListener(DOC_EVENT, sync)
    return () => window.removeEventListener(DOC_EVENT, sync)
  }, [])

  const setShown = useCallback((next) => {
    localStorage.setItem(DOC_GLOBAL_KEY, next ? 'on' : 'off')
    window.dispatchEvent(new Event(DOC_EVENT))
  }, [])

  return { shown, setShown }
}

export function useTheme() {
  const [theme, setThemeState] = useState(
    () => localStorage.getItem('emuplane:theme') || 'system',
  )

  const setTheme = useCallback((next) => {
    localStorage.setItem('emuplane:theme', next)
    applyTheme(next)
    setThemeState(next)
  }, [])

  return { theme, setTheme }
}

const NAV_COLLAPSED_KEY = 'emuplane:navCollapsed'

export function useNavCollapsed() {
  const [collapsed, setCollapsedState] = useState(
    () => localStorage.getItem(NAV_COLLAPSED_KEY) === '1',
  )

  const setCollapsed = useCallback((next) => {
    const value = Boolean(next)
    localStorage.setItem(NAV_COLLAPSED_KEY, value ? '1' : '0')
    setCollapsedState(value)
  }, [])

  return { collapsed, setCollapsed }
}
