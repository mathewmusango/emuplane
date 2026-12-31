// S3 Files: one file system's details, mount targets, access points, policy, synchronization and tags.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Link from '@cloudscape-design/components/link'
import Modal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import KeyValueEditor from '../components/KeyValueEditor'
import { PolicyEditor } from '../components/PolicyEditor'
import { emptyTagRows, filledTagRows, tagRowsFromList, tagRowsToText } from '../tags'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import {
  ResourceMultiSelect,
  ResourceSelect,
  securityGroupOptions,
  subnetOptions,
  useBrowseRows,
} from '../components/ResourcePicker'

const payloadOf = (answer) => {
  try {
    return JSON.parse(answer?.body || '{}')
  } catch {
    return {}
  }
}

const stamp = (value) => {
  if (!value) return '\u2014'
  const at = new Date(Number(value) * 1000)
  return Number.isNaN(at.getTime()) ? String(value) : at.toISOString().replace('T', ' ').slice(0, 19)
}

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

export function S3FileSystemDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [tab, setTab] = useState('overview')
  const [system, setSystem] = useState(null)
  const [policy, setPolicy] = useState('')
  const [policyNotice, setPolicyNotice] = useState('')
  const [syncConfig, setSyncConfig] = useState(null)
  const [mounts, setMounts] = useState([])
  const [points, setPoints] = useState([])
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [dialog, setDialog] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({})
  const [tagRows, setTagRows] = useState(emptyTagRows())
  const [selectedMount, setSelectedMount] = useState(null)
  const [, setSelectedPoint] = useState(null)
  const [rowDetails, setRowDetails] = useState(null)
  const ec2Rows = useBrowseRows('ec2', region)
  const subnets = subnetOptions(ec2Rows)
  const groups = securityGroupOptions(ec2Rows)

  const exec = useCallback(
    (operation, params = {}) =>
      api.exec(
        { account, region, service: 's3files', operation, params },
        { keepErrors: true },
      ),
    [account, region],
  )

  const load = useCallback(async () => {
    setLoading(true)
    const [described, policyAnswer, syncAnswer, mountAnswer, pointAnswer, tagAnswer] =
      await Promise.all([
        exec('get-file-system', { fileSystemId: id }),
        exec('get-file-system-policy', { fileSystemId: id }),
        exec('get-synchronization-configuration', { fileSystemId: id }),
        exec('list-mount-targets', { fileSystemId: id }),
        exec('list-access-points', { fileSystemId: id }),
        exec('list-tags-for-resource', { resourceId: id }),
      ])
    setSystem(described.ok ? payloadOf(described) : null)
    setPolicy(policyAnswer.ok ? payloadOf(policyAnswer).policy || '' : '')
    setPolicyNotice(policyAnswer.ok ? '' : policyAnswer.error || '')
    setSyncConfig(syncAnswer.ok ? payloadOf(syncAnswer) : null)
    setMounts(mountAnswer.ok ? payloadOf(mountAnswer).mountTargets || [] : [])
    setPoints(pointAnswer.ok ? payloadOf(pointAnswer).accessPoints || [] : [])
    setTags(tagAnswer.ok ? payloadOf(tagAnswer).tags || [] : [])
    setLoading(false)
  }, [exec, id])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, message, after) => {
    setBusy(true)
    const answer = await exec(operation, params)
    if (answer.ok) {
      addFlash('success', message)
      if (after) await after()
    } else {
      addFlash('error', answer.error || 'The emulator refused the change.')
    }
    setBusy(false)
    return answer
  }

  const remove = async () => {
    const answer = await act('delete-file-system', { fileSystemId: id }, `File system ${id} deleted.`)
    if (answer.ok) navigate(`/s3/files?region=${region}`)
  }

  const createMount = async () => {
    const answer = await act(
      'create-mount-target',
      {
        fileSystemId: id,
        subnetId: form.subnetId?.trim(),
        securityGroups: form.securityGroups?.trim(),
      },
      'Mount target created.',
      load,
    )
    if (answer.ok) {
      setDialog('')
      setForm({})
    }
  }

  const updateMount = async () => {
    const answer = await act(
      'update-mount-target',
      {
        mountTargetId: selectedMount.mountTargetId,
        securityGroups: form.securityGroups?.trim(),
      },
      'Mount target updated.',
      load,
    )
    if (answer.ok) {
      setDialog('')
      setSelectedMount(null)
      setForm({})
    }
  }

  const removeMount = async (row) => {
    await act(
      'delete-mount-target',
      { mountTargetId: row.mountTargetId },
      `Mount target ${row.mountTargetId} deleted.`,
      load,
    )
  }

  const createPoint = async () => {
    const answer = await act(
      'create-access-point',
      { fileSystemId: id, name: form.name?.trim() },
      'Access point created.',
      load,
    )
    if (answer.ok) {
      setDialog('')
      setForm({})
    }
  }

  const removePoint = async (row) => {
    await act(
      'delete-access-point',
      { accessPointId: row.accessPointId },
      `Access point ${row.accessPointId} deleted.`,
      load,
    )
  }

  const showMount = async (row) => {
    const answer = await exec('get-mount-target', { mountTargetId: row.mountTargetId })
    setRowDetails({
      title: `Mount target ${row.mountTargetId}`,
      body: answer.ok ? payloadOf(answer) : row,
    })
    setDialog('details')
  }

  const showPoint = async (row) => {
    const answer = await exec('get-access-point', { accessPointId: row.accessPointId })
    setRowDetails({
      title: `Access point ${row.accessPointId}`,
      body: answer.ok ? payloadOf(answer) : row,
    })
    setDialog('details')
  }

  const savePolicy = async () => {
    if (form.policy?.trim()) {
      await act(
        'put-file-system-policy',
        { fileSystemId: id, policy: form.policy.trim() },
        'File system policy saved.',
        load,
      )
    } else {
      await act(
        'delete-file-system-policy',
        { fileSystemId: id },
        'File system policy deleted.',
        load,
      )
    }
    setDialog('')
  }

  const saveSync = async () => {
    const answer = await act(
      'put-synchronization-configuration',
      {
        fileSystemId: id,
        expirationDataRulesJson: form.expirationDataRulesJson || '[]',
        importDataRulesJson: form.importDataRulesJson || '[]',
      },
      'Synchronization configuration saved.',
      load,
    )
    if (answer.ok) setDialog('')
  }

  const tagResource = async () => {
    const answer = await act(
      'tag-resource',
      { resourceId: id, tags: tagRowsToText(tagRows) },
      'Tags saved.',
      load,
    )
    if (answer.ok) setDialog('')
  }

  const untag = async (key) => {
    await act(
      'untag-resource',
      { resourceId: id, tagKeys: key },
      `Tag ${key} removed.`,
      load,
    )
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'Amazon S3', href: '/s3/home' },
        { text: 'File Systems', href: '/s3/files' },
        { text: system?.name || id },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={<span className="mono">{system?.fileSystemArn || id}</span>}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh file system" onClick={load} />
                <Button loading={busy} onClick={remove}>Delete</Button>
              </SpaceBetween>
            }
          >
            {system?.name || id}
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
                id: 'overview',
                label: 'Overview',
                content: (
                  <SpaceBetween size="l">
                    <Container header={<Header variant="h2">File system details</Header>}>
                      {loading ? (
                        <Box color="text-body-secondary">Reading the file system…</Box>
                      ) : !system ? (
                        <Alert type="error" header="Could not read this file system">
                          It may have been deleted, or it belongs to another account.
                        </Alert>
                      ) : (
                        <ColumnLayout columns={3} variant="text-grid">
                          <Box><Box variant="awsui-key-label">File system ID</Box><span className="mono">{system.fileSystemId}</span></Box>
                          <Box><Box variant="awsui-key-label">Bucket</Box>{system.bucket}</Box>
                          <Box><Box variant="awsui-key-label">Status</Box>{system.status}</Box>
                          <Box><Box variant="awsui-key-label">Role ARN</Box><span className="mono">{system.roleArn}</span></Box>
                          <Box><Box variant="awsui-key-label">Prefix</Box>{system.prefix || '\u2014'}</Box>
                          <Box><Box variant="awsui-key-label">Created</Box>{stamp(system.creationTime)}</Box>
                          <Box><Box variant="awsui-key-label">KMS key</Box>{system.kmsKeyId || '\u2014'}</Box>
                          <Box><Box variant="awsui-key-label">Owner</Box>{system.ownerId}</Box>
                        </ColumnLayout>
                      )}
                    </Container>

                    <Container
                      header={
                        <Header
                          variant="h2"
                          actions={<Button onClick={() => setDialog('policy')}>Edit policy</Button>}
                        >
                          File system policy
                        </Header>
                      }
                    >
                      {policy ? (
                        <pre className="result-body">{policy}</pre>
                      ) : (
                        <Box color="text-body-secondary">{policyNotice || 'No policy is set.'}</Box>
                      )}
                    </Container>

                    <Container
                      header={
                        <Header
                          variant="h2"
                          actions={<Button onClick={() => setDialog('sync')}>Edit synchronization</Button>}
                        >
                          Synchronization configuration
                        </Header>
                      }
                    >
                      {syncConfig ? (
                        <pre className="result-body">{JSON.stringify(syncConfig, null, 2)}</pre>
                      ) : (
                        <Box color="text-body-secondary">No synchronization configuration is set.</Box>
                      )}
                    </Container>

                    <Container
                      header={<Header variant="h2" actions={<Button onClick={() => { setTagRows(tagRowsFromList(tags)); setDialog('tags') }}>Add tags</Button>}>Tags</Header>}
                    >
                      {tags.length ? (
                        <Table
                          items={tags}
                          trackBy={(row) => row.key}
                          columnDefinitions={[
                            { id: 'key', header: 'Key', cell: (row) => row.key },
                            { id: 'value', header: 'Value', cell: (row) => row.value },
                            {
                              id: 'actions',
                              header: '',
                              cell: (row) => (
                                <Button variant="inline-link" loading={busy} onClick={() => untag(row.key)}>
                                  Remove
                                </Button>
                              ),
                            },
                          ]}
                        />
                      ) : (
                        <Box color="text-body-secondary">No tags.</Box>
                      )}
                    </Container>
                  </SpaceBetween>
                ),
              },
              {
                id: 'mounts',
                label: 'Mount targets',
                content: (
                  <Container
                    header={
                      <Header
                        variant="h2"
                        counter={`(${mounts.length})`}
                        actions={
                          <Button
                            variant="primary"
                            onClick={() => {
                              setSelectedMount(null)
                              setForm({})
                              setDialog('mount')
                            }}
                          >
                            Create mount target
                          </Button>
                        }
                      >
                        Mount targets
                      </Header>
                    }
                  >
                    <Table
                      items={mounts}
                      loading={loading}
                      loadingText="Reading mount targets"
                      trackBy="mountTargetId"
                      columnDefinitions={[
                        { id: 'id', header: 'Mount target ID', cell: (row) => <span className="mono">{row.mountTargetId}</span> },
                        { id: 'subnet', header: 'Subnet ID', cell: (row) => <span className="mono">{row.subnetId}</span> },
                        { id: 'vpc', header: 'VPC ID', cell: (row) => row.vpcId },
                        { id: 'ip', header: 'IPv4 address', cell: (row) => row.ipv4Address },
                        { id: 'status', header: 'Status', cell: (row) => row.status },
                        {
                          id: 'actions',
                          header: '',
                          cell: (row) => (
                            <SpaceBetween direction="horizontal" size="xs">
                              <Button variant="inline-link" onClick={() => showMount(row)}>
                                Details
                              </Button>
                              <Button
                                variant="inline-link"
                                onClick={() => {
                                  setSelectedMount(row)
                                  setForm({ securityGroups: (row.securityGroups || []).join(', ') })
                                  setDialog('mount')
                                }}
                              >
                                Edit
                              </Button>
                              <Button variant="inline-link" loading={busy} onClick={() => removeMount(row)}>
                                Delete
                              </Button>
                            </SpaceBetween>
                          ),
                        },
                      ]}
                      empty={<Box textAlign="center">No mount targets.</Box>}
                    />
                  </Container>
                ),
              },
              {
                id: 'points',
                label: 'Access points',
                content: (
                  <Container
                    header={
                      <Header
                        variant="h2"
                        counter={`(${points.length})`}
                        actions={
                          <Button
                            variant="primary"
                            onClick={() => {
                              setSelectedPoint(null)
                              setForm({})
                              setDialog('point')
                            }}
                          >
                            Create access point
                          </Button>
                        }
                      >
                        Access points
                      </Header>
                    }
                  >
                    <Table
                      items={points}
                      loading={loading}
                      loadingText="Reading access points"
                      trackBy="accessPointId"
                      columnDefinitions={[
                        {
                          id: 'id',
                          header: 'Access point ID',
                          cell: (row) => (
                            <Link
                              href={`/s3/files/${encodeURIComponent(id)}/access-points/${encodeURIComponent(row.accessPointId)}?region=${region}`}
                              onFollow={(event) => {
                                event.preventDefault()
                                navigate(
                                  `/s3/files/${encodeURIComponent(id)}/access-points/${encodeURIComponent(row.accessPointId)}?region=${region}`,
                                )
                              }}
                            >
                              {row.accessPointId}
                            </Link>
                          ),
                        },
                        {
                          id: 'name',
                          header: 'Name',
                          cell: (row) =>
                            row.name ? (
                              <Link
                                href={`/s3/files/${encodeURIComponent(id)}/access-points/${encodeURIComponent(row.accessPointId)}?region=${region}`}
                                onFollow={(event) => {
                                  event.preventDefault()
                                  navigate(
                                    `/s3/files/${encodeURIComponent(id)}/access-points/${encodeURIComponent(row.accessPointId)}?region=${region}`,
                                  )
                                }}
                              >
                                {row.name}
                              </Link>
                            ) : (
                              '\u2014'
                            ),
                        },
                        { id: 'arn', header: 'Access point ARN', cell: (row) => <span className="mono">{row.accessPointArn}</span> },
                        { id: 'status', header: 'Status', cell: (row) => row.status },
                        {
                          id: 'actions',
                          header: '',
                          cell: (row) => (
                            <SpaceBetween direction="horizontal" size="xs">
                              <Button variant="inline-link" onClick={() => showPoint(row)}>
                                Details
                              </Button>
                              <Button variant="inline-link" loading={busy} onClick={() => removePoint(row)}>
                                Delete
                              </Button>
                            </SpaceBetween>
                          ),
                        },
                      ]}
                      empty={<Box textAlign="center">No access points.</Box>}
                    />
                  </Container>
                ),
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={dialog === 'mount'}
        onDismiss={() => setDialog('')}
        header={selectedMount ? 'Update mount target' : 'Create mount target'}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={selectedMount ? !form.securityGroups?.trim() : !form.subnetId?.trim()}
                onClick={selectedMount ? updateMount : createMount}
              >
                {selectedMount ? 'Update mount target' : 'Create mount target'}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {!selectedMount && (
            <ResourceSelect
              label="Subnet ID"
              value={form.subnetId || ''}
              onChange={(value) => setForm((current) => ({ ...current, subnetId: value }))}
              options={subnets}
              placeholder="Choose a subnet"
              constraintText="Required"
              empty="No subnets exist in this account and Region."
            />
          )}
          <ResourceMultiSelect
            label="Security groups"
            value={form.securityGroups || ''}
            onChange={(value) => setForm((current) => ({ ...current, securityGroups: value }))}
            options={groups}
            placeholder="Choose security groups"
            description="Choose the security groups that can reach the mount target."
            empty="No security groups exist in this account and Region."
          />
        </SpaceBetween>
      </Modal>

      <Modal
        visible={dialog === 'point'}
        onDismiss={() => setDialog('')}
        header="Create access point"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={createPoint}>Create access point</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Name">
          <Input value={form.name || ''} onChange={({ detail }) => setForm((current) => ({ ...current, name: detail.value }))} />
        </FormField>
      </Modal>

      <Modal
        visible={dialog === 'policy'}
        onDismiss={() => setDialog('')}
        header="File system policy"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={savePolicy}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <PolicyEditor
          value={form.policy ?? policy}
          onChange={(value) => setForm((current) => ({ ...current, policy: value }))}
          label="Policy (JSON)"
          description="Leave it empty and save to delete the policy."
          rows={12}
          mode="resource"
        />
      </Modal>

      <Modal
        visible={dialog === 'sync'}
        onDismiss={() => setDialog('')}
        header="Synchronization configuration"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={saveSync}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Expiration data rules (JSON)" constraintText="Required">
            <Textarea
              value={form.expirationDataRulesJson ?? JSON.stringify(syncConfig?.expirationDataRules || [], null, 2)}
              onChange={({ detail }) => setForm((current) => ({ ...current, expirationDataRulesJson: detail.value }))}
              rows={8}
            />
          </FormField>
          <FormField label="Import data rules (JSON)" constraintText="Required">
            <Textarea
              value={form.importDataRulesJson ?? JSON.stringify(syncConfig?.importDataRules || [], null, 2)}
              onChange={({ detail }) => setForm((current) => ({ ...current, importDataRulesJson: detail.value }))}
              rows={8}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={dialog === 'details'}
        onDismiss={() => setDialog('')}
        header={rowDetails?.title || 'Details'}
        size="large"
        footer={<Box float="right"><Button onClick={() => setDialog('')}>Close</Button></Box>}
      >
        <pre className="result-body">{JSON.stringify(rowDetails?.body || {}, null, 2)}</pre>
      </Modal>

{dialog === 'tags' && (
      <Modal
        visible={dialog === 'tags'}
        onDismiss={() => setDialog('')}
        header="Add tags"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!filledTagRows(tagRows).length} onClick={tagResource}>Add tags</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <KeyValueEditor items={tagRows} onChange={setTagRows} noun="Tag" />
      </Modal>
)}
    </Shell>
  )
}

