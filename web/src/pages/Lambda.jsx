// AWS Lambda: the function list, the layer catalogue and one layer's versions.
import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import FileUpload from '@cloudscape-design/components/file-upload'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import CloudscapeModal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import { copyText } from '../clipboard'
import ConsoleTable from '../components/ConsoleTable'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import {
  bytes,
  codePath,
  megabytes,
  missing,
  payloadOf,
  policyCondition,
  policyStatements,
  policyValue,
  readBase64,
  reply,
  run,
  stamp,
  useFlash,
} from './lambdaShared'

// A closed Cloudscape modal stays in the DOM; this wrapper unmounts it instead.
function Modal({ visible, children, ...props }) {
  if (!visible) return null
  return (
    <CloudscapeModal visible {...props}>
      {children}
    </CloudscapeModal>
  )
}

function stateOf(value) {
  if (!value || value === 'Active') return <StatusIndicator type="success">Active</StatusIndicator>
  return <StatusIndicator type="in-progress">{value}</StatusIndicator>
}

export function LambdaFunctions() {
  const navigate = useNavigate()
  const location = useLocation()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [confirmName, setConfirmName] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [listed, accountSettings] = await Promise.all([
        run({ account, region, service: 'lambda', operation: 'list-functions', params: {} }),
        run({
          account,
          region,
          service: 'lambda',
          operation: 'get-account-settings',
          params: {},
        }),
      ])
      setRows(payloadOf(listed).Functions || [])
      setSettings(accountSettings.ok ? payloadOf(accountSettings) : null)
      setError(reply(listed, 'read functions') || '')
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

  useEffect(() => {
    const deleted = location.state?.deleted
    if (!deleted) return
    addFlash('success', `Function ${deleted} deleted.`)
    navigate(`/lambda/home?region=${region}`, { replace: true, state: null })
  }, [location.state, navigate, addFlash, region])

  const copyArn = async () => {
    const row = selected[0]
    if (!row) return
    const arn = row.FunctionArn || `arn:aws:lambda:${region}:${account}:function:${row.FunctionName}`
    try {
      await copyText(arn)
      addFlash('success', 'Function ARN copied.')
    } catch (err) {
      addFlash('error', `Could not copy the ARN: ${err.message}`)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'delete-function',
        params: { FunctionName: deleting.FunctionName },
      })
      const problem = reply(answer, `delete ${deleting.FunctionName}`)
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', `Function ${deleting.FunctionName} deleted.`)
      setDeleting(null)
      setConfirmName('')
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const openFunction = (name, tab) =>
    navigate(
      `/lambda/functions/${encodeURIComponent(name)}?region=${region}${tab ? `&tab=${tab}` : ''}`,
    )

  const usage = settings?.AccountUsage || {}
  const limit = settings?.AccountLimit || {}

  return (
    <Shell breadcrumbs={[{ text: 'Lambda' }, { text: 'Functions' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Functions in this account and region. Open one for its code, tests, monitor, configuration, aliases and versions."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <ButtonDropdown
                  disabled={selected.length !== 1}
                  items={[
                    { id: 'view', text: 'View details' },
                    { id: 'test', text: 'Test' },
                    { id: 'copy', text: 'Copy ARN' },
                    { id: 'delete', text: 'Delete function' },
                  ]}
                  onItemClick={({ detail }) => {
                    if (detail.id === 'view') {
                      openFunction(selected[0].FunctionName)
                      return
                    }
                    if (detail.id === 'test') {
                      openFunction(selected[0].FunctionName, 'test')
                      return
                    }
                    if (detail.id === 'copy') {
                      copyArn()
                      return
                    }
                    if (detail.id !== 'delete') return
                    setConfirmName('')
                    setDeleting(selected[0])
                  }}
                >
                  Actions
                </ButtonDropdown>
                <Button onClick={() => navigate(`/lambda/layers?region=${region}`)}>Layers</Button>
              </SpaceBetween>
            }
          >
            Functions
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read this service">
              {error}
            </Alert>
          )}
          <Container
            header={
              <Header
                variant="h2"
                description="Account-level quotas and the functions that consume them."
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="refresh" ariaLabel="Refresh resources" onClick={load} />
                    <Button variant="primary" onClick={() => navigate(`/lambda/create?region=${region}`)}>
                      Create function
                    </Button>
                  </SpaceBetween>
                }
              >
                {`Resources for ${region}`}
              </Header>
            }
          >
            <ColumnLayout columns={4} variant="text-grid">
              <Box>
                <Box variant="awsui-key-label">Lambda functions</Box>
                <Box variant="h2">{usage.FunctionCount ?? rows.length}</Box>
              </Box>
              <Box>
                <Box variant="awsui-key-label">Code storage</Box>
                <Box variant="h2">{bytes(usage.TotalCodeSize)}</Box>
              </Box>
              <Box>
                <Box variant="awsui-key-label">Full account concurrency</Box>
                <Box variant="h2">{limit.ConcurrentExecutions ?? '\u2014'}</Box>
              </Box>
              <Box>
                <Box variant="awsui-key-label">Unreserved account concurrency</Box>
                <Box variant="h2">{limit.UnreservedConcurrentExecutions ?? '\u2014'}</Box>
              </Box>
            </ColumnLayout>
          </Container>
          <ConsoleTable
            tableId="lambda-functions"
            items={rows}
            paginated
            itemNoun="functions"
            preferencesTitle="Function preferences"
            filterPlaceholder="Search by attributes or search by keyword"
            loading={loading}
            loadingText="Reading functions"
            trackBy={(item) => item.FunctionName}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Function name',
                cell: (item) => (
                  <Button variant="inline-link" onClick={() => openFunction(item.FunctionName)}>
                    {item.FunctionName}
                  </Button>
                ),
                sortingField: 'FunctionName',
              },
              {
                id: 'description',
                header: 'Description',
                cell: (item) => item.Description || '\u2014',
                sortingField: 'Description',
              },
              {
                id: 'package',
                header: 'Package type',
                cell: (item) => item.PackageType || 'Zip',
                sortingField: 'PackageType',
                width: 130,
              },
              {
                id: 'runtime',
                header: 'Runtime',
                cell: (item) => item.Runtime || '\u2014',
                sortingField: 'Runtime',
                width: 150,
              },
              {
                id: 'type',
                header: 'Type',
                cell: () => 'Standard',
                width: 110,
              },
              {
                id: 'modified',
                header: 'Last modified',
                cell: (item) => stamp(item.LastModified),
                sortingField: 'LastModified',
                width: 200,
              },
              {
                id: 'state',
                header: 'State',
                cell: (item) => stateOf(item.State || 'Active'),
                sortingField: 'State',
                width: 120,
              },
            ]}
            header={<Header counter={`(${rows.length})`}>Functions</Header>}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">
                    No functions in this account. Create one to get started.
                  </Box>
                  <Button variant="primary" onClick={() => navigate(`/lambda/create?region=${region}`)}>
                    Create function
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
          <Modal
            visible={Boolean(deleting)}
            onDismiss={() => setDeleting(null)}
            header={`Delete ${deleting?.FunctionName || 'function'}?`}
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setDeleting(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={confirmName !== deleting?.FunctionName}
                    onClick={remove}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <Box>
                Deleting a function cannot be undone. Type <code>{deleting?.FunctionName}</code> to
                confirm.
              </Box>
              <FormField label="Function name">
                <Input
                  value={confirmName}
                  onChange={({ detail }) => setConfirmName(detail.value)}
                  placeholder={deleting?.FunctionName || ''}
                />
              </FormField>
            </SpaceBetween>
          </Modal>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function LambdaLayers() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [arn, setArn] = useState('')
  const [found, setFound] = useState(null)
  const [finding, setFinding] = useState(false)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'list-layers',
        params: {},
      })
      setRows(payloadOf(answer).Layers || [])
      setError(reply(answer, 'read layers') || '')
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

  const copyLayerArn = async (layer) => {
    const value =
      layer.LatestMatchingVersion?.LayerVersionArn ||
      `arn:aws:lambda:${region}:${account}:layer:${layer.LayerName}`
    try {
      await copyText(value)
      addFlash('success', 'Layer ARN copied.')
    } catch (err) {
      addFlash('error', `Could not copy the ARN: ${err.message}`)
    }
  }

  const publish = async (values) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'publish-layer-version',
        params: values,
      })
      const problem = reply(answer, 'publish the layer')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', `Layer ${values.LayerName} published.`)
      setPublishing(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const find = async () => {
    if (!arn.trim()) return
    setFinding(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'get-layer-version-by-arn',
        params: { Arn: arn.trim() },
      })
      if (!answer.ok) {
        setFound(null)
        addFlash('error', reply(answer, 'find that layer version'))
        return
      }
      setFound(payloadOf(answer))
    } finally {
      setFinding(false)
    }
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'Lambda', href: `/lambda/home?region=${region}` },
        { text: 'Layers' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Layers in this account and region, with publish and ARN lookup."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={() => setPublishing(true)}>
                  Publish layer version
                </Button>
              </SpaceBetween>
            }
          >
            Layers
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read layers">
              {error}
            </Alert>
          )}
          <Container
            header={
              <Header variant="h2" description="Read one layer version by its ARN.">
                Find a layer version by ARN
              </Header>
            }
          >
            <SpaceBetween size="m">
              <SpaceBetween direction="horizontal" size="s">
                <FormField label="Layer version ARN">
                  <Input
                    value={arn}
                    placeholder={`arn:aws:lambda:${region}:${account}:layer:name:1`}
                    onChange={({ detail }) => setArn(detail.value)}
                  />
                </FormField>
                <Button loading={finding} onClick={find}>
                  Find layer version
                </Button>
              </SpaceBetween>
              {found && (
                <Box>
                  <SpaceBetween size="xs">
                    <Box>
                      <Box variant="awsui-key-label">Layer version ARN</Box>
                      <span className="mono">{found.LayerVersionArn}</span>
                    </Box>
                    <Box>
                      <Box variant="awsui-key-label">Description</Box>
                      {found.Description || '\u2014'}
                    </Box>
                    <Button
                      variant="inline-link"
                      onClick={() =>
                        navigate(
                          `/lambda/layers/${encodeURIComponent(found.LayerArn?.split(':layer:')[1] || '')}/versions/${found.Version}?region=${region}`,
                        )
                      }
                    >
                      Open layer version {found.Version}
                    </Button>
                  </SpaceBetween>
                </Box>
              )}
            </SpaceBetween>
          </Container>
          <Table
            items={rows}
            loading={loading}
            trackBy={(item) => item.LayerName}
            header={<Header counter={`(${rows.length})`}>Layers</Header>}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Layer name',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/lambda/layers/${encodeURIComponent(item.LayerName)}?region=${region}`,
                      )
                    }
                  >
                    {item.LayerName}
                  </Button>
                ),
              },
              {
                id: 'version',
                header: 'Latest version',
                cell: (item) => item.LatestMatchingVersion?.Version ?? '\u2014',
                width: 140,
              },
              {
                id: 'runtimes',
                header: 'Compatible runtimes',
                cell: (item) =>
                  (item.LatestMatchingVersion?.CompatibleRuntimes || []).join(', ') || '\u2014',
              },
              {
                id: 'actions',
                header: '',
                width: 110,
                cell: (item) => (
                  <Button variant="inline-link" onClick={() => copyLayerArn(item)}>
                    Copy ARN
                  </Button>
                ),
              },
            ]}
            empty={<Box textAlign="center">No layers in this account.</Box>}
          />
        </SpaceBetween>
      </ContentLayout>
      <PublishLayerModal
        visible={publishing}
        busy={busy}
        onClose={() => setPublishing(false)}
        onPublish={publish}
      />
    </Shell>
  )
}

