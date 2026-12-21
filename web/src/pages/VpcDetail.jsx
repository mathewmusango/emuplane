// Detail views for the VPC resources whose lists link to one resource.
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import Header from '@cloudscape-design/components/header'
import SpaceBetween from '@cloudscape-design/components/space-between'

import ConsoleTable from '../components/ConsoleTable'
import { useSession } from '../context'
import {
  parseAddresses,
  parseCustomerGateways,
  parseDhcpOptions,
  parseEgressOnlyGateways,
  parseInternetGateways,
  parseNatGateways,
  parsePrefixListEntries,
  parsePrefixLists,
  parseVpcEndpoints,
  parseVpcPeeringConnections,
  parseVpnGateways,
} from './ec2Data'
import { Ec2Page, TagsActionButton, ec2Call, stamp, text, useFlash } from './ec2Shared'

const join = (values) => (values && values.length ? values.join(', ') : '—')

const CONFIG = {
  'internet-gateways': {
    title: 'Internet gateway',
    section: 'Internet gateways',
    href: '/vpc/internet-gateways',
    operations: [['describe-internet-gateways', parseInternetGateways]],
    idOf: (item) => item.id,
    fields: (item) => [
      ['Internet gateway ID', item.id],
      ['Name', text(item.name)],
      ['State', item.state],
      ['VPC ID', item.vpcId || '—'],
      ['Owner ID', item.ownerId],
    ],
  },
  'egress-only-internet-gateways': {
    title: 'Egress-only internet gateway',
    section: 'Egress-only internet gateways',
    href: '/vpc/egress-only-internet-gateways',
    operations: [['describe-egress-only-internet-gateways', parseEgressOnlyGateways]],
    idOf: (item) => item.id,
    fields: (item) => [
      ['Egress-only internet gateway ID', item.id],
      ['Name', text(item.name)],
      ['State', text(item.state)],
      ['VPC ID', item.vpcId || '—'],
    ],
  },
  'nat-gateways': {
    title: 'NAT gateway',
    section: 'NAT gateways',
    href: '/vpc/nat-gateways',
    operations: [['describe-nat-gateways', parseNatGateways]],
    idOf: (item) => item.id,
    fields: (item) => [
      ['NAT gateway ID', item.id],
      ['Name', text(item.name)],
      ['State', item.state],
      ['Subnet ID', item.subnetId],
      ['VPC ID', item.vpcId],
      ['Connectivity type', text(item.connectivityType)],
      ['Primary private IP', text(item.primary.privateIp)],
      ['Primary public IP', text(item.primary.publicIp)],
      ['Allocation ID', text(item.primary.allocationId)],
      ['Creation time', stamp(item.createTime)],
    ],
  },
  'dhcp-options': {
    title: 'DHCP option set',
    section: 'DHCP option sets',
    href: '/vpc/dhcp-options',
    operations: [['describe-dhcp-options', parseDhcpOptions]],
    idOf: (item) => item.id,
    fields: (item) => [
      ['DHCP option set ID', item.id],
      ['Name', text(item.name)],
      ['Configurations', text(item.summary)],
      ['Owner ID', text(item.ownerId)],
    ],
  },
  'elastic-ips': {
    title: 'Elastic IP address',
    section: 'Elastic IPs',
    href: '/vpc/elastic-ips',
    operations: [['describe-addresses', parseAddresses]],
    idOf: (item) => item.allocationId,
    display: (item) => `${item.publicIp} (${item.allocationId})`,
    fields: (item) => [
      ['Allocation ID', item.allocationId],
      ['Public IP address', item.publicIp],
      ['Name', text(item.name)],
      ['Domain', item.domain],
      ['Association ID', text(item.associationId)],
      ['Instance ID', text(item.instanceId)],
      ['Network interface ID', text(item.networkInterfaceId)],
      ['Private IP address', text(item.privateIpAddress)],
      ['Public IPv4 pool', text(item.publicIpv4Pool)],
      ['Network border group', text(item.networkBorderGroup)],
    ],
  },
  'peering-connections': {
    title: 'Peering connection',
    section: 'Peering connections',
    href: '/vpc/peering-connections',
    operations: [['describe-vpc-peering-connections', parseVpcPeeringConnections]],
    idOf: (item) => item.id,
    fields: (item) => [
      ['Peering connection ID', item.id],
      ['Name', text(item.name)],
      ['Requester VPC', item.requesterVpcId],
      ['Requester owner', text(item.requesterOwnerId)],
      ['Requester Region', text(item.requesterRegion)],
      ['Accepter VPC', item.accepterVpcId],
      ['Accepter owner', text(item.accepterOwnerId)],
      ['Accepter Region', text(item.accepterRegion)],
      ['Status', text(item.status)],
      ['Status message', text(item.statusMessage)],
    ],
  },
  'endpoints': {
    title: 'VPC endpoint',
    section: 'Endpoints',
    href: '/vpc/endpoints',
    operations: [['describe-vpc-endpoints', parseVpcEndpoints]],
    idOf: (item) => item.id,
    fields: (item) => [
      ['Endpoint ID', item.id],
      ['Name', text(item.name)],
      ['Type', text(item.type)],
      ['Service name', item.serviceName],
      ['VPC ID', item.vpcId],
      ['State', item.state],
      ['Route tables', join(item.routeTableIds)],
      ['Subnets', join(item.subnetIds)],
      ['Security groups', join(item.groupIds)],
      ['Private DNS enabled', item.privateDnsEnabled ? 'Yes' : 'No'],
      ['Policy document', text(item.policyDocument)],
    ],
  },
  'prefix-lists': {
    title: 'Prefix list',
    section: 'Prefix lists',
    href: '/vpc/prefix-lists',
    operations: [
      ['describe-managed-prefix-lists', parsePrefixLists],
      ['describe-prefix-lists', parsePrefixLists],
    ],
    idOf: (item) => item.id,
    fields: (item) => [
      ['Prefix list ID', item.id],
      ['Name', text(item.name)],
      ['State', text(item.state)],
      ['Address family', text(item.addressFamily)],
      ['Max entries', text(item.maxEntries)],
      ['Version', text(item.version)],
      ['ARN', text(item.arn)],
      ['Owner', text(item.ownerId)],
    ],
    entries: async (account, region, item) => {
      if (item.managed) {
        const answer = await ec2Call(account, region, 'get-managed-prefix-list-entries', { PrefixListId: item.id })
        return answer.ok ? parsePrefixListEntries(answer.result) : []
      }
      return (item.cidrs || []).map((cidr) => ({ cidr, description: '' }))
    },
  },
  'vpn-gateways': {
    title: 'VPN gateway',
    section: 'VPN gateways',
    href: '/vpc/vpn-gateways',
    operations: [['describe-vpn-gateways', parseVpnGateways]],
    idOf: (item) => item.id,
    fields: (item) => [
      ['VPN gateway ID', item.id],
      ['Name', text(item.name)],
      ['State', text(item.state)],
      ['Type', text(item.type)],
      ['Availability Zone', text(item.availabilityZone)],
      ['Amazon side ASN', text(item.amazonSideAsn)],
      ['VPC ID', item.vpcId || '—'],
    ],
  },
  'customer-gateways': {
    title: 'Customer gateway',
    section: 'Customer gateways',
    href: '/vpc/customer-gateways',
    operations: [['describe-customer-gateways', parseCustomerGateways]],
    idOf: (item) => item.id,
    fields: (item) => [
      ['Customer gateway ID', item.id],
      ['Name', text(item.name)],
      ['BGP ASN', text(item.bgpAsn)],
      ['BGP ASN extended', text(item.bgpAsnExtended)],
      ['IP address', text(item.ipAddress)],
      ['Type', text(item.type)],
      ['State', text(item.state)],
      ['Device name', text(item.deviceName)],
      ['Certificate ARN', text(item.certificateArn)],
    ],
  },
}

