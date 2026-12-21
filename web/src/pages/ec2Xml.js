// EC2 answers Query/XML. `/api/exec` hands the document back verbatim, so the
// pages parse it once here into the shapes the tables and forms use.

function elementValue(element) {
  const children = Array.from(element.children || [])
  if (children.length === 0) return (element.textContent || '').trim()
  // A set wrapper holds `<item>` children: unwrap it to a plain array.
  if (children.every((child) => (child.localName || child.nodeName) === 'item')) {
    return children.map((child) => elementValue(child))
  }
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

function rootValue(xml) {
  const text = String(xml || '').trim()
  if (!text) return {}
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  const failure = doc.querySelector('parsererror')
  if (failure) throw new Error(failure.textContent.trim() || 'Invalid XML')
  if (!doc.documentElement) return {}
  return elementValue(doc.documentElement)
}

/** One `/api/exec` answer as `{ ok, status, error, result }`. */
export function execResult(answer) {
  if (!answer?.ok) {
    return {
      ok: false,
      status: answer?.status ?? 0,
      error: answer?.error || `HTTP ${answer?.status ?? 0}`,
      result: {},
    }
  }
  try {
    const root = rootValue(answer.body)
    const errors = root.Errors?.Error || root.ErrorResponse?.Error || root.Error
    if (errors) {
      const entry = Array.isArray(errors) ? errors[0] : errors
      return {
        ok: false,
        status: answer?.status ?? 400,
        error: entry?.Message || entry?.message || entry?.Code || answer?.error || 'request failed',
        code: entry?.Code || entry?.code || '',
        result: {},
      }
    }
    return { ok: true, status: answer?.status ?? 200, result: root }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: `Could not read the EC2 response: ${err.message}`,
      result: {},
    }
  }
}

/** A set wrapper, a single node or an array as a plain list. */
export function items(value) {
  if (value === undefined || value === null || value === '') return []
  if (Array.isArray(value)) return value
  if (typeof value === 'object' && value.item !== undefined) return items(value.item)
  return [value]
}

/** The first text of a node that may be a value or a single-entry array. */
export function first(value, fallback = '') {
  if (Array.isArray(value)) return first(value[0], fallback)
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'object') return fallback
  return String(value)
}

export function tagsOf(node) {
  return items(node?.tagSet ?? node?.tags)
    .filter((tag) => tag && typeof tag === 'object')
    .map((tag) => ({
      Key: first(tag.key ?? tag.Key),
      Value: first(tag.value ?? tag.Value),
    }))
    .filter((tag) => tag.Key)
}

export function tagValue(tags, key = 'Name') {
  return tags.find((tag) => tag.Key === key)?.Value || ''
}

export function stateOf(node) {
  return first(node?.instanceState?.name ?? node?.state?.name ?? node?.state)
}

export function groupMaps(node) {
  const groups = items(node?.groupSet ?? node?.groups).map((group) => ({
    id: first(group?.groupId ?? group?.groupID ?? group?.id),
    name: first(group?.groupName ?? group?.name),
  }))
  return groups
}