export function LambdaLayer() {
  const { name, version: routeVersion } = useParams()
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [versions, setVersions] = useState([])
  const [selectedVersion, setSelectedVersion] = useState(routeVersion || '')
  const [detail, setDetail] = useState(null)
  const [policy, setPolicy] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [removeTarget, setRemoveTarget] = useState(null)

  const loadVersions = useCallback(async () => {
    if (!account || !name) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'list-layer-versions',
        params: { LayerName: name },
      })
      const listed = payloadOf(answer).LayerVersions || []
      setVersions(listed)
      setError(reply(answer, 'read layer versions') || '')
      if (!selectedVersion && listed.length) {
        setSelectedVersion(String(listed[0].Version))
      }
    } catch (err) {
      setError(err.message)
      setVersions([])
    } finally {
      setLoading(false)
    }
  }, [account, region, name, selectedVersion])

  useEffect(() => {
    if (routeVersion) setSelectedVersion(routeVersion)
  }, [routeVersion])

  useEffect(() => {
    loadVersions()
  }, [loadVersions])

  const loadDetail = useCallback(async () => {
    if (!account || !name || !selectedVersion) return
    const [detailAnswer, policyAnswer] = await Promise.all([
      run({
        account,
        region,
        service: 'lambda',
        operation: 'get-layer-version',
        params: { LayerName: name, VersionNumber: selectedVersion },
      }),
      run({
        account,
        region,
        service: 'lambda',
        operation: 'get-layer-version-policy',
        params: { LayerName: name, VersionNumber: selectedVersion },
      }),
    ])
    if (!detailAnswer.ok) {
      setDetail(null)
      setError(reply(detailAnswer, 'read the layer version') || '')
      return
    }
    setDetail(payloadOf(detailAnswer))
    setPolicy(missing(policyAnswer) ? null : payloadOf(policyAnswer))
  }, [account, region, name, selectedVersion])

  useEffect(() => {
    loadDetail()
  }, [loadDetail])

  const reload = async () => {
    await loadVersions()
    await loadDetail()
  }

  const publish = async (values) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'publish-layer-version',
        params: values,
      })
      const problem = reply(answer, 'publish the layer')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', `Layer ${values.LayerName} published.`)
      setPublishing(false)
      await loadVersions()
    } finally {
      setBusy(false)
    }
  }

  const addPermission = async (values) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'add-layer-version-permission',
        params: { LayerName: name, VersionNumber: selectedVersion, ...values },
      })
      const problem = reply(answer, 'add the permission')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', 'Layer permission added.')
      setModal('')
      await loadDetail()
    } finally {
      setBusy(false)
    }
  }

  const removePermission = async (sid) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'remove-layer-version-permission',
        params: { LayerName: name, VersionNumber: selectedVersion, StatementId: sid },
      })
      const problem = reply(answer, 'remove the permission')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', `Permission ${sid} removed.`)
      setRemoveTarget(null)
      await loadDetail()
    } finally {
      setBusy(false)
    }
  }

  const removeVersion = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'delete-layer-version',
        params: { LayerName: name, VersionNumber: selectedVersion },
      })
      const problem = reply(answer, 'delete the layer version')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', `Layer version ${selectedVersion} deleted.`)
      setModal('')
      navigate(`/lambda/layers?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  const statements = policyStatements(policy?.Policy)
  const arn =
    detail?.LayerVersionArn ||
    `arn:aws:lambda:${region}:${account}:layer:${name}:${selectedVersion || ''}`

  return (
    <Shell
      breadcrumbs={[
        { text: 'Lambda', href: `/lambda/home?region=${region}` },
        { text: 'Layers', href: `/lambda/layers?region=${region}` },
        { text: name },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="A layer's versions, permissions and the selected version's details."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} />
                <Button
                  onClick={() => {
                    copyText(arn)
                      .then(() => addFlash('success', 'Layer ARN copied.'))
                      .catch((err) => addFlash('error', `Could not copy the ARN: ${err.message}`))
                  }}
                >
                  Copy ARN
                </Button>
                <Button variant="primary" onClick={() => setPublishing(true)}>
                  Publish layer version
                </Button>
              </SpaceBetween>
            }
          >
            {name}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read this layer">
              {error}
            </Alert>
          )}
          <Table
            items={versions}
            loading={loading}
            trackBy={(item) => item.Version}
            header={<Header counter={`(${versions.length})`}>Layer versions</Header>}
            columnDefinitions={[
              {
                id: 'version',
                header: 'Version',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() => setSelectedVersion(String(item.Version))}
                  >
                    {item.Version}
                  </Button>
                ),
                width: 100,
              },
              {
                id: 'description',
                header: 'Description',
                cell: (item) => item.Description || '\u2014',
              },
              {
                id: 'runtimes',
                header: 'Compatible runtimes',
                cell: (item) => (item.CompatibleRuntimes || []).join(', ') || '\u2014',
              },
              {
                id: 'created',
                header: 'Created',
                cell: (item) => stamp(item.CreatedDate),
                width: 190,
              },
              {
                id: 'selected',
                header: '',
                width: 90,
                cell: (item) => (String(item.Version) === String(selectedVersion) ? 'Selected' : ''),
              },
            ]}
            empty={<Box textAlign="center">No versions published for this layer.</Box>}
          />
          {detail && (
            <Container
              header={
                <Header
                  variant="h2"
                  actions={
                    <SpaceBetween direction="horizontal" size="xs">
                      <Button onClick={() => setModal('permission')}>Add permission</Button>
                      <Button onClick={() => setModal('delete-version')}>Delete version</Button>
                    </SpaceBetween>
                  }
                >
                  {`Layer version ${detail.Version}`}
                </Header>
              }
            >
              <ColumnLayout columns={3} variant="text-grid">
                <Box>
                  <Box variant="awsui-key-label">Layer version ARN</Box>
                  <span className="mono">{detail.LayerVersionArn}</span>
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Description</Box>
                  {detail.Description || '\u2014'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Created date</Box>
                  {stamp(detail.CreatedDate)}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Compatible runtimes</Box>
                  {(detail.CompatibleRuntimes || []).join(', ') || '\u2014'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Compatible architectures</Box>
                  {(detail.CompatibleArchitectures || []).join(', ') || '\u2014'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">License info</Box>
                  {detail.LicenseInfo || '\u2014'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Package size</Box>
                  {bytes(detail.Content?.CodeSize)}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">SHA256 hash</Box>
                  <span className="mono">{detail.Content?.CodeSha256 || '\u2014'}</span>
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Code location</Box>
                  <span className="mono">{codePath(detail.Content?.Location) || '\u2014'}</span>
                </Box>
              </ColumnLayout>
            </Container>
          )}
          <Container header={<Header variant="h2" counter={`(${statements.length})`}>Permissions</Header>}>
            {statements.length ? (
              <Table
                items={statements.map((statement, index) => ({
                  ...statement,
                  rowKey: `${statement.Sid || 'statement'}-${index}`,
                }))}
                trackBy={(item) => item.rowKey}
                columnDefinitions={[
                  { id: 'sid', header: 'Statement ID', cell: (item) => item.Sid || '\u2014' },
                  { id: 'principal', header: 'Principal', cell: (item) => policyValue(item.Principal) },
                  { id: 'action', header: 'Action', cell: (item) => policyValue(item.Action) },
                  { id: 'resource', header: 'Resource', cell: (item) => policyValue(item.Resource) },
                  { id: 'condition', header: 'Condition', cell: (item) => policyCondition(item.Condition) },
                  {
                    id: 'remove',
                    header: '',
                    width: 100,
                    cell: (item) => (
                      <Button variant="inline-link" onClick={() => setRemoveTarget(item.Sid)}>
                        Remove
                      </Button>
                    ),
                  },
                ]}
                empty={<Box textAlign="center">No permissions on this layer version.</Box>}
              />
            ) : (
              <Box color="text-body-secondary">
                No policy is attached to this layer version.
              </Box>
            )}
          </Container>
        </SpaceBetween>
      </ContentLayout>
      <LayerPermissionModal
        visible={modal === 'permission'}
        busy={busy}
        onClose={() => setModal('')}
        onSave={addPermission}
      />
      <Modal
        visible={Boolean(removeTarget)}
        onDismiss={() => setRemoveTarget(null)}
        header={`Remove permission ${removeTarget || ''}?`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setRemoveTarget(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={() => removePermission(removeTarget)}>
                Remove
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        Removing a layer permission stops other accounts from reading this version.
      </Modal>
      <Modal
        visible={modal === 'delete-version'}
        onDismiss={() => setModal('')}
        header={`Delete layer version ${selectedVersion}?`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={removeVersion}>
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        Deleting a layer version cannot be undone.
      </Modal>
      <PublishLayerModal
        visible={publishing}
        busy={busy}
        initialName={name}
        onClose={() => setPublishing(false)}
        onPublish={publish}
      />
    </Shell>
  )
}

function LayerPermissionModal({ visible, busy, onClose, onSave }) {
  const [statement, setStatement] = useState('')
  const [principal, setPrincipal] = useState('*')
  const [action, setAction] = useState('lambda:GetLayerVersion')
  const [org, setOrg] = useState('')
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Add a layer permission"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!statement.trim() || !principal.trim()}
              onClick={() =>
                onSave({
                  StatementId: statement.trim(),
                  Principal: principal.trim(),
                  Action: action.trim(),
                  OrganizationId: org.trim(),
                })
              }
            >
              Add
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Statement ID">
          <Input value={statement} onChange={({ detail }) => setStatement(detail.value)} />
        </FormField>
        <FormField label="Principal" description="An account id, an IAM ARN or *.">
          <Input value={principal} onChange={({ detail }) => setPrincipal(detail.value)} />
        </FormField>
        <FormField label="Action">
          <Input value={action} onChange={({ detail }) => setAction(detail.value)} />
        </FormField>
        <FormField label="Organization ID">
          <Input value={org} onChange={({ detail }) => setOrg(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

export function PublishLayerModal({ visible, busy, initialName = '', onClose, onPublish }) {
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState('')
  const [runtimes, setRuntimes] = useState('')
  const [architectures, setArchitectures] = useState('')
  const [license, setLicense] = useState('')
  const [files, setFiles] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (visible) setName(initialName || '')
  }, [visible, initialName])

  const submit = async () => {
    const chosen = files[0]
    if (!name.trim() || !chosen) return
    setError('')
    try {
      const zip = await readBase64(chosen)
      await onPublish({
        LayerName: name.trim(),
        ZipFile: zip,
        Description: description.trim(),
        CompatibleRuntimes: runtimes.trim(),
        CompatibleArchitectures: architectures.trim(),
        LicenseInfo: license.trim(),
      })
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Publish a layer version"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!name.trim() || !files.length}
              onClick={submit}
            >
              Publish
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {error && <Alert type="error">{error}</Alert>}
        <FormField label="Layer name" constraintText="Required">
          <Input
            value={name}
            disabled={Boolean(initialName)}
            onChange={({ detail }) => setName(detail.value)}
          />
        </FormField>
        <FormField label="Description">
          <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
        </FormField>
        <FormField
          label="Compatible runtimes"
          description="Comma-separated, for example python3.12, nodejs20.x"
        >
          <Input value={runtimes} onChange={({ detail }) => setRuntimes(detail.value)} />
        </FormField>
        <FormField label="Compatible architectures" description="Comma-separated, for example x86_64, arm64">
          <Input
            value={architectures}
            onChange={({ detail }) => setArchitectures(detail.value)}
          />
        </FormField>
        <FormField label="License info">
          <Input value={license} onChange={({ detail }) => setLicense(detail.value)} />
        </FormField>
        <FileUpload
          value={files}
          onChange={({ detail }) => setFiles(detail.value)}
          accept=".zip,application/zip"
          showFileSize
          constraintText="One zip archive, sent as base64 to PublishLayerVersion."
          i18nStrings={{
            uploadButtonText: () => 'Choose zip file',
            dropzoneText: () => 'Drop a zip file here, or choose one',
            removeFileAriaLabel: (index) => `Remove file ${index + 1}`,
            limitShowFewer: 'Show fewer files',
            limitShowMore: 'Show more files',
            errorIconAriaLabel: 'Error',
            warningIconAriaLabel: 'Warning',
          }}
        />
      </SpaceBetween>
    </Modal>
  )
}
