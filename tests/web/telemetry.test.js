// Browser spans stay off unless the control names an OTLP endpoint, and never carry a credential.
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  configureTelemetry,
  finishSpan,
  startSpan,
  telemetryEndpoint,
  traceparentOf,
} from '../../web/src/telemetry'

describe('browser telemetry', () => {
  afterEach(() => {
    configureTelemetry(null)
    vi.unstubAllGlobals()
  })

  it('starts no span until an endpoint is configured', () => {
    configureTelemetry({ traces_endpoint: '' })
    expect(telemetryEndpoint()).toBe('')
    expect(startSpan('console /api/meta')).toBeNull()
    expect(traceparentOf(null)).toBe('')
  })

  it('mints W3C ids and posts one OTLP span naming the call', () => {
    const calls = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        calls.push({ url, init })
        return { ok: true }
      }),
    )
    configureTelemetry({ traces_endpoint: 'http://collector:4318/v1/traces' })
    const span = startSpan('console /api/meta', {
      'http.request.method': 'GET',
      'url.path': '/api/meta',
      'emuplane.surface': 'browser',
    })
    expect(span.traceId).toMatch(/^[0-9a-f]{32}$/)
    expect(span.spanId).toMatch(/^[0-9a-f]{16}$/)
    expect(traceparentOf(span)).toBe(`00-${span.traceId}-${span.spanId}-01`)
    finishSpan(span, 200)

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('http://collector:4318/v1/traces')
    expect(calls[0].init.credentials).toBe('omit')
    const body = JSON.parse(calls[0].init.body)
    const exported = body.resourceSpans[0].scopeSpans[0].spans[0]
    expect(exported.name).toBe('console /api/meta')
    expect(exported.kind).toBe(3)
    expect(exported.traceId).toBe(span.traceId)
    expect(exported.spanId).toBe(span.spanId)
    const labels = Object.fromEntries(
      exported.attributes.map((item) => [item.key, item.value.stringValue ?? item.value.intValue]),
    )
    expect(labels['emuplane.surface']).toBe('browser')
    expect(labels['http.request.method']).toBe('GET')
    expect(labels['http.response.status_code']).toBe('200')
    expect(JSON.stringify(body).toLowerCase()).not.toContain('authorization')
  })

  it('survives a collector that refuses the export', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('refused')
      }),
    )
    configureTelemetry({ traces_endpoint: 'http://collector:4318/v1/traces' })
    const span = startSpan('console /api/meta')
    expect(() => finishSpan(span, 200)).not.toThrow()
  })
})
