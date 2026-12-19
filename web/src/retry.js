import { useCallback, useEffect, useRef, useState } from 'react'

export const EMULATOR_UNREACHABLE = 'emulator_unreachable'

export const RETRY_ATTEMPTS = 5

// The emulator restarting or a store reset takes tens of seconds, so a few reads ride it out.
export const retryDelay = (attempt) => Math.min(5000, 3000 + attempt * 1000)

export const isEmulatorUnreachable = (error) => error?.code === EMULATOR_UNREACHABLE

/**
 * Run `load`, and while it fails with `emulator_unreachable` retry a few times with a
 * short backoff. Stops as soon as a read answers; `run` is the manual refresh.
 */
export function useEmulatorRetry(load, { attempts = RETRY_ATTEMPTS, delay = retryDelay } = {}) {
  const [error, setError] = useState(null)
  const [retrying, setRetrying] = useState(false)
  const timer = useRef(null)
  const chain = useRef(0)
  const loadRef = useRef(load)
  loadRef.current = load

  const execute = useCallback(
    async function runAttempt(id, attempt) {
      try {
        await loadRef.current()
        if (chain.current !== id) return
        setError(null)
        setRetrying(false)
      } catch (err) {
        if (chain.current !== id) return
        setError(err)
        if (isEmulatorUnreachable(err) && attempt < attempts) {
          setRetrying(true)
          timer.current = setTimeout(() => {
            timer.current = null
            runAttempt(id, attempt + 1)
          }, delay(attempt))
        } else {
          setRetrying(false)
        }
      }
    },
    [attempts, delay],
  )

  const run = useCallback(() => {
    chain.current += 1
    const id = chain.current
    clearTimeout(timer.current)
    timer.current = null
    setRetrying(false)
    return execute(id, 0)
  }, [execute])

  useEffect(
    () => () => {
      chain.current += 1
      clearTimeout(timer.current)
    },
    [],
  )

  return { error, retrying, run }
}
