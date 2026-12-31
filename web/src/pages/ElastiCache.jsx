// ElastiCache: caches, the Create cache wizard, replication groups, serverless caches and
// the supporting subnet groups, parameter groups, users, user groups, snapshots and events.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Modal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import Toggle from '@cloudscape-design/components/toggle'
import { api } from '../api'
import { copyText } from '../clipboard'
import ConsoleTable from '../components/ConsoleTable'
import KeyValueEditor from '../components/KeyValueEditor'
import { emptyTagRows, filledTagRows, tagRowsToText } from '../tags'
import CopyValue from '../components/CopyValue'
import {
  ResourceMultiSelect,
  ResourceSelect,
  securityGroupOptions,
  subnetOptions,
  useBrowseRows,
  vpcOptions,
} from '../components/ResourcePicker'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { asList, execResult, namedList } from './elasticacheXml'

const SERVICE = 'elasticache'
const ENGINE_OPTIONS = [
  { value: 'valkey', label: 'Valkey - recommended' },
  { value: 'memcached', label: 'Memcached' },
  { value: 'redis', label: 'Redis OSS' },
]
const NODE_TYPES = [
  { value: 'cache.t3.micro', label: 'cache.t3.micro · 0.5 GiB' },
  { value: 'cache.t3.small', label: 'cache.t3.small · 1.37 GiB' },
  { value: 'cache.t3.medium', label: 'cache.t3.medium · 3.09 GiB' },
  { value: 'cache.r6g.large', label: 'cache.r6g.large · 13.07 GiB' },
  { value: 'cache.r7g.large', label: 'cache.r7g.large · 14.18 GiB' },
]
const NETWORK_TYPES = [
  { value: 'ipv4', label: 'IPv4' },
  { value: 'dual_stack', label: 'Dual stack (IPv4 and IPv6)' },
  { value: 'ipv6', label: 'IPv6' },
]
const CONNECTION_TYPES = [
  { value: 'vpc', label: 'VPC' },
  { value: 'public', label: 'Public' },
]
const STORAGE_UNITS = [{ value: 'GB', label: 'GB' }]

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

function text(value, fallback = '\u2014') {
  return value === undefined || value === null || value === '' ? fallback : String(value)
}

function statusType(value) {
  if (/available|active/i.test(String(value || ''))) return 'success'
  if (/fail|error/i.test(String(value || ''))) return 'error'
  return 'in-progress'
}

function stamp(value) {
  if (value === undefined || value === null || value === '') return '\u2014'
  const number = Number(value)
  if (!Number.isNaN(number) && /^[0-9.]+$/.test(String(value))) {
    return `${new Date(number * 1000).toISOString().replace('T', ' ').slice(0, 19)} UTC`
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return String(value)
  return `${parsed.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

function endpointText(endpoint) {
  if (!endpoint) return '\u2014'
  if (typeof endpoint !== 'object') return String(endpoint)
  if (!endpoint.Address) return '\u2014'
  return `${endpoint.Address}:${endpoint.Port || ''}`
}

function listOf(wrapper, key, itemKey) {
  return namedList(wrapper, key, itemKey)
}

function memberList(value) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, 'member')) {
    return asList(value.member)
  }
  return asList(value)
}

function errorOf(answer, what) {
  return `Could not ${what}: ${answer?.error || 'the emulator refused it'}.`
}

async function execAction(account, region, operation, params = {}) {
  const raw = await api.exec(
    { account, region, service: SERVICE, operation, params },
    { keepErrors: true },
  )
  const parsed = execResult(raw)
  if (!parsed.ok) {
    return { ...parsed, result: {}, error: raw.error || parsed.error }
  }
  return parsed
}

function tagsFrom(result) {
  return namedList(result, 'TagList', 'Tag').map((tag) => ({
    Key: tag.Key || '',
    Value: tag.Value || '',
  }))
}

function tagsParam(tags) {
  return tags
    .filter((tag) => tag.key.trim())
    .map((tag) => `${tag.key.trim()}=${tag.value}`)
    .join(', ')
}

function TagRows({ tags, setTags }) {
  return (
    <SpaceBetween size="s">
      {tags.map((tag, index) => (
        <SpaceBetween key={index} direction="horizontal" size="xs">
          <Input
            ariaLabel={`Tag key ${index + 1}`}
            placeholder="Key"
            value={tag.key}
            onChange={({ detail }) =>
              setTags((rows) =>
                rows.map((row, rowIndex) =>
                  rowIndex === index ? { ...row, key: detail.value } : row,
                ),
              )
            }
          />
          <Input
            ariaLabel={`Tag value ${index + 1}`}
            placeholder="Value"
            value={tag.value}
            onChange={({ detail }) =>
              setTags((rows) =>
                rows.map((row, rowIndex) =>
                  rowIndex === index ? { ...row, value: detail.value } : row,
                ),
              )
            }
          />
          <Button
            ariaLabel={`Remove tag ${index + 1}`}
            iconName="remove"
            variant="icon"
            onClick={() => setTags((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}
          />
        </SpaceBetween>
      ))}
      <Button iconName="add-plus" onClick={() => setTags((rows) => [...rows, { key: '', value: '' }])}>
        Add new tag
      </Button>
    </SpaceBetween>
  )
}

function DeleteModal({ visible, name, title, busy, onCancel, onConfirm, typeToConfirm = false }) {
  const [typed, setTyped] = useState('')
  useEffect(() => {
    if (visible) setTyped('')
  }, [visible, name])
  return (
    <Modal
      visible={visible}
      onDismiss={onCancel}
      header={title || `Delete ${name}?`}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onCancel}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={typeToConfirm && typed !== name}
              onClick={onConfirm}
            >
              Delete
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>
          {typeToConfirm
            ? `Deleting ${name} cannot be undone. Type the name to confirm.`
            : `Delete ${name}? This cannot be undone.`}
        </Box>
        {typeToConfirm && (
          <FormField label="Resource name">
            <Input
              value={typed}
              onChange={({ detail }) => setTyped(detail.value)}
              placeholder={name || ''}
            />
          </FormField>
        )}
      </SpaceBetween>
    </Modal>
  )
}

function TagsPanel({ arn, tags, exec, addFlash, reload, label = 'resource' }) {
  const [adding, setAdding] = useState(false)
  const [tagRows, setTagRows] = useState(emptyTagRows())
  const [busy, setBusy] = useState(false)

  const add = async () => {
    if (!arn || !filledTagRows(tagRows).length) return
    setBusy(true)
    try {
      const answer = await exec('add-tags', {
        ResourceName: arn,
        Tags: tagRowsToText(tagRows),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'add the tags'))
        return
      }
      addFlash('success', 'Tags added.')
      setAdding(false)
      setTagRows(emptyTagRows())
      reload()
    } finally {
      setBusy(false)
    }
  }

  const remove = async (key) => {
    if (!arn) return
    setBusy(true)
    try {
      const answer = await exec('remove-tags', { ResourceName: arn, TagKeys: key })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'remove the tag'))
        return
      }
      addFlash('success', `Tag ${key} removed.`)
      reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      <ConsoleTable
        tableId="elasticache-tags"
        items={tags}
        itemNoun="tags"
        preferencesTitle="Tag preferences"
        trackBy={(tag) => tag.Key}
        columnDefinitions={[
          { id: 'key', header: 'Key', cell: (tag) => tag.Key, sortingField: 'Key' },
          { id: 'value', header: 'Value', cell: (tag) => tag.Value, sortingField: 'Value' },
          {
            id: 'remove',
            header: '',
            width: 90,
            cell: (tag) => (
              <Button variant="inline-link" onClick={() => remove(tag.Key)}>
                Remove
              </Button>
            ),
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${tags.length})`}
            actions={
              <Button
                onClick={() => {
                  setTagRows(emptyTagRows())
                  setAdding(true)
                }}
              >
                Add tag
              </Button>
            }
          >
            Tags
          </Header>
        }
        empty={<Box textAlign="center">No tags on this {label}.</Box>}
      />
{adding && (
      <Modal
        visible={adding}
        onDismiss={() => setAdding(false)}
        header="Add tag"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!filledTagRows(tagRows).length}
                onClick={add}
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <KeyValueEditor items={tagRows} onChange={setTagRows} noun="Tag" />
      </Modal>
)}
    </SpaceBetween>
  )
}

