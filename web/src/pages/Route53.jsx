// Amazon Route 53: hosted zones, a zone's record sets, its tags and its details.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Link from '@cloudscape-design/components/link'
import CloudscapeModal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import CopyValue from '../components/CopyValue'
import { ResourceSelect, useBrowseRows, vpcOptions } from '../components/ResourcePicker'
import { Shell } from '../components/Shell'
import { consoleUrl } from '../consoleUrl'
import { useSession } from '../context'
import {
  changeOf,
  execResult,
  hostedZoneOf,
  hostedZonesOf,
  recordSetJson,
  recordsOf,
  tagsOf,
} from './route53Xml'

const SERVICE = 'route53'

function useFlash() {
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

// A closed Cloudscape modal stays in the DOM; this wrapper unmounts it instead.
function Modal({ visible, children, ...props }) {
  if (!visible) return null
  return (
    <CloudscapeModal visible {...props}>
      {children}
    </CloudscapeModal>
  )
}

const run = (payload) => api.exec(payload, { keepErrors: true })

async function action(account, region, operation, params = {}) {
  const answer = await run({ account, region, service: SERVICE, operation, params })
  return execResult(answer)
}

function problem(parsed, what) {
  return parsed?.ok ? '' : `Could not ${what}: ${parsed?.error || 'the emulator refused it'}.`
}

const RECORD_TYPES = [
  { value: 'A', label: 'A - Routes traffic to an IPv4 address and some AWS resources' },
  { value: 'AAAA', label: 'AAAA - Routes traffic to an IPv6 address and some AWS resources' },
  { value: 'CNAME', label: 'CNAME - Routes traffic to another domain name and some AWS resources' },
  { value: 'TXT', label: 'TXT - Contains a set of text values' },
  { value: 'MX', label: 'MX - Specifies mail servers that accept email for your domain' },
  { value: 'NS', label: 'NS - Specifies the name servers for your hosted zone' },
  { value: 'SOA', label: 'SOA - Identifies the basic information about a hosted zone' },
  { value: 'SRV', label: 'SRV - Identifies servers for a specified service and protocol' },
  { value: 'CAA', label: 'CAA - Specifies which certificate authorities can issue certificates' },
  { value: 'PTR', label: 'PTR - Contains a domain name for reverse DNS lookup' },
  { value: 'SPF', label: 'SPF - Contains information about the senders authorized to send email' },
  { value: 'DS', label: 'DS - Delegation signer for DNSSEC' },
  { value: 'NAPTR', label: 'NAPTR - Naming authority pointer' },
  { value: 'HTTPS', label: 'HTTPS - HTTPS service binding' },
  { value: 'SVCB', label: 'SVCB - Service binding' },
  { value: 'TLSA', label: 'TLSA - TLS certificate association' },
]

const TYPE_HINTS = {
  A: { placeholder: '192.0.2.1', hint: 'One IPv4 address per line.' },
  AAAA: { placeholder: '2001:db8::1', hint: 'One IPv6 address per line.' },
  CNAME: { placeholder: 'target.example.com', hint: 'One target DNS name per line.' },
  TXT: { placeholder: '"v=spf1 include:example.com ~all"', hint: 'One quoted text value per line.' },
  MX: { placeholder: '10 mail.example.com.', hint: 'Priority and mail server, one per line.' },
  NS: { placeholder: 'ns-1.example.net.', hint: 'One name server per line.' },
  SOA: {
    placeholder: 'ns-1.example.net. hostmaster.example.com. 1 7200 900 1209600 86400',
    hint: 'Primary NS, hostmaster, serial, refresh, retry, expire and minimum TTL.',
  },
  SRV: { placeholder: '10 5 443 target.example.com.', hint: 'Priority, weight, port and target, one per line.' },
  CAA: { placeholder: '0 issue "letsencrypt.org"', hint: 'Flags, tag and value, one per line.' },
  PTR: { placeholder: 'host.example.com.', hint: 'One target DNS name per line.' },
  SPF: { placeholder: '"v=spf1 ~all"', hint: 'One quoted text value per line.' },
  DS: { placeholder: '12345 8 2 abcdef…', hint: 'Key tag, algorithm, digest type and digest, one per line.' },
  NAPTR: { placeholder: '100 10 "U" "E2U+sip" "!^.*$!sip:info@example.com!" .', hint: 'One record value per line.' },
  HTTPS: { placeholder: '1 . alpn="h2"', hint: 'One record value per line.' },
  SVCB: { placeholder: '1 . alpn="h2"', hint: 'One record value per line.' },
  TLSA: { placeholder: '3 1 1 abcdef…', hint: 'Usage, selector, matching type and certificate association data, one per line.' },
}

const ALIAS_TYPES = new Set(['A', 'AAAA'])

const POLICIES = [
  { value: 'simple', label: 'Simple routing' },
  { value: 'weighted', label: 'Weighted routing' },
  { value: 'latency', label: 'Latency routing' },
  { value: 'failover', label: 'Failover routing' },
  { value: 'multivalue', label: 'Multivalue answer routing' },
  { value: 'geolocation', label: 'Geolocation routing' },
  { value: 'cidr', label: 'CIDR-based routing' },
]

const FAILOVER = [
  { value: 'PRIMARY', label: 'Primary' },
  { value: 'SECONDARY', label: 'Secondary' },
]

const POLICY_LABELS = Object.fromEntries(POLICIES.map((item) => [item.value, item.label]))

function policyOf(record) {
  if (!record) return 'simple'
  if (record.Weight !== '' && record.Weight !== null && record.Weight !== undefined) return 'weighted'
  if (record.Region) return 'latency'
  if (record.Failover) return 'failover'
  if (record.MultiValueAnswer) return 'multivalue'
  if (record.GeoLocation) return 'geolocation'
  if (record.CidrRoutingConfig) return 'cidr'
  return 'simple'
}

function withDot(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  return text.endsWith('.') ? text : `${text}.`
}

/** The full record name in this zone: a relative name gets the zone suffix, a full name stays. */
export function fullRecordName(value, zoneName) {
  const zone = withDot(zoneName)
  const text = String(value || '').trim()
  if (!text || text === '@') return zone
  const candidate = withDot(text)
  const lower = candidate.toLowerCase()
  const suffix = `.${zone.toLowerCase()}`
  if (lower === zone.toLowerCase() || lower.endsWith(suffix)) return candidate
  return `${candidate.replace(/\.$/, '')}.${zone}`
}

function relativeRecordName(name, zoneName) {
  const full = withDot(name)
  const zone = withDot(zoneName)
  if (full.toLowerCase() === zone.toLowerCase()) return ''
  const suffix = `.${zone.toLowerCase()}`
  if (full.toLowerCase().endsWith(suffix)) return full.slice(0, full.length - zone.length - 1)
  return full
}

function recordId(record) {
  return `${record.Name}|${record.Type}|${record.SetIdentifier || ''}`
}

function valueText(record) {
  if (record.AliasTarget) {
    return `Alias to ${record.AliasTarget.DNSName} (${record.AliasTarget.HostedZoneId})`
  }
  return record.ResourceRecords.join('; ')
}

async function fetchAllZones(account, region) {
  const zones = []
  let marker = ''
  for (let page = 0; page < 100; page += 1) {
    const parsed = await action(
      account,
      region,
      'list-hosted-zones',
      marker ? { Marker: marker } : {},
    )
    if (!parsed.ok) return parsed
    zones.push(...hostedZonesOf(parsed.result))
    if (String(parsed.result.IsTruncated) !== 'true' || !parsed.result.NextMarker) break
    marker = parsed.result.NextMarker
  }
  return { ok: true, zones }
}

async function fetchAllRecords(account, region, zoneId) {
  const records = []
  let params = { HostedZoneId: zoneId }
  for (let page = 0; page < 100; page += 1) {
    const parsed = await action(account, region, 'list-resource-record-sets', params)
    if (!parsed.ok) return parsed
    records.push(...recordsOf(parsed.result))
    if (String(parsed.result.IsTruncated) !== 'true' || !parsed.result.NextRecordName) break
    params = { HostedZoneId: zoneId, Name: parsed.result.NextRecordName }
    if (parsed.result.NextRecordType) params.Type = parsed.result.NextRecordType
    if (parsed.result.NextRecordIdentifier) params.Identifier = parsed.result.NextRecordIdentifier
  }
  return { ok: true, records }
}

export function Route53HostedZones() {
  const navigate = useNavigate()
  const location = useLocation()
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const parsed = await fetchAllZones(account, region)
      if (!parsed.ok) {
        setError(parsed.error || 'HTTP error')
        setRows([])
      } else {
        setRows(parsed.zones)
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const deleted = location.state?.deleted
    if (!deleted) return
    addFlash('success', `Hosted zone ${deleted} deleted.`)
    navigate(`/route53/home?region=${region}`, { replace: true, state: null })
  }, [location.state, navigate, addFlash, region])

  const openZone = (zone) =>
    navigate(`/route53/hosted-zones/${encodeURIComponent(zone.id)}?region=${region}`)

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const parsed = await action(account, region, 'delete-hosted-zone', {
        HostedZoneId: deleting.id,
      })
      const issue = problem(parsed, `delete ${deleting.name}`)
      if (issue) {
        addFlash('error', issue)
        return
      }
      addFlash('success', `Hosted zone ${deleting.name} deleted.`)
      setDeleting(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell breadcrumbs={[{ text: 'Route 53', href: '/route53/home' }, { text: 'Hosted zones' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="A hosted zone is a container for records that define how traffic is routed for a domain."
          >
            Hosted zones
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && <Alert type="error" header="Could not read hosted zones">{error}</Alert>}
          <ConsoleTable
            tableId="route53-hosted-zones"
            items={rows}
            paginated
            filterPlaceholder="Find hosted zones"
            itemNoun="hosted zones"
            preferencesTitle="Hosted zone preferences"
            loading={loading}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Hosted zone name',
                alwaysVisible: true,
                sortingValue: (item) => item.name,
                cell: (item) => {
                  const href = `/route53/hosted-zones/${encodeURIComponent(item.id)}?region=${region}`
                  return (
                    <Link
                      href={consoleUrl(href)}
                      onFollow={(event) => {
                        event.preventDefault()
                        navigate(href)
                      }}
                    >
                      {item.name}
                    </Link>
                  )
                },
              },
              {
                id: 'type',
                header: 'Type',
                width: 120,
                sortingValue: (item) => (item.private ? 'Private' : 'Public'),
                cell: (item) => (item.private ? 'Private' : 'Public'),
              },
              {
                id: 'records',
                header: 'Record count',
                width: 130,
                sortingValue: (item) => item.recordCount,
                cell: (item) => item.recordCount,
              },
              {
                id: 'id',
                header: 'Hosted zone ID',
                width: 190,
                sortingValue: (item) => item.id,
                cell: (item) => <span className="mono">{item.id}</span>,
              },
              {
                id: 'comment',
                header: 'Description',
                sortingValue: (item) => item.comment,
                cell: (item) => item.comment || '\u2014',
              },
              {
                id: 'actions',
                header: 'Actions',
                width: 150,
                sortable: false,
                cell: (item) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant="inline-link" onClick={() => openZone(item)}>
                      View details
                    </Button>
                    <Button variant="inline-link" onClick={() => setDeleting(item)}>
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
              },
            ]}
            header={
              <Header
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                    <Button
                      variant="primary"
                      onClick={() => navigate(`/route53/create?region=${region}`)}
                    >
                      Create hosted zone
                    </Button>
                  </SpaceBetween>
                }
              >
                Hosted zones in this account
              </Header>
            }
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box variant="strong">No hosted zones</Box>
                  <Box color="text-body-secondary">
                    Create a hosted zone to start managing DNS records for a domain.
                  </Box>
                </SpaceBetween>
              </Box>
            }
          />
        </SpaceBetween>

        <Modal
          visible={Boolean(deleting)}
          onDismiss={() => setDeleting(null)}
          header={`Delete hosted zone ${deleting?.name || ''}?`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(null)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} onClick={remove}>
                  Delete
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box>
              Deleting a hosted zone removes it from Route 53. A zone that still holds records other
              than its default NS and SOA records is refused; delete those records first.
            </Box>
            <ColumnLayout columns={2} variant="text-grid">
              <Box>
                <Box variant="awsui-key-label">Hosted zone name</Box>
                {deleting?.name || '\u2014'}
              </Box>
              <Box>
                <Box variant="awsui-key-label">Hosted zone ID</Box>
                <span className="mono">{deleting?.id || '\u2014'}</span>
              </Box>
            </ColumnLayout>
          </SpaceBetween>
        </Modal>
      </ContentLayout>
    </Shell>
  )
}

