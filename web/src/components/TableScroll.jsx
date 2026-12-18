// A table inside a narrow section scrolls sideways instead of crushing its columns.
export default function TableScroll({ children, minWidth = 640, label, className = '' }) {
  const region = label ? { role: 'region', 'aria-label': label } : {}
  return (
    <div
      className={`table-scroll ${className}`.trim()}
      {...region}
      tabIndex={0}
      style={{ '--table-min-width': `${minWidth}px` }}
    >
      <div className="table-scroll__inner">{children}</div>
    </div>
  )
}
