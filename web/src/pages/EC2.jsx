// Amazon EC2: the dashboard, instances and their detail tabs, Launch instance,
// instance types, launch templates, AMIs, security groups, addresses and tags.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Link from '@cloudscape-design/components/link'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import ConsoleTable from '../components/ConsoleTable'
import { useSession } from '../context'
import {
  parseAddresses,
  parseAddressesAttributes,
  parseAvailabilityZones,
  parseCapacityReservations,
  parseFleets,
  parseIamProfileAssociations,
  parseImageAttribute,
  parseImages,
  parseInstanceCreditSpecifications,
  parseInstanceStatuses,
  parseInstances,
  parseInstanceTypes,
  parseKeyPairs,
  parseLaunchTemplates,
  parseLaunchTemplateVersions,
  parseNetworkInterfaces,
  parsePlacementGroups,
  parseSecurityGroupRules,
  parseSecurityGroups,
  parseSpotRequests,
  parseSubnets,
  parseTags,
  parseVpcs,
} from './ec2Data'
import {
  ConfirmModal,
  CreateModal,
  Ec2Page,
  TagsActionButton,
  TagsEditor,
  TagsPanel,
  USER_DATA_EXAMPLE,
  ec2Breadcrumbs,
  vpcBreadcrumbs,
  ec2Call,
  ensurePrimaryNetworkInterface,
  firstOf,
  listIamInstanceProfiles,
  optionFor,
  optionsOf,
  stamp,
  text,
  useFlash,
  useResource,
  userDataError,
} from './ec2Shared'
import { consoleUrl } from '../consoleUrl'
import { blockedDelete } from './vpcDelete'


const cap = (value) => String(value || '').replace(/^./, (char) => char.toUpperCase())

const stateType = (state) => {
  const value = String(state || '').toLowerCase()
  if (['running', 'available', 'associated', 'active', 'attached', 'in-use', 'passed', 'ok', 'enabled', 'issued', 'complete', 'associated'].includes(value)) return 'success'
  if (['stopped', 'pending', 'stopping', 'starting', 'rebooting', 'shutting-down', 'modifying', 'updating', 'in-progress', 'detached', 'disassociated'].includes(value)) return 'in-progress'
  if (['terminated', 'failed', 'error', 'deleted', 'deleting', 'blackhole', 'disabled', 'revoked', 'pending-acceptance'].includes(value)) return 'error'
  if (['warning', 'impaired', 'insufficient-data'].includes(value)) return 'warning'
  return 'info'
}


// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export function EC2Dashboard() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [stats, setStats] = useState(null)
  const [instances, setInstances] = useState([])
  const [zones, setZones] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [inst, lt, kp, az] = await Promise.all([
        ec2Call(account, region, 'describe-instances'),
        ec2Call(account, region, 'describe-launch-templates'),
        ec2Call(account, region, 'describe-key-pairs'),
        ec2Call(account, region, 'describe-availability-zones'),
      ])
      const firstError = [inst, lt, kp, az].find((answer) => !answer.ok)
      if (firstError) setError(firstError.error)
      else setError('')
      const list = inst.ok ? parseInstances(inst.result) : []
      setInstances(list)
      setStats({
        instances: list.length,
        running: list.filter((entry) => entry.state === 'running').length,
        launchTemplates: lt.ok ? parseLaunchTemplates(lt.result).length : 0,
        keyPairs: kp.ok ? parseKeyPairs(kp.result).length : 0,
      })
      setZones(az.ok ? parseAvailabilityZones(az.result) : [])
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
      activeHref="/ec2/home"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Dashboard', href: `/ec2/home?region=${region}` })}
      title="EC2 Dashboard"
      description={`Resources in the selected Region (${region}).`}
      error={error}
      errorHeader="Could not read the EC2 dashboard"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button variant="primary" onClick={() => navigate(`/ec2/launch-instance?region=${region}`)}>
            Launch instance
          </Button>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Resources</Header>}>
          {stats ? (
            <ColumnLayout columns={4} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Instances</Box>
                <Link fontSize="heading-m" onFollow={() => navigate(`/ec2/instances?region=${region}`)}>
                  {stats.instances}
                </Link>
                <Box color="text-body-secondary">{stats.running} running</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Launch templates</Box>
                <Link fontSize="heading-m" onFollow={() => navigate(`/ec2/launch-templates?region=${region}`)}>
                  {stats.launchTemplates}
                </Link>
              </div>
              <div>
                <Box variant="awsui-key-label">Key pairs</Box>
                <Link fontSize="heading-m" onFollow={() => navigate(`/ec2/key-pairs?region=${region}`)}>
                  {stats.keyPairs}
                </Link>
              </div>
            </ColumnLayout>
          ) : (
            <Box color="text-body-secondary">Reading resources…</Box>
          )}
        </Container>

        <Container header={<Header variant="h2" description="The Availability Zones available to this Region.">Availability Zones</Header>}>
          <ConsoleTable
            tableId="ec2-dashboard-zones"
            items={zones}
            itemNoun="Availability Zones"
            loading={loading}
            loadingText="Reading Availability Zones"
            trackBy={(item) => item.name}
            columnDefinitions={[
              { id: 'name', header: 'Zone name', cell: (item) => item.name },
              { id: 'id', header: 'Zone ID', cell: (item) => text(item.id) },
              { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
              { id: 'region', header: 'Region', cell: (item) => item.region },
            ]}
            empty={<Box textAlign="center">No Availability Zones returned.</Box>}
          />
        </Container>

        <Container header={<Header variant="h2" counter={`(${instances.length})`}>Instances</Header>}>
          <ConsoleTable
            tableId="ec2-dashboard-instances"
            items={instances}
            itemNoun="instances"
            loading={loading}
            loadingText="Reading instances"
            trackBy={(item) => item.id}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Name',
                cell: (item) => (
                  <Link onFollow={() => navigate(`/ec2/instances/${encodeURIComponent(item.id)}?region=${region}`)}>
                    {item.name || item.id}
                  </Link>
                ),
              },
              { id: 'state', header: 'Instance state', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
              { id: 'type', header: 'Instance type', cell: (item) => item.type },
              { id: 'az', header: 'Availability Zone', cell: (item) => text(item.az) },
            ]}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">No instances in this Region yet.</Box>
                  <Button variant="primary" onClick={() => navigate(`/ec2/launch-instance?region=${region}`)}>
                    Launch instance
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
        </Container>
      </SpaceBetween>
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Instances
// ---------------------------------------------------------------------------

