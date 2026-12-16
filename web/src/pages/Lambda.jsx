// AWS Lambda: the function list, a function's own tabs, and the layer catalogue.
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
import Modal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import { copyText } from '../clipboard'
import ConsoleTable from '../components/ConsoleTable'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

// A refusal from the emulator is a result on these pages: read `ok` rather than catching the status.
const run = (payload) => api.exec(payload, { keepErrors: true })

function policyStatements(text) {
  if (!text) return []
  try {
    const parsed = typeof text === 'string' ? JSON.parse(text) : text
    if (Array.isArray(parsed?.Statement)) return parsed.Statement
    return parsed?.Statement ? [parsed.Statement] : []
  } catch {
    return []
  }
}

function policyValue(value) {
  if (value === undefined || value === null) return '\u2014'
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return Object.entries(value)
    .map(([key, entry]) => `${key}: ${policyValue(entry)}`)
    .join('; ')
}

function policyCondition(condition) {
  if (!condition || typeof condition !== 'object') return '\u2014'
  const parts = []
  for (const [operator, entries] of Object.entries(condition)) {
    if (!entries || typeof entries !== 'object') {
      parts.push(`${operator}: ${policyValue(entries)}`)
      continue
    }
    for (const [key, value] of Object.entries(entries)) {
      parts.push(`${operator} ${key}: ${policyValue(value)}`)
    }
  }
  return parts.join('; ') || '\u2014'
}

function codePath(location) {
  if (!location) return ''
  try {
    return new URL(location).pathname
  } catch {
    return location
  }
}

function payloadOf(answer) {
  try {
    return JSON.parse(answer.body || '{}')
  } catch {
    return {}
  }
}

function missing(answer) {
  const kind = payloadOf(answer).__type || ''
  return !answer.ok && /NotFound|does not exist/i.test(kind || answer.error || '')
}

function reply(answer, what) {
  if (answer.ok) return null
  return `Could not ${what}: ${answer.error || `HTTP ${answer.status}`}.`
}

