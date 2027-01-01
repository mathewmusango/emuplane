// CloudWatch dashboard bodies: widgets read into editable queries and written back.

export const WIDGET_TYPES = [
  { label: 'Metric', value: 'metric' },
  { label: 'Text', value: 'text' },
]

export const WIDGET_VIEWS = [
  { label: 'Line', value: 'timeSeries' },
  { label: 'Bar', value: 'bar' },
  { label: 'Pie', value: 'pie' },
  { label: 'Single value', value: 'singleValue' },
  { label: 'Gauge', value: 'gauge' },
  { label: 'Table', value: 'table' },
]

export const WIDGET_STATISTICS = ['Average', 'Sum', 'Minimum', 'Maximum', 'SampleCount']

export const DEFAULT_VIEW = 'timeSeries'

export function parseDashboard(body) {
  try {
    const parsed = JSON.parse(body || '{}')
    return Array.isArray(parsed?.widgets) ? parsed.widgets : []
  } catch {
    return []
  }
}

export function serializeDashboard(widgets) {
  return JSON.stringify({ widgets }, null, 2)
}

export function blankRow() {
  return {
    namespace: '',
    metricName: '',
    dimensions: '',
    stat: 'Average',
    period: 60,
    label: '',
  }
}

// `["Namespace", "MetricName", "Dim", "Value", …, { stat, period, label }]` as an editable row.
export function metricRow(entry) {
  if (!Array.isArray(entry) || entry.length < 2) return null
  const [namespace, metricName, ...rest] = entry
  const row = { ...blankRow(), namespace: String(namespace || ''), metricName: String(metricName || '') }
  const dimensions = []
  for (let index = 0; index < rest.length; index += 1) {
    const part = rest[index]
    if (part && typeof part === 'object') {
      if (part.stat) row.stat = String(part.stat)
      if (part.period) row.period = Number(part.period) || 60
      if (part.label) row.label = String(part.label)
      continue
    }
    const value = rest[index + 1]
    if (typeof value === 'string') {
      dimensions.push(`${part}=${value}`)
      index += 1
    }
  }
  row.dimensions = dimensions.join(', ')
  return row
}

export function metricEntry(row) {
  const dimensions = String(row.dimensions || '')
    .split(',')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .flatMap((pair) => {
      const [name, ...rest] = pair.split('=')
      return name.trim() ? [name.trim(), rest.join('=').trim()] : []
    })
  return [
    String(row.namespace || '').trim(),
    String(row.metricName || '').trim(),
    ...dimensions,
    {
      stat: row.stat || 'Average',
      period: Number(row.period) || 60,
      ...(row.label ? { label: String(row.label) } : {}),
    },
  ]
}

export function widgetRows(widget) {
  const metrics = widget?.properties?.metrics
  const rows = Array.isArray(metrics) ? metrics.map(metricRow).filter(Boolean) : []
  return rows.length ? rows : [blankRow()]
}

// A widget's editable fields: the form state the visual editor holds.
export function widgetForm(widget) {
  const properties = widget?.properties || {}
  const type = widget?.type === 'text' ? 'text' : 'metric'
  return {
    type,
    title: String(properties.title || ''),
    view: properties.view || DEFAULT_VIEW,
    width: Number(widget?.width) || (type === 'text' ? 24 : 12),
    max: properties.max ?? '',
    text: String(properties.markdown || properties.text || ''),
    rows: type === 'metric' ? widgetRows(widget) : [blankRow()],
  }
}

export function blankWidget(type = 'metric') {
  return widgetFromForm({ ...widgetForm({ type }), title: '' })
}

// The widget body written back from the form. Rows without a namespace or metric name are skipped.
export function widgetFromForm(form) {
  const width = Math.max(1, Math.min(24, Number(form.width) || 12))
  const title = String(form.title || '').trim()
  if (form.type === 'text') {
    return {
      type: 'text',
      width,
      height: 3,
      properties: { ...(title ? { title } : {}), markdown: String(form.text || '') },
    }
  }
  const metrics = (form.rows || [])
    .filter((row) => String(row.namespace || '').trim() && String(row.metricName || '').trim())
    .map(metricEntry)
  return {
    type: 'metric',
    width,
    height: 6,
    properties: {
      ...(title ? { title } : {}),
      view: form.view || DEFAULT_VIEW,
      ...(form.view === 'gauge' && Number(form.max) > 0 ? { max: Number(form.max) } : {}),
      metrics,
    },
  }
}

export function widgetSummary(widget, index) {
  const properties = widget?.properties || {}
  const type = widget?.type === 'text' ? 'text' : 'metric'
  return {
    title: properties.title || (type === 'text' ? `Text ${index + 1}` : `Widget ${index + 1}`),
    type,
    view: type === 'text' ? 'text' : properties.view || DEFAULT_VIEW,
    width: Number(widget?.width) || 0,
    queries: Array.isArray(properties.metrics) ? properties.metrics.length : 0,
  }
}

export function replaceWidget(widgets, index, widget) {
  return widgets.map((item, at) => (at === index ? widget : item))
}

export function removeWidget(widgets, index) {
  return widgets.filter((item, at) => at !== index)
}

// An ISO 8601 time or epoch milliseconds as epoch seconds.
export function epochOf(text, fallbackSeconds) {
  const value = String(text || '').trim()
  if (!value) return fallbackSeconds
  if (/^\d+$/.test(value)) return Math.floor(Number(value) / 1000) || Number(value)
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? fallbackSeconds : Math.floor(parsed / 1000)
}

// The query window for a preset in minutes or a custom start/end pair.
export function dashboardWindow(range, start = '', end = '', now = Math.floor(Date.now() / 1000)) {
  if (range === 'custom') {
    return { start: epochOf(start, now - 3600), end: epochOf(end, now) }
  }
  const minutes = Number(range) || 1440
  return { start: now - minutes * 60, end: now }
}
