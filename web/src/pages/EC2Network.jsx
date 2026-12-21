// Amazon EC2 networking pages: VPCs, subnets, route tables, gateways, ACLs,
// peering, DHCP options, endpoints, prefix lists, transit gateways and Verified Access.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Link from '@cloudscape-design/components/link'
import Modal from '@cloudscape-design/components/modal'
import Multiselect from '@cloudscape-design/components/multiselect'
import Select from '@cloudscape-design/components/select'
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
  parsePrefixListEntries,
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
import {
  ConfirmModal,
  CreateModal,
  Ec2Page,
  TagsActionButton,
  TagsEditor,
  TagsPanel,
  vpcBreadcrumbs,
  cidr4Error,
  ec2Call,
  firstOf,
  ipv4Error,
  optionFor,
  optionsOf,
  stamp,
  text,
  useFlash,
  useResource,
} from './ec2Shared'
import { blockedDelete } from './vpcDelete'

const stateType = (state) => {
  const value = String(state || '').toLowerCase()
  if (['available', 'associated', 'active', 'attached', 'in-use', 'passed', 'ok', 'enabled', 'complete', 'associated', 'issued'].includes(value)) return 'success'
  if (['pending', 'pending-acceptance', 'stopping', 'modifying', 'updating', 'in-progress', 'detaching', 'deleting'].includes(value)) return 'in-progress'
  if (['deleted', 'failed', 'error', 'terminated', 'blackhole', 'disabled', 'revoked'].includes(value)) return 'error'
  if (['warning', 'impaired', 'insufficient-data'].includes(value)) return 'warning'
  return 'info'
}

const cap = (value) => String(value || '').replace(/^./, (char) => char.toUpperCase())


// ---------------------------------------------------------------------------
// VPCs
// ---------------------------------------------------------------------------

