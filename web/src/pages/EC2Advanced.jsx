// Amazon EC2 advanced pages: network interfaces, transit gateways and Verified Access.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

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
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import ConsoleTable from '../components/ConsoleTable'
import { PolicyEditor } from '../components/PolicyEditor'
import { useSession } from '../context'
import {
  parseInstances,
  parseNetworkInterfaces,
  parseSubnets,
  parseTransitGatewayAssociations,
  parseTransitGatewayAttachments,
  parseTransitGatewayPropagations,
  parseTransitGatewayRouteTables,
  parseTransitGatewayRoutes,
  parseTransitGateways,
  parseVpcs,
  parseVerifiedAccessEndpoints,
  parseVerifiedAccessGroups,
  parseVerifiedAccessInstances,
  parseVerifiedAccessLogging,
  parseVerifiedAccessTrustProviders,
} from './ec2Data'
import {
  ConfirmModal,
  CreateModal,
  Ec2Page,
  TagsActionButton,
  TagsPanel,
  ec2Breadcrumbs,
  vpcBreadcrumbs,
  ec2Call,
  firstOf,
  optionFor,
  optionsOf,
  text,
  useFlash as useStateFlash,
  useResource,
} from './ec2Shared'
import { blockedDelete, blockerText, verifiedAccessBlockers } from './vpcDelete'

const stateType = (state) => {
  const value = String(state || '').toLowerCase()
  if (['available', 'associated', 'active', 'attached', 'in-use', 'issued', 'complete', 'passed', 'ok', 'enabled'].includes(value)) return 'success'
  if (['pending', 'modifying', 'updating', 'in-progress', 'associating', 'disassociating', 'disabling', 'enabling', 'deleting', 'available'].includes(value)) return 'in-progress'
  if (['deleted', 'failed', 'error', 'blackhole', 'disabled', 'revoked', 'disassociated', 'detached'].includes(value)) return 'error'
  return 'info'
}

const cap = (value) => String(value || '').replace(/^./, (char) => char.toUpperCase())

// ---------------------------------------------------------------------------
// Network interfaces
// ---------------------------------------------------------------------------

