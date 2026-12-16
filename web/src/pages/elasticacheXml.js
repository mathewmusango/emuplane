// ElastiCache answers the Query API's XML. The console's `/api/exec` hands that XML
// back verbatim, so the pages parse it once here into plain objects and lists.

function elementValue(element) {
  const children = Array.from(element.children || [])
  if (children.length === 0) return (element.textContent || '').trim()
  const out = {}
  for (const child of children) {
    const key = child.localName || String(child.nodeName).replace(/^.*:/, '')
    const value = elementValue(child)
    if (Object.prototype.hasOwnProperty.call(out, key)) {
      if (!Array.isArray(out[key])) out[key] = [out[key]]
      out[key].push(value)
    } else {
      out[key] = value
    }
  }
  return out
}

/** One XML document as nested objects: repeated tags become arrays, leaves become text. */
export function xmlToObject(xml) {
  const text = String(xml || '').trim()
  if (!text) return {}
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  const failure = doc.querySelector('parsererror')
  if (failure) {
    throw new Error(failure.textContent.trim() || 'Invalid XML')
  }
  const root = doc.documentElement
  if (!root) return {}
  const key = root.localName || String(root.nodeName)
  return { [key]: elementValue(root) }
}

/** A value as a list: XML repeats tags, and a single answer is still one row. */
export function asList(value) {
  if (value === undefined || value === null || value === '') return []
  return Array.isArray(value) ? value : [value]
}

/** A named list wrapper (`<Key><Item>…`) as an array of items. */
export function namedList(container, key, itemKey = 'member') {
  const wrap = container?.[key]
  if (wrap === undefined || wrap === null || wrap === '') return []
  if (Array.isArray(wrap)) return wrap
  if (typeof wrap !== 'object') return []
  if (itemKey && Object.prototype.hasOwnProperty.call(wrap, itemKey)) {
    return asList(wrap[itemKey])
  }
  if (Object.prototype.hasOwnProperty.call(wrap, 'member')) {
    return asList(wrap.member)
  }
  return [wrap]
}

/**
 * One `/api/exec` answer as `{ ok, result, error }`.
 * The Query API wraps its fields in `<ActionResult>`; a few actions leave it empty.
 */
export function execResult(answer) {
  if (!answer?.ok) {
    return {
      ok: false,
      status: answer?.status ?? 0,
      error: answer?.error || `HTTP ${answer?.status ?? 0}`,
    }
  }
  try {
    const parsed = xmlToObject(answer.body)
    const rootName = Object.keys(parsed)[0]
    const root = parsed[rootName] || {}
    if (root.ErrorResponse || root.Error) {
      const error = root.ErrorResponse?.Error || root.Error || {}
      return {
        ok: false,
        status: answer?.status ?? 0,
        error: error.Message || error.message || answer?.error || 'request failed',
      }
    }
    const resultKey = Object.keys(root).find((key) => key.endsWith('Result'))
    const result = resultKey ? root[resultKey] : root
    return { ok: true, result: result && typeof result === 'object' ? result : {}, root }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: `Could not read the ElastiCache response: ${err.message}`,
    }
  }
}
