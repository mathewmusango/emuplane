// Delete prechecks: AWS refuses a delete while the listed dependants exist, so the console
// reads them first and names them instead of forwarding a bare refusal.
import {
  parseEgressOnlyGateways,
  parseInternetGateways,
  parseNatGateways,
  parseNetworkAcls,
  parseNetworkInterfaces,
  parseRouteTables,
  parseSecurityGroups,
  parseSubnets,
  parseTransitGatewayAttachments,
  parseVpcEndpoints,
  parseVpcPeeringConnections,
  parseVpcs,
  parseVpnGateways,
} from './ec2Data'
import { ec2Call } from './ec2Shared'

const DESCRIBE = {
  subnets: ['describe-subnets', parseSubnets],
  groups: ['describe-security-groups', parseSecurityGroups],
  gateways: ['describe-internet-gateways', parseInternetGateways],
  egress: ['describe-egress-only-internet-gateways', parseEgressOnlyGateways],
  nats: ['describe-nat-gateways', parseNatGateways],
  endpoints: ['describe-vpc-endpoints', parseVpcEndpoints],
  peering: ['describe-vpc-peering-connections', parseVpcPeeringConnections],
  interfaces: ['describe-network-interfaces', parseNetworkInterfaces],
  acls: ['describe-network-acls', parseNetworkAcls],
  tables: ['describe-route-tables', parseRouteTables],
  vpcs: ['describe-vpcs', parseVpcs],
  vpnGateways: ['describe-vpn-gateways', parseVpnGateways],
  tgwAttachments: ['describe-transit-gateway-attachments', parseTransitGatewayAttachments],
}

async function read(account, region, key) {
  const [operation, parse] = DESCRIBE[key]
  const answer = await ec2Call(account, region, operation)
  return answer.ok ? parse(answer.result) : []
}

const named = (entries) => entries.map((entry) => (entry.name ? `${entry.id} (${entry.name})` : entry.id))

const block = (label, entries) => (entries.length ? { label, entries: named(entries) } : null)

export async function vpcDeleteBlockers(account, region, kind, item) {
  const blocks = []
  if (kind === 'vpc') {
    const [subnets, groups, gateways, egress, nats, endpoints, peering, interfaces] = await Promise.all([
      read(account, region, 'subnets'),
      read(account, region, 'groups'),
      read(account, region, 'gateways'),
      read(account, region, 'egress'),
      read(account, region, 'nats'),
      read(account, region, 'endpoints'),
      read(account, region, 'peering'),
      read(account, region, 'interfaces'),
    ])
    blocks.push(
      block('subnets', subnets.filter((entry) => entry.vpcId === item.id)),
      block('security groups', groups.filter((entry) => entry.vpcId === item.id && entry.groupName !== 'default')),
      block('internet gateways', gateways.filter((entry) => entry.vpcId === item.id)),
      block('egress-only internet gateways', egress.filter((entry) => entry.vpcId === item.id)),
      block('NAT gateways', nats.filter((entry) => entry.vpcId === item.id)),
      block('VPC endpoints', endpoints.filter((entry) => entry.vpcId === item.id)),
      block('peering connections', peering.filter((entry) => entry.requesterVpcId === item.id || entry.accepterVpcId === item.id)),
      block('network interfaces', interfaces.filter((entry) => entry.vpcId === item.id)),
    )
  } else if (kind === 'subnet') {
    const [interfaces, nats] = await Promise.all([read(account, region, 'interfaces'), read(account, region, 'nats')])
    blocks.push(
      block('network interfaces', interfaces.filter((entry) => entry.subnetId === item.id)),
      block('NAT gateways', nats.filter((entry) => entry.subnetId === item.id)),
    )
  } else if (kind === 'igw' || kind === 'eigw' || kind === 'vpn-gateway') {
    if (item.vpcId) blocks.push({ label: 'attached VPC', entries: [item.vpcId] })
  } else if (kind === 'nacl') {
    if (item.isDefault) {
      blocks.push({ label: 'default network ACL', entries: ['the default network ACL cannot be deleted'] })
    }
    blocks.push(block('subnet associations', (item.associations || []).filter((entry) => entry.subnetId).map((entry) => ({ id: entry.subnetId }))))
  } else if (kind === 'rtb') {
    if ((item.associations || []).some((entry) => entry.main)) {
      blocks.push({ label: 'main route table', entries: ['the main route table cannot be deleted'] })
    }
    blocks.push(block('subnet associations', (item.associations || []).filter((entry) => entry.subnetId).map((entry) => ({ id: entry.subnetId }))))
  } else if (kind === 'sg') {
    if (item.groupName === 'default') {
      blocks.push({ label: 'default security group', entries: ['the default security group cannot be deleted'] })
    }
    const [groups, interfaces] = await Promise.all([read(account, region, 'groups'), read(account, region, 'interfaces')])
    const referencing = groups.filter((entry) =>
      entry.id !== item.id &&
      [...(entry.ingress || []), ...(entry.egress || [])].some((rule) => rule.source === item.id),
    )
    blocks.push(
      block('security groups that reference it', referencing),
      block('network interfaces', interfaces.filter((entry) => (entry.groups || []).some((group) => group.id === item.id))),
    )
  } else if (kind === 'dhcp') {
    const vpcs = await read(account, region, 'vpcs')
    blocks.push(block('VPCs using it', vpcs.filter((vpc) => vpc.dhcpOptionsId === item.id)))
  } else if (kind === 'tgw') {
    const attachments = await read(account, region, 'tgwAttachments')
    blocks.push(
      block(
        'attachments',
        attachments.filter((entry) => entry.transitGatewayId === item.id && entry.state !== 'deleted'),
      ),
    )
  }
  return blocks.filter(Boolean)
}

export function verifiedAccessBlockers(kind, item, state) {
  const blocks = []
  if (kind === 'instance') {
    blocks.push(block('endpoints', (state.endpoints || []).filter((entry) => entry.instanceId === item.id)))
    blocks.push(block('trust providers', (item.trustProviders || []).map((entry) => ({ id: entry.id }))))
  } else if (kind === 'provider') {
    blocks.push(
      block(
        'attached instances',
        (state.instances || []).filter((entry) =>
          (entry.trustProviders || []).some((provider) => provider.id === item.id),
        ),
      ),
    )
  } else if (kind === 'group') {
    blocks.push(block('endpoints', (state.endpoints || []).filter((entry) => entry.groupId === item.id)))
  }
  return blocks.filter(Boolean)
}

export function blockerText(blocks) {
  return blocks.map((block) => `${block.label}: ${block.entries.join(', ')}`).join('; ')
}

export async function blockedDelete(account, region, kind, items, addFlash) {
  const problems = []
  for (const item of items) {
    const blocks = await vpcDeleteBlockers(account, region, kind, item)
    if (blocks.length) problems.push(`${item.id || item.name || ''} ${blockerText(blocks)}`.trim())
  }
  if (problems.length) {
    addFlash('error', `Cannot delete: ${problems.join(' | ')}.`)
    return true
  }
  return false
}
