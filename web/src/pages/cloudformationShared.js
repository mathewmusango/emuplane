// Shared pieces for the CloudFormation pages: the one call wrapper, the status tones
// and the formatters every table uses.
import { api } from '../api'
import { gatewayBase } from '../gatewayUrls'
import { stackNameFromArn } from './cloudformationXml'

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

/** Drift tallies for the stacks overview: in sync, drifted and never checked. */
export function stackDriftCounts(stacks) {
  const rows = stacks || []
  const status = (stack) => String(stack.DriftInformation?.StackDriftStatus || 'NOT_CHECKED')
  return {
    inSync: rows.filter((stack) => status(stack) === 'IN_SYNC').length,
    drifted: rows.filter((stack) =>
      ['DRIFTED', 'MODIFIED', 'DELETED'].includes(status(stack)),
    ).length,
    unchecked: rows.filter((stack) => ['NOT_CHECKED', 'UNKNOWN'].includes(status(stack))).length,
  }
}

/** Where a provisioned resource lives in this console, by its CloudFormation type; '' when it has no page. */
export function resourceHref(resource) {
  const type = String(resource?.ResourceType || '')
  const id = String(resource?.PhysicalResourceId || '')
  if (!id) return ''
  const after = (marker) => (id.includes(marker) ? id.slice(id.lastIndexOf(marker) + marker.length) : id)
  const segment = (marker) => encodeURIComponent(after(marker))
  switch (type) {
    case 'AWS::S3::Bucket':
      return `/s3/buckets/${encodeURIComponent(id)}`
    case 'AWS::DynamoDB::Table':
      return `/dynamodb/tables/${segment('table/')}`
    case 'AWS::Lambda::Function':
      return `/lambda/functions/${segment('function:')}`
    case 'AWS::Logs::LogGroup':
      return `/logs/groups/${encodeURIComponent(id)}`
    case 'AWS::KMS::Key':
      return `/kms/keys/${segment('key/')}`
    case 'AWS::IAM::Role':
      return `/iam/roles/${segment('role/')}`
    case 'AWS::IAM::User':
      return `/iam/users/${segment('user/')}`
    case 'AWS::EC2::Instance':
      return `/ec2/instances/${encodeURIComponent(id)}`
    case 'AWS::EC2::LaunchTemplate':
      return `/ec2/launch-templates/${segment('launch-template/')}`
    case 'AWS::EC2::VPC':
      return `/vpc/vpcs/${encodeURIComponent(id)}`
    case 'AWS::EC2::Subnet':
      return `/vpc/subnets/${encodeURIComponent(id)}`
    case 'AWS::EC2::SecurityGroup':
      return `/vpc/security-groups/${segment('security-group/')}`
    case 'AWS::EC2::RouteTable':
      return `/vpc/route-tables/${segment('route-table/')}`
    case 'AWS::EC2::InternetGateway':
      return `/vpc/internet-gateways/${segment('internet-gateway/')}`
    case 'AWS::EC2::NatGateway':
      return `/vpc/nat-gateways/${segment('natgateway/')}`
    case 'AWS::EC2::TransitGateway':
      return `/vpc/transit-gateways/${segment('transit-gateway/')}`
    case 'AWS::EC2::DHCPOptions':
      return `/vpc/dhcp-options/${segment('dhcp-options/')}`
    case 'AWS::ACM::Certificate':
      return `/acm/certificates/${encodeURIComponent(id)}`
    case 'AWS::SecretsManager::Secret':
      return `/secretsmanager/secrets/${segment('secret:')}`
    case 'AWS::ApiGateway::RestApi':
      return `/apigateway/apis/${segment('restapis/')}`
    case 'AWS::ApiGatewayV2::Api':
      return `/apigateway/apis/${segment('apis/')}`
    case 'AWS::Route53::HostedZone':
      return `/route53/hosted-zones/${segment('hostedzone/')}`
    case 'AWS::CloudFront::Distribution':
      return `/cloudfront/distributions/${segment('distribution/')}`
    case 'AWS::ECR::Repository':
      return `/ecr/repositories/${segment('repository/')}`
    case 'AWS::ElastiCache::CacheCluster':
      return `/elasticache/caches/${encodeURIComponent(id)}`
    case 'AWS::ElastiCache::ReplicationGroup':
      return `/elasticache/replication-groups/${encodeURIComponent(id)}`
    case 'AWS::ElastiCache::ServerlessCache':
      return `/elasticache/serverless/${encodeURIComponent(id)}`
    case 'AWS::CloudFormation::Stack': {
      const name = stackNameFromArn(id)
      return name ? `/cloudformation/stacks/${encodeURIComponent(name)}` : ''
    }
    case 'AWS::CloudFormation::StackSet': {
      const name = id.split(':')[0]
      return name ? `/cloudformation/stack-sets?name=${encodeURIComponent(name)}` : ''
    }
    default:
      return ''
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
