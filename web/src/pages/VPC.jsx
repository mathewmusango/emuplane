// Amazon VPC: the dashboard over the account's VPC resources.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import Header from '@cloudscape-design/components/header'
import Link from '@cloudscape-design/components/link'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'

import ConsoleTable from '../components/ConsoleTable'
import { useSession } from '../context'
import {
  parseAddresses,
  parseAvailabilityZones,
  parseCustomerGateways,
  parseDhcpOptions,
  parseEgressOnlyGateways,
  parseFlowLogs,
  parseInternetGateways,
  parseNatGateways,
  parseNetworkAcls,
  parsePrefixLists,
  parseRouteTables,
  parseSecurityGroups,
  parseSubnets,
  parseTransitGateways,
  parseVpcEndpoints,
  parseVpcPeeringConnections,
  parseVpcs,
  parseVpnConnections,
  parseVpnGateways,
} from './ec2Data'
import { Ec2Page, ec2Call, text, vpcBreadcrumbs } from './ec2Shared'

const CARDS = [
  { key: 'vpcs', title: 'VPCs', operation: 'describe-vpcs', parse: parseVpcs, href: '/vpc/vpcs' },
  { key: 'subnets', title: 'Subnets', operation: 'describe-subnets', parse: parseSubnets, href: '/vpc/subnets' },
  { key: 'routeTables', title: 'Route tables', operation: 'describe-route-tables', parse: parseRouteTables, href: '/vpc/route-tables' },
  { key: 'internetGateways', title: 'Internet gateways', operation: 'describe-internet-gateways', parse: parseInternetGateways, href: '/vpc/internet-gateways' },
  { key: 'egressOnlyGateways', title: 'Egress-only internet gateways', operation: 'describe-egress-only-internet-gateways', parse: parseEgressOnlyGateways, href: '/vpc/egress-only-internet-gateways' },
  { key: 'natGateways', title: 'NAT gateways', operation: 'describe-nat-gateways', parse: parseNatGateways, href: '/vpc/nat-gateways' },
  { key: 'dhcpOptions', title: 'DHCP option sets', operation: 'describe-dhcp-options', parse: parseDhcpOptions, href: '/vpc/dhcp-options' },
  { key: 'addresses', title: 'Elastic IPs', operation: 'describe-addresses', parse: parseAddresses, href: '/vpc/elastic-ips' },
  { key: 'prefixLists', title: 'Managed prefix lists', operation: 'describe-managed-prefix-lists', parse: parsePrefixLists, href: '/vpc/prefix-lists' },
  { key: 'peering', title: 'VPC peering connections', operation: 'describe-vpc-peering-connections', parse: parseVpcPeeringConnections, href: '/vpc/peering-connections' },
  { key: 'networkAcls', title: 'Network ACLs', operation: 'describe-network-acls', parse: parseNetworkAcls, href: '/vpc/network-acls' },
  { key: 'securityGroups', title: 'Security groups', operation: 'describe-security-groups', parse: parseSecurityGroups, href: '/vpc/security-groups' },
  { key: 'endpoints', title: 'Endpoints', operation: 'describe-vpc-endpoints', parse: parseVpcEndpoints, href: '/vpc/endpoints' },
  { key: 'flowLogs', title: 'Flow logs', operation: 'describe-flow-logs', parse: parseFlowLogs, href: '/vpc/flow-logs' },
  { key: 'customerGateways', title: 'Customer gateways', operation: 'describe-customer-gateways', parse: parseCustomerGateways, href: '/vpc/customer-gateways' },
  { key: 'vpnGateways', title: 'Virtual private gateways', operation: 'describe-vpn-gateways', parse: parseVpnGateways, href: '/vpc/vpn-gateways' },
  { key: 'vpnConnections', title: 'Site-to-Site VPN connections', operation: 'describe-vpn-connections', parse: parseVpnConnections, href: '/vpc/vpn-connections' },
  { key: 'transitGateways', title: 'Transit Gateways', operation: 'describe-transit-gateways', parse: parseTransitGateways, href: '/vpc/transit-gateways' },
]

