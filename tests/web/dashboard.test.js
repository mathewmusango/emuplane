// The CloudWatch dashboard body helpers: widgets read into editable rows and written back.

import { describe, expect, it } from 'vitest'
import {
  blankRow,
  blankWidget,
  dashboardWindow,
  epochOf,
  metricEntry,
  metricRow,
  parseDashboard,
  removeWidget,
  replaceWidget,
  serializeDashboard,
  widgetForm,
  widgetFromForm,
  widgetRows,
  widgetSummary,
} from '../../web/src/dashboard'

describe('dashboard bodies', () => {
  it('reads a body that is not JSON or has no widgets as an empty list', () => {
    expect(parseDashboard('{"widgets": [{"type": "metric"}]}')).toHaveLength(1)
    expect(parseDashboard('{"widgets": "none"}')).toEqual([])
    expect(parseDashboard('not json')).toEqual([])
    expect(parseDashboard('')).toEqual([])
  })

  it('writes a body the console can read back', () => {
    const widgets = [{ type: 'metric', width: 12, properties: { title: 'One' } }]
    expect(JSON.parse(serializeDashboard(widgets))).toEqual({ widgets })
  })

  it('replaces and removes a widget by index', () => {
    const widgets = [{ properties: { title: 'one' } }, { properties: { title: 'two' } }]
    expect(replaceWidget(widgets, 1, { properties: { title: 'changed' } })[1]).toEqual({
      properties: { title: 'changed' },
    })
    expect(removeWidget(widgets, 0)).toEqual([{ properties: { title: 'two' } }])
  })
})

describe('metric rows', () => {
  it('reads the dimensions, statistic, period and label out of a metric query', () => {
    expect(
      metricRow(['Ops/Console', 'Invocations', 'Env', 'test', 'Kind', 'count', { stat: 'Sum', period: 300, label: 'calls' }]),
    ).toEqual({
      namespace: 'Ops/Console',
      metricName: 'Invocations',
      dimensions: 'Env=test, Kind=count',
      stat: 'Sum',
      period: 300,
      label: 'calls',
    })
    expect(metricRow(['Ops/Console', 'Invocations'])).toEqual({
      ...blankRow(),
      namespace: 'Ops/Console',
      metricName: 'Invocations',
    })
    expect(metricRow(['Ops/Console'])).toBeNull()
  })

  it('writes a query back with its dimensions and options', () => {
    expect(
      metricEntry({
        ...blankRow(),
        namespace: 'Ops/Console',
        metricName: 'Invocations',
        dimensions: 'Env=test, Kind=count',
        stat: 'Sum',
        period: '300',
        label: 'calls',
      }),
    ).toEqual([
      'Ops/Console',
      'Invocations',
      'Env',
      'test',
      'Kind',
      'count',
      { stat: 'Sum', period: 300, label: 'calls' },
    ])
    expect(metricEntry({ ...blankRow(), namespace: 'Ops/Console', metricName: 'Invocations' })).toEqual([
      'Ops/Console',
      'Invocations',
      { stat: 'Average', period: 60 },
    ])
  })

  it('keeps a value that itself contains an equals sign', () => {
    expect(
      metricEntry({ ...blankRow(), namespace: 'N', metricName: 'M', dimensions: 'Token=a=b' }),
    ).toEqual(['N', 'M', 'Token', 'a=b', { stat: 'Average', period: 60 }])
  })

  it('gives a widget with no metrics one blank row to edit', () => {
    expect(widgetRows({ type: 'metric', properties: {} })).toEqual([blankRow()])
  })
})

describe('widget forms', () => {
  it('builds a metric widget from the form and skips rows without a namespace or metric name', () => {
    const widget = widgetFromForm({
      type: 'metric',
      title: ' Calls ',
      view: 'bar',
      width: '12',
      rows: [
        { ...blankRow(), namespace: 'Ops/Console', metricName: 'Invocations' },
        blankRow(),
        { ...blankRow(), namespace: 'Ops/Console' },
      ],
    })
    expect(widget).toEqual({
      type: 'metric',
      width: 12,
      height: 6,
      properties: {
        title: 'Calls',
        view: 'bar',
        metrics: [['Ops/Console', 'Invocations', { stat: 'Average', period: 60 }]],
      },
    })
  })

  it('carries a gauge maximum only on a gauge and clamps the width', () => {
    const gauge = widgetFromForm({ ...widgetForm(blankWidget('metric')), view: 'gauge', max: '100', width: '40' })
    expect(gauge.width).toBe(24)
    expect(gauge.properties.max).toBe(100)
    expect(
      widgetFromForm({ ...widgetForm(blankWidget('metric')), view: 'pie', max: '100' }).properties.max,
    ).toBeUndefined()
    expect(widgetFromForm({ ...widgetForm(blankWidget('metric')), width: '-3' }).width).toBe(1)
    expect(widgetFromForm({ ...widgetForm(blankWidget('metric')), width: '' }).width).toBe(12)
  })

  it('builds a text widget and reads it back into the form', () => {
    const text = widgetFromForm({ type: 'text', text: 'Notes', width: '24' })
    expect(text).toEqual({ type: 'text', width: 24, height: 3, properties: { markdown: 'Notes' } })
    expect(widgetForm(text)).toMatchObject({ type: 'text', text: 'Notes', width: 24 })
  })

  it('summarises a widget for the editor list', () => {
    expect(widgetSummary({ type: 'metric', width: 8, properties: { title: 'Calls', view: 'pie' } }, 0)).toEqual({
      title: 'Calls',
      type: 'metric',
      view: 'pie',
      width: 8,
      queries: 0,
    })
    expect(widgetSummary({ type: 'text', properties: {} }, 2).title).toBe('Text 3')
    expect(widgetSummary({ type: 'metric', properties: {} }, 1).title).toBe('Widget 2')
  })
})

describe('dashboard windows', () => {
  it('reads a time as epoch seconds from an ISO string or epoch milliseconds', () => {
    expect(epochOf('2026-12-01T00:00:00Z', 0)).toBe(1796083200)
    expect(epochOf('1796083200000', 0)).toBe(1796083200)
    expect(epochOf('', 42)).toBe(42)
    expect(epochOf('nonsense', 42)).toBe(42)
  })

  it('windows a preset back from now and a custom range from its own bounds', () => {
    const now = 1796086800
    expect(dashboardWindow('60', '', '', now)).toEqual({ start: now - 3600, end: now })
    expect(dashboardWindow(undefined, '', '', now)).toEqual({ start: now - 1440 * 60, end: now })
    expect(dashboardWindow('custom', '2026-12-01T00:00:00Z', '2026-12-01T01:00:00Z', now)).toEqual({
      start: 1796083200,
      end: 1796086800,
    })
    expect(dashboardWindow('custom', '', '', now)).toEqual({ start: now - 3600, end: now })
  })
})