export function S3FileAccessPointDetail() {
  const { id = '', accessPointId = '' } = useParams()
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [point, setPoint] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!account) return undefined
    let live = true
    setLoading(true)
    api
      .exec(
        {
          account,
          region,
          service: 's3files',
          operation: 'get-access-point',
          params: { accessPointId },
        },
        { keepErrors: true },
      )
      .then((answer) => {
        if (!live) return
        if (answer.ok) {
          setPoint(payloadOf(answer))
          setError('')
        } else {
          setPoint(null)
          setError(answer.error || 'The emulator could not read this access point.')
        }
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [account, region, accessPointId])

  return (
    <Shell
      breadcrumbs={[
        { text: 'Amazon S3', href: '/s3/home' },
        { text: 'File Systems', href: `/s3/files?region=${region}` },
        { text: id, href: `/s3/files/${encodeURIComponent(id)}?region=${region}` },
        { text: point?.name || accessPointId },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={<span className="mono">{point?.accessPointArn || accessPointId}</span>}
            actions={
              <Button onClick={() => navigate(`/s3/files/${encodeURIComponent(id)}?region=${region}`)}>
                Back to file system
              </Button>
            }
          >
            {point?.name || accessPointId}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert type="error" header="Could not read this access point">
              {error}
            </Alert>
          )}
          {loading ? (
            <Container>Reading the access point…</Container>
          ) : (
            point && (
              <Container header={<Header variant="h2">Access point details</Header>}>
                <ColumnLayout columns={3} variant="text-grid">
                  <Box><Box variant="awsui-key-label">Access point ID</Box><span className="mono">{point.accessPointId || accessPointId}</span></Box>
                  <Box><Box variant="awsui-key-label">File system</Box><span className="mono">{point.fileSystemId || id}</span></Box>
                  <Box><Box variant="awsui-key-label">Status</Box>{point.status || '\u2014'}</Box>
                  <Box><Box variant="awsui-key-label">Name</Box>{point.name || '\u2014'}</Box>
                  <Box><Box variant="awsui-key-label">ARN</Box><span className="mono">{point.accessPointArn || '\u2014'}</span></Box>
                  <Box><Box variant="awsui-key-label">Created</Box>{stamp(point.creationTime)}</Box>
                </ColumnLayout>
              </Container>
            )
          )}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