export function VPCDashboard() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [counts, setCounts] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answers = await Promise.all(CARDS.map((card) => ec2Call(account, region, card.operation)))
      const firstError = answers.find((answer) => !answer.ok)
      setError(firstError ? firstError.error : '')
      setCounts(
        Object.fromEntries(
          CARDS.map((card, index) => [
            card.key,
            answers[index].ok ? card.parse(answers[index].result).length : 0,
          ]),
        ),
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  return (
    <Ec2Page
      activeHref="/vpc/home"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'VPC dashboard', href: `/vpc/home?region=${region}` })}
      title="VPC dashboard"
      description={`VPC resources in the selected Region (${region}).`}
      error={error}
      errorHeader="Could not read the VPC dashboard"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button variant="primary" onClick={() => navigate(`/vpc/create?region=${region}`)}>
            Create VPC
          </Button>
        </SpaceBetween>
      }
    >
      <Container
        header={
          <Header
            variant="h2"
            description="You are using the following Amazon VPC resources."
            counter={counts ? `(${CARDS.length})` : undefined}
          >
            Resources by Region
          </Header>
        }
      >
        {counts ? (
          <ColumnLayout columns={2} variant="text-grid">
            {CARDS.map((card) => (
              <div key={card.key}>
                <Box variant="awsui-key-label">{card.title}</Box>
                <Link fontSize="heading-m" onFollow={() => navigate(`${card.href}?region=${region}`)}>
                  {counts[card.key]}
                </Link>
                <Box color="text-body-secondary">{region}</Box>
              </div>
            ))}
          </ColumnLayout>
        ) : (
          <Box color="text-body-secondary">Reading VPC resources…</Box>
        )}
      </Container>
    </Ec2Page>
  )
}

const UNAVAILABLE = 'This emulator has no operations for this setting.'

export function VPCSettings() {
  const { account, region } = useSession()
  const [zones, setZones] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!account) return
    setLoading(true)
    ec2Call(account, region, 'describe-availability-zones')
      .then((answer) => {
        if (answer.ok) {
          setZones(parseAvailabilityZones(answer.result))
          setError('')
        } else {
          setError(answer.error)
          setZones([])
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [account, region])

  return (
    <Ec2Page
      activeHref="/vpc/settings"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Settings', href: `/vpc/settings?region=${region}` })}
      title="VPC settings"
      description="Account-level VPC settings for this Region."
      error={error}
      errorHeader="Could not read the VPC settings"
    >
      <Tabs
        tabs={[
          {
            id: 'encryption',
            label: 'VPC encryption control',
            content: <Box color="text-body-secondary">{UNAVAILABLE}</Box>,
          },
          {
            id: 'block-public-access',
            label: 'Block public access',
            content: <Box color="text-body-secondary">{UNAVAILABLE}</Box>,
          },
          {
            id: 'zones',
            label: 'Zones',
            content: (
              <ConsoleTable
                tableId="vpc-settings-zones"
                items={zones || []}
                itemNoun="Zones"
                filterPlaceholder="Filter zones"
                loading={loading}
                loadingText="Reading Availability Zones"
                trackBy={(item) => item.name}
                columnDefinitions={[
                  { id: 'name', header: 'Zone name', cell: (item) => item.name },
                  { id: 'id', header: 'Zone ID', cell: (item) => text(item.id) },
                  {
                    id: 'state',
                    header: 'State',
                    cell: (item) => (
                      <StatusIndicator type={String(item.state).toLowerCase() === 'available' ? 'success' : 'info'}>
                        {text(item.state)}
                      </StatusIndicator>
                    ),
                  },
                  { id: 'region', header: 'Region', cell: (item) => item.region },
                ]}
                empty={<Box textAlign="center">No Availability Zones returned.</Box>}
              />
            ),
          },
          {
            id: 'experiments',
            label: 'Console experiments',
            content: <Box color="text-body-secondary">No console experiments are available.</Box>,
          },
        ]}
      />
    </Ec2Page>
  )
}
