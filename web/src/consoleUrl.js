/**
 * The console is mounted under a path prefix (`vite`'s `base`), so an address the
 * browser follows itself must name it. Router navigation already accounts for it.
 */
export const consoleBase = (baseUrl = import.meta.env.BASE_URL) =>
  baseUrl.replace(/\/+$/, '')

export const CONSOLE_BASE = consoleBase()

export const consoleUrl = (path = '/') => `${consoleBase()}${path}`

/** The current address as the client router sees it, with the prefix removed. */
export const consoleRoute = (pathname) =>
  CONSOLE_BASE && (pathname === CONSOLE_BASE || pathname.startsWith(`${CONSOLE_BASE}/`))
    ? pathname.slice(CONSOLE_BASE.length) || '/'
    : pathname