function stamp(value) {
  if (!value) return '\u2014'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return String(value)
  return `${parsed.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

function megabytes(value) {
  return value === undefined || value === null ? '\u2014' : `${value} MB`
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
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'list-functions',
        params: {},
      })
      setRows(payloadOf(answer).Functions || [])
      setError(reply(answer, 'read functions') || '')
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

  return (
    <Shell breadcrumbs={[{ text: 'Lambda' }, { text: 'Functions' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Functions in this account and the region the console is reading. A deployment creates a function; the console inspects, invokes and manages what surrounds it."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <ButtonDropdown
                  disabled={selected.length !== 1}
                  items={[
                    { id: 'copy', text: 'Copy ARN' },
                    { id: 'delete', text: 'Delete function' },
                  ]}
                  onItemClick={({ detail }) => {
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
                <Button onClick={() => navigate('/lambda/layers')}>Layers</Button>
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
          <ConsoleTable
            tableId="lambda-functions"
            items={rows}
            paginated
            itemNoun="functions"
            preferencesTitle="Function preferences"
            filterPlaceholder="Find a function by name"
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
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(
                        `/lambda/functions/${encodeURIComponent(item.FunctionName)}?region=${region}`,
                      )
                    }
                  >
                    {item.FunctionName}
                  </Button>
                ),
                sortingField: 'FunctionName',
              },
              {
                id: 'runtime',
                header: 'Runtime',
                cell: (item) => item.Runtime || '\u2014',
                sortingField: 'Runtime',
                width: 160,
              },
              {
                id: 'memory',
                header: 'Memory',
                cell: (item) => megabytes(item.MemorySize),
                sortingValue: (item) => item.MemorySize,
                width: 110,
              },
              {
                id: 'timeout',
                header: 'Timeout',
                cell: (item) => (item.Timeout === undefined ? '\u2014' : `${item.Timeout} s`),
                sortingValue: (item) => item.Timeout,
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
                    No functions in this account. A deployment creates one.
                  </Box>
                  <Button iconName="refresh" onClick={load}>
                    Refresh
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

export function LambdaFunction() {
  const { name } = useParams()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [configured, setConfigured] = useState({})
  const [tags, setTags] = useState({})
  const [versions, setVersions] = useState([])
  const [aliases, setAliases] = useState([])
  const [triggers, setTriggers] = useState([])
  const [url, setUrl] = useState(null)
  const [policy, setPolicy] = useState(null)
  const [concurrency, setConcurrency] = useState(null)
  const [codeSigning, setCodeSigning] = useState(null)
  const [codeInfo, setCodeInfo] = useState({})
  const [busy, setBusy] = useState(false)
  const [payload, setPayload] = useState('{"value": "from the console"}')
  const [invoked, setInvoked] = useState(null)
  const [modal, setModal] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const navigate = useNavigate()

  const call = useCallback(
    (operation, params = {}) =>
      run({ account, region, service: 'lambda', operation, params: { FunctionName: name, ...params } }),
    [account, region, name],
  )

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [config, versionList, aliasList, esms] = await Promise.all([
        call('get-configuration'),
        call('list-versions'),
        call('list-aliases'),
        call('list-event-source-mappings'),
      ])
      if (!config.ok) {
        setError(reply(config, 'read the function') || '')
        setConfigured({})
        return
      }
      const functionArn = payloadOf(config).FunctionArn || ''
      const [tagged, urlConfig, policyAnswer, reserved, signing, detail] = await Promise.all([
        functionArn
          ? run({
              account,
              region,
              service: 'lambda',
              operation: 'list-tags',
              params: { Resource: functionArn },
            })
          : Promise.resolve({ ok: false, body: '{}' }),
        run({
          account,
          region,
          service: 'lambda',
          operation: 'get-function-url',
          params: { FunctionName: name },
        }),
        run({
          account,
          region,
          service: 'lambda',
          operation: 'get-policy',
          params: { FunctionName: name },
        }),
        run({
          account,
          region,
          service: 'lambda',
          operation: 'get-concurrency',
          params: { FunctionName: name },
        }),
        call('get-code-signing-config'),
        call('get-function'),
      ])
      setConfigured(payloadOf(config))
      setTags(missing(tagged) ? {} : payloadOf(tagged).Tags || {})
      setVersions(missing(versionList) ? [] : payloadOf(versionList).Versions || [])
      setAliases(missing(aliasList) ? [] : payloadOf(aliasList).Aliases || [])
      setTriggers(missing(esms) ? [] : payloadOf(esms).EventSourceMappings || [])
      setUrl(missing(urlConfig) ? null : payloadOf(urlConfig))
      setPolicy(missing(policyAnswer) ? null : payloadOf(policyAnswer))
      setConcurrency(
        missing(reserved) ? null : payloadOf(reserved).ReservedConcurrentExecutions ?? null,
      )
      setCodeSigning(missing(signing) ? null : payloadOf(signing))
      setCodeInfo(missing(detail) ? {} : payloadOf(detail).Code || {})
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, name, call])

  useEffect(() => {
    load()
  }, [load])

  const change = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await call(operation, params)
      const problem = reply(answer, done)
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', `${done.charAt(0).toUpperCase()}${done.slice(1)}.`)
      setModal('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await call('delete-function')
      const problem = reply(answer, 'delete the function')
      if (problem) {
        addFlash('error', problem)
        return
      }
      navigate(`/lambda/home?region=${region}`, { state: { deleted: name } })
    } finally {
      setBusy(false)
    }
  }

  const copyFunctionArn = async () => {
    const value =
      config.FunctionArn || `arn:aws:lambda:${region}:${account}:function:${name}`
    try {
      await copyText(value)
      addFlash('success', 'Function ARN copied.')
    } catch (err) {
      addFlash('error', `Could not copy the ARN: ${err.message}`)
    }
  }

  const invoke = async () => {
    setBusy(true)
    try {
      const answer = await call('invoke-function', { Payload: payload })
      setInvoked(answer)
      if (!answer.ok) addFlash('error', reply(answer, 'invoke the function'))
    } finally {
      setBusy(false)
    }
  }

  const config = configured
  const arn = config.FunctionArn || ''

  return (
    <Shell
      breadcrumbs={[
        { text: 'Lambda', href: `/lambda/home?region=${region}` },
        { text: 'Functions', href: `/lambda/home?region=${region}` },
        { text: name },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={config.Description || 'A Lambda function, its versions, aliases and triggers.'}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button onClick={copyFunctionArn}>Copy ARN</Button>
                <ButtonDropdown
                  items={[{ id: 'delete', text: 'Delete function' }]}
                  onItemClick={({ detail }) => {
                    if (detail.id !== 'delete') return
                    setConfirmName('')
                    setModal('delete')
                  }}
                >
                  Actions
                </ButtonDropdown>
                <Button onClick={() => setModal('invoke')}>Test</Button>
                <Button
                  variant="primary"
                  onClick={() => setModal('version')}
                >
                  Publish version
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
            <Alert type="error" header="Could not read this function">
              {error}
            </Alert>
          )}
          <Tabs
            tabs={[
              {
                id: 'configuration',
                label: 'Configuration',
                content: (
                  <ConfigurationTab
                    config={config}
                    codeSigning={codeSigning}
                    code={codeInfo}
                    concurrency={concurrency}
                    url={url}
                    policy={policy}
                    busy={busy}
                    onConcurrency={() => setModal('concurrency')}
                    onRemoveConcurrency={() => change('delete-concurrency', {}, 'removed the concurrency reservation')}
                    onUrl={() => setModal('url')}
                    onDeleteUrl={() => change('delete-function-url', {}, 'deleted the function URL')}
                    onPermission={() => setModal('permission')}
                    onRemovePermission={() => setModal('remove-permission')}
                  />
                ),
              },
              {
                id: 'versions',
                label: 'Versions',
                content: (
                  <VersionsTab versions={versions} onPublish={() => setModal('version')} />
                ),
              },
              {
                id: 'aliases',
                label: 'Aliases',
                content: (
                  <AliasesTab
                    aliases={aliases}
                    versions={versions}
                    busy={busy}
                    onCreate={() => setModal('alias')}
                    onUpdate={(alias) => setModal(`alias:${alias.Name}`)}
                    onDelete={(alias) =>
                      change('delete-alias', { Name: alias.Name }, `deleted alias ${alias.Name}`)
                    }
                  />
                ),
              },
              {
                id: 'triggers',
                label: 'Triggers',
                content: (
                  <TriggersTab
                    triggers={triggers}
                    busy={busy}
                    onCreate={() => setModal('trigger')}
                    onDelete={(mapping) =>
                      change(
                        'delete-event-source-mapping',
                        { UUID: mapping.UUID },
                        'deleted the event source',
                      )
                    }
                  />
                ),
              },
              {
                id: 'tags',
                label: 'Tags',
                content: (
                  <TagsTab
                    tags={tags}
                    busy={busy}
                    onAdd={() => setModal('tag')}
                    onRemove={(key) => change('untag-resource', { Resource: arn, TagKeys: key }, `removed tag ${key}`)}
                  />
                ),
              },
              {
                id: 'test',
                label: 'Test',
                content: (
                  <TestTab
                    payload={payload}
                    onPayload={setPayload}
                    busy={busy}
                    invoked={invoked}
                    onInvoke={invoke}
                  />
                ),
              },
            ]}
          />
          <Box color="text-body-secondary" fontSize="body-s">
            The function's code is deployed, not edited, here: UpdateFunctionCode and
            UpdateFunctionConfiguration stay on the wire.
          </Box>
        </SpaceBetween>
      </ContentLayout>

      <VersionModal
        visible={modal === 'version'}
        busy={busy}
        onClose={() => setModal('')}
        onPublish={(description) =>
          change('publish-version', { Description: description }, 'published a version')
        }
      />
      <AliasModal
        visible={modal === 'alias' || modal.startsWith('alias:')}
        busy={busy}
        versions={versions}
        initial={modal.startsWith('alias:') ? aliases.find((entry) => entry.Name === modal.slice(6)) : null}
        onClose={() => setModal('')}
        onSave={(values) =>
          modal.startsWith('alias:')
            ? change('update-alias', values, 'updated the alias')
            : change('create-alias', values, 'created the alias')
        }
      />
      <ConcurrencyModal
        visible={modal === 'concurrency'}
        busy={busy}
        current={concurrency}
        onClose={() => setModal('')}
        onSave={(value) =>
          change(
            'put-concurrency',
            { ReservedConcurrentExecutions: value },
            'set the concurrency reservation',
          )
        }
      />
      <UrlModal
        visible={modal === 'url'}
        busy={busy}
        current={url}
        onClose={() => setModal('')}
        onSave={(authType) =>
          change(
            url ? 'update-function-url' : 'create-function-url',
            { AuthType: authType },
            url ? 'updated the function URL' : 'created the function URL',
          )
        }
      />
      <TriggerModal
        visible={modal === 'trigger'}
        busy={busy}
        onClose={() => setModal('')}
        onSave={(values) => change('create-event-source-mapping', values, 'created the trigger')}
      />
      <TagModal
        visible={modal === 'tag'}
        busy={busy}
        onClose={() => setModal('')}
        onSave={({ Key, Value }) =>
          change('tag-resource', { Resource: arn, Tags: `${Key}=${Value}` }, 'added the tag')
        }
      />
      <PermissionModal
        visible={modal === 'permission'}
        busy={busy}
        onClose={() => setModal('')}
        onSave={(values) => change('add-permission', values, 'added the permission')}
      />
      <RemovePermissionModal
        visible={modal === 'remove-permission'}
        busy={busy}
        onClose={() => setModal('')}
        onSave={({ StatementId }) =>
          change('remove-permission', { StatementId }, 'removed the permission')
        }
      />
      <InvokeModal
        visible={modal === 'invoke'}
        busy={busy}
        payload={payload}
        invoked={invoked}
        onPayload={setPayload}
        onClose={() => setModal('')}
        onInvoke={invoke}
      />
      <Modal
        visible={modal === 'delete'}
        onDismiss={() => setModal('')}
        header={`Delete ${name}?`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={confirmName !== name}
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
            Deleting a function cannot be undone. Type <code>{name}</code> to confirm.
          </Box>
          <FormField label="Function name">
            <Input
              value={confirmName}
              onChange={({ detail }) => setConfirmName(detail.value)}
              placeholder={name}
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </Shell>
  )
}

function ConfigurationTab({
  config,
  codeSigning,
  code,
  concurrency,
  url,
  policy,
  busy,
  onConcurrency,
  onRemoveConcurrency,
  onUrl,
  onDeleteUrl,
  onPermission,
  onRemovePermission,
}) {
  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">General configuration</Header>}>
        <ColumnLayout columns={3} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Function name</Box>
            {config.FunctionName || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Runtime</Box>
            {config.Runtime || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Handler</Box>
            {config.Handler || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Memory</Box>
            {megabytes(config.MemorySize)}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Timeout</Box>
            {config.Timeout === undefined ? '\u2014' : `${config.Timeout} s`}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Architecture</Box>
            {(config.Architectures || []).join(', ') || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Package type</Box>
            {config.PackageType || 'Zip'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Code size</Box>
            {config.CodeSize === undefined ? '\u2014' : `${config.CodeSize} bytes`}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Last modified</Box>
            {stamp(config.LastModified)}
          </Box>
          <Box>
            <Box variant="awsui-key-label">State</Box>
            {stateOf(config.State)}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Code signing</Box>
            {codeSigning?.CodeSigningConfigArn || 'None'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Code repository</Box>
            {code?.RepositoryType || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Code location</Box>
            <span className="mono">{codePath(code?.Location) || '\u2014'}</span>
          </Box>
          <Box>
            <Box variant="awsui-key-label">Function ARN</Box>
            <span className="mono">{config.FunctionArn || '\u2014'}</span>
          </Box>
        </ColumnLayout>
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={onConcurrency}>Set concurrency</Button>
                {concurrency !== null && concurrency !== undefined && (
                  <Button onClick={onRemoveConcurrency} loading={busy}>
                    Remove
                  </Button>
                )}
              </SpaceBetween>
            }
          >
            Concurrency
          </Header>
        }
      >
        <ColumnLayout columns={2} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Reserved concurrency</Box>
            {concurrency === null || concurrency === undefined
              ? 'Unreserved (the account pool)'
              : `${concurrency} executions`}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Provisioned concurrency</Box>
            {'\u2014'}
          </Box>
        </ColumnLayout>
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={onUrl}>{url ? 'Edit' : 'Create function URL'}</Button>
                {url && (
                  <Button onClick={onDeleteUrl} loading={busy}>
                    Delete
                  </Button>
                )}
              </SpaceBetween>
            }
          >
            Function URL
          </Header>
        }
      >
        <ColumnLayout columns={2} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">URL</Box>
            <span className="mono">{url?.FunctionUrl || 'No function URL'}</span>
          </Box>
          <Box>
            <Box variant="awsui-key-label">Auth type</Box>
            {url?.AuthType || '\u2014'}
          </Box>
        </ColumnLayout>
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={onPermission}>Add permission</Button>
                <Button onClick={onRemovePermission} loading={busy}>
                  Remove statement
                </Button>
              </SpaceBetween>
            }
          >
            Resource-based policy
          </Header>
        }
      >
        {policy?.Policy ? (
          policyStatements(policy.Policy).length ? (
            <Table
              items={policyStatements(policy.Policy).map((statement, index) => ({
                ...statement,
                rowKey: `${statement.Sid || 'statement'}-${index}`,
              }))}
              trackBy={(row) => row.rowKey}
              header={
                <Header variant="h3" counter={`(${policyStatements(policy.Policy).length})`}>
                  Policy statements
                </Header>
              }
              columnDefinitions={[
                {
                  id: 'sid',
                  header: 'Statement ID',
                  cell: (row) => row.Sid || '\u2014',
                  width: 220,
                },
                {
                  id: 'effect',
                  header: 'Effect',
                  cell: (row) => row.Effect || '\u2014',
                  width: 90,
                },
                {
                  id: 'principal',
                  header: 'Principal',
                  cell: (row) => policyValue(row.Principal),
                },
                {
                  id: 'action',
                  header: 'Action',
                  cell: (row) => policyValue(row.Action),
                },
                {
                  id: 'resource',
                  header: 'Resource',
                  cell: (row) => policyValue(row.Resource),
                },
                {
                  id: 'condition',
                  header: 'Condition',
                  cell: (row) => policyCondition(row.Condition),
                },
              ]}
              empty={<Box textAlign="center">No statement.</Box>}
            />
          ) : (
            <pre className="result-body">{policy.Policy}</pre>
          )
        ) : (
          <Box color="text-body-secondary">No statement on this function.</Box>
        )}
      </Container>
    </SpaceBetween>
  )
}

function VersionsTab({ versions, onPublish }) {
  return (
    <SpaceBetween size="l">
      <Table
        items={versions}
        trackBy={(item) => item.Version}
        header={
          <Header
            counter={`(${versions.length})`}
            actions={<Button variant="primary" onClick={onPublish}>Publish version</Button>}
          >
            Versions
          </Header>
        }
        columnDefinitions={[
          { id: 'version', header: 'Version', cell: (item) => item.Version, width: 110 },
          { id: 'description', header: 'Description', cell: (item) => item.Description || '\u2014' },
          { id: 'modified', header: 'Last modified', cell: (item) => stamp(item.LastModified), width: 200 },
          {
            id: 'size',
            header: 'Code size',
            cell: (item) => (item.CodeSize === undefined ? '\u2014' : `${item.CodeSize} bytes`),
            width: 140,
          },
        ]}
        empty={<Box textAlign="center">No published versions yet.</Box>}
      />
    </SpaceBetween>
  )
}

function AliasesTab({ aliases, versions, busy, onCreate, onUpdate, onDelete }) {
  return (
    <SpaceBetween size="l">
      <Table
        items={aliases}
        trackBy={(item) => item.Name}
        header={
          <Header
            counter={`(${aliases.length})`}
            actions={<Button variant="primary" onClick={onCreate}>Create alias</Button>}
          >
            Aliases
          </Header>
        }
        columnDefinitions={[
          { id: 'name', header: 'Alias', cell: (item) => item.Name, width: 160 },
          { id: 'version', header: 'Version', cell: (item) => item.FunctionVersion || '\u2014', width: 120 },
          { id: 'description', header: 'Description', cell: (item) => item.Description || '\u2014' },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => onUpdate(item)}>
                  Edit
                </Button>
                <Button variant="inline-link" onClick={() => onDelete(item)} loading={busy}>
                  Delete
                </Button>
              </SpaceBetween>
            ),
            width: 150,
          },
        ]}
        empty={<Box textAlign="center">No aliases. Publish a version, then point an alias at it.</Box>}
      />
      <Box color="text-body-secondary" fontSize="body-s">
        {versions.length
          ? `Published versions: ${versions.map((entry) => entry.Version).join(', ')}.`
          : 'Publishing a version makes it a target for an alias.'}
      </Box>
    </SpaceBetween>
  )
}

function TriggersTab({ triggers, busy, onCreate, onDelete }) {
  return (
    <Table
      items={triggers}
      trackBy={(item) => item.UUID}
      header={
        <Header
          counter={`(${triggers.length})`}
          actions={<Button variant="primary" onClick={onCreate}>Add trigger</Button>}
        >
          Triggers
        </Header>
      }
      columnDefinitions={[
        { id: 'source', header: 'Event source', cell: (item) => item.EventSourceArn || '\u2014' },
        { id: 'batch', header: 'Batch size', cell: (item) => item.BatchSize ?? '\u2014', width: 120 },
        { id: 'state', header: 'State', cell: (item) => item.State || 'Enabled', width: 120 },
        {
          id: 'actions',
          header: '',
          cell: (item) => (
            <Button variant="inline-link" onClick={() => onDelete(item)} loading={busy}>
              Delete
            </Button>
          ),
          width: 100,
        },
      ]}
      empty={<Box textAlign="center">No triggers. An event source mapping feeds a queue or stream into the function.</Box>}
    />
  )
}

function TagsTab({ tags, busy, onAdd, onRemove }) {
  const rows = Object.entries(tags).map(([key, value]) => ({ key, value }))
  return (
    <Table
      items={rows}
      trackBy={(item) => item.key}
      header={
        <Header
          counter={`(${rows.length})`}
          actions={<Button variant="primary" onClick={onAdd}>Add tags</Button>}
        >
          Tags
        </Header>
      }
      columnDefinitions={[
        { id: 'key', header: 'Key', cell: (item) => item.key },
        { id: 'value', header: 'Value', cell: (item) => item.value || '\u2014' },
        {
          id: 'actions',
          header: '',
          cell: (item) => (
            <Button variant="inline-link" onClick={() => onRemove(item.key)} loading={busy}>
              Remove
            </Button>
          ),
          width: 100,
        },
      ]}
      empty={<Box textAlign="center">No tags on this function.</Box>}
    />
  )
}

function TestTab({ payload, onPayload, busy, invoked, onInvoke }) {
  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={<Button variant="primary" loading={busy} onClick={onInvoke}>Invoke function</Button>}
          >
            Test event
          </Header>
        }
      >
        <FormField label="Event JSON" description="Sent as the function's payload.">
          <Textarea value={payload} onChange={({ detail }) => onPayload(detail.value)} rows={8} />
        </FormField>
      </Container>
      <Container header={<Header variant="h2">Response</Header>}>
        {!invoked ? (
          <Box color="text-body-secondary">No invocation yet.</Box>
        ) : invoked.ok ? (
          <SpaceBetween size="s">
            <StatusIndicator type="success">HTTP {invoked.status}</StatusIndicator>
            <pre className="result-body">{invoked.body || '(empty response)'}</pre>
          </SpaceBetween>
        ) : (
          <Alert type="error" header={`HTTP ${invoked.status}`}>
            {invoked.error || invoked.body}
          </Alert>
        )}
      </Container>
    </SpaceBetween>
  )
}

function VersionModal({ visible, busy, onClose, onPublish }) {
  const [description, setDescription] = useState('')
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Publish a version"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => onPublish(description)}>
              Publish
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <FormField label="Description">
        <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
      </FormField>
    </Modal>
  )
}

function AliasModal({ visible, busy, versions, initial, onClose, onSave }) {
  const [name, setName] = useState(initial?.Name || '')
  const [version, setVersion] = useState(initial?.FunctionVersion || '$LATEST')
  const [description, setDescription] = useState(initial?.Description || '')
  useEffect(() => {
    setName(initial?.Name || '')
    setVersion(initial?.FunctionVersion || '$LATEST')
    setDescription(initial?.Description || '')
  }, [initial, visible])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={initial ? `Edit alias ${initial.Name}` : 'Create an alias'}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!name.trim()}
              onClick={() => onSave({ Name: name.trim(), FunctionVersion: version, Description: description })}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Alias name">
          <Input value={name} disabled={Boolean(initial)} onChange={({ detail }) => setName(detail.value)} />
        </FormField>
        <FormField label="Version" description="A published number, or $LATEST.">
          <Input value={version} onChange={({ detail }) => setVersion(detail.value)} />
        </FormField>
        <FormField label="Description">
          <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
        </FormField>
        <Box color="text-body-secondary" fontSize="body-s">
          {versions.length
            ? `Published versions: ${versions.map((entry) => entry.Version).join(', ')}.`
            : 'No published versions yet; $LATEST still answers.'}
        </Box>
      </SpaceBetween>
    </Modal>
  )
}

function ConcurrencyModal({ visible, busy, current, onClose, onSave }) {
  const [value, setValue] = useState(current === null || current === undefined ? '1' : String(current))
  useEffect(() => {
    if (visible) setValue(current === null || current === undefined ? '1' : String(current))
  }, [visible, current])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Reserve concurrency"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => onSave(value)}>
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <FormField label="Reserved concurrent executions" description="0 reserves nothing and throttles the function.">
        <Input type="number" value={value} onChange={({ detail }) => setValue(detail.value)} />
      </FormField>
    </Modal>
  )
}

function UrlModal({ visible, busy, current, onClose, onSave }) {
  const [authType, setAuthType] = useState(current?.AuthType || 'NONE')
  useEffect(() => {
    if (visible) setAuthType(current?.AuthType || 'NONE')
  }, [visible, current])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={current ? 'Edit the function URL' : 'Create a function URL'}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => onSave(authType)}>
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <FormField label="Auth type" description="NONE is public; AWS_IAM signs with SigV4.">
        <Input value={authType} onChange={({ detail }) => setAuthType(detail.value.toUpperCase())} />
      </FormField>
    </Modal>
  )
}

function TriggerModal({ visible, busy, onClose, onSave }) {
  const [source, setSource] = useState('')
  const [batch, setBatch] = useState('10')
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Add a trigger"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!source.trim()}
              onClick={() => onSave({ EventSourceArn: source.trim(), BatchSize: batch })}
            >
              Add
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Event source ARN" description="An SQS queue, Kinesis stream or DynamoDB stream.">
          <Input value={source} onChange={({ detail }) => setSource(detail.value)} />
        </FormField>
        <FormField label="Batch size">
          <Input type="number" value={batch} onChange={({ detail }) => setBatch(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function TagModal({ visible, busy, onClose, onSave }) {
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Add a tag"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!key.trim()}
              onClick={() => onSave({ Key: key.trim(), Value: value })}
            >
              Add
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Key">
          <Input value={key} onChange={({ detail }) => setKey(detail.value)} />
        </FormField>
        <FormField label="Value">
          <Input value={value} onChange={({ detail }) => setValue(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function PermissionModal({ visible, busy, onClose, onSave }) {
  const [statement, setStatement] = useState('')
  const [action, setAction] = useState('lambda:InvokeFunction')
  const [principal, setPrincipal] = useState('*')
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Add a permission"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!statement.trim()}
              onClick={() => onSave({ StatementId: statement.trim(), Action: action, Principal: principal })}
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
        <FormField label="Action">
          <Input value={action} onChange={({ detail }) => setAction(detail.value)} />
        </FormField>
        <FormField label="Principal">
          <Input value={principal} onChange={({ detail }) => setPrincipal(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function RemovePermissionModal({ visible, busy, onClose, onSave }) {
  const [statement, setStatement] = useState('')
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Remove a permission"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!statement.trim()}
              onClick={() => onSave({ StatementId: statement.trim() })}
            >
              Remove
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <FormField label="Statement ID">
        <Input value={statement} onChange={({ detail }) => setStatement(detail.value)} />
      </FormField>
    </Modal>
  )
}

function InvokeModal({ visible, busy, payload, invoked, onPayload, onClose, onInvoke }) {
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Test the function"
      size="large"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Close</Button>
            <Button variant="primary" loading={busy} onClick={onInvoke}>
              Invoke
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Event JSON">
          <Textarea value={payload} onChange={({ detail }) => onPayload(detail.value)} rows={6} />
        </FormField>
        {invoked && (
          <FormField label="Response">
            {invoked.ok ? (
              <pre className="result-body">{invoked.body || '(empty response)'}</pre>
            ) : (
              <Alert type="error" header={`HTTP ${invoked.status}`}>
                {invoked.error || invoked.body}
              </Alert>
            )}
          </FormField>
        )}
      </SpaceBetween>
    </Modal>
  )
}

export function LambdaLayers() {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [publishing, setPublishing] = useState(false)
  const [busy, setBusy] = useState(false)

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
    const arn =
      layer.LatestMatchingVersion?.LayerVersionArn ||
      `arn:aws:lambda:${region}:${account}:layer:${layer.LayerName}`
    try {
      await copyText(arn)
      addFlash('success', `Layer ARN copied.`)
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
            description="Layers in this account and region, with a publish form for a zip package."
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
                  <Button variant="inline-link" onClick={() => setSelected(item)}>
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
                header: 'Runtimes',
                cell: (item) => (item.LatestMatchingVersion?.CompatibleRuntimes || []).join(', ') || '\u2014',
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
      <LayerVersionsModal layer={selected} onClose={() => setSelected(null)} />
      <PublishLayerModal
        visible={publishing}
        busy={busy}
        onClose={() => setPublishing(false)}
        onPublish={publish}
      />
    </Shell>
  )
}

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(reader.error || new Error('Could not read the file'))
    reader.readAsDataURL(file)
  })
}

function PublishLayerModal({ visible, busy, onClose, onPublish }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [runtimes, setRuntimes] = useState('')
  const [files, setFiles] = useState([])
  const [error, setError] = useState('')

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
          <Input value={name} onChange={({ detail }) => setName(detail.value)} />
        </FormField>
        <FormField label="Description">
          <Input
            value={description}
            onChange={({ detail }) => setDescription(detail.value)}
          />
        </FormField>
        <FormField label="Compatible runtimes" description="Comma-separated, for example python3.12, nodejs20.x">
          <Input value={runtimes} onChange={({ detail }) => setRuntimes(detail.value)} />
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

function LayerVersionsModal({ layer, onClose }) {
  const { account, region } = useSession()
  const [versions, setVersions] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!layer) return
    let live = true
    ;(async () => {
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'list-layer-versions',
        params: { LayerName: layer.LayerName },
      })
      if (!live) return
      setVersions(payloadOf(answer).LayerVersions || [])
      setError(reply(answer, 'read layer versions') || '')
    })()
    return () => {
      live = false
    }
  }, [layer, account, region])

  return (
    <Modal
      visible={Boolean(layer)}
      onDismiss={onClose}
      header={layer ? `Layer versions: ${layer.LayerName}` : 'Layer versions'}
      footer={
        <Box float="right">
          <Button onClick={onClose}>Close</Button>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {error && <Alert type="error">{error}</Alert>}
        <Table
          items={versions}
          trackBy={(item) => item.Version}
          columnDefinitions={[
            { id: 'version', header: 'Version', cell: (item) => item.Version, width: 100 },
            { id: 'description', header: 'Description', cell: (item) => item.Description || '\u2014' },
            {
              id: 'runtimes',
              header: 'Runtimes',
              cell: (item) => (item.CompatibleRuntimes || []).join(', ') || '\u2014',
            },
          ]}
          empty={<Box textAlign="center">No versions.</Box>}
        />
      </SpaceBetween>
    </Modal>
  )
}