export function EC2Instances() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, selected, setSelected, act, busy } = useResource(
    'describe-instances',
    parseInstances,
  )
  const [statuses, setStatuses] = useState({})
  const [interfaces, setInterfaces] = useState([])
  const [modal, setModal] = useState('')

  const loadStatuses = useCallback(async () => {
    if (!account) return
    const answer = await ec2Call(account, region, 'describe-instance-status', { IncludeAllInstances: true })
    if (answer.ok) {
      setStatuses(Object.fromEntries(parseInstanceStatuses(answer.result).map((entry) => [entry.id, entry])))
    }
  }, [account, region])

  const loadInterfaces = useCallback(async () => {
    if (!account) return
    const answer = await ec2Call(account, region, 'describe-network-interfaces')
    if (answer.ok) setInterfaces(parseNetworkInterfaces(answer.result))
  }, [account, region])

  useEffect(() => {
    loadStatuses()
    loadInterfaces()
  }, [loadStatuses, loadInterfaces, rows.length])

  const refresh = async () => {
    await load()
    await loadStatuses()
    await loadInterfaces()
  }

  const ids = selected.map((item) => item.id)
  const allRunning = ids.length > 0 && selected.every((item) => item.state === 'running')
  const allStopped = ids.length > 0 && selected.every((item) => item.state === 'stopped')
  const anyTerminable = ids.length > 0 && selected.some((item) => !['terminated', 'shutting-down'].includes(item.state))

  const actionItems = [
    { id: 'start', text: 'Start instance', disabled: !allStopped },
    { id: 'stop', text: 'Stop instance', disabled: !allRunning },
    { id: 'reboot', text: 'Reboot instance', disabled: !allRunning },
    { id: 'terminate', text: 'Terminate instance', disabled: !anyTerminable },
  ]

  const onAction = (detail) => {
    if (detail.id === 'start') act('start-instances', { InstanceIds: ids.join(',') }, 'start the instance')
    else if (detail.id === 'stop') act('stop-instances', { InstanceIds: ids.join(',') }, 'stop the instance')
    else if (detail.id === 'reboot') act('reboot-instances', { InstanceIds: ids.join(',') }, 'reboot the instance')
    else if (detail.id === 'terminate') setModal('terminate')
  }

  return (
    <Ec2Page
      activeHref="/ec2/instances"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Instances', href: `/ec2/instances?region=${region}` })}
      title="Instances"
      description={`Instances in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read instances"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={refresh} />
          <Button
            iconName="external"
            disabled={selected.length !== 1}
            onClick={() =>
              window.open(
                consoleUrl(`/ec2/instances/${encodeURIComponent(selected[0].id)}/connect?region=${region}`),
                '_blank',
                'noopener',
              )
            }
          >
            Connect
          </Button>
          <ButtonDropdown items={actionItems} onItemClick={({ detail }) => onAction(detail)} disabled={selected.length === 0}>
            Instance state
          </ButtonDropdown>
          <Button variant="primary" onClick={() => navigate(`/ec2/launch-instance?region=${region}`)}>
            Launch instance
          </Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-instances"
        items={rows}
        paginated
        itemNoun="instances"
        filterPlaceholder="Filter instances"
        preferencesTitle="Instance preferences"
        loading={loading}
        loadingText="Reading instances"
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Name',
            cell: (item) => (
              <Link onFollow={() => navigate(`/ec2/instances/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.name || item.id}
              </Link>
            ),
            sortingField: 'name',
          },
          {
            id: 'id',
            header: 'Instance ID',
            cell: (item) => (
              <Link onFollow={() => navigate(`/ec2/instances/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.id}
              </Link>
            ),
            sortingField: 'id',
          },
          {
            id: 'state',
            header: 'Instance state',
            cell: (item) => (
              <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator>
            ),
            sortingField: 'state',
          },
          { id: 'type', header: 'Instance type', cell: (item) => item.type, sortingField: 'type' },
          {
            id: 'checks',
            header: 'Status check',
            cell: (item) => {
              const status = statuses[item.id]
              if (!status) return <StatusIndicator type="warning">Not available</StatusIndicator>
              const ok = status.system === 'ok' && status.instance === 'ok'
              return (
                <StatusIndicator type={ok ? 'success' : 'warning'}>
                  {ok ? '2/2 checks passed' : `${status.system || '?'}/${status.instance || '?'} checks`}
                </StatusIndicator>
              )
            },
          },
          { id: 'az', header: 'Availability Zone', cell: (item) => text(item.az), sortingField: 'az' },
          { id: 'public', header: 'Public IPv4', cell: (item) => text(item.publicIp) },
          { id: 'private', header: 'Private IPv4', cell: (item) => text(item.privateIp) },
          {
            id: 'nics',
            header: 'Network interfaces',
            cell: (item) => {
              const attached = interfaces.filter((entry) => entry.attachment?.instanceId === item.id)
              return attached.length ? attached.map((entry) => entry.id).join(', ') : 'None'
            },
          },
        ]}
        header={<Header counter={`(${rows.length})`}>Instances</Header>}
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box color="text-body-secondary">No instances in this Region.</Box>
              <Button variant="primary" onClick={() => navigate(`/ec2/launch-instance?region=${region}`)}>
                Launch instance
              </Button>
            </SpaceBetween>
          </Box>
        }
      />

      {modal === 'terminate' && (
        <ConfirmModal
          header="Terminate instances"
          confirmLabel="Terminate"
          busy={busy}
          destructive
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            const answer = await act('terminate-instances', { InstanceIds: ids.join(',') }, 'terminate the instance')
            if (answer?.ok) {
              setModal('')
              setSelected([])
            }
          }}
        >
          Terminate {ids.length} selected instance(s)? Terminated instances cannot be recovered.
        </ConfirmModal>
      )}


    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Instance detail
// ---------------------------------------------------------------------------

function attributeValue(result, attribute) {
  const node = result?.[attribute] ?? result?.[attribute?.toLowerCase?.()]
  if (node && typeof node === 'object') return firstOf(node.value)
  return firstOf(node)
}

export function EC2InstanceDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [instance, setInstance] = useState(null)
  const [status, setStatus] = useState(null)
  const [credit, setCredit] = useState(null)
  const [associations, setAssociations] = useState([])
  const [attributes, setAttributes] = useState({})
  const [networkInterfaces, setNetworkInterfaces] = useState([])
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [profileArn, setProfileArn] = useState('')
  const [recovery, setRecovery] = useState('default')

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const attributeNames = ['instanceType', 'disableApiTermination', 'disableApiStop', 'userData', 'instanceInitiatedShutdownBehavior']
      const [described, statusAnswer, creditAnswer, assocAnswer, interfaceAnswer, profileList, ...attributeAnswers] = await Promise.all([
        ec2Call(account, region, 'describe-instances', { InstanceIds: id }),
        ec2Call(account, region, 'describe-instance-status', { InstanceIds: id, IncludeAllInstances: true }),
        ec2Call(account, region, 'describe-instance-credit-specifications', { InstanceIds: id }),
        ec2Call(account, region, 'describe-iam-instance-profile-associations', {
          Filters: JSON.stringify([{ Name: 'instance-id', Values: [id] }]),
        }),
        ec2Call(account, region, 'describe-network-interfaces'),
        listIamInstanceProfiles(account, region),
        ...attributeNames.map((attribute) =>
          ec2Call(account, region, 'describe-instance-attribute', { InstanceId: id, Attribute: attribute }),
        ),
      ])
      let found = null
      if (!described.ok) {
        setError(described.error)
        setInstance(null)
      } else {
        found = parseInstances(described.result)[0] || null
        setInstance(found)
        setRecovery(found?.maintenanceOptions?.autoRecovery || 'default')
        setError(found ? '' : `Instance ${id} was not found.`)
      }
      setStatus(statusAnswer.ok ? parseInstanceStatuses(statusAnswer.result)[0] || null : null)
      setCredit(creditAnswer.ok ? parseInstanceCreditSpecifications(creditAnswer.result)[0] || null : null)
      setAssociations(assocAnswer.ok ? parseIamProfileAssociations(assocAnswer.result) : [])
      const attached = interfaceAnswer.ok
        ? parseNetworkInterfaces(interfaceAnswer.result).filter((entry) => entry.attachment?.instanceId === id)
        : []
      if (found && attached.length === 0) {
        const created = await ensurePrimaryNetworkInterface(account, region, found)
        const refreshed = created ? await ec2Call(account, region, 'describe-network-interfaces') : null
        setNetworkInterfaces(
          refreshed?.ok
            ? parseNetworkInterfaces(refreshed.result).filter((entry) => entry.attachment?.instanceId === id)
            : [],
        )
      } else {
        setNetworkInterfaces(attached)
      }
      setProfiles(profileList || [])
      setAttributes(
        Object.fromEntries(
          attributeNames.map((attribute, index) => [
            attribute,
            attributeAnswers[index]?.ok ? attributeValue(attributeAnswers[index].result, attribute) : '',
          ]),
        ),
      )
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
        return true
      }
      addFlash('error', `Could not ${what}: ${answer.error}.`)
      return false
    } finally {
      setBusy(false)
    }
  }

  const stateItems = [
    { id: 'start', text: 'Start instance', disabled: instance?.state !== 'stopped' },
    { id: 'stop', text: 'Stop instance', disabled: instance?.state !== 'running' },
    { id: 'reboot', text: 'Reboot instance', disabled: instance?.state !== 'running' },
    { id: 'terminate', text: 'Terminate instance', disabled: !instance || ['terminated', 'shutting-down'].includes(instance.state) },
  ]

  const onState = (detail) => {
    if (detail.id === 'terminate') setModal('terminate')
    else act(`${detail.id}-instances`, { InstanceIds: id }, `${detail.id} the instance`)
  }

  return (
    <Ec2Page
      activeHref="/ec2/instances"
      breadcrumbs={ec2Breadcrumbs(
        region,
        { text: 'Instances', href: `/ec2/instances?region=${region}` },
        { text: instance?.name || id, href: `/ec2/instances/${encodeURIComponent(id)}?region=${region}` },
      )}
      title={instance ? `${instance.name ? `${instance.name} (${instance.id})` : instance.id}` : id}
      description="Instance details, status, security, networking, storage and tags."
      flash={flash}
      error={error}
      errorHeader="Could not read the instance"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            iconName="external"
            disabled={!instance}
            onClick={() =>
              window.open(
                consoleUrl(`/ec2/instances/${encodeURIComponent(id)}/connect?region=${region}`),
                '_blank',
                'noopener',
              )
            }
          >
            Connect
          </Button>
          <ButtonDropdown items={stateItems} onItemClick={({ detail }) => onState(detail)} disabled={!instance}>
            Instance state
          </ButtonDropdown>
        </SpaceBetween>
      }
    >
      {instance ? (
        <Tabs
          tabs={[
            {
              id: 'details',
              label: 'Details',
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Instance summary</Header>}>
                    <ColumnLayout columns={3} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">Instance ID</Box>
                        <CopyToClipboard copyButtonAriaLabel="Copy instance ID" textToCopy={instance.id} />
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Instance state</Box>
                        <StatusIndicator type={stateType(instance.state)}>{text(instance.state)}</StatusIndicator>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Instance type</Box>
                        <Box>{text(instance.type)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Availability Zone</Box>
                        <Box>{text(instance.az)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Public IPv4 address</Box>
                        <Box>{text(instance.publicIp)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Private IPv4 address</Box>
                        <Box>{text(instance.privateIp)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Public DNS name</Box>
                        <Box>{text(instance.publicDns)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Private DNS name</Box>
                        <Box>{text(instance.privateDnsName)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">VPC ID</Box>
                        <Link onFollow={() => navigate(`/vpc/vpcs/${encodeURIComponent(instance.vpcId)}?region=${region}`)}>
                          {text(instance.vpcId)}
                        </Link>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Subnet ID</Box>
                        <Link onFollow={() => navigate(`/vpc/subnets?region=${region}`)}>{text(instance.subnetId)}</Link>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">IAM role</Box>
                        <Box>{text(instance.iamInstanceProfile?.arn)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Key pair name</Box>
                        <Box>{text(instance.keyName)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">AMI ID</Box>
                        <Box>{text(instance.imageId)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Launch time</Box>
                        <Box>{stamp(instance.launchTime)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Tenancy</Box>
                        <Box>{text(instance.tenancy)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Monitoring</Box>
                        <Box>{text(instance.monitoring)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Source/destination check</Box>
                        <Box>{instance.sourceDestCheck === 'false' ? 'Disabled' : 'Enabled'}</Box>
                      </div>
                    </ColumnLayout>
                  </Container>
                  <Container header={<Header variant="h2">Instance details</Header>}>
                    <ColumnLayout columns={3} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">Instance type (attribute)</Box>
                        <Box>{text(attributes.instanceType || instance.type)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Termination protection</Box>
                        <Box>{attributes.disableApiTermination === 'true' ? 'Enabled' : 'Disabled'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Stop protection</Box>
                        <Box>{attributes.disableApiStop === 'true' ? 'Enabled' : 'Disabled'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Shutdown behavior</Box>
                        <Box>{text(attributes.instanceInitiatedShutdownBehavior, 'stop')}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">User data</Box>
                        <Box>{attributes.userData ? 'Present' : '\u2014'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Root device name</Box>
                        <Box>{text(instance.rootDeviceName)}</Box>
                      </div>
                    </ColumnLayout>
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: 'status',
              label: 'Status and alarms',
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Status checks</Header>}>
                    <ColumnLayout columns={3} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">System status</Box>
                        <StatusIndicator type={stateType(status?.system)}>{text(status?.system)}</StatusIndicator>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Instance status</Box>
                        <StatusIndicator type={stateType(status?.instance)}>{text(status?.instance)}</StatusIndicator>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">CPU credit specification</Box>
                        <Box>{text(credit?.cpuCredits, 'standard')}</Box>
                      </div>
                    </ColumnLayout>
                  </Container>
                  <Container header={<Header variant="h2">Maintenance options</Header>}>
                    <ColumnLayout columns={2} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">Auto recovery</Box>
                        <Box>{text(instance.maintenanceOptions?.autoRecovery, 'default')}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Reboot migration</Box>
                        <Box>{text(instance.maintenanceOptions?.rebootMigration, 'default')}</Box>
                      </div>
                    </ColumnLayout>
                    <Box margin={{ top: 'm' }}>
                      <Button onClick={() => setModal('maintenance')}>Edit maintenance options</Button>
                    </Box>
                  </Container>
                  <Container header={<Header variant="h2">Actions</Header>}>
                    <SpaceBetween direction="horizontal" size="xs">
                      <Button onClick={() => act('reboot-instances', { InstanceIds: id }, 'reboot the instance')} loading={busy}>
                        Reboot instance
                      </Button>
                    </SpaceBetween>
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: 'monitoring',
              label: 'Monitoring',
              content: (
                <Container header={<Header variant="h2">Monitoring</Header>}>
                  <ColumnLayout columns={2} variant="text-grid">
                    <div>
                      <Box variant="awsui-key-label">Detailed monitoring</Box>
                      <Box>{instance.monitoring === 'enabled' ? 'Enabled' : 'Disabled'}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Instance state</Box>
                      <StatusIndicator type={stateType(instance.state)}>{text(instance.state)}</StatusIndicator>
                    </div>
                  </ColumnLayout>
                </Container>
              ),
            },
            {
              id: 'security',
              label: 'Security',
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Security groups</Header>}>
                    <ConsoleTable
                      tableId="ec2-instance-security-groups"
                      items={instance.securityGroups}
                      itemNoun="security groups"
                      trackBy={(group) => group.id}
                      columnDefinitions={[
                        { id: 'groupName', header: 'Group name', cell: (group) => group.name || group.id },
                        { id: 'groupId', header: 'Security group ID', cell: (group) => group.id },
                        {
                          id: 'view',
                          header: '',
                          cell: (group) => (
                            <Link onFollow={() => navigate(`/ec2/security-groups/${encodeURIComponent(group.id)}?region=${region}`)}>
                              View rules
                            </Link>
                          ),
                        },
                      ]}
                      empty={<Box textAlign="center">No security groups attached.</Box>}
                    />
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        counter={`(${associations.length})`}
                        actions={
                          <SpaceBetween direction="horizontal" size="xs">
                            <Button
                              disabled={Boolean(instance.iamInstanceProfile?.arn)}
                              onClick={() => {
                                setProfileArn('')
                                setModal('associate-profile')
                              }}
                            >
                              Associate IAM role
                            </Button>
                          </SpaceBetween>
                        }
                      >
                        IAM role
                      </Header>
                    }
                  >
                    <ConsoleTable
                      tableId="ec2-instance-profiles"
                      items={associations}
                      itemNoun="associations"
                      trackBy={(item) => item.id}
                      columnDefinitions={[
                        { id: 'association', header: 'Association ID', cell: (item) => item.id },
                        { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
                        { id: 'profile', header: 'Instance profile', cell: (item) => text(item.profileArn) },
                        {
                          id: 'actions',
                          header: '',
                          cell: (item) => (
                            <SpaceBetween direction="horizontal" size="xs">
                              <Button
                                variant="inline-link"
                                disabled={busy || item.state !== 'associated'}
                                onClick={() => {
                                  setProfileArn('')
                                  setProfileArn(item.profileArn)
                                  setModal('replace-profile')
                                }}
                              >
                                Replace
                              </Button>
                              <Button
                                variant="inline-link"
                                disabled={busy || item.state !== 'associated'}
                                onClick={() => act('disassociate-iam-instance-profile', { AssociationId: item.id }, 'disassociate the IAM role')}
                              >
                                Disassociate
                              </Button>
                            </SpaceBetween>
                          ),
                        },
                      ]}
                      empty={<Box textAlign="center">No IAM role is associated with this instance.</Box>}
                    />
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: 'networking',
              label: 'Networking',
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Networking</Header>}>
                    <ColumnLayout columns={3} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">VPC ID</Box>
                        <Box>{text(instance.vpcId)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Subnet ID</Box>
                        <Box>{text(instance.subnetId)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Availability Zone</Box>
                        <Box>{text(instance.az)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Private IPv4</Box>
                        <Box>{text(instance.privateIp)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Public IPv4</Box>
                        <Box>{text(instance.publicIp)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Private DNS</Box>
                        <Box>{text(instance.privateDnsName)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Public DNS</Box>
                        <Box>{text(instance.publicDns)}</Box>
                      </div>
                    </ColumnLayout>
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        counter={`(${networkInterfaces.length})`}
                        actions={
                          <SpaceBetween direction="horizontal" size="xs">
                            {networkInterfaces.length === 0 && (
                              <Button
                                loading={busy}
                                onClick={async () => {
                                  setBusy(true)
                                  try {
                                    const created = await ensurePrimaryNetworkInterface(account, region, instance)
                                    if (created) addFlash('success', 'Primary network interface attached.')
                                    else addFlash('error', 'Could not create a primary network interface.')
                                    await load()
                                  } finally {
                                    setBusy(false)
                                  }
                                }}
                              >
                                Create primary network interface
                              </Button>
                            )}
                            <Link onFollow={() => navigate(`/ec2/network-interfaces?region=${region}`)}>
                              Manage network interfaces
                            </Link>
                          </SpaceBetween>
                        }
                      >
                        Network interfaces
                      </Header>
                    }
                  >
                    <ConsoleTable
                      tableId="ec2-instance-network-interfaces"
                      items={networkInterfaces}
                      itemNoun="network interfaces"
                      trackBy={(item) => item.id}
                      columnDefinitions={[
                        { id: 'id', header: 'Network interface ID', cell: (item) => item.id },
                        { id: 'privateIp', header: 'Private IPv4', cell: (item) => text(item.privateIp) },
                        { id: 'subnet', header: 'Subnet ID', cell: (item) => text(item.subnetId) },
                        { id: 'mac', header: 'MAC address', cell: (item) => text(item.mac) },
                        { id: 'device', header: 'Device index', cell: (item) => text(item.attachment?.deviceIndex) },
                        { id: 'status', header: 'Status', cell: (item) => text(item.status) },
                      ]}
                      empty={
                        <Box textAlign="center">
                          No network interface is attached. The emulator does not create one when an
                          instance is launched; create and attach one from Network interfaces.
                        </Box>
                      }
                    />
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: 'storage',
              label: 'Storage',
              content: (
                <Container header={<Header variant="h2" counter={`(${instance.blockDevices.length})`}>Block devices</Header>}>
                  <ConsoleTable
                    tableId="ec2-instance-storage"
                    items={instance.blockDevices}
                    itemNoun="block devices"
                    trackBy={(item) => item.deviceName}
                    columnDefinitions={[
                      { id: 'device', header: 'Device name', cell: (item) => item.deviceName },
                      { id: 'volume', header: 'Volume ID', cell: (item) => text(item.volumeId) },
                      { id: 'size', header: 'Volume size', cell: (item) => item.volumeSize },
                      { id: 'type', header: 'Volume type', cell: (item) => text(item.volumeType) },
                      { id: 'delete', header: 'Delete on termination', cell: (item) => item.deleteOnTermination },
                      { id: 'encrypted', header: 'Encrypted', cell: (item) => item.encrypted || '\u2014' },
                    ]}
                    empty={<Box textAlign="center">No block devices reported.</Box>}
                  />
                </Container>
              ),
            },
            {
              id: 'tags',
              label: 'Tags',
              content: (
                <Container header={<Header variant="h2">Tags</Header>}>
                  <TagsPanel
                    account={account}
                    region={region}
                    resourceId={instance.id}
                    tags={instance.tags}
                    reload={load}
                    addFlash={addFlash}
                  />
                </Container>
              ),
            },
          ]}
        />
      ) : (
        <Box>
          {loading ? 'Reading instance…' : 'The instance could not be read.'}
        </Box>
      )}

      {modal === 'terminate' && (
        <ConfirmModal
          header="Terminate instance"
          confirmLabel="Terminate"
          busy={busy}
          destructive
          onDismiss={() => setModal('')}
          onConfirm={() => act('terminate-instances', { InstanceIds: id }, 'terminate the instance')}
        >
          Terminate {instance?.name || id}? This cannot be undone.
        </ConfirmModal>
      )}



      {modal === 'maintenance' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header="Edit maintenance options"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    act(
                      'modify-instance-maintenance-options',
                      { InstanceId: id, AutoRecovery: recovery },
                      'update the maintenance options',
                    )
                  }
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <FormField label="Auto recovery" description="default or disabled">
            <Select
              selectedOption={optionFor(optionsOf(['default', 'disabled']), recovery)}
              options={optionsOf(['default', 'disabled'])}
              onChange={({ detail }) => setRecovery(detail.selectedOption?.value || 'default')}
              ariaLabel="Auto recovery"
            />
          </FormField>
        </Modal>
      )}

      {modal === 'associate-profile' && (
        <CreateModal
          header="Associate IAM instance profile"
          submitLabel="Associate"
          busy={busy}
          initial={{ IamInstanceProfileArn: profileArn }}
          fields={[
            profiles.length > 0
              ? {
                  name: 'IamInstanceProfileArn',
                  label: 'Instance profile ARN',
                  required: true,
                  type: 'select',
                  options: profiles.map((profile) => ({
                    label: `${profile.name} · ${profile.arn}`,
                    value: profile.arn,
                  })),
                }
              : { name: 'IamInstanceProfileArn', label: 'Instance profile ARN', required: true, placeholder: 'arn:aws:iam::111122223333:instance-profile/role' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) =>
            act(
              'associate-iam-instance-profile',
              { InstanceId: id, IamInstanceProfileArn: values.IamInstanceProfileArn },
              'associate the IAM role',
            )
          }
        />
      )}

      {modal === 'replace-profile' && (
        <CreateModal
          header="Replace IAM instance profile association"
          submitLabel="Replace"
          busy={busy}
          initial={{ IamInstanceProfileArn: profileArn }}
          fields={[
            profiles.length > 0
              ? {
                  name: 'IamInstanceProfileArn',
                  label: 'Instance profile ARN',
                  required: true,
                  type: 'select',
                  options: profiles.map((profile) => ({
                    label: `${profile.name} · ${profile.arn}`,
                    value: profile.arn,
                  })),
                }
              : { name: 'IamInstanceProfileArn', label: 'Instance profile ARN', required: true },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => {
            const association = associations.find((item) => item.state === 'associated')
            if (!association) {
              addFlash('error', 'No active IAM profile association to replace.')
              return
            }
            return act(
              'replace-iam-instance-profile-association',
              { AssociationId: association.id, IamInstanceProfileArn: values.IamInstanceProfileArn },
              'replace the IAM role',
            )
          }}
        />
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Launch instance
// ---------------------------------------------------------------------------

export function EC2LaunchInstance() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [images, setImages] = useState([])
  const [types, setTypes] = useState([])
  const [keyPairs, setKeyPairs] = useState([])
  const [vpcs, setVpcs] = useState([])
  const [subnets, setSubnets] = useState([])
  const [groups, setGroups] = useState([])
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [privateKey, setPrivateKey] = useState('')
  const [form, setForm] = useState({
    name: '',
    imageId: '',
    instanceType: '',
    keyName: '',
    vpcId: '',
    subnetId: '',
    securityGroupIds: [],
    count: '1',
    userData: '',
    tags: '',
    iamInstanceProfileArn: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [imageAnswer, typeAnswer, keyAnswer, vpcAnswer, subnetAnswer, sgAnswer, profileList] = await Promise.all([
        ec2Call(account, region, 'describe-images'),
        ec2Call(account, region, 'describe-instance-types'),
        ec2Call(account, region, 'describe-key-pairs'),
        ec2Call(account, region, 'describe-vpcs'),
        ec2Call(account, region, 'describe-subnets'),
        ec2Call(account, region, 'describe-security-groups'),
        listIamInstanceProfiles(account, region),
      ])
      const firstError = [imageAnswer, typeAnswer, keyAnswer, vpcAnswer, subnetAnswer, sgAnswer].find((answer) => !answer.ok)
      setError(firstError ? firstError.error : '')
      const nextImages = imageAnswer.ok ? parseImages(imageAnswer.result) : []
      const nextTypes = typeAnswer.ok ? parseInstanceTypes(typeAnswer.result) : []
      const nextKeys = keyAnswer.ok ? parseKeyPairs(keyAnswer.result) : []
      const nextVpcs = vpcAnswer.ok ? parseVpcs(vpcAnswer.result) : []
      const nextSubnets = subnetAnswer.ok ? parseSubnets(subnetAnswer.result) : []
      const nextGroups = sgAnswer.ok ? parseSecurityGroups(sgAnswer.result) : []
      const nextProfiles = profileList || []
      setImages(nextImages)
      setTypes(nextTypes)
      setKeyPairs(nextKeys)
      setVpcs(nextVpcs)
      setSubnets(nextSubnets)
      setGroups(nextGroups)
      setProfiles(nextProfiles)
      setForm((current) => {
        const vpcId = current.vpcId || nextVpcs[0]?.id || ''
        const vpcSubnets = nextSubnets.filter((subnet) => !vpcId || subnet.vpcId === vpcId)
        const vpcGroups = nextGroups.filter((group) => !vpcId || group.vpcId === vpcId)
        const defaultGroup = vpcGroups.find((group) => group.groupName === 'default') || vpcGroups[0]
        return {
          ...current,
          imageId: current.imageId || nextImages[0]?.id || '',
          instanceType: current.instanceType || nextTypes.find((entry) => entry.instanceType === 't3.micro')?.instanceType || nextTypes[0]?.instanceType || 't3.micro',
          keyName: current.keyName || nextKeys[0]?.name || '',
          vpcId,
          subnetId: current.subnetId || vpcSubnets[0]?.id || nextSubnets[0]?.id || '',
          securityGroupIds: current.securityGroupIds.length ? current.securityGroupIds : defaultGroup ? [defaultGroup.id] : [],
          iamInstanceProfileArn: current.iamInstanceProfileArn || nextProfiles[0]?.arn || '',
        }
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  const imageOptions = useMemo(
    () => images.map((image) => ({ label: `${image.name || image.id} · ${image.architecture || 'x86_64'}`, value: image.id })),
    [images],
  )
  const typeOptions = useMemo(
    () => types.map((entry) => ({ label: `${entry.instanceType} · ${entry.vcpus} vCPU · ${entry.memory} MiB`, value: entry.instanceType })),
    [types],
  )
  const keyOptions = useMemo(() => keyPairs.map((pair) => ({ label: pair.name, value: pair.name })), [keyPairs])
  const vpcOptions = useMemo(() => vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })), [vpcs])
  const subnetOptions = useMemo(
    () => subnets.filter((subnet) => !form.vpcId || subnet.vpcId === form.vpcId).map((subnet) => ({
      label: `${subnet.name || subnet.id} · ${subnet.cidr} · ${subnet.az}`,
      value: subnet.id,
    })),
    [subnets, form.vpcId],
  )
  const groupOptions = useMemo(
    () =>
      groups
        .filter((group) => !form.vpcId || group.vpcId === form.vpcId)
        .map((group) => ({ label: `${group.groupName} (${group.id})`, value: group.id })),
    [groups, form.vpcId],
  )
  const profileOptions = useMemo(
    () => [
      { label: 'No instance profile', value: '' },
      ...profiles.map((profile) => ({ label: `${profile.name} · ${profile.arn}`, value: profile.arn })),
    ],
    [profiles],
  )

  const selectedImage = images.find((image) => image.id === form.imageId)
  const selectedType = types.find((entry) => entry.instanceType === form.instanceType)
  const userDataProblem = userDataError(form.userData)

  const setField = (name, value) => setForm((current) => ({ ...current, [name]: value }))
  const toggleGroup = (id) =>
    setForm((current) => ({
      ...current,
      securityGroupIds: current.securityGroupIds.includes(id)
        ? current.securityGroupIds.filter((item) => item !== id)
        : [...current.securityGroupIds, id],
    }))

  const changeVpc = (vpcId) =>
    setForm((current) => {
      const vpcSubnets = subnets.filter((subnet) => !vpcId || subnet.vpcId === vpcId)
      const vpcGroups = groups.filter((group) => !vpcId || group.vpcId === vpcId)
      const defaultGroup = vpcGroups.find((group) => group.groupName === 'default') || vpcGroups[0]
      return {
        ...current,
        vpcId,
        subnetId: vpcSubnets[0]?.id || '',
        securityGroupIds: defaultGroup ? [defaultGroup.id] : [],
      }
    })

  const launch = async () => {
    if (!form.imageId) {
      addFlash('error', 'Choose an AMI before launching.')
      return
    }
    if (!form.subnetId) {
      addFlash('error', 'Choose a subnet before launching.')
      return
    }
    if (form.securityGroupIds.length === 0) {
      addFlash('error', 'Choose at least one security group before launching.')
      return
    }
    if (userDataProblem) {
      addFlash('error', userDataProblem)
      return
    }
    setBusy(true)
    try {
      const tags = [form.tags, form.name ? `Name=${form.name}` : ''].filter(Boolean).join(', ')
      const answer = await ec2Call(account, region, 'run-instances', {
        ImageId: form.imageId,
        InstanceType: form.instanceType,
        MinCount: form.count || '1',
        MaxCount: form.count || '1',
        KeyName: form.keyName,
        SubnetId: form.subnetId,
        SecurityGroupIds: form.securityGroupIds.join(','),
        UserData: form.userData,
        Tags: tags,
        IamInstanceProfileArn: form.iamInstanceProfileArn,
      })
      if (!answer.ok) {
        addFlash('error', `Could not launch the instance: ${answer.error}.`)
        return
      }
      const created = parseInstancesAnswer(answer.result)
      const createdId = created[0] || ''
      if (createdId && form.subnetId) {
        const eniAnswer = await ec2Call(account, region, 'create-network-interface', {
          SubnetId: form.subnetId,
          Description: `Primary network interface for ${createdId}`,
          SecurityGroupIds: form.securityGroupIds.join(','),
        })
        const eniId = eniAnswer.ok ? firstOf(eniAnswer.result?.networkInterfaceId) : ''
        if (eniId) {
          await ec2Call(account, region, 'attach-network-interface', {
            NetworkInterfaceId: eniId,
            InstanceId: createdId,
            DeviceIndex: '0',
          })
        }
      }
      if (createdId) {
        navigate(`/ec2/instances/${encodeURIComponent(createdId)}?region=${region}`, {
          state: { flash: `Instance ${createdId} launched.` },
        })
      } else {
        navigate(`/ec2/instances?region=${region}`, { state: { flash: 'Instance launched.' } })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Ec2Page
      activeHref="/ec2/instances"
      breadcrumbs={ec2Breadcrumbs(
        region,
        { text: 'Instances', href: `/ec2/instances?region=${region}` },
        { text: 'Launch an instance', href: `/ec2/launch-instance?region=${region}` },
      )}
      title="Launch an instance"
      description="Choose an AMI, instance type, key pair and network settings, then launch."
      flash={flash}
      error={error}
      errorHeader="Could not read the launch options"
    >
      <SpaceBetween size="l">
        <Form
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => navigate(`/ec2/instances?region=${region}`)}>Cancel</Button>
              <Button variant="primary" loading={busy || loading} onClick={launch}>Launch instance</Button>
            </SpaceBetween>
          }
        >
          <Container header={<Header variant="h2">Name and tags</Header>}>
            <SpaceBetween size="m">
              <FormField label="Name" description="A Name tag for the instance.">
                <Input value={form.name} onChange={({ detail }) => setField('name', detail.value)} placeholder="My web server" ariaLabel="Name" />
              </FormField>
              <FormField label="Additional tags" description="Click a tag to remove it, or add a key and value.">
                <TagsEditor value={form.tags} onChange={(next) => setField('tags', next)} label="Additional tags" />
              </FormField>
            </SpaceBetween>
          </Container>

          <Container header={<Header variant="h2">Application and OS Images (Amazon Machine Image)</Header>}>
            <FormField label="Amazon Machine Image (AMI)" description={selectedImage?.description || 'Choose an image to launch.'}>
              <Select
                selectedOption={optionFor(imageOptions, form.imageId)}
                options={imageOptions}
                onChange={({ detail }) => setField('imageId', detail.selectedOption?.value || '')}
                placeholder="Choose an AMI"
                ariaLabel="Amazon Machine Image (AMI)"
              />
            </FormField>
          </Container>

          <Container header={<Header variant="h2">Instance type</Header>}>
            <FormField label="Instance type" description={selectedType ? `${selectedType.vcpus} vCPU · ${selectedType.memory} MiB · ${selectedType.network}` : 'Choose an instance type.'}>
              <Select
                selectedOption={optionFor(typeOptions, form.instanceType)}
                options={typeOptions}
                onChange={({ detail }) => setField('instanceType', detail.selectedOption?.value || '')}
                placeholder="Choose an instance type"
                ariaLabel="Instance type"
              />
            </FormField>
          </Container>

          <Container header={<Header variant="h2">Key pair (login)</Header>}>
            <SpaceBetween size="s">
              <FormField label="Key pair name">
                <Select
                  selectedOption={optionFor(keyOptions, form.keyName)}
                  options={keyOptions}
                  onChange={({ detail }) => setField('keyName', detail.selectedOption?.value || '')}
                  placeholder="Choose a key pair"
                  empty="No key pairs exist in this Region."
                  ariaLabel="Key pair name"
                />
              </FormField>
              <Button variant="link" onClick={() => setModal('key-pair')}>
                Create key pair
              </Button>
            </SpaceBetween>
          </Container>

          <Container header={<Header variant="h2">Network settings</Header>}>
            <SpaceBetween size="m">
              <FormField label="VPC">
                <Select
                  selectedOption={optionFor(vpcOptions, form.vpcId)}
                  options={vpcOptions}
                  onChange={({ detail }) => changeVpc(detail.selectedOption?.value || '')}
                  placeholder="Choose a VPC"
                  ariaLabel="VPC"
                />
              </FormField>
              <FormField label="Subnet" constraintText="Required">
                <Select
                  selectedOption={optionFor(subnetOptions, form.subnetId)}
                  options={subnetOptions}
                  onChange={({ detail }) => setField('subnetId', detail.selectedOption?.value || '')}
                  placeholder="Choose a subnet"
                  ariaLabel="Subnet"
                />
              </FormField>
              <FormField label="Security groups" description="Choose the firewalls that allow traffic to the instance." constraintText="Required">
                <SpaceBetween size="xs">
                  {groupOptions.map((group) => (
                    <Checkbox
                      key={group.value}
                      checked={form.securityGroupIds.includes(group.value)}
                      onChange={() => toggleGroup(group.value)}
                    >
                      {group.label}
                    </Checkbox>
                  ))}
                  {groupOptions.length === 0 && <Box color="text-body-secondary">No security groups in this VPC.</Box>}
                  <Button variant="link" onClick={() => setModal('security-group')}>
                    Create security group
                  </Button>
                </SpaceBetween>
              </FormField>
              <FormField label="Number of instances">
                <Input type="number" value={form.count} onChange={({ detail }) => setField('count', detail.value)} ariaLabel="Number of instances" />
              </FormField>
            </SpaceBetween>
          </Container>

          <Container header={<Header variant="h2">Advanced details</Header>}>
            <SpaceBetween size="m">
              <FormField label="IAM instance profile ARN" description="Optional. The role the instance assumes. The list is read from IAM.">
                <Select
                  selectedOption={optionFor(profileOptions, form.iamInstanceProfileArn)}
                  options={profileOptions}
                  onChange={({ detail }) => setField('iamInstanceProfileArn', detail.selectedOption?.value || '')}
                  placeholder="Choose an instance profile"
                  ariaLabel="IAM instance profile ARN"
                />
              </FormField>
              <FormField
                label="User data"
                description="Cloud-init script or commands run at launch."
                constraintText="Up to 16 KB"
                errorText={userDataProblem || undefined}
              >
                <Textarea
                  value={form.userData}
                  onChange={({ detail }) => setField('userData', detail.value)}
                  placeholder={USER_DATA_EXAMPLE}
                  rows={6}
                  ariaLabel="User data"
                />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>

        <Container header={<Header variant="h2">Summary</Header>}>
          <ColumnLayout columns={3} variant="text-grid">
            <div>
              <Box variant="awsui-key-label">Number of instances</Box>
              <Box>{form.count || '1'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Software image (AMI)</Box>
              <Box>{text(selectedImage?.name || form.imageId)}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Instance type</Box>
              <Box>{text(form.instanceType)}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Key pair</Box>
              <Box>{text(form.keyName)}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Subnet</Box>
              <Box>{text(form.subnetId)}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Security groups</Box>
              <Box>{form.securityGroupIds.length ? form.securityGroupIds.join(', ') : 'Default'}</Box>
            </div>
          </ColumnLayout>
        </Container>
      </SpaceBetween>

      {modal === 'key-pair' && (
        <CreateModal
          header="Create key pair"
          submitLabel="Create key pair"
          busy={busy}
          fields={[
            { name: 'KeyName', label: 'Key pair name', required: true },
            { name: 'KeyType', label: 'Key type', type: 'select', options: optionsOf(['rsa', 'ed25519']), default: 'rsa' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            setBusy(true)
            try {
              const answer = await ec2Call(account, region, 'create-key-pair', values)
              if (!answer.ok) {
                addFlash('error', `Could not create the key pair: ${answer.error}.`)
                return
              }
              const refreshed = await ec2Call(account, region, 'describe-key-pairs')
              if (refreshed.ok) setKeyPairs(parseKeyPairs(refreshed.result))
              setField('keyName', values.KeyName)
              const material = firstOf(answer.result?.keyMaterial)
              setPrivateKey(material || '')
              setModal(material ? 'private-key' : '')
              addFlash('success', 'Key pair created.')
            } finally {
              setBusy(false)
            }
          }}
        />
      )}

      {modal === 'private-key' && (
        <Modal visible onDismiss={() => setModal('')} header="Private key created">
          <SpaceBetween size="m">
            <Alert type="warning" header="Save this private key">
              This is the only time the private key is shown. Download or copy it now.
            </Alert>
            <Textarea value={privateKey} readOnly rows={10} ariaLabel="Private key" />
            <CopyToClipboard copyButtonAriaLabel="Copy private key" textToCopy={privateKey} />
          </SpaceBetween>
        </Modal>
      )}

      {modal === 'security-group' && (
        <CreateModal
          header="Create security group"
          submitLabel="Create security group"
          busy={busy}
          initial={{ VpcId: form.vpcId }}
          fields={[
            { name: 'GroupName', label: 'Security group name', required: true },
            { name: 'GroupDescription', label: 'Description', description: 'Optional; the emulator uses the group name when empty.' },
            { name: 'VpcId', label: 'VPC', type: 'select', required: true, options: vpcOptions },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            setBusy(true)
            try {
              const answer = await ec2Call(account, region, 'create-security-group', values)
              if (!answer.ok) {
                addFlash('error', `Could not create the security group: ${answer.error}.`)
                return
              }
              const createdId = firstOf(answer.result?.groupId)
              const refreshed = await ec2Call(account, region, 'describe-security-groups')
              if (refreshed.ok) setGroups(parseSecurityGroups(refreshed.result))
              if (createdId) {
                setForm((current) => ({
                  ...current,
                  securityGroupIds: [...new Set([...current.securityGroupIds, createdId])],
                }))
              }
              setModal('')
              addFlash('success', 'Security group created.')
            } finally {
              setBusy(false)
            }
          }}
        />
      )}
    </Ec2Page>
  )
}

function parseInstancesAnswer(result) {
  return firstOfArray(result?.instancesSet, 'instanceId')
}

function firstOfArray(value, key) {
  const entries = Array.isArray(value) ? value : value ? [value] : []
  return entries.map((entry) => firstOf(entry?.[key])).filter(Boolean)
}

// ---------------------------------------------------------------------------
// Instance types, spot requests, capacity reservations, fleets, launch templates
// ---------------------------------------------------------------------------

export function EC2InstanceTypes() {
  const { rows, loading, error, load, flash } = useResource('describe-instance-types', parseInstanceTypes)
  const { region } = useSession()
  return (
    <Ec2Page
      activeHref="/ec2/instance-types"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Instance types', href: `/ec2/instance-types?region=${region}` })}
      title="Instance types"
      description="Instance types available in this Region."
      flash={flash}
      error={error}
      errorHeader="Could not read instance types"
      actions={<Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />}
    >
      <ConsoleTable
        tableId="ec2-instance-types"
        items={rows}
        paginated
        itemNoun="instance types"
        filterPlaceholder="Filter instance types"
        loading={loading}
        loadingText="Reading instance types"
        trackBy={(item) => item.instanceType}
        columnDefinitions={[
          { id: 'type', header: 'Instance type', cell: (item) => item.instanceType, sortingField: 'instanceType' },
          { id: 'vcpus', header: 'vCPUs', cell: (item) => item.vcpus },
          { id: 'memory', header: 'Memory (MiB)', cell: (item) => item.memory },
          { id: 'arch', header: 'Architecture', cell: (item) => text(item.architecture) },
          { id: 'network', header: 'Network performance', cell: (item) => text(item.network) },
          { id: 'storage', header: 'Storage', cell: (item) => item.storage },
          { id: 'free', header: 'Free tier eligible', cell: (item) => (item.freeTierEligible ? 'Yes' : 'No') },
        ]}
        header={<Header counter={`(${rows.length})`}>Instance types</Header>}
        empty={<Box textAlign="center">No instance types returned.</Box>}
      />
    </Ec2Page>
  )
}

export function EC2SpotRequests() {
  const { rows, loading, error, load, flash } = useResource('describe-spot-instance-requests', parseSpotRequests)
  const { region } = useSession()
  return (
    <Ec2Page
      activeHref="/ec2/spot-requests"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Spot requests', href: `/ec2/spot-requests?region=${region}` })}
      title="Spot requests"
      description={`Spot Instance requests in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read Spot requests"
      actions={<Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />}
    >
      <SpaceBetween size="l">
        <Alert type="info" header="Read-only in this emulator">
          The emulator implements DescribeSpotInstanceRequests. Spot Instance requests are listed when
          they exist, but launching a Spot request or cancelling one is not available here; use the
          Fleets page to launch Spot capacity through a fleet.
        </Alert>
        <ConsoleTable
          tableId="ec2-spot-requests"
          items={rows}
          paginated
          itemNoun="Spot requests"
          loading={loading}
          trackBy={(item) => item.id}
          columnDefinitions={[
            { id: 'id', header: 'Request ID', cell: (item) => item.id },
            { id: 'type', header: 'Request type', cell: (item) => item.type },
            { id: 'instanceType', header: 'Instance type', cell: (item) => item.instanceType },
            { id: 'state', header: 'State', cell: (item) => item.state },
            { id: 'status', header: 'Status', cell: (item) => item.status },
            { id: 'created', header: 'Created', cell: (item) => stamp(item.created) },
          ]}
          empty={<Box textAlign="center">You currently have no Spot Instance requests in this Region.</Box>}
          header={<Header counter={`(${rows.length})`}>Spot requests</Header>}
        />
      </SpaceBetween>
    </Ec2Page>
  )
}

export function EC2CapacityReservations() {
  const { rows, loading, error, load, flash } = useResource('describe-capacity-reservations', parseCapacityReservations)
  const { region } = useSession()
  return (
    <Ec2Page
      activeHref="/ec2/capacity-reservations"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Capacity reservations', href: `/ec2/capacity-reservations?region=${region}` })}
      title="Capacity Reservations"
      description={`Capacity Reservations in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read Capacity Reservations"
      actions={<Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />}
    >
      <SpaceBetween size="l">
        <Alert type="info" header="Read-only in this emulator">
          The emulator implements DescribeCapacityReservations. Existing reservations are listed, but
          creating or editing a Capacity Reservation is not available here.
        </Alert>
        <ConsoleTable
          tableId="ec2-capacity-reservations"
          items={rows}
          paginated
          itemNoun="Capacity Reservations"
          loading={loading}
          trackBy={(item) => item.id}
          columnDefinitions={[
            { id: 'id', header: 'Capacity Reservation ID', cell: (item) => item.id },
            { id: 'type', header: 'Instance type', cell: (item) => item.instanceType },
            { id: 'az', header: 'Availability Zone', cell: (item) => item.az },
            { id: 'total', header: 'Total', cell: (item) => item.total },
            { id: 'available', header: 'Available', cell: (item) => item.available },
            { id: 'state', header: 'State', cell: (item) => item.state },
          ]}
          empty={<Box textAlign="center">No Capacity Reservations in this Region.</Box>}
          header={<Header counter={`(${rows.length})`}>Capacity Reservations</Header>}
        />
      </SpaceBetween>
    </Ec2Page>
  )
}

export function EC2Fleets() {
  const { account, region, rows, loading, error, load, flash, act, busy } = useResource('describe-fleets', parseFleets)
  const [modal, setModal] = useState('')
  const [templates, setTemplates] = useState([])
  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-launch-templates').then((answer) => {
      if (answer.ok) setTemplates(parseLaunchTemplates(answer.result))
    })
  }, [account, region])
  return (
    <Ec2Page
      activeHref="/ec2/fleets"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Fleets', href: `/ec2/fleets?region=${region}` })}
      title="Fleets"
      description={`EC2 Fleets in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read fleets"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button variant="primary" onClick={() => setModal('create')}>Create fleet</Button>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <Alert type="info" header="How fleets work here">
          Fleets launch instances from a launch template. CreateFleet and DescribeFleets are available;
          an instant fleet launches its instances immediately and they appear on the Instances page. The
          emulator has no DeleteFleet, so a fleet record stays after its instances are terminated.
        </Alert>
        <ConsoleTable
          tableId="ec2-fleets"
          items={rows}
          paginated
          itemNoun="fleets"
          loading={loading}
          trackBy={(item) => item.id}
          columnDefinitions={[
            { id: 'id', header: 'Fleet ID', cell: (item) => item.id },
            { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
            { id: 'type', header: 'Type', cell: (item) => item.type },
            { id: 'target', header: 'Target capacity', cell: (item) => `${text(item.fulfilledCapacity)} of ${text(item.totalTarget)}` },
            { id: 'instances', header: 'Instances', cell: (item) => item.instances.map((entry) => entry.instanceId).join(', ') || '\u2014' },
            { id: 'created', header: 'Created', cell: (item) => stamp(item.createTime) },
          ]}
          empty={<Box textAlign="center">No fleets in this Region.</Box>}
          header={<Header counter={`(${rows.length})`}>Fleets</Header>}
        />
      </SpaceBetween>
      {modal === 'create' && (
        <CreateModal
          header="Create fleet"
          submitLabel="Create fleet"
          busy={busy}
          fields={[
            { name: 'Type', label: 'Fleet type', type: 'select', options: optionsOf(['instant', 'maintain', 'request']), default: 'instant' },
            {
              name: 'LaunchTemplateId',
              label: 'Launch template',
              type: 'select',
              required: true,
              options: templates.map((template) => ({ label: template.name, value: template.id })),
            },
            { name: 'TotalTargetCapacity', label: 'Total target capacity', default: '1' },
            { name: 'DefaultTargetCapacityType', label: 'Default target capacity type', type: 'select', options: optionsOf(['on-demand', 'spot']), default: 'on-demand' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-fleet', values, 'create the fleet')
            if (answer?.ok) setModal('')
          }}
        />
      )}
    </Ec2Page>
  )
}

export function EC2LaunchTemplates() {
  const navigate = useNavigate()
  const { account, region, rows, loading, error, load, flash, selected, setSelected, act, busy } = useResource(
    'describe-launch-templates',
    parseLaunchTemplates,
  )
  const [modal, setModal] = useState('')
  const [images, setImages] = useState([])
  const [types, setTypes] = useState([])
  const [keyPairs, setKeyPairs] = useState([])
  const [groups, setGroups] = useState([])
  useEffect(() => {
    if (!account) return
    Promise.all([
      ec2Call(account, region, 'describe-images'),
      ec2Call(account, region, 'describe-instance-types'),
      ec2Call(account, region, 'describe-key-pairs'),
      ec2Call(account, region, 'describe-security-groups'),
    ]).then(([imageAnswer, typeAnswer, keyAnswer, sgAnswer]) => {
      if (imageAnswer.ok) setImages(parseImages(imageAnswer.result))
      if (typeAnswer.ok) setTypes(parseInstanceTypes(typeAnswer.result))
      if (keyAnswer.ok) setKeyPairs(parseKeyPairs(keyAnswer.result))
      if (sgAnswer.ok) setGroups(parseSecurityGroups(sgAnswer.result))
    })
  }, [account, region])
  const imageOptions = useMemo(
    () => images.map((image) => ({ label: `${image.name || image.id} · ${image.architecture || 'x86_64'}`, value: image.id })),
    [images],
  )
  const typeOptions = useMemo(
    () => types.map((entry) => ({ label: `${entry.instanceType} · ${entry.vcpus} vCPU · ${entry.memory} MiB`, value: entry.instanceType })),
    [types],
  )
  const keyOptions = useMemo(() => keyPairs.map((pair) => ({ label: pair.name, value: pair.name })), [keyPairs])
  const groupOptions = useMemo(
    () => groups.map((group) => ({ label: `${group.groupName} (${group.id}) · ${group.vpcId}`, value: group.id })),
    [groups],
  )
  return (
    <Ec2Page
      activeHref="/ec2/launch-templates"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Launch templates', href: `/ec2/launch-templates?region=${region}` })}
      title="Launch templates"
      description={`Launch templates in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read launch templates"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button variant="primary" onClick={() => setModal('create')}>Create launch template</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-launch-templates"
        items={rows}
        paginated
        itemNoun="launch templates"
        filterPlaceholder="Filter launch templates"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Launch template name',
            cell: (item) => (
              <Link onFollow={() => navigate(`/ec2/launch-templates/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.name}
              </Link>
            ),
          },
          { id: 'id', header: 'Launch template ID', cell: (item) => item.id },
          { id: 'default', header: 'Default version', cell: (item) => item.defaultVersion },
          { id: 'latest', header: 'Latest version', cell: (item) => item.latestVersion },
          { id: 'created', header: 'Create time', cell: (item) => stamp(item.createTime) },
        ]}
        header={<Header counter={`(${rows.length})`}>Launch templates</Header>}
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box color="text-body-secondary">No launch templates in this Region.</Box>
              <Button variant="primary" onClick={() => setModal('create')}>Create launch template</Button>
            </SpaceBetween>
          </Box>
        }
      />
      {selected.length > 0 && (
        <Container header={<Header variant="h2">Actions</Header>}>
          <Button
            loading={busy}
            onClick={async () => {
              for (const item of selected) await act('delete-launch-template', { LaunchTemplateId: item.id }, 'delete the launch template')
              setSelected([])
            }}
          >
            Delete selected launch templates
          </Button>
        </Container>
      )}
      {modal === 'create' && (
        <CreateModal
          header="Create launch template"
          submitLabel="Create launch template"
          busy={busy}
          initial={{
            ImageId: images[0]?.id || '',
            InstanceType: types.find((entry) => entry.instanceType === 't3.micro')?.instanceType || types[0]?.instanceType || 't3.micro',
            KeyName: keyPairs[0]?.name || '',
          }}
          fields={[
            { name: 'LaunchTemplateName', label: 'Launch template name', required: true },
            { name: 'VersionDescription', label: 'Version description' },
            { name: 'ImageId', label: 'Application and OS Images (AMI)', type: 'select', required: true, options: imageOptions, placeholder: 'Choose an AMI' },
            { name: 'InstanceType', label: 'Instance type', type: 'select', options: typeOptions, placeholder: 'Choose an instance type' },
            { name: 'KeyName', label: 'Key pair name', type: 'select', options: keyOptions, placeholder: 'Choose a key pair' },
            { name: 'SecurityGroupIds', label: 'Security groups', type: 'multiselect', options: groupOptions, placeholder: 'Choose security groups' },
            { name: 'UserData', label: 'User data', type: 'textarea', placeholder: USER_DATA_EXAMPLE, validate: userDataError },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-launch-template', values, 'create the launch template')
            if (answer?.ok) {
              setModal('')
              const createdId = firstOf(answer.result?.launchTemplate?.launchTemplateId)
              if (createdId) navigate(`/ec2/launch-templates/${encodeURIComponent(createdId)}?region=${region}`)
            }
          }}
        />
      )}
    </Ec2Page>
  )
}

