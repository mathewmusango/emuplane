// The VPC console: the Create VPC wizard, the subnet detail page, route table editing,
// the delete prechecks that name the attachments, the internet gateway rule, the
// AWS-shaped validation and the visible tag editing.
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { VpcResourceDetail } from '../../web/src/pages/VpcDetail'
import { installFetch, renderAt } from './fixtures'

const VPC = 'vpc-0123456789abcdef0'
const VPC2 = 'vpc-0fedcba9876543210'
const SUBNET = 'subnet-0123456789abcdef0'
const RTB = 'rtb-0123456789abcdef0'
const RTB2 = 'rtb-0fedcba9876543210'
const IGW = 'igw-0123456789abcdef0'
const IGW2 = 'igw-0fedcba9876543210'
const SG = 'sg-0123456789abcdef0'
const SG2 = 'sg-0fedcba9876543210'
const ACL = 'acl-0123456789abcdef0'
const FL = 'fl-0123456789abcdef0'

const wrap = (body) => `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`
const item = (body) => `<item>${body}</item>`
const list = (name, entries) => `<${name}>${entries.map(item).join('')}</${name}>`
const tagSet = (pairs) =>
  `<tagSet>${pairs.map(([key, value]) => item(`<key>${key}</key><value>${value}</value>`)).join('')}</tagSet>`

const vpcXml = (id = VPC, cidr = '10.0.0.0/16', name = 'ops-vpc') =>
  `<vpcId>${id}</vpcId><state>available</state><cidrBlock>${cidr}</cidrBlock><isDefault>false</isDefault><dhcpOptionsId>dopt-1</dhcpOptionsId><instanceTenancy>default</instanceTenancy><ownerId>111111111111</ownerId>${tagSet([['Name', name]])}`

const subnetXml = (id = SUBNET, vpcId = VPC, name = 'ops-subnet') =>
  `<subnetId>${id}</subnetId><state>available</state><vpcId>${vpcId}</vpcId><cidrBlock>10.0.1.0/24</cidrBlock><availableIpAddressCount>251</availableIpAddressCount><availabilityZone>us-east-1a</availabilityZone><availabilityZoneId>use1-az1</availabilityZoneId><defaultForAz>false</defaultForAz><mapPublicIpOnLaunch>true</mapPublicIpOnLaunch><ownerId>111111111111</ownerId><enableDns64>false</enableDns64><privateDnsNameOptionsOnLaunch><hostnameType>ip-name</hostnameType></privateDnsNameOptionsOnLaunch>${tagSet([['Name', name]])}`

const routeTableXml = ({ id = RTB, vpcId = VPC, subnetId = SUBNET, main = 'false', origin = 'CreateRoute' } = {}) =>
  `<routeTableId>${id}</routeTableId><vpcId>${vpcId}</vpcId><ownerId>111111111111</ownerId>${list('routeSet', [
    `<destinationCidrBlock>10.0.0.0/16</destinationCidrBlock><gatewayId>local</gatewayId><state>active</state><origin>CreateRouteTable</origin>`,
    `<destinationCidrBlock>172.16.0.0/16</destinationCidrBlock><gatewayId>${IGW}</gatewayId><state>active</state><origin>${origin}</origin>`,
  ])}${list('associationSet', [
    `<routeTableAssociationId>rtbassoc-1</routeTableAssociationId><routeTableId>${id}</routeTableId><main>${main}</main>${subnetId ? `<subnetId>${subnetId}</subnetId>` : ''}<associationState><state>associated</state></associationState>`,
  ])}${list('propagatingVgwSet', [])}${tagSet([['Name', 'ops-rtb']])}`

const igwXml = (id = IGW, vpcId = VPC) =>
  `<internetGatewayId>${id}</internetGatewayId><ownerId>111111111111</ownerId>${vpcId ? list('attachmentSet', [`<vpcId>${vpcId}</vpcId><state>available</state>`]) : list('attachmentSet', [])}${tagSet([['Name', 'ops-igw']])}`

const sgXml = ({ id = SG, name = 'web', description = 'Web traffic', vpcId = VPC } = {}) =>
  `<groupId>${id}</groupId><groupName>${name}</groupName><groupDescription>${description}</groupDescription><vpcId>${vpcId}</vpcId><ownerId>111111111111</ownerId>${list('ipPermissions', [])}${list('ipPermissionsEgress', [`<ipProtocol>-1</ipProtocol>${list('ipRanges', ['<cidrIp>0.0.0.0/0</cidrIp>'])}<ipv6Ranges/><prefixListIds/><groups/>`])}${tagSet([['Name', name]])}`

