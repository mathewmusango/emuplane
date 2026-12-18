// One parser and formatter for every policy document the console reads or edits.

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

export function policyProblem(raw) {
  if (!String(raw || '').trim()) return 'Enter a policy document.'
  let doc
  try {
    doc = JSON.parse(raw)
  } catch (err) {
    return `Invalid JSON: ${err.message}`
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return 'A policy document is a JSON object.'
  }
  if (!doc.Statement) return 'A policy document needs a Statement.'
  return ''
}

export function prettyDocument(raw) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw || ''
  }
}