export function Route53Create() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [name, setName] = useState('')
  const [comment, setComment] = useState('')
  const [kind, setKind] = useState('public')
  const [vpcId, setVpcId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ec2Rows = useBrowseRows('ec2', region)
  const vpcs = useMemo(() => vpcOptions(ec2Rows), [ec2Rows])

  const ready = name.trim() && (kind === 'public' || vpcId)

  const create = async () => {
    if (!ready) return
    setBusy(true)
    setError('')
    try {
      const params = { Name: name.trim(), Comment: comment.trim() }
      if (kind === 'private') {
        params.PrivateZone = true
        params.VpcId = vpcId
        params.VpcRegion = region
      }
      const parsed = await action(account, region, 'create-hosted-zone', params)
      const issue = problem(parsed, `create ${name.trim()}`)
      if (issue) {
        setError(issue)
        addFlash('error', issue)
        return
      }
      const zone = hostedZoneOf(parsed.result.HostedZone)
      navigate(`/route53/hosted-zones/${encodeURIComponent(zone.id)}?region=${region}`, {
        state: { created: zone.name },
      })
    } catch (err) {
      setError(err.message)
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'Route 53', href: '/route53/home' },
        { text: 'Hosted zones', href: '/route53/home' },
        { text: 'Create hosted zone' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="A hosted zone tells Route 53 how to respond to DNS queries for a domain."
          >
            Create hosted zone
          </Header>
        }
      >
        <Form
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => navigate(`/route53/home?region=${region}`)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} disabled={!ready} onClick={create}>
                Create hosted zone
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            {flash.length > 0 && <Flashbar items={flash} />}
            {error && <Alert type="error">{error}</Alert>}
            <Container header={<Header variant="h2">Hosted zone configuration</Header>}>
              <SpaceBetween size="m">
                <FormField
                  label="Domain name"
                  description="The name of the domain that you want to route traffic for."
                  constraintText="Enter a domain name, for example example.com. Route 53 stores it with a trailing dot."
                >
                  <Input
                    value={name}
                    onChange={({ detail }) => setName(detail.value)}
                    placeholder="example.com"
                  />
                </FormField>
                <FormField label="Description - optional" description="A comment about the hosted zone.">
                  <Input value={comment} onChange={({ detail }) => setComment(detail.value)} />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Type</Header>}>
              <SpaceBetween size="m">
                <RadioGroup
                  value={kind}
                  onChange={({ detail }) => setKind(detail.value)}
                  items={[
                    {
                      value: 'public',
                      label: 'Public hosted zone',
                      description: 'Routes traffic on the internet. Anyone can query the records.',
                    },
                    {
                      value: 'private',
                      label: 'Private hosted zone',
                      description: 'Routes traffic inside one or more VPCs.',
                    },
                  ]}
                />
                {kind === 'private' && (
                  <ResourceSelect
                    label="VPC ID"
                    value={vpcId}
                    onChange={setVpcId}
                    options={vpcs}
                    placeholder="Choose a VPC"
                    constraintText={`The VPC must exist in ${region}.`}
                    empty="No VPCs exist in this account and Region."
                  />
                )}
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </ContentLayout>
    </Shell>
  )
}

