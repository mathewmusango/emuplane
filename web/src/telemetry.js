// Optional browser spans through the OTLP/HTTP JSON exporter: off unless the control names an
// endpoint in /api/meta. A span names a method, a path and a status, never a credential.

let endpoint = ''

const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')

const randomHex = (length) => {
  const bytes = new Uint8Array(length)
  const source = globalThis.crypto
  if (source && source.getRandomValues) source.getRandomValues(bytes)
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256)
  return hex(bytes)
}

export const configureTelemetry = (telemetry) => {
  endpoint = String(telemetry?.traces_endpoint || '').trim()
}

export const telemetryEndpoint = () => endpoint

export const startSpan = (name, attributes = {}) => {
  if (!endpoint) return null
  return { name, attributes, traceId: randomHex(16), spanId: randomHex(8), start: Date.now() }
}

export const traceparentOf = (span) =>
  span ? `00-${span.traceId}-${span.spanId}-01` : ''

const otlpSpan = (span, status) => ({
  traceId: span.traceId,
  spanId: span.spanId,
  name: span.name,
  kind: 3,
  startTimeUnixNano: `${span.start}000000`,
  endTimeUnixNano: `${Date.now()}000000`,
  attributes: [
    ...Object.entries(span.attributes).map(([key, value]) => ({
      key,
      value:
        typeof value === 'number'
          ? { intValue: String(value) }
          : { stringValue: String(value) },
    })),
    { key: 'http.response.status_code', value: { intValue: String(status || 0) } },
  ],
  status: status >= 500 ? { code: 2 } : {},
})

export const otlpSpansPayload = (spans) => ({
  resourceSpans: [
    {
      resource: {
        attributes: [{ key: 'service.name', value: { stringValue: 'emuplane-console' } }],
      },
      scopeSpans: [{ scope: { name: 'emuplane-console' }, spans }],
    },
  ],
})

export const finishSpan = (span, status = 0) => {
  if (!span || !endpoint) return
  try {
    globalThis
      .fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(otlpSpansPayload([otlpSpan(span, status)])),
        keepalive: true,
        credentials: 'omit',
      })
      .catch(() => {})
  } catch {
    // An unreachable collector never breaks a console action.
  }
}
