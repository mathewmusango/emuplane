// Shared helpers for the Lambda pages: parsing an /api/exec answer, formatting and the action wrapper.
import { useCallback, useState } from 'react'
import { api } from '../api'

// A refusal from the emulator is a result on these pages: read `ok` rather than catching the status.
export const run = (payload) => api.exec(payload, { keepErrors: true })

export const RUNTIMES = [
  { label: 'Python 3.12', value: 'python3.12' },
  { label: 'Python 3.13', value: 'python3.13' },
  { label: 'Node.js 20.x', value: 'nodejs20.x' },
  { label: 'Node.js 22.x', value: 'nodejs22.x' },
  { label: 'Java 21', value: 'java21' },
  { label: '.NET 8', value: 'dotnet8' },
  { label: 'Provided.al2023', value: 'provided.al2023' },
  { label: 'Custom runtime', value: 'provided.al2' },
]

export const ARCHITECTURES = [
  { label: 'x86_64', value: 'x86_64' },
  { label: 'arm64', value: 'arm64' },
]

export function payloadOf(answer) {
  try {
    return JSON.parse(answer?.body || '{}')
  } catch {
    return {}
  }
}

export function missing(answer) {
  const kind = payloadOf(answer).__type || ''
  return !answer?.ok && /NotFound|does not exist/i.test(kind || answer?.error || '')
}

export function reply(answer, what) {
  if (answer?.ok) return null
  return `Could not ${what}: ${answer?.error || `HTTP ${answer?.status}`}.`
}

export function stamp(value) {
  if (!value) return '\u2014'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return String(value)
  return `${parsed.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

export function megabytes(value) {
  return value === undefined || value === null ? '\u2014' : `${value} MB`
}

export function bytes(value) {
  const number = Number(value)
  if (value === undefined || value === null || Number.isNaN(number)) return '\u2014'
  if (number < 1024) return `${number} bytes`
  if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KB`
  if (number < 1024 * 1024 * 1024) return `${(number / 1024 / 1024).toFixed(1)} MB`
  return `${(number / 1024 / 1024 / 1024).toFixed(1)} GB`
}

export function policyStatements(text) {
  if (!text) return []
  try {
    const parsed = typeof text === 'string' ? JSON.parse(text) : text
    if (Array.isArray(parsed?.Statement)) return parsed.Statement
    return parsed?.Statement ? [parsed.Statement] : []
  } catch {
    return []
  }
}

export function policyValue(value) {
  if (value === undefined || value === null) return '\u2014'
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return Object.entries(value)
    .map(([key, entry]) => `${key}: ${policyValue(entry)}`)
    .join('; ')
}

export function policyCondition(condition) {
  if (!condition || typeof condition !== 'object') return '\u2014'
  const parts = []
  for (const [operator, entries] of Object.entries(condition)) {
    if (!entries || typeof entries !== 'object') {
      parts.push(`${operator}: ${policyValue(entries)}`)
      continue
    }
    for (const [key, value] of Object.entries(entries)) {
      parts.push(`${operator} ${key}: ${policyValue(value)}`)
    }
  }
  return parts.join('; ') || '\u2014'
}

export function codePath(location) {
  if (!location) return ''
  try {
    return new URL(location).pathname
  } catch {
    return location
  }
}

export function stateOf(value) {
  if (!value || value === 'Active') {
    return { type: 'success', text: 'Active' }
  }
  return { type: 'in-progress', text: value }
}

export function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(reader.error || new Error('Could not read the file'))
    reader.readAsDataURL(file)
  })
}

export function useFlash() {
  const [flash, setFlash] = useState([])
  const add = useCallback((type, content) => {
    const id = `flash-${Date.now()}-${Math.random().toString(16).slice(2)}`
    setFlash((all) => [
      ...all,
      {
        id,
        type,
        content,
        dismissible: true,
        onDismiss: () => setFlash((items) => items.filter((item) => item.id !== id)),
      },
    ])
  }, [])
  return [flash, add]
}

export function envText(variables) {
  return Object.entries(variables || {})
    .map(([key, value]) => `${key}=${value}`)
    .join(', ')
}
