// The console Home rides out a brief emulator outage instead of asking for a reload.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import Dashboard from '../../web/src/pages/Dashboard'
import { RESPONSES, renderAt } from './fixtures'

const EMULATOR_DOWN = {
  error:
    'the emulator is not answering, so there is nothing to read from it; check http://ministack:4566 and reload',
  code: 'emulator_unreachable',
}

const response = (body, { ok = true, status = 200 } = {}) => ({
  ok,
  status,
  text: async () => JSON.stringify(body),
})

// Answer from the shared fixtures, except `/api/counts`, whose script decides each read.
const installCounts = (script) => {
  const calls = { counts: 0 }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const path = String(url).split('?')[0]
      if (path === '/api/counts') {
        calls.counts += 1
        const answer = script(calls.counts)
        if (answer?.code === 'emulator_unreachable') {
          return response(answer, { ok: false, status: 503 })
        }
        return response(answer)
      }
      return response(RESPONSES[path] ?? {})
    }),
  )
  return calls
}

const settle = async () => {
  for (let i = 0; i < 20; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

const tick = async (ms) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('emulator retry on Home', () => {
  it('clears the error and the retrying state when a read answers again', async () => {
    const calls = installCounts((n) => (n === 1 ? EMULATOR_DOWN : { counts: { s3: 2 } }))
    renderAt(<Dashboard />, ['/'])
    await settle()

    expect(screen.getByText(/emulator is not answering/)).toBeTruthy()
    expect(screen.getByText('Retrying…')).toBeTruthy()
    expect(calls.counts).toBe(1)

    await tick(3000)
    expect(calls.counts).toBe(2)
    expect(screen.queryByText(/emulator is not answering/)).toBeNull()
    expect(screen.queryByText('Retrying…')).toBeNull()
  })

  it('shows a visible retrying state across the backoff', async () => {
    const calls = installCounts((n) => (n < 3 ? EMULATOR_DOWN : { counts: { s3: 1 } }))
    renderAt(<Dashboard />, ['/'])
    await settle()
    expect(screen.getByText('Retrying…')).toBeTruthy()

    await tick(3000)
    expect(calls.counts).toBe(2)
    expect(screen.getByText('Retrying…')).toBeTruthy()

    await tick(4000)
    expect(calls.counts).toBe(3)
    expect(screen.queryByText('Retrying…')).toBeNull()
  })

  it('stops after the attempts are exhausted and leaves Refresh usable', async () => {
    const calls = installCounts(() => EMULATOR_DOWN)
    renderAt(<Dashboard />, ['/'])
    await settle()
    expect(calls.counts).toBe(1)

    for (const delay of [3000, 4000, 5000, 5000, 5000]) {
      await tick(delay)
    }
    expect(calls.counts).toBe(6)
    expect(screen.queryByText('Retrying…')).toBeNull()
    expect(screen.getByText(/emulator is not answering/)).toBeTruthy()

    // No timer is left behind once the attempts are spent.
    await tick(60000)
    expect(calls.counts).toBe(6)

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await settle()
    expect(calls.counts).toBe(7)
    expect(screen.getByText('Retrying…')).toBeTruthy()
  })
})