const aclXml = (id = ACL, isDefault = 'false') =>
  `<networkAclId>${id}</networkAclId><vpcId>${VPC}</vpcId><default>${isDefault}</default><ownerId>111111111111</ownerId>${list('entrySet', [])}${list('associationSet', [`<networkAclAssociationId>aclassoc-1</networkAclAssociationId><networkAclId>${id}</networkAclId><subnetId>${SUBNET}</subnetId>`])}${tagSet([['Name', 'ops-acl']])}`

const flowLogXml = () =>
  `<flowLogId>${FL}</flowLogId><resourceId>${VPC}</resourceId><resourceType>VPC</resourceType><trafficType>ALL</trafficType><logDestinationType>cloud-watch-logs</logDestinationType><logDestination>arn:aws:logs:us-east-1:111111111111:log-group:/aws/vpc</logDestination><logGroupName>/aws/vpc</logGroupName><flowLogStatus>ACTIVE</flowLogStatus><creationTime>2026-01-01T00:00:00Z</creationTime>${tagSet([['Name', 'ops-flow']])}`

const DEFAULT_BODIES = {
  'describe-vpcs': list('vpcSet', [vpcXml()]),
  'describe-subnets': list('subnetSet', [subnetXml()]),
  'describe-route-tables': list('routeTableSet', [routeTableXml()]),
  'describe-internet-gateways': list('internetGatewaySet', [igwXml()]),
  'describe-egress-only-internet-gateways': list('egressOnlyInternetGatewaySet', []),
  'describe-nat-gateways': list('natGatewaySet', []),
  'describe-vpc-endpoints': list('vpcEndpointSet', []),
  'describe-vpc-peering-connections': list('vpcPeeringConnectionSet', []),
  'describe-network-interfaces': list('networkInterfaceSet', []),
  'describe-network-acls': list('networkAclSet', [aclXml()]),
  'describe-security-groups': list('securityGroupInfo', [sgXml()]),
  'describe-vpn-gateways': list('vpnGatewaySet', []),
  'describe-flow-logs': list('flowLogSet', [flowLogXml()]),
  'describe-availability-zones': list('availabilityZoneInfo', ['<zoneName>us-east-1a</zoneName><zoneId>use1-az1</zoneId><zoneState>available</zoneState><regionName>us-east-1</regionName>']),
  'describe-addresses': list('addressesSet', []),
  'describe-instances': list('reservationSet', []),
}

const CREATED = wrap(
  '<vpcId>vpc-new</vpcId><subnetId>subnet-new</subnetId><routeTableId>rtb-new</routeTableId>' +
    '<internetGatewayId>igw-new</internetGatewayId><groupId>sg-new</groupId><networkAclId>acl-new</networkAclId>' +
    '<natGatewayId>nat-new</natGatewayId><allocationId>eipalloc-new</allocationId><vpcEndpointId>vpce-new</vpcEndpointId>',
)

function setup(overrides = {}) {
  const posts = []
  installFetch({
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      const custom = overrides[sent.operation]
      if (custom) return custom(sent, posts)
      if (sent.operation in DEFAULT_BODIES) {
        return { ok: true, status: 200, body: wrap(DEFAULT_BODIES[sent.operation]) }
      }
      return { ok: true, status: 200, body: CREATED }
    },
  })
  return posts
}

const heading = (name) => screen.findByRole('heading', { name }, { timeout: 30000 })
const findText = (text, options) => screen.findByText(text, options, { timeout: 30000 })
const findAllText = (text, options) => screen.findAllByText(text, options, { timeout: 30000 })
const modal = () => screen.findByRole('dialog', {}, { timeout: 30000 })
const rowOf = (text) => screen.getAllByText(text)[0].closest('tr')
const chooseRow = (text) => fireEvent.click(within(rowOf(text)).getByRole('checkbox'))
const lastButton = (dialog) => within(dialog).getAllByRole('button').slice(-1)[0]

async function submitModal() {
  const dialog = await modal()
  const confirmation = within(dialog).queryByLabelText('Confirmation')
  if (confirmation) fireEvent.change(confirmation, { target: { value: 'delete' } })
  fireEvent.click(lastButton(dialog))
}

