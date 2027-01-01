// Shared pieces of the AWS Organizations pages: the Organizations call through /api/exec,
// the policy-type table, the formatters and the organization breadcrumbs.
import { api } from '../api'

export const orgCall = (account, region, operation, params = {}) =>
  api.exec(
    { account, region, service: 'organizations', operation, params },
    { keepErrors: true },
  )

export function orgPayload(reply) {
  try {
    return JSON.parse(reply.body || '{}')
  } catch {
    return {}
  }
}

export function orgReply(reply, action) {
  return reply.ok ? null : `Could not ${action}: ${reply.error || `HTTP ${reply.status || 0}`}.`
}

export const POLICY_CATEGORIES = ['Authorization policies', 'Management policies']

export const POLICY_TYPES = [
  {
    type: 'SERVICE_CONTROL_POLICY',
    label: 'Service control policies',
    category: 'Authorization policies',
    description:
      'Set the maximum permissions available to IAM users and roles in member accounts.',
  },
  {
    type: 'RESOURCE_CONTROL_POLICY',
    label: 'Resource control policies',
    category: 'Authorization policies',
    description: 'Set the maximum permissions available on resources in member accounts.',
  },
  {
    type: 'DECLARATIVE_POLICY_EC2',
    label: 'Declarative policies',
    category: 'Management policies',
    description: 'Declare and enforce EC2 service configurations across accounts.',
  },
  {
    type: 'BACKUP_POLICY',
    label: 'Backup policies',
    category: 'Management policies',
    description: 'Apply backup plans to resources across accounts.',
  },
  {
    type: 'TAG_POLICY',
    label: 'Tag policies',
    category: 'Management policies',
    description: 'Standardize the tags attached to resources.',
  },
  {
    type: 'CHATBOT_POLICY',
    label: 'Chat applications policies',
    category: 'Management policies',
    description: 'Control access to accounts from chat applications.',
  },
  {
    type: 'AISERVICES_OPT_OUT_POLICY',
    label: 'AI services opt-out policies',
    category: 'Management policies',
    description: 'Control data collection by AI services.',
  },
  {
    type: 'SECURITYHUB_POLICY',
    label: 'Security Hub policies',
    category: 'Management policies',
    description: 'Apply Security Hub configuration across accounts.',
  },
]

export const policyTypeOf = (type) =>
  POLICY_TYPES.find((entry) => entry.type === type) || {
    type,
    label: type,
    category: 'Management policies',
    description: '',
  }

// SCPs are on for every organization; the other types only when the root says so.
export function policyTypeEnabled(root, type) {
  return (
    type === 'SERVICE_CONTROL_POLICY' ||
    (root?.PolicyTypes || []).some((item) => item.Type === type && item.Status === 'ENABLED')
  )
}

const FEATURE_SETS = {
  ALL: 'All features',
  CONSOLIDATED_BILLING: 'Consolidated billing features',
}

export const featureSetLabel = (value) => FEATURE_SETS[value] || value || '—'

const targetOf = (id) => {
  const value = String(id || '')
  if (value.startsWith('r-')) return 'root'
  if (value.startsWith('ou-')) return 'ou'
  return 'account'
}

export const targetLabel = (id) => {
  const kind = targetOf(id)
  if (kind === 'root') return 'root'
  return kind === 'ou' ? 'organizational unit' : 'account'
}

function joinedDate(value) {
  const seconds = Number(value)
  if (!seconds) return ''
  const date = new Date(seconds < 1e12 ? seconds * 1e3 : seconds)
  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`
}

export function joinedLabel(account) {
  const date = joinedDate(account?.JoinedTimestamp)
  return date ? `${account?.JoinedMethod === 'CREATED' ? 'Created' : 'Joined'} ${date}` : ''
}

export function organizationsBreadcrumbs(...rest) {
  return [{ text: 'AWS Organizations', href: '/organizations/home' }, ...rest]
}

const csvCell = (value) => {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function accountsCsv(accounts) {
  const rows = [['Account name', 'Account ID', 'Email', 'Status', 'Joined method', 'Joined date']]
  for (const account of accounts) {
    rows.push([
      account.Name,
      account.Id,
      account.Email,
      account.Status,
      account.JoinedMethod || '',
      joinedDate(account.JoinedTimestamp),
    ])
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\n')
}

export function downloadCsv(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