export function EC2Vpcs() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-vpcs', parseVpcs)
  const [modal, setModal] = useState('')
  return (
    <Ec2Page
      activeHref="/vpc/vpcs"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Your VPCs', href: `/vpc/vpcs?region=${region}` })}
      title="Your VPCs"
      description={`VPCs in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read VPCs"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete VPC</Button>
          <Button variant="primary" onClick={() => navigate(`/vpc/create?region=${region}`)}>Create VPC</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-vpcs"
        items={rows}
        paginated
        itemNoun="VPCs"
        filterPlaceholder="Filter VPCs"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Name',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/vpcs/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.name || item.id}
              </Link>
            ),
          },
          { id: 'id', header: 'VPC ID', cell: (item) => item.id },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'cidr', header: 'IPv4 CIDR', cell: (item) => item.cidr },
          { id: 'default', header: 'Default VPC', cell: (item) => (item.isDefault ? 'Yes' : 'No') },
          { id: 'tenancy', header: 'Tenancy', cell: (item) => text(item.tenancy) },
        ]}
        header={<Header counter={`(${rows.length})`}>VPCs</Header>}
        empty={<Box textAlign="center">No VPCs in this Region.</Box>}
      />
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete VPC"
          confirmLabel="Delete VPC"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'vpc', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-vpc', { VpcId: item.id }, 'delete the VPC')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected VPC(s)? A VPC with subnets, gateways or other dependencies is refused.
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2VpcDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [vpc, setVpc] = useState(null)
  const [attributes, setAttributes] = useState({ dnsSupport: '', dnsHostnames: '' })
  const [subnets, setSubnets] = useState([])
  const [routeTables, setRouteTables] = useState([])
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [dnsForm, setDnsForm] = useState({ EnableDnsSupport: true, EnableDnsHostnames: false })
  const [cidr, setCidr] = useState('')

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const [vpcAnswer, supportAnswer, hostnamesAnswer, subnetAnswer, tableAnswer, groupAnswer] = await Promise.all([
        ec2Call(account, region, 'describe-vpcs', { VpcIds: id }),
        ec2Call(account, region, 'describe-vpc-attribute', { VpcId: id, Attribute: 'enableDnsSupport' }),
        ec2Call(account, region, 'describe-vpc-attribute', { VpcId: id, Attribute: 'enableDnsHostnames' }),
        ec2Call(account, region, 'describe-subnets', { Filters: JSON.stringify([{ Name: 'vpc-id', Values: [id] }]) }),
        ec2Call(account, region, 'describe-route-tables', { Filters: JSON.stringify([{ Name: 'vpc-id', Values: [id] }]) }),
        ec2Call(account, region, 'describe-security-groups', { Filters: JSON.stringify([{ Name: 'vpc-id', Values: [id] }]) }),
      ])
      if (!vpcAnswer.ok) {
        setError(vpcAnswer.error)
        setVpc(null)
      } else {
        setVpc(parseVpcs(vpcAnswer.result)[0] || null)
        setError('')
      }
      setAttributes({
        dnsSupport: firstOf(supportAnswer.result?.enableDnsSupport?.value),
        dnsHostnames: firstOf(hostnamesAnswer.result?.enableDnsHostnames?.value),
      })
      setSubnets(subnetAnswer.ok ? parseSubnets(subnetAnswer.result) : [])
      setRouteTables(tableAnswer.ok ? parseRouteTables(tableAnswer.result) : [])
      setGroups(groupAnswer.ok ? parseSecurityGroups(groupAnswer.result) : [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, id])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, what) => {
    setBusy(true)
    try {
      const answer = await ec2Call(account, region, operation, params)
      if (answer.ok) {
        addFlash('success', `${cap(what)}.`)
        setModal('')
        await load()
        return answer
      }
      addFlash('error', `Could not ${what}: ${answer.error}.`)
      return answer
    } finally {
      setBusy(false)
    }
  }

  const associations = vpc?.associations || []

  return (
    <Ec2Page
      activeHref="/vpc/vpcs"
      breadcrumbs={vpcBreadcrumbs(
        region,
        { text: 'Your VPCs', href: `/vpc/vpcs?region=${region}` },
        { text: vpc?.name || id, href: `/vpc/vpcs/${encodeURIComponent(id)}?region=${region}` },
      )}
      title={vpc ? `${vpc.name ? `${vpc.name} (${vpc.id})` : vpc.id}` : id}
      description="VPC details, CIDR blocks, DNS attributes, subnets and tags."
      flash={flash}
      error={error}
      errorHeader="Could not read the VPC"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            onClick={() => {
              setDnsForm({
                EnableDnsSupport: attributes.dnsSupport !== 'false',
                EnableDnsHostnames: attributes.dnsHostnames === 'true',
              })
              setModal('dns')
            }}
          >
            Edit DNS settings
          </Button>
          <Button
            onClick={() => {
              setCidr('')
              setModal('cidr')
            }}
          >
            Associate CIDR block
          </Button>
        </SpaceBetween>
      }
    >
      {vpc ? (
        <Tabs
          tabs={[
            {
              id: 'details',
              label: 'Details',
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">VPC details</Header>}>
                    <ColumnLayout columns={3} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">VPC ID</Box>
                        <CopyToClipboard copyButtonAriaLabel="Copy VPC ID" textToCopy={vpc.id} />
                      </div>
                      <div>
                        <Box variant="awsui-key-label">State</Box>
                        <StatusIndicator type={stateType(vpc.state)}>{text(vpc.state)}</StatusIndicator>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">IPv4 CIDR</Box>
                        <Box>{vpc.cidr}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Default VPC</Box>
                        <Box>{vpc.isDefault ? 'Yes' : 'No'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Tenancy</Box>
                        <Box>{text(vpc.tenancy)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">DHCP options set</Box>
                        <Box>{text(vpc.dhcpOptionsId)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">DNS resolution</Box>
                        <Box>{attributes.dnsSupport === 'true' ? 'Enabled' : 'Disabled'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">DNS hostnames</Box>
                        <Box>{attributes.dnsHostnames === 'true' ? 'Enabled' : 'Disabled'}</Box>
                      </div>
                    </ColumnLayout>
                  </Container>
                  <Container header={<Header variant="h2">Tags</Header>}>
                    <TagsPanel account={account} region={region} resourceId={vpc.id} tags={vpc.tags} reload={load} addFlash={addFlash} />
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: 'cidr',
              label: 'CIDR blocks',
              content: (
                <ConsoleTable
                  tableId="ec2-vpc-cidr-blocks"
                  items={associations}
                  itemNoun="CIDR blocks"
                  trackBy={(item) => item.id}
                  columnDefinitions={[
                    { id: 'cidr', header: 'CIDR block', cell: (item) => item.cidr },
                    { id: 'id', header: 'Association ID', cell: (item) => item.id },
                    { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
                    {
                      id: 'actions',
                      header: '',
                      cell: (item) => (
                        <Button
                          variant="inline-link"
                          disabled={busy || item.state !== 'associated'}
                          onClick={() => act('disassociate-vpc-cidr-block', { AssociationId: item.id }, 'disassociate the CIDR block')}
                        >
                          Disassociate
                        </Button>
                      ),
                    },
                  ]}
                  header={<Header counter={`(${associations.length})`}>CIDR blocks</Header>}
                  empty={<Box textAlign="center">No CIDR blocks associated.</Box>}
                />
              ),
            },
            {
              id: 'subnets',
              label: 'Subnets',
              content: (
                <ConsoleTable
                  tableId="ec2-vpc-subnets"
                  items={subnets}
                  itemNoun="subnets"
                  trackBy={(item) => item.id}
                  columnDefinitions={[
                    {
            id: 'name',
            header: 'Name',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/subnets/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.name || item.id}
              </Link>
            ),
          },
                    { id: 'id', header: 'Subnet ID', cell: (item) => item.id },
                    { id: 'cidr', header: 'IPv4 CIDR', cell: (item) => item.cidr },
                    { id: 'az', header: 'Availability Zone', cell: (item) => item.az },
                    { id: 'state', header: 'State', cell: (item) => item.state },
                    { id: 'available', header: 'Available IPv4', cell: (item) => item.available },
                  ]}
                  header={<Header counter={`(${subnets.length})`}>Subnets</Header>}
                  empty={<Box textAlign="center">No subnets in this VPC.</Box>}
                />
              ),
            },
            {
              id: 'routes',
              label: 'Route tables',
              content: (
                <ConsoleTable
                  tableId="ec2-vpc-route-tables"
                  items={routeTables}
                  itemNoun="route tables"
                  trackBy={(item) => item.id}
                  columnDefinitions={[
                    {
                      id: 'name',
                      header: 'Name',
                      cell: (item) => (
                        <Link onFollow={() => navigate(`/vpc/route-tables/${encodeURIComponent(item.id)}?region=${region}`)}>
                          {item.name || item.id}
                        </Link>
                      ),
                    },
                    { id: 'id', header: 'Route table ID', cell: (item) => item.id },
                    { id: 'routes', header: 'Routes', cell: (item) => item.routes.length },
                    { id: 'assoc', header: 'Associations', cell: (item) => item.associations.length },
                  ]}
                  header={<Header counter={`(${routeTables.length})`}>Route tables</Header>}
                  empty={<Box textAlign="center">No route tables in this VPC.</Box>}
                />
              ),
            },
            {
              id: 'security-groups',
              label: 'Security groups',
              content: (
                <ConsoleTable
                  tableId="ec2-vpc-security-groups"
                  items={groups}
                  itemNoun="security groups"
                  trackBy={(item) => item.id}
                  columnDefinitions={[
                    {
                      id: 'name',
                      header: 'Group name',
                      cell: (item) => (
                        <Link onFollow={() => navigate(`/vpc/security-groups/${encodeURIComponent(item.id)}?region=${region}`)}>
                          {item.groupName}
                        </Link>
                      ),
                    },
                    { id: 'id', header: 'Security group ID', cell: (item) => item.id },
                    { id: 'description', header: 'Description', cell: (item) => text(item.description) },
                  ]}
                  header={<Header counter={`(${groups.length})`}>Security groups</Header>}
                  empty={<Box textAlign="center">No security groups in this VPC.</Box>}
                />
              ),
            },
          ]}
        />
      ) : (
        <Box>{loading ? 'Reading VPC…' : 'The VPC could not be read.'}</Box>
      )}

      {modal === 'dns' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header="Edit DNS settings"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    act(
                      'modify-vpc-attribute',
                      {
                        VpcId: id,
                        EnableDnsSupport: dnsForm.EnableDnsSupport ? 'true' : 'false',
                        EnableDnsHostnames: dnsForm.EnableDnsHostnames ? 'true' : 'false',
                      },
                      'update the DNS attributes',
                    )
                  }
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Checkbox
              checked={dnsForm.EnableDnsSupport}
              onChange={({ detail }) => setDnsForm((current) => ({ ...current, EnableDnsSupport: detail.checked }))}
            >
              Enable DNS resolution
            </Checkbox>
            <Checkbox
              checked={dnsForm.EnableDnsHostnames}
              onChange={({ detail }) => setDnsForm((current) => ({ ...current, EnableDnsHostnames: detail.checked }))}
            >
              Enable DNS hostnames
            </Checkbox>
          </SpaceBetween>
        </Modal>
      )}

      {modal === 'cidr' && (
        <CreateModal
          header="Associate IPv4 CIDR block"
          submitLabel="Associate"
          busy={busy}
          initial={{ CidrBlock: cidr }}
          fields={[{ name: 'CidrBlock', label: 'IPv4 CIDR block', required: true, placeholder: '10.1.0.0/16' }]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('associate-vpc-cidr-block', { VpcId: id, CidrBlock: values.CidrBlock }, 'associate the CIDR block')}
        />
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Subnets
// ---------------------------------------------------------------------------

export function EC2Subnets() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-subnets', parseSubnets)
  const [vpcs, setVpcs] = useState([])
  const [zones, setZones] = useState([])
  const [modal, setModal] = useState('')
  const [edit, setEdit] = useState(null)

  useEffect(() => {
    if (!account) return
    Promise.all([ec2Call(account, region, 'describe-vpcs'), ec2Call(account, region, 'describe-availability-zones')]).then(([vpcAnswer, zoneAnswer]) => {
      if (vpcAnswer.ok) setVpcs(parseVpcs(vpcAnswer.result))
      if (zoneAnswer.ok) setZones(parseAvailabilityZones(zoneAnswer.result))
    })
  }, [account, region])

  return (
    <Ec2Page
      activeHref="/vpc/subnets"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Subnets', href: `/vpc/subnets?region=${region}` })}
      title="Subnets"
      description={`Subnets in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read subnets"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button
            disabled={selected.length !== 1}
            onClick={() => {
              const subnet = selected[0]
              setEdit({
                SubnetId: subnet.id,
                MapPublicIpOnLaunch: subnet.mapPublicIpOnLaunch,
                EnableDns64: subnet.dns64,
                PrivateDnsHostnameTypeOnLaunch: subnet.hostnameType || 'ip-name',
              })
              setModal('edit')
            }}
          >
            Edit subnet settings
          </Button>
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete subnet</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create subnet</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-subnets"
        items={rows}
        paginated
        itemNoun="subnets"
        filterPlaceholder="Filter subnets"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Name',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/subnets/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.name || item.id}
              </Link>
            ),
          },
          { id: 'id', header: 'Subnet ID', cell: (item) => item.id },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          {
            id: 'vpc',
            header: 'VPC ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/vpcs/${encodeURIComponent(item.vpcId)}?region=${region}`)}>
                {item.vpcId}
              </Link>
            ),
          },
          { id: 'cidr', header: 'IPv4 CIDR', cell: (item) => item.cidr },
          { id: 'az', header: 'Availability Zone', cell: (item) => item.az },
          { id: 'public', header: 'Auto-assign public IPv4', cell: (item) => (item.mapPublicIpOnLaunch ? 'Yes' : 'No') },
          { id: 'available', header: 'Available IPv4', cell: (item) => item.available },
        ]}
        header={<Header counter={`(${rows.length})`}>Subnets</Header>}
        empty={<Box textAlign="center">No subnets in this Region.</Box>}
      />

      {modal === 'create' && (
        <CreateModal
          header="Create subnet"
          submitLabel="Create subnet"
          busy={busy}
          fields={[
            {
              name: 'VpcId',
              label: 'VPC ID',
              type: 'select',
              required: true,
              options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })),
            },
            { name: 'CidrBlock', label: 'IPv4 CIDR block', required: true, placeholder: '10.0.1.0/24', validate: cidr4Error },
            {
              name: 'AvailabilityZone',
              label: 'Availability Zone',
              type: 'select',
              options: zones.map((zone) => ({ label: `${zone.name} (${zone.id})`, value: zone.name })),
            },
            { name: 'Tags', label: 'Tags', type: 'tags', placeholder: 'Name=ops-subnet' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-subnet', values, 'create the subnet')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete subnet"
          confirmLabel="Delete subnet"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'subnet', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-subnet', { SubnetId: item.id }, 'delete the subnet')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected subnet(s)?
        </ConfirmModal>
      )}
      {modal === 'edit' && edit && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={`Edit subnet settings · ${edit.SubnetId}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    act(
                      'modify-subnet-attribute',
                      {
                        SubnetId: edit.SubnetId,
                        MapPublicIpOnLaunch: edit.MapPublicIpOnLaunch ? 'true' : 'false',
                        EnableDns64: edit.EnableDns64 ? 'true' : 'false',
                        PrivateDnsHostnameTypeOnLaunch: edit.PrivateDnsHostnameTypeOnLaunch,
                      },
                      'update the subnet settings',
                    )
                  }
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Checkbox
              checked={edit.MapPublicIpOnLaunch}
              onChange={({ detail }) => setEdit((current) => ({ ...current, MapPublicIpOnLaunch: detail.checked }))}
            >
              Enable auto-assign public IPv4 address
            </Checkbox>
            <Checkbox
              checked={edit.EnableDns64}
              onChange={({ detail }) => setEdit((current) => ({ ...current, EnableDns64: detail.checked }))}
            >
              Enable DNS64
            </Checkbox>
            <FormField label="Private DNS hostname type on launch">
              <Select
                selectedOption={optionFor(optionsOf(['ip-name', 'resource-name']), edit.PrivateDnsHostnameTypeOnLaunch)}
                options={optionsOf(['ip-name', 'resource-name'])}
                onChange={({ detail }) => setEdit((current) => ({ ...current, PrivateDnsHostnameTypeOnLaunch: detail.selectedOption?.value || 'ip-name' }))}
                ariaLabel="Private DNS hostname type on launch"
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
    </Ec2Page>
  )
}

export function EC2SubnetDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [subnet, setSubnet] = useState(null)
  const [routeTable, setRouteTable] = useState(null)
  const [acl, setAcl] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [edit, setEdit] = useState(null)
  const [name, setName] = useState('')

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const [subnetAnswer, tableAnswer, aclAnswer] = await Promise.all([
        ec2Call(account, region, 'describe-subnets', { SubnetIds: id }),
        ec2Call(account, region, 'describe-route-tables'),
        ec2Call(account, region, 'describe-network-acls'),
      ])
      const found = subnetAnswer.ok ? parseSubnets(subnetAnswer.result)[0] || null : null
      if (!subnetAnswer.ok) {
        setError(subnetAnswer.error)
        setSubnet(null)
      } else {
        setSubnet(found)
        setError('')
      }
      const tables = tableAnswer.ok ? parseRouteTables(tableAnswer.result) : []
      setRouteTable(
        tables.find((table) => table.associations.some((assoc) => assoc.subnetId === id)) ||
          tables.find((table) => found && table.vpcId === found.vpcId && table.associations.some((assoc) => assoc.main)) ||
          null,
      )
      const acls = aclAnswer.ok ? parseNetworkAcls(aclAnswer.result) : []
      setAcl(acls.find((entry) => entry.associations.some((assoc) => assoc.subnetId === id)) || null)
      setName((current) => current || found?.name || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, id])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, what) => {
    setBusy(true)
    try {
      const answer = await ec2Call(account, region, operation, params)
      if (answer.ok) {
        addFlash('success', `${cap(what)}.`)
        setModal('')
        await load()
        return answer
      }
      addFlash('error', `Could not ${what}: ${answer.error}.`)
      return answer
    } finally {
      setBusy(false)
    }
  }

  const rename = async () => {
    const previous = (subnet?.tags || []).find((tag) => tag.Key === 'Name')?.Value || ''
    setBusy(true)
    try {
      if (previous && previous !== name.trim()) {
        await ec2Call(account, region, 'delete-tags', { ResourceIds: id, Tags: `Name=${previous}` })
      }
      if (name.trim()) {
        const answer = await ec2Call(account, region, 'create-tags', { ResourceIds: id, Tags: `Name=${name.trim()}` })
        if (!answer.ok) {
          addFlash('error', `Could not rename the subnet: ${answer.error}.`)
          return
        }
      }
      addFlash('success', 'Renamed the subnet.')
      setModal('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Ec2Page
      activeHref="/vpc/subnets"
      breadcrumbs={vpcBreadcrumbs(
        region,
        { text: 'Subnets', href: `/vpc/subnets?region=${region}` },
        { text: subnet?.name || id, href: `/vpc/subnets/${encodeURIComponent(id)}?region=${region}` },
      )}
      title={subnet ? `${subnet.name ? `${subnet.name} (${subnet.id})` : subnet.id}` : id}
      description="Subnet details, route table, network ACL, settings and tags."
      flash={flash}
      error={error}
      errorHeader="Could not read the subnet"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            disabled={!subnet}
            onClick={() => {
              setEdit({
                SubnetId: subnet.id,
                MapPublicIpOnLaunch: subnet.mapPublicIpOnLaunch,
                EnableDns64: subnet.dns64,
                PrivateDnsHostnameTypeOnLaunch: subnet.hostnameType || 'ip-name',
              })
              setModal('edit')
            }}
          >
            Edit subnet settings
          </Button>
          <Button disabled={!subnet} onClick={() => { setName(subnet?.name || ''); setModal('name') }}>Edit name</Button>
          <Button disabled={!subnet} onClick={() => setModal('delete')}>Delete subnet</Button>
        </SpaceBetween>
      }
    >
      {subnet ? (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Details</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              <div><Box variant="awsui-key-label">Subnet ID</Box><CopyToClipboard copyButtonAriaLabel="Copy subnet ID" textToCopy={subnet.id} /></div>
              <div><Box variant="awsui-key-label">Subnet name</Box><Box>{text(subnet.name)}</Box></div>
              <div>
                <Box variant="awsui-key-label">VPC ID</Box>
                <Link onFollow={() => navigate(`/vpc/vpcs/${encodeURIComponent(subnet.vpcId)}?region=${region}`)}>{subnet.vpcId}</Link>
              </div>
              <div><Box variant="awsui-key-label">IPv4 CIDR block</Box><Box>{subnet.cidr}</Box></div>
              <div><Box variant="awsui-key-label">Availability Zone</Box><Box>{subnet.az}</Box></div>
              <div><Box variant="awsui-key-label">Available IPv4 addresses</Box><Box>{subnet.available}</Box></div>
              <div><Box variant="awsui-key-label">State</Box><Box>{text(subnet.state)}</Box></div>
              <div><Box variant="awsui-key-label">Auto-assign public IPv4</Box><Box>{subnet.mapPublicIpOnLaunch ? 'Yes' : 'No'}</Box></div>
              <div><Box variant="awsui-key-label">DNS64</Box><Box>{subnet.dns64 ? 'Enabled' : 'Disabled'}</Box></div>
            </ColumnLayout>
          </Container>
          <Container header={<Header variant="h2">Route table and network ACL</Header>}>
            <ColumnLayout columns={2} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Route table</Box>
                {routeTable ? (
                  <Link onFollow={() => navigate(`/vpc/route-tables/${encodeURIComponent(routeTable.id)}?region=${region}`)}>
                    {routeTable.name || routeTable.id}
                  </Link>
                ) : (
                  <Box>—</Box>
                )}
              </div>
              <div>
                <Box variant="awsui-key-label">Network ACL</Box>
                {acl ? (
                  <Link onFollow={() => navigate(`/vpc/network-acls/${encodeURIComponent(acl.id)}?region=${region}`)}>
                    {acl.name || acl.id}
                  </Link>
                ) : (
                  <Box>—</Box>
                )}
              </div>
            </ColumnLayout>
          </Container>
          <Container header={<Header variant="h2">Tags</Header>}>
            <TagsPanel account={account} region={region} resourceId={subnet.id} tags={subnet.tags || []} reload={load} addFlash={addFlash} />
          </Container>
        </SpaceBetween>
      ) : (
        <Box>{loading ? 'Reading subnet…' : 'The subnet could not be read.'}</Box>
      )}

      {modal === 'name' && subnet && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={`Edit subnet name · ${subnet.id}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={rename}>Save</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Name" description="Stored as the subnet's Name tag.">
            <Input value={name} onChange={({ detail }) => setName(detail.value)} ariaLabel="Subnet name" />
          </FormField>
        </Modal>
      )}
      {modal === 'edit' && edit && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={`Edit subnet settings · ${edit.SubnetId}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    act(
                      'modify-subnet-attribute',
                      {
                        SubnetId: edit.SubnetId,
                        MapPublicIpOnLaunch: edit.MapPublicIpOnLaunch ? 'true' : 'false',
                        EnableDns64: edit.EnableDns64 ? 'true' : 'false',
                        PrivateDnsHostnameTypeOnLaunch: edit.PrivateDnsHostnameTypeOnLaunch,
                      },
                      'update the subnet settings',
                    )
                  }
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Checkbox checked={edit.MapPublicIpOnLaunch} onChange={({ detail }) => setEdit((current) => ({ ...current, MapPublicIpOnLaunch: detail.checked }))}>
              Enable auto-assign public IPv4 address
            </Checkbox>
            <Checkbox checked={edit.EnableDns64} onChange={({ detail }) => setEdit((current) => ({ ...current, EnableDns64: detail.checked }))}>
              Enable DNS64
            </Checkbox>
            <FormField label="Private DNS hostname type on launch">
              <Select
                selectedOption={optionFor(optionsOf(['ip-name', 'resource-name']), edit.PrivateDnsHostnameTypeOnLaunch)}
                options={optionsOf(['ip-name', 'resource-name'])}
                onChange={({ detail }) => setEdit((current) => ({ ...current, PrivateDnsHostnameTypeOnLaunch: detail.selectedOption?.value || 'ip-name' }))}
                ariaLabel="Private DNS hostname type on launch"
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
      {modal === 'delete' && subnet && (
        <ConfirmModal
          header="Delete subnet"
          confirmLabel="Delete subnet"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'subnet', [subnet], addFlash)) return
            const answer = await act('delete-subnet', { SubnetId: subnet.id }, 'delete the subnet')
            if (answer?.ok) navigate(`/vpc/subnets?region=${region}`)
          }}
        >
          Delete subnet {subnet.id}?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Route tables
// ---------------------------------------------------------------------------

export function EC2RouteTables() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-route-tables', parseRouteTables)
  const [vpcs, setVpcs] = useState([])
  const [modal, setModal] = useState('')
  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-vpcs').then((answer) => {
      if (answer.ok) setVpcs(parseVpcs(answer.result))
    })
  }, [account, region])
  return (
    <Ec2Page
      activeHref="/vpc/route-tables"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Route tables', href: `/vpc/route-tables?region=${region}` })}
      title="Route tables"
      description={`Route tables in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read route tables"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete route table</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create route table</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-route-tables"
        items={rows}
        paginated
        itemNoun="route tables"
        filterPlaceholder="Filter route tables"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Name',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/route-tables/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.name || item.id}
              </Link>
            ),
          },
          { id: 'id', header: 'Route table ID', cell: (item) => item.id },
          { id: 'vpc', header: 'VPC ID', cell: (item) => item.vpcId },
          { id: 'main', header: 'Main', cell: (item) => (item.associations.some((assoc) => assoc.main) ? 'Yes' : 'No') },
          { id: 'routes', header: 'Routes', cell: (item) => item.routes.length },
          { id: 'associations', header: 'Associations', cell: (item) => item.associations.length },
        ]}
        header={<Header counter={`(${rows.length})`}>Route tables</Header>}
        empty={<Box textAlign="center">No route tables in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create route table"
          submitLabel="Create route table"
          busy={busy}
          fields={[
            {
              name: 'VpcId',
              label: 'VPC',
              type: 'select',
              required: true,
              options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })),
            },
            { name: 'Tags', label: 'Tags', type: 'tags', placeholder: 'Name=ops-rtb' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-route-table', values, 'create the route table')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete route table"
          confirmLabel="Delete route table"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'rtb', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-route-table', { RouteTableId: item.id }, 'delete the route table')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected route table(s)? A main route table cannot be deleted.
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2RouteTableDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [table, setTable] = useState(null)
  const [tables, setTables] = useState([])
  const [subnets, setSubnets] = useState([])
  const [gateways, setGateways] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [routeForm, setRouteForm] = useState({ DestinationCidrBlock: '', GatewayId: '', NatGatewayId: '', InstanceId: '', VpcPeeringConnectionId: '', NetworkInterfaceId: '', TransitGatewayId: '', VpcEndpointId: '', EgressOnlyInternetGatewayId: '' })
  const [targetType, setTargetType] = useState('GatewayId')
  const [targetValue, setTargetValue] = useState('')
  const [assocSelection, setAssocSelection] = useState([])
  const [propagateGateway, setPropagateGateway] = useState('')

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const [tableAnswer, allTables, subnetAnswer, gatewayAnswer] = await Promise.all([
        ec2Call(account, region, 'describe-route-tables', { RouteTableIds: id }),
        ec2Call(account, region, 'describe-route-tables'),
        ec2Call(account, region, 'describe-subnets'),
        ec2Call(account, region, 'describe-vpn-gateways'),
      ])
      if (!tableAnswer.ok) {
        setError(tableAnswer.error)
        setTable(null)
      } else {
        setTable(parseRouteTables(tableAnswer.result)[0] || null)
        setError('')
      }
      setTables(allTables.ok ? parseRouteTables(allTables.result) : [])
      setSubnets(subnetAnswer.ok ? parseSubnets(subnetAnswer.result) : [])
      setGateways(gatewayAnswer.ok ? parseVpnGateways(gatewayAnswer.result) : [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, id])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, what) => {
    setBusy(true)
    try {
      const answer = await ec2Call(account, region, operation, params)
      if (answer.ok) {
        addFlash('success', `${cap(what)}.`)
        setModal('')
        await load()
        return answer
      }
      addFlash('error', `Could not ${what}: ${answer.error}.`)
      return answer
    } finally {
      setBusy(false)
    }
  }

  const targetOf = (route) =>
    route.gatewayId || route.natGatewayId || route.instanceId || route.vpcPeeringConnectionId ||
    route.transitGatewayId || route.networkInterfaceId || route.egressOnlyInternetGatewayId || '\u2014'

  const TARGET_KEYS = ['GatewayId', 'NatGatewayId', 'InstanceId', 'EgressOnlyInternetGatewayId', 'VpcPeeringConnectionId', 'NetworkInterfaceId', 'TransitGatewayId', 'VpcEndpointId']
  const targetOptions = [
    { label: 'Internet Gateway', value: 'GatewayId' },
    { label: 'NAT Gateway', value: 'NatGatewayId' },
    { label: 'Instance', value: 'InstanceId' },
    { label: 'Egress-only Internet Gateway', value: 'EgressOnlyInternetGatewayId' },
    { label: 'Peering Connection', value: 'VpcPeeringConnectionId' },
    { label: 'Network Interface', value: 'NetworkInterfaceId' },
    { label: 'Transit Gateway', value: 'TransitGatewayId' },
    { label: 'VPC Endpoint', value: 'VpcEndpointId' },
  ]
  const openRoute = (route) => {
    const clean = (value) => (value === '\u2014' ? '' : value || '')
    if (route) {
      const lower = (name) => name.charAt(0).toLowerCase() + name.slice(1)
      const detected = TARGET_KEYS.find((name) => clean(route[lower(name)])) || 'GatewayId'
      setRouteForm({
        DestinationCidrBlock: clean(route.destinationCidrBlock),
        GatewayId: clean(route.gatewayId),
        NatGatewayId: clean(route.natGatewayId),
        InstanceId: clean(route.instanceId),
        VpcPeeringConnectionId: clean(route.vpcPeeringConnectionId),
        NetworkInterfaceId: clean(route.networkInterfaceId),
        TransitGatewayId: clean(route.transitGatewayId),
        VpcEndpointId: '',
        EgressOnlyInternetGatewayId: clean(route.egressOnlyInternetGatewayId),
      })
      setTargetType(detected)
      setTargetValue(clean(route[lower(detected)]))
      setModal('replace-route')
      return
    }
    setRouteForm({ DestinationCidrBlock: '', GatewayId: '', NatGatewayId: '', InstanceId: '', VpcPeeringConnectionId: '', NetworkInterfaceId: '', TransitGatewayId: '', VpcEndpointId: '', EgressOnlyInternetGatewayId: '' })
    setTargetType('GatewayId')
    setTargetValue('')
    setModal('create-route')
  }
  const routeParams = () => {
    const params = { DestinationCidrBlock: routeForm.DestinationCidrBlock }
    for (const key of TARGET_KEYS) params[key] = key === targetType ? targetValue : ''
    return params
  }
  const explicitAssociations = (table?.associations || []).filter((assoc) => assoc.subnetId)
  const eligibleSubnets = subnets.filter((subnet) => {
    if (!table || subnet.vpcId !== table.vpcId) return false
    const elsewhere = tables.some((entry) => entry.id !== table.id && entry.associations.some((assoc) => assoc.subnetId === subnet.id))
    return !elsewhere
  })
  const routeSubnetOptions = eligibleSubnets.map((subnet) => ({ label: `${subnet.name || subnet.id} · ${subnet.cidr}`, value: subnet.id }))
  const saveAssociations = async () => {
    const selectedIds = assocSelection.map((option) => option.value)
    const before = explicitAssociations.map((assoc) => assoc.subnetId)
    const added = selectedIds.filter((subnetId) => !before.includes(subnetId))
    const removed = before.filter((subnetId) => !selectedIds.includes(subnetId))
    let ok = true
    for (const subnetId of added) {
      const answer = await act('associate-route-table', { RouteTableId: id, SubnetId: subnetId }, 'associate the subnet')
      if (!answer?.ok) ok = false
    }
    for (const subnetId of removed) {
      const association = explicitAssociations.find((assoc) => assoc.subnetId === subnetId)
      if (!association) continue
      const answer = await act('disassociate-route-table', { AssociationId: association.id }, 'disassociate the subnet')
      if (!answer?.ok) ok = false
    }
    if (ok) setModal('')
  }

  return (
    <Ec2Page
      activeHref="/vpc/route-tables"
      breadcrumbs={vpcBreadcrumbs(
        region,
        { text: 'Route tables', href: `/vpc/route-tables?region=${region}` },
        { text: table?.name || id, href: `/vpc/route-tables/${encodeURIComponent(id)}?region=${region}` },
      )}
      title={table ? `${table.name ? `${table.name} (${table.id})` : table.id}` : id}
      description="Routes, subnet associations and gateway propagation."
      flash={flash}
      error={error}
      errorHeader="Could not read the route table"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
        </SpaceBetween>
      }
    >
      {table ? (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Details</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Route table ID</Box>
                <CopyToClipboard copyButtonAriaLabel="Copy route table ID" textToCopy={table.id} />
              </div>
              <div>
                <Box variant="awsui-key-label">VPC ID</Box>
                <Link onFollow={() => navigate(`/vpc/vpcs/${encodeURIComponent(table.vpcId)}?region=${region}`)}>{table.vpcId}</Link>
              </div>
              <div>
                <Box variant="awsui-key-label">Main route table</Box>
                <Box>{table.associations.some((assoc) => assoc.main) ? 'Yes' : 'No'}</Box>
              </div>
            </ColumnLayout>
          </Container>

          <Container
            header={
              <Header variant="h2" counter={`(${table.routes.length})`} actions={<Button onClick={() => openRoute()}>Add route</Button>}>
                Routes
              </Header>
            }
          >
            <ConsoleTable
              tableId="ec2-route-table-routes"
              items={table.routes}
              itemNoun="routes"
              trackBy={(item) => item.id}
              columnDefinitions={[
                { id: 'destination', header: 'Destination', cell: (item) => item.destinationCidrBlock || item.destinationIpv6CidrBlock || item.destinationPrefixListId },
                { id: 'target', header: 'Target', cell: (item) => targetOf(item) },
                { id: 'state', header: 'Status', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
                { id: 'origin', header: 'Propagated', cell: (item) => (item.origin === 'EnableVgwRoutePropagation' ? 'Yes' : 'No') },
                {
                  id: 'actions',
                  header: '',
                  cell: (item) => (
                    <SpaceBetween direction="horizontal" size="xs">
                      <Button
                        variant="inline-link"
                        disabled={busy}
                        onClick={() => openRoute(item)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="inline-link"
                        disabled={busy || item.origin === 'CreateRouteTable'}
                        onClick={() => act('delete-route', { RouteTableId: id, DestinationCidrBlock: item.destinationCidrBlock, DestinationIpv6CidrBlock: item.destinationIpv6CidrBlock }, 'delete the route')}
                      >
                        Delete
                      </Button>
                    </SpaceBetween>
                  ),
                },
              ]}
              header={<Header counter={`(${table.routes.length})`}>Routes</Header>}
              empty={<Box textAlign="center">No routes in this route table.</Box>}
            />
          </Container>

          <Container
            header={
              <Header variant="h2" counter={`(${table.associations.length})`} actions={<Button onClick={() => { setAssocSelection(explicitAssociations.map((assoc) => routeSubnetOptions.find((option) => option.value === assoc.subnetId)).filter(Boolean)); setModal('associate-subnet') }}>Edit subnet associations</Button>}>
                Subnet associations
              </Header>
            }
          >
            <ConsoleTable
              tableId="ec2-route-table-associations"
              items={table.associations}
              itemNoun="associations"
              trackBy={(item) => item.id}
              columnDefinitions={[
                { id: 'subnet', header: 'Subnet ID', cell: (item) => text(item.subnetId) },
                { id: 'id', header: 'Route table association ID', cell: (item) => item.id },
                { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
                { id: 'main', header: 'Main', cell: (item) => (item.main ? 'Yes' : 'No') },
              ]}
              header={<Header counter={`(${table.associations.length})`}>Associations</Header>}
              empty={<Box textAlign="center">No subnet associations.</Box>}
            />
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                counter={`(${table.propagatingVgws.length})`}
                actions={
                  <Button
                    onClick={() => {
                      setPropagateGateway(gateways[0]?.id || '')
                      setModal('enable-propagation')
                    }}
                  >
                    Edit route propagation
                  </Button>
                }
              >
                Route propagation
              </Header>
            }
          >
            <ConsoleTable
              tableId="ec2-route-table-propagation"
              items={table.propagatingVgws.map((gatewayId) => ({ id: gatewayId, gatewayId }))}
              itemNoun="gateways"
              trackBy={(item) => item.id}
              columnDefinitions={[
                { id: 'gateway', header: 'Gateway ID', cell: (item) => item.gatewayId },
                {
                  id: 'actions',
                  header: '',
                  cell: (item) => (
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={() => act('disable-vgw-route-propagation', { GatewayId: item.gatewayId, RouteTableId: id }, 'disable route propagation')}
                    >
                      Remove
                    </Button>
                  ),
                },
              ]}
              empty={<Box textAlign="center">No VPN gateway route propagation configured.</Box>}
            />
          </Container>
        </SpaceBetween>
      ) : (
        <Box>{loading ? 'Reading route table…' : 'The route table could not be read.'}</Box>
      )}

      {(modal === 'create-route' || modal === 'replace-route') && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={modal === 'create-route' ? 'Add route' : 'Edit route'}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!routeForm.DestinationCidrBlock.trim() || !targetValue.trim() || Boolean(cidr4Error(routeForm.DestinationCidrBlock))}
                  onClick={() => act(modal === 'create-route' ? 'create-route' : 'replace-route', { RouteTableId: id, ...routeParams() }, modal === 'create-route' ? 'create the route' : 'replace the route')}
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Destination" constraintText="IPv4 CIDR block" errorText={cidr4Error(routeForm.DestinationCidrBlock) || undefined}>
              <Input value={routeForm.DestinationCidrBlock} disabled={modal === 'replace-route'} onChange={({ detail }) => setRouteForm((current) => ({ ...current, DestinationCidrBlock: detail.value }))} ariaLabel="Destination CIDR block" />
            </FormField>
            <FormField label="Target">
              <Select
                selectedOption={optionFor(targetOptions, targetType)}
                options={targetOptions}
                onChange={({ detail }) => {
                  setTargetType(detail.selectedOption?.value || 'GatewayId')
                  setTargetValue('')
                }}
                ariaLabel="Target"
              />
            </FormField>
            <FormField label="Target ID">
              <Input
                value={targetValue}
                onChange={({ detail }) => setTargetValue(detail.value)}
                ariaLabel="Target ID"
                placeholder={targetType === 'GatewayId' ? 'igw-…' : targetType === 'NatGatewayId' ? 'nat-…' : targetType === 'InstanceId' ? 'i-…' : targetType === 'EgressOnlyInternetGatewayId' ? 'eigw-…' : targetType === 'VpcPeeringConnectionId' ? 'pcx-…' : targetType === 'NetworkInterfaceId' ? 'eni-…' : targetType === 'TransitGatewayId' ? 'tgw-…' : 'vpce-…'}
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}

      {modal === 'associate-subnet' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header="Edit subnet associations"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={saveAssociations}>Save</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Subnets" description="Only subnets in this VPC that are not explicitly associated with another route table are listed.">
            <Multiselect
              selectedOptions={assocSelection}
              options={routeSubnetOptions}
              onChange={({ detail }) => setAssocSelection(detail.selectedOptions)}
              placeholder="Choose subnets"
              ariaLabel="Subnets"
              empty="No eligible subnets in this VPC."
            />
          </FormField>
        </Modal>
      )}

      {modal === 'enable-propagation' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header="Edit VPN gateway route propagation"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={() => act('enable-vgw-route-propagation', { GatewayId: propagateGateway, RouteTableId: id }, 'enable route propagation')}>Enable propagation</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="VPN gateway">
            <Select
              selectedOption={optionFor(gateways.map((gateway) => ({ label: gateway.name || gateway.id, value: gateway.id })), propagateGateway)}
              options={gateways.map((gateway) => ({ label: gateway.name || gateway.id, value: gateway.id }))}
              onChange={({ detail }) => setPropagateGateway(detail.selectedOption?.value || '')}
              ariaLabel="VPN gateway"
            />
          </FormField>
        </Modal>
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Internet gateways, egress-only gateways, NAT gateways
// ---------------------------------------------------------------------------

export function EC2InternetGateways() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-internet-gateways', parseInternetGateways)
  const [vpcs, setVpcs] = useState([])
  const [modal, setModal] = useState('')
  const [vpcId, setVpcId] = useState('')
  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-vpcs').then((answer) => {
      if (answer.ok) setVpcs(parseVpcs(answer.result))
    })
  }, [account, region])
  const vpcOptions = vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id }))
  return (
    <Ec2Page
      activeHref="/vpc/internet-gateways"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Internet gateways', href: `/vpc/internet-gateways?region=${region}` })}
      title="Internet gateways"
      description={`Internet gateways in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read internet gateways"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button
            disabled={selected.length !== 1}
            onClick={() => {
              const gateway = selected[0]
              setVpcId(gateway.vpcId || vpcs[0]?.id || '')
              setModal(gateway.vpcId ? 'detach' : 'attach')
            }}
          >
            {selected[0]?.vpcId ? 'Detach from VPC' : 'Attach to VPC'}
          </Button>
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete internet gateway</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create internet gateway</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-internet-gateways"
        items={rows}
        paginated
        itemNoun="internet gateways"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Name',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/internet-gateways/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.name || item.id}
              </Link>
            ),
          },
          { id: 'id', header: 'Internet gateway ID', cell: (item) => item.id },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state === 'detached' ? 'detached' : item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'vpc', header: 'VPC ID', cell: (item) => text(item.vpcId) },
        ]}
        header={<Header counter={`(${rows.length})`}>Internet gateways</Header>}
        empty={<Box textAlign="center">No internet gateways in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create internet gateway"
          submitLabel="Create internet gateway"
          busy={busy}
          fields={[
            { name: 'VpcId', label: 'VPC (optional)', type: 'select', options: [{ label: 'None', value: '' }, ...vpcOptions] },
            { name: 'Tags', label: 'Tags', type: 'tags', placeholder: 'Name=ops-igw' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-internet-gateway', { Tags: values.Tags }, 'create the internet gateway')
            if (!answer?.ok) return
            const node = Array.isArray(answer.result?.internetGateway) ? answer.result.internetGateway[0] : answer.result?.internetGateway
            const createdId = firstOf(node?.internetGatewayId)
            if (values.VpcId && createdId) {
              await act('attach-internet-gateway', { InternetGatewayId: createdId, VpcId: values.VpcId }, 'attach the internet gateway')
            }
            setModal('')
          }}
        />
      )}
      {(modal === 'attach' || modal === 'detach') && selected[0] && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={modal === 'attach' ? 'Attach internet gateway to VPC' : 'Detach internet gateway from VPC'}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() => {
                    if (modal === 'attach') {
                      const existing = rows.find((gateway) => gateway.vpcId === vpcId && gateway.id !== selected[0].id)
                      if (existing) {
                        addFlash('error', `Cannot attach the internet gateway: VPC ${vpcId} already has ${existing.id} attached. A VPC has one internet gateway at a time; detach ${existing.id} first.`)
                        return
                      }
                    }
                    act(modal === 'attach' ? 'attach-internet-gateway' : 'detach-internet-gateway', { InternetGatewayId: selected[0].id, VpcId: vpcId }, modal === 'attach' ? 'attach the internet gateway' : 'detach the internet gateway')
                  }}
                >
                  {modal === 'attach' ? 'Attach' : 'Detach'}
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="VPC">
            <Select
              selectedOption={optionFor(vpcOptions, vpcId)}
              options={vpcOptions}
              onChange={({ detail }) => setVpcId(detail.selectedOption?.value || '')}
              ariaLabel="VPC"
            />
          </FormField>
        </Modal>
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete internet gateway"
          confirmLabel="Delete internet gateway"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'igw', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-internet-gateway', { InternetGatewayId: item.id }, 'delete the internet gateway')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected internet gateway(s)? Detach it from its VPC first.
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2EgressOnlyInternetGateways() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-egress-only-internet-gateways', parseEgressOnlyGateways)
  const [vpcs, setVpcs] = useState([])
  const [modal, setModal] = useState('')
  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-vpcs').then((answer) => {
      if (answer.ok) setVpcs(parseVpcs(answer.result))
    })
  }, [account, region])
  return (
    <Ec2Page
      activeHref="/vpc/egress-only-internet-gateways"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Egress-only internet gateways', href: `/vpc/egress-only-internet-gateways?region=${region}` })}
      title="Egress-only internet gateways"
      description={`Egress-only internet gateways in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read egress-only internet gateways"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete egress-only internet gateway</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create egress-only internet gateway</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-egress-only-internet-gateways"
        items={rows}
        itemNoun="gateways"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Egress-only internet gateway ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/egress-only-internet-gateways/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'vpc', header: 'VPC ID', cell: (item) => text(item.vpcId) },
          { id: 'state', header: 'State', cell: (item) => text(item.state) },
        ]}
        header={<Header counter={`(${rows.length})`}>Egress-only internet gateways</Header>}
        empty={<Box textAlign="center">No egress-only internet gateways in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create egress-only internet gateway"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'VpcId', label: 'VPC', type: 'select', required: true, options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })) },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-egress-only-internet-gateway', values, 'create the egress-only internet gateway')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete egress-only internet gateway"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'eigw', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-egress-only-internet-gateway', { EgressOnlyInternetGatewayId: item.id }, 'delete the egress-only internet gateway')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected gateway(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2NatGateways() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-nat-gateways', parseNatGateways)
  const [subnets, setSubnets] = useState([])
  const [addresses, setAddresses] = useState([])
  const [modal, setModal] = useState('')
  useEffect(() => {
    if (!account) return
    Promise.all([ec2Call(account, region, 'describe-subnets'), ec2Call(account, region, 'describe-addresses')]).then(([subnetAnswer, addressAnswer]) => {
      if (subnetAnswer.ok) setSubnets(parseSubnets(subnetAnswer.result))
      if (addressAnswer.ok) setAddresses(parseAddresses(addressAnswer.result))
    })
  }, [account, region])
  return (
    <Ec2Page
      activeHref="/vpc/nat-gateways"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'NAT gateways', href: `/vpc/nat-gateways?region=${region}` })}
      title="NAT gateways"
      description={`NAT gateways in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read NAT gateways"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete NAT gateway</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create NAT gateway</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-nat-gateways"
        items={rows}
        itemNoun="NAT gateways"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'NAT gateway ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/nat-gateways/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'subnet', header: 'Subnet ID', cell: (item) => text(item.subnetId) },
          { id: 'vpc', header: 'VPC ID', cell: (item) => text(item.vpcId) },
          { id: 'connectivity', header: 'Connectivity type', cell: (item) => text(item.connectivityType) },
          { id: 'private', header: 'Private IP', cell: (item) => text(item.primary.privateIp) },
          { id: 'public', header: 'Public IP', cell: (item) => text(item.primary.publicIp) },
          { id: 'created', header: 'Creation time', cell: (item) => stamp(item.createTime) },
        ]}
        header={<Header counter={`(${rows.length})`}>NAT gateways</Header>}
        empty={<Box textAlign="center">No NAT gateways in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create NAT gateway"
          submitLabel="Create NAT gateway"
          busy={busy}
          fields={[
            { name: 'SubnetId', label: 'Subnet', type: 'select', required: true, options: subnets.map((subnet) => ({ label: `${subnet.name || subnet.id} · ${subnet.cidr}`, value: subnet.id })) },
            {
              name: 'AllocationId',
              label: 'Elastic IP allocation',
              type: 'select',
              options: [{ label: 'None', value: '' }, ...addresses.map((address) => ({ label: `${address.publicIp} (${address.allocationId})`, value: address.allocationId }))],
            },
            { name: 'ConnectivityType', label: 'Connectivity type', type: 'select', options: optionsOf(['public', 'private']), default: 'public' },
            { name: 'Tags', label: 'Tags', type: 'tags', placeholder: 'Name=ops-nat' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-nat-gateway', values, 'create the NAT gateway')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete NAT gateway"
          confirmLabel="Delete NAT gateway"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-nat-gateway', { NatGatewayId: item.id }, 'delete the NAT gateway')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected NAT gateway(s)? Existing connections through it are dropped.
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Network ACLs
// ---------------------------------------------------------------------------

export function EC2NetworkAcls() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-network-acls', parseNetworkAcls)
  const [vpcs, setVpcs] = useState([])
  const [modal, setModal] = useState('')
  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-vpcs').then((answer) => {
      if (answer.ok) setVpcs(parseVpcs(answer.result))
    })
  }, [account, region])
  return (
    <Ec2Page
      activeHref="/vpc/network-acls"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Network ACLs', href: `/vpc/network-acls?region=${region}` })}
      title="Network ACLs"
      description={`Network ACLs in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read Network ACLs"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete network ACL</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create network ACL</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-network-acls"
        items={rows}
        itemNoun="Network ACLs"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Network ACL ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/network-acls/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          { id: 'vpc', header: 'VPC ID', cell: (item) => item.vpcId },
          { id: 'default', header: 'Default', cell: (item) => (item.isDefault ? 'Yes' : 'No') },
          { id: 'inbound', header: 'Inbound rules', cell: (item) => item.entries.filter((entry) => !entry.egress).length },
          { id: 'outbound', header: 'Outbound rules', cell: (item) => item.entries.filter((entry) => entry.egress).length },
        ]}
        header={<Header counter={`(${rows.length})`}>Network ACLs</Header>}
        empty={<Box textAlign="center">No Network ACLs in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create network ACL"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'VpcId', label: 'VPC', type: 'select', required: true, options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })) },
            { name: 'Tags', label: 'Tags', type: 'tags', placeholder: 'Name=ops-nacl' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-network-acl', values, 'create the network ACL')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete network ACL"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'nacl', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-network-acl', { NetworkAclId: item.id }, 'delete the network ACL')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected network ACL(s)? The default ACL cannot be deleted.
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2NetworkAclDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [acl, setAcl] = useState(null)
  const [acls, setAcls] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [entryForm, setEntryForm] = useState({ RuleNumber: '100', Protocol: '-1', RuleAction: 'allow', Egress: false, CidrBlock: '0.0.0.0/0', PortFrom: '', PortTo: '' })
  const [replaceAssoc, setReplaceAssoc] = useState({ AssociationId: '', NetworkAclId: '' })

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const [aclAnswer, allAnswer] = await Promise.all([
        ec2Call(account, region, 'describe-network-acls', { NetworkAclIds: id }),
        ec2Call(account, region, 'describe-network-acls'),
      ])
      if (!aclAnswer.ok) {
        setError(aclAnswer.error)
        setAcl(null)
      } else {
        setAcl(parseNetworkAcls(aclAnswer.result)[0] || null)
        setError('')
      }
      setAcls(allAnswer.ok ? parseNetworkAcls(allAnswer.result) : [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, id])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, what) => {
    setBusy(true)
    try {
      const answer = await ec2Call(account, region, operation, params)
      if (answer.ok) {
        addFlash('success', `${cap(what)}.`)
        setModal('')
        await load()
        return answer
      }
      addFlash('error', `Could not ${what}: ${answer.error}.`)
      return answer
    } finally {
      setBusy(false)
    }
  }

  return (
    <Ec2Page
      activeHref="/vpc/network-acls"
      breadcrumbs={vpcBreadcrumbs(
        region,
        { text: 'Network ACLs', href: `/vpc/network-acls?region=${region}` },
        { text: acl?.name || id, href: `/vpc/network-acls/${encodeURIComponent(id)}?region=${region}` },
      )}
      title={acl ? `${acl.name ? `${acl.name} (${acl.id})` : acl.id}` : id}
      description="Inbound and outbound entries and subnet associations."
      flash={flash}
      error={error}
      errorHeader="Could not read the network ACL"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            variant="primary"
            onClick={() => {
              setEntryForm({ RuleNumber: '100', Protocol: '-1', RuleAction: 'allow', Egress: false, CidrBlock: '0.0.0.0/0', PortFrom: '', PortTo: '' })
              setModal('create-entry')
            }}
          >
            Add entry
          </Button>
        </SpaceBetween>
      }
    >
      {acl ? (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Details</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Network ACL ID</Box>
                <CopyToClipboard copyButtonAriaLabel="Copy Network ACL ID" textToCopy={acl.id} />
              </div>
              <div>
                <Box variant="awsui-key-label">VPC ID</Box>
                <Box>{acl.vpcId}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Default</Box>
                <Box>{acl.isDefault ? 'Yes' : 'No'}</Box>
              </div>
            </ColumnLayout>
          </Container>
          <ConsoleTable
            tableId="ec2-nacl-entries"
            items={acl.entries}
            itemNoun="entries"
            trackBy={(item) => item.entryId}
            columnDefinitions={[
              { id: 'number', header: 'Rule number', cell: (item) => item.ruleNumber },
              { id: 'protocol', header: 'Protocol', cell: (item) => (item.protocol === '-1' ? 'All' : item.protocol) },
              { id: 'action', header: 'Rule action', cell: (item) => item.ruleAction },
              { id: 'egress', header: 'Traffic', cell: (item) => (item.egress ? 'Outbound' : 'Inbound') },
              { id: 'cidr', header: 'CIDR block', cell: (item) => text(item.cidrBlock || item.ipv6CidrBlock) },
              { id: 'ports', header: 'Port range', cell: (item) => (item.portFrom ? `${item.portFrom} - ${item.portTo}` : 'All') },
              {
                id: 'actions',
                header: '',
                cell: (item) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={() => {
                        setEntryForm({
                          RuleNumber: item.ruleNumber,
                          Protocol: item.protocol,
                          RuleAction: item.ruleAction,
                          Egress: item.egress,
                          CidrBlock: item.cidrBlock || item.ipv6CidrBlock || '0.0.0.0/0',
                          PortFrom: item.portFrom,
                          PortTo: item.portTo,
                        })
                        setModal('replace-entry')
                      }}
                    >
                      Replace
                    </Button>
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={() => act('delete-network-acl-entry', { NetworkAclId: id, RuleNumber: item.ruleNumber, Egress: item.egress ? 'true' : 'false' }, 'delete the entry')}
                    >
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
              },
            ]}
            header={<Header counter={`(${acl.entries.length})`}>Entries</Header>}
            empty={<Box textAlign="center">No entries in this network ACL.</Box>}
          />
          <ConsoleTable
            tableId="ec2-nacl-associations"
            items={acl.associations}
            itemNoun="associations"
            trackBy={(item) => item.id}
            columnDefinitions={[
              { id: 'subnet', header: 'Subnet ID', cell: (item) => item.subnetId },
              { id: 'id', header: 'Association ID', cell: (item) => item.id },
              {
                id: 'actions',
                header: '',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    disabled={busy}
                    onClick={() => {
                      setReplaceAssoc({ AssociationId: item.id, NetworkAclId: acls.find((entry) => entry.id !== id)?.id || id })
                      setModal('replace-association')
                    }}
                  >
                    Replace association
                  </Button>
                ),
              },
            ]}
            header={<Header counter={`(${acl.associations.length})`}>Associations</Header>}
            empty={<Box textAlign="center">No subnet associations.</Box>}
          />
        </SpaceBetween>
      ) : (
        <Box>{loading ? 'Reading network ACL…' : 'The network ACL could not be read.'}</Box>
      )}

      {(modal === 'create-entry' || modal === 'replace-entry') && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={modal === 'create-entry' ? 'Add entry' : 'Replace entry'}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={Boolean(cidr4Error(entryForm.CidrBlock))}
                  onClick={() =>
                    act(
                      modal === 'create-entry' ? 'create-network-acl-entry' : 'replace-network-acl-entry',
                      { NetworkAclId: id, ...entryForm, Egress: entryForm.Egress ? 'true' : 'false' },
                      modal === 'create-entry' ? 'create the entry' : 'replace the entry',
                    )
                  }
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Rule number">
              <Input value={entryForm.RuleNumber} onChange={({ detail }) => setEntryForm((current) => ({ ...current, RuleNumber: detail.value }))} ariaLabel="Rule number" />
            </FormField>
            <FormField label="Protocol">
              <Select
                selectedOption={optionFor(optionsOf(['-1', 'tcp', 'udp', 'icmp']), entryForm.Protocol)}
                options={optionsOf(['-1', 'tcp', 'udp', 'icmp'])}
                onChange={({ detail }) => setEntryForm((current) => ({ ...current, Protocol: detail.selectedOption?.value || '-1' }))}
                ariaLabel="Protocol"
              />
            </FormField>
            <FormField label="Action">
              <Select
                selectedOption={optionFor(optionsOf(['allow', 'deny']), entryForm.RuleAction)}
                options={optionsOf(['allow', 'deny'])}
                onChange={({ detail }) => setEntryForm((current) => ({ ...current, RuleAction: detail.selectedOption?.value || 'allow' }))}
                ariaLabel="Action"
              />
            </FormField>
            <Checkbox checked={entryForm.Egress} onChange={({ detail }) => setEntryForm((current) => ({ ...current, Egress: detail.checked }))}>
              Outbound rule (egress)
            </Checkbox>
            <FormField label="CIDR block" errorText={cidr4Error(entryForm.CidrBlock) || undefined}>
              <Input value={entryForm.CidrBlock} onChange={({ detail }) => setEntryForm((current) => ({ ...current, CidrBlock: detail.value }))} ariaLabel="CIDR block" />
            </FormField>
            <ColumnLayout columns={2}>
              <FormField label="From port">
                <Input value={entryForm.PortFrom} onChange={({ detail }) => setEntryForm((current) => ({ ...current, PortFrom: detail.value }))} ariaLabel="From port" />
              </FormField>
              <FormField label="To port">
                <Input value={entryForm.PortTo} onChange={({ detail }) => setEntryForm((current) => ({ ...current, PortTo: detail.value }))} ariaLabel="To port" />
              </FormField>
            </ColumnLayout>
          </SpaceBetween>
        </Modal>
      )}

      {modal === 'replace-association' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header="Replace network ACL association"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={() => act('replace-network-acl-association', replaceAssoc, 'replace the association')}>Replace</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Network ACL">
            <Select
              selectedOption={optionFor(acls.map((entry) => ({ label: entry.name || entry.id, value: entry.id })), replaceAssoc.NetworkAclId)}
              options={acls.map((entry) => ({ label: entry.name || entry.id, value: entry.id }))}
              onChange={({ detail }) => setReplaceAssoc((current) => ({ ...current, NetworkAclId: detail.selectedOption?.value || '' }))}
              ariaLabel="Network ACL"
            />
          </FormField>
        </Modal>
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Peering, DHCP options, VPC endpoints, prefix lists, VPN and customer gateways, flow logs
// ---------------------------------------------------------------------------

export function EC2PeeringConnections() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-vpc-peering-connections', parseVpcPeeringConnections)
  const [vpcs, setVpcs] = useState([])
  const [modal, setModal] = useState('')
  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-vpcs').then((answer) => {
      if (answer.ok) setVpcs(parseVpcs(answer.result))
    })
  }, [account, region])
  return (
    <Ec2Page
      activeHref="/vpc/peering-connections"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Peering connections', href: `/vpc/peering-connections?region=${region}` })}
      title="Peering connections"
      description={`VPC peering connections in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read peering connections"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button
            disabled={selected.length !== 1 || selected[0]?.status !== 'pending-acceptance'}
            loading={busy}
            onClick={() => act('accept-vpc-peering-connection', { VpcPeeringConnectionId: selected[0].id }, 'accept the peering connection')}
          >
            Accept request
          </Button>
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete peering connection</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create peering connection</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-peering-connections"
        items={rows}
        itemNoun="peering connections"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Peering connection ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/peering-connections/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          { id: 'requester', header: 'Requester VPC', cell: (item) => item.requesterVpcId },
          { id: 'accepter', header: 'Accepter VPC', cell: (item) => item.accepterVpcId },
          { id: 'status', header: 'Status', cell: (item) => <StatusIndicator type={stateType(item.status)}>{text(item.status)}</StatusIndicator> },
        ]}
        header={<Header counter={`(${rows.length})`}>Peering connections</Header>}
        empty={<Box textAlign="center">No VPC peering connections in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create peering connection"
          submitLabel="Create peering connection"
          busy={busy}
          fields={[
            { name: 'VpcId', label: 'Requester VPC', type: 'select', required: true, options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })) },
            { name: 'PeerVpcId', label: 'Accepter VPC', type: 'select', required: true, options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })) },
            { name: 'PeerOwnerId', label: 'Accepter owner account ID' },
            { name: 'PeerRegion', label: 'Accepter Region', default: region },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-vpc-peering-connection', values, 'create the peering connection')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete peering connection"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-vpc-peering-connection', { VpcPeeringConnectionId: item.id }, 'delete the peering connection')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected peering connection(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2DhcpOptions() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-dhcp-options', parseDhcpOptions)
  const [vpcs, setVpcs] = useState([])
  const [modal, setModal] = useState('')
  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-vpcs').then((answer) => {
      if (answer.ok) setVpcs(parseVpcs(answer.result))
    })
  }, [account, region])
  return (
    <Ec2Page
      activeHref="/vpc/dhcp-options"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'DHCP option sets', href: `/vpc/dhcp-options?region=${region}` })}
      title="DHCP option sets"
      description={`DHCP option sets in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read DHCP option sets"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length !== 1} onClick={() => setModal('associate')}>Associate with VPC</Button>
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete DHCP option set</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create DHCP option set</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-dhcp-options"
        items={rows}
        itemNoun="DHCP option sets"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'DHCP option set ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/dhcp-options/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          { id: 'config', header: 'Configurations', cell: (item) => item.summary || '\u2014' },
          { id: 'owner', header: 'Owner', cell: (item) => text(item.ownerId) },
        ]}
        header={<Header counter={`(${rows.length})`}>DHCP option sets</Header>}
        empty={<Box textAlign="center">No DHCP option sets in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create DHCP option set"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'DomainName', label: 'Domain name', placeholder: 'example.com' },
            { name: 'DomainNameServers', label: 'Domain name servers', placeholder: '10.0.0.2, 10.0.0.3' },
            { name: 'NtpServers', label: 'NTP servers', placeholder: '169.254.169.123' },
            { name: 'NetBiosNameServers', label: 'NetBIOS name servers', placeholder: '10.0.0.4' },
            { name: 'NetBiosNodeType', label: 'NetBIOS node type', placeholder: '2' },
            { name: 'Ipv6AddressPreferredLeaseTime', label: 'IPv6 address preferred lease time', placeholder: '3600' },
            { name: 'Tags', label: 'Tags', type: 'tags', placeholder: 'Name=corp-dhcp, env=dev' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const configured = Object.entries(values).some(([name, value]) => name !== 'Tags' && String(value || '').trim())
            if (!configured) {
              addFlash('error', 'Enter at least one DHCP configuration option.')
              return
            }
            const answer = await act('create-dhcp-options', values, 'create the DHCP option set')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'associate' && selected[0] && (
        <CreateModal
          header="Associate DHCP option set"
          submitLabel="Associate"
          busy={busy}
          fields={[
            { name: 'VpcId', label: 'VPC', type: 'select', required: true, options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })) },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('associate-dhcp-options', { DhcpOptionsId: selected[0].id, VpcId: values.VpcId }, 'associate the DHCP option set')}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete DHCP option set"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'dhcp', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-dhcp-options', { DhcpOptionsId: item.id }, 'delete the DHCP option set')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected DHCP option set(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2VpcEndpoints() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-vpc-endpoints', parseVpcEndpoints)
  const [vpcs, setVpcs] = useState([])
  const [modal, setModal] = useState('')
  const [modify, setModify] = useState(null)
  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-vpcs').then((answer) => {
      if (answer.ok) setVpcs(parseVpcs(answer.result))
    })
  }, [account, region])
  return (
    <Ec2Page
      activeHref="/vpc/endpoints"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Endpoints', href: `/vpc/endpoints?region=${region}` })}
      title="Endpoints"
      description={`VPC endpoints in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read VPC endpoints"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button
            disabled={selected.length !== 1}
            onClick={() => {
              const endpoint = selected[0]
              setModify({ VpcEndpointId: endpoint.id, AddSubnetIds: '', RemoveSubnetIds: endpoint.subnetIds.join(','), AddRouteTableIds: '', RemoveRouteTableIds: endpoint.routeTableIds.join(','), AddSecurityGroupIds: '', RemoveSecurityGroupIds: endpoint.groupIds.join(','), ResetPolicy: false, PolicyDocument: endpoint.policyDocument })
              setModal('modify')
            }}
          >
            Modify endpoint
          </Button>
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete endpoints</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create endpoint</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-vpc-endpoints"
        items={rows}
        itemNoun="endpoints"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Endpoint ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/endpoints/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          { id: 'service', header: 'Service name', cell: (item) => item.serviceName },
          { id: 'type', header: 'Type', cell: (item) => item.type },
          { id: 'vpc', header: 'VPC ID', cell: (item) => item.vpcId },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'routes', header: 'Route tables', cell: (item) => item.routeTableIds.join(', ') || '\u2014' },
        ]}
        header={<Header counter={`(${rows.length})`}>Endpoints</Header>}
        empty={<Box textAlign="center">No VPC endpoints in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create VPC endpoint"
          submitLabel="Create endpoint"
          busy={busy}
          fields={[
            { name: 'VpcId', label: 'VPC', type: 'select', required: true, options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })) },
            { name: 'ServiceName', label: 'Service name', required: true, placeholder: 'com.amazonaws.us-east-1.s3' },
            { name: 'VpcEndpointType', label: 'Endpoint type', type: 'select', options: optionsOf(['Gateway', 'Interface']), default: 'Gateway' },
            { name: 'RouteTableIds', label: 'Route table IDs', placeholder: 'rtb-…' },
            { name: 'SubnetIds', label: 'Subnet IDs', placeholder: 'subnet-…' },
            { name: 'SecurityGroupIds', label: 'Security group IDs', placeholder: 'sg-…' },
            { name: 'PolicyDocument', label: 'Policy document', type: 'policy' },
            { name: 'PrivateDnsEnabled', label: 'Enable private DNS', type: 'checkbox' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-vpc-endpoint', { ...values, PrivateDnsEnabled: values.PrivateDnsEnabled ? 'true' : '' }, 'create the VPC endpoint')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'modify' && modify && (
        <CreateModal
          header={`Modify VPC endpoint · ${modify.VpcEndpointId}`}
          submitLabel="Modify"
          busy={busy}
          initial={modify}
          fields={[
            { name: 'AddRouteTableIds', label: 'Add route table IDs' },
            { name: 'RemoveRouteTableIds', label: 'Remove route table IDs' },
            { name: 'AddSubnetIds', label: 'Add subnet IDs' },
            { name: 'RemoveSubnetIds', label: 'Remove subnet IDs' },
            { name: 'AddSecurityGroupIds', label: 'Add security group IDs' },
            { name: 'RemoveSecurityGroupIds', label: 'Remove security group IDs' },
            { name: 'ResetPolicy', label: 'Reset policy', type: 'checkbox' },
            { name: 'PolicyDocument', label: 'Policy document', type: 'policy' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) =>
            act('modify-vpc-endpoint', { ...values, VpcEndpointId: modify.VpcEndpointId, ResetPolicy: values.ResetPolicy ? 'true' : '' }, 'modify the VPC endpoint')
          }
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete VPC endpoints"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            const answer = await act('delete-vpc-endpoints', { VpcEndpointIds: selected.map((item) => item.id).join(',') }, 'delete the VPC endpoints')
            if (answer?.ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected VPC endpoint(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2PrefixLists() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-managed-prefix-lists', parsePrefixLists)
  const [classic, setClassic] = useState([])
  const [modal, setModal] = useState('')
  const [active, setActive] = useState(null)
  const [entries, setEntries] = useState([])

  const loadClassic = useCallback(async () => {
    if (!account) return
    const answer = await ec2Call(account, region, 'describe-prefix-lists')
    if (answer.ok) setClassic(parsePrefixLists(answer.result))
  }, [account, region])

  useEffect(() => {
    loadClassic()
  }, [loadClassic, rows.length])

  const merged = useMemo(() => {
    const byId = new Map()
    for (const entry of classic) byId.set(entry.id, entry)
    for (const entry of rows) byId.set(entry.id, { ...byId.get(entry.id), ...entry, managed: true })
    return [...byId.values()]
  }, [classic, rows])

  const openEntries = async (entry) => {
    setActive(entry)
    if (entry.managed) {
      const answer = await ec2Call(account, region, 'get-managed-prefix-list-entries', { PrefixListId: entry.id })
      if (answer.ok) setEntries(parsePrefixListEntries(answer.result))
      else {
        addFlash('error', `Could not read entries: ${answer.error}.`)
        return
      }
    } else {
      setEntries(entry.cidrs.map((cidr) => ({ cidr, description: '' })))
    }
    setModal('entries')
  }

  return (
    <Ec2Page
      activeHref="/vpc/prefix-lists"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Prefix lists', href: `/vpc/prefix-lists?region=${region}` })}
      title="Prefix lists"
      description={`Prefix lists in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read prefix lists"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={async () => { await load(); await loadClassic() }} />
          <TagsActionButton account={account} region={region} selected={selected} reload={async () => { await load(); await loadClassic() }} addFlash={addFlash} />
          <Button variant="primary" onClick={() => setModal('create')}>Create prefix list</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-prefix-lists"
        items={merged}
        itemNoun="prefix lists"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Prefix list ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/prefix-lists/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Prefix list name', cell: (item) => item.name },
          { id: 'state', header: 'State', cell: (item) => text(item.state) },
          { id: 'family', header: 'Address family', cell: (item) => text(item.addressFamily) },
          { id: 'owner', header: 'Owner', cell: (item) => text(item.ownerId) },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => openEntries(item)}>View entries</Button>
                {item.managed && item.ownerId !== 'AWS' && (
                  <>
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={() => {
                        setActive(item)
                        setModal('modify')
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={() => act('delete-managed-prefix-list', { PrefixListId: item.id }, 'delete the prefix list')}
                    >
                      Delete
                    </Button>
                  </>
                )}
              </SpaceBetween>
            ),
          },
        ]}
        header={<Header counter={`(${merged.length})`}>Prefix lists</Header>}
        empty={<Box textAlign="center">No prefix lists in this Region.</Box>}
      />

      {modal === 'create' && (
        <CreateModal
          header="Create managed prefix list"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'PrefixListName', label: 'Prefix list name', required: true },
            { name: 'AddressFamily', label: 'Address family', type: 'select', options: optionsOf(['IPv4', 'IPv6']), default: 'IPv4' },
            { name: 'MaxEntries', label: 'Max entries', type: 'number', default: '10' },
            { name: 'Entries', label: 'Entries', type: 'textarea', description: 'One CIDR per line, optionally cidr|description.', placeholder: '10.0.0.0/24|web' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-managed-prefix-list', values, 'create the prefix list')
            if (answer?.ok) setModal('')
          }}
        />
      )}

      {modal === 'entries' && active && (
        <Modal visible onDismiss={() => setModal('')} header={`Entries · ${active.name || active.id}`}>
          <ConsoleTable
            tableId="ec2-prefix-list-entries"
            items={entries}
            itemNoun="entries"
            trackBy={(item) => item.cidr}
            columnDefinitions={[
              { id: 'cidr', header: 'CIDR', cell: (item) => item.cidr },
              { id: 'description', header: 'Description', cell: (item) => text(item.description) },
            ]}
            empty={<Box textAlign="center">No entries.</Box>}
          />
        </Modal>
      )}

      {modal === 'modify' && active && (
        <CreateModal
          header={`Edit prefix list · ${active.name || active.id}`}
          submitLabel="Save"
          busy={busy}
          initial={{ PrefixListName: active.name, MaxEntries: active.maxEntries || '', AddEntries: '', RemoveEntries: '' }}
          fields={[
            { name: 'PrefixListName', label: 'Prefix list name' },
            { name: 'MaxEntries', label: 'Max entries', type: 'number' },
            { name: 'AddEntries', label: 'Add entries', type: 'textarea', placeholder: '10.0.1.0/24|api' },
            { name: 'RemoveEntries', label: 'Remove entries', type: 'textarea' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('modify-managed-prefix-list', { ...values, PrefixListId: active.id }, 'modify the prefix list')}
        />
      )}
    </Ec2Page>
  )
}