describe('the VPC console', () => {
  it('creates a VPC and more from the wizard and validates the CIDR', async () => {
    const posts = setup({
      'create-vpc': () => ({ ok: true, status: 200, body: wrap('<vpc><vpcId>vpc-new</vpcId></vpc>') }),
      'create-internet-gateway': () => ({ ok: true, status: 200, body: wrap('<internetGateway><internetGatewayId>igw-new</internetGatewayId></internetGateway>') }),
      'create-subnet': () => ({ ok: true, status: 200, body: wrap('<subnet><subnetId>subnet-new</subnetId></subnet>') }),
      'create-route-table': () => ({ ok: true, status: 200, body: wrap('<routeTable><routeTableId>rtb-new</routeTableId></routeTable>') }),
    })
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/create?region=us-east-1'])
    expect(await heading('Create VPC')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('IPv4 CIDR block'), { target: { value: '10.60.0.0/33' } })
    expect(screen.getByText('Enter a canonical IPv4 CIDR block, such as 10.0.0.0/16.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create VPC' }).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('IPv4 CIDR block'), { target: { value: '10.60.0.0/16' } })
    fireEvent.change(screen.getByLabelText('Name tag'), { target: { value: 'ops-wizard' } })
    await user.click(screen.getByRole('button', { name: 'Create VPC' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-vpc')).toBe(true))
    await waitFor(() => expect(posts.filter((post) => post.operation === 'create-subnet').length).toBe(4))
    expect(posts.some((post) => post.operation === 'attach-internet-gateway')).toBe(true)
    expect(posts.some((post) => post.operation === 'create-route-table')).toBe(true)
    expect(posts.some((post) => post.operation === 'create-route')).toBe(true)
    expect(posts.some((post) => post.operation === 'associate-route-table')).toBe(true)
  })

  it('links a subnet to its detail page and renames it there', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/subnets?region=us-east-1'])
    expect(await findText('ops-subnet')).toBeTruthy()
    await user.click(within(rowOf(SUBNET)).getByRole('button', { name: 'ops-subnet' }))
    expect(await heading(/ops-subnet \(subnet-0123456789abcdef0\)/)).toBeTruthy()
    expect(screen.getAllByText('ops-rtb').length).toBeGreaterThan(0)
    expect(screen.getAllByText('ops-acl').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Edit name' }))
    const dialog = await modal()
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'renamed-subnet' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-tags')).toBe(true))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-tags')).toBe(true))
  })

  it('edits a route table with one target field, shows propagated routes and edits associations', async () => {
    const posts = setup({
      'describe-route-tables': () =>
        ({
          ok: true,
          status: 200,
          body: wrap(
            list('routeTableSet', [
              routeTableXml({ origin: 'EnableVgwRoutePropagation' }),
              routeTableXml({ id: RTB2, subnetId: 'subnet-other' }),
            ]),
          ),
        }),
    })
    renderAt(<App />, [`/vpc/route-tables/${RTB}?region=us-east-1`])
    expect(await findText(/ops-rtb \(rtb-0123456789abcdef0\)/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Add route' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Associate subnet' })).toBeNull()
    expect(within(rowOf('172.16.0.0/16')).getByText('Yes')).toBeTruthy()

    fireEvent.click(within(rowOf('172.16.0.0/16')).getByRole('button', { name: 'Edit' }))
    const dialog = await modal()
    expect(within(dialog).getByLabelText('Target ID')).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('Target ID'), { target: { value: IGW } })
    fireEvent.click(lastButton(dialog))
    await waitFor(() => expect(posts.some((post) => post.operation === 'replace-route')).toBe(true))

    fireEvent.click(screen.getByRole('button', { name: 'Edit subnet associations' }))
    const associations = await modal()
    expect(within(associations).getByRole('button', { name: 'Save' })).toBeTruthy()
    fireEvent.click(within(associations).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('blocks deletes with the attachments named and deletes a clean VPC', async () => {
    let posts = setup({
      'describe-network-interfaces': () => ({ ok: true, status: 200, body: wrap(list('networkInterfaceSet', ['<networkInterfaceId>eni-1</networkInterfaceId><subnetId>' + SUBNET + '</subnetId><vpcId>' + VPC + '</vpcId>'])) }),
    })
    let view = renderAt(<App />, ['/vpc/vpcs?region=us-east-1'])
    expect(await findText(VPC)).toBeTruthy()
    chooseRow(VPC)
    fireEvent.click(screen.getByRole('button', { name: 'Delete VPC' }))
    await submitModal()
    expect(await findText(/Cannot delete:/)).toBeTruthy()
    expect(screen.getByText(/subnets: subnet-0123456789abcdef0 \(ops-subnet\)/)).toBeTruthy()
    expect(screen.getByText(/internet gateways: igw-0123456789abcdef0 \(ops-igw\)/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-vpc')).toBe(false)
    view.unmount()

    posts = setup({
      'describe-vpcs': () => ({ ok: true, status: 200, body: wrap(list('vpcSet', [vpcXml()])) }),
      'describe-subnets': () => ({ ok: true, status: 200, body: wrap(list('subnetSet', [])) }),
      'describe-security-groups': () => ({ ok: true, status: 200, body: wrap(list('securityGroupInfo', [])) }),
      'describe-internet-gateways': () => ({ ok: true, status: 200, body: wrap(list('internetGatewaySet', [])) }),
    })
    view = renderAt(<App />, ['/vpc/vpcs?region=us-east-1'])
    expect(await findText(VPC)).toBeTruthy()
    chooseRow(VPC)
    fireEvent.click(screen.getByRole('button', { name: 'Delete VPC' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-vpc')).toBe(true))
    view.unmount()
  })

  it('keeps one internet gateway per VPC and attaches a new one', async () => {
    let posts = setup({
      'describe-internet-gateways': () => ({ ok: true, status: 200, body: wrap(list('internetGatewaySet', [igwXml(IGW, VPC), igwXml(IGW2, '')])) }),
    })
    let view = renderAt(<App />, ['/vpc/internet-gateways?region=us-east-1'])
    expect(await findText(IGW2)).toBeTruthy()
    chooseRow(IGW2)
    fireEvent.click(screen.getByRole('button', { name: 'Attach to VPC' }))
    await submitModal()
    expect(await findText(/already has igw-0123456789abcdef0 attached/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'attach-internet-gateway')).toBe(false)
    view.unmount()

    posts = setup({
      'describe-internet-gateways': () => ({ ok: true, status: 200, body: wrap(list('internetGatewaySet', [igwXml(IGW, VPC)])) }),
      'create-internet-gateway': () => ({ ok: true, status: 200, body: wrap('<internetGateway><internetGatewayId>igw-new</internetGatewayId></internetGateway>') }),
    })
    view = renderAt(<App />, ['/vpc/internet-gateways?region=us-east-1'])
    expect(await findText(IGW)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Create internet gateway' }))
    const dialog = await modal()
    const user = userEvent.setup()
    const trigger = within(dialog).getAllByRole('button').find((button) => (button.textContent || '').includes('Choose an option'))
    await user.click(trigger)
    await user.click(await screen.findByRole('option', { name: /ops-vpc/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create internet gateway' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'attach-internet-gateway')).toBe(true))
    view.unmount()
  })

  it('accepts an optional description, lists a created group and blocks deleting a referenced one', async () => {
    const groups = [sgXml()]
    const posts = setup({
      'describe-security-groups': () => ({ ok: true, status: 200, body: wrap(list('securityGroupInfo', groups)) }),
      'describe-network-interfaces': () => ({
        ok: true,
        status: 200,
        body: wrap(list('networkInterfaceSet', [`<networkInterfaceId>eni-1</networkInterfaceId><vpcId>${VPC}</vpcId><groupSet><item><groupId>${SG}</groupId><groupName>web</groupName></item></groupSet>`])),
      }),
      'create-security-group': () => {
        groups.push(sgXml({ id: SG2, name: 'new-group', description: 'new-group' }))
        return { ok: true, status: 200, body: wrap('<groupId>sg-new</groupId>') }
      },
    })
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/security-groups?region=us-east-1'])
    expect(await findText('web')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create security group' }))
    const dialog = await modal()
    fireEvent.change(within(dialog).getByLabelText('Security group name'), { target: { value: 'new-group' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create security group' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-security-group')).toBe(true))
    expect((await findAllText('new-group')).length).toBeGreaterThan(0)

    fireEvent.click(within(rowOf('web')).getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete security groups' }))
    expect(await findText(/network interfaces: eni-1/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-security-group')).toBe(false)
  })

  it('validates an IP and a CIDR where the console can, and edits tags on a resource', async () => {
    const posts = setup()
    const user = userEvent.setup()
    let view = renderAt(<App />, ['/vpc/customer-gateways?region=us-east-1'])
    await heading('Customer gateways')
    await user.click(await screen.findByRole('button', { name: 'Create customer gateway' }))
    let dialog = await modal()
    fireEvent.change(within(dialog).getByLabelText('IP address'), { target: { value: '999.1.1.1' } })
    expect(within(dialog).getByText('Enter an IPv4 address, such as 203.0.113.9.')).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Create' }).disabled).toBe(true)
    view.unmount()

    view = renderAt(<App />, [`/vpc/network-acls/${ACL}?region=us-east-1`])
    await heading(/ops-acl/)
    await user.click(await screen.findByRole('button', { name: 'Add entry' }))
    dialog = await modal()
    fireEvent.change(within(dialog).getByLabelText('CIDR block'), { target: { value: 'not-a-cidr' } })
    expect(within(dialog).getByText('Enter a canonical IPv4 CIDR block, such as 10.0.0.0/16.')).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Save' }).disabled).toBe(true)
    view.unmount()

    view = renderAt(<App />, ['/vpc/flow-logs?region=us-east-1'])
    expect(await findText(FL)).toBeTruthy()
    await user.click(within(rowOf(FL)).getByRole('button', { name: 'View details' }))
    dialog = await modal()
    expect(within(dialog).getByText(/not delivered to CloudWatch Logs or S3/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    view.unmount()

    view = renderAt(<App />, ['/vpc/elastic-ips?region=us-east-1'])
    expect(await heading('Elastic IPs')).toBeTruthy()
    expect(screen.getByText(/not routed or reachable outside the lab/)).toBeTruthy()
    view.unmount()

    view = renderAt(<App />, ['/vpc/subnets?region=us-east-1'])
    expect(await findText('ops-subnet')).toBeTruthy()
    chooseRow(SUBNET)
    await user.click(screen.getByRole('button', { name: 'Edit tags' }))
    dialog = await modal()
    fireEvent.change(within(dialog).getByLabelText('Tag key 1'), { target: { value: 'env' } })
    fireEvent.change(within(dialog).getByLabelText('Tag value 1'), { target: { value: 'dev' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add tags' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-tags')).toBe(true))
    view.unmount()
  })

  it('opens a detail page from the first column of every VPC resource list', async () => {
    const wrapList = (name, entries) => wrap(list(name, entries))
    setup({
      'describe-egress-only-internet-gateways': () =>
        ({ ok: true, status: 200, body: wrapList('egressOnlyInternetGatewaySet', [`<egressOnlyInternetGatewayId>eigw-1</egressOnlyInternetGatewayId>${list('attachmentSet', [`<vpcId>${VPC}</vpcId><state>attached</state>`])}${tagSet([['Name', 'ops-eigw']])}`]) }),
      'describe-nat-gateways': () =>
        ({ ok: true, status: 200, body: wrapList('natGatewaySet', [`<natGatewayId>nat-1</natGatewayId><subnetId>${SUBNET}</subnetId><vpcId>${VPC}</vpcId><state>available</state><connectivityType>public</connectivityType><createTime>2026-01-01T00:00:00Z</createTime>${list('natGatewayAddressSet', ['<allocationId>eipalloc-1</allocationId><networkInterfaceId>eni-1</networkInterfaceId><privateIp>10.0.1.20</privateIp><publicIp>203.0.113.20</publicIp><isPrimary>true</isPrimary><status>available</status>'])}`]) }),
      'describe-dhcp-options': () =>
        ({ ok: true, status: 200, body: wrapList('dhcpOptionsSet', [`<dhcpOptionsId>dopt-1</dhcpOptionsId><ownerId>111111111111</ownerId>${list('dhcpConfigurationSet', ['<key>domain-name</key><valueSet><item><value>ec2.internal</value></item></valueSet>'])}${tagSet([['Name', 'ops-dopt']])}`]) }),
      'describe-addresses': () =>
        ({ ok: true, status: 200, body: wrapList('addressesSet', [`<allocationId>eipalloc-1</allocationId><publicIp>203.0.113.50</publicIp><domain>vpc</domain><publicIpv4Pool>amazon</publicIpv4Pool><networkBorderGroup>us-east-1</networkBorderGroup>${tagSet([['Name', 'web-ip']])}`]) }),
      'describe-vpc-peering-connections': () =>
        ({ ok: true, status: 200, body: wrapList('vpcPeeringConnectionSet', [`<vpcPeeringConnectionId>pcx-1</vpcPeeringConnectionId><requesterVpcInfo><vpcId>${VPC}</vpcId><ownerId>111111111111</ownerId><region>us-east-1</region></requesterVpcInfo><accepterVpcInfo><vpcId>${VPC2}</vpcId><ownerId>111111111111</ownerId><region>us-east-1</region></accepterVpcInfo><status><code>active</code><message>Active</message></status>${tagSet([['Name', 'ops-pcx']])}`]) }),
      'describe-vpc-endpoints': () =>
        ({ ok: true, status: 200, body: wrapList('vpcEndpointSet', [`<vpcEndpointId>vpce-1</vpcEndpointId><vpcEndpointType>Gateway</vpcEndpointType><vpcId>${VPC}</vpcId><serviceName>com.amazonaws.us-east-1.s3</serviceName><state>available</state><ownerId>111111111111</ownerId>${list('routeTableIdSet', [RTB])}${tagSet([['Name', 'ops-vpce']])}`]) }),
      'describe-managed-prefix-lists': () =>
        ({ ok: true, status: 200, body: wrapList('prefixListSet', [`<prefixListId>pl-1</prefixListId><prefixListName>ops-pl</prefixListName><state>available</state><addressFamily>IPv4</addressFamily><maxEntries>10</maxEntries><version>1</version><prefixListArn>arn:aws:ec2:us-east-1:111111111111:prefix-list/pl-1</prefixListArn><ownerId>111111111111</ownerId>${tagSet([['Name', 'ops-pl']])}`]) }),
      'describe-prefix-lists': () => ({ ok: true, status: 200, body: wrapList('prefixListSet', []) }),
      'get-managed-prefix-list-entries': () =>
        ({ ok: true, status: 200, body: wrap('<entrySet><item><cidr>10.50.0.0/16</cidr><description>web</description></item></entrySet>') }),
      'describe-vpn-gateways': () =>
        ({ ok: true, status: 200, body: wrapList('vpnGatewaySet', [`<vpnGatewayId>vgw-1</vpnGatewayId><state>attached</state><type>ipsec.1</type><availabilityZone>us-east-1a</availabilityZone><amazonSideAsn>64512</amazonSideAsn>${list('attachments', [`<vpcId>${VPC}</vpcId><state>attached</state>`])}${tagSet([['Name', 'ops-vgw']])}`]) }),
      'describe-customer-gateways': () =>
        ({ ok: true, status: 200, body: wrapList('customerGatewaySet', [`<customerGatewayId>cgw-1</customerGatewayId><bgpAsn>65000</bgpAsn><ipAddress>203.0.113.9</ipAddress><type>ipsec.1</type><state>available</state>${tagSet([['Name', 'ops-cgw']])}`]) }),
    })
    const user = userEvent.setup()
    for (const [path, firstValue, expected] of [
      ['/vpc/internet-gateways?region=us-east-1', 'ops-igw', /ops-igw \(igw-0123456789abcdef0\)/],
      ['/vpc/elastic-ips?region=us-east-1', '203.0.113.50', /203\.0\.113\.50 \(eipalloc-1\)/],
    ]) {
      const view = renderAt(<App />, [path])
      const link = await screen.findByRole('button', { name: firstValue }, { timeout: 30000 })
      await user.click(link)
      expect(await heading(expected)).toBeTruthy()
      view.unmount()
    }
    for (const [kind, id, expected] of [
      ['egress-only-internet-gateways', 'eigw-1', /ops-eigw \(eigw-1\)/],
      ['nat-gateways', 'nat-1', 'nat-1'],
      ['dhcp-options', 'dopt-1', /ops-dopt \(dopt-1\)/],
      ['peering-connections', 'pcx-1', /ops-pcx \(pcx-1\)/],
      ['endpoints', 'vpce-1', /ops-vpce \(vpce-1\)/],
      ['prefix-lists', 'pl-1', /ops-pl \(pl-1\)/],
      ['vpn-gateways', 'vgw-1', /ops-vgw \(vgw-1\)/],
      ['customer-gateways', 'cgw-1', /ops-cgw \(cgw-1\)/],
    ]) {
      const view = renderAt(<VpcResourceDetail kind={kind} id={id} />, [`/vpc/${kind}/${id}?region=us-east-1`])
      expect(await heading(expected)).toBeTruthy()
      view.unmount()
    }
  })
})
