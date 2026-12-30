// Shared pieces for the CloudFormation pages: the one call wrapper, the status tones
// and the formatters every table uses.
import { api } from '../api'
import { gatewayBase } from '../gatewayUrls'

export const SERVICE = 'cloudformation'

export const STACK_STATUSES = [
  'CREATE_IN_PROGRESS',
  'CREATE_FAILED',
  'CREATE_COMPLETE',
  'ROLLBACK_IN_PROGRESS',
  'ROLLBACK_FAILED',
  'ROLLBACK_COMPLETE',
  'DELETE_IN_PROGRESS',
  'DELETE_FAILED',
  'DELETE_COMPLETE',
  'UPDATE_IN_PROGRESS',
  'UPDATE_COMPLETE_CLEANUP_IN_PROGRESS',
  'UPDATE_COMPLETE',
  'UPDATE_FAILED',
  'UPDATE_ROLLBACK_IN_PROGRESS',
  'UPDATE_ROLLBACK_FAILED',
  'UPDATE_ROLLBACK_COMPLETE_CLEANUP_IN_PROGRESS',
  'UPDATE_ROLLBACK_COMPLETE',
  'REVIEW_IN_PROGRESS',
  'IMPORT_IN_PROGRESS',
  'IMPORT_COMPLETE',
  'IMPORT_ROLLBACK_IN_PROGRESS',
  'IMPORT_ROLLBACK_FAILED',
  'IMPORT_ROLLBACK_COMPLETE',
]

export const DRIFT_STATUSES = ['IN_SYNC', 'MODIFIED', 'DELETED', 'NOT_CHECKED', 'UNKNOWN']

export async function cfnCall(account, region, operation, params = {}) {
  try {
    return await api.exec(
      { account, region, service: SERVICE, operation, params },
      { keepErrors: true },
    )
  } catch (err) {
    return { ok: false, status: 0, error: err.message || 'The console cannot reach the control plane.' }
  }
}

/** The sentence a failed call shows, or '' when it succeeded. */
export function reply(answer, what) {
  if (answer?.ok) return ''
  return `Could not ${what}: ${answer?.error || `HTTP ${answer?.status || 0}`}.`
}

/** An example TemplateURL: an object in this emulator's S3, addressed through the gateway. */
export function templateUrlPlaceholder(gateway) {
  const base = gatewayBase(gateway)
  return base ? `${base}/my-bucket/template.yaml` : 'https://s3.amazonaws.com/my-bucket/template.yaml'
}

/** The hint under a Template URL field: path-style only, read from this account's S3. */
export function templateUrlNote(gateway) {
  return `An S3 URL for a template in this emulator's S3, for example ${templateUrlPlaceholder(gateway)}. The bucket and key are the path (/bucket/key). The host is ignored and the object is read from this account's S3; a bucket in the host name is refused.`
}

export function text(value) {
  return value === undefined || value === null || value === '' ? '\u2014' : String(value)
}

/** Key/value rows from the entries a stack or change set carries (Parameters, Tags). */
export function pairsFromEntries(entries, keyName = 'Key', valueName = 'Value') {
  return (entries || []).map((entry) => ({
    key: String(entry?.[keyName] ?? ''),
    value: String(entry?.[valueName] ?? ''),
  }))
}

/** The `key=value` lines the CloudFormation catalogue parses; a row without a key is skipped. */
export function linesFromPairs(pairs) {
  return (pairs || [])
    .filter((pair) => String(pair.key || '').trim())
    .map((pair) => `${String(pair.key).trim()}=${String(pair.value ?? '').trim()}`)
    .join('\n')
}

export function stamp(value) {
  if (!value) return '\u2014'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return `${date.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

export function stackStatusType(status) {
  const value = String(status || '')
  if (!value) return 'pending'
  if (value === 'CREATE_COMPLETE' || value === 'UPDATE_COMPLETE' || value === 'IMPORT_COMPLETE') {
    return 'success'
  }
  if (value === 'REVIEW_IN_PROGRESS') return 'pending'
  if (value.endsWith('_IN_PROGRESS')) return 'in-progress'
  if (value.endsWith('_FAILED')) return 'error'
  if (value.includes('ROLLBACK_COMPLETE')) return 'warning'
  if (value === 'DELETE_COMPLETE') return 'stopped'
  return 'info'
}

// Stacks that need attention, grouped for the stacks banner.
export function stackStatusGroups(stacks) {
  const rows = stacks || []
  const statusOf = (stack) => String(stack.StackStatus || '')
  return {
    failed: rows.filter((stack) => statusOf(stack).endsWith('_FAILED')),
    rolledBack: rows.filter((stack) =>
      ['ROLLBACK_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE'].includes(statusOf(stack)),
    ),
    busy: rows.filter((stack) => statusOf(stack).endsWith('_IN_PROGRESS')),
  }
}

export function changeSetStatusType(status) {
  if (status === 'CREATE_COMPLETE') return 'success'
  if (status === 'CREATE_IN_PROGRESS') return 'in-progress'
  if (status === 'FAILED') return 'error'
  if (status === 'DELETE_COMPLETE') return 'stopped'
  return 'info'
}

export function executionStatusType(status) {
  if (status === 'EXECUTE_COMPLETE') return 'success'
  if (status === 'EXECUTE_IN_PROGRESS') return 'in-progress'
  if (status === 'EXECUTE_FAILED') return 'error'
  if (status === 'OBSOLETE') return 'stopped'
  if (status === 'AVAILABLE') return 'info'
  return 'pending'
}

export function driftType(status) {
  switch (status) {
    case 'IN_SYNC':
      return 'success'
    case 'DRIFTED':
      return 'error'
    case 'MODIFIED':
      return 'warning'
    case 'DELETED':
      return 'error'
    case 'UNKNOWN':
      return 'warning'
    case 'NOT_CHECKED':
      return 'stopped'
    default:
      return 'info'
  }
}

export function changeActionType(action) {
  switch (action) {
    case 'Add':
      return 'success'
    case 'Modify':
      return 'warning'
    case 'Remove':
      return 'error'
    case 'Import':
      return 'info'
    default:
      return 'info'
  }
}

export function instanceStatusType(status) {
  if (status === 'CURRENT') return 'success'
  if (status === 'OUTDATED') return 'warning'
  if (status === 'INOPERABLE') return 'error'
  return 'info'
}

export function detailedStatusType(status) {
  if (status === 'SUCCEEDED') return 'success'
  if (status === 'RUNNING') return 'in-progress'
  if (status === 'FAILED') return 'error'
  if (status === 'CANCELLED') return 'stopped'
  return 'pending'
}

export function cfnBreadcrumbs(region, ...rest) {
  const home = `/cloudformation/home?region=${region}`
  return [{ text: 'CloudFormation', href: home }, ...rest]
}

/** A template body shown as formatted JSON when it parses, and as it was sent otherwise. */
export function prettyTemplate(body) {
  const raw = String(body || '')
  if (!raw.trim()) return ''
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}
