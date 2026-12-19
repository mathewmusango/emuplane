import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { useSession } from '../context'
import {
  TOURS,
  loadTourState,
  pendingTours,
  recordTour,
  saveTourState,
} from '../tours'
import './tour.css'

const TARGET_POLL_MS = 80
const TARGET_TRIES = 40
const CARD_WIDTH = 340
const CARD_HEIGHT = 190
const GAP = 12

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))

function cardPosition(rect) {
  const viewportWidth = window.innerWidth || 1024
  const viewportHeight = window.innerHeight || 768
  const below = rect.bottom + GAP
  const above = rect.top - GAP - CARD_HEIGHT
  const fitsBelow = below + CARD_HEIGHT <= viewportHeight
  const fitsAbove = above >= GAP
  const top =
    fitsBelow || !fitsAbove
      ? clamp(below, GAP, viewportHeight - CARD_HEIGHT - GAP)
      : Math.max(above, GAP)
  const left = clamp(
    rect.left + rect.width / 2 - CARD_WIDTH / 2,
    GAP,
    viewportWidth - CARD_WIDTH - GAP,
  )
  return { top, left }
}

// The next/next/next guide over the live console: a spotlight on a stable `data-tour` target, one
// card per step, with Skip/Close/Escape to cancel and an opt-out from every future automatic tour.
export default function TourHost() {
  const navigate = useNavigate()
  const location = useLocation()
  const { meta } = useSession()
  const version = meta?.version || ''
  const [active, setActive] = useState(null)
  const [rect, setRect] = useState(null)
  const queueRef = useRef([])
  const queueIndexRef = useRef(0)
  const startedRef = useRef(false)
  const targetRef = useRef(null)
  const cardRef = useRef(null)

  const begin = useCallback((tours) => {
    if (!tours.length) return
    queueRef.current = tours
    queueIndexRef.current = 0
    setRect(null)
    setActive({ tour: tours[0], index: 0 })
  }, [])

  useEffect(() => {
    if (!meta || startedRef.current) return
    startedRef.current = true
    begin(pendingTours(loadTourState(), version))
  }, [meta, version, begin])

  useEffect(() => {
    const onStart = (event) => {
      const id = event.detail?.id || 'onboarding'
      const tour = TOURS.find((item) => item.id === id)
      if (tour) begin([tour])
    }
    window.addEventListener('emuplane:tour', onStart)
    return () => window.removeEventListener('emuplane:tour', onStart)
  }, [begin])

  const tour = active?.tour || null
  const index = active?.index ?? 0
  const step = tour?.steps?.[index] || null

  function advanceStep(delta) {
    if (!active) return
    const next = active.index + delta
    if (next < 0) return
    if (next >= active.tour.steps.length) {
      endTour('done')
      return
    }
    setRect(null)
    setActive({ ...active, index: next })
  }

  function endTour(reason) {
    if (!active) return
    const current = active.tour
    const isLastQueued = queueIndexRef.current + 1 >= queueRef.current.length
    if (reason === 'done' && !isLastQueued) {
      saveTourState(recordTour(loadTourState(), { id: current.id, version, lastSeen: false }))
      queueIndexRef.current += 1
      setRect(null)
      setActive({ tour: queueRef.current[queueIndexRef.current], index: 0 })
      return
    }
    saveTourState(
      recordTour(loadTourState(), {
        id: current.id,
        version,
        lastSeen: true,
        optedOut: reason === 'opt-out',
      }),
    )
    setRect(null)
    setActive(null)
  }

  useEffect(() => {
    if (!tour || !step) return undefined
    if (step.route && location.pathname !== step.route) {
      navigate(step.route)
    }
    let cancelled = false
    let timer = null
    let attempts = 0
    const locate = () => {
      if (cancelled) return
      const element = document.querySelector(step.target)
      if (element) {
        targetRef.current = element
        if (typeof element.scrollIntoView === 'function') {
          element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
        setRect(element.getBoundingClientRect())
        return
      }
      attempts += 1
      if (attempts >= TARGET_TRIES) {
        // A target that vanished in a refactor is skipped instead of stalling the tour.
        advanceStep(1)
        return
      }
      timer = window.setTimeout(locate, TARGET_POLL_MS)
    }
    locate()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, step, location.pathname, navigate])

  useEffect(() => {
    if (!active) return undefined
    const update = () => {
      const element = targetRef.current
      if (element) setRect(element.getBoundingClientRect())
    }
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [active])

  useEffect(() => {
    if (!active) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        endTour('skip')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  useEffect(() => {
    if (active && rect && cardRef.current) {
      cardRef.current.focus({ preventScroll: true })
    }
  }, [active, rect])

  if (!active || !step || !rect) return null
  const last = index === active.tour.steps.length - 1
  const spot = {
    top: rect.top - 4,
    left: rect.left - 4,
    width: rect.width + 8,
    height: rect.height + 8,
  }
  const card = cardPosition(rect)

  return (
    <div className="tour-layer">
      <div className="tour-blocker" aria-hidden="true" />
      <div className="tour-spot" style={spot} aria-hidden="true" />
      <div
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        ref={cardRef}
        tabIndex={-1}
        style={{ top: card.top, left: card.left }}
      >
        <div className="tour-card__head">
          <span className="tour-card__progress">
            {active.tour.title} · Step {index + 1} of {active.tour.steps.length}
          </span>
          <button
            type="button"
            className="tour-card__close"
            aria-label="Close tour"
            onClick={() => endTour('skip')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <h2 className="tour-card__title" id="tour-title">
          {step.title}
        </h2>
        <p className="tour-card__body" id="tour-body">
          {step.body}
        </p>
        <div className="tour-card__foot">
          <button
            type="button"
            className="tour-card__optout"
            onClick={() => endTour('opt-out')}
          >
            Don't show tours again
          </button>
          <div className="tour-card__actions">
            <button type="button" className="tour-card__skip" onClick={() => endTour('skip')}>
              Skip tour
            </button>
            {index > 0 && (
              <button type="button" className="tour-btn" onClick={() => advanceStep(-1)}>
                Back
              </button>
            )}
            <button
              type="button"
              className="tour-btn tour-btn--primary"
              onClick={() => advanceStep(1)}
            >
              {last ? 'Done' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