export function EC2NetworkInterfaces() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, selected, setSelected, act, busy } = useResource(
    'describe-network-interfaces',
    parseNetworkInterfaces,
  )
  const [subnets, setSubnets] = useState([])
  const [instances, setInstances] = useState([])
  const [modal, setModal] = useState('')
  const [attachForm, setAttachForm] = useState({ InstanceId: '', DeviceIndex: '1' })

  useEffect(() => {
    if (!account) return
    Promise.all([
      ec2Call(account, region, 'describe-subnets'),
      ec2Call(account, region, 'describe-instances'),
    ]).then(([subnetAnswer, instanceAnswer]) => {
      if (subnetAnswer.ok) setSubnets(parseSubnets(subnetAnswer.result))
      if (instanceAnswer.ok) setInstances(parseInstances(instanceAnswer.result))
    })
  }, [account, region])

  const interfaceRow = selected[0]
  const instanceOptions = instances.map((instance) => ({ label: `${instance.name || instance.id} · ${instance.state}`, value: instance.id }))
  const instanceById = useMemo(
    () => Object.fromEntries(instances.map((instance) => [instance.id, instance])),
    [instances],
  )
  const attachedSelected = selected.some((item) => Boolean(item.attachment))
  const attachedCounts = useMemo(() => {
    const counts = {}
    for (const row of rows) {
      const instanceId = row.attachment?.instanceId
      if (instanceId) counts[instanceId] = (counts[instanceId] || 0) + 1
    }
    return counts
  }, [rows])

  return (
    <Ec2Page
      activeHref="/ec2/network-interfaces"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Network interfaces', href: `/ec2/network-interfaces?region=${region}` })}
      title="Network interfaces"
      description={`Network interfaces in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read network interfaces"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            disabled={selected.length !== 1 || Boolean(interfaceRow?.attachment)}
            onClick={() => {
              setAttachForm({ InstanceId: instances[0]?.id || '', DeviceIndex: '1' })
              setModal('attach')
            }}
          >
            Attach
          </Button>
          <Button disabled={selected.length === 0 || attachedSelected} onClick={() => setModal('delete')}>Delete</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create network interface</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-network-interfaces"
        items={rows}
        paginated
        itemNoun="network interfaces"
        filterPlaceholder="Filter network interfaces"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'id', header: 'Network interface ID', cell: (item) => item.id },
          { id: 'status', header: 'Status', cell: (item) => <StatusIndicator type={stateType(item.status)}>{text(item.status)}</StatusIndicator> },
          { id: 'description', header: 'Description', cell: (item) => text(item.description) },
          { id: 'subnet', header: 'Subnet ID', cell: (item) => text(item.subnetId) },
          { id: 'vpc', header: 'VPC ID', cell: (item) => text(item.vpcId) },
          { id: 'privateIp', header: 'Private IPv4', cell: (item) => text(item.privateIp) },
          { id: 'type', header: 'Interface type', cell: (item) => text(item.interfaceType) },
          {
            id: 'groups',
            header: 'Security groups',
            cell: (item) => item.groups?.map((group) => group.name || group.id).join(', ') || '\u2014',
          },
          {
            id: 'instance',
            header: 'Attached instance',
            cell: (item) =>
              item.attachment?.instanceId ? (
                <Link onFollow={() => navigate(`/ec2/instances/${encodeURIComponent(item.attachment.instanceId)}?region=${region}`)}>
                  {item.attachment.instanceId}
                </Link>
              ) : (
                '\u2014'
              ),
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => {
              const primary = item.attachment?.deviceIndex === '0'
              const only = item.attachment?.instanceId
                ? (attachedCounts[item.attachment.instanceId] || 0) <= 1
                : false
              const attachedInstance = item.attachment?.instanceId ? instanceById[item.attachment.instanceId] : null
              const running = attachedInstance && ['running', 'pending', 'stopping'].includes(String(attachedInstance.state || '').toLowerCase())
              const blocked = primary || only || running
              const reason = primary ? 'Primary interface' : only ? 'Only interface' : running ? `Instance ${attachedInstance.state}` : ''
              return (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    variant="inline-link"
                    disabled={busy || !item.attachment?.id || blocked}
                    onClick={() => act('detach-network-interface', { AttachmentId: item.attachment.id }, 'detach the network interface')}
                  >
                    Detach
                  </Button>
                  {blocked && item.attachment?.id && <Box color="text-body-secondary">{reason}</Box>}
                </SpaceBetween>
              )
            },
          },
        ]}
        header={<Header counter={`(${rows.length})`}>Network interfaces</Header>}
        empty={<Box textAlign="center">No network interfaces in this Region.</Box>}
      />

      {modal === 'create' && (
        <CreateModal
          header="Create network interface"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'SubnetId', label: 'Subnet', type: 'select', required: true, options: subnets.map((subnet) => ({ label: `${subnet.name || subnet.id} · ${subnet.cidr}`, value: subnet.id })) },
            { name: 'Description', label: 'Description' },
            { name: 'SecurityGroupIds', label: 'Security groups', placeholder: 'sg-…, sg-…' },
            { name: 'PrivateIpAddress', label: 'Private IPv4 address' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-network-interface', values, 'create the network interface')
            if (answer?.ok) setModal('')
          }}
        />
      )}

      {modal === 'attach' && interfaceRow && (
        <CreateModal
          header={`Attach network interface · ${interfaceRow.id}`}
          submitLabel="Attach"
          busy={busy}
          initial={attachForm}
          fields={[
            { name: 'InstanceId', label: 'Instance', type: 'select', required: true, options: instanceOptions },
            { name: 'DeviceIndex', label: 'Device index', default: '1' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('attach-network-interface', { NetworkInterfaceId: interfaceRow.id, ...values }, 'attach the network interface')}
        />
      )}

      {modal === 'delete' && (
        <ConfirmModal
          header="Delete network interfaces"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-network-interface', { NetworkInterfaceId: item.id }, 'delete the network interface')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected network interface(s)? Detach them first.
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Transit gateways
// ---------------------------------------------------------------------------

export function EC2TransitGateways() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource(
    'describe-transit-gateways',
    parseTransitGateways,
  )
  const [modal, setModal] = useState('')
  return (
    <Ec2Page
      activeHref="/vpc/transit-gateways"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Transit Gateways', href: `/vpc/transit-gateways?region=${region}` })}
      title="Transit Gateways"
      description={`Transit Gateways in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read Transit Gateways"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button disabled={selected.length === 0} onClick={() => setModal('delete')}>Delete Transit Gateway</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create Transit Gateway</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-transit-gateways"
        items={rows}
        paginated
        itemNoun="Transit Gateways"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Transit Gateway ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/vpc/transit-gateways/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
          },
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'description', header: 'Description', cell: (item) => text(item.description) },
          { id: 'asn', header: 'Amazon side ASN', cell: (item) => text(item.amazonSideAsn) },
          { id: 'created', header: 'Created', cell: (item) => text(item.createTime) },
        ]}
        header={<Header counter={`(${rows.length})`}>Transit Gateways</Header>}
        empty={<Box textAlign="center">No Transit Gateways in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create Transit Gateway"
          submitLabel="Create Transit Gateway"
          busy={busy}
          fields={[
            { name: 'Description', label: 'Description' },
            { name: 'AmazonSideAsn', label: 'Amazon side ASN', default: '64512' },
            { name: 'DefaultRouteTableAssociation', label: 'Default route table association', type: 'select', options: optionsOf(['enable', 'disable']), default: 'enable' },
            { name: 'DefaultRouteTablePropagation', label: 'Default route table propagation', type: 'select', options: optionsOf(['enable', 'disable']), default: 'enable' },
            { name: 'DnsSupport', label: 'DNS support', type: 'select', options: optionsOf(['enable', 'disable']), default: 'enable' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-transit-gateway', values, 'create the Transit Gateway')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmModal
          header="Delete Transit Gateway"
          confirmLabel="Delete Transit Gateway"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            if (await blockedDelete(account, region, 'tgw', selected, addFlash)) return
            let ok = true
            for (const item of selected) {
              const answer = await act('delete-transit-gateway', { TransitGatewayId: item.id }, 'delete the Transit Gateway')
              if (!answer?.ok) ok = false
            }
            if (ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Delete {selected.length} selected Transit Gateway(s)?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2TransitGatewayDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const { account, region } = useSession()
  const [flash, addFlash] = useStateFlash()
  const [gateway, setGateway] = useState(null)
  const [attachments, setAttachments] = useState([])
  const [vpcAttachments, setVpcAttachments] = useState([])
  const [routeTables, setRouteTables] = useState([])
  const [vpcs, setVpcs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [activeTable, setActiveTable] = useState(null)
  const [routes, setRoutes] = useState([])
  const [associations, setAssociations] = useState([])
  const [propagations, setPropagations] = useState([])
  const [routeForm, setRouteForm] = useState({ DestinationCidrBlock: '', TransitGatewayAttachmentId: '', Blackhole: false })
  const [subnetEdit, setSubnetEdit] = useState({ id: '', AddSubnetIds: '', RemoveSubnetIds: '' })
  const [assocForm, setAssocForm] = useState({ TransitGatewayRouteTableId: '', TransitGatewayAttachmentId: '' })

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const filters = JSON.stringify([{ Name: 'transit-gateway-id', Values: [id] }])
      const [gatewayAnswer, attachmentAnswer, vpcAnswer, tableAnswer, vpcsAnswer] = await Promise.all([
        ec2Call(account, region, 'describe-transit-gateways', { TransitGatewayIds: id }),
        ec2Call(account, region, 'describe-transit-gateway-attachments', { Filters: filters }),
        ec2Call(account, region, 'describe-transit-gateway-vpc-attachments', { Filters: filters }),
        ec2Call(account, region, 'describe-transit-gateway-route-tables', { Filters: filters }),
        ec2Call(account, region, 'describe-vpcs'),
      ])
      if (!gatewayAnswer.ok) {
        setError(gatewayAnswer.error)
        setGateway(null)
      } else {
        setGateway(parseTransitGateways(gatewayAnswer.result)[0] || null)
        setError('')
      }
      setAttachments(attachmentAnswer.ok ? parseTransitGatewayAttachments(attachmentAnswer.result) : [])
      setVpcAttachments(vpcAnswer.ok ? parseTransitGatewayAttachments(vpcAnswer.result) : [])
      setRouteTables(tableAnswer.ok ? parseTransitGatewayRouteTables(tableAnswer.result) : [])
      setVpcs(vpcsAnswer.ok ? parseVpcs(vpcsAnswer.result) : [])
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

  const combinedAttachments = useMemo(() => {
    const byId = new Map()
    for (const entry of attachments) byId.set(entry.id, entry)
    for (const entry of vpcAttachments) {
      const existing = byId.get(entry.id) || {}
      byId.set(entry.id, { ...existing, ...entry, subnets: entry.subnets?.length ? entry.subnets : existing.subnets || [] })
    }
    return [...byId.values()]
  }, [attachments, vpcAttachments])

  const attachmentOptions = combinedAttachments.map((entry) => ({
    label: `${entry.id} · ${entry.vpcId || entry.resourceId || entry.state}`,
    value: entry.id,
  }))

  const openRoutes = async (table) => {
    setActiveTable(table)
    const answer = await ec2Call(account, region, 'search-transit-gateway-routes', { TransitGatewayRouteTableId: table.id })
    setRoutes(answer.ok ? parseTransitGatewayRoutes(answer.result) : [])
    setRouteForm({ DestinationCidrBlock: '', TransitGatewayAttachmentId: attachmentOptions[0]?.value || '', Blackhole: false })
    setModal('routes')
  }

  const openAssociations = async (table) => {
    setActiveTable(table)
    const answer = await ec2Call(account, region, 'get-transit-gateway-route-table-associations', { TransitGatewayRouteTableId: table.id })
    setAssociations(answer.ok ? parseTransitGatewayAssociations(answer.result) : [])
    setModal('associations')
  }

  const openPropagations = async (table) => {
    setActiveTable(table)
    const answer = await ec2Call(account, region, 'get-transit-gateway-route-table-propagations', { TransitGatewayRouteTableId: table.id })
    setPropagations(answer.ok ? parseTransitGatewayPropagations(answer.result) : [])
    setModal('propagations')
  }

  return (
    <Ec2Page
      activeHref="/vpc/transit-gateways"
      breadcrumbs={vpcBreadcrumbs(
        region,
        { text: 'Transit Gateways', href: `/vpc/transit-gateways?region=${region}` },
        { text: gateway?.name || id, href: `/vpc/transit-gateways/${encodeURIComponent(id)}?region=${region}` },
      )}
      title={gateway ? `${gateway.name ? `${gateway.name} (${gateway.id})` : gateway.id}` : id}
      description="Transit Gateway details, VPC attachments and route tables."
      flash={flash}
      error={error}
      errorHeader="Could not read the Transit Gateway"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            onClick={() => {
              setModal('edit-description')
            }}
          >
            Edit description
          </Button>
          <Button
            onClick={() => {
              setSubnetEdit({ id: '', AddSubnetIds: '', RemoveSubnetIds: '' })
              setModal('create-attachment')
            }}
          >
            Create VPC attachment
          </Button>
          <Button
            onClick={() => act('create-transit-gateway-route-table', { TransitGatewayId: id }, 'create the route table')}
          >
            Create route table
          </Button>
        </SpaceBetween>
      }
    >
      {gateway ? (
        <Tabs
          tabs={[
            {
              id: 'details',
              label: 'Details',
              content: (
                <Container header={<Header variant="h2">Transit Gateway details</Header>}>
                  <ColumnLayout columns={3} variant="text-grid">
                    <div>
                      <Box variant="awsui-key-label">Transit Gateway ID</Box>
                      <CopyToClipboard copyButtonAriaLabel="Copy Transit Gateway ID" textToCopy={gateway.id} />
                    </div>
                    <div>
                      <Box variant="awsui-key-label">State</Box>
                      <StatusIndicator type={stateType(gateway.state)}>{text(gateway.state)}</StatusIndicator>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Description</Box>
                      <Box>{text(gateway.description)}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Amazon side ASN</Box>
                      <Box>{text(gateway.amazonSideAsn)}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Default route table association</Box>
                      <Box>{text(gateway.defaultAssociation)}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Default route table propagation</Box>
                      <Box>{text(gateway.defaultPropagation)}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Owner</Box>
                      <Box>{text(gateway.ownerId)}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Created</Box>
                      <Box>{text(gateway.createTime)}</Box>
                    </div>
                  </ColumnLayout>
                </Container>
              ),
            },
            {
              id: 'attachments',
              label: 'Attachments',
              content: (
                <ConsoleTable
                  tableId="ec2-tgw-attachments"
                  items={combinedAttachments}
                  itemNoun="attachments"
                  trackBy={(item) => item.id}
                  loading={loading}
                  columnDefinitions={[
                    { id: 'id', header: 'Attachment ID', cell: (item) => item.id },
                    { id: 'vpc', header: 'VPC ID', cell: (item) => text(item.vpcId) },
                    { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
                    { id: 'subnets', header: 'Subnets', cell: (item) => (item.subnets || []).join(', ') || '\u2014' },
                    { id: 'association', header: 'Route table', cell: (item) => text(item.association?.routeTableId) },
                    {
                      id: 'actions',
                      header: '',
                      cell: (item) => (
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={() => {
                              const entry = combinedAttachments.find((rows) => rows.id === item.id)
                              setSubnetEdit({ id: entry?.id || item.id, AddSubnetIds: '', RemoveSubnetIds: (entry?.subnets || []).join(',') })
                              setModal('modify-attachment')
                            }}
                          >
                            Modify subnets
                          </Button>
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={() => act('delete-transit-gateway-vpc-attachment', { TransitGatewayAttachmentId: item.id }, 'delete the attachment')}
                          >
                            Delete
                          </Button>
                        </SpaceBetween>
                      ),
                    },
                  ]}
                  header={<Header counter={`(${combinedAttachments.length})`}>Attachments</Header>}
                  empty={<Box textAlign="center">No attachments.</Box>}
                />
              ),
            },
            {
              id: 'route-tables',
              label: 'Route tables',
              content: (
                <ConsoleTable
                  tableId="ec2-tgw-route-tables"
                  items={routeTables}
                  itemNoun="route tables"
                  trackBy={(item) => item.id}
                  loading={loading}
                  columnDefinitions={[
                    { id: 'id', header: 'Route table ID', cell: (item) => item.id },
                    { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
                    { id: 'assoc', header: 'Default association', cell: (item) => (item.defaultAssociation ? 'Yes' : 'No') },
                    { id: 'prop', header: 'Default propagation', cell: (item) => (item.defaultPropagation ? 'Yes' : 'No') },
                    {
                      id: 'actions',
                      header: '',
                      cell: (item) => (
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button variant="inline-link" onClick={() => openRoutes(item)}>Routes</Button>
                          <Button variant="inline-link" onClick={() => openAssociations(item)}>Associations</Button>
                          <Button variant="inline-link" onClick={() => openPropagations(item)}>Propagations</Button>
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={() => {
                              setAssocForm({ TransitGatewayRouteTableId: item.id, TransitGatewayAttachmentId: attachmentOptions[0]?.value || '' })
                              setModal('associate')
                            }}
                          >
                            Associate
                          </Button>
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={() => {
                              setAssocForm({ TransitGatewayRouteTableId: item.id, TransitGatewayAttachmentId: attachmentOptions[0]?.value || '' })
                              setModal('disassociate')
                            }}
                          >
                            Disassociate
                          </Button>
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={() => {
                              setAssocForm({ TransitGatewayRouteTableId: item.id, TransitGatewayAttachmentId: attachmentOptions[0]?.value || '' })
                              setModal('enable-propagation')
                            }}
                          >
                            Enable propagation
                          </Button>
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={() => {
                              setAssocForm({ TransitGatewayRouteTableId: item.id, TransitGatewayAttachmentId: attachmentOptions[0]?.value || '' })
                              setModal('disable-propagation')
                            }}
                          >
                            Disable propagation
                          </Button>
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={() => act('delete-transit-gateway-route-table', { TransitGatewayRouteTableId: item.id }, 'delete the route table')}
                          >
                            Delete
                          </Button>
                        </SpaceBetween>
                      ),
                    },
                  ]}
                  header={<Header counter={`(${routeTables.length})`}>Route tables</Header>}
                  empty={<Box textAlign="center">No route tables.</Box>}
                />
              ),
            },
          ]}
        />
      ) : (
        <Box>{loading ? 'Reading Transit Gateway…' : 'The Transit Gateway could not be read.'}</Box>
      )}

      {modal === 'edit-description' && (
        <CreateModal
          header="Edit Transit Gateway description"
          submitLabel="Save"
          busy={busy}
          initial={{ Description: gateway?.description || '' }}
          fields={[{ name: 'Description', label: 'Description' }]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('modify-transit-gateway', { TransitGatewayId: id, Description: values.Description }, 'update the description')}
        />
      )}

      {modal === 'create-attachment' && (
        <CreateModal
          header="Create VPC attachment"
          submitLabel="Create attachment"
          busy={busy}
          fields={[
            { name: 'VpcId', label: 'VPC', type: 'select', required: true, options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })) },
            { name: 'SubnetIds', label: 'Subnet IDs', required: true, placeholder: 'subnet-…, subnet-…' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('create-transit-gateway-vpc-attachment', { TransitGatewayId: id, ...values }, 'create the VPC attachment')}
        />
      )}

      {modal === 'modify-attachment' && (
        <CreateModal
          header={`Modify attachment · ${subnetEdit.id}`}
          submitLabel="Modify"
          busy={busy}
          initial={subnetEdit}
          fields={[
            { name: 'AddSubnetIds', label: 'Add subnet IDs', placeholder: 'subnet-…' },
            { name: 'RemoveSubnetIds', label: 'Remove subnet IDs', placeholder: 'subnet-…' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('modify-transit-gateway-vpc-attachment', { TransitGatewayAttachmentId: subnetEdit.id, ...values }, 'modify the attachment')}
        />
      )}

      {modal === 'routes' && activeTable && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={`Routes · ${activeTable.id}`}
          footer={<Box float="right"><Button variant="link" onClick={() => setModal('')}>Close</Button></Box>}
        >
          <SpaceBetween size="m">
            <SpaceBetween direction="horizontal" size="xs">
              <Input value={routeForm.DestinationCidrBlock} placeholder="10.0.0.0/16" onChange={({ detail }) => setRouteForm((current) => ({ ...current, DestinationCidrBlock: detail.value }))} ariaLabel="Destination CIDR" />
              <Select
                selectedOption={optionFor(attachmentOptions, routeForm.TransitGatewayAttachmentId)}
                options={attachmentOptions}
                onChange={({ detail }) => setRouteForm((current) => ({ ...current, TransitGatewayAttachmentId: detail.selectedOption?.value || '' }))}
                ariaLabel="Attachment"
              />
              <Button
                variant="primary"
                loading={busy}
                onClick={async () => {
                  const answer = await ec2Call(account, region, 'create-transit-gateway-route', {
                    TransitGatewayRouteTableId: activeTable.id,
                    DestinationCidrBlock: routeForm.DestinationCidrBlock,
                    TransitGatewayAttachmentId: routeForm.TransitGatewayAttachmentId,
                    Blackhole: routeForm.Blackhole ? 'true' : 'false',
                  })
                  if (answer.ok) {
                    addFlash('success', 'Route created.')
                    const refreshed = await ec2Call(account, region, 'search-transit-gateway-routes', { TransitGatewayRouteTableId: activeTable.id })
                    setRoutes(refreshed.ok ? parseTransitGatewayRoutes(refreshed.result) : [])
                  } else {
                    addFlash('error', `Could not create the route: ${answer.error}.`)
                  }
                }}
              >
                Add route
              </Button>
            </SpaceBetween>
            <ConsoleTable
              tableId="ec2-tgw-routes"
              items={routes}
              itemNoun="routes"
              trackBy={(item) => item.id}
              columnDefinitions={[
                { id: 'cidr', header: 'Destination CIDR', cell: (item) => item.destinationCidr },
                { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
                { id: 'type', header: 'Type', cell: (item) => text(item.type) },
                { id: 'attachment', header: 'Attachment', cell: (item) => text(item.attachmentId) },
                {
                  id: 'actions',
                  header: '',
                  cell: (item) => (
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={async () => {
                        const answer = await ec2Call(account, region, 'delete-transit-gateway-route', {
                          TransitGatewayRouteTableId: activeTable.id,
                          DestinationCidrBlock: item.destinationCidr,
                        })
                        if (answer.ok) {
                          addFlash('success', 'Route deleted.')
                          const refreshed = await ec2Call(account, region, 'search-transit-gateway-routes', { TransitGatewayRouteTableId: activeTable.id })
                          setRoutes(refreshed.ok ? parseTransitGatewayRoutes(refreshed.result) : [])
                        } else {
                          addFlash('error', `Could not delete the route: ${answer.error}.`)
                        }
                      }}
                    >
                      Delete
                    </Button>
                  ),
                },
              ]}
              empty={<Box textAlign="center">No routes in this table.</Box>}
            />
          </SpaceBetween>
        </Modal>
      )}

      {modal === 'associations' && activeTable && (
        <Modal visible onDismiss={() => setModal('')} header={`Associations · ${activeTable.id}`}>
          <ConsoleTable
            tableId="ec2-tgw-route-table-associations"
            items={associations}
            itemNoun="associations"
            trackBy={(item) => item.attachmentId}
            columnDefinitions={[
              { id: 'attachment', header: 'Attachment ID', cell: (item) => item.attachmentId },
              { id: 'resource', header: 'Resource', cell: (item) => `${text(item.resourceType)} · ${text(item.resourceId)}` },
              { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
            ]}
            empty={<Box textAlign="center">No associations.</Box>}
          />
        </Modal>
      )}

      {modal === 'propagations' && activeTable && (
        <Modal visible onDismiss={() => setModal('')} header={`Propagations · ${activeTable.id}`}>
          <ConsoleTable
            tableId="ec2-tgw-route-table-propagations"
            items={propagations}
            itemNoun="propagations"
            trackBy={(item) => item.attachmentId}
            columnDefinitions={[
              { id: 'attachment', header: 'Attachment ID', cell: (item) => item.attachmentId },
              { id: 'resource', header: 'Resource', cell: (item) => `${text(item.resourceType)} · ${text(item.resourceId)}` },
              { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
            ]}
            empty={<Box textAlign="center">No propagations.</Box>}
          />
        </Modal>
      )}

      {(modal === 'associate' || modal === 'disassociate' || modal === 'enable-propagation' || modal === 'disable-propagation') && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={
            modal === 'associate'
              ? 'Associate attachment with route table'
              : modal === 'disassociate'
                ? 'Disassociate attachment from route table'
                : modal === 'enable-propagation'
                  ? 'Enable route table propagation'
                  : 'Disable route table propagation'
          }
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    act(
                      modal === 'associate'
                        ? 'associate-transit-gateway-route-table'
                        : modal === 'disassociate'
                          ? 'disassociate-transit-gateway-route-table'
                          : modal === 'enable-propagation'
                            ? 'enable-transit-gateway-route-table-propagation'
                            : 'disable-transit-gateway-route-table-propagation',
                      assocForm,
                      'update the route table association',
                    )
                  }
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Attachment">
            <Select
              selectedOption={optionFor(attachmentOptions, assocForm.TransitGatewayAttachmentId)}
              options={attachmentOptions}
              onChange={({ detail }) => setAssocForm((current) => ({ ...current, TransitGatewayAttachmentId: detail.selectedOption?.value || '' }))}
              ariaLabel="Attachment"
            />
          </FormField>
        </Modal>
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Verified Access
// ---------------------------------------------------------------------------

export function EC2VerifiedAccess() {
  const { account, region } = useSession()
  const [flash, addFlash] = useStateFlash()
  const [tab, setTab] = useState('instances')
  const [instances, setInstances] = useState([])
  const [providers, setProviders] = useState([])
  const [groups, setGroups] = useState([])
  const [endpoints, setEndpoints] = useState([])
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [activeInstance, setActiveInstance] = useState(null)
  const [activeGroup, setActiveGroup] = useState(null)
  const [activeEndpoint, setActiveEndpoint] = useState(null)
  const [tagTarget, setTagTarget] = useState(null)
  const [policy, setPolicy] = useState({ PolicyEnabled: false, PolicyDocument: '' })
  const [attachProvider, setAttachProvider] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [instanceAnswer, providerAnswer, groupAnswer, endpointAnswer, logAnswer] = await Promise.all([
        ec2Call(account, region, 'describe-verified-access-instances'),
        ec2Call(account, region, 'describe-verified-access-trust-providers'),
        ec2Call(account, region, 'describe-verified-access-groups'),
        ec2Call(account, region, 'describe-verified-access-endpoints'),
        ec2Call(account, region, 'describe-verified-access-instance-logging-configurations'),
      ])
      const firstError = [instanceAnswer, providerAnswer, groupAnswer, endpointAnswer, logAnswer].find((answer) => !answer.ok)
      setError(firstError ? firstError.error : '')
      setInstances(instanceAnswer.ok ? parseVerifiedAccessInstances(instanceAnswer.result) : [])
      setProviders(providerAnswer.ok ? parseVerifiedAccessTrustProviders(providerAnswer.result) : [])
      setGroups(groupAnswer.ok ? parseVerifiedAccessGroups(groupAnswer.result) : [])
      setEndpoints(endpointAnswer.ok ? parseVerifiedAccessEndpoints(endpointAnswer.result) : [])
      setLogs(logAnswer.ok ? parseVerifiedAccessLogging(logAnswer.result) : [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region])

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

  const instanceOptions = instances.map((entry) => ({ label: entry.description || entry.id, value: entry.id }))
  const providerOptions = providers.map((entry) => ({ label: `${entry.id} · ${entry.type}`, value: entry.id }))
  const groupOptions = groups.map((entry) => ({ label: entry.description || entry.id, value: entry.id }))
  const loggingByInstance = Object.fromEntries(logs.map((entry) => [entry.id, entry]))

  const deleteWithPrecheck = async (kind, item, operation, params, what) => {
    const blocks = verifiedAccessBlockers(kind, item, { instances, providers, groups, endpoints })
    if (blocks.length) {
      addFlash('error', `Cannot delete: ${blockerText(blocks)}.`)
      return
    }
    await act(operation, params, what)
  }

  const openPolicy = async (kind, record) => {
    const operation = kind === 'group' ? 'get-verified-access-group-policy' : 'get-verified-access-endpoint-policy'
    const params = kind === 'group' ? { VerifiedAccessGroupId: record.id } : { VerifiedAccessEndpointId: record.id }
    const answer = await ec2Call(account, region, operation, params)
    if (answer.ok) {
      setPolicy({
        PolicyEnabled: firstOf(answer.result?.policyEnabled) === 'true',
        PolicyDocument: firstOf(answer.result?.policyDocument),
      })
    } else {
      setPolicy({ PolicyEnabled: false, PolicyDocument: '' })
    }
    if (kind === 'group') setActiveGroup(record)
    else setActiveEndpoint(record)
    setModal(kind === 'group' ? 'group-policy' : 'endpoint-policy')
  }

  return (
    <Ec2Page
      activeHref="/vpc/verified-access"
      breadcrumbs={vpcBreadcrumbs(region, { text: 'Verified Access', href: `/vpc/verified-access?region=${region}` })}
      title="Verified Access"
      description="Verified Access instances, trust providers, groups, endpoints and logging configuration."
      flash={flash}
      error={error}
      errorHeader="Could not read Verified Access"
      actions={<Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />}
    >
      <Tabs
        activeTabId={tab}
        onChange={({ detail }) => setTab(detail.activeTabId)}
        tabs={[
          {
            id: 'instances',
            label: 'Instances',
            content: (
              <ConsoleTable
                tableId="ec2-verified-access-instances"
                items={instances}
                itemNoun="Verified Access instances"
                trackBy={(item) => item.id}
                loading={loading}
                header={
                  <Header
                    counter={`(${instances.length})`}
                    actions={<Button variant="primary" onClick={() => setModal('create-instance')}>Create Verified Access instance</Button>}
                  >
                    Verified Access instances
                  </Header>
                }
                columnDefinitions={[
                  { id: 'id', header: 'Verified Access instance ID', cell: (item) => item.id },
                  { id: 'description', header: 'Description', cell: (item) => text(item.description) },
                  { id: 'fips', header: 'FIPS', cell: (item) => (item.fipsEnabled ? 'Enabled' : 'Disabled') },
                  { id: 'providers', header: 'Trust providers', cell: (item) => item.trustProviders.map((provider) => provider.id).join(', ') || '\u2014' },
                  { id: 'logging', header: 'Logging', cell: (item) => text(loggingByInstance[item.id]?.logVersion) },
                  {
                    id: 'actions',
                    header: '',
                    cell: (item) => (
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button variant="inline-link" disabled={busy} onClick={() => setTagTarget(item)}>
                          Edit tags
                        </Button>
                        <Button variant="inline-link" disabled={busy} onClick={() => act('modify-verified-access-instance', { VerifiedAccessInstanceId: item.id, Description: item.description }, 'update the instance')}>
                          Edit description
                        </Button>
                        <Button
                          variant="inline-link"
                          disabled={busy}
                          onClick={() => {
                            setActiveInstance(item)
                            setAttachProvider(providerOptions[0]?.value || '')
                            setModal('attach-provider')
                          }}
                        >
                          Attach provider
                        </Button>
                        <Button
                          variant="inline-link"
                          disabled={busy}
                          onClick={() => {
                            setActiveInstance(item)
                            setAttachProvider(item.trustProviders[0]?.id || '')
                            setModal('detach-provider')
                          }}
                        >
                          Detach provider
                        </Button>
                        <Button
                          variant="inline-link"
                          disabled={busy}
                          onClick={() => {
                            setActiveInstance(item)
                            setModal('logging')
                          }}
                        >
                          Logging
                        </Button>
                        <Button
                          variant="inline-link"
                          disabled={busy}
                          onClick={() =>
                            deleteWithPrecheck('instance', item, 'delete-verified-access-instance', { VerifiedAccessInstanceId: item.id }, 'delete the instance')
                          }
                        >
                          Delete
                        </Button>
                      </SpaceBetween>
                    ),
                  },
                ]}
                empty={<Box textAlign="center">No Verified Access instances.</Box>}
              />
            ),
          },
          {
            id: 'providers',
            label: 'Trust providers',
            content: (
              <ConsoleTable
                tableId="ec2-verified-access-trust-providers"
                items={providers}
                itemNoun="trust providers"
                trackBy={(item) => item.id}
                loading={loading}
                header={
                  <Header
                    counter={`(${providers.length})`}
                    actions={<Button variant="primary" onClick={() => setModal('create-provider')}>Create trust provider</Button>}
                  >
                    Trust providers
                  </Header>
                }
                columnDefinitions={[
                  { id: 'id', header: 'Trust provider ID', cell: (item) => item.id },
                  { id: 'type', header: 'Type', cell: (item) => item.type },
                  { id: 'policy', header: 'Policy reference name', cell: (item) => text(item.policyReferenceName) },
                  { id: 'description', header: 'Description', cell: (item) => text(item.description) },
                  {
                    id: 'actions',
                    header: '',
                    cell: (item) => (
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button variant="inline-link" disabled={busy} onClick={() => setTagTarget(item)}>
                          Edit tags
                        </Button>
                        <Button variant="inline-link" disabled={busy} onClick={() => act('modify-verified-access-trust-provider', { VerifiedAccessTrustProviderId: item.id, Description: item.description }, 'update the trust provider')}>
                          Edit description
                        </Button>
                        <Button
                          variant="inline-link"
                          disabled={busy}
                          onClick={() =>
                            deleteWithPrecheck('provider', item, 'delete-verified-access-trust-provider', { VerifiedAccessTrustProviderId: item.id }, 'delete the trust provider')
                          }
                        >
                          Delete
                        </Button>
                      </SpaceBetween>
                    ),
                  },
                ]}
                empty={<Box textAlign="center">No trust providers.</Box>}
              />
            ),
          },
          {
            id: 'groups',
            label: 'Groups',
            content: (
              <ConsoleTable
                tableId="ec2-verified-access-groups"
                items={groups}
                itemNoun="groups"
                trackBy={(item) => item.id}
                loading={loading}
                header={
                  <Header
                    counter={`(${groups.length})`}
                    actions={<Button variant="primary" onClick={() => setModal('create-group')}>Create group</Button>}
                  >
                    Groups
                  </Header>
                }
                columnDefinitions={[
                  { id: 'id', header: 'Verified Access group ID', cell: (item) => item.id },
                  { id: 'instance', header: 'Instance ID', cell: (item) => item.instanceId },
                  { id: 'description', header: 'Description', cell: (item) => text(item.description) },
                  {
                    id: 'actions',
                    header: '',
                    cell: (item) => (
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button variant="inline-link" disabled={busy} onClick={() => openPolicy('group', item)}>Policy</Button>
                        <Button variant="inline-link" disabled={busy} onClick={() => setTagTarget(item)}>
                          Edit tags
                        </Button>
                        <Button variant="inline-link" disabled={busy} onClick={() => act('modify-verified-access-group', { VerifiedAccessGroupId: item.id, Description: item.description }, 'update the group')}>
                          Edit description
                        </Button>
                        <Button
                          variant="inline-link"
                          disabled={busy}
                          onClick={() =>
                            deleteWithPrecheck('group', item, 'delete-verified-access-group', { VerifiedAccessGroupId: item.id }, 'delete the group')
                          }
                        >
                          Delete
                        </Button>
                      </SpaceBetween>
                    ),
                  },
                ]}
                empty={<Box textAlign="center">No Verified Access groups.</Box>}
              />
            ),
          },
          {
            id: 'endpoints',
            label: 'Endpoints',
            content: (
              <ConsoleTable
                tableId="ec2-verified-access-endpoints"
                items={endpoints}
                itemNoun="endpoints"
                trackBy={(item) => item.id}
                loading={loading}
                header={
                  <Header
                    counter={`(${endpoints.length})`}
                    actions={<Button variant="primary" onClick={() => setModal('create-endpoint')}>Create endpoint</Button>}
                  >
                    Endpoints
                  </Header>
                }
                columnDefinitions={[
                  { id: 'id', header: 'Verified Access endpoint ID', cell: (item) => item.id },
                  { id: 'type', header: 'Endpoint type', cell: (item) => item.type },
                  { id: 'group', header: 'Group ID', cell: (item) => item.groupId },
                  { id: 'domain', header: 'Application domain', cell: (item) => text(item.applicationDomain) },
                  { id: 'status', header: 'Status', cell: (item) => <StatusIndicator type={stateType(item.status)}>{text(item.status)}</StatusIndicator> },
                  {
                    id: 'actions',
                    header: '',
                    cell: (item) => (
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button variant="inline-link" disabled={busy} onClick={() => openPolicy('endpoint', item)}>Policy</Button>
                        <Button variant="inline-link" disabled={busy} onClick={() => setTagTarget(item)}>
                          Edit tags
                        </Button>
                        <Button variant="inline-link" disabled={busy} onClick={() => act('modify-verified-access-endpoint', { VerifiedAccessEndpointId: item.id, Description: item.description }, 'update the endpoint')}>
                          Edit description
                        </Button>
                        <Button variant="inline-link" disabled={busy} onClick={() => act('delete-verified-access-endpoint', { VerifiedAccessEndpointId: item.id }, 'delete the endpoint')}>
                          Delete
                        </Button>
                      </SpaceBetween>
                    ),
                  },
                ]}
                empty={<Box textAlign="center">No Verified Access endpoints.</Box>}
              />
            ),
          },
          {
            id: 'logging',
            label: 'Logging configurations',
            content: (
              <ConsoleTable
                tableId="ec2-verified-access-logging"
                items={logs}
                itemNoun="logging configurations"
                trackBy={(item) => item.id}
                loading={loading}
                columnDefinitions={[
                  { id: 'id', header: 'Verified Access instance ID', cell: (item) => item.id },
                  { id: 'version', header: 'Log version', cell: (item) => text(item.logVersion) },
                  { id: 'trust', header: 'Include trust context', cell: (item) => (item.includeTrustContext ? 'Yes' : 'No') },
                  { id: 's3', header: 'S3', cell: (item) => (item.s3?.enabled === 'true' ? text(item.s3.bucketName) : 'Disabled') },
                  { id: 'cw', header: 'CloudWatch Logs', cell: (item) => (item.cloudWatchLogs?.enabled === 'true' ? text(item.cloudWatchLogs.logGroup) : 'Disabled') },
                ]}
                empty={<Box textAlign="center">No logging configurations.</Box>}
              />
            ),
          },
        ]}
      />

      {modal === 'create-instance' && (
        <CreateModal
          header="Create Verified Access instance"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'Description', label: 'Description' },
            { name: 'FIPSEnabled', label: 'FIPS enabled', type: 'checkbox' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-verified-access-instance', { ...values, FIPSEnabled: values.FIPSEnabled ? 'true' : 'false' }, 'create the Verified Access instance')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'attach-provider' && activeInstance && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={`Attach trust provider · ${activeInstance.id}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={() => act('attach-verified-access-trust-provider', { VerifiedAccessInstanceId: activeInstance.id, VerifiedAccessTrustProviderId: attachProvider }, 'attach the trust provider')}>Attach</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Trust provider">
            <Select
              selectedOption={optionFor(providerOptions, attachProvider)}
              options={providerOptions}
              onChange={({ detail }) => setAttachProvider(detail.selectedOption?.value || '')}
              ariaLabel="Trust provider"
            />
          </FormField>
        </Modal>
      )}
      {modal === 'detach-provider' && activeInstance && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={`Detach trust provider · ${activeInstance.id}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={() => act('detach-verified-access-trust-provider', { VerifiedAccessInstanceId: activeInstance.id, VerifiedAccessTrustProviderId: attachProvider }, 'detach the trust provider')}>Detach</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Trust provider">
            <Select
              selectedOption={optionFor(activeInstance.trustProviders.map((provider) => ({ label: provider.id, value: provider.id })), attachProvider)}
              options={activeInstance.trustProviders.map((provider) => ({ label: provider.id, value: provider.id }))}
              onChange={({ detail }) => setAttachProvider(detail.selectedOption?.value || '')}
              ariaLabel="Trust provider"
            />
          </FormField>
        </Modal>
      )}
      {modal === 'logging' && activeInstance && (
        <CreateModal
          header={`Logging configuration · ${activeInstance.id}`}
          submitLabel="Save"
          busy={busy}
          initial={{
            LogVersion: loggingByInstance[activeInstance.id]?.logVersion || 'ocsf-1.0.0-rc.2',
            IncludeTrustContext: Boolean(loggingByInstance[activeInstance.id]?.includeTrustContext),
            S3Enabled: loggingByInstance[activeInstance.id]?.s3?.enabled === 'true',
            S3BucketName: loggingByInstance[activeInstance.id]?.s3?.bucketName || '',
            S3Prefix: loggingByInstance[activeInstance.id]?.s3?.prefix || '',
          }}
          fields={[
            { name: 'LogVersion', label: 'Log version', type: 'select', options: optionsOf(['ocsf-1.0.0-rc.2', 'ocsf-0.1']), default: 'ocsf-1.0.0-rc.2' },
            { name: 'IncludeTrustContext', label: 'Include trust context', type: 'checkbox' },
            { name: 'S3Enabled', label: 'S3 enabled', type: 'checkbox' },
            { name: 'S3BucketName', label: 'S3 bucket name' },
            { name: 'S3Prefix', label: 'S3 prefix' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) =>
            act('modify-verified-access-instance-logging-configuration', {
              VerifiedAccessInstanceId: activeInstance.id,
              LogVersion: values.LogVersion,
              IncludeTrustContext: values.IncludeTrustContext ? 'true' : 'false',
              S3Enabled: values.S3Enabled ? 'true' : 'false',
              S3BucketName: values.S3BucketName,
              S3Prefix: values.S3Prefix,
            }, 'update the logging configuration')
          }
        />
      )}
      {modal === 'create-provider' && (
        <CreateModal
          header="Create Verified Access trust provider"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'TrustProviderType', label: 'Trust provider type', type: 'select', options: optionsOf(['user', 'device']), default: 'user' },
            { name: 'UserTrustProviderType', label: 'User trust provider type', type: 'select', options: optionsOf(['', 'oidc']), default: 'oidc' },
            { name: 'DeviceTrustProviderType', label: 'Device trust provider type', type: 'select', options: optionsOf(['', 'jumpcloud', 'crowdstrike', 'jamf']), default: '' },
            { name: 'PolicyReferenceName', label: 'Policy reference name', required: true, placeholder: 'ops_va' },
            { name: 'Description', label: 'Description' },
            { name: 'Issuer', label: 'OIDC issuer', placeholder: 'https://issuer.example.test' },
            { name: 'AuthorizationEndpoint', label: 'Authorization endpoint', placeholder: 'https://issuer.example.test/authorize' },
            { name: 'TokenEndpoint', label: 'Token endpoint', placeholder: 'https://issuer.example.test/token' },
            { name: 'UserInfoEndpoint', label: 'User info endpoint', placeholder: 'https://issuer.example.test/userinfo' },
            { name: 'ClientId', label: 'Client ID' },
            { name: 'ClientSecret', label: 'Client secret' },
            { name: 'Scope', label: 'Scope', default: 'openid' },
            { name: 'TenantId', label: 'Device tenant ID' },
            { name: 'PublicSigningKeyUrl', label: 'Public signing key URL' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-verified-access-trust-provider', values, 'create the trust provider')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'create-group' && (
        <CreateModal
          header="Create Verified Access group"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'VerifiedAccessInstanceId', label: 'Verified Access instance', type: 'select', required: true, options: instanceOptions },
            { name: 'Description', label: 'Description' },
            { name: 'PolicyDocument', label: 'Policy document', type: 'policy' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-verified-access-group', values, 'create the Verified Access group')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'create-endpoint' && (
        <CreateModal
          header="Create Verified Access endpoint"
          submitLabel="Create"
          busy={busy}
          fields={[
            { name: 'VerifiedAccessGroupId', label: 'Verified Access group', type: 'select', required: true, options: groupOptions },
            { name: 'EndpointType', label: 'Endpoint type', type: 'select', options: optionsOf(['network-interface', 'load-balancer']), default: 'network-interface' },
            { name: 'AttachmentType', label: 'Attachment type', type: 'select', options: optionsOf(['vpc']), default: 'vpc' },
            { name: 'DomainCertificateArn', label: 'Domain certificate ARN', required: true },
            { name: 'ApplicationDomain', label: 'Application domain', required: true },
            { name: 'EndpointDomainPrefix', label: 'Endpoint domain prefix', required: true },
            { name: 'NetworkInterfaceId', label: 'Network interface ID' },
            { name: 'NetworkInterfaceProtocol', label: 'Protocol', type: 'select', options: optionsOf(['http', 'https']), default: 'http' },
            { name: 'NetworkInterfacePort', label: 'Port' },
            { name: 'SecurityGroupIds', label: 'Security group IDs', required: true, placeholder: 'sg-…' },
            { name: 'Description', label: 'Description' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-verified-access-endpoint', values, 'create the Verified Access endpoint')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {tagTarget && (
        <Modal
          visible
          onDismiss={() => setTagTarget(null)}
          header={`Edit tags · ${tagTarget.id}`}
          footer={
            <Box float="right">
              <Button variant="primary" onClick={() => setTagTarget(null)}>
                Close
              </Button>
            </Box>
          }
        >
          <TagsPanel
            account={account}
            region={region}
            resourceId={tagTarget.id}
            tags={tagTarget.tags || []}
            reload={load}
            addFlash={addFlash}
          />
        </Modal>
      )}
      {(modal === 'group-policy' || modal === 'endpoint-policy') && (activeGroup || activeEndpoint) && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={modal === 'group-policy' ? `Group policy · ${activeGroup?.id}` : `Endpoint policy · ${activeEndpoint?.id}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    act(
                      modal === 'group-policy' ? 'modify-verified-access-group-policy' : 'modify-verified-access-endpoint-policy',
                      {
                        ...(modal === 'group-policy'
                          ? { VerifiedAccessGroupId: activeGroup.id }
                          : { VerifiedAccessEndpointId: activeEndpoint.id }),
                        PolicyEnabled: policy.PolicyEnabled ? 'true' : 'false',
                        PolicyDocument: policy.PolicyDocument,
                      },
                      'update the policy',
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
            <Checkbox checked={policy.PolicyEnabled} onChange={({ detail }) => setPolicy((current) => ({ ...current, PolicyEnabled: detail.checked }))}>
              Policy enabled
            </Checkbox>
            <PolicyEditor
              value={policy.PolicyDocument}
              onChange={(next) => setPolicy((current) => ({ ...current, PolicyDocument: next }))}
              label="Policy document (JSON)"
              rows={8}
              mode="resource"
            />
          </SpaceBetween>
        </Modal>
      )}
    </Ec2Page>
  )
}
