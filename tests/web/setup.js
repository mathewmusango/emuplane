import { afterEach, vi } from 'vitest'
import { cleanup, configure } from '@testing-library/react'

afterEach(cleanup)

// The console is a large Cloudscape tree and the suite renders it many times: a 1s
// default query timeout turns a busy machine into a red run. Coverage roughly doubles
// the work, so the floor is higher than the plain run needs.
configure({ asyncUtilTimeout: 6000 })

// jsdom has no layout engine; a no-op observer is enough for Cloudscape's app layout and autosuggest.
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return []
  }
}

globalThis.ResizeObserver = globalThis.ResizeObserver || Observer
globalThis.IntersectionObserver = globalThis.IntersectionObserver || Observer

if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}

if (!window.scrollTo) {
  window.scrollTo = () => {}
}

vi.stubGlobal('scrollTo', () => {})