export function EC2VpnConnections() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-vpn-connections', parseVpnConnections)
  const [customerGateways, setCustomerGateways] = useState([])
  const [vpnGateways, setVpnGateways] = useState([])
  const [transitGateways, setTransitGateways] = useState([])
  const [modal, setModal] = useState('')
  const [form, setForm] = useState({ customerGatewayId: '', targetType: 'vpn', targetId: '', routing: 'false', tags: '' })
  useEffect(() => {
    if (!account) return
    Promise.all([
      ec2Call(account, region, 'describe-customer-gateways'),
      ec2Call(account, region, 'describe-vpn-gateways'),
      ec2Call(account, region, 'describe-transit-gateways'),
    ]).then(([customerAnswer, vpnAnswer, transitAnswer]) => {
      if (customerAnswer.ok) setCustomerGateways(parseCustomerGateways(customerAnswer.result))
      if (vpnAnswer.ok) setVpnGateways(parseVpnGateways(vpnAnswer.result))
      if (transitAnswer.ok) setTransitGateways(parseTransitGateways(transitAnswer.result))
    })
  }, [account, region])

  const customerOptions = customerGateways.map((entry) => ({ label: entry.name ? `${entry.name} (${entry.id})` : entry.id, value: entry.id }))
  const targetTypeOptions = [
    { label: 'Virtual private gateway', value: 'vpn' },
    { label: 'Transit gateway', value: 'transit' },
  ]
  const targetOptions = (form.targetType === 'vpn' ? vpnGateways : transitGateways).map((entry) => ({
    label: entry.name ? `${entry.name} (${entry.id})` : entry.id,
    value: entry.id,
  }))
  const routingOptions = [
    { label: 'Dynamic (BGP)', value: 'false' },
    { label: 'Static', value: 'true' },
  ]

  const openCreate = () => {
    const targetType = vpnGateways.length || !transitGateways.length ? 'vpn' : 'transit'
    setForm({
      customerGatewayId: customerGateways[0]?.id || '',
      targetType,
      targetId: (targetType === 'vpn' ? vpnGateways[0]?.id : transitGateways[0]?.id) || '',
      routing: 'false',
      tags: '',
    })
    setModal('create')
  }

  useEffect(() => {
    if (modal !== 'create') return
    setForm((current) => {
      const targetList = current.targetType === 'vpn' ? vpnGateways : transitGateways
      const customerGatewayId = current.customerGatewayId || customerGateways[0]?.id || ''
      const targetId = current.targetId || targetList[0]?.id || ''
      if (customerGatewayId === current.customerGatewayId && targetId === current.targetId) return current
      return { ...current, customerGatewayId, targetId }
    })
  }, [modal, customerGateways, vpnGateways, transitGateways])

  const create = async () => {
    const params = {
      CustomerGatewayId: form.customerGatewayId,
      Type: 'ipsec.1',
      StaticRoutesOnly: form.routing,
      Tags: form.tags,
    }
    if (form.targetType === 'vpn') params.VpnGatewayId = form.targetId
    else params.TransitGatewayId = form.targetId
    const answer = await act('create-vpn-connection', params, 'create the VPN connection')
    if (answer?.ok) setModal('')
  }

  return (
    <Ec2Page
      activeHref="/vpc/vpn-connections"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'VPN connections', href: `/vpc/vpn-connections?region=${region}` })}
      title="VPN connections"
      description={`Site-to-Site VPN connections in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read VPN connections"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete VPN connection</Button>
          <Button variant="primary" onClick={openCreate}>Create VPN connection</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-vpn-connections"
        items={rows}
        itemNoun="VPN connections"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'VPN connection ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/vpn-connections/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'type', header: 'Type', cell: (item) => text(item.type) },
          { id: 'customer', header: 'Customer gateway', cell: (item) => text(item.customerGatewayId) },
          { id: 'target', header: 'Target gateway', cell: (item) => text(item.transitGatewayId || item.vpnGatewayId) },
          { id: 'routing', header: 'Routing', cell: (item) => (item.staticRoutesOnly ? 'Static' : 'Dynamic') },
          { id: 'category', header: 'Category', cell: (item) => text(item.category) },
        ]}
        header={<Header counter={`(${rows.length})`}>VPN connections</Header>}
        empty={<Box textAlign="center">No VPN connections in this Region.</Box>}
      />
      {modal === 'create' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header="Create VPN connection"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} disabled={!form.customerGatewayId || !form.targetId} onClick={create}>
                  Create VPN connection
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Customer gateway" description="The on-premises gateway at the other end of the tunnel." constraintText="Required">
              <Select
                selectedOption={optionFor(customerOptions, form.customerGatewayId)}
                options={customerOptions}
                placeholder="Choose a customer gateway"
                empty="No customer gateways in this Region. Create one first."
                onChange={({ detail }) => setForm((current) => ({ ...current, customerGatewayId: detail.selectedOption?.value || '' }))}
              />
            </FormField>
            <FormField label="Target gateway type">
              <Select
                selectedOption={optionFor(targetTypeOptions, form.targetType)}
                options={targetTypeOptions}
                onChange={({ detail }) => {
                  const targetType = detail.selectedOption?.value || 'vpn'
                  setForm((current) => ({
                    ...current,
                    targetType,
                    targetId: (targetType === 'vpn' ? vpnGateways[0]?.id : transitGateways[0]?.id) || '',
                  }))
                }}
              />
            </FormField>
            <FormField label={form.targetType === 'vpn' ? 'Virtual private gateway' : 'Transit gateway'} constraintText="Required">
              <Select
                selectedOption={optionFor(targetOptions, form.targetId)}
                options={targetOptions}
                placeholder="Choose a target gateway"
                empty={form.targetType === 'vpn' ? 'No virtual private gateways in this Region.' : 'No Transit Gateways in this Region.'}
                onChange={({ detail }) => setForm((current) => ({ ...current, targetId: detail.selectedOption?.value || '' }))}
              />
            </FormField>
            <FormField label="Routing options" description="Dynamic routing uses BGP; static routing needs routes added on the connection.">
              <Select
                selectedOption={optionFor(routingOptions, form.routing)}
                options={routingOptions}
                onChange={({ detail }) => setForm((current) => ({ ...current, routing: detail.selectedOption?.value || 'false' }))}
              />
            </FormField>
            <FormField label="Tags" description="Click a tag to remove it, or add a key and value.">
              <TagsEditor
                value={form.tags}
                onChange={(next) => setForm((current) => ({ ...current, tags: next }))}
                label="Tags"
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete VPN connection"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-vpn-connection', { VpnConnectionId: item.id }, 'delete the VPN connection')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected VPN connection(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2VpnConnectionDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [connection, setConnection] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const answer = await ec2Call(account, region, 'describe-vpn-connections', { VpnConnectionIds: id })
      if (!answer.ok) {
        setError(answer.error)
        setConnection(null)
      } else {
        const found = parseVpnConnections(answer.result)[0] || null
        setConnection(found)
        setError(found ? '' : `${id} was not found in ${region}.`)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, id])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, what) => {
    setBusy(true)
    try {
      const answer = await ec2Call(account, region, operation, params)
      if (answer.ok) {
        addFlash('success', `${cap(what)}.`)
        setModal('')
        await load()
        return answer
      }
      addFlash('error', `Could not ${what}: ${answer.error}.`)
      return answer
    } finally {
      setBusy(false)
    }
  }

  return (
    <Ec2Page
      activeHref="/vpc/vpn-connections"
      breadcrumbs={vpcBreadcrumbs(
        region,
        { text: 'VPN connections', href: `/vpc/vpn-connections?region=${region}` },
        { text: connection?.name || id, href: `/vpc/vpn-connections/${encodeURIComponent(id)}?region=${region}` },
      )}
      title={connection ? (connection.name ? `${connection.name} (${connection.id})` : connection.id) : id}
      description="A Site-to-Site VPN connection's gateways, routing and static routes."
      flash={flash}
      error={error}
      errorHeader="Could not read the VPN connection"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button variant="primary" disabled={!connection} onClick={() => setModal('add-route')}>Add route</Button>
        </SpaceBetween>
      }
    >
      {connection ? (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Details</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">VPN connection ID</Box>
                <Box>{connection.id}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Name</Box>
                <Box>{text(connection.name)}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">State</Box>
                <StatusIndicator type={stateType(connection.state)}>{text(connection.state)}</StatusIndicator>
              </div>
              <div>
                <Box variant="awsui-key-label">Type</Box>
                <Box>{text(connection.type)}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Category</Box>
                <Box>{text(connection.category)}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Customer gateway</Box>
                <Box>{text(connection.customerGatewayId)}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Virtual private gateway</Box>
                <Box>{text(connection.vpnGatewayId)}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Transit gateway</Box>
                <Box>{text(connection.transitGatewayId)}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Routing</Box>
                <Box>{connection.staticRoutesOnly ? 'Static' : 'Dynamic'}</Box>
              </div>
            </ColumnLayout>
          </Container>
          <ConsoleTable
            tableId="ec2-vpn-connection-routes"
            items={connection.routes}
            itemNoun="routes"
            trackBy={(item) => item.cidr}
            header={<Header counter={`(${connection.routes.length})`}>Static routes</Header>}
            columnDefinitions={[
              { id: 'cidr', header: 'Destination CIDR block', cell: (item) => item.cidr },
              { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
              {
                id: 'actions',
                header: '',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    disabled={busy}
                    onClick={() => act('delete-vpn-connection-route', { VpnConnectionId: connection.id, DestinationCidrBlock: item.cidr }, 'delete the VPN route')}
                  >
                    Delete
                  </Button>
                ),
              },
            ]}
            empty={<Box textAlign="center">No static routes on this VPN connection.</Box>}
          />
          <Container header={<Header variant="h2">Tags</Header>}>
            <TagsPanel account={account} region={region} resourceId={connection.id} tags={connection.tags || []} reload={load} addFlash={addFlash} />
          </Container>
        </SpaceBetween>
      ) : (
        <Box>{loading ? 'Reading the VPN connection…' : 'The VPN connection could not be read.'}</Box>
      )}
      {modal === 'add-route' && connection && (
        <CreateModal
          header="Add static route"
          submitLabel="Add route"
          busy={busy}
          fields={[{ name: 'DestinationCidrBlock', label: 'Destination CIDR block', required: true, placeholder: '10.0.0.0/16', validate: cidr4Error }]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('create-vpn-connection-route', { VpnConnectionId: connection.id, DestinationCidrBlock: values.DestinationCidrBlock }, 'create the VPN route')}
        />
      )}
    </Ec2Page>
  )
}

export function EC2VpnGateways() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-vpn-gateways', parseVpnGateways)
  const [vpcs, setVpcs] = useState([])
  const [tables, setTables] = useState([])
  const [modal, setModal] = useState('')
  const [vpcId, setVpcId] = useState('')
  const [routeTableId, setRouteTableId] = useState('')
  useEffect(() => {
    if (!account) return
    Promise.all([ec2Call(account, region, 'describe-vpcs'), ec2Call(account, region, 'describe-route-tables')]).then(([vpcAnswer, tableAnswer]) => {
      if (vpcAnswer.ok) setVpcs(parseVpcs(vpcAnswer.result))
      if (tableAnswer.ok) setTables(parseRouteTables(tableAnswer.result))
    })
  }, [account, region])
  const gateway = selected[0]
  return (
    <Ec2Page
      activeHref="/vpc/vpn-gateways"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'VPN gateways', href: `/vpc/vpn-gateways?region=${region}` })}
      title="VPN gateways"
      description={`VPN gateways in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read VPN gateways"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button
            disabled={selected.length !== 1}
            onClick={() => {
              setVpcId(gateway?.vpcId || vpcs[0]?.id || '')
              setModal(gateway?.vpcId ? 'detach' : 'attach')
            }}
          >
            {gateway?.vpcId ? 'Detach from VPC' : 'Attach to VPC'}
          </Button>
          <Button disabled={selected.length !== 1} onClick={() => { setRouteTableId(tables[0]?.id || ''); setModal('enable-propagation') }}>Enable VGW route propagation</Button>
          <Button disabled={selected.length !== 1} onClick={() => { setRouteTableId(tables[0]?.id || ''); setModal('disable-propagation') }}>Disable VGW route propagation</Button>
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete VPN gateway</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create VPN gateway</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-vpn-gateways"
        items={rows}
        itemNoun="VPN gateways"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'VPN gateway ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/vpn-gateways/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'type', header: 'Type', cell: (item) => text(item.type) },
          { id: 'vpc', header: 'VPC ID', cell: (item) => text(item.vpcId) },
          { id: 'asn', header: 'ASN', cell: (item) => text(item.amazonSideAsn) },
        ]}
        header={<Header counter={`(${rows.length})`}>VPN gateways</Header>}
        empty={<Box textAlign="center">No VPN gateways in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create VPN gateway"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'Type', label: 'Type', type: 'select', options: optionsOf(['ipsec.1']), default: 'ipsec.1' },
            { name: 'AvailabilityZone', label: 'Availability Zone' },
            { name: 'AmazonSideAsn', label: 'Amazon side ASN', default: '64512' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-vpn-gateway', values, 'create the VPN gateway')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {(modal === 'attach' || modal === 'detach') && gateway && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={modal === 'attach' ? 'Attach VPN gateway to VPC' : 'Detach VPN gateway from VPC'}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={() => act(modal === 'attach' ? 'attach-vpn-gateway' : 'detach-vpn-gateway', { VpnGatewayId: gateway.id, VpcId: vpcId }, modal === 'attach' ? 'attach the VPN gateway' : 'detach the VPN gateway')}>
                  {modal === 'attach' ? 'Attach' : 'Detach'}
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="VPC">
            <Select
              selectedOption={optionFor(vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })), vpcId)}
              options={vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id }))}
              onChange={({ detail }) => setVpcId(detail.selectedOption?.value || '')}
              ariaLabel="VPC"
            />
          </FormField>
        </Modal>
      )}
      {(modal === 'enable-propagation' || modal === 'disable-propagation') && gateway && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={modal === 'enable-propagation' ? 'Enable VGW route propagation' : 'Disable VGW route propagation'}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={() => act(modal === 'enable-propagation' ? 'enable-vgw-route-propagation' : 'disable-vgw-route-propagation', { GatewayId: gateway.id, RouteTableId: routeTableId }, modal === 'enable-propagation' ? 'enable route propagation' : 'disable route propagation')}>
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Route table">
            <Select
              selectedOption={optionFor(tables.map((table) => ({ label: table.name || table.id, value: table.id })), routeTableId)}
              options={tables.map((table) => ({ label: table.name || table.id, value: table.id }))}
              onChange={({ detail }) => setRouteTableId(detail.selectedOption?.value || '')}
              ariaLabel="Route table"
            />
          </FormField>
        </Modal>
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete VPN gateway"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'vpn-gateway', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-vpn-gateway', { VpnGatewayId: item.id }, 'delete the VPN gateway')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected VPN gateway(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2CustomerGateways() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource('describe-customer-gateways', parseCustomerGateways)
  const [modal, setModal] = useState('')
  return (
    <Ec2Page
      activeHref="/vpc/customer-gateways"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Customer gateways', href: `/vpc/customer-gateways?region=${region}` })}
      title="Customer gateways"
      description={`Customer gateways in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read customer gateways"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete customer gateway</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create customer gateway</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-customer-gateways"
        items={rows}
        itemNoun="customer gateways"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Customer gateway ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/customer-gateways/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          { id: 'ip', header: 'IP address', cell: (item) => item.ipAddress },
          { id: 'bgp', header: 'BGP ASN', cell: (item) => text(item.bgpAsn) },
          { id: 'type', header: 'Type', cell: (item) => text(item.type) },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
        ]}
        header={<Header counter={`(${rows.length})`}>Customer gateways</Header>}
        empty={<Box textAlign="center">No customer gateways in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create customer gateway"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'Type', label: 'Type', type: 'select', options: optionsOf(['ipsec.1']), default: 'ipsec.1' },
            { name: 'BgpAsn', label: 'BGP ASN', default: '65000' },
            { name: 'IpAddress', label: 'IP address', required: true, placeholder: '203.0.113.9', validate: ipv4Error },
            { name: 'DeviceName', label: 'Device name' },
            { name: 'CertificateArn', label: 'Certificate ARN' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-customer-gateway', values, 'create the customer gateway')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete customer gateway"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-customer-gateway', { CustomerGatewayId: item.id }, 'delete the customer gateway')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected customer gateway(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2FlowLogs() {
  const { region, rows, loading, error, load, flash, selected, setSelected, act, busy } = useResource('describe-flow-logs', parseFlowLogs)
  const [modal, setModal] = useState('')
  const [viewing, setViewing] = useState(null)
  return (
    <Ec2Page
      activeHref="/vpc/flow-logs"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Flow logs', href: `/vpc/flow-logs?region=${region}` })}
      title="Flow logs"
      description={`VPC flow logs in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read flow logs"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete flow log</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create flow log</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-flow-logs"
        items={rows}
        itemNoun="flow logs"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Flow log ID',
            cell: (item) => (
              <Link onFollow={() => setViewing(item)}>{item.id}</Link>
            ),
          },
          { id: 'resource', header: 'Resource ID', cell: (item) => item.resourceId },
          { id: 'type', header: 'Traffic type', cell: (item) => text(item.trafficType) },
          { id: 'destination', header: 'Destination', cell: (item) => `${text(item.destinationType)} · ${text(item.destination)}` },
          { id: 'status', header: 'Status', cell: (item) => <StatusIndicator type={stateType(item.status)}>{text(item.status)}</StatusIndicator> },
          { id: 'created', header: 'Creation time', cell: (item) => stamp(item.creationTime) },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <Button variant="inline-link" onClick={() => setViewing(item)}>View details</Button>
            ),
          },
        ]}
        header={<Header counter={`(${rows.length})`}>Flow logs</Header>}
        empty={<Box textAlign="center">No flow logs in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create flow log"
          submitLabel="Create flow log"
          busy={busy}
          fields={[
            { name: 'ResourceIds', label: 'Resource IDs', required: true, placeholder: 'vpc-…, subnet-…, eni-…' },
            { name: 'ResourceType', label: 'Resource type', type: 'select', options: optionsOf(['VPC', 'Subnet', 'NetworkInterface']), default: 'VPC' },
            { name: 'TrafficType', label: 'Traffic type', type: 'select', options: optionsOf(['ALL', 'ACCEPT', 'REJECT']), default: 'ALL' },
            { name: 'LogDestinationType', label: 'Destination type', type: 'select', options: optionsOf(['cloud-watch-logs', 's3']), default: 'cloud-watch-logs' },
            { name: 'LogDestination', label: 'Log destination' },
            { name: 'LogGroupName', label: 'Log group name' },
            { name: 'DeliverLogsPermissionArn', label: 'Delivery role ARN' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-flow-logs', values, 'create the flow log')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {viewing && (
        <Modal
          visible
          onDismiss={() => setViewing(null)}
          header={`Flow log · ${viewing.id}`}
          footer={
            <Box float="right">
              <Button variant="primary" onClick={() => setViewing(null)}>Close</Button>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Alert type="info">
              The flow log record is stored by the emulator; log entries are not delivered to CloudWatch Logs or S3, so there are no events to page through here.
            </Alert>
            <ColumnLayout columns={2} variant="text-grid">
              <div><Box variant="awsui-key-label">Flow log ID</Box><Box>{viewing.id}</Box></div>
              <div><Box variant="awsui-key-label">Resource ID</Box><Box>{text(viewing.resourceId)}</Box></div>
              <div><Box variant="awsui-key-label">Traffic type</Box><Box>{text(viewing.trafficType)}</Box></div>
              <div><Box variant="awsui-key-label">Destination</Box><Box>{text(viewing.destinationType)} · {text(viewing.destination)}</Box></div>
              <div><Box variant="awsui-key-label">Log format</Box><Box>{text(viewing.logFormat)}</Box></div>
              <div><Box variant="awsui-key-label">Status</Box><Box>{text(viewing.status)}</Box></div>
              <div><Box variant="awsui-key-label">Creation time</Box><Box>{stamp(viewing.creationTime)}</Box></div>
            </ColumnLayout>
          </SpaceBetween>
        </Modal>
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete flow log"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            const answer = await act('delete-flow-logs', { FlowLogIds: selected.map((item) => item.id).join(',') }, 'delete the flow logs')
            if (answer?.ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected flow log(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}