export function ElastiCacheCaches() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-cache-clusters', {})
      if (!answer.ok) {
        setError(errorOf(answer, 'read cache clusters'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'CacheClusters', 'CacheCluster'))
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

  const copyArn = async () => {
    const row = selected[0]
    if (!row) return
    try {
      await copyText(row.ARN || '')
      addFlash('success', 'Cache ARN copied.')
    } catch (err) {
      addFlash('error', `Could not copy the ARN: ${err.message}`)
    }
  }

  const reboot = async () => {
    const row = selected[0]
    if (!row) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'reboot-cache-cluster', {
        CacheClusterId: row.CacheClusterId,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'reboot the cache cluster'))
        return
      }
      addFlash('success', `Cache cluster ${row.CacheClusterId} rebooted.`)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-cache-cluster', {
        CacheClusterId: deleting.CacheClusterId,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the cache cluster'))
        return
      }
      addFlash('success', `Cache cluster ${deleting.CacheClusterId} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/home"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Caches' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Caches in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => navigate(`/elasticache/create?region=${region}`)}>
                  Create cache
                </Button>
              </SpaceBetween>
            }
          >
            Caches
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read cache clusters">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="elasticache-caches"
            items={rows}
            paginated
            itemNoun="caches"
            preferencesTitle="Cache preferences"
            filterPlaceholder="Find a cache by name"
            loading={loading}
            loadingText="Reading caches"
            trackBy={(item) => item.CacheClusterId}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'id',
                header: 'Name',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/elasticache/caches/${encodeURIComponent(item.CacheClusterId)}?region=${region}`,
                      )
                    }
                  >
                    {item.CacheClusterId}
                  </Button>
                ),
                sortingField: 'CacheClusterId',
              },
              { id: 'engine', header: 'Engine', cell: (item) => text(item.Engine), sortingField: 'Engine', width: 130 },
              { id: 'version', header: 'Engine version', cell: (item) => text(item.EngineVersion), sortingField: 'EngineVersion', width: 140 },
              { id: 'node', header: 'Node type', cell: (item) => text(item.CacheNodeType), sortingField: 'CacheNodeType', width: 150 },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={statusType(item.CacheClusterStatus)}>
                    {text(item.CacheClusterStatus)}
                  </StatusIndicator>
                ),
                sortingField: 'CacheClusterStatus',
                width: 130,
              },
              { id: 'nodes', header: 'Nodes', cell: (item) => text(item.NumCacheNodes), sortingField: 'NumCacheNodes', width: 90 },
              {
                id: 'endpoint',
                header: 'Endpoint',
                cell: (item) => <CopyValue value={endpointText(listOf(item, 'CacheNodes', 'CacheNode')[0]?.Endpoint)} label="endpoint" />,
                width: 200,
              },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[
                      { id: 'copy', text: 'Copy ARN', iconName: 'copy' },
                      { id: 'reboot', text: 'Reboot' },
                      { id: 'delete', text: 'Delete cache' },
                    ]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'copy') copyArn()
                      if (detail.id === 'reboot') reboot()
                      if (detail.id === 'delete') setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Caches
              </Header>
            }
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">No cache clusters in this account yet.</Box>
                  <Button variant="primary" onClick={() => navigate(`/elasticache/create?region=${region}`)}>
                    Create cache
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
          <DeleteModal
            visible={Boolean(deleting)}
            name={deleting?.CacheClusterId}
            title={`Delete ${deleting?.CacheClusterId || 'cache'}?`}
            busy={busy}
            typeToConfirm
            onCancel={() => setDeleting(null)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheCreate() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [search] = useSearchParams()
  const [flash, addFlash] = useFlash()
  const [busy, setBusy] = useState(false)

  const [deployment, setDeployment] = useState(
    search.get('deployment') === 'serverless' ? 'serverless' : 'node',
  )
  const [engine, setEngine] = useState('valkey')
  const [method, setMethod] = useState(
    search.get('deployment') === 'serverless' ? 'new' : 'easy',
  )
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [versions, setVersions] = useState([])
  const [version, setVersion] = useState(null)
  const [connectionType, setConnectionType] = useState(CONNECTION_TYPES[0])
  const [networkType, setNetworkType] = useState(NETWORK_TYPES[0])
  const [nodeType, setNodeType] = useState(NODE_TYPES[0])
  const [numNodes, setNumNodes] = useState('1')
  const [preferredAz, setPreferredAz] = useState('')
  const [clusterMode, setClusterMode] = useState('enabled')
  const [shards, setShards] = useState('3')
  const [replicas, setReplicas] = useState('2')
  const [nodeGroupConfig, setNodeGroupConfig] = useState('')
  const [multiAz, setMultiAz] = useState(true)
  const [autoFailover, setAutoFailover] = useState(true)
  const [subnetMode, setSubnetMode] = useState('existing')
  const [subnetGroups, setSubnetGroups] = useState([])
  const [subnetGroup, setSubnetGroup] = useState({ value: '', label: 'Default' })
  const [newSubnetGroupName, setNewSubnetGroupName] = useState('')
  const [newSubnetGroupDescription, setNewSubnetGroupDescription] = useState('')
  const [newSubnetIds, setNewSubnetIds] = useState('')
  const [serverlessSubnets, setServerlessSubnets] = useState('')
  const [vpcId, setVpcId] = useState('')
  const [parameterGroups, setParameterGroups] = useState([])
  const [parameterGroup, setParameterGroup] = useState({ value: '', label: 'Default for the engine' })
  const [userGroups, setUserGroups] = useState([])
  const [userGroup, setUserGroup] = useState({ value: '', label: 'None' })
  const [securityGroups, setSecurityGroups] = useState('')
  const [kmsKeyId, setKmsKeyId] = useState('')
  const [authToken, setAuthToken] = useState('')
  const [transitEncryption, setTransitEncryption] = useState(true)
  const [atRestEncryption, setAtRestEncryption] = useState(true)
  const [automaticBackups, setAutomaticBackups] = useState(false)
  const [retentionLimit, setRetentionLimit] = useState('1')
  const [snapshotWindow, setSnapshotWindow] = useState('05:00-06:00')
  const [dailySnapshotTime, setDailySnapshotTime] = useState('05:00')
  const [storageMinimum, setStorageMinimum] = useState('')
  const [storageMaximum, setStorageMaximum] = useState('')
  const [storageUnit, setStorageUnit] = useState(STORAGE_UNITS[0])
  const [ecpuMinimum, setEcpuMinimum] = useState('')
  const [ecpuMaximum, setEcpuMaximum] = useState('')
  const [tags, setTags] = useState([])
  const ec2Rows = useBrowseRows('ec2', region)
  const vpcs = vpcOptions(ec2Rows)
  const subnets = subnetOptions(ec2Rows, vpcId)
  const securityGroupChoices = securityGroupOptions(ec2Rows)

  useEffect(() => {
    if (!account) return undefined
    let cancelled = false
    ;(async () => {
      try {
        const [versionAnswer, subnetAnswer, parameterAnswer, userGroupAnswer] = await Promise.all([
          execAction(account, region, 'describe-engine-versions', { Engine: engine }),
          execAction(account, region, 'describe-subnet-groups', {}),
          execAction(account, region, 'describe-parameter-groups', {}),
          execAction(account, region, 'describe-user-groups', {}),
        ])
        if (cancelled) return
        if (versionAnswer.ok) {
          const found = listOf(versionAnswer.result, 'CacheEngineVersions', 'CacheEngineVersion')
            .map((entry) => String(entry.EngineVersion || ''))
            .filter(Boolean)
          setVersions(found)
          setVersion(found.length ? { value: found[0], label: found[0] } : null)
        } else {
          setVersions([])
          setVersion(null)
        }
        if (subnetAnswer.ok) {
          const names = listOf(subnetAnswer.result, 'CacheSubnetGroups', 'CacheSubnetGroup')
            .map((entry) => String(entry.CacheSubnetGroupName || ''))
            .filter(Boolean)
          setSubnetGroups(names.map((entry) => ({ value: entry, label: entry })))
        }
        if (parameterAnswer.ok) {
          const names = listOf(parameterAnswer.result, 'CacheParameterGroups', 'CacheParameterGroup')
            .map((entry) => String(entry.CacheParameterGroupName || ''))
            .filter(Boolean)
          setParameterGroups(names.map((entry) => ({ value: entry, label: entry })))
        }
        if (userGroupAnswer.ok) {
          const names = listOf(userGroupAnswer.result, 'UserGroups', 'member')
            .map((entry) => String(entry.UserGroupId || ''))
            .filter(Boolean)
          setUserGroups(names.map((entry) => ({ value: entry, label: entry })))
        }
      } catch (err) {
        if (!cancelled) addFlash('error', err.message)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [account, region, engine, addFlash])

  const changeDeployment = (value) => {
    setDeployment(value)
    if (value === 'serverless') {
      setMethod('new')
      if (engine === 'memcached') setEngine('valkey')
    } else if (method === 'new') {
      setMethod('easy')
    }
  }

  const engineItems = ENGINE_OPTIONS.map((option) => ({
    value: option.value,
    label: option.label,
    disabled: deployment === 'serverless' && option.value === 'memcached',
  }))

  const methodItems =
    deployment === 'serverless'
      ? [
          { value: 'new', label: 'New cache', description: 'Create a new serverless cache.' },
          {
            value: 'restore',
            label: 'Restore from backup',
            description: 'Not supported by this emulator.',
            disabled: true,
          },
        ]
      : [
          {
            value: 'easy',
            label: 'Easy create',
            description: 'Create a single cache cluster with best-practice settings.',
          },
          {
            value: 'cluster',
            label: 'Cluster cache',
            description: 'Create a replication group with shards and replicas.',
          },
          {
            value: 'restore',
            label: 'Restore from backup',
            description: 'Not supported by this emulator.',
            disabled: true,
          },
        ]

  const create = async () => {
    if (!name.trim()) {
      addFlash('error', 'A name is required.')
      return
    }
    setBusy(true)
    try {
      const tagText = tagsParam(tags)
      let subnetGroupName = subnetGroup?.value || ''
      if (deployment === 'node' && subnetMode === 'new') {
        if (!newSubnetGroupName.trim() || !newSubnetIds.trim()) {
          addFlash('error', 'A new subnet group needs a name and subnet IDs.')
          return
        }
        const subnetAnswer = await execAction(account, region, 'create-subnet-group', {
          CacheSubnetGroupName: newSubnetGroupName.trim(),
          CacheSubnetGroupDescription:
            newSubnetGroupDescription.trim() || newSubnetGroupName.trim(),
          SubnetIds: newSubnetIds.trim(),
        })
        if (!subnetAnswer.ok) {
          addFlash('error', errorOf(subnetAnswer, 'create the subnet group'))
          return
        }
        subnetGroupName = newSubnetGroupName.trim()
      }

      if (deployment === 'serverless') {
        const answer = await execAction(account, region, 'create-serverless-cache', {
          ServerlessCacheName: name.trim(),
          Description: description.trim(),
          Engine: engine,
          MajorEngineVersion: version?.value ? String(version.value).split('.')[0] : '',
          UserGroupId: userGroup?.value || '',
          SubnetIds: serverlessSubnets.trim(),
          SecurityGroupIds: securityGroups.trim(),
          SnapshotRetentionLimit: automaticBackups ? retentionLimit.trim() || '1' : '',
          DailySnapshotTime: automaticBackups ? dailySnapshotTime.trim() : '',
          KmsKeyId: kmsKeyId.trim(),
          NetworkType: networkType.value,
          ConnectionType: connectionType.value,
          DataStorageMinimum: storageMinimum.trim(),
          DataStorageMaximum: storageMaximum.trim(),
          DataStorageUnit: storageUnit.value,
          ECPUPerSecondMinimum: ecpuMinimum.trim(),
          ECPUPerSecondMaximum: ecpuMaximum.trim(),
          Tags: tagText,
        })
        if (!answer.ok) {
          addFlash('error', errorOf(answer, 'create the serverless cache'))
          return
        }
        addFlash('success', `Serverless cache ${name.trim()} created.`)
        navigate(`/elasticache/serverless/${encodeURIComponent(name.trim())}?region=${region}`)
        return
      }

      if (method === 'easy') {
        const answer = await execAction(account, region, 'create-cache-cluster', {
          CacheClusterId: name.trim(),
          Engine: engine,
          EngineVersion: version?.value || '',
          CacheNodeType: nodeType.value,
          NumCacheNodes: numNodes.trim() || '1',
          CacheSubnetGroupName: subnetGroupName,
          CacheParameterGroupName: parameterGroup?.value || '',
          SecurityGroupIds: securityGroups.trim(),
          PreferredAvailabilityZone: preferredAz.trim(),
          AutoMinorVersionUpgrade: 'true',
          SnapshotRetentionLimit: automaticBackups ? retentionLimit.trim() || '1' : '',
          SnapshotWindow: automaticBackups ? snapshotWindow.trim() : '',
          AuthToken: authToken.trim(),
          TransitEncryptionEnabled: String(transitEncryption),
          NetworkType: networkType.value,
          Tags: tagText,
        })
        if (!answer.ok) {
          addFlash('error', errorOf(answer, 'create the cache cluster'))
          return
        }
        addFlash('success', `Cache cluster ${name.trim()} created.`)
        navigate(`/elasticache/caches/${encodeURIComponent(name.trim())}?region=${region}`)
        return
      }

      const answer = await execAction(account, region, 'create-replication-group', {
        ReplicationGroupId: name.trim(),
        ReplicationGroupDescription: description.trim() || name.trim(),
        Engine: engine,
        EngineVersion: version?.value || '',
        CacheNodeType: nodeType.value,
        ClusterMode: clusterMode,
        NumNodeGroups: clusterMode === 'enabled' ? shards.trim() || '3' : '1',
        ReplicasPerNodeGroup: replicas.trim() || (clusterMode === 'enabled' ? '2' : '1'),
        NodeGroupConfiguration: clusterMode === 'enabled' ? nodeGroupConfig.trim() : '',
        AutomaticFailoverEnabled: String(autoFailover),
        MultiAZEnabled: String(multiAz),
        CacheSubnetGroupName: subnetGroupName,
        CacheParameterGroupName: parameterGroup?.value || '',
        SecurityGroupIds: securityGroups.trim(),
        UserGroupIds: userGroup?.value || '',
        AuthToken: authToken.trim(),
        TransitEncryptionEnabled: String(transitEncryption),
        AtRestEncryptionEnabled: String(atRestEncryption),
        KmsKeyId: kmsKeyId.trim(),
        SnapshotRetentionLimit: automaticBackups ? retentionLimit.trim() || '1' : '',
        SnapshotWindow: automaticBackups ? snapshotWindow.trim() : '',
        NetworkType: networkType.value,
        Tags: tagText,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'create the replication group'))
        return
      }
      addFlash('success', `Replication group ${name.trim()} created.`)
      navigate(`/elasticache/replication-groups/${encodeURIComponent(name.trim())}?region=${region}`)
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/home"
      breadcrumbs={[
        { text: 'ElastiCache', href: `/elasticache/home?region=${region}` },
        { text: 'Caches', href: `/elasticache/home?region=${region}` },
        { text: 'Create cache' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Choose an engine, a deployment option and the settings your cache runs with."
          >
            Create cache
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => navigate(`/elasticache/home?region=${region}`)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={create}>
                  Create
                </Button>
              </SpaceBetween>
            }
          >
            <SpaceBetween size="l">
              <Container header={<Header variant="h2">Configuration</Header>}>
                <SpaceBetween size="m">
                  <FormField label="Engine">
                    <RadioGroup
                      value={engine}
                      onChange={({ detail }) => setEngine(detail.value)}
                      items={engineItems}
                    />
                  </FormField>
                  <FormField label="Deployment option">
                    <RadioGroup
                      value={deployment}
                      onChange={({ detail }) => changeDeployment(detail.value)}
                      items={[
                        {
                          value: 'serverless',
                          label: 'Serverless',
                          description: 'A cache that scales automatically with no nodes to manage.',
                        },
                        {
                          value: 'node',
                          label: 'Node-based cluster',
                          description: 'Choose node type, shards and replicas.',
                        },
                      ]}
                    />
                  </FormField>
                  <FormField label="Creation method">
                    <RadioGroup
                      value={method}
                      onChange={({ detail }) => setMethod(detail.value)}
                      items={methodItems}
                    />
                  </FormField>
                </SpaceBetween>
              </Container>

              <Container header={<Header variant="h2">Settings</Header>}>
                <SpaceBetween size="m">
                  <FormField label="Name" constraintText="Required. Up to 40 characters, no spaces.">
                    <Input
                      value={name}
                      onChange={({ detail }) => setName(detail.value)}
                      placeholder="my-cache"
                    />
                  </FormField>
                  <FormField label="Description - optional">
                    <Input
                      value={description}
                      onChange={({ detail }) => setDescription(detail.value)}
                      placeholder="Description"
                    />
                  </FormField>
                  <FormField label="Engine version">
                    <Select
                      selectedOption={version}
                      onChange={({ detail }) => setVersion(detail.selectedOption)}
                      options={versions.map((entry) => ({ value: entry, label: entry }))}
                      placeholder="Choose an engine version"
                      empty="No engine versions"
                    />
                  </FormField>
                  {deployment === 'serverless' && (
                    <FormField label="Connection type">
                      <Select
                        selectedOption={connectionType}
                        onChange={({ detail }) => setConnectionType(detail.selectedOption)}
                        options={CONNECTION_TYPES}
                      />
                    </FormField>
                  )}
                </SpaceBetween>
              </Container>

              {deployment === 'node' && (
                <Container header={<Header variant="h2">Cache settings</Header>}>
                  <SpaceBetween size="m">
                    {method === 'cluster' && (
                      <FormField label="Cluster mode">
                        <RadioGroup
                          value={clusterMode}
                          onChange={({ detail }) => setClusterMode(detail.value)}
                          items={[
                            {
                              value: 'enabled',
                              label: 'Enabled',
                              description: 'Partition data across shards.',
                            },
                            {
                              value: 'disabled',
                              label: 'Disabled',
                              description: 'A single shard with replicas.',
                            },
                          ]}
                        />
                      </FormField>
                    )}
                    <ColumnLayout columns={2}>
                      <FormField label="Node type">
                        <Select
                          selectedOption={nodeType}
                          onChange={({ detail }) => setNodeType(detail.selectedOption)}
                          options={NODE_TYPES}
                        />
                      </FormField>
                      <FormField label="Parameter group">
                        <Select
                          selectedOption={parameterGroup}
                          onChange={({ detail }) => setParameterGroup(detail.selectedOption)}
                          options={[{ value: '', label: 'Default for the engine' }, ...parameterGroups]}
                        />
                      </FormField>
                    </ColumnLayout>
                    {method === 'easy' ? (
                      <ColumnLayout columns={2}>
                        <FormField label="Number of nodes">
                          <Input
                            type="number"
                            value={numNodes}
                            onChange={({ detail }) => setNumNodes(detail.value)}
                          />
                        </FormField>
                        <FormField label="Availability Zone placement">
                          <Input
                            value={preferredAz}
                            onChange={({ detail }) => setPreferredAz(detail.value)}
                            placeholder={`${region}a`}
                          />
                        </FormField>
                      </ColumnLayout>
                    ) : (
                      <SpaceBetween size="m">
                        <ColumnLayout columns={2}>
                          <FormField
                            label="Number of shards"
                            constraintText={clusterMode === 'enabled' ? '1 or at least 3' : 'Single shard when cluster mode is disabled'}
                          >
                            <Input
                              type="number"
                              value={shards}
                              disabled={clusterMode !== 'enabled'}
                              onChange={({ detail }) => setShards(detail.value)}
                            />
                          </FormField>
                          <FormField label="Replicas per shard">
                            <Input
                              type="number"
                              value={replicas}
                              onChange={({ detail }) => setReplicas(detail.value)}
                            />
                          </FormField>
                        </ColumnLayout>
                        <ColumnLayout columns={2}>
                          <FormField label="Availability Zone placement">
                            <Input
                              value={preferredAz}
                              onChange={({ detail }) => setPreferredAz(detail.value)}
                              placeholder="No preference"
                            />
                          </FormField>
                          <FormField
                            label="Availability Zone placements (JSON)"
                            constraintText="Optional NodeGroupConfiguration array"
                          >
                            <Textarea
                              value={nodeGroupConfig}
                              onChange={({ detail }) => setNodeGroupConfig(detail.value)}
                              placeholder='[{"NodeGroupId":"0001","Slots":"0-5460","ReplicaCount":1,"PrimaryAvailabilityZone":"us-east-1a"}]'
                              rows={3}
                            />
                          </FormField>
                        </ColumnLayout>
                        <SpaceBetween direction="horizontal" size="l">
                          <Toggle
                            checked={multiAz}
                            onChange={({ detail }) => setMultiAz(detail.checked)}
                          >
                            Multi-AZ
                          </Toggle>
                          <Toggle
                            checked={autoFailover}
                            onChange={({ detail }) => setAutoFailover(detail.checked)}
                          >
                            Auto-failover
                          </Toggle>
                        </SpaceBetween>
                      </SpaceBetween>
                    )}
                  </SpaceBetween>
                </Container>
              )}

              <Container header={<Header variant="h2">Connectivity</Header>}>
                <SpaceBetween size="m">
                  <FormField label="Network type">
                    <Select
                      selectedOption={networkType}
                      onChange={({ detail }) => setNetworkType(detail.selectedOption)}
                      options={NETWORK_TYPES}
                    />
                  </FormField>
                  {deployment === 'serverless' ? (
                    <SpaceBetween size="m">
                      <ResourceSelect
                        label="VPC ID"
                        value={vpcId}
                        onChange={setVpcId}
                        options={vpcs}
                        placeholder="Choose a VPC"
                        description="Filters the subnets to one VPC; leave it empty to see every subnet."
                        empty="No VPCs exist in this account and Region."
                      />
                      <ResourceMultiSelect
                        label="Subnet IDs"
                        value={serverlessSubnets}
                        onChange={setServerlessSubnets}
                        options={subnets}
                        placeholder="Choose subnets"
                        constraintText="Choose subnets in one VPC; they must exist in EC2."
                        empty="No subnets exist in this account and Region."
                      />
                    </SpaceBetween>
                  ) : (
                    <SpaceBetween size="m">
                      <FormField label="Subnet groups">
                        <RadioGroup
                          value={subnetMode}
                          onChange={({ detail }) => setSubnetMode(detail.value)}
                          items={[
                            { value: 'existing', label: 'Choose existing subnet group' },
                            { value: 'new', label: 'Create a new subnet group' },
                          ]}
                        />
                      </FormField>
                      {subnetMode === 'existing' ? (
                        <FormField label="Subnet group">
                          <Select
                            selectedOption={subnetGroup}
                            onChange={({ detail }) => setSubnetGroup(detail.selectedOption)}
                            options={[{ value: '', label: 'Default' }, ...subnetGroups]}
                          />
                        </FormField>
                      ) : (
                        <SpaceBetween size="m">
                          <FormField label="Subnet group name" constraintText="Required">
                            <Input
                              value={newSubnetGroupName}
                              onChange={({ detail }) => setNewSubnetGroupName(detail.value)}
                              placeholder="my-subnet-group"
                            />
                          </FormField>
                          <FormField label="Subnet group description - optional">
                            <Input
                              value={newSubnetGroupDescription}
                              onChange={({ detail }) =>
                                setNewSubnetGroupDescription(detail.value)
                              }
                              placeholder="Description"
                            />
                          </FormField>
                          <ResourceSelect
                            label="VPC ID"
                            value={vpcId}
                            onChange={setVpcId}
                            options={vpcs}
                            placeholder="Choose a VPC"
                            description="Filters the subnets to one VPC; leave it empty to see every subnet."
                            empty="No VPCs exist in this account and Region."
                          />
                          <ResourceMultiSelect
                            label="Subnet IDs"
                            value={newSubnetIds}
                            onChange={setNewSubnetIds}
                            options={subnets}
                            placeholder="Choose subnets"
                            constraintText="Choose subnets in one VPC; they must exist in EC2."
                            empty="No subnets exist in this account and Region."
                          />
                        </SpaceBetween>
                      )}
                    </SpaceBetween>
                  )}
                  <ResourceMultiSelect
                    label="Security group IDs"
                    value={securityGroups}
                    onChange={setSecurityGroups}
                    options={securityGroupChoices}
                    placeholder="Choose security groups"
                    empty="No security groups exist in this account and Region."
                  />
                </SpaceBetween>
              </Container>

              <Container header={<Header variant="h2">Security</Header>}>
                <SpaceBetween size="m">
                  {deployment === 'node' && (
                    <SpaceBetween size="s">
                      <Toggle
                        checked={transitEncryption}
                        onChange={({ detail }) => setTransitEncryption(detail.checked)}
                      >
                        Encryption in transit
                      </Toggle>
                      {method === 'cluster' && (
                        <Toggle
                          checked={atRestEncryption}
                          onChange={({ detail }) => setAtRestEncryption(detail.checked)}
                        >
                          Encryption at rest
                        </Toggle>
                      )}
                      <FormField label="Auth token - optional">
                        <Input
                          type="password"
                          value={authToken}
                          onChange={({ detail }) => setAuthToken(detail.value)}
                        />
                      </FormField>
                    </SpaceBetween>
                  )}
                  <FormField label="User group">
                    <Select
                      selectedOption={userGroup}
                      onChange={({ detail }) => setUserGroup(detail.selectedOption)}
                      options={[{ value: '', label: 'None' }, ...userGroups]}
                    />
                  </FormField>
                  <FormField label="KMS key ID - optional">
                    <Input
                      value={kmsKeyId}
                      onChange={({ detail }) => setKmsKeyId(detail.value)}
                      placeholder="alias/aws/elasticache"
                    />
                  </FormField>
                  <Box color="text-body-secondary">
                    Detailed monitoring is not supported by this emulator; standard CloudWatch
                    metrics apply.
                  </Box>
                  <Toggle checked={false} disabled>
                    Detailed monitoring (not supported)
                  </Toggle>
                </SpaceBetween>
              </Container>

              <Container header={<Header variant="h2">Backup</Header>}>
                <SpaceBetween size="m">
                  <Toggle
                    checked={automaticBackups}
                    onChange={({ detail }) => setAutomaticBackups(detail.checked)}
                  >
                    Enable automatic backups
                  </Toggle>
                  {automaticBackups && (
                    <ColumnLayout columns={2}>
                      <FormField label="Backup retention period (days)">
                        <Input
                          type="number"
                          value={retentionLimit}
                          onChange={({ detail }) => setRetentionLimit(detail.value)}
                        />
                      </FormField>
                      {deployment === 'serverless' ? (
                        <FormField label="Daily snapshot time (UTC)">
                          <Input
                            value={dailySnapshotTime}
                            onChange={({ detail }) => setDailySnapshotTime(detail.value)}
                          />
                        </FormField>
                      ) : (
                        <FormField label="Snapshot window">
                          <Input
                            value={snapshotWindow}
                            onChange={({ detail }) => setSnapshotWindow(detail.value)}
                          />
                        </FormField>
                      )}
                    </ColumnLayout>
                  )}
                </SpaceBetween>
              </Container>

              {deployment === 'serverless' && (
                <Container header={<Header variant="h2">Usage limits - optional</Header>}>
                  <SpaceBetween size="m">
                    <ColumnLayout columns={3}>
                      <FormField label="Data storage minimum">
                        <Input
                          type="number"
                          value={storageMinimum}
                          onChange={({ detail }) => setStorageMinimum(detail.value)}
                        />
                      </FormField>
                      <FormField label="Data storage maximum">
                        <Input
                          type="number"
                          value={storageMaximum}
                          onChange={({ detail }) => setStorageMaximum(detail.value)}
                        />
                      </FormField>
                      <FormField label="Data storage unit">
                        <Select
                          selectedOption={storageUnit}
                          onChange={({ detail }) => setStorageUnit(detail.selectedOption)}
                          options={STORAGE_UNITS}
                        />
                      </FormField>
                    </ColumnLayout>
                    <ColumnLayout columns={2}>
                      <FormField label="ECPU per second minimum">
                        <Input
                          type="number"
                          value={ecpuMinimum}
                          onChange={({ detail }) => setEcpuMinimum(detail.value)}
                        />
                      </FormField>
                      <FormField label="ECPU per second maximum">
                        <Input
                          type="number"
                          value={ecpuMaximum}
                          onChange={({ detail }) => setEcpuMaximum(detail.value)}
                        />
                      </FormField>
                    </ColumnLayout>
                  </SpaceBetween>
                </Container>
              )}

              <Container header={<Header variant="h2">Tags</Header>}>
                <TagRows tags={tags} setTags={setTags} />
              </Container>
            </SpaceBetween>
          </Form>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheCache() {
  const { name } = useParams()
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [cluster, setCluster] = useState(null)
  const [tags, setTags] = useState([])
  const ec2Rows = useBrowseRows('ec2', region)
  const securityGroupChoices = securityGroupOptions(ec2Rows)
  const [snapshots, setSnapshots] = useState([])
  const [error, setError] = useState('')
  const [tab, setTab] = useState('details')
  const [modified, setModified] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [snapshotOpen, setSnapshotOpen] = useState(false)
  const [snapshotName, setSnapshotName] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    CacheNodeType: '',
    EngineVersion: '',
    NumCacheNodes: '',
    CacheParameterGroupName: '',
    SecurityGroupIds: '',
    PreferredMaintenanceWindow: '',
    SnapshotRetentionLimit: '',
    SnapshotWindow: '',
  })

  const load = useCallback(async () => {
    if (!account || !name) return
    try {
      const answer = await execAction(account, region, 'describe-cache-clusters', {
        CacheClusterId: name,
      })
      if (!answer.ok) {
        setError(errorOf(answer, 'read the cache cluster'))
        setCluster(null)
        return
      }
      const found = listOf(answer.result, 'CacheClusters', 'CacheCluster')[0] || null
      setCluster(found)
      setError('')
      if (found?.ARN) {
        const tagAnswer = await execAction(account, region, 'list-tags', {
          ResourceName: found.ARN,
        })
        setTags(tagAnswer.ok ? tagsFrom(tagAnswer.result) : [])
      } else {
        setTags([])
      }
      const snapshotsAnswer = await execAction(account, region, 'describe-snapshots', {
        CacheClusterId: name,
      })
      setSnapshots(
        snapshotsAnswer.ok ? listOf(snapshotsAnswer.result, 'Snapshots', 'Snapshot') : [],
      )
    } catch (err) {
      setError(err.message)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const openModify = () => {
    setForm({
      CacheNodeType: cluster?.CacheNodeType || '',
      EngineVersion: cluster?.EngineVersion || '',
      NumCacheNodes: cluster?.NumCacheNodes || '',
      CacheParameterGroupName: cluster?.CacheParameterGroup?.CacheParameterGroupName || '',
      SecurityGroupIds: listOf(cluster, 'SecurityGroups')
        .map((entry) => entry.SecurityGroupId)
        .filter(Boolean)
        .join(', '),
      PreferredMaintenanceWindow: cluster?.PreferredMaintenanceWindow || '',
      SnapshotRetentionLimit: cluster?.SnapshotRetentionLimit ?? '',
      SnapshotWindow: cluster?.SnapshotWindow || '',
    })
    setModified(true)
  }

  const saveModify = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'modify-cache-cluster', {
        CacheClusterId: name,
        ...form,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'modify the cache cluster'))
        return
      }
      addFlash('success', 'Cache cluster modified.')
      setModified(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const reboot = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'reboot-cache-cluster', {
        CacheClusterId: name,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'reboot the cache cluster'))
        return
      }
      addFlash('success', 'Cache cluster rebooted.')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-cache-cluster', {
        CacheClusterId: name,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the cache cluster'))
        return
      }
      addFlash('success', `Cache cluster ${name} deleted.`)
      navigate(`/elasticache/home?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  const createSnapshot = async () => {
    if (!snapshotName.trim()) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'create-snapshot', {
        SnapshotName: snapshotName.trim(),
        CacheClusterId: name,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'create the snapshot'))
        return
      }
      addFlash('success', `Snapshot ${snapshotName.trim()} created.`)
      setSnapshotOpen(false)
      setSnapshotName('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const deleteSnapshot = async (snapshot) => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-snapshot', {
        SnapshotName: snapshot.SnapshotName,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the snapshot'))
        return
      }
      addFlash('success', `Snapshot ${snapshot.SnapshotName} deleted.`)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <Header
      variant="h1"
      description="Configuration, tags and snapshots of one cache cluster."
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
          <CopyToClipboard
            variant="icon"
            disabled={!cluster?.ARN}
            textToCopy={cluster?.ARN || ''}
            copyButtonAriaLabel="Copy ARN"
            copySuccessText="Cache ARN copied"
            copyErrorText="Could not copy the ARN"
            onCopySuccess={() => addFlash('success', 'Cache ARN copied.')}
            onCopyFailure={() => addFlash('error', 'Could not copy the ARN.')}
          />
          <Button onClick={openModify} disabled={!cluster}>
            Modify
          </Button>
          <Button onClick={reboot} loading={busy} disabled={!cluster}>
            Reboot
          </Button>
          <Button onClick={() => setDeleting(true)} disabled={!cluster}>
            Delete
          </Button>
        </SpaceBetween>
      }
    >
      {name}
    </Header>
  )

  if (error) {
    return (
      <Shell breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Caches' }, { text: name }]}>
        <ContentLayout header={header}>
          <Alert type="error" header="Could not read this cache cluster">
            {error}
          </Alert>
        </ContentLayout>
      </Shell>
    )
  }

  return (
    <Shell
      activeHref="/elasticache/home"
      breadcrumbs={[
        { text: 'ElastiCache', href: `/elasticache/home?region=${region}` },
        { text: 'Caches', href: `/elasticache/home?region=${region}` },
        { text: name },
      ]}
    >
      <ContentLayout header={header}>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'details',
                label: 'Details',
                content: (
                  <SpaceBetween size="l">
                    <Container header={<Header variant="h2">General information</Header>}>
                      <ColumnLayout columns={4} variant="text-grid">
                        <div>
                          <Box variant="awsui-key-label">Status</Box>
                          <StatusIndicator type={statusType(cluster?.CacheClusterStatus)}>
                            {text(cluster?.CacheClusterStatus)}
                          </StatusIndicator>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Engine</Box>
                          <Box>{text(cluster?.Engine)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Engine version</Box>
                          <Box>{text(cluster?.EngineVersion)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Node type</Box>
                          <Box>{text(cluster?.CacheNodeType)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Number of nodes</Box>
                          <Box>{text(cluster?.NumCacheNodes)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Parameter group</Box>
                          <Box>{text(cluster?.CacheParameterGroup?.CacheParameterGroupName)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Subnet group</Box>
                          <Box>{text(cluster?.CacheSubnetGroupName)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Replication group</Box>
                          <Box>{text(cluster?.ReplicationGroupId)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Transit encryption</Box>
                          <Box>{cluster?.TransitEncryptionEnabled ? 'Enabled' : 'Disabled'}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">At-rest encryption</Box>
                          <Box>{cluster?.AtRestEncryptionEnabled ? 'Enabled' : 'Disabled'}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Snapshot retention</Box>
                          <Box>{text(cluster?.SnapshotRetentionLimit)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Created</Box>
                          <Box>{stamp(cluster?.CacheClusterCreateTime)}</Box>
                        </div>
                      </ColumnLayout>
                      <Box margin={{ top: 'm' }}>
                        <Box variant="awsui-key-label">Amazon Resource Name (ARN)</Box>
                        <span className="mono">{text(cluster?.ARN)}</span>
                      </Box>
                    </Container>
                    <Container header={<Header variant="h2">Nodes</Header>}>
                      <Table
                        items={listOf(cluster, 'CacheNodes', 'CacheNode')}
                        trackBy={(node) => node.CacheNodeId}
                        columnDefinitions={[
                          { id: 'id', header: 'Node ID', cell: (node) => text(node.CacheNodeId) },
                          { id: 'status', header: 'Status', cell: (node) => text(node.CacheNodeStatus) },
                          {
                            id: 'endpoint',
                            header: 'Endpoint',
                            cell: (node) => <CopyValue value={endpointText(node.Endpoint)} label="endpoint" />,
                          },
                          {
                            id: 'az',
                            header: 'Availability Zone',
                            cell: (node) => text(node.CustomerAvailabilityZone),
                          },
                        ]}
                        empty={<Box textAlign="center">No nodes reported.</Box>}
                      />
                    </Container>
                  </SpaceBetween>
                ),
              },
              {
                id: 'tags',
                label: 'Tags',
                content: (
                  <TagsPanel
                    arn={cluster?.ARN}
                    tags={tags}
                    exec={(operation, params) =>
                      execAction(account, region, operation, params)
                    }
                    addFlash={addFlash}
                    reload={load}
                    label="cache cluster"
                  />
                ),
              },
              {
                id: 'snapshots',
                label: 'Snapshots',
                content: (
                  <SpaceBetween size="l">
                    <Table
                      items={snapshots}
                      trackBy={(snapshot) => snapshot.SnapshotName}
                      header={
                        <Header
                          variant="h2"
                          counter={`(${snapshots.length})`}
                          actions={
                            <Button onClick={() => setSnapshotOpen(true)}>
                              Create snapshot
                            </Button>
                          }
                        >
                          Snapshots
                        </Header>
                      }
                      columnDefinitions={[
                        { id: 'name', header: 'Snapshot name', cell: (s) => text(s.SnapshotName) },
                        { id: 'status', header: 'Status', cell: (s) => text(s.SnapshotStatus) },
                        { id: 'source', header: 'Source', cell: (s) => text(s.SnapshotSource) },
                        {
                          id: 'delete',
                          header: '',
                          width: 90,
                          cell: (s) => (
                            <Button variant="inline-link" onClick={() => deleteSnapshot(s)}>
                              Delete
                            </Button>
                          ),
                        },
                      ]}
                      empty={<Box textAlign="center">No snapshots for this cache cluster.</Box>}
                    />
                  </SpaceBetween>
                ),
              },
            ]}
          />

          <Modal
            visible={modified}
            onDismiss={() => setModified(false)}
            header="Modify cache cluster"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setModified(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={busy} onClick={saveModify}>
                    Save
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <ColumnLayout columns={2}>
                <FormField label="Node type">
                  <Input
                    value={form.CacheNodeType}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, CacheNodeType: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Engine version">
                  <Input
                    value={form.EngineVersion}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, EngineVersion: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Number of nodes">
                  <Input
                    type="number"
                    value={form.NumCacheNodes}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, NumCacheNodes: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Parameter group">
                  <Input
                    value={form.CacheParameterGroupName}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        CacheParameterGroupName: detail.value,
                      }))
                    }
                  />
                </FormField>
                <ResourceMultiSelect
                  label="Security group IDs"
                  value={form.SecurityGroupIds || ''}
                  onChange={(value) =>
                    setForm((current) => ({ ...current, SecurityGroupIds: value }))
                  }
                  options={securityGroupChoices}
                  placeholder="Choose security groups"
                  empty="No security groups exist in this account and Region."
                />
                <FormField label="Maintenance window">
                  <Input
                    value={form.PreferredMaintenanceWindow}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        PreferredMaintenanceWindow: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Snapshot retention limit">
                  <Input
                    type="number"
                    value={form.SnapshotRetentionLimit}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        SnapshotRetentionLimit: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Snapshot window">
                  <Input
                    value={form.SnapshotWindow}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, SnapshotWindow: detail.value }))
                    }
                  />
                </FormField>
              </ColumnLayout>
            </SpaceBetween>
          </Modal>

          <Modal
            visible={snapshotOpen}
            onDismiss={() => setSnapshotOpen(false)}
            header="Create snapshot"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setSnapshotOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={!snapshotName.trim()}
                    onClick={createSnapshot}
                  >
                    Create snapshot
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <FormField label="Snapshot name" constraintText="Required">
              <Input
                value={snapshotName}
                onChange={({ detail }) => setSnapshotName(detail.value)}
              />
            </FormField>
          </Modal>

          <DeleteModal
            visible={deleting}
            name={name}
            title={`Delete ${name}?`}
            busy={busy}
            typeToConfirm
            onCancel={() => setDeleting(false)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheReplicationGroups() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const ec2Rows = useBrowseRows('ec2', region)
  const securityGroupChoices = securityGroupOptions(ec2Rows)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    ReplicationGroupId: '',
    ReplicationGroupDescription: '',
    Engine: 'redis',
    CacheNodeType: 'cache.t3.micro',
    ClusterMode: 'disabled',
    NumNodeGroups: '1',
    ReplicasPerNodeGroup: '0',
    CacheSubnetGroupName: '',
    CacheParameterGroupName: '',
    SecurityGroupIds: '',
    Tags: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-replication-groups', {})
      if (!answer.ok) {
        setError(errorOf(answer, 'read replication groups'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'ReplicationGroups', 'ReplicationGroup'))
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

  const create = async () => {
    if (!form.ReplicationGroupId.trim()) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'create-replication-group', {
        ReplicationGroupId: form.ReplicationGroupId.trim(),
        ReplicationGroupDescription:
          form.ReplicationGroupDescription.trim() || form.ReplicationGroupId.trim(),
        Engine: form.Engine.trim() || 'redis',
        CacheNodeType: form.CacheNodeType.trim() || 'cache.t3.micro',
        ClusterMode: form.ClusterMode,
        NumNodeGroups: form.ClusterMode === 'enabled' ? form.NumNodeGroups.trim() || '3' : '1',
        ReplicasPerNodeGroup: form.ReplicasPerNodeGroup.trim() || '0',
        CacheSubnetGroupName: form.CacheSubnetGroupName.trim(),
        CacheParameterGroupName: form.CacheParameterGroupName.trim(),
        SecurityGroupIds: form.SecurityGroupIds.trim(),
        Tags: form.Tags.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'create the replication group'))
        return
      }
      addFlash('success', `Replication group ${form.ReplicationGroupId.trim()} created.`)
      setCreating(false)
      navigate(
        `/elasticache/replication-groups/${encodeURIComponent(form.ReplicationGroupId.trim())}?region=${region}`,
      )
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-replication-group', {
        ReplicationGroupId: deleting.ReplicationGroupId,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the replication group'))
        return
      }
      addFlash('success', `Replication group ${deleting.ReplicationGroupId} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/replication-groups"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Replication groups' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Replication groups in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Create replication group
                </Button>
              </SpaceBetween>
            }
          >
            Replication groups
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read replication groups">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="elasticache-replication-groups"
            items={rows}
            paginated
            itemNoun="replication groups"
            preferencesTitle="Replication group preferences"
            filterPlaceholder="Find a replication group"
            loading={loading}
            loadingText="Reading replication groups"
            trackBy={(item) => item.ReplicationGroupId}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'id',
                header: 'Name',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/elasticache/replication-groups/${encodeURIComponent(item.ReplicationGroupId)}?region=${region}`,
                      )
                    }
                  >
                    {item.ReplicationGroupId}
                  </Button>
                ),
                sortingField: 'ReplicationGroupId',
              },
              { id: 'description', header: 'Description', cell: (item) => text(item.Description), sortingField: 'Description' },
              { id: 'engine', header: 'Engine', cell: (item) => text(item.Engine), sortingField: 'Engine', width: 130 },
              { id: 'node', header: 'Node type', cell: (item) => text(item.CacheNodeType), sortingField: 'CacheNodeType', width: 150 },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={statusType(item.Status)}>
                    {text(item.Status)}
                  </StatusIndicator>
                ),
                sortingField: 'Status',
                width: 130,
              },
              {
                id: 'mode',
                header: 'Cluster mode',
                cell: (item) => text(item.ClusterMode || (item.ClusterEnabled ? 'enabled' : 'disabled')),
                width: 140,
              },
              {
                id: 'shards',
                header: 'Shards',
                cell: (item) => listOf(item, 'NodeGroups', 'NodeGroup').length,
                width: 100,
              },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[{ id: 'delete', text: 'Delete replication group' }]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'delete') setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Replication groups
              </Header>
            }
            empty={<Box textAlign="center">No replication groups in this account yet.</Box>}
          />
          <Modal
            visible={creating}
            onDismiss={() => setCreating(false)}
            header="Create replication group"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setCreating(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={!form.ReplicationGroupId.trim()}
                    onClick={create}
                  >
                    Create replication group
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <ColumnLayout columns={2}>
                <FormField label="Replication group ID" constraintText="Required">
                  <Input
                    value={form.ReplicationGroupId}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, ReplicationGroupId: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Description">
                  <Input
                    value={form.ReplicationGroupDescription}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        ReplicationGroupDescription: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Engine">
                  <Input
                    value={form.Engine}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, Engine: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Node type">
                  <Input
                    value={form.CacheNodeType}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, CacheNodeType: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Cluster mode">
                  <RadioGroup
                    value={form.ClusterMode}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, ClusterMode: detail.value }))
                    }
                    items={[
                      { value: 'disabled', label: 'Disabled' },
                      { value: 'enabled', label: 'Enabled' },
                    ]}
                  />
                </FormField>
                <FormField label="Number of shards">
                  <Input
                    type="number"
                    value={form.NumNodeGroups}
                    disabled={form.ClusterMode !== 'enabled'}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, NumNodeGroups: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Replicas per shard">
                  <Input
                    type="number"
                    value={form.ReplicasPerNodeGroup}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        ReplicasPerNodeGroup: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Subnet group">
                  <Input
                    value={form.CacheSubnetGroupName}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        CacheSubnetGroupName: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Parameter group">
                  <Input
                    value={form.CacheParameterGroupName}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        CacheParameterGroupName: detail.value,
                      }))
                    }
                  />
                </FormField>
                <ResourceMultiSelect
                  label="Security group IDs"
                  value={form.SecurityGroupIds || ''}
                  onChange={(value) =>
                    setForm((current) => ({ ...current, SecurityGroupIds: value }))
                  }
                  options={securityGroupChoices}
                  placeholder="Choose security groups"
                  empty="No security groups exist in this account and Region."
                />
              </ColumnLayout>
              <FormField label="Tags">
                <Input
                  value={form.Tags}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, Tags: detail.value }))
                  }
                  placeholder="team=ops, env=dev"
                />
              </FormField>
            </SpaceBetween>
          </Modal>
          <DeleteModal
            visible={Boolean(deleting)}
            name={deleting?.ReplicationGroupId}
            title={`Delete ${deleting?.ReplicationGroupId || 'replication group'}?`}
            busy={busy}
            typeToConfirm
            onCancel={() => setDeleting(null)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheReplicationGroup() {
  const { name } = useParams()
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [group, setGroup] = useState(null)
  const [tags, setTags] = useState([])
  const ec2Rows = useBrowseRows('ec2', region)
  const securityGroupChoices = securityGroupOptions(ec2Rows)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('details')
  const [busy, setBusy] = useState(false)
  const [modifying, setModifying] = useState(false)
  const [replicaModal, setReplicaModal] = useState(null)
  const [replicaCount, setReplicaCount] = useState('1')
  const [deleting, setDeleting] = useState(false)
  const [form, setForm] = useState({})

  const load = useCallback(async () => {
    if (!account || !name) return
    try {
      const answer = await execAction(account, region, 'describe-replication-groups', {
        ReplicationGroupId: name,
      })
      if (!answer.ok) {
        setError(errorOf(answer, 'read the replication group'))
        return
      }
      const found = listOf(answer.result, 'ReplicationGroups', 'ReplicationGroup')[0] || null
      setGroup(found)
      setError('')
      if (found?.ARN) {
        const tagAnswer = await execAction(account, region, 'list-tags', {
          ResourceName: found.ARN,
        })
        setTags(tagAnswer.ok ? tagsFrom(tagAnswer.result) : [])
      }
    } catch (err) {
      setError(err.message)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const nodeGroups = useMemo(() => listOf(group, 'NodeGroups', 'NodeGroup'), [group])
  const replicaBase = useMemo(() => {
    const first = nodeGroups[0]
    const members = listOf(first, 'NodeGroupMembers', 'NodeGroupMember')
    return Math.max(members.length - 1, 0)
  }, [nodeGroups])

  const openModify = () => {
    setForm({
      ReplicationGroupDescription: group?.Description || '',
      CacheNodeType: group?.CacheNodeType || '',
      EngineVersion: group?.EngineVersion || '',
      CacheParameterGroupName: group?.CacheParameterGroupName || '',
      SecurityGroupIds: listOf(group, 'SecurityGroups')
        .map((entry) => entry.SecurityGroupId)
        .filter(Boolean)
        .join(', '),
      SnapshotRetentionLimit: group?.SnapshotRetentionLimit ?? '',
      SnapshotWindow: group?.SnapshotWindow || '',
      UserGroupIdsToAdd: '',
      UserGroupIdsToRemove: '',
    })
    setModifying(true)
  }

  const saveModify = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'modify-replication-group', {
        ReplicationGroupId: name,
        ...form,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'modify the replication group'))
        return
      }
      addFlash('success', 'Replication group modified.')
      setModifying(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const changeReplicas = async () => {
    if (!replicaModal) return
    setBusy(true)
    try {
      const operation =
        replicaModal === 'increase' ? 'increase-replica-count' : 'decrease-replica-count'
      const answer = await execAction(account, region, operation, {
        ReplicationGroupId: name,
        NewReplicaCount: replicaCount,
      })
      if (!answer.ok) {
        addFlash(
          'error',
          errorOf(answer, replicaModal === 'increase' ? 'increase replicas' : 'decrease replicas'),
        )
        return
      }
      addFlash('success', `Replica count changed to ${replicaCount}.`)
      setReplicaModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-replication-group', {
        ReplicationGroupId: name,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the replication group'))
        return
      }
      addFlash('success', `Replication group ${name} deleted.`)
      navigate(`/elasticache/replication-groups?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <Header
      variant="h1"
      description="Configuration and tags of one replication group."
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
          <Button onClick={openModify} disabled={!group}>
            Modify
          </Button>
          <Button
            disabled={!group}
            onClick={() => {
              setReplicaCount(String(replicaBase + 1))
              setReplicaModal('increase')
            }}
          >
            Increase replica count
          </Button>
          <Button
            disabled={!group}
            onClick={() => {
              setReplicaCount(String(Math.max(replicaBase - 1, 0)))
              setReplicaModal('decrease')
            }}
          >
            Decrease replica count
          </Button>
          <Button onClick={() => setDeleting(true)} disabled={!group}>
            Delete
          </Button>
        </SpaceBetween>
      }
    >
      {name}
    </Header>
  )

  if (error) {
    return (
      <Shell breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Replication groups' }, { text: name }]}>
        <ContentLayout header={header}>
          <Alert type="error" header="Could not read this replication group">
            {error}
          </Alert>
        </ContentLayout>
      </Shell>
    )
  }

  return (
    <Shell
      activeHref="/elasticache/replication-groups"
      breadcrumbs={[
        { text: 'ElastiCache', href: `/elasticache/home?region=${region}` },
        {
          text: 'Replication groups',
          href: `/elasticache/replication-groups?region=${region}`,
        },
        { text: name },
      ]}
    >
      <ContentLayout header={header}>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'details',
                label: 'Details',
                content: (
                  <SpaceBetween size="l">
                    <Container header={<Header variant="h2">General information</Header>}>
                      <ColumnLayout columns={4} variant="text-grid">
                        <div>
                          <Box variant="awsui-key-label">Status</Box>
                          <StatusIndicator type={statusType(group?.Status)}>
                            {text(group?.Status)}
                          </StatusIndicator>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Description</Box>
                          <Box>{text(group?.Description)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Engine</Box>
                          <Box>{text(group?.Engine)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Engine version</Box>
                          <Box>{text(group?.EngineVersion)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Node type</Box>
                          <Box>{text(group?.CacheNodeType)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Cluster mode</Box>
                          <Box>{text(group?.ClusterMode)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Multi-AZ</Box>
                          <Box>{text(group?.MultiAZ)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Automatic failover</Box>
                          <Box>{text(group?.AutomaticFailover)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Configuration endpoint</Box>
                          <Box><CopyValue value={endpointText(group?.ConfigurationEndpoint)} label="configuration endpoint" /></Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Parameter group</Box>
                          <Box>{text(group?.CacheParameterGroupName)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Subnet group</Box>
                          <Box>{text(group?.CacheSubnetGroupName)}</Box>
                        </div>
                        <div>
                          <Box variant="awsui-key-label">Snapshot retention</Box>
                          <Box>{text(group?.SnapshotRetentionLimit)}</Box>
                        </div>
                      </ColumnLayout>
                      <Box margin={{ top: 'm' }}>
                        <Box variant="awsui-key-label">Amazon Resource Name (ARN)</Box>
                        <span className="mono">{text(group?.ARN)}</span>
                      </Box>
                    </Container>
                    <Container header={<Header variant="h2">Node groups</Header>}>
                      <Table
                        items={nodeGroups}
                        trackBy={(entry) => entry.NodeGroupId}
                        columnDefinitions={[
                          { id: 'id', header: 'Shard', cell: (entry) => text(entry.NodeGroupId) },
                          {
                            id: 'primary',
                            header: 'Primary endpoint',
                            cell: (entry) => <CopyValue value={endpointText(entry.PrimaryEndpoint)} label="primary endpoint" />,
                          },
                          {
                            id: 'reader',
                            header: 'Reader endpoint',
                            cell: (entry) => <CopyValue value={endpointText(entry.ReaderEndpoint)} label="reader endpoint" />,
                          },
                          {
                            id: 'members',
                            header: 'Members',
                            cell: (entry) =>
                              listOf(entry, 'NodeGroupMembers', 'NodeGroupMember')
                                .map((member) => member.CacheClusterId)
                                .filter(Boolean)
                                .join(', ') || '\u2014',
                          },
                        ]}
                        empty={<Box textAlign="center">No node groups reported.</Box>}
                      />
                    </Container>
                  </SpaceBetween>
                ),
              },
              {
                id: 'tags',
                label: 'Tags',
                content: (
                  <TagsPanel
                    arn={group?.ARN}
                    tags={tags}
                    exec={(operation, params) =>
                      execAction(account, region, operation, params)
                    }
                    addFlash={addFlash}
                    reload={load}
                    label="replication group"
                  />
                ),
              },
            ]}
          />

          <Modal
            visible={modifying}
            onDismiss={() => setModifying(false)}
            header="Modify replication group"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setModifying(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={busy} onClick={saveModify}>
                    Save
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <ColumnLayout columns={2}>
                <FormField label="Description">
                  <Input
                    value={form.ReplicationGroupDescription || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        ReplicationGroupDescription: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Node type">
                  <Input
                    value={form.CacheNodeType || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, CacheNodeType: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Engine version">
                  <Input
                    value={form.EngineVersion || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, EngineVersion: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Parameter group">
                  <Input
                    value={form.CacheParameterGroupName || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        CacheParameterGroupName: detail.value,
                      }))
                    }
                  />
                </FormField>
                <ResourceMultiSelect
                  label="Security group IDs"
                  value={form.SecurityGroupIds || ''}
                  onChange={(value) =>
                    setForm((current) => ({ ...current, SecurityGroupIds: value }))
                  }
                  options={securityGroupChoices}
                  placeholder="Choose security groups"
                  empty="No security groups exist in this account and Region."
                />
                <FormField label="Snapshot retention limit">
                  <Input
                    type="number"
                    value={form.SnapshotRetentionLimit ?? ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        SnapshotRetentionLimit: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Snapshot window">
                  <Input
                    value={form.SnapshotWindow || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, SnapshotWindow: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="User groups to add">
                  <Input
                    value={form.UserGroupIdsToAdd || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, UserGroupIdsToAdd: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="User groups to remove">
                  <Input
                    value={form.UserGroupIdsToRemove || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        UserGroupIdsToRemove: detail.value,
                      }))
                    }
                  />
                </FormField>
              </ColumnLayout>
            </SpaceBetween>
          </Modal>

          <Modal
            visible={Boolean(replicaModal)}
            onDismiss={() => setReplicaModal(null)}
            header={
              replicaModal === 'increase' ? 'Increase replica count' : 'Decrease replica count'
            }
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setReplicaModal(null)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={busy} onClick={changeReplicas}>
                    Save
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <FormField label="New replica count" constraintText="Replicas per shard">
              <Input
                type="number"
                value={replicaCount}
                onChange={({ detail }) => setReplicaCount(detail.value)}
              />
            </FormField>
          </Modal>

          <DeleteModal
            visible={deleting}
            name={name}
            title={`Delete ${name}?`}
            busy={busy}
            typeToConfirm
            onCancel={() => setDeleting(false)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheServerless() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-serverless-caches', {})
      if (!answer.ok) {
        setError(errorOf(answer, 'read serverless caches'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'ServerlessCaches', 'member'))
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

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-serverless-cache', {
        ServerlessCacheName: deleting.ServerlessCacheName,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the serverless cache'))
        return
      }
      addFlash('success', `Serverless cache ${deleting.ServerlessCacheName} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/serverless"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Serverless caches' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Serverless caches in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() =>
                    navigate(`/elasticache/create?deployment=serverless&region=${region}`)
                  }
                >
                  Create serverless cache
                </Button>
              </SpaceBetween>
            }
          >
            Serverless caches
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read serverless caches">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="elasticache-serverless"
            items={rows}
            paginated
            itemNoun="serverless caches"
            preferencesTitle="Serverless cache preferences"
            filterPlaceholder="Find a serverless cache"
            loading={loading}
            loadingText="Reading serverless caches"
            trackBy={(item) => item.ServerlessCacheName}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Name',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/elasticache/serverless/${encodeURIComponent(item.ServerlessCacheName)}?region=${region}`,
                      )
                    }
                  >
                    {item.ServerlessCacheName}
                  </Button>
                ),
                sortingField: 'ServerlessCacheName',
              },
              { id: 'engine', header: 'Engine', cell: (item) => text(item.Engine), sortingField: 'Engine', width: 120 },
              { id: 'version', header: 'Full engine version', cell: (item) => text(item.FullEngineVersion), sortingField: 'FullEngineVersion', width: 160 },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={statusType(item.Status)}>
                    {text(item.Status)}
                  </StatusIndicator>
                ),
                sortingField: 'Status',
                width: 130,
              },
              {
                id: 'endpoint',
                header: 'Endpoint',
                cell: (item) => <CopyValue value={endpointText(item.Endpoint)} label="endpoint" />,
                width: 200,
              },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[{ id: 'delete', text: 'Delete' }]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'delete') setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Serverless caches
              </Header>
            }
            empty={<Box textAlign="center">No serverless caches in this account yet.</Box>}
          />
          <DeleteModal
            visible={Boolean(deleting)}
            name={deleting?.ServerlessCacheName}
            title={`Delete ${deleting?.ServerlessCacheName || 'serverless cache'}?`}
            busy={busy}
            typeToConfirm
            onCancel={() => setDeleting(null)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheServerlessCache() {
  const { name } = useParams()
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [cache, setCache] = useState(null)
  const [tags, setTags] = useState([])
  const ec2Rows = useBrowseRows('ec2', region)
  const securityGroupChoices = securityGroupOptions(ec2Rows)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('details')
  const [busy, setBusy] = useState(false)
  const [modifying, setModifying] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [form, setForm] = useState({})

  const load = useCallback(async () => {
    if (!account || !name) return
    try {
      const answer = await execAction(account, region, 'describe-serverless-caches', {
        ServerlessCacheName: name,
      })
      if (!answer.ok) {
        setError(errorOf(answer, 'read the serverless cache'))
        return
      }
      const found = listOf(answer.result, 'ServerlessCaches', 'member')[0] || null
      setCache(found)
      setError('')
      if (found?.ARN) {
        const tagAnswer = await execAction(account, region, 'list-tags', {
          ResourceName: found.ARN,
        })
        setTags(tagAnswer.ok ? tagsFrom(tagAnswer.result) : [])
      }
    } catch (err) {
      setError(err.message)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const openModify = () => {
    const limits = cache?.CacheUsageLimits || {}
    setForm({
      Description: cache?.Description || '',
      UserGroupId: cache?.UserGroupId || '',
      RemoveUserGroup: 'false',
      SecurityGroupIds: listOf(cache, 'SecurityGroupIds', 'SecurityGroupId').join(', '),
      SnapshotRetentionLimit: cache?.SnapshotRetentionLimit ?? '0',
      DailySnapshotTime: cache?.DailySnapshotTime || '',
      DataStorageMinimum: limits.DataStorage?.Minimum ?? '',
      DataStorageMaximum: limits.DataStorage?.Maximum ?? '',
      DataStorageUnit: limits.DataStorage?.Unit || 'GB',
      ECPUPerSecondMinimum: limits.ECPUPerSecond?.Minimum ?? '',
      ECPUPerSecondMaximum: limits.ECPUPerSecond?.Maximum ?? '',
    })
    setModifying(true)
  }

  const saveModify = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'modify-serverless-cache', {
        ServerlessCacheName: name,
        ...form,
        RemoveUserGroup: form.RemoveUserGroup === 'true' ? 'true' : '',
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'modify the serverless cache'))
        return
      }
      addFlash('success', 'Serverless cache modified.')
      setModifying(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-serverless-cache', {
        ServerlessCacheName: name,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the serverless cache'))
        return
      }
      addFlash('success', `Serverless cache ${name} deleted.`)
      navigate(`/elasticache/serverless?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <Header
      variant="h1"
      description="Configuration and tags of one serverless cache."
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
          <Button onClick={openModify} disabled={!cache}>
            Modify
          </Button>
          <Button onClick={() => setDeleting(true)} disabled={!cache}>
            Delete
          </Button>
        </SpaceBetween>
      }
    >
      {name}
    </Header>
  )

  if (error) {
    return (
      <Shell breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Serverless caches' }, { text: name }]}>
        <ContentLayout header={header}>
          <Alert type="error" header="Could not read this serverless cache">
            {error}
          </Alert>
        </ContentLayout>
      </Shell>
    )
  }

  const limits = cache?.CacheUsageLimits || {}
  return (
    <Shell
      activeHref="/elasticache/serverless"
      breadcrumbs={[
        { text: 'ElastiCache', href: `/elasticache/home?region=${region}` },
        { text: 'Serverless caches', href: `/elasticache/serverless?region=${region}` },
        { text: name },
      ]}
    >
      <ContentLayout header={header}>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'details',
                label: 'Details',
                content: (
                  <Container header={<Header variant="h2">General information</Header>}>
                    <ColumnLayout columns={4} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">Status</Box>
                        <StatusIndicator type={statusType(cache?.Status)}>
                          {text(cache?.Status)}
                        </StatusIndicator>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Description</Box>
                        <Box>{text(cache?.Description)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Engine</Box>
                        <Box>{text(cache?.Engine)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Engine version</Box>
                        <Box>{text(cache?.FullEngineVersion)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Endpoint</Box>
                        <Box><CopyValue value={endpointText(cache?.Endpoint)} label="endpoint" /></Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Reader endpoint</Box>
                        <Box><CopyValue value={endpointText(cache?.ReaderEndpoint)} label="reader endpoint" /></Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Connection type</Box>
                        <Box>{text(cache?.ConnectionType)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Network type</Box>
                        <Box>{text(cache?.NetworkType)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">User group</Box>
                        <Box>{text(cache?.UserGroupId)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Storage encryption</Box>
                        <Box>{text(cache?.StorageEncryptionType)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Snapshot retention</Box>
                        <Box>{text(cache?.SnapshotRetentionLimit)}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Subnets</Box>
                        <Box>{listOf(cache, 'SubnetIds', 'SubnetId').join(', ') || '\u2014'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Security groups</Box>
                        <Box>{listOf(cache, 'SecurityGroupIds', 'SecurityGroupId').join(', ') || '\u2014'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Data storage limit</Box>
                        <Box>
                          {limits.DataStorage
                            ? `${text(limits.DataStorage.Minimum)} – ${text(limits.DataStorage.Maximum)} ${text(limits.DataStorage.Unit, '')}`
                            : '\u2014'}
                        </Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">ECPU limit</Box>
                        <Box>
                          {limits.ECPUPerSecond
                            ? `${text(limits.ECPUPerSecond.Minimum)} – ${text(limits.ECPUPerSecond.Maximum)}`
                            : '\u2014'}
                        </Box>
                      </div>
                    </ColumnLayout>
                    <Box margin={{ top: 'm' }}>
                      <Box variant="awsui-key-label">Amazon Resource Name (ARN)</Box>
                      <span className="mono">{text(cache?.ARN)}</span>
                    </Box>
                  </Container>
                ),
              },
              {
                id: 'tags',
                label: 'Tags',
                content: (
                  <TagsPanel
                    arn={cache?.ARN}
                    tags={tags}
                    exec={(operation, params) =>
                      execAction(account, region, operation, params)
                    }
                    addFlash={addFlash}
                    reload={load}
                    label="serverless cache"
                  />
                ),
              },
            ]}
          />

          <Modal
            visible={modifying}
            onDismiss={() => setModifying(false)}
            header="Modify serverless cache"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setModifying(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={busy} onClick={saveModify}>
                    Save
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <ColumnLayout columns={2}>
                <FormField label="Description">
                  <Input
                    value={form.Description || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, Description: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="User group">
                  <Input
                    value={form.UserGroupId || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, UserGroupId: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Remove user group">
                  <Input
                    value={form.RemoveUserGroup || 'false'}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, RemoveUserGroup: detail.value }))
                    }
                    placeholder="true or false"
                  />
                </FormField>
                <ResourceMultiSelect
                  label="Security group IDs"
                  value={form.SecurityGroupIds || ''}
                  onChange={(value) =>
                    setForm((current) => ({ ...current, SecurityGroupIds: value }))
                  }
                  options={securityGroupChoices}
                  placeholder="Choose security groups"
                  empty="No security groups exist in this account and Region."
                />
                <FormField label="Snapshot retention limit">
                  <Input
                    type="number"
                    value={form.SnapshotRetentionLimit ?? ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        SnapshotRetentionLimit: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Daily snapshot time">
                  <Input
                    value={form.DailySnapshotTime || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, DailySnapshotTime: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Data storage minimum">
                  <Input
                    type="number"
                    value={form.DataStorageMinimum ?? ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        DataStorageMinimum: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Data storage maximum">
                  <Input
                    type="number"
                    value={form.DataStorageMaximum ?? ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        DataStorageMaximum: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Data storage unit">
                  <Input
                    value={form.DataStorageUnit || ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, DataStorageUnit: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="ECPU per second minimum">
                  <Input
                    type="number"
                    value={form.ECPUPerSecondMinimum ?? ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        ECPUPerSecondMinimum: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="ECPU per second maximum">
                  <Input
                    type="number"
                    value={form.ECPUPerSecondMaximum ?? ''}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        ECPUPerSecondMaximum: detail.value,
                      }))
                    }
                  />
                </FormField>
              </ColumnLayout>
            </SpaceBetween>
          </Modal>

          <DeleteModal
            visible={deleting}
            name={name}
            title={`Delete ${name}?`}
            busy={busy}
            typeToConfirm
            onCancel={() => setDeleting(false)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheSubnetGroups() {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const ec2Rows = useBrowseRows('ec2', region)
  const subnetChoices = subnetOptions(ec2Rows)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [creating, setCreating] = useState(false)
  const [modifying, setModifying] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    CacheSubnetGroupName: '',
    CacheSubnetGroupDescription: '',
    SubnetIds: '',
    Tags: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-subnet-groups', {})
      if (!answer.ok) {
        setError(errorOf(answer, 'read subnet groups'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'CacheSubnetGroups', 'CacheSubnetGroup'))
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

  const openModify = () => {
    const row = selected[0]
    if (!row) return
    setForm({
      CacheSubnetGroupName: row.CacheSubnetGroupName || '',
      CacheSubnetGroupDescription: row.CacheSubnetGroupDescription || '',
      SubnetIds: listOf(row, 'Subnets', 'Subnet')
        .map((entry) => entry.SubnetIdentifier)
        .filter(Boolean)
        .join(', '),
    })
    setModifying(true)
  }

  const create = async () => {
    if (!form.CacheSubnetGroupName.trim() || !form.SubnetIds.trim()) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'create-subnet-group', {
        CacheSubnetGroupName: form.CacheSubnetGroupName.trim(),
        CacheSubnetGroupDescription: form.CacheSubnetGroupDescription.trim(),
        SubnetIds: form.SubnetIds.trim(),
        Tags: form.Tags.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'create the subnet group'))
        return
      }
      addFlash('success', `Subnet group ${form.CacheSubnetGroupName.trim()} created.`)
      setCreating(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const modify = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'modify-subnet-group', {
        CacheSubnetGroupName: form.CacheSubnetGroupName,
        CacheSubnetGroupDescription: form.CacheSubnetGroupDescription,
        SubnetIds: form.SubnetIds,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'modify the subnet group'))
        return
      }
      addFlash('success', `Subnet group ${form.CacheSubnetGroupName} modified.`)
      setModifying(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-subnet-group', {
        CacheSubnetGroupName: deleting.CacheSubnetGroupName,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the subnet group'))
        return
      }
      addFlash('success', `Subnet group ${deleting.CacheSubnetGroupName} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/subnet-groups"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Subnet groups' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Subnet groups in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setForm({
                      CacheSubnetGroupName: '',
                      CacheSubnetGroupDescription: '',
                      SubnetIds: '',
                      Tags: '',
                    })
                    setCreating(true)
                  }}
                >
                  Create subnet group
                </Button>
              </SpaceBetween>
            }
          >
            Subnet groups
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read subnet groups">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="elasticache-subnet-groups"
            items={rows}
            paginated
            itemNoun="subnet groups"
            loading={loading}
            loadingText="Reading subnet groups"
            trackBy={(item) => item.CacheSubnetGroupName}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              { id: 'name', header: 'Name', cell: (item) => text(item.CacheSubnetGroupName), sortingField: 'CacheSubnetGroupName' },
              { id: 'description', header: 'Description', cell: (item) => text(item.CacheSubnetGroupDescription), sortingField: 'CacheSubnetGroupDescription' },
              { id: 'vpc', header: 'VPC ID', cell: (item) => text(item.VpcId), width: 180 },
              {
                id: 'subnets',
                header: 'Subnets',
                cell: (item) =>
                  listOf(item, 'Subnets', 'Subnet')
                    .map((entry) => entry.SubnetIdentifier)
                    .filter(Boolean)
                    .join(', ') || '\u2014',
              },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[
                      { id: 'modify', text: 'Modify' },
                      { id: 'delete', text: 'Delete' },
                    ]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'modify') openModify()
                      if (detail.id === 'delete') setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Subnet groups
              </Header>
            }
            empty={<Box textAlign="center">No subnet groups in this account yet.</Box>}
          />
          <Modal
            visible={creating}
            onDismiss={() => setCreating(false)}
            header="Create subnet group"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setCreating(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={!form.CacheSubnetGroupName.trim() || !form.SubnetIds.trim()}
                    onClick={create}
                  >
                    Create subnet group
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <FormField label="Name" constraintText="Required">
                <Input
                  value={form.CacheSubnetGroupName}
                  onChange={({ detail }) =>
                    setForm((current) => ({
                      ...current,
                      CacheSubnetGroupName: detail.value,
                    }))
                  }
                />
              </FormField>
              <FormField label="Description">
                <Input
                  value={form.CacheSubnetGroupDescription}
                  onChange={({ detail }) =>
                    setForm((current) => ({
                      ...current,
                      CacheSubnetGroupDescription: detail.value,
                    }))
                  }
                />
              </FormField>
              <ResourceMultiSelect
                label="Subnet IDs"
                value={form.SubnetIds}
                onChange={(value) =>
                  setForm((current) => ({ ...current, SubnetIds: value }))
                }
                options={subnetChoices}
                placeholder="Choose subnets"
                constraintText="Choose subnets in one VPC; they must exist in EC2."
                empty="No subnets exist in this account and Region."
              />
              <FormField label="Tags">
                <Input
                  value={form.Tags}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, Tags: detail.value }))
                  }
                  placeholder="team=ops, env=dev"
                />
              </FormField>
            </SpaceBetween>
          </Modal>
          <Modal
            visible={modifying}
            onDismiss={() => setModifying(false)}
            header="Modify subnet group"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setModifying(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={busy} onClick={modify}>
                    Save
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <FormField label="Description">
                <Input
                  value={form.CacheSubnetGroupDescription}
                  onChange={({ detail }) =>
                    setForm((current) => ({
                      ...current,
                      CacheSubnetGroupDescription: detail.value,
                    }))
                  }
                />
              </FormField>
              <ResourceMultiSelect
                label="Subnet IDs"
                value={form.SubnetIds}
                onChange={(value) =>
                  setForm((current) => ({ ...current, SubnetIds: value }))
                }
                options={subnetChoices}
                placeholder="Choose subnets"
                constraintText="Choose subnets in one VPC; they must exist in EC2."
                empty="No subnets exist in this account and Region."
              />
            </SpaceBetween>
          </Modal>
          <DeleteModal
            visible={Boolean(deleting)}
            name={deleting?.CacheSubnetGroupName}
            busy={busy}
            onCancel={() => setDeleting(null)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheParameterGroups() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    CacheParameterGroupName: '',
    CacheParameterGroupFamily: 'redis7',
    Description: '',
    Tags: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-parameter-groups', {})
      if (!answer.ok) {
        setError(errorOf(answer, 'read parameter groups'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'CacheParameterGroups', 'CacheParameterGroup'))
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

  const create = async () => {
    if (!form.CacheParameterGroupName.trim() || !form.CacheParameterGroupFamily.trim()) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'create-parameter-group', {
        CacheParameterGroupName: form.CacheParameterGroupName.trim(),
        CacheParameterGroupFamily: form.CacheParameterGroupFamily.trim(),
        Description: form.Description.trim(),
        Tags: form.Tags.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'create the parameter group'))
        return
      }
      addFlash('success', `Parameter group ${form.CacheParameterGroupName.trim()} created.`)
      setCreating(false)
      navigate(
        `/elasticache/parameter-groups/${encodeURIComponent(form.CacheParameterGroupName.trim())}?region=${region}`,
      )
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-parameter-group', {
        CacheParameterGroupName: deleting.CacheParameterGroupName,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the parameter group'))
        return
      }
      addFlash('success', `Parameter group ${deleting.CacheParameterGroupName} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/parameter-groups"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Parameter groups' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Parameter groups in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Create parameter group
                </Button>
              </SpaceBetween>
            }
          >
            Parameter groups
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read parameter groups">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="elasticache-parameter-groups"
            items={rows}
            paginated
            itemNoun="parameter groups"
            loading={loading}
            loadingText="Reading parameter groups"
            trackBy={(item) => item.CacheParameterGroupName}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Name',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/elasticache/parameter-groups/${encodeURIComponent(item.CacheParameterGroupName)}?region=${region}`,
                      )
                    }
                  >
                    {item.CacheParameterGroupName}
                  </Button>
                ),
                sortingField: 'CacheParameterGroupName',
              },
              { id: 'family', header: 'Family', cell: (item) => text(item.CacheParameterGroupFamily), sortingField: 'CacheParameterGroupFamily', width: 160 },
              { id: 'description', header: 'Description', cell: (item) => text(item.Description), sortingField: 'Description' },
              { id: 'arn', header: 'ARN', cell: (item) => <span className="mono">{text(item.ARN)}</span> },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[{ id: 'delete', text: 'Delete' }]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'delete') setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Parameter groups
              </Header>
            }
            empty={<Box textAlign="center">No parameter groups in this account yet.</Box>}
          />
          <Modal
            visible={creating}
            onDismiss={() => setCreating(false)}
            header="Create parameter group"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setCreating(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={
                      !form.CacheParameterGroupName.trim() ||
                      !form.CacheParameterGroupFamily.trim()
                    }
                    onClick={create}
                  >
                    Create parameter group
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <FormField label="Name" constraintText="Required">
                <Input
                  value={form.CacheParameterGroupName}
                  onChange={({ detail }) =>
                    setForm((current) => ({
                      ...current,
                      CacheParameterGroupName: detail.value,
                    }))
                  }
                />
              </FormField>
              <FormField label="Family" constraintText="For example redis7 or valkey8">
                <Input
                  value={form.CacheParameterGroupFamily}
                  onChange={({ detail }) =>
                    setForm((current) => ({
                      ...current,
                      CacheParameterGroupFamily: detail.value,
                    }))
                  }
                />
              </FormField>
              <FormField label="Description">
                <Input
                  value={form.Description}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, Description: detail.value }))
                  }
                />
              </FormField>
              <FormField label="Tags">
                <Input
                  value={form.Tags}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, Tags: detail.value }))
                  }
                  placeholder="team=ops, env=dev"
                />
              </FormField>
            </SpaceBetween>
          </Modal>
          <DeleteModal
            visible={Boolean(deleting)}
            name={deleting?.CacheParameterGroupName}
            busy={busy}
            onCancel={() => setDeleting(null)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheParameterGroup() {
  const { name } = useParams()
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [group, setGroup] = useState(null)
  const [parameters, setParameters] = useState([])
  const [tags, setTags] = useState([])
  const [error, setError] = useState('')
  const [tab, setTab] = useState('parameters')
  const [busy, setBusy] = useState(false)
  const [modifying, setModifying] = useState(false)
  const [parameterText, setParameterText] = useState('maxmemory-policy=allkeys-lru')
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    if (!account || !name) return
    try {
      const described = await execAction(account, region, 'describe-parameter-groups', {
        CacheParameterGroupName: name,
      })
      if (!described.ok) {
        setError(errorOf(described, 'read the parameter group'))
        return
      }
      const found = listOf(described.result, 'CacheParameterGroups', 'CacheParameterGroup')[0] || null
      setGroup(found)
      setError('')
      const parameterAnswer = await execAction(account, region, 'describe-parameters', {
        CacheParameterGroupName: name,
      })
      setParameters(
        parameterAnswer.ok ? listOf(parameterAnswer.result, 'Parameters', 'Parameter') : [],
      )
      if (found?.ARN) {
        const tagAnswer = await execAction(account, region, 'list-tags', {
          ResourceName: found.ARN,
        })
        setTags(tagAnswer.ok ? tagsFrom(tagAnswer.result) : [])
      }
    } catch (err) {
      setError(err.message)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const modify = async () => {
    if (!parameterText.trim()) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'modify-parameter-group', {
        CacheParameterGroupName: name,
        ParameterNameValues: parameterText.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'modify the parameter group'))
        return
      }
      addFlash('success', 'Parameter group modified.')
      setModifying(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'reset-parameter-group', {
        CacheParameterGroupName: name,
        ResetAllParameters: 'true',
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'reset the parameter group'))
        return
      }
      addFlash('success', 'Parameter group reset to default values.')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-parameter-group', {
        CacheParameterGroupName: name,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the parameter group'))
        return
      }
      addFlash('success', `Parameter group ${name} deleted.`)
      navigate(`/elasticache/parameter-groups?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <Header
      variant="h1"
      description="Parameters and tags of one parameter group."
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
          <Button onClick={() => setModifying(true)} disabled={!group}>
            Modify parameters
          </Button>
          <Button onClick={reset} loading={busy} disabled={!group}>
            Reset all parameters
          </Button>
          <Button onClick={() => setDeleting(true)} disabled={!group}>
            Delete
          </Button>
        </SpaceBetween>
      }
    >
      {name}
    </Header>
  )

  if (error) {
    return (
      <Shell breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Parameter groups' }, { text: name }]}>
        <ContentLayout header={header}>
          <Alert type="error" header="Could not read this parameter group">
            {error}
          </Alert>
        </ContentLayout>
      </Shell>
    )
  }

  return (
    <Shell
      activeHref="/elasticache/parameter-groups"
      breadcrumbs={[
        { text: 'ElastiCache', href: `/elasticache/home?region=${region}` },
        {
          text: 'Parameter groups',
          href: `/elasticache/parameter-groups?region=${region}`,
        },
        { text: name },
      ]}
    >
      <ContentLayout header={header}>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Container header={<Header variant="h2">General information</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Family</Box>
                <Box>{text(group?.CacheParameterGroupFamily)}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Description</Box>
                <Box>{text(group?.Description)}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">ARN</Box>
                <Box>{text(group?.ARN)}</Box>
              </div>
            </ColumnLayout>
          </Container>
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'parameters',
                label: 'Parameters',
                content: (
                  <Table
                    items={parameters}
                    trackBy={(parameter) => parameter.ParameterName}
                    header={<Header counter={`(${parameters.length})`}>Parameters</Header>}
                    columnDefinitions={[
                      { id: 'name', header: 'Parameter name', cell: (p) => text(p.ParameterName), sortingField: 'ParameterName' },
                      { id: 'value', header: 'Value', cell: (p) => text(p.ParameterValue), sortingField: 'ParameterValue' },
                      { id: 'source', header: 'Source', cell: (p) => text(p.Source), width: 120 },
                      { id: 'type', header: 'Data type', cell: (p) => text(p.DataType), width: 120 },
                      { id: 'modifiable', header: 'Modifiable', cell: (p) => (p.IsModifiable === 'true' ? 'Yes' : 'No'), width: 120 },
                    ]}
                    empty={<Box textAlign="center">No parameters in this group.</Box>}
                  />
                ),
              },
              {
                id: 'tags',
                label: 'Tags',
                content: (
                  <TagsPanel
                    arn={group?.ARN}
                    tags={tags}
                    exec={(operation, params) =>
                      execAction(account, region, operation, params)
                    }
                    addFlash={addFlash}
                    reload={load}
                    label="parameter group"
                  />
                ),
              },
            ]}
          />
          <Modal
            visible={modifying}
            onDismiss={() => setModifying(false)}
            header="Modify parameters"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setModifying(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={!parameterText.trim()}
                    onClick={modify}
                  >
                    Save
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <FormField
              label="Parameters (name=value pairs)"
              constraintText="One name=value pair per line or comma separated"
            >
              <Textarea
                value={parameterText}
                onChange={({ detail }) => setParameterText(detail.value)}
                rows={5}
              />
            </FormField>
          </Modal>
          <DeleteModal
            visible={deleting}
            name={name}
            busy={busy}
            onCancel={() => setDeleting(false)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheUsers() {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [creating, setCreating] = useState(false)
  const [modifying, setModifying] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    UserId: '',
    UserName: '',
    Engine: 'redis',
    AccessString: 'on ~* +@all',
    AuthenticationMode: 'password',
    Passwords: '',
    AppendAccessString: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-users', {})
      if (!answer.ok) {
        setError(errorOf(answer, 'read users'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'Users', 'member'))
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

  const openModify = () => {
    const row = selected[0]
    if (!row) return
    setForm({
      UserId: row.UserId || '',
      UserName: row.UserName || '',
      Engine: row.Engine || 'redis',
      AccessString: row.AccessString || '',
      AuthenticationMode: '',
      Passwords: '',
      AppendAccessString: '',
    })
    setModifying(true)
  }

  const create = async () => {
    if (!form.UserId.trim()) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'create-user', {
        UserId: form.UserId.trim(),
        UserName: form.UserName.trim() || form.UserId.trim(),
        Engine: form.Engine.trim() || 'redis',
        AccessString: form.AccessString.trim(),
        AuthenticationMode: form.AuthenticationMode.trim(),
        Passwords: form.Passwords.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'create the user'))
        return
      }
      addFlash('success', `User ${form.UserId.trim()} created.`)
      setCreating(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const modify = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'modify-user', {
        UserId: form.UserId,
        Engine: form.Engine.trim(),
        AccessString: form.AccessString.trim(),
        AppendAccessString: form.AppendAccessString.trim(),
        AuthenticationMode: form.AuthenticationMode.trim(),
        Passwords: form.Passwords.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'modify the user'))
        return
      }
      addFlash('success', `User ${form.UserId} modified.`)
      setModifying(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-user', {
        UserId: deleting.UserId,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the user'))
        return
      }
      addFlash('success', `User ${deleting.UserId} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/users"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Users' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Redis and Valkey ACL users in this account and region."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Create user
                </Button>
              </SpaceBetween>
            }
          >
            Users
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read users">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="elasticache-users"
            items={rows}
            paginated
            itemNoun="users"
            loading={loading}
            loadingText="Reading users"
            trackBy={(item) => item.UserId}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              { id: 'id', header: 'User ID', cell: (item) => text(item.UserId), sortingField: 'UserId' },
              { id: 'name', header: 'User name', cell: (item) => text(item.UserName), sortingField: 'UserName' },
              { id: 'engine', header: 'Engine', cell: (item) => text(item.Engine), sortingField: 'Engine', width: 120 },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={statusType(item.Status)}>
                    {text(item.Status)}
                  </StatusIndicator>
                ),
                width: 130,
              },
              {
                id: 'auth',
                header: 'Authentication',
                cell: (item) => text(item.Authentication?.Type),
                width: 160,
              },
              { id: 'access', header: 'Access string', cell: (item) => <span className="mono">{text(item.AccessString)}</span> },
              {
                id: 'groups',
                header: 'User groups',
                cell: (item) => memberList(item.UserGroupIds).join(', ') || '\u2014',
              },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[
                      { id: 'modify', text: 'Modify' },
                      { id: 'delete', text: 'Delete' },
                    ]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'modify') openModify()
                      if (detail.id === 'delete') setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Users
              </Header>
            }
            empty={<Box textAlign="center">No users in this account yet.</Box>}
          />
          <Modal
            visible={creating}
            onDismiss={() => setCreating(false)}
            header="Create user"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setCreating(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={!form.UserId.trim()}
                    onClick={create}
                  >
                    Create user
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <ColumnLayout columns={2}>
                <FormField label="User ID" constraintText="Required">
                  <Input
                    value={form.UserId}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, UserId: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="User name">
                  <Input
                    value={form.UserName}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, UserName: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Engine">
                  <Input
                    value={form.Engine}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, Engine: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Authentication mode">
                  <Input
                    value={form.AuthenticationMode}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        AuthenticationMode: detail.value,
                      }))
                    }
                    placeholder="password, iam or no-password-required"
                  />
                </FormField>
              </ColumnLayout>
              <FormField label="Access string">
                <Input
                  value={form.AccessString}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, AccessString: detail.value }))
                  }
                />
              </FormField>
              <FormField label="Passwords">
                <Input
                  value={form.Passwords}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, Passwords: detail.value }))
                  }
                />
              </FormField>
            </SpaceBetween>
          </Modal>
          <Modal
            visible={modifying}
            onDismiss={() => setModifying(false)}
            header="Modify user"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setModifying(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={busy} onClick={modify}>
                    Save
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <FormField label="Access string">
                <Input
                  value={form.AccessString}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, AccessString: detail.value }))
                  }
                />
              </FormField>
              <FormField label="Append to access string">
                <Input
                  value={form.AppendAccessString}
                  onChange={({ detail }) =>
                    setForm((current) => ({
                      ...current,
                      AppendAccessString: detail.value,
                    }))
                  }
                />
              </FormField>
              <ColumnLayout columns={2}>
                <FormField label="Authentication mode">
                  <Input
                    value={form.AuthenticationMode}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        AuthenticationMode: detail.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Passwords">
                  <Input
                    value={form.Passwords}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, Passwords: detail.value }))
                    }
                  />
                </FormField>
              </ColumnLayout>
            </SpaceBetween>
          </Modal>
          <DeleteModal
            visible={Boolean(deleting)}
            name={deleting?.UserId}
            busy={busy}
            onCancel={() => setDeleting(null)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheUserGroups() {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [creating, setCreating] = useState(false)
  const [modifying, setModifying] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    UserGroupId: '',
    Engine: 'redis',
    UserIds: 'default',
    Tags: '',
    UserIdsToAdd: '',
    UserIdsToRemove: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-user-groups', {})
      if (!answer.ok) {
        setError(errorOf(answer, 'read user groups'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'UserGroups', 'member'))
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

  const openModify = () => {
    const row = selected[0]
    if (!row) return
    setForm({
      UserGroupId: row.UserGroupId || '',
      Engine: row.Engine || 'redis',
      UserIds: '',
      Tags: '',
      UserIdsToAdd: '',
      UserIdsToRemove: '',
    })
    setModifying(true)
  }

  const create = async () => {
    if (!form.UserGroupId.trim()) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'create-user-group', {
        UserGroupId: form.UserGroupId.trim(),
        Engine: form.Engine.trim() || 'redis',
        UserIds: form.UserIds.trim(),
        Tags: form.Tags.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'create the user group'))
        return
      }
      addFlash('success', `User group ${form.UserGroupId.trim()} created.`)
      setCreating(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const modify = async () => {
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'modify-user-group', {
        UserGroupId: form.UserGroupId,
        Engine: form.Engine.trim(),
        UserIdsToAdd: form.UserIdsToAdd.trim(),
        UserIdsToRemove: form.UserIdsToRemove.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'modify the user group'))
        return
      }
      addFlash('success', `User group ${form.UserGroupId} modified.`)
      setModifying(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-user-group', {
        UserGroupId: deleting.UserGroupId,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the user group'))
        return
      }
      addFlash('success', `User group ${deleting.UserGroupId} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/user-groups"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'User groups' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="User groups in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Create user group
                </Button>
              </SpaceBetween>
            }
          >
            User groups
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read user groups">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="elasticache-user-groups"
            items={rows}
            paginated
            itemNoun="user groups"
            loading={loading}
            loadingText="Reading user groups"
            trackBy={(item) => item.UserGroupId}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              { id: 'id', header: 'User group ID', cell: (item) => text(item.UserGroupId), sortingField: 'UserGroupId' },
              { id: 'engine', header: 'Engine', cell: (item) => text(item.Engine), sortingField: 'Engine', width: 120 },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={statusType(item.Status)}>
                    {text(item.Status)}
                  </StatusIndicator>
                ),
                width: 130,
              },
              {
                id: 'users',
                header: 'Users',
                cell: (item) => memberList(item.UserIds).join(', ') || '\u2014',
              },
              {
                id: 'replication',
                header: 'Replication groups',
                cell: (item) => memberList(item.ReplicationGroups).join(', ') || '\u2014',
              },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[
                      { id: 'modify', text: 'Modify' },
                      { id: 'delete', text: 'Delete' },
                    ]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'modify') openModify()
                      if (detail.id === 'delete') setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                User groups
              </Header>
            }
            empty={<Box textAlign="center">No user groups in this account yet.</Box>}
          />
          <Modal
            visible={creating}
            onDismiss={() => setCreating(false)}
            header="Create user group"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setCreating(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={!form.UserGroupId.trim()}
                    onClick={create}
                  >
                    Create user group
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <ColumnLayout columns={2}>
                <FormField label="User group ID" constraintText="Required">
                  <Input
                    value={form.UserGroupId}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, UserGroupId: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Engine">
                  <Input
                    value={form.Engine}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, Engine: detail.value }))
                    }
                  />
                </FormField>
              </ColumnLayout>
              <FormField label="User IDs" constraintText="Comma separated. Redis groups need default.">
                <Input
                  value={form.UserIds}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, UserIds: detail.value }))
                  }
                />
              </FormField>
              <FormField label="Tags">
                <Input
                  value={form.Tags}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, Tags: detail.value }))
                  }
                  placeholder="team=ops, env=dev"
                />
              </FormField>
            </SpaceBetween>
          </Modal>
          <Modal
            visible={modifying}
            onDismiss={() => setModifying(false)}
            header="Modify user group"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setModifying(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={busy} onClick={modify}>
                    Save
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <FormField label="User IDs to add">
                <Input
                  value={form.UserIdsToAdd}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, UserIdsToAdd: detail.value }))
                  }
                />
              </FormField>
              <FormField label="User IDs to remove">
                <Input
                  value={form.UserIdsToRemove}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, UserIdsToRemove: detail.value }))
                  }
                />
              </FormField>
            </SpaceBetween>
          </Modal>
          <DeleteModal
            visible={Boolean(deleting)}
            name={deleting?.UserGroupId}
            busy={busy}
            onCancel={() => setDeleting(null)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheSnapshots() {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    SnapshotName: '',
    CacheClusterId: '',
    ReplicationGroupId: '',
    KmsKeyId: '',
    Tags: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-snapshots', {})
      if (!answer.ok) {
        setError(errorOf(answer, 'read snapshots'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'Snapshots', 'Snapshot'))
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

  const create = async () => {
    if (!form.SnapshotName.trim()) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'create-snapshot', {
        SnapshotName: form.SnapshotName.trim(),
        CacheClusterId: form.CacheClusterId.trim(),
        ReplicationGroupId: form.ReplicationGroupId.trim(),
        KmsKeyId: form.KmsKeyId.trim(),
        Tags: form.Tags.trim(),
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'create the snapshot'))
        return
      }
      addFlash('success', `Snapshot ${form.SnapshotName.trim()} created.`)
      setCreating(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await execAction(account, region, 'delete-snapshot', {
        SnapshotName: deleting.SnapshotName,
      })
      if (!answer.ok) {
        addFlash('error', errorOf(answer, 'delete the snapshot'))
        return
      }
      addFlash('success', `Snapshot ${deleting.SnapshotName} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/elasticache/snapshots"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Snapshots' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Snapshots in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => setCreating(true)}>
                  Create snapshot
                </Button>
              </SpaceBetween>
            }
          >
            Snapshots
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read snapshots">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="elasticache-snapshots"
            items={rows}
            paginated
            itemNoun="snapshots"
            loading={loading}
            loadingText="Reading snapshots"
            trackBy={(item) => item.SnapshotName}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              { id: 'name', header: 'Snapshot name', cell: (item) => text(item.SnapshotName), sortingField: 'SnapshotName' },
              { id: 'source', header: 'Source', cell: (item) => text(item.CacheClusterId || item.ReplicationGroupId), width: 180 },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={statusType(item.SnapshotStatus)}>
                    {text(item.SnapshotStatus)}
                  </StatusIndicator>
                ),
                width: 130,
              },
              { id: 'engine', header: 'Engine', cell: (item) => text(item.Engine), width: 120 },
              { id: 'version', header: 'Engine version', cell: (item) => text(item.EngineVersion), width: 150 },
              { id: 'arn', header: 'ARN', cell: (item) => <span className="mono">{text(item.ARN)}</span> },
            ]}
            header={
              <Header
                counter={`(${rows.length})`}
                actions={
                  <ButtonDropdown
                    disabled={selected.length !== 1}
                    items={[{ id: 'delete', text: 'Delete snapshot' }]}
                    onItemClick={({ detail }) => {
                      if (detail.id === 'delete') setDeleting(selected[0])
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Snapshots
              </Header>
            }
            empty={<Box textAlign="center">No snapshots in this account yet.</Box>}
          />
          <Modal
            visible={creating}
            onDismiss={() => setCreating(false)}
            header="Create snapshot"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setCreating(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={!form.SnapshotName.trim()}
                    onClick={create}
                  >
                    Create snapshot
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <FormField label="Snapshot name" constraintText="Required">
                <Input
                  value={form.SnapshotName}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, SnapshotName: detail.value }))
                  }
                />
              </FormField>
              <ColumnLayout columns={2}>
                <FormField label="Cache cluster ID">
                  <Input
                    value={form.CacheClusterId}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, CacheClusterId: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Replication group ID">
                  <Input
                    value={form.ReplicationGroupId}
                    onChange={({ detail }) =>
                      setForm((current) => ({
                        ...current,
                        ReplicationGroupId: detail.value,
                      }))
                    }
                  />
                </FormField>
              </ColumnLayout>
              <FormField label="KMS key ID">
                <Input
                  value={form.KmsKeyId}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, KmsKeyId: detail.value }))
                  }
                />
              </FormField>
              <FormField label="Tags">
                <Input
                  value={form.Tags}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, Tags: detail.value }))
                  }
                  placeholder="team=ops, env=dev"
                />
              </FormField>
            </SpaceBetween>
          </Modal>
          <DeleteModal
            visible={Boolean(deleting)}
            name={deleting?.SnapshotName}
            busy={busy}
            onCancel={() => setDeleting(null)}
            onConfirm={remove}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ElastiCacheEvents() {
  const { account, region } = useSession()
  const [flash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sourceIdentifier, setSourceIdentifier] = useState('')
  const [sourceType, setSourceType] = useState('')
  const [maxRecords, setMaxRecords] = useState('100')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await execAction(account, region, 'describe-events', {
        SourceIdentifier: sourceIdentifier.trim(),
        SourceType: sourceType.trim(),
        MaxRecords: maxRecords.trim(),
      })
      if (!answer.ok) {
        setError(errorOf(answer, 'read events'))
        setRows([])
      } else {
        setRows(listOf(answer.result, 'Events', 'Event'))
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region, sourceIdentifier, sourceType, maxRecords])

  useEffect(() => {
    load()
  }, [load])

  return (
    <Shell
      activeHref="/elasticache/events"
      breadcrumbs={[{ text: 'ElastiCache' }, { text: 'Events' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Cache cluster, replication group, serverless cache and snapshot events."
            actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={load} />}
          >
            Events
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read events">
              {error}
            </Alert>
          )}
          <Container>
            <ColumnLayout columns={3}>
              <FormField label="Source identifier">
                <Input
                  value={sourceIdentifier}
                  onChange={({ detail }) => setSourceIdentifier(detail.value)}
                  placeholder="cache-cluster"
                />
              </FormField>
              <FormField label="Source type">
                <Input
                  value={sourceType}
                  onChange={({ detail }) => setSourceType(detail.value)}
                  placeholder="cache-cluster"
                />
              </FormField>
              <FormField label="Max records">
                <Input
                  type="number"
                  value={maxRecords}
                  onChange={({ detail }) => setMaxRecords(detail.value)}
                />
              </FormField>
            </ColumnLayout>
            <Box margin={{ top: 'm' }}>
              <Button onClick={load}>Apply filter</Button>
            </Box>
          </Container>
          <Table
            items={rows}
            loading={loading}
            loadingText="Reading events"
            trackBy={(item, index) => `${item.SourceIdentifier}-${item.Date}-${index}`}
            header={<Header counter={`(${rows.length})`}>Events</Header>}
            columnDefinitions={[
              { id: 'date', header: 'Date', cell: (item) => stamp(item.Date), width: 200 },
              { id: 'source', header: 'Source', cell: (item) => text(item.SourceIdentifier), width: 200 },
              { id: 'type', header: 'Source type', cell: (item) => text(item.SourceType), width: 160 },
              { id: 'message', header: 'Message', cell: (item) => text(item.Message) },
            ]}
            empty={<Box textAlign="center">No events in this account yet.</Box>}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
