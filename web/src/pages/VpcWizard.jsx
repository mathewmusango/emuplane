// Create VPC wizard: "VPC only" or "VPC and more" (subnets, internet gateway, route tables, NAT and the S3 endpoint).
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import { useSession } from '../context'
import { Ec2Page, cidr4Error, ec2Call, firstOf, optionFor, optionsOf, useFlash } from './ec2Shared'

const ipToNumber = (ip) => ip.split('.').reduce((total, part) => total * 256 + Number(part), 0)
const numberToIp = (number) => [Math.floor(number / 2 ** 24), Math.floor(number / 2 ** 16) % 256, Math.floor(number / 2 ** 8) % 256, number % 256].join('.')

export function splitSubnets(cidr, count) {
  if (!count) return []
  const [ip, prefixText] = String(cidr || '').split('/')
  const prefix = Number(prefixText)
  if (!Number.isFinite(prefix)) return []
  let newPrefix = prefix
  while (2 ** (newPrefix - prefix) < count) newPrefix += 1
  if (newPrefix > 28) return []
  const step = 2 ** (32 - newPrefix)
  const base = ipToNumber(ip)
  return Array.from({ length: count }, (_, index) => `${numberToIp(base + index * step)}/${newPrefix}`)
}

const firstNode = (result, name) => {
  const node = result?.[name]
  return Array.isArray(node) ? node[0] : node || {}
}