export function VpcResourceDetail({ kind, id: idProp }) {
  const config = CONFIG[kind]
  const params = useParams()
  const id = decodeURIComponent(idProp || params.id || '')
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [item, setItem] = useState(null)
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account || !id || !config) return
    setLoading(true)
    try {
      let found = null
      let failure = ''
      for (const [operation, parse] of config.operations) {
        const answer = await ec2Call(account, region, operation)
        if (!answer.ok) {
          failure = failure || answer.error
          continue
        }
        found = parse(answer.result).find((entry) => config.idOf(entry) === id) || null
        if (found) break
      }
      setItem(found)
      setError(found ? '' : failure || `${id} was not found in ${region}.`)
      if (found && config.entries) setEntries(await config.entries(account, region, found))
      else setEntries([])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, id, config])

  useEffect(() => {
    load()
  }, [load])

  if (!config) return null
  const label = item ? (config.display ? config.display(item) : item.name ? `${item.name} (${item.id})` : item.id) : id

  return (
    <Ec2Page
      activeHref={config.href}
      breadcrumbs={[
        { text: 'VPC', href: `/vpc/home?region=${region}` },
        { text: config.section, href: `${config.href}?region=${region}` },
        { text: config.display ? config.display(item || { publicIp: id, allocationId: id }) : item?.name || id, href: `${config.href}/${encodeURIComponent(id)}?region=${region}` },
      ]}
      title={label}
      description={`${config.title} details in ${region}.`}
      flash={flash}
      error={error}
      errorHeader={`Could not read the ${config.title.toLowerCase()}`}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton
            account={account}
            region={region}
            selected={item ? [{ id: config.idOf(item), tags: item.tags || [] }] : []}
            reload={load}
            addFlash={addFlash}
          />
        </SpaceBetween>
      }
    >
      {item ? (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Details</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              {config.fields(item).map(([fieldLabel, value]) => (
                <div key={fieldLabel}>
                  <Box variant="awsui-key-label">{fieldLabel}</Box>
                  <Box>{value}</Box>
                </div>
              ))}
            </ColumnLayout>
          </Container>
          {config.entries && (
            <Container header={<Header variant="h2" counter={`(${entries.length})`}>Entries</Header>}>
              <ConsoleTable
                tableId={`vpc-detail-${kind}-entries`}
                items={entries}
                itemNoun="entries"
                trackBy={(entry) => `${entry.cidr}:${entry.description}`}
                columnDefinitions={[
                  { id: 'cidr', header: 'CIDR block', cell: (entry) => entry.cidr },
                  { id: 'description', header: 'Description', cell: (entry) => text(entry.description) },
                ]}
                empty={<Box textAlign="center">No entries in this prefix list.</Box>}
              />
            </Container>
          )}
        </SpaceBetween>
      ) : (
        <Box>{loading ? `Reading the ${config.title.toLowerCase()}…` : `The ${config.title.toLowerCase()} could not be read.`}</Box>
      )}
    </Ec2Page>
  )
}