function RecordEditor({ zone, existing, onClose, onSaved }) {
  const { account, region } = useSession()
  const initialPolicy = policyOf(existing)
  const [name, setName] = useState(existing ? relativeRecordName(existing.Name, zone.name) : '')
  const [type, setType] = useState(
    RECORD_TYPES.find((item) => item.value === existing?.Type) ||
      (existing?.Type ? { value: existing.Type, label: existing.Type } : RECORD_TYPES[0]),
  )
  const [alias, setAlias] = useState(Boolean(existing?.AliasTarget))
  const [aliasDnsName, setAliasDnsName] = useState(existing?.AliasTarget?.DNSName || '')
  const [aliasHostedZoneId, setAliasHostedZoneId] = useState(existing?.AliasTarget?.HostedZoneId || '')
  const [evaluateTargetHealth, setEvaluateTargetHealth] = useState(
    Boolean(existing?.AliasTarget?.EvaluateTargetHealth),
  )
  const [ttl, setTtl] = useState(existing?.TTL || '300')
  const [values, setValues] = useState((existing?.ResourceRecords || []).join('\n'))
  const [policy, setPolicy] = useState(
    POLICIES.find((item) => item.value === initialPolicy) || POLICIES[0],
  )
  const [setIdentifier, setSetIdentifier] = useState(existing?.SetIdentifier || '')
  const [weight, setWeight] = useState(existing?.Weight || '0')
  const [latencyRegion, setLatencyRegion] = useState(existing?.Region || region)
  const [failover, setFailover] = useState(
    FAILOVER.find((item) => item.value === existing?.Failover) || FAILOVER[0],
  )
  const [continent, setContinent] = useState(existing?.GeoLocation?.ContinentCode || '')
  const [country, setCountry] = useState(existing?.GeoLocation?.CountryCode || '')
  const [subdivision, setSubdivision] = useState(existing?.GeoLocation?.SubdivisionCode || '')
  const [collectionId, setCollectionId] = useState(existing?.CidrRoutingConfig?.CollectionId || '')
  const [locationName, setLocationName] = useState(existing?.CidrRoutingConfig?.LocationName || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const aliasAllowed = ALIAS_TYPES.has(type.value)
  const fullName = fullRecordName(name, zone.name)
  const hint = TYPE_HINTS[type.value] || { placeholder: 'One value per line', hint: 'One value per line.' }
  const trimmedValues = values
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  const needsSetIdentifier = policy.value !== 'simple'
  const valid =
    Boolean(fullName) &&
    (alias
      ? Boolean(aliasDnsName.trim() && aliasHostedZoneId.trim())
      : trimmedValues.length > 0 && Boolean(ttl.trim())) &&
    (!needsSetIdentifier || Boolean(setIdentifier.trim())) &&
    (policy.value !== 'weighted' || (weight.trim() !== '' && Number(weight) >= 0)) &&
    (policy.value !== 'latency' || Boolean(latencyRegion.trim())) &&
    (policy.value !== 'geolocation' || Boolean(continent.trim() || country.trim() || subdivision.trim())) &&
    (policy.value !== 'cidr' || Boolean(collectionId.trim() && locationName.trim()))

  const save = async () => {
    if (!valid) return
    setBusy(true)
    setError('')
    try {
      const params = {
        HostedZoneId: zone.id,
        Action: existing ? 'UPSERT' : 'CREATE',
        Name: fullName,
        Type: type.value,
      }
      if (alias) {
        params.AliasDNSName = aliasDnsName.trim()
        params.AliasHostedZoneId = aliasHostedZoneId.trim()
        params.EvaluateTargetHealth = evaluateTargetHealth
      } else {
        params.TTL = ttl.trim()
        params.Values = values.trim()
      }
      if (policy.value !== 'simple') {
        params.SetIdentifier = setIdentifier.trim()
        if (policy.value === 'weighted') params.Weight = weight.trim()
        if (policy.value === 'latency') params.Region = latencyRegion.trim()
        if (policy.value === 'failover') params.Failover = failover.value
        if (policy.value === 'multivalue') params.MultiValueAnswer = true
        if (policy.value === 'geolocation') {
          if (continent.trim()) params.GeoContinentCode = continent.trim()
          if (country.trim()) params.GeoCountryCode = country.trim()
          if (subdivision.trim()) params.GeoSubdivisionCode = subdivision.trim()
        }
        if (policy.value === 'cidr') {
          params.CidrCollectionId = collectionId.trim()
          params.CidrLocationName = locationName.trim()
        }
      }
      const preserved = {}
      if (existing?.HealthCheckId) preserved.HealthCheckId = existing.HealthCheckId
      if (existing?.GeoProximityLocation && initialPolicy === policy.value) {
        preserved.GeoProximityLocation = existing.GeoProximityLocation
      }
      if (Object.keys(preserved).length > 0) params.RecordSetJson = JSON.stringify(preserved)
      const parsed = await action(account, region, 'change-resource-record-sets', params)
      const issue = problem(parsed, existing ? 'update the record' : 'create the record')
      if (issue) {
        setError(issue)
        return
      }
      onSaved(changeOf(parsed.result))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      visible
      onDismiss={onClose}
      size="large"
      header={existing ? `Edit record ${existing.Name}` : 'Create record'}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} disabled={!valid} onClick={save}>
              {existing ? 'Save changes' : 'Create records'}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {error && <Alert type="error">{error}</Alert>}
        <FormField
          label="Record name"
          description={`The name in ${zone.name} that this record routes traffic for. Leave it blank for the zone apex.`}
          constraintText={`Full name: ${fullName}`}
        >
          <Input
            value={name}
            disabled={Boolean(existing)}
            onChange={({ detail }) => setName(detail.value)}
            placeholder="www"
          />
        </FormField>
        <FormField
          label="Record type"
          description="The type determines what the record value means and which fields the editor shows."
        >
          <Select
            selectedOption={type}
            disabled={Boolean(existing)}
            onChange={({ detail }) => {
              const next = detail.selectedOption || RECORD_TYPES[0]
              setType(next)
              if (!ALIAS_TYPES.has(next.value)) setAlias(false)
            }}
            options={
              RECORD_TYPES.some((item) => item.value === type.value)
                ? RECORD_TYPES
                : [type, ...RECORD_TYPES]
            }
          />
        </FormField>
        {aliasAllowed && (
          <Checkbox
            checked={alias}
            onChange={({ detail }) => setAlias(detail.checked)}
          >
            Alias record
          </Checkbox>
        )}
        {alias ? (
          <SpaceBetween size="m">
            <Alert type="info">
              An alias record routes traffic to an AWS resource such as a CloudFront distribution,
              without exposing its own DNS name. For CloudFront, use its domain name and hosted zone
              ID <span className="mono">Z2FDTNDATAQYW2</span>.
            </Alert>
            <FormField
              label="Alias target DNS name"
              description="The domain name of the AWS resource the alias points at."
              constraintText="Required"
            >
              <Input
                value={aliasDnsName}
                onChange={({ detail }) => setAliasDnsName(detail.value)}
                placeholder="d111111abcdef8.cloudfront.net"
              />
            </FormField>
            <FormField
              label="Alias hosted zone ID"
              description="The hosted zone ID of the AWS resource."
              constraintText="Required"
            >
              <Input
                value={aliasHostedZoneId}
                onChange={({ detail }) => setAliasHostedZoneId(detail.value)}
                placeholder="Z2FDTNDATAQYW2"
              />
            </FormField>
            <Checkbox
              checked={evaluateTargetHealth}
              onChange={({ detail }) => setEvaluateTargetHealth(detail.checked)}
            >
              Evaluate target health
            </Checkbox>
          </SpaceBetween>
        ) : (
          <SpaceBetween size="m">
            <FormField label="TTL (seconds)" description="How long resolvers may cache this record.">
              <Input
                type="number"
                value={ttl}
                onChange={({ detail }) => setTtl(detail.value)}
                placeholder="300"
              />
            </FormField>
            <FormField
              label="Value"
              description={hint.hint}
              constraintText={
                type.value === 'CNAME'
                  ? 'A CNAME record cannot be created at the zone apex.'
                  : undefined
              }
            >
              <Textarea
                value={values}
                onChange={({ detail }) => setValues(detail.value)}
                placeholder={hint.placeholder}
                rows={4}
              />
            </FormField>
          </SpaceBetween>
        )}
        <FormField label="Routing policy" description="How Route 53 chooses among matching records.">
          <Select
            selectedOption={policy}
            onChange={({ detail }) => setPolicy(detail.selectedOption || POLICIES[0])}
            options={POLICIES}
          />
        </FormField>
        {needsSetIdentifier && (
          <FormField
            label="Record ID (set identifier)"
            description="A unique identifier for records that share a name and type."
            constraintText="Required"
          >
            <Input
              value={setIdentifier}
              onChange={({ detail }) => setSetIdentifier(detail.value)}
              placeholder="primary"
            />
          </FormField>
        )}
        {policy.value === 'weighted' && (
          <FormField label="Weight" description="A number from 0 to 255; higher weights receive more traffic.">
            <Input
              type="number"
              value={weight}
              onChange={({ detail }) => setWeight(detail.value)}
            />
          </FormField>
        )}
        {policy.value === 'latency' && (
          <FormField label="Region" description="The Elm region the record applies to.">
            <Input
              value={latencyRegion}
              onChange={({ detail }) => setLatencyRegion(detail.value)}
              placeholder={region}
            />
          </FormField>
        )}
        {policy.value === 'failover' && (
          <FormField label="Failover record type" description="Primary records answer while healthy.">
            <Select
              selectedOption={failover}
              onChange={({ detail }) => setFailover(detail.selectedOption || FAILOVER[0])}
              options={FAILOVER}
            />
          </FormField>
        )}
        {policy.value === 'geolocation' && (
          <ColumnLayout columns={3}>
            <FormField label="Continent code" constraintText="e.g. NA, EU">
              <Input value={continent} onChange={({ detail }) => setContinent(detail.value)} />
            </FormField>
            <FormField label="Country code" constraintText="e.g. US">
              <Input value={country} onChange={({ detail }) => setCountry(detail.value)} />
            </FormField>
            <FormField label="Subdivision code" constraintText="e.g. CA">
              <Input value={subdivision} onChange={({ detail }) => setSubdivision(detail.value)} />
            </FormField>
          </ColumnLayout>
        )}
        {policy.value === 'cidr' && (
          <ColumnLayout columns={2}>
            <FormField label="CIDR collection ID" constraintText="Required">
              <Input
                value={collectionId}
                onChange={({ detail }) => setCollectionId(detail.value)}
              />
            </FormField>
            <FormField label="CIDR location name" constraintText="Required">
              <Input
                value={locationName}
                onChange={({ detail }) => setLocationName(detail.value)}
              />
            </FormField>
          </ColumnLayout>
        )}
      </SpaceBetween>
    </Modal>
  )
}

function RecordSetsTab({ zone, onChanged }) {
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [changeInfo, setChangeInfo] = useState(null)

  const load = useCallback(async () => {
    if (!account || !zone.id) return
    setLoading(true)
    try {
      const parsed = await fetchAllRecords(account, region, zone.id)
      if (!parsed.ok) {
        setError(parsed.error || 'HTTP error')
        setRows([])
      } else {
        setRows(parsed.records)
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region, zone.id])

  useEffect(() => {
    load()
  }, [load])

  const refreshChange = async () => {
    if (!changeInfo?.id) return
    const parsed = await action(account, region, 'get-change', { ChangeId: changeInfo.id })
    if (!parsed.ok) {
      addFlash('error', problem(parsed, 'read the change status'))
      return
    }
    const next = changeOf(parsed.result)
    if (next) setChangeInfo(next)
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const parsed = await action(account, region, 'change-resource-record-sets', {
        HostedZoneId: zone.id,
        Action: 'DELETE',
        RecordSetJson: JSON.stringify(recordSetJson(deleting)),
      })
      const issue = problem(parsed, `delete ${deleting.Name}`)
      if (issue) {
        addFlash('error', issue)
        return
      }
      addFlash('success', `Deleted ${deleting.Name} (${deleting.Type}).`)
      setChangeInfo(changeOf(parsed.result))
      setDeleting(null)
      await load()
      onChanged?.()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      {error && <Alert type="error" header="Could not read record sets">{error}</Alert>}
      {changeInfo && (
        <Container
          header={
            <Header
              variant="h2"
              description={`Submitted ${changeInfo.submittedAt || ''}`}
              actions={<Button onClick={refreshChange}>Check status</Button>}
            >
              {`Change ${changeInfo.id || ''}: ${changeInfo.status || 'submitted'}`}
            </Header>
          }
        >
          <Box>
            Route 53 accepted the change. Check its status with <code>GetChange</code>.
          </Box>
        </Container>
      )}
      <ConsoleTable
        tableId="route53-record-sets"
        items={rows.map((record) => ({ ...record, id: recordId(record) }))}
        paginated
        filterPlaceholder="Find records by name, type or value"
        itemNoun="records"
        preferencesTitle="Record preferences"
        loading={loading}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Record name',
            alwaysVisible: true,
            sortingValue: (item) => item.Name,
            cell: (item) => <span className="mono">{item.Name}</span>,
          },
          {
            id: 'type',
            header: 'Type',
            width: 90,
            sortingValue: (item) => item.Type,
            cell: (item) => item.Type,
          },
          {
            id: 'policy',
            header: 'Routing policy',
            width: 190,
            sortingValue: (item) => POLICY_LABELS[policyOf(item)] || policyOf(item),
            cell: (item) => (
              <SpaceBetween size="xxs">
                <span>{POLICY_LABELS[policyOf(item)] || policyOf(item)}</span>
                {item.SetIdentifier && (
                  <span className="mono" style={{ fontSize: '12px' }}>
                    {item.SetIdentifier}
                  </span>
                )}
              </SpaceBetween>
            ),
          },
          {
            id: 'value',
            header: 'Value / Route traffic to',
            sortingValue: (item) => valueText(item),
            cell: (item) =>
              item.AliasTarget ? (
                <SpaceBetween size="xxs">
                  <span>
                    Alias to <CopyValue value={item.AliasTarget.DNSName} label="alias domain name" />
                  </span>
                  <span className="mono" style={{ fontSize: '12px' }}>
                    {item.AliasTarget.HostedZoneId}
                    {item.AliasTarget.EvaluateTargetHealth ? ' · evaluate target health' : ''}
                  </span>
                </SpaceBetween>
              ) : (
                <SpaceBetween size="xxs">
                  {item.ResourceRecords.map((value, index) => (
                    <span key={index} className="mono" style={{ fontSize: '12px' }}>
                      {value}
                    </span>
                  ))}
                </SpaceBetween>
              ),
          },
          {
            id: 'ttl',
            header: 'TTL',
            width: 90,
            sortingValue: (item) => Number(item.TTL || 0),
            cell: (item) => (item.TTL ? item.TTL : '\u2014'),
          },
          {
            id: 'actions',
            header: 'Actions',
            width: 150,
            sortable: false,
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => setEditing(item)}>
                  Edit
                </Button>
                <Button variant="inline-link" onClick={() => setDeleting(item)}>
                  Delete
                </Button>
              </SpaceBetween>
            ),
          },
        ]}
        header={
          <Header
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => setEditing(false)}>
                  Create record
                </Button>
              </SpaceBetween>
            }
          >
            Record sets
          </Header>
        }
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box variant="strong">No records</Box>
              <Box color="text-body-secondary">
                Create a record to route traffic for this hosted zone.
              </Box>
            </SpaceBetween>
          </Box>
        }
      />

      {editing !== null && (
        <RecordEditor
          zone={zone}
          existing={editing || null}
          onClose={() => setEditing(null)}
          onSaved={async (change) => {
            setEditing(null)
            setChangeInfo(change)
            addFlash('success', 'Record change submitted.')
            await load()
            onChanged?.()
          }}
        />
      )}
      <Modal
        visible={Boolean(deleting)}
        onDismiss={() => setDeleting(null)}
        header={`Delete record ${deleting?.Name || ''}?`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={remove}>
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            This deletes the <code>{deleting?.Type}</code> record at{' '}
            <code>{deleting?.Name}</code> from this hosted zone.
          </Box>
          <ColumnLayout columns={2} variant="text-grid">
            <Box>
              <Box variant="awsui-key-label">Value</Box>
              <span className="mono">{deleting ? valueText(deleting) : '\u2014'}</span>
            </Box>
            <Box>
              <Box variant="awsui-key-label">TTL</Box>
              {deleting?.TTL || '\u2014'}
            </Box>
          </ColumnLayout>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

function DetailsTab({ zone, onChanged }) {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [editing, setEditing] = useState(false)
  const [comment, setComment] = useState(zone.comment || '')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      const parsed = await action(account, region, 'update-hosted-zone-comment', {
        HostedZoneId: zone.id,
        Comment: comment,
      })
      const issue = problem(parsed, 'update the description')
      if (issue) {
        addFlash('error', issue)
        return
      }
      addFlash('success', 'Hosted zone description saved.')
      setEditing(false)
      onChanged?.()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      <Container
        header={
          <Header
            variant="h2"
            actions={<Button onClick={() => setEditing(true)}>Edit description</Button>}
          >
            Hosted zone details
          </Header>
        }
      >
        <ColumnLayout columns={3} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Hosted zone ID</Box>
            <CopyToClipboard
              variant="inline"
              textToCopy={zone.id}
              copyButtonAriaLabel="Copy hosted zone ID"
              copySuccessText="Hosted zone ID copied"
              copyErrorText="Could not copy the hosted zone ID"
              wrapText={false}
            />
          </Box>
          <Box>
            <Box variant="awsui-key-label">Domain name</Box>
            {zone.name}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Type</Box>
            {zone.private ? 'Private hosted zone' : 'Public hosted zone'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Record count</Box>
            {zone.recordCount}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Description</Box>
            {zone.comment || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Caller reference</Box>
            <span className="mono">{zone.callerReference || '\u2014'}</span>
          </Box>
        </ColumnLayout>
      </Container>
      {zone.private ? (
        <Container header={<Header variant="h2">VPC associations</Header>}>
          <SpaceBetween size="s">
            {zone.vpcs.length > 0 ? (
              zone.vpcs.map((vpc) => (
                <Box key={`${vpc.region}:${vpc.id}`}>
                  <span className="mono">{vpc.id}</span>
                  {vpc.region ? ` · ${vpc.region}` : ''}
                </Box>
              ))
            ) : (
              <Box color="text-body-secondary">No VPC is associated with this hosted zone.</Box>
            )}
            <Box color="text-body-secondary" fontSize="body-s">
              VPC associations are managed over the wire with{' '}
              <code>AssociateVPCWithHostedZone</code> and{' '}
              <code>DisassociateVPCFromHostedZone</code>.
            </Box>
          </SpaceBetween>
        </Container>
      ) : (
        <Container header={<Header variant="h2">Name servers</Header>}>
          {zone.nameServers.length > 0 ? (
            <SpaceBetween size="xs">
              {zone.nameServers.map((server) => (
                <span key={server} className="mono">
                  {server}
                </span>
              ))}
            </SpaceBetween>
          ) : (
            <Box color="text-body-secondary">No name servers were returned for this zone.</Box>
          )}
        </Container>
      )}
      <Modal
        visible={editing}
        onDismiss={() => setEditing(false)}
        header="Edit hosted zone description"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={save}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField
          label="Description"
          description="A comment about the hosted zone. Leave it blank to clear it."
        >
          <Textarea
            value={comment}
            onChange={({ detail }) => setComment(detail.value)}
            rows={3}
          />
        </FormField>
      </Modal>
    </SpaceBetween>
  )
}

function TagsTab({ zone }) {
  const { account, region } = useSession()
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [editing, setEditing] = useState(false)
  const [rows, setRows] = useState([])
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account || !zone.id) return
    setLoading(true)
    try {
      const parsed = await action(account, region, 'list-tags-for-resource', {
        ResourceType: 'hostedzone',
        ResourceId: zone.id,
      })
      if (!parsed.ok) {
        setError(parsed.error || 'HTTP error')
        setTags([])
      } else {
        setTags(tagsOf(parsed.result))
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setTags([])
    } finally {
      setLoading(false)
    }
  }, [account, region, zone.id])

  useEffect(() => {
    load()
  }, [load])

  const openEditor = () => {
    setRows(tags.length ? tags.map((tag) => ({ key: tag.Key, value: tag.Value })) : [{ key: '', value: '' }])
    setFormError('')
    setEditing(true)
  }

  const save = async () => {
    const filled = rows.filter((row) => row.key.trim())
    const keys = filled.map((row) => row.key.trim())
    if (new Set(keys).size !== keys.length) {
      setFormError('Two tags cannot share a key.')
      return
    }
    const original = new Map(tags.map((tag) => [tag.Key, tag.Value]))
    const next = new Map(filled.map((row) => [row.key.trim(), row.value]))
    const added = [...next.entries()].filter(([key, value]) => original.get(key) !== value)
    const removed = tags.map((tag) => tag.Key).filter((key) => !next.has(key))
    if (added.length === 0 && removed.length === 0) {
      setEditing(false)
      return
    }
    setBusy(true)
    try {
      const params = { ResourceType: 'hostedzone', ResourceId: zone.id }
      if (added.length > 0) {
        params.AddTags = added.map(([key, value]) => `${key}=${value}`).join(', ')
      }
      if (removed.length > 0) params.RemoveTagKeys = removed.join(', ')
      const parsed = await action(account, region, 'change-tags-for-resource', params)
      const issue = problem(parsed, 'save the tags')
      if (issue) {
        setFormError(issue)
        return
      }
      addFlash('success', 'Hosted zone tags saved.')
      setEditing(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      {error && <Alert type="error" header="Could not read tags">{error}</Alert>}
      <ConsoleTable
        tableId="route53-hosted-zone-tags"
        items={tags.map((tag, index) => ({ ...tag, id: `${index}:${tag.Key}` }))}
        loading={loading}
        itemNoun="tags"
        preferencesTitle="Tag preferences"
        columnDefinitions={[
          {
            id: 'key',
            header: 'Key',
            alwaysVisible: true,
            sortingValue: (item) => item.Key,
            cell: (item) => <span className="mono">{item.Key}</span>,
          },
          {
            id: 'value',
            header: 'Value',
            sortingValue: (item) => item.Value,
            cell: (item) => item.Value || '\u2014',
          },
        ]}
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button onClick={openEditor}>Edit tags</Button>
              </SpaceBetween>
            }
          >
            Hosted zone tags
          </Header>
        }
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box variant="strong">No tags</Box>
              <Box color="text-body-secondary">Add tags to identify and organise this hosted zone.</Box>
            </SpaceBetween>
          </Box>
        }
      />
      <Modal
        visible={editing}
        onDismiss={() => setEditing(false)}
        header="Edit hosted zone tags"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={save}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {formError && <Alert type="error">{formError}</Alert>}
          <FormField description="Keys are unique; a key with a new value is updated.">
            <SpaceBetween size="s">
              {rows.map((row, index) => (
                <SpaceBetween key={index} direction="horizontal" size="xs">
                  <Input
                    value={row.key}
                    onChange={({ detail }) =>
                      setRows(rows.map((item, at) => (at === index ? { ...item, key: detail.value } : item)))
                    }
                    placeholder="Key"
                    ariaLabel="Tag key"
                  />
                  <Input
                    value={row.value}
                    onChange={({ detail }) =>
                      setRows(rows.map((item, at) => (at === index ? { ...item, value: detail.value } : item)))
                    }
                    placeholder="Value"
                    ariaLabel="Tag value"
                  />
                  <Button
                    variant="icon"
                    iconName="remove"
                    ariaLabel="Remove tag"
                    onClick={() =>
                      setRows(
                        rows.length === 1 ? [{ key: '', value: '' }] : rows.filter((_item, at) => at !== index),
                      )
                    }
                  />
                </SpaceBetween>
              ))}
              <Button onClick={() => setRows([...rows, { key: '', value: '' }])}>Add tag</Button>
            </SpaceBetween>
          </FormField>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

export function Route53HostedZone() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const location = useLocation()
  const { account, region } = useSession()
  const [zone, setZone] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('records')

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const parsed = await action(account, region, 'get-hosted-zone', { HostedZoneId: id })
      if (!parsed.ok) {
        setError(parsed.error || 'HTTP error')
        setZone(null)
      } else {
        setZone(hostedZoneOf(parsed.result.HostedZone, { id }))
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setZone(null)
    } finally {
      setLoading(false)
    }
  }, [account, region, id])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const created = location.state?.created
    if (!created) return
    addFlash('success', `Hosted zone ${created} created.`)
    navigate(
      `/route53/hosted-zones/${encodeURIComponent(id)}?region=${region}`,
      { replace: true, state: null },
    )
  }, [location.state, navigate, addFlash, region, id])

  const remove = async () => {
    if (!zone) return
    setBusy(true)
    try {
      const parsed = await action(account, region, 'delete-hosted-zone', {
        HostedZoneId: zone.id,
      })
      const issue = problem(parsed, `delete ${zone.name}`)
      if (issue) {
        addFlash('error', issue)
        return
      }
      navigate(`/route53/home?region=${region}`, { state: { deleted: zone.name } })
    } finally {
      setBusy(false)
    }
  }

  if (loading && !zone) {
    return (
      <Shell breadcrumbs={[{ text: 'Route 53', href: '/route53/home' }, { text: 'Hosted zone' }]}>
        <ContentLayout header={<Header variant="h1">Hosted zone</Header>}>
          <Box color="text-body-secondary">Loading hosted zone…</Box>
        </ContentLayout>
      </Shell>
    )
  }

  if (!zone) {
    return (
      <Shell breadcrumbs={[{ text: 'Route 53', href: '/route53/home' }, { text: 'Hosted zone' }]}>
        <ContentLayout header={<Header variant="h1">Hosted zone</Header>}>
          <SpaceBetween size="m">
            <Alert type="error" header="Could not read the hosted zone">
              {error || 'The hosted zone does not exist.'}
            </Alert>
            <Button onClick={() => navigate(`/route53/home?region=${region}`)}>
              Back to hosted zones
            </Button>
          </SpaceBetween>
        </ContentLayout>
      </Shell>
    )
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'Route 53', href: '/route53/home' },
        { text: 'Hosted zones', href: '/route53/home' },
        { text: zone.name },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={`Hosted zone ID ${zone.id}`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button onClick={() => setConfirming(true)}>Delete hosted zone</Button>
              </SpaceBetween>
            }
          >
            {zone.name}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'records',
                label: 'Record sets',
                content: <RecordSetsTab zone={zone} onChanged={load} />,
              },
              {
                id: 'details',
                label: 'Hosted zone details',
                content: <DetailsTab zone={zone} onChanged={load} />,
              },
              {
                id: 'tags',
                label: 'Tags',
                content: <TagsTab zone={zone} />,
              },
            ]}
          />
          <Modal
            visible={confirming}
            onDismiss={() => setConfirming(false)}
            header={`Delete hosted zone ${zone.name}?`}
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setConfirming(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={busy} onClick={remove}>
                    Delete
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <Box>
              Deleting a hosted zone cannot be undone. A zone that still holds records other than
              its default NS and SOA records is refused; delete those records first.
            </Box>
          </Modal>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