export function EC2LaunchTemplateDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [template, setTemplate] = useState(null)
  const [versions, setVersions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [defaultVersion, setDefaultVersion] = useState('')
  const [images, setImages] = useState([])
  const [types, setTypes] = useState([])
  const [keyPairs, setKeyPairs] = useState([])
  const [groups, setGroups] = useState([])

  useEffect(() => {
    if (!account) return
    Promise.all([
      ec2Call(account, region, 'describe-images'),
      ec2Call(account, region, 'describe-instance-types'),
      ec2Call(account, region, 'describe-key-pairs'),
      ec2Call(account, region, 'describe-security-groups'),
    ]).then(([imageAnswer, typeAnswer, keyAnswer, sgAnswer]) => {
      if (imageAnswer.ok) setImages(parseImages(imageAnswer.result))
      if (typeAnswer.ok) setTypes(parseInstanceTypes(typeAnswer.result))
      if (keyAnswer.ok) setKeyPairs(parseKeyPairs(keyAnswer.result))
      if (sgAnswer.ok) setGroups(parseSecurityGroups(sgAnswer.result))
    })
  }, [account, region])

  const imageOptions = useMemo(
    () => images.map((image) => ({ label: `${image.name || image.id} · ${image.architecture || 'x86_64'}`, value: image.id })),
    [images],
  )
  const typeOptions = useMemo(
    () => types.map((entry) => ({ label: `${entry.instanceType} · ${entry.vcpus} vCPU · ${entry.memory} MiB`, value: entry.instanceType })),
    [types],
  )
  const keyOptions = useMemo(() => keyPairs.map((pair) => ({ label: pair.name, value: pair.name })), [keyPairs])
  const groupOptions = useMemo(
    () => groups.map((group) => ({ label: `${group.groupName} (${group.id}) · ${group.vpcId}`, value: group.id })),
    [groups],
  )
  const defaultData = versions.find((entry) => entry.defaultVersion)?.data || {}

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const [templatesAnswer, versionsAnswer] = await Promise.all([
        ec2Call(account, region, 'describe-launch-templates', { LaunchTemplateIds: id }),
        ec2Call(account, region, 'describe-launch-template-versions', { LaunchTemplateId: id }),
      ])
      if (!templatesAnswer.ok) {
        setError(templatesAnswer.error)
        setTemplate(null)
      } else {
        setTemplate(parseLaunchTemplates(templatesAnswer.result)[0] || null)
        setError('')
      }
      const list = versionsAnswer.ok ? parseLaunchTemplateVersions(versionsAnswer.result) : []
      setVersions(list)
      if (list.length) setDefaultVersion(list.find((entry) => entry.defaultVersion)?.versionNumber || list[0].versionNumber)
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
      activeHref="/ec2/launch-templates"
      breadcrumbs={ec2Breadcrumbs(
        region,
        { text: 'Launch templates', href: `/ec2/launch-templates?region=${region}` },
        { text: template?.name || id, href: `/ec2/launch-templates/${encodeURIComponent(id)}?region=${region}` },
      )}
      title={template?.name || id}
      description="Launch template versions and default version."
      flash={flash}
      error={error}
      errorHeader="Could not read the launch template"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button onClick={() => setModal('create-version')}>Create new version</Button>
          <Button variant="primary" onClick={() => setModal('delete')}>Delete</Button>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <ColumnLayout columns={3} variant="text-grid">
            <div>
              <Box variant="awsui-key-label">Launch template ID</Box>
              <Box>{id}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Launch template name</Box>
              <Box>{text(template?.name)}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Default version</Box>
              <Box>{text(template?.defaultVersion)}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Latest version</Box>
              <Box>{text(template?.latestVersion)}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Created by</Box>
              <Box>{text(template?.createdBy)}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Create time</Box>
              <Box>{stamp(template?.createTime)}</Box>
            </div>
          </ColumnLayout>
          {template?.tags?.length > 0 && (
            <Box margin={{ top: 'm' }}>
              <TagsPanel account={account} region={region} resourceId={id} tags={template.tags} reload={load} addFlash={addFlash} />
            </Box>
          )}
        </Container>

        <Container
          header={
            <Header
              variant="h2"
              counter={`(${versions.length})`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Select
                    selectedOption={optionFor(optionsOf(versions.map((entry) => entry.versionNumber)), defaultVersion)}
                    options={optionsOf(versions.map((entry) => entry.versionNumber))}
                    onChange={({ detail }) => setDefaultVersion(detail.selectedOption?.value || '')}
                    ariaLabel="Default version"
                  />
                  <Button
                    loading={busy}
                    onClick={() => act('modify-launch-template', { LaunchTemplateId: id, SetDefaultVersion: defaultVersion }, 'set the default version')}
                  >
                    Set default version
                  </Button>
                </SpaceBetween>
              }
            >
              Versions
            </Header>
          }
        >
          <ConsoleTable
            tableId="ec2-launch-template-versions"
            items={versions}
            itemNoun="versions"
            loading={loading}
            trackBy={(item) => item.id}
            columnDefinitions={[
              { id: 'version', header: 'Version', cell: (item) => item.versionNumber },
              { id: 'description', header: 'Version description', cell: (item) => text(item.versionDescription) },
              { id: 'ami', header: 'AMI', cell: (item) => text(item.data?.imageId) },
              { id: 'type', header: 'Instance type', cell: (item) => text(item.data?.instanceType) },
              { id: 'key', header: 'Key pair', cell: (item) => text(item.data?.keyName) },
              { id: 'default', header: 'Default', cell: (item) => (item.defaultVersion ? 'Yes' : 'No') },
              { id: 'created', header: 'Create time', cell: (item) => stamp(item.createTime) },
            ]}
            empty={<Box textAlign="center">No versions returned.</Box>}
          />
        </Container>
      </SpaceBetween>

      {modal === 'create-version' && (
        <CreateModal
          header="Create launch template version"
          submitLabel="Create version"
          busy={busy}
          initial={{
            ImageId: firstOf(defaultData.imageId) || images[0]?.id || '',
            InstanceType: firstOf(defaultData.instanceType) || types.find((entry) => entry.instanceType === 't3.micro')?.instanceType || types[0]?.instanceType || 't3.micro',
            KeyName: firstOf(defaultData.keyName) || keyPairs[0]?.name || '',
          }}
          fields={[
            { name: 'SourceVersion', label: 'Source version', type: 'select', options: optionsOf(versions.map((entry) => entry.versionNumber)), default: template?.defaultVersion || '1' },
            { name: 'VersionDescription', label: 'Version description' },
            { name: 'ImageId', label: 'Application and OS Images (AMI)', type: 'select', required: true, options: imageOptions, placeholder: 'Choose an AMI' },
            { name: 'InstanceType', label: 'Instance type', type: 'select', options: typeOptions, placeholder: 'Choose an instance type' },
            { name: 'KeyName', label: 'Key pair name', type: 'select', options: keyOptions, placeholder: 'Choose a key pair' },
            { name: 'SecurityGroupIds', label: 'Security groups', type: 'multiselect', options: groupOptions, placeholder: 'Choose security groups' },
            { name: 'UserData', label: 'User data', type: 'textarea', placeholder: USER_DATA_EXAMPLE, validate: userDataError },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={(values) => act('create-launch-template-version', { ...values, LaunchTemplateId: id }, 'create the launch template version')}
        />
      )}

      {modal === 'delete' && (
        <ConfirmModal
          header="Delete launch template"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            const answer = await act('delete-launch-template', { LaunchTemplateId: id }, 'delete the launch template')
            if (answer?.ok) navigate(`/ec2/launch-templates?region=${region}`)
          }}
        >
          Delete launch template {template?.name || id} and all of its versions?
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

export function EC2AMIs() {
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource(
    'describe-images',
    parseImages,
  )
  const [modal, setModal] = useState('')
  const [permission, setPermission] = useState(null)
  const [edit, setEdit] = useState({ OperationType: 'add', UserIds: '', UserGroups: '' })

  const inspectPermissions = async (item) => {
    const answer = await ec2Call(account, region, 'describe-image-attribute', { ImageId: item.id, Attribute: 'launchPermission' })
    if (!answer.ok) {
      addFlash('error', `Could not read launch permissions: ${answer.error}.`)
      return
    }
    setPermission({ image: item, ...parseImageAttribute(answer.result) })
    setEdit({ OperationType: 'add', UserIds: '', UserGroups: '' })
    setModal('permissions')
  }

  return (
    <Ec2Page
      activeHref="/ec2/amis"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'AMIs', href: `/ec2/amis?region=${region}` })}
      title="AMIs"
      description={`Amazon Machine Images available in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read AMIs"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            disabled={selected.length !== 1}
            onClick={() => inspectPermissions(selected[0])}
          >
            Launch permissions
          </Button>
          <Button
            disabled={selected.length !== 1 || selected[0]?.ownerId !== account}
            onClick={() => setModal('deregister')}
          >
            Deregister AMI
          </Button>
          <Button variant="primary" onClick={() => setModal('register')}>Register AMI</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-amis"
        items={rows}
        paginated
        itemNoun="AMIs"
        filterPlaceholder="Filter AMIs"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'name', header: 'Name', cell: (item) => item.name || item.id, sortingField: 'name' },
          { id: 'id', header: 'AMI ID', cell: (item) => item.id },
          { id: 'owner', header: 'Owner', cell: (item) => item.ownerAlias || item.ownerId },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'arch', header: 'Architecture', cell: (item) => text(item.architecture) },
          { id: 'root', header: 'Root device type', cell: (item) => text(item.rootDeviceType) },
          { id: 'public', header: 'Public', cell: (item) => (item.public ? 'Yes' : 'No') },
          { id: 'platform', header: 'Platform', cell: (item) => text(item.platform) },
        ]}
        header={<Header counter={`(${rows.length})`}>AMIs</Header>}
        empty={<Box textAlign="center">No AMIs in this Region.</Box>}
      />

      {modal === 'register' && (
        <CreateModal
          header="Register AMI"
          submitLabel="Register AMI"
          busy={busy}
          fields={[
            { name: 'Name', label: 'Name', required: true },
            { name: 'Description', label: 'Description' },
            { name: 'ImageLocation', label: 'Image location', required: true, description: 'The image reference: a container image or a bucket/key. Required to register an AMI.', placeholder: 'container-reference or bucket/key' },
            { name: 'Architecture', label: 'Architecture', type: 'select', options: optionsOf(['x86_64', 'arm64']), default: 'x86_64' },
            { name: 'RootDeviceName', label: 'Root device name', default: '/dev/xvda' },
            { name: 'VirtualizationType', label: 'Virtualization type', type: 'select', options: optionsOf(['hvm', 'paravirtual']), default: 'hvm' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('register-image', values, 'register the AMI')
            if (answer?.ok) setModal('')
          }}
        />
      )}

      {modal === 'deregister' && (
        <ConfirmModal
          header="Deregister AMI"
          confirmLabel="Deregister"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            const item = selected[0]
            if (!item) return
            const answer = await act('deregister-image', { ImageId: item.id }, 'deregister the AMI')
            if (answer?.ok) {
              setSelected([])
              setModal('')
            }
          }}
        >
          Deregister {selected[0]?.name || selected[0]?.id}? Instances already launched from it are not affected.
        </ConfirmModal>
      )}

      {modal === 'permissions' && permission && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={`Launch permissions · ${permission.image?.name || permission.image?.id}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Close</Button>
                <Button
                  loading={busy}
                  onClick={async () => {
                    const answer = await act('reset-image-attribute', { ImageId: permission.image.id, Attribute: 'launchPermission' }, 'reset launch permissions')
                    if (answer?.ok) inspectPermissions(permission.image)
                  }}
                >
                  Reset permissions
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={async () => {
                    const answer = await act('modify-image-attribute', {
                      ImageId: permission.image.id,
                      Attribute: 'launchPermission',
                      OperationType: edit.OperationType,
                      UserIds: edit.UserIds,
                      UserGroups: edit.UserGroups,
                    }, 'modify launch permissions')
                    if (answer?.ok) inspectPermissions(permission.image)
                  }}
                >
                  Apply
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box variant="awsui-key-label">Current launch permissions</Box>
            {permission.launchPermissions.length > 0 ? (
              permission.launchPermissions.map((entry, index) => (
                <Box key={index}>{entry.userId ? `Account ${entry.userId}` : `Group ${entry.group}`}</Box>
              ))
            ) : (
              <Box color="text-body-secondary">No launch permissions shared.</Box>
            )}
            <FormField label="Operation">
              <Select
                selectedOption={optionFor(optionsOf(['add', 'remove']), edit.OperationType)}
                options={optionsOf(['add', 'remove'])}
                onChange={({ detail }) => setEdit((current) => ({ ...current, OperationType: detail.selectedOption?.value || 'add' }))}
                ariaLabel="Operation"
              />
            </FormField>
            <FormField label="Account IDs" description="Comma-separated AWS account IDs.">
              <Input value={edit.UserIds} onChange={({ detail }) => setEdit((current) => ({ ...current, UserIds: detail.value }))} ariaLabel="Account IDs" />
            </FormField>
            <FormField label="Groups" description="Use all to make the AMI public.">
              <Input value={edit.UserGroups} onChange={({ detail }) => setEdit((current) => ({ ...current, UserGroups: detail.value }))} ariaLabel="Groups" />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Security groups
// ---------------------------------------------------------------------------

function ruleSource(rule) {
  if (rule.cidrIpv4) return rule.cidrIpv4
  if (rule.cidrIpv6) return rule.cidrIpv6
  if (rule.prefixListId) return rule.prefixListId
  if (rule.referencedGroupId) return rule.referencedGroupId
  return '\u2014'
}

function SecurityRuleTable({ tableId, rows, direction, onRevoke, busy }) {
  return (
    <ConsoleTable
      tableId={tableId}
      items={rows}
      itemNoun="rules"
      loading={false}
      trackBy={(item) => item.id}
      columnDefinitions={[
        { id: 'protocol', header: 'Protocol', cell: (item) => item.ipProtocol === '-1' ? 'All' : item.ipProtocol },
        {
          id: 'ports',
          header: 'Port range',
          cell: (item) => (item.ipProtocol === '-1' ? 'All' : item.fromPort === item.toPort ? item.fromPort || 'All' : `${item.fromPort || 'All'} - ${item.toPort || 'All'}`),
        },
        { id: 'source', header: direction === 'Ingress' ? 'Source' : 'Destination', cell: (item) => ruleSource(item) },
        { id: 'description', header: 'Description', cell: (item) => text(item.description) },
        { id: 'type', header: 'Type', cell: (item) => (item.ipProtocol === '-1' ? 'All traffic' : item.ipProtocol === 'tcp' ? 'Custom TCP' : item.ipProtocol === 'udp' ? 'Custom UDP' : 'Custom') },
        {
          id: 'actions',
          header: '',
          cell: (item) => (
            <Button variant="inline-link" disabled={busy || !item.id} onClick={() => onRevoke(item)}>
              Remove
            </Button>
          ),
        },
      ]}
      header={<Header counter={`(${rows.length})`}>{direction} rules</Header>}
      empty={<Box textAlign="center">No {direction.toLowerCase()} rules.</Box>}
    />
  )
}

export function EC2SecurityGroups() {
  const navigate = useNavigate()
  const location = useLocation()
  const base = location.pathname.startsWith('/ec2/') ? '/ec2' : '/vpc'
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource(
    'describe-security-groups',
    parseSecurityGroups,
  )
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
      activeHref={`${base}/security-groups`}
      breadcrumbs={
        base === '/ec2'
          ? ec2Breadcrumbs(region, { text: 'Security groups', href: `/ec2/security-groups?region=${region}` })
          : vpcBreadcrumbs(region, { text: 'Security groups', href: `/vpc/security-groups?region=${region}` })
      }
      title="Security Groups"
      description={`Security groups in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read security groups"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button
            disabled={selected.length === 0}
            loading={busy}
            onClick={async () => {
              if (await blockedDelete(account, region, 'sg', selected, addFlash)) return
              for (const item of selected) await act('delete-security-group', { GroupId: item.id }, 'delete the security group')
              setSelected([])
            }}
          >
            Delete security groups
          </Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create security group</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-security-groups"
        items={rows}
        paginated
        itemNoun="security groups"
        filterPlaceholder="Find security groups"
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
              <Link onFollow={() => navigate(`${base}/security-groups/${encodeURIComponent(item.id)}?region=${region}`)}>
                {item.groupName}
              </Link>
            ),
          },
          { id: 'id', header: 'Security group ID', cell: (item) => item.id },
          { id: 'description', header: 'Description', cell: (item) => text(item.description) },
          { id: 'vpc', header: 'VPC ID', cell: (item) => text(item.vpcId) },
          { id: 'inbound', header: 'Inbound rules count', cell: (item) => item.inboundCount },
          { id: 'outbound', header: 'Outbound rules count', cell: (item) => item.outboundCount },
        ]}
        header={<Header counter={`(${rows.length})`}>Security Groups</Header>}
        empty={<Box textAlign="center">No security groups in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create security group"
          submitLabel="Create security group"
          busy={busy}
          fields={[
            { name: 'GroupName', label: 'Security group name', required: true },
            { name: 'GroupDescription', label: 'Description', description: 'Optional; the emulator uses the group name when empty.' },
            {
              name: 'VpcId',
              label: 'VPC',
              type: 'select',
              required: true,
              options: vpcs.map((vpc) => ({ label: `${vpc.name || vpc.id} · ${vpc.cidr}`, value: vpc.id })),
            },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-security-group', values, 'create the security group')
            if (answer?.ok) setModal('')
          }}
        />
      )}
    </Ec2Page>
  )
}

export function EC2SecurityGroupDetail() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const location = useLocation()
  const base = location.pathname.startsWith('/ec2/') ? '/ec2' : '/vpc'
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [group, setGroup] = useState(null)
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [selected, setSelected] = useState([])
  const [ruleForm, setRuleForm] = useState({
    IpProtocol: 'tcp',
    FromPort: '80',
    ToPort: '80',
    CidrIp: '0.0.0.0/0',
    SourceSecurityGroupId: '',
    Description: '',
  })

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const [groupAnswer, rulesAnswer] = await Promise.all([
        ec2Call(account, region, 'describe-security-groups', { GroupIds: id }),
        ec2Call(account, region, 'describe-security-group-rules', { SecurityGroupIds: id }),
      ])
      if (!groupAnswer.ok) {
        setError(groupAnswer.error)
        setGroup(null)
      } else {
        setGroup(parseSecurityGroups(groupAnswer.result)[0] || null)
        setError('')
      }
      setRules(rulesAnswer.ok ? parseSecurityGroupRules(rulesAnswer.result) : [])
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

  const inbound = rules.filter((rule) => !rule.isEgress)
  const outbound = rules.filter((rule) => rule.isEgress)

  const revoke = (direction, rule) => {
    const operation = direction === 'ingress' ? 'revoke-security-group-ingress' : 'revoke-security-group-egress'
    return act(operation, { GroupId: id, SecurityGroupRuleIds: rule.id }, `revoke the ${direction} rule`)
  }

  return (
    <Ec2Page
      activeHref={`${base}/security-groups`}
      breadcrumbs={
        base === '/ec2'
          ? ec2Breadcrumbs(
              region,
              { text: 'Security groups', href: `/ec2/security-groups?region=${region}` },
              { text: group?.groupName || id, href: `/ec2/security-groups/${encodeURIComponent(id)}?region=${region}` },
            )
          : vpcBreadcrumbs(
              region,
              { text: 'Security groups', href: `/vpc/security-groups?region=${region}` },
              { text: group?.groupName || id, href: `/vpc/security-groups/${encodeURIComponent(id)}?region=${region}` },
            )
      }
      title={group ? `${group.groupName} (${group.id})` : id}
      description="Inbound and outbound rules, details and tags."
      flash={flash}
      error={error}
      errorHeader="Could not read the security group"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            variant="primary"
            onClick={() => {
              setRuleForm({ IpProtocol: 'tcp', FromPort: '80', ToPort: '80', CidrIp: '0.0.0.0/0', SourceSecurityGroupId: '', Description: '' })
              setModal('add-ingress')
            }}
          >
            Edit inbound rules
          </Button>
          <Button
            onClick={() => {
              setRuleForm({ IpProtocol: 'tcp', FromPort: '443', ToPort: '443', CidrIp: '0.0.0.0/0', SourceSecurityGroupId: '', Description: '' })
              setModal('add-egress')
            }}
          >
            Add outbound rule
          </Button>
          <Button onClick={() => setModal('delete')}>Delete security group</Button>
        </SpaceBetween>
      }
    >
      {group ? (
        <Tabs
          tabs={[
            {
              id: 'details',
              label: 'Details',
              content: (
                <Container header={<Header variant="h2">Details</Header>}>
                  <ColumnLayout columns={4} variant="text-grid">
                    <div>
                      <Box variant="awsui-key-label">Security group name</Box>
                      <Box>{group.groupName}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Security group ID</Box>
                      <CopyToClipboard copyButtonAriaLabel="Copy security group ID" textToCopy={group.id} />
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Description</Box>
                      <Box>{text(group.description)}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">VPC ID</Box>
                      <Link onFollow={() => navigate(`/vpc/vpcs/${encodeURIComponent(group.vpcId)}?region=${region}`)}>
                        {text(group.vpcId)}
                      </Link>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Inbound rules count</Box>
                      <Box>{group.inboundCount}</Box>
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Outbound rules count</Box>
                      <Box>{group.outboundCount}</Box>
                    </div>
                  </ColumnLayout>
                </Container>
              ),
            },
            {
              id: 'inbound',
              label: 'Inbound rules',
              content: <SecurityRuleTable tableId="ec2-sg-inbound" rows={inbound} direction="Ingress" onRevoke={(rule) => revoke('ingress', rule)} busy={busy} />,
            },
            {
              id: 'outbound',
              label: 'Outbound rules',
              content: <SecurityRuleTable tableId="ec2-sg-outbound" rows={outbound} direction="Egress" onRevoke={(rule) => revoke('egress', rule)} busy={busy} />,
            },
            {
              id: 'tags',
              label: 'Tags',
              content: (
                <Container header={<Header variant="h2">Tags</Header>}>
                  <TagsPanel account={account} region={region} resourceId={group.id} tags={group.tags} reload={load} addFlash={addFlash} />
                </Container>
              ),
            },
          ]}
        />
      ) : (
        <Box>{loading ? 'Reading security group…' : 'The security group could not be read.'}</Box>
      )}

      {selected.length > 0 && (
        <Box margin={{ top: 's' }}>
          <Button variant="link" onClick={() => setSelected([])}>Clear selection</Button>
        </Box>
      )}

      {(modal === 'add-ingress' || modal === 'add-egress') && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={modal === 'add-ingress' ? 'Add inbound rule' : 'Add outbound rule'}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    act(
                      modal === 'add-ingress' ? 'authorize-security-group-ingress' : 'authorize-security-group-egress',
                      { GroupId: id, ...ruleForm },
                      modal === 'add-ingress' ? 'add the inbound rule' : 'add the outbound rule',
                    )
                  }
                >
                  Save rules
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Protocol">
              <Select
                selectedOption={optionFor(optionsOf(['tcp', 'udp', 'icmp', '-1']), ruleForm.IpProtocol)}
                options={optionsOf(['tcp', 'udp', 'icmp', '-1'])}
                onChange={({ detail }) => setRuleForm((current) => ({ ...current, IpProtocol: detail.selectedOption?.value || 'tcp' }))}
                ariaLabel="Protocol"
              />
            </FormField>
            <ColumnLayout columns={2}>
              <FormField label="From port">
                <Input value={ruleForm.FromPort} onChange={({ detail }) => setRuleForm((current) => ({ ...current, FromPort: detail.value }))} ariaLabel="From port" />
              </FormField>
              <FormField label="To port">
                <Input value={ruleForm.ToPort} onChange={({ detail }) => setRuleForm((current) => ({ ...current, ToPort: detail.value }))} ariaLabel="To port" />
              </FormField>
            </ColumnLayout>
            <FormField label="CIDR">
              <Input value={ruleForm.CidrIp} onChange={({ detail }) => setRuleForm((current) => ({ ...current, CidrIp: detail.value }))} ariaLabel="CIDR" />
            </FormField>
            <FormField label="Source security group ID">
              <Input value={ruleForm.SourceSecurityGroupId} onChange={({ detail }) => setRuleForm((current) => ({ ...current, SourceSecurityGroupId: detail.value }))} ariaLabel="Source security group ID" />
            </FormField>
            <FormField label="Description">
              <Input value={ruleForm.Description} onChange={({ detail }) => setRuleForm((current) => ({ ...current, Description: detail.value }))} ariaLabel="Description" />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}

      {modal === 'delete' && (
        <ConfirmModal
          header="Delete security group"
          confirmLabel="Delete"
          destructive
          busy={busy}
          onDismiss={() => setModal('')}
          onConfirm={async () => {
            const answer = await act('delete-security-group', { GroupId: id }, 'delete the security group')
            if (answer?.ok) navigate(`${base}/security-groups?region=${region}`)
          }}
        >
          Delete security group {group?.groupName || id}? Instances using it lose these rules.
        </ConfirmModal>
      )}
    </Ec2Page>
  )
}

// ---------------------------------------------------------------------------
// Elastic IPs, placement groups, key pairs, tags, settings
// ---------------------------------------------------------------------------

export function EC2ElasticIPs() {
  const navigate = useNavigate()
  const location = useLocation()
  const base = location.pathname.startsWith('/ec2/') ? '/ec2' : '/vpc'
  const { account, region, rows, loading, error, load, flash, addFlash, selected, setSelected, act, busy } = useResource(
    'describe-addresses',
    parseAddresses,
  )
  const [attributes, setAttributes] = useState({})
  const [instances, setInstances] = useState([])
  const [modal, setModal] = useState('')
  const [associateForm, setAssociateForm] = useState({ InstanceId: '', NetworkInterfaceId: '', PrivateIpAddress: '' })

  const loadAttributes = useCallback(async () => {
    if (!account) return
    const answer = await ec2Call(account, region, 'describe-addresses-attribute')
    if (answer.ok) {
      setAttributes(Object.fromEntries(parseAddressesAttributes(answer.result).map((entry) => [entry.allocationId, entry.ptrRecord])))
    }
  }, [account, region])

  useEffect(() => {
    loadAttributes()
  }, [loadAttributes, rows.length])

  useEffect(() => {
    if (!account) return
    ec2Call(account, region, 'describe-instances').then((answer) => {
      if (answer.ok) setInstances(parseInstances(answer.result))
    })
  }, [account, region])

  const address = selected[0]
  const instanceOptions = instances.map((instance) => ({
    label: `${instance.name || instance.id} · ${instance.state}`,
    value: instance.id,
  }))

  return (
    <Ec2Page
      activeHref={`${base}/elastic-ips`}
      breadcrumbs={
        base === '/ec2'
          ? ec2Breadcrumbs(region, { text: 'Elastic IPs', href: `/ec2/elastic-ips?region=${region}` })
          : vpcBreadcrumbs(region, { text: 'Elastic IPs', href: `/vpc/elastic-ips?region=${region}` })
      }
      title="Elastic IPs"
      description={`Elastic IP addresses in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read Elastic IPs"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={async () => { await load(); await loadAttributes() }} />
          <TagsActionButton account={account} region={region} selected={selected} reload={load} addFlash={addFlash} />
          <Button
            disabled={selected.length !== 1 || !address?.associationId}
            loading={busy}
            onClick={() => act('disassociate-address', { AssociationId: address.associationId }, 'disassociate the address')}
          >
            Disassociate
          </Button>
          <Button
            disabled={selected.length !== 1}
            onClick={() => {
              setAssociateForm({ InstanceId: instances[0]?.id || '', NetworkInterfaceId: '', PrivateIpAddress: '' })
              setModal('associate')
            }}
          >
            Associate
          </Button>
          <Button
            disabled={selected.length === 0}
            loading={busy}
            onClick={async () => {
              for (const item of selected) await act('release-address', { AllocationId: item.allocationId }, 'release the address')
              setSelected([])
            }}
          >
            Release
          </Button>
          <Button variant="primary" onClick={() => setModal('allocate')}>Allocate Elastic IP address</Button>
        </SpaceBetween>
      }
    >
      <Alert type="info">
        Elastic IPs are emulated AWS-shaped public addresses. They are allocated, associated and released as objects, but they are not routed or reachable outside the lab.
      </Alert>
      <ConsoleTable
        tableId="ec2-elastic-ips"
        items={rows}
        paginated
        itemNoun="Elastic IPs"
        filterPlaceholder="Filter Elastic IPs"
        loading={loading}
        trackBy={(item) => item.allocationId}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          {
            id: 'publicIp',
            header: 'Public IP address',
            cell: (item) => (
              <Link onFollow={() => navigate(`${base}/elastic-ips/${encodeURIComponent(item.allocationId)}?region=${region}`)}>
                {item.publicIp}
              </Link>
            ),
            sortingField: 'publicIp',
          },
          { id: 'allocationId', header: 'Allocation ID', cell: (item) => item.allocationId },
          { id: 'associationId', header: 'Association ID', cell: (item) => text(item.associationId) },
          { id: 'instanceId', header: 'Instance ID', cell: (item) => text(item.instanceId) },
          { id: 'eni', header: 'Network interface ID', cell: (item) => text(item.networkInterfaceId) },
          { id: 'privateIp', header: 'Private IP address', cell: (item) => text(item.privateIpAddress) },
          { id: 'domain', header: 'Domain', cell: (item) => item.domain },
          { id: 'ptr', header: 'PTR record', cell: (item) => text(attributes[item.allocationId]) },
        ]}
        header={<Header counter={`(${rows.length})`}>Elastic IPs</Header>}
        empty={<Box textAlign="center">No Elastic IP addresses in this Region.</Box>}
      />
      {modal === 'allocate' && (
        <CreateModal
          header="Allocate Elastic IP address"
          submitLabel="Allocate"
          busy={busy}
          fields={[
            { name: 'Domain', label: 'Network Border Group', type: 'select', options: optionsOf(['vpc']), default: 'vpc' },
            { name: 'Tags', label: 'Tags', type: 'tags' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('allocate-address', values, 'allocate the Elastic IP')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'associate' && address && (
        <CreateModal
          header={`Associate Elastic IP ${address.publicIp}`}
          submitLabel="Associate"
          busy={busy}
          initial={associateForm}
          fields={[
            { name: 'InstanceId', label: 'Instance', type: 'select', options: instanceOptions, required: true },
            { name: 'NetworkInterfaceId', label: 'Network interface ID' },
            { name: 'PrivateIpAddress', label: 'Private IP address' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act(
              'associate-address',
              { AllocationId: address.allocationId, ...values },
              'associate the Elastic IP',
            )
            if (answer?.ok) setModal('')
          }}
        />
      )}
    </Ec2Page>
  )
}

export function EC2PlacementGroups() {
  const { region, rows, loading, error, load, flash, selected, setSelected, act, busy } = useResource(
    'describe-placement-groups',
    parsePlacementGroups,
  )
  const [modal, setModal] = useState('')
  return (
    <Ec2Page
      activeHref="/ec2/placement-groups"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Placement groups', href: `/ec2/placement-groups?region=${region}` })}
      title="Placement groups"
      description={`Placement groups in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read placement groups"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            disabled={selected.length === 0}
            loading={busy}
            onClick={async () => {
              for (const item of selected) await act('delete-placement-group', { GroupName: item.name }, 'delete the placement group')
              setSelected([])
            }}
          >
            Delete
          </Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create placement group</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-placement-groups"
        items={rows}
        paginated
        itemNoun="placement groups"
        loading={loading}
        trackBy={(item) => item.id || item.name}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'name', header: 'Name', cell: (item) => item.name },
          { id: 'id', header: 'Placement group ID', cell: (item) => text(item.id) },
          { id: 'strategy', header: 'Placement strategy', cell: (item) => text(item.strategy) },
          { id: 'state', header: 'State', cell: (item) => <StatusIndicator type={stateType(item.state)}>{text(item.state)}</StatusIndicator> },
          { id: 'partitions', header: 'Partition count', cell: (item) => text(item.partitionCount, '0') },
          { id: 'spread', header: 'Spread level', cell: (item) => text(item.spreadLevel) },
        ]}
        header={<Header counter={`(${rows.length})`}>Placement groups</Header>}
        empty={<Box textAlign="center">No placement groups in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Create placement group"
          submitLabel="Create placement group"
          busy={busy}
          fields={[
            { name: 'GroupName', label: 'Name', required: true },
            { name: 'Strategy', label: 'Placement strategy', type: 'select', options: optionsOf(['cluster', 'spread', 'partition']), default: 'cluster' },
            { name: 'PartitionCount', label: 'Partition count', type: 'number', default: '2', required: true, when: (values) => values.Strategy === 'partition' },
            { name: 'SpreadLevel', label: 'Spread level', type: 'select', options: optionsOf(['host', 'rack']), default: 'host', when: (values) => values.Strategy === 'spread' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-placement-group', values, 'create the placement group')
            if (answer?.ok) setModal('')
          }}
        />
      )}
    </Ec2Page>
  )
}

export function EC2KeyPairs() {
  const { region, rows, loading, error, load, flash, selected, setSelected, act, busy } = useResource(
    'describe-key-pairs',
    parseKeyPairs,
  )
  const [modal, setModal] = useState('')
  const [privateKey, setPrivateKey] = useState('')

  return (
    <Ec2Page
      activeHref="/ec2/key-pairs"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Key pairs', href: `/ec2/key-pairs?region=${region}` })}
      title="Key pairs"
      description={`Key pairs in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read key pairs"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            disabled={selected.length === 0}
            loading={busy}
            onClick={async () => {
              for (const item of selected) await act('delete-key-pair', { KeyName: item.name }, 'delete the key pair')
              setSelected([])
            }}
          >
            Delete
          </Button>
          <Button disabled={selected.length > 0} onClick={() => setModal('import')}>Actions · Import key pair</Button>
          <Button variant="primary" onClick={() => setModal('create')}>Create key pair</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-key-pairs"
        items={rows}
        paginated
        itemNoun="key pairs"
        filterPlaceholder="Filter key pairs"
        loading={loading}
        trackBy={(item) => item.name}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'name', header: 'Key pair name', cell: (item) => item.name },
          { id: 'id', header: 'Key pair ID', cell: (item) => text(item.id) },
          { id: 'type', header: 'Key type', cell: (item) => item.keyType },
          { id: 'fingerprint', header: 'Key fingerprint', cell: (item) => text(item.fingerprint) },
          { id: 'created', header: 'Create time', cell: (item) => stamp(item.createTime) },
        ]}
        header={<Header counter={`(${rows.length})`}>Key pairs</Header>}
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box color="text-body-secondary">No key pairs in this Region.</Box>
              <Button variant="primary" onClick={() => setModal('create')}>Create key pair</Button>
            </SpaceBetween>
          </Box>
        }
      />
      {modal === 'create' && (
        <CreateModal
          header="Create key pair"
          submitLabel="Create key pair"
          busy={busy}
          fields={[
            { name: 'KeyName', label: 'Key pair name', required: true },
            { name: 'KeyType', label: 'Key type', type: 'select', options: optionsOf(['rsa', 'ed25519']), default: 'rsa' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-key-pair', values, 'create the key pair')
            if (answer?.ok) {
              setModal('')
              setPrivateKey(firstOf(answer.result?.keyMaterial))
              setModal('private-key')
            }
          }}
        />
      )}
      {modal === 'import' && (
        <CreateModal
          header="Import key pair"
          submitLabel="Import key pair"
          busy={busy}
          fields={[
            { name: 'KeyName', label: 'Key pair name', required: true },
            { name: 'PublicKeyMaterial', label: 'Public key material', type: 'textarea', required: true, placeholder: 'ssh-rsa AAAA…' },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('import-key-pair', values, 'import the key pair')
            if (answer?.ok) setModal('')
          }}
        />
      )}
      {modal === 'private-key' && (
        <Modal visible onDismiss={() => setModal('')} header="Private key created">
          <SpaceBetween size="m">
            <Alert type="warning" header="Save this private key">
              This is the only time the private key is shown. Download or copy it now.
            </Alert>
            <Textarea value={privateKey} readOnly rows={10} ariaLabel="Private key" />
            <CopyToClipboard copyButtonAriaLabel="Copy private key" textToCopy={privateKey} />
          </SpaceBetween>
        </Modal>
      )}
    </Ec2Page>
  )
}

export function EC2Tags() {
  const { region, rows, loading, error, load, flash, selected, setSelected, act, busy } = useResource(
    'describe-tags',
    parseTags,
  )
  const [modal, setModal] = useState('')
  return (
    <Ec2Page
      activeHref="/ec2/tags"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Tags', href: `/ec2/tags?region=${region}` })}
      title="Tags"
      description={`Tags on resources in ${region}.`}
      flash={flash}
      error={error}
      errorHeader="Could not read tags"
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
          <Button
            disabled={selected.length === 0}
            loading={busy}
            onClick={async () => {
              for (const item of selected) {
                await act('delete-tags', { ResourceIds: item.resourceId, Tags: `${item.key}=${item.value}` }, 'delete the tag')
              }
              setSelected([])
            }}
          >
            Delete tag
          </Button>
          <Button variant="primary" onClick={() => setModal('create')}>Manage tags</Button>
        </SpaceBetween>
      }
    >
      <ConsoleTable
        tableId="ec2-tags"
        items={rows}
        paginated
        itemNoun="tags"
        filterPlaceholder="Filter tags"
        loading={loading}
        trackBy={(item) => item.id}
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'resourceId', header: 'Resource ID', cell: (item) => item.resourceId },
          { id: 'resourceType', header: 'Resource type', cell: (item) => text(item.resourceType) },
          { id: 'key', header: 'Key', cell: (item) => item.key },
          { id: 'value', header: 'Value', cell: (item) => text(item.value) },
        ]}
        header={<Header counter={`(${rows.length})`}>Tags</Header>}
        empty={<Box textAlign="center">No tags in this Region.</Box>}
      />
      {modal === 'create' && (
        <CreateModal
          header="Manage tags"
          submitLabel="Add tag"
          busy={busy}
          fields={[
            { name: 'ResourceIds', label: 'Resource IDs', required: true, placeholder: 'i-…, vpc-…' },
            { name: 'Tags', label: 'Tags', type: 'tags', required: true },
          ]}
          onDismiss={() => setModal('')}
          onSubmit={async (values) => {
            const answer = await act('create-tags', values, 'create the tag')
            if (answer?.ok) setModal('')
          }}
        />
      )}
    </Ec2Page>
  )
}

