import { useEffect, useMemo, useRef, useState } from 'react'
import { Star } from 'lucide-react'
import ScaledIcon from './ScaledIcon'
import { serviceLabel } from '../serviceLabels'
import { describeService, groupByCategory } from '../serviceCatalogue'
import { useFavorites, useRecent } from '../prefs'
import { ServiceIcon } from '../serviceIcons'
import './services-menu.css'

// The services menu: a category rail on the left, the services on the right, alphabetical inside each pane.

const SIZE_KEY = 'emuplane:services-menu-size'
const MIN_WIDTH = 480
const MIN_HEIGHT = 260
const clampSize = ({ width, height }) => ({
  width: Math.min(Math.max(Math.round(width), MIN_WIDTH), Math.max(MIN_WIDTH, window.innerWidth - 24)),
  height: Math.min(Math.max(Math.round(height), MIN_HEIGHT), Math.max(MIN_HEIGHT, window.innerHeight - 24)),
})

const storedSize = () => {
  try {
    const value = JSON.parse(localStorage.getItem(SIZE_KEY) || 'null')
    if (!value || !Number.isFinite(value.width) || !Number.isFinite(value.height)) return null
    return clampSize(value)
  } catch {
    return null
  }
}

export default function ServicesMenu({ names, account, onClose, onPick }) {
  const panel = useRef(null)
  const filterRef = useRef(null)
  const filterShown = useRef(false)

  const { favorites, toggleFavorite, isFavorite } = useFavorites(account)
  const { recent, addRecent } = useRecent(account)
  const [pane, setPane] = useState(() => (recent.length ? 'recent' : 'all'))
  const [filter, setFilter] = useState('')
  const [active, setActive] = useState(-1)
  const [size, setSize] = useState(storedSize)
  const grouped = useMemo(() => groupByCategory(names), [names])
  const categories = grouped.map((group) => group.category)

  useEffect(() => {
    const shown = filter.length > 0
    if (shown && !filterShown.current) filterRef.current?.focus()
    filterShown.current = shown
  }, [filter])

  useEffect(() => {
    if (!size) return
    try {
      localStorage.setItem(SIZE_KEY, JSON.stringify(size))
    } catch {
      // storage denied: the panel keeps the size for this page's lifetime
    }
  }, [size])

  useEffect(() => {
    const typing = (target) => /^(input|textarea|select)$/i.test(target?.tagName || '')
    const onKey = (event) => {
      if (event.key === 'Escape') {
        if (filter) {
          setFilter('')
          setActive(-1)
          return
        }
        onClose()
        return
      }
      // A printable key starts the filter, the way a list's type-ahead does.
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key.length !== 1 || typing(event.target)) return
      event.preventDefault()
      setFilter((current) => current + event.key)
      setActive(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [filter, onClose])

  const list = () => {
    if (pane === 'recent') {
      return [...new Set(recent)].filter((name) => names.includes(name)).sort()
    }
    if (pane === 'favorites') {
      return [...new Set(favorites)].filter((name) => names.includes(name)).sort()
    }
    if (pane === 'all') return [...names].sort()
    const group = grouped.find((item) => item.category === pane)
    return group ? group.services : []
  }

  const query = filter.trim().toLowerCase()
  const matched = useMemo(() => {
    if (!query) return null
    return [...names]
      .filter(
        (name) =>
          name.toLowerCase().includes(query) ||
          serviceLabel(name).toLowerCase().includes(query) ||
          describeService(name).toLowerCase().includes(query),
      )
      .sort((left, right) => serviceLabel(left).localeCompare(serviceLabel(right)))
  }, [names, query])

  const rows = matched ?? list()

  const title = query
    ? `${rows.length} ${rows.length === 1 ? 'match' : 'matches'}`
    : pane === 'recent'
      ? 'Recently visited'
      : pane === 'favorites'
        ? 'Favorites'
        : pane === 'all'
          ? 'All services'
          : pane

  const choose = (name) => {
    addRecent(name)
    onPick(name)
    onClose()
  }

  const resetSize = () => {
    setSize(null)
    try {
      localStorage.removeItem(SIZE_KEY)
    } catch {
      // storage denied: the default size stands
    }
  }

  const onCornerDown = (event) => {
    event.preventDefault()
    const rect = panel.current?.getBoundingClientRect()
    const start = {
      x: event.clientX,
      y: event.clientY,
      width: rect?.width || MIN_WIDTH,
      height: rect?.height || MIN_HEIGHT,
    }
    const onMove = (moveEvent) => {
      setSize(
        clampSize({
          width: start.width + moveEvent.clientX - start.x,
          height: start.height + moveEvent.clientY - start.y,
        }),
      )
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const onCornerKey = (event) => {
    const step = event.shiftKey ? 48 : 16
    const sides = { ArrowRight: ['width', step], ArrowLeft: ['width', -step], ArrowDown: ['height', step], ArrowUp: ['height', -step] }
    const side = sides[event.key]
    if (!side) return
    event.preventDefault()
    const rect = panel.current?.getBoundingClientRect()
    const base = size || { width: rect?.width || MIN_WIDTH, height: rect?.height || MIN_HEIGHT }
    setSize(clampSize({ ...base, [side[0]]: base[side[0]] + side[1] }))
  }

  return (
    <>
      <div className="services-menu__scrim" onClick={onClose} aria-hidden="true" />
      <div
        className="services-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Services"
        ref={panel}
        style={size ? { width: size.width, height: size.height, maxHeight: 'none' } : undefined}
      >
        <div className="services-menu__nav">
          <button
            type="button"
            className={`services-menu__link${pane === 'recent' ? ' is-active' : ''}`}
            onClick={() => setPane('recent')}
          >
            Recently visited
          </button>
          <button
            type="button"
            className={`services-menu__link${pane === 'favorites' ? ' is-active' : ''}`}
            onClick={() => setPane('favorites')}
          >
            Favorites
          </button>
          <button
            type="button"
            className={`services-menu__link${pane === 'all' ? ' is-active' : ''}`}
            onClick={() => setPane('all')}
          >
            All services
          </button>
          <hr className="services-menu__rule" />
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className={`services-menu__link${pane === category ? ' is-active' : ''}`}
              onClick={() => setPane(category)}
            >
              {category}
            </button>
          ))}
        </div>

        <div className="services-menu__list">
          <div className="services-menu__head">
            {filter && (
              <input
                ref={filterRef}
                type="search"
                className="services-menu__filter"
                placeholder="Filter services"
                aria-label="Filter services"
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value)
                  setActive(-1)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    setActive((index) => Math.min(index + 1, rows.length - 1))
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault()
                    setActive((index) => Math.max(index - 1, -1))
                  } else if (event.key === 'Enter') {
                    event.preventDefault()
                    const name = rows[active] ?? rows[0]
                    if (name) choose(name)
                  }
                }}
              />
            )}
            <div className="services-menu__title-row">
              <h2 className="services-menu__title">{title}</h2>
              {size && (
                <button
                  type="button"
                  className="services-menu__reset"
                  onClick={resetSize}
                >
                  Reset size
                </button>
              )}
            </div>
          </div>
          <div className="services-menu__scroll">
            {rows.length === 0 ? (
              <p className="services-menu__empty">
                {query
                  ? 'No service matches that.'
                  : pane === 'recent'
                    ? 'Nothing visited yet. Open a service and it lands here.'
                    : pane === 'favorites'
                      ? 'No favorites yet. Star a service on All services.'
                      : 'Nothing in this category.'}
              </p>
            ) : (
              <ul className="services-menu__items">
                {rows.map((name, index) => (
                  <li key={name} className="services-menu__row">
                    {/* The star leads the row, centred on the option it stars. */}
                    <button
                      type="button"
                      className={`services-menu__star${isFavorite(name) ? ' is-favorite' : ''}`}
                      aria-pressed={isFavorite(name)}
                      aria-label={
                        isFavorite(name)
                          ? `Remove ${serviceLabel(name)} from favorites`
                          : `Add ${serviceLabel(name)} to favorites`
                      }
                      title={
                        isFavorite(name)
                          ? 'Remove from favorites'
                          : 'Add to favorites'
                      }
                      onClick={() => toggleFavorite(name)}
                    >
                      <ScaledIcon as={Star}
                        size={15}
                        fill={isFavorite(name) ? 'currentColor' : 'none'}
                      />
                    </button>
                    <button
                      type="button"
                      className={`services-menu__item${index === active ? ' is-active' : ''}`}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => choose(name)}
                    >
                      {/* The mark spans the name and the description, as the AWS console's does. */}
                      <ServiceIcon name={name} size={34} className="services-menu__icon" />
                      <span className="services-menu__text">
                        <span className="services-menu__name">{serviceLabel(name)}</span>
                        <span className="services-menu__desc">{describeService(name)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div
          className="services-menu__grip"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize the services menu"
          tabIndex={0}
          onPointerDown={onCornerDown}
          onKeyDown={onCornerKey}
          onDoubleClick={resetSize}
        >
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path d="M14 2A12 12 0 0 1 2 14" />
          </svg>
        </div>
      </div>
    </>
  )
}