export function CreateVpcWizard() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [mode, setMode] = useState('vpc-and-more')
  const [name, setName] = useState('')
  const [cidr, setCidr] = useState('10.0.0.0/16')
  const [tenancy, setTenancy] = useState('default')
  const [dnsSupport, setDnsSupport] = useState(true)
  const [dnsHostnames, setDnsHostnames] = useState(true)
  const [zoneCount, setZoneCount] = useState('2')
  const [publicCount, setPublicCount] = useState('1')
  const [privateCount, setPrivateCount] = useState('1')
  const [nat, setNat] = useState('none')
  const [s3Endpoint, setS3Endpoint] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [steps, setSteps] = useState([])

  const zones = Number(zoneCount)
  const publics = Number(publicCount)
  const privates = Number(privateCount)
  const total = zones * (publics + privates)
  const subnetBlockError = total > 0 && splitSubnets(cidr, total).length !== total ? 'This CIDR block cannot be split into that many subnets.' : ''
  const natProblem = nat !== 'none' && publics < 1 && mode === 'vpc-and-more' ? 'A NAT gateway needs a public subnet.' : ''
  const cidrProblem = cidr4Error(cidr)
  const blocked = Boolean(cidrProblem || subnetBlockError || natProblem)

  const log = (label, state) => setSteps((all) => [...all, { label, state }])

  const run = async (operation, params, label) => {
    const answer = await ec2Call(account, region, operation, params)
    if (!answer.ok) {
      log(`${label}: ${answer.error}`, 'error')
      throw new Error(`${label}: ${answer.error}`)
    }
    log(label, 'done')
    return answer.result
  }

  const provision = async () => {
    setBusy(true)
    setError('')
    setSteps([])
    try {
      const prefix = name.trim() || 'vpc'
      const tag = (value) => (name.trim() ? `Name=${name.trim()}-${value}` : '')
      const created = await run('create-vpc', { CidrBlock: cidr, InstanceTenancy: tenancy, Tags: name.trim() ? `Name=${name.trim()}` : '' }, 'Create VPC')
      const vpcId = firstOf(firstNode(created, 'vpc').vpcId)
      if (!vpcId) throw new Error('the emulator did not return a VPC ID')
      await run('modify-vpc-attribute', { VpcId: vpcId, EnableDnsSupport: dnsSupport ? 'true' : 'false', EnableDnsHostnames: dnsHostnames ? 'true' : 'false' }, 'Set DNS attributes')
      if (mode === 'vpc-and-more') {
        const gateway = await run('create-internet-gateway', { Tags: tag('igw') }, 'Create internet gateway')
        const gatewayId = firstOf(firstNode(gateway, 'internetGateway').internetGatewayId)
        await run('attach-internet-gateway', { InternetGatewayId: gatewayId, VpcId: vpcId }, 'Attach internet gateway')
        const cidrs = splitSubnets(cidr, total)
        const subnetIds = []
        let slot = 0
        for (let z = 0; z < zones; z += 1) {
          const az = `${region}${String.fromCharCode(97 + z)}`
          for (const kind of ['public', 'private']) {
            const count = kind === 'public' ? publics : privates
            for (let index = 0; index < count; index += 1) {
              const label = `${prefix}-${kind}-${String.fromCharCode(97 + z)}${count > 1 ? `-${index + 1}` : ''}`
              const subnet = await run('create-subnet', { VpcId: vpcId, CidrBlock: cidrs[slot], AvailabilityZone: az, Tags: `Name=${label}` }, `Create subnet ${label}`)
              subnetIds.push({ id: firstOf(firstNode(subnet, 'subnet').subnetId), kind, zone: z, az })
              slot += 1
            }
          }
        }
        const routeTableIds = []
        if (publics > 0) {
          const publicTable = await run('create-route-table', { VpcId: vpcId, Tags: tag('public-rtb') }, 'Create public route table')
          const publicTableId = firstOf(firstNode(publicTable, 'routeTable').routeTableId)
          routeTableIds.push(publicTableId)
          await run('create-route', { RouteTableId: publicTableId, DestinationCidrBlock: '0.0.0.0/0', GatewayId: gatewayId }, 'Route public traffic to the internet gateway')
          for (const subnet of subnetIds.filter((entry) => entry.kind === 'public')) {
            await run('associate-route-table', { RouteTableId: publicTableId, SubnetId: subnet.id }, `Associate ${subnet.id} with the public route table`)
          }
        }
        if (privates > 0 && nat !== 'none') {
          const publicByZone = (zone) => subnetIds.find((entry) => entry.kind === 'public' && entry.zone === zone)
          const privateByZone = (zone) => subnetIds.filter((entry) => entry.kind === 'private' && entry.zone === zone)
          const createTable = async (zone, suffix) => {
            const table = await run('create-route-table', { VpcId: vpcId, Tags: tag(`${suffix}-rtb`) }, `Create private route table ${suffix}`)
            const tableId = firstOf(firstNode(table, 'routeTable').routeTableId)
            routeTableIds.push(tableId)
            return tableId
          }
          const natFor = async (zone) => {
            const address = await run('allocate-address', { Domain: 'vpc' }, 'Allocate NAT Elastic IP')
            const allocationId = firstOf(address?.allocationId)
            const gateway = await run('create-nat-gateway', { SubnetId: publicByZone(zone).id, AllocationId: allocationId, Tags: `Name=${prefix}-nat-${String.fromCharCode(97 + zone)}` }, 'Create NAT gateway')
            const natId = firstOf(firstNode(gateway, 'natGateway').natGatewayId)
            if (!natId) throw new Error('the emulator did not return a NAT gateway ID')
            return natId
          }
          if (nat === 'single') {
            const natId = await natFor(0)
            const tableId = await createTable(0, 'private')
            await run('create-route', { RouteTableId: tableId, DestinationCidrBlock: '0.0.0.0/0', NatGatewayId: natId }, 'Route private traffic to the NAT gateway')
            for (const subnet of subnetIds.filter((entry) => entry.kind === 'private')) {
              await run('associate-route-table', { RouteTableId: tableId, SubnetId: subnet.id }, `Associate ${subnet.id} with the private route table`)
            }
          } else {
            for (let z = 0; z < zones; z += 1) {
              const natId = await natFor(z)
              const tableId = await createTable(z, `private-${String.fromCharCode(97 + z)}`)
              await run('create-route', { RouteTableId: tableId, DestinationCidrBlock: '0.0.0.0/0', NatGatewayId: natId }, 'Route private traffic to the NAT gateway')
              for (const subnet of privateByZone(z)) {
                await run('associate-route-table', { RouteTableId: tableId, SubnetId: subnet.id }, `Associate ${subnet.id} with the private route table`)
              }
            }
          }
        }
        if (s3Endpoint && routeTableIds.length) {
          await run('create-vpc-endpoint', { VpcId: vpcId, ServiceName: `com.amazonaws.${region}.s3`, VpcEndpointType: 'Gateway', RouteTableIds: routeTableIds.join(',') }, 'Create the S3 gateway endpoint')
        }
      }
      addFlash('success', `VPC ${name.trim() || vpcId} created.`)
      navigate(`/vpc/vpcs/${encodeURIComponent(vpcId)}?region=${region}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Ec2Page
      activeHref="/vpc/vpcs"
      breadcrumbs={[
        { text: 'VPC', href: `/vpc/home?region=${region}` },
        { text: 'Your VPCs', href: `/vpc/vpcs?region=${region}` },
        { text: 'Create VPC', href: `/vpc/create?region=${region}` },
      ]}
      title="Create VPC"
      description="Create a VPC on its own, or with the subnets, gateways and route tables the AWS wizard adds."
      flash={flash}
      error={error}
      errorHeader="Could not create the VPC"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button onClick={() => navigate(`/vpc/vpcs?region=${region}`)}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={blocked} onClick={provision}>
            Create VPC
          </Button>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">VPC settings</Header>}>
          <SpaceBetween size="m">
            <FormField label="VPC creation mode">
              <Select
                selectedOption={optionFor([
                  { label: 'VPC only', value: 'vpc-only' },
                  { label: 'VPC and more', value: 'vpc-and-more' },
                ], mode)}
                options={[
                  { label: 'VPC only', value: 'vpc-only' },
                  { label: 'VPC and more', value: 'vpc-and-more' },
                ]}
                onChange={({ detail }) => setMode(detail.selectedOption?.value || 'vpc-and-more')}
                ariaLabel="VPC creation mode"
              />
            </FormField>
            <FormField label="Name tag" description="Optional; stored as the Name tag on the VPC and the resources created with it.">
              <Input value={name} onChange={({ detail }) => setName(detail.value)} ariaLabel="Name tag" />
            </FormField>
            <ColumnLayout columns={2}>
              <FormField label="IPv4 CIDR block" errorText={cidrProblem || subnetBlockError || undefined}>
                <Input value={cidr} onChange={({ detail }) => setCidr(detail.value)} ariaLabel="IPv4 CIDR block" />
              </FormField>
              <FormField label="Tenancy">
                <Select
                  selectedOption={optionFor(optionsOf(['default', 'dedicated']), tenancy)}
                  options={optionsOf(['default', 'dedicated'])}
                  onChange={({ detail }) => setTenancy(detail.selectedOption?.value || 'default')}
                  ariaLabel="Tenancy"
                />
              </FormField>
            </ColumnLayout>
            <Checkbox checked={dnsSupport} onChange={({ detail }) => setDnsSupport(detail.checked)}>
              Enable DNS resolution
            </Checkbox>
            <Checkbox checked={dnsHostnames} onChange={({ detail }) => setDnsHostnames(detail.checked)}>
              Enable DNS hostnames
            </Checkbox>
          </SpaceBetween>
        </Container>
        {mode === 'vpc-and-more' && (
          <Container header={<Header variant="h2">Additional VPC configuration</Header>}>
            <SpaceBetween size="m">
              <ColumnLayout columns={3}>
                <FormField label="Availability Zones">
                  <Select
                    selectedOption={optionFor(optionsOf(['1', '2', '3']), zoneCount)}
                    options={optionsOf(['1', '2', '3'])}
                    onChange={({ detail }) => setZoneCount(detail.selectedOption?.value || '2')}
                    ariaLabel="Availability Zones"
                  />
                </FormField>
                <FormField label="Number of public subnets">
                  <Select
                    selectedOption={optionFor(optionsOf(['0', '1', '2']), publicCount)}
                    options={optionsOf(['0', '1', '2'])}
                    onChange={({ detail }) => setPublicCount(detail.selectedOption?.value || '0')}
                    ariaLabel="Number of public subnets"
                  />
                </FormField>
                <FormField label="Number of private subnets">
                  <Select
                    selectedOption={optionFor(optionsOf(['0', '1', '2']), privateCount)}
                    options={optionsOf(['0', '1', '2'])}
                    onChange={({ detail }) => setPrivateCount(detail.selectedOption?.value || '0')}
                    ariaLabel="Number of private subnets"
                  />
                </FormField>
              </ColumnLayout>
              <FormField label="NAT gateways" errorText={natProblem || undefined}>
                <Select
                  selectedOption={optionFor([
                    { label: 'None', value: 'none' },
                    { label: 'In 1 AZ', value: 'single' },
                    { label: '1 per AZ', value: 'per-az' },
                  ], nat)}
                  options={[
                    { label: 'None', value: 'none' },
                    { label: 'In 1 AZ', value: 'single' },
                    { label: '1 per AZ', value: 'per-az' },
                  ]}
                  onChange={({ detail }) => setNat(detail.selectedOption?.value || 'none')}
                  ariaLabel="NAT gateways"
                />
              </FormField>
              <Checkbox checked={s3Endpoint} onChange={({ detail }) => setS3Endpoint(detail.checked)}>
                Create a Gateway endpoint for S3 ({`com.amazonaws.${region}.s3`})
              </Checkbox>
            </SpaceBetween>
          </Container>
        )}
        {steps.length > 0 && (
          <Container header={<Header variant="h2">Steps</Header>}>
            <SpaceBetween size="xs">
              {steps.map((step, index) => (
                <StatusIndicator key={`${step.label}-${index}`} type={step.state === 'error' ? 'error' : 'success'}>
                  {step.label}
                </StatusIndicator>
              ))}
            </SpaceBetween>
          </Container>
        )}
      </SpaceBetween>
    </Ec2Page>
  )
}
