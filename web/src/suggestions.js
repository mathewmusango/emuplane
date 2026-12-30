// What a text field suggests: the account's existing resources for the kind its label
// names, browsed once per account/region/service and cached for the session.
import { useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { useSession } from './context'

const CACHE = new Map()
const PENDING = new Map()
const keyOf = (account, region, service) => `${account}:${region}:${service}`

function rowsFor(account, region, service) {
  const key = keyOf(account, region, service)
  if (CACHE.has(key)) return Promise.resolve(CACHE.get(key))
  if (!PENDING.has(key)) {
    PENDING.set(
      key,
      api
        .browse(account, region, service)
        .then((payload) => {
          const rows = payload?.resources || []
          CACHE.set(key, rows)
          PENDING.delete(key)
          return rows
        })
        .catch((err) => {
          PENDING.delete(key)
          throw err
        }),
    )
  }
  return PENDING.get(key)
}

const EC2 = (id, match, kinds, pick, noun) => ({ id, match, service: 'ec2', kinds, pick, noun })

// Ordered: a specific phrase (security group) is matched before the generic one (group).
const RULES = [
  // EC2 and VPC
  EC2('vpc-endpoint', /vpc endpoint|endpoint id|endpointid/, ['vpc endpoint'], 'name', 'VPC endpoints'),
  EC2('vpc', /\bvpc\b/, ['vpc'], 'name', 'VPCs'),
  EC2('subnet', /subnet/, ['subnet'], 'name', 'subnets'),
  EC2('security-group', /security group/, ['security group'], 'id', 'security groups'),
  EC2('key-pair', /key pair|keyname/, ['key pair'], 'name', 'key pairs'),
  EC2('launch-template', /launch template/, ['launch template'], 'name', 'launch templates'),
  EC2('image', /\bami\b|image id|imageid|^image$/, ['image'], 'name', 'AMIs'),
  EC2('instance', /instance id|instanceids?|^instance$/, ['instance'], 'name', 'instances'),
  EC2('route-table', /route table/, ['route table'], 'name', 'route tables'),
  EC2('internet-gateway', /internet gateway/, ['internet gateway', 'egress-only internet gateway'], 'name', 'gateways'),
  EC2('nat-gateway', /nat gateway/, ['nat gateway'], 'name', 'NAT gateways'),
  EC2('network-acl', /network acl/, ['network ACL'], 'name', 'network ACLs'),
  EC2('elastic-ip', /elastic ip|allocation id|allocationid|address id/, ['elastic IP'], 'name', 'elastic IPs'),
  EC2('prefix-list', /prefix list/, ['prefix list'], 'name', 'prefix lists'),
  EC2('transit-gateway', /transit gateway/, ['transit gateway'], 'name', 'transit gateways'),
  EC2('dhcp-options', /dhcp option/, ['dhcp options'], 'name', 'DHCP option sets'),
  EC2('vpn-gateway', /vpn gateway/, ['vpn gateway'], 'name', 'VPN gateways'),
  EC2('customer-gateway', /customer gateway/, ['customer gateway'], 'name', 'customer gateways'),
  EC2('network-interface', /network interface|\beni\b/, ['network interface'], 'name', 'network interfaces'),
  {
    id: 'ec2-security-group',
    match: /group id|groupid/,
    services: ['ec2', 'vpc'],
    service: 'ec2',
    kinds: ['security group'],
    pick: 'id',
    noun: 'security groups',
  },
  // IAM
  { id: 'iam-role-arn', match: /role arn|rolearn/, service: 'iam', kinds: ['role'], pick: 'arn', noun: 'roles' },
  {
    id: 'iam-role-name',
    match: /role name|rolename|^role$/,
    services: ['iam'],
    service: 'iam',
    kinds: ['role'],
    pick: 'name',
    noun: 'roles',
  },
  { id: 'iam-role', match: /role/, service: 'iam', kinds: ['role'], pick: 'arn', noun: 'roles' },
  {
    id: 'iam-user',
    match: /user name|username|^user$/,
    services: ['iam'],
    service: 'iam',
    kinds: ['user'],
    pick: 'name',
    noun: 'users',
  },
  {
    id: 'iam-group',
    match: /group name|groupname|^group$/,
    services: ['iam'],
    service: 'iam',
    kinds: ['group'],
    pick: 'name',
    noun: 'groups',
  },
  { id: 'iam-policy-arn', match: /policy arn|policyarn/, service: 'iam', kinds: ['policy'], pick: 'arn', noun: 'policies' },
  {
    id: 'iam-policy-name',
    match: /policy name|policyname/,
    services: ['iam'],
    service: 'iam',
    kinds: ['policy'],
    pick: 'name',
    noun: 'policies',
  },
  {
    id: 'iam-policy',
    match: /policy/,
    services: ['iam'],
    service: 'iam',
    kinds: ['policy'],
    pick: 'name',
    noun: 'policies',
  },
  // S3
  { id: 'bucket', match: /bucket/, service: 's3', kinds: ['bucket'], pick: 'name', noun: 'buckets' },
  // DynamoDB
  {
    id: 'table-arn',
    match: /table arn|tablearn/,
    services: ['dynamodb'],
    service: 'dynamodb',
    kinds: ['table'],
    pick: 'arn',
    noun: 'tables',
  },
  {
    id: 'table',
    match: /table name|tablename|^table$/,
    services: ['dynamodb'],
    service: 'dynamodb',
    kinds: ['table'],
    pick: 'name',
    noun: 'tables',
  },
  // SQS
  { id: 'queue-url', match: /queue url|queueurl/, service: 'sqs', kinds: ['queue'], pick: 'url', noun: 'queues' },
  { id: 'queue-arn', match: /queue arn|queuearn/, service: 'sqs', kinds: ['queue'], pick: 'arn', noun: 'queues' },
  {
    id: 'queue',
    match: /queue name|queuename|^queue$/,
    service: 'sqs',
    kinds: ['queue'],
    pick: 'name',
    noun: 'queues',
  },
  // SNS and EventBridge
  { id: 'topic', match: /topic/, service: 'sns', kinds: ['topic'], pick: 'arn', noun: 'topics' },
  { id: 'event-bus', match: /event bus|bus name/, service: 'events', kinds: ['event bus'], pick: 'name', noun: 'event buses' },
  // Lambda
  { id: 'function-arn', match: /function arn|functionarn/, service: 'lambda', kinds: ['function'], pick: 'arn', noun: 'functions' },
  {
    id: 'function',
    match: /function name|functionname|^function$/,
    service: 'lambda',
    kinds: ['function'],
    pick: 'name',
    noun: 'functions',
  },
  // CloudWatch Logs and Metrics
  { id: 'log-group', match: /log group/, service: 'logs', kinds: ['log group'], pick: 'name', noun: 'log groups' },
  {
    id: 'alarm',
    match: /alarm name|alarmname|^alarm$/,
    service: 'monitoring',
    kinds: ['alarm', 'composite alarm'],
    pick: 'name',
    noun: 'alarms',
  },
  {
    id: 'dashboard',
    match: /dashboard name|dashboardname|^dashboard$/,
    service: 'monitoring',
    kinds: ['dashboard'],
    pick: 'name',
    noun: 'dashboards',
  },
  // Secrets Manager
  { id: 'secret-arn', match: /secret arn|secretarn/, service: 'secretsmanager', kinds: ['secret'], pick: 'arn', noun: 'secrets' },
  {
    id: 'secret',
    match: /secret name|secretname|secret id|secretid|^secret$/,
    service: 'secretsmanager',
    kinds: ['secret'],
    pick: 'name',
    noun: 'secrets',
  },
  // SSM Parameter Store (the row kind is the parameter type)
  {
    id: 'parameter',
    match: /parameter name|parametername|^parameter$/,
    service: 'ssm',
    kinds: null,
    pick: 'name',
    noun: 'parameters',
  },
  // Kinesis, Step Functions, ECR, Route 53, ElastiCache
  { id: 'stream-arn', match: /stream arn|streamarn/, service: 'kinesis', kinds: ['stream'], pick: 'arn', noun: 'streams' },
  { id: 'stream', match: /stream name|streamname|^stream$/, service: 'kinesis', kinds: ['stream'], pick: 'name', noun: 'streams' },
  {
    id: 'state-machine-arn',
    match: /state machine arn|machin arn|state machine arn/,
    service: 'stepfunctions',
    kinds: ['state machine'],
    pick: 'arn',
    noun: 'state machines',
  },
  {
    id: 'state-machine',
    match: /state machine/,
    service: 'stepfunctions',
    kinds: ['state machine'],
    pick: 'name',
    noun: 'state machines',
  },
  { id: 'repository', match: /repository name|repositoryname|^repository$/, service: 'ecr', kinds: ['repository'], pick: 'name', noun: 'repositories' },
  {
    id: 'hosted-zone-id',
    match: /hosted zone id|hostedzoneid|zone id/,
    service: 'route53',
    kinds: ['hosted zone'],
    pick: 'id',
    noun: 'hosted zones',
  },
  {
    id: 'hosted-zone',
    match: /hosted zone/,
    service: 'route53',
    kinds: ['hosted zone'],
    pick: 'name',
    noun: 'hosted zones',
  },
  {
    id: 'domain-name',
    match: /domain name|domainname/,
    services: ['route53'],
    service: 'route53',
    kinds: ['hosted zone'],
    pick: 'name',
    noun: 'hosted zones',
  },
  {
    id: 'cache-cluster',
    match: /cache cluster|cluster id|cluster name|replication group id|^replication group$|serverless cache/,
    service: 'elasticache',
    kinds: ['cache cluster', 'replication group', 'serverless cache'],
    pick: 'name',
    noun: 'ElastiCache resources',
  },
  // CloudFormation
  {
    id: 'cloudformation-stack-set',
    match: /stack set|stackset/,
    services: ['cloudformation'],
    service: 'cloudformation',
    kinds: ['stack set'],
    pick: 'name',
    noun: 'stack sets',
  },
  // KMS and ACM
  { id: 'kms-key-arn', match: /key arn|keyarn/, service: 'kms', kinds: ['key'], pick: 'arn', noun: 'KMS keys' },
  {
    id: 'kms-key',
    match: /kms key/,
    service: 'kms',
    kinds: ['key'],
    pick: 'name',
    noun: 'KMS keys',
  },
  {
    id: 'kms-key-short',
    match: /key id|keyid|^key$|^alias$/,
    services: ['kms'],
    service: 'kms',
    kinds: ['key'],
    pick: 'name',
    noun: 'KMS keys',
  },
  {
    id: 'certificate-arn',
    match: /certificate arn|certificatearn/,
    service: 'acm',
    kinds: ['certificate'],
    pick: 'arn',
    noun: 'certificates',
  },
  {
    id: 'certificate',
    match: /certificate/,
    services: ['acm'],
    service: 'acm',
    kinds: ['certificate'],
    pick: 'name',
    noun: 'certificates',
  },
]

// Labels that must stay plain text: confirmation typing, search boxes and fields whose
// name mentions a resource kind without asking for one of its ids.
const NO_SUGGESTION = [
  /^type\b|to confirm/,
  /subnet group/,
  /replication group description/,
  /\bdocument\b|\bjson\b/,
  /policy(?! (?:name|arn|id))/,
  /^(?:new )?(?:bucket|table|function|repository|secret|policy|user|role|group|alias|queue|topic|parameter|key|hosted zone|certificate|state machine|replication group|cluster) name$/,
  /^replication group id$/,
  /^target table name$|^point-in-time target table name$/,
]

/** The source a field's label names, or null when the field is free text. */
export function resolveSource(pathService, label) {
  const text = String(label || '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (!text) return null
  if (NO_SUGGESTION.some((pattern) => pattern.test(text))) return null
  for (const rule of RULES) {
    if (rule.services && !rule.services.includes(pathService)) continue
    if (rule.match.test(text)) return rule
  }
  return null
}

const PICKERS = {
  name: (row) => row.name,
  arn: (row) => row.detail?.arn || row.name,
  id: (row) => row.detail?.id || row.name,
  url: (row) => row.detail?.url || row.name,
}

function optionOf(row, value, source) {
  if (source.pick && source.pick !== 'name') {
    const label = row.name || value
    return { value, label, description: label !== value ? value : '' }
  }
  const named = row.detail?.name || row.labelsuffix || ''
  const label = named && named !== value ? `${named} · ${value}` : value
  const description = row.detail?.cidr || row.detail?.state || ''
  return description ? { value, label, description } : { value, label }
}

export function optionsFor(rows, source) {
  const pick = PICKERS[source.pick || 'name']
  const seen = new Set()
  const options = []
  for (const row of rows || []) {
    if (source.kinds && !source.kinds.includes(row.kind)) continue
    const value = pick(row)
    if (!value || seen.has(value)) continue
    seen.add(value)
    options.push(optionOf(row, value, source))
  }
  return options
}

/** Live options for one resolved source; empty until the browse answers. */
export function useSuggestionOptions(source) {
  const { account, region } = useSession()
  const [rows, setRows] = useState(() =>
    source && account ? CACHE.get(keyOf(account, region, source.service)) || null : null,
  )

  useEffect(() => {
    if (!source || !account) {
      setRows(null)
      return undefined
    }
    let live = true
    const cached = CACHE.get(keyOf(account, region, source.service))
    setRows(cached || null)
    rowsFor(account, region, source.service)
      .then((next) => {
        if (live) setRows(next)
      })
      .catch(() => {
        if (live) setRows([])
      })
    return () => {
      live = false
    }
  }, [source, account, region])

  const options = useMemo(() => (source && rows ? optionsFor(rows, source) : []), [source, rows])
  return { options, loading: Boolean(source) && rows === null }
}
