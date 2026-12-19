// The guided tour: first-run onboarding, upgrade tours gated on the running version, and cancel/opt-out.

import { beforeEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import {
  TOUR_STORAGE_KEY,
  compareVersions,
  parseTourState,
  pendingTours,
  recordTour,
} from '../../web/src/tours'
import { META, installFetch, renderAt } from './fixtures'

const readState = () => JSON.parse(localStorage.getItem(TOUR_STORAGE_KEY) || 'null')
const card = () => document.querySelector('.tour-card')
const clickIn = (user, name) => user.click(within(card()).getByRole('button', { name }))

beforeEach(() => {
  localStorage.clear()
  installFetch()
})

describe('tour selection', () => {
  it('orders versions numerically and treats an unparseable version as equal', () => {
    expect(compareVersions('0.9.0', '0.10.0')).toBe(-1)
    expect(compareVersions('v0.17.0', '0.17.0')).toBe(0)
    expect(compareVersions('0.16.0', '0.17.0')).toBe(-1)
    expect(compareVersions('dev', '0.17.0')).toBe(0)
  })

  it('gives a fresh visitor onboarding only', () => {
    const tours = pendingTours(null, '0.16.0')
    expect(tours.map((tour) => tour.id)).toEqual(['onboarding'])
  })

  it('gives an upgrade the tours introduced after the version last seen', () => {
    const state = { lastSeen: '0.16.0', seen: [], optedOut: false }
    expect(pendingTours(state, '0.17.0').map((tour) => tour.id)).toEqual(['whats-new-0.17.0'])
    expect(pendingTours(state, '0.16.0')).toEqual([])
    expect(pendingTours(state, 'dev')).toEqual([])
  })

  it('never repeats a seen tour, honours opt-out, and waits for a future release', () => {
    const state = { lastSeen: '0.16.0', seen: ['whats-new-0.17.0'], optedOut: false }
    expect(pendingTours(state, '0.17.0')).toEqual([])
    expect(pendingTours({ ...state, optedOut: true }, '0.17.0')).toEqual([])
    expect(pendingTours({ lastSeen: '0.16.0', seen: [], optedOut: false }, '0.16.5')).toEqual([])
    expect(pendingTours({ lastSeen: '0.17.0', seen: [], optedOut: false }, '0.17.0')).toEqual([])
  })

  it('parses corrupt state as fresh and stamps lastSeen only when asked', () => {
    expect(parseTourState('not json')).toBeNull()
    expect(parseTourState('{"seen":["a"],"optedOut":true}')).toEqual({
      lastSeen: null,
      seen: ['a'],
      optedOut: true,
    })
    const afterFirst = recordTour(null, { id: 'onboarding', version: '0.17.0', lastSeen: false })
    expect(afterFirst).toEqual({ lastSeen: null, seen: ['onboarding'], optedOut: false })
    expect(recordTour(afterFirst, { id: 'whats-new-0.17.0', version: '0.17.0', lastSeen: true })).toEqual({
      lastSeen: '0.17.0',
      seen: ['onboarding', 'whats-new-0.17.0'],
      optedOut: false,
    })
    expect(
      recordTour(afterFirst, { id: 'onboarding', version: '0.17.0', lastSeen: true, optedOut: true })
        .optedOut,
    ).toBe(true)
  })
})

describe('onboarding tour', () => {
  it('steps next/next/next to the end and remembers the visit', async () => {
    const user = userEvent.setup()
    renderAt(<App />, ['/'], { tour: true })

    expect(await screen.findByRole('dialog', { name: 'Service menu' })).toBeTruthy()
    expect(screen.getByText(/Step 1 of 7/)).toBeTruthy()

    await clickIn(user, 'Next')
    expect(await screen.findByRole('dialog', { name: 'Search' })).toBeTruthy()

    await clickIn(user, 'Back')
    expect(await screen.findByRole('dialog', { name: 'Service menu' })).toBeTruthy()

    for (let step = 2; step <= 7; step += 1) {
      await clickIn(user, 'Next')
      expect(await screen.findByText(new RegExp(`Step ${step} of 7`))).toBeTruthy()
    }
    await clickIn(user, 'Done')

    expect(card()).toBeNull()
    expect(readState()).toMatchObject({ lastSeen: META.version, optedOut: false })
    expect(readState().seen).toContain('onboarding')
  })

  it('does not show again after it has been finished', async () => {
    localStorage.setItem(
      TOUR_STORAGE_KEY,
      JSON.stringify({ lastSeen: META.version, seen: ['onboarding'], optedOut: false }),
    )
    renderAt(<App />, ['/'], { tour: true })
    await screen.findByRole('navigation', { name: 'Console navigation' })
    expect(card()).toBeNull()
  })

  it('cancels with Skip tour and records the visit', async () => {
    const user = userEvent.setup()
    renderAt(<App />, ['/'], { tour: true })
    await screen.findByRole('dialog', { name: 'Service menu' })
    await clickIn(user, 'Skip tour')
    expect(card()).toBeNull()
    expect(readState()).toMatchObject({ lastSeen: META.version, optedOut: false })
  })

  it('cancels with the close button and with Escape', async () => {
    const user = userEvent.setup()
    const first = renderAt(<App />, ['/'], { tour: true })
    await screen.findByRole('dialog', { name: 'Service menu' })
    await clickIn(user, 'Close tour')
    expect(card()).toBeNull()
    first.unmount()

    localStorage.clear()
    installFetch()
    renderAt(<App />, ['/'], { tour: true })
    await screen.findByRole('dialog', { name: 'Service menu' })
    await user.keyboard('{Escape}')
    expect(card()).toBeNull()
  })

  it('opts out of every future tour while keeping manual replay', async () => {
    const user = userEvent.setup()
    const first = renderAt(<App />, ['/'], { tour: true })
    await screen.findByRole('dialog', { name: 'Service menu' })
    await clickIn(user, "Don't show tours again")
    expect(card()).toBeNull()
    expect(readState()).toMatchObject({ lastSeen: META.version, optedOut: true })
    first.unmount()

    localStorage.setItem(
      TOUR_STORAGE_KEY,
      JSON.stringify({ lastSeen: '0.16.0', seen: [], optedOut: true }),
    )
    installFetch()
    renderAt(<App />, ['/'], { tour: true })
    await screen.findByRole('navigation', { name: 'Console navigation' })
    expect(card()).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Take the tour' }))
    expect(await screen.findByRole('dialog', { name: 'Service menu' })).toBeTruthy()
    await clickIn(user, 'Skip tour')
    expect(readState().optedOut).toBe(true)
  })
})

describe('upgrade tour', () => {
  it("shows What's new after an upgrade and stamps the running version", async () => {
    const user = userEvent.setup()
    installFetch({ '/api/meta': { ...META, version: '0.17.0' } })
    localStorage.setItem(
      TOUR_STORAGE_KEY,
      JSON.stringify({ lastSeen: '0.16.0', seen: ['onboarding'], optedOut: false }),
    )
    renderAt(<App />, ['/'], { tour: true })

    expect(await screen.findByRole('dialog', { name: 'CloudShell' })).toBeTruthy()
    expect(screen.getByText(/What's new in 0\.17\.0/)).toBeTruthy()

    await clickIn(user, 'Next')
    expect(await screen.findByRole('dialog', { name: 'New consoles' })).toBeTruthy()
    await clickIn(user, 'Next')
    expect(await screen.findByRole('dialog', { name: 'Request inspector' })).toBeTruthy()
    await clickIn(user, 'Done')

    expect(card()).toBeNull()
    expect(readState()).toMatchObject({ lastSeen: '0.17.0', optedOut: false })
    expect(readState().seen).toContain('whats-new-0.17.0')
  })

  it('shows nothing when the running version matches what was last seen', async () => {
    installFetch({ '/api/meta': { ...META, version: '0.17.0' } })
    localStorage.setItem(
      TOUR_STORAGE_KEY,
      JSON.stringify({ lastSeen: '0.17.0', seen: ['onboarding'], optedOut: false }),
    )
    renderAt(<App />, ['/'], { tour: true })
    await screen.findByRole('navigation', { name: 'Console navigation' })
    expect(card()).toBeNull()
  })
})