export function EC2Settings() {
  const { region } = useSession()
  const [density, setDensity] = useState('comfortable')
  const [landing, setLanding] = useState('none')
  return (
    <Ec2Page
      activeHref="/ec2/settings"
      breadcrumbs={ec2Breadcrumbs(region, { text: 'Settings', href: `/ec2/settings?region=${region}` })}
      title="EC2 console preferences"
      description="Console preferences are kept in this browser."
    >
      <Container header={<Header variant="h2">Console preferences</Header>}>
        <SpaceBetween size="m">
          <FormField label="Default landing page">
            <Select
              selectedOption={optionFor(optionsOf(['none', 'dashboard', 'instances']), landing)}
              options={[
                { label: 'No default landing page has been set', value: 'none' },
                { label: 'EC2 Dashboard', value: 'dashboard' },
                { label: 'Instances', value: 'instances' },
              ]}
              onChange={({ detail }) => setLanding(detail.selectedOption?.value || 'none')}
              ariaLabel="Default landing page"
            />
          </FormField>
          <FormField label="Console density">
            <Select
              selectedOption={optionFor(optionsOf(['comfortable', 'compact']), density)}
              options={optionsOf(['comfortable', 'compact'])}
              onChange={({ detail }) => setDensity(detail.selectedOption?.value || 'comfortable')}
              ariaLabel="Console density"
            />
          </FormField>
        </SpaceBetween>
      </Container>
    </Ec2Page>
  )
}
