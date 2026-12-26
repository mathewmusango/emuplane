// AWS Lambda: one function's overview, tabs and configuration sub-navigation.
import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import FileUpload from '@cloudscape-design/components/file-upload'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import CloudscapeModal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { MetricChart, RANGES } from '../components/Monitoring'
import CopyValue from '../components/CopyValue'
import { PolicyEditor, PolicyStatements } from '../components/PolicyEditor'
import {
  ResourceArnPicker,
  ResourceMultiSelect,
  ResourceSelect,
  busOptions,
  functionOptions,
  logGroupOptions,
  queueOptions,
  securityGroupOptions,
  streamOptions,
  subnetOptions,
  topicOptions,
  useBrowseRows,
  vpcOptions,
} from '../components/ResourcePicker'
import { Shell } from '../components/Shell'
import TableScroll from '../components/TableScroll'
import { useSession } from '../context'
import { lambdaFunctionUrl } from '../gatewayUrls'
import { policyStatements } from '../policy'
import {
  RUNTIMES,
  bytes,
  codePath,
  envText,
  megabytes,
  missing,
  payloadOf,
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

const SECTIONS = [
  ['general', 'General configuration'],
  ['triggers', 'Triggers'],
  ['permissions', 'Permissions'],
  ['destinations', 'Destinations'],
  ['function-url', 'Function URL'],
  ['environment', 'Environment variables'],
  ['tags', 'Tags'],
  ['vpc', 'VPC'],
  ['rds', 'RDS databases'],
  ['monitoring', 'Monitoring and operations tools'],
  ['concurrency', 'Concurrency and recursion detection'],
  ['async', 'Asynchronous invocation'],
  ['code-signing', 'Code signing'],
  ['filesystems', 'File systems'],
  ['statemachines', 'State machines'],
]

const INVOCATION_TYPES = [
  {
    label: 'Synchronous',
    value: 'RequestResponse',
    description: 'Runs the function and waits for its response.',
  },
  {
    label: 'Asynchronous',
    value: 'Event',
    description: 'Queues the event and returns immediately.',
  },
  {
    label: 'Response stream',
    value: 'ResponseStream',
    description: 'Uses InvokeWithResponseStream and shows the framed stream.',
  },
]

function stateOf(value) {
  if (!value || value === 'Active') return <StatusIndicator type="success">Active</StatusIndicator>
  return <StatusIndicator type="in-progress">{value}</StatusIndicator>
}

export function LambdaFunction() {
  const { name } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const tab = searchParams.get('tab') || 'code'
  const [section, setSection] = useState('general')
  const [, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [config, setConfig] = useState({})
  const [codeInfo, setCodeInfo] = useState({})
  const [tags, setTags] = useState({})
  const [versions, setVersions] = useState([])
  const [aliases, setAliases] = useState([])
  const [triggers, setTriggers] = useState([])
  const [url, setUrl] = useState(null)
  const [urlConfigs, setUrlConfigs] = useState([])
  const [policy, setPolicy] = useState(null)
  const [resourcePolicy, setResourcePolicy] = useState(null)
  const [concurrency, setConcurrency] = useState(null)
  const [provisioned, setProvisioned] = useState([])
  const [codeSigning, setCodeSigning] = useState(null)
  const [recursion, setRecursion] = useState('Terminate')
  const [eventInvoke, setEventInvoke] = useState(null)
  const [eventInvokeList, setEventInvokeList] = useState([])
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const [aliasEdit, setAliasEdit] = useState(null)
  const [triggerEdit, setTriggerEdit] = useState(null)
  const [triggerDetail, setTriggerDetail] = useState(null)
  const [payload, setPayload] = useState('{"value": "from the console"}')
  const [eventName, setEventName] = useState('MyEventName')
  const [invocationType, setInvocationType] = useState('RequestResponse')
  const [invoked, setInvoked] = useState(null)

  const setTab = (id) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', id)
    setSearchParams(next, { replace: true })
  }

  const call = useCallback(
    (operation, params = {}) =>
      run({
        account,
        region,
        service: 'lambda',
        operation,
        params: { FunctionName: name, ...params },
      }),
    [account, region, name],
  )

  const load = useCallback(async () => {
    if (!account || !name) return
    setLoading(true)
    try {
      const [configAnswer, versionList, aliasList, esms, detail] = await Promise.all([
        call('get-configuration'),
        call('list-versions'),
        call('list-aliases'),
        call('list-event-source-mappings'),
        call('get-function'),
      ])
      if (!configAnswer.ok) {
        setError(reply(configAnswer, 'read the function') || '')
        setConfig({})
        return
      }
      const current = payloadOf(configAnswer)
      const functionArn = current.FunctionArn || ''
      const [tagged, urlConfig, urlList, policyAnswer, resourcePolicyAnswer, reserved, signing, recursionAnswer, eicAnswer, eicList] =
        await Promise.all([
          functionArn
            ? run({
                account,
                region,
                service: 'lambda',
                operation: 'list-tags',
                params: { Resource: functionArn },
              })
            : Promise.resolve({ ok: false, body: '{}' }),
          call('get-function-url'),
          call('list-function-urls'),
          call('get-policy'),
          run({
            account,
            region,
            service: 'lambda',
            operation: 'get-resource-policy',
            params: { ResourceArn: functionArn },
          }),
          call('get-concurrency'),
          call('get-code-signing-config'),
          call('get-recursion-config'),
          call('get-event-invoke-config'),
          call('list-event-invoke-configs'),
        ])
      const listedVersions = missing(versionList) ? [] : payloadOf(versionList).Versions || []
      const published = listedVersions
        .filter((entry) => entry.Version && entry.Version !== '$LATEST')
        .map((entry) => entry.Version)
      const provisionedAnswers = await Promise.all(
        ['$LATEST', ...published].map((qualifier) =>
          call('get-provisioned-concurrency', { Qualifier: qualifier }),
        ),
      )
      const provisionedRows = provisionedAnswers
        .map((answer, index) => {
          if (!answer.ok) return null
          const body = payloadOf(answer)
          if (body.RequestedProvisionedConcurrentExecutions === undefined) return null
          return { Qualifier: ['$LATEST', ...published][index], ...body }
        })
        .filter(Boolean)

      setConfig(current)
      setCodeInfo(missing(detail) ? {} : payloadOf(detail).Code || {})
      setTags(missing(tagged) ? {} : payloadOf(tagged).Tags || {})
      setVersions(listedVersions)
      setAliases(missing(aliasList) ? [] : payloadOf(aliasList).Aliases || [])
      setTriggers(missing(esms) ? [] : payloadOf(esms).EventSourceMappings || [])
      setUrl(missing(urlConfig) ? null : payloadOf(urlConfig))
      setUrlConfigs(missing(urlList) ? [] : payloadOf(urlList).FunctionUrlConfigs || [])
      setPolicy(missing(policyAnswer) ? null : payloadOf(policyAnswer))
      setResourcePolicy(missing(resourcePolicyAnswer) ? null : payloadOf(resourcePolicyAnswer))
      setConcurrency(
        missing(reserved) ? null : payloadOf(reserved).ReservedConcurrentExecutions ?? null,
      )
      setProvisioned(provisionedRows)
      setCodeSigning(missing(signing) ? null : payloadOf(signing))
      setRecursion(missing(recursionAnswer) ? 'Terminate' : payloadOf(recursionAnswer).RecursiveLoop || 'Terminate')
      setEventInvoke(missing(eicAnswer) ? null : payloadOf(eicAnswer))
      setEventInvokeList(missing(eicList) ? [] : payloadOf(eicList).FunctionEventInvokeConfigs || [])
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

  useEffect(() => {
    if (location.state?.created) {
      addFlash('success', `Function ${location.state.created} created.`)
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
    }
  }, [location.state, location.pathname, location.search, navigate, addFlash])

  const change = async (operation, params, done, options = {}) => {
    setBusy(true)
    try {
      const answer = options.functionScoped === false
        ? await run({
            account,
            region,
            service: 'lambda',
            operation,
            params,
          })
        : await call(operation, params)
      const problem = reply(answer, done)
      if (problem) {
        addFlash('error', problem)
        return false
      }
      addFlash('success', `${done.charAt(0).toUpperCase()}${done.slice(1)}.`)
      setModal('')
      await load()
      return true
    } finally {
      setBusy(false)
    }
  }

  const removeFunction = async () => {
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

  const invoke = async () => {
    setBusy(true)
    try {
      const operation = invocationType === 'ResponseStream' ? 'invoke-with-response-stream' : 'invoke-function'
      const params = { Payload: payload }
      if (invocationType !== 'ResponseStream') params.InvocationType = invocationType
      const answer = await call(operation, params)
      setInvoked(answer)
      if (!answer.ok) addFlash('error', reply(answer, 'invoke the function'))
    } finally {
      setBusy(false)
    }
  }

  const editAlias = async (alias) => {
    const answer = await call('get-alias', { Name: alias.Name })
    let fresh = alias
    if (answer.ok) {
      fresh = payloadOf(answer)
      setAliases((all) => all.map((entry) => (entry.Name === fresh.Name ? fresh : entry)))
    }
    setAliasEdit(fresh)
    setModal('alias')
  }

  const editTrigger = (mapping) => {
    setTriggerEdit(mapping)
    setModal('trigger-edit')
  }

  const showTriggerDetail = async (mapping) => {
    const answer = await call('get-event-source-mapping', { UUID: mapping.UUID })
    if (!answer.ok) {
      addFlash('error', reply(answer, 'read the trigger'))
      return
    }
    setTriggerDetail(payloadOf(answer))
    setModal('trigger-detail')
  }

  const arn = config.FunctionArn || ''
  const triggerCount = triggers.length
  const layerCount = (config.Layers || []).length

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
            description={config.Description || 'A Lambda function, its code, configuration and versions.'}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <CopyToClipboard
                  variant="icon"
                  textToCopy={config.FunctionArn || `arn:aws:lambda:${region}:${account}:function:${name}`}
                  copyButtonAriaLabel="Copy ARN"
                  copySuccessText="Function ARN copied"
                  copyErrorText="Could not copy the ARN"
                  onCopySuccess={() => addFlash('success', 'Function ARN copied.')}
                  onCopyFailure={() => addFlash('error', 'Could not copy the ARN.')}
                />
                <ButtonDropdown
                  items={[
                    { id: 'publish', text: 'Publish version' },
                    { id: 'delete', text: 'Delete function' },
                  ]}
                  onItemClick={({ detail }) => {
                    if (detail.id === 'publish') {
                      setModal('version')
                      return
                    }
                    if (detail.id !== 'delete') return
                    setConfirmName('')
                    setModal('delete')
                  }}
                >
                  Actions
                </ButtonDropdown>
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
          <Container
            header={
              <Header
                variant="h2"
                description="The function, the layers it carries and the triggers feeding it."
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button onClick={() => setModal('trigger')}>+ Add trigger</Button>
                    <Button onClick={() => { setTab('configuration'); setSection('destinations') }}>
                      + Add destination
                    </Button>
                  </SpaceBetween>
                }
              >
                Function overview
              </Header>
            }
          >
            <ColumnLayout columns={3} variant="text-grid">
              <Box>
                <Box variant="awsui-key-label">Function ARN</Box>
                <span className="mono">{arn || '\u2014'}</span>
              </Box>
              <Box>
                <Box variant="awsui-key-label">Description</Box>
                {config.Description || '\u2014'}
              </Box>
              <Box>
                <Box variant="awsui-key-label">Last modified</Box>
                {stamp(config.LastModified)}
              </Box>
              <Box>
                <Box variant="awsui-key-label">Layers</Box>
                {layerCount}
              </Box>
              <Box>
                <Box variant="awsui-key-label">Triggers</Box>
                {triggerCount}
              </Box>
              <Box>
                <Box variant="awsui-key-label">State</Box>
                {stateOf(config.State)}
              </Box>
            </ColumnLayout>
          </Container>
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'code',
                label: 'Code',
                content: (
                  <CodeTab
                    config={config}
                    code={codeInfo}
                    busy={busy}
                    onUpdateCode={() => setModal('code')}
                    onRuntimeSettings={() => setModal('runtime-config')}
                    onLayers={() => setModal('layers')}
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
                    eventName={eventName}
                    onEventName={setEventName}
                    invocationType={invocationType}
                    onInvocationType={setInvocationType}
                    busy={busy}
                    invoked={invoked}
                    onInvoke={invoke}
                    storageKey={`emuplane:lambda-test-events:${account}:${region}:${name}`}
                  />
                ),
              },
              {
                id: 'monitor',
                label: 'Monitor',
                content: (
                  <MonitorTab
                    account={account}
                    region={region}
                    name={name}
                    config={config}
                    addFlash={addFlash}
                  />
                ),
              },
              {
                id: 'configuration',
                label: 'Configuration',
                content: (
                  <ConfigurationTab
                    section={section}
                    onSection={setSection}
                    config={config}
                    policy={policy}
                    resourcePolicy={resourcePolicy}
                    tags={tags}
                    url={url}
                    urlConfigs={urlConfigs}
                    concurrency={concurrency}
                    provisioned={provisioned}
                    recursion={recursion}
                    codeSigning={codeSigning}
                    eventInvoke={eventInvoke}
                    eventInvokeList={eventInvokeList}
                    triggers={triggers}
                    busy={busy}
                    onModal={(kind, value) => {
                      if (kind === 'trigger-edit') editTrigger(value)
                      else setModal(kind)
                    }}
                    onTriggerDetail={showTriggerDetail}
                    onRemoveConcurrency={() =>
                      change('delete-concurrency', {}, 'removed the concurrency reservation')
                    }
                    onDeleteUrl={() =>
                      change('delete-function-url', {}, 'deleted the function URL')
                    }
                    onRemoveTag={(key) =>
                      change(
                        'untag-resource',
                        { Resource: arn, TagKeys: key },
                        `removed tag ${key}`,
                        { functionScoped: false },
                      )
                    }
                    onDeleteTrigger={(mapping) =>
                      change(
                        'delete-event-source-mapping',
                        { UUID: mapping.UUID },
                        'deleted the event source',
                        { functionScoped: false },
                      )
                    }
                    onDeleteEventInvoke={() =>
                      change('delete-event-invoke-config', {}, 'deleted the asynchronous invocation config')
                    }
                    onDetachSigning={() =>
                      change('delete-code-signing-config', {}, 'detached the code signing configuration')
                    }
                    onDeleteProvisioned={(qualifier) =>
                      change(
                        'delete-provisioned-concurrency',
                        { Qualifier: qualifier },
                        `deleted provisioned concurrency for ${qualifier}`,
                      )
                    }
                    onDeleteResourcePolicy={() =>
                      change(
                        'delete-resource-policy',
                        { ResourceArn: arn },
                        'deleted the resource policy',
                        { functionScoped: false },
                      )
                    }
                    onRemovePermission={() => setModal('remove-permission')}
                  />
                ),
              },
              {
                id: 'aliases',
                label: 'Aliases',
                content: (
                  <AliasesTab
                    aliases={aliases}
                    busy={busy}
                    onCreate={() => {
                      setAliasEdit(null)
                      setModal('alias')
                    }}
                    onUpdate={editAlias}
                    onDelete={(alias) =>
                      change('delete-alias', { Name: alias.Name }, `deleted alias ${alias.Name}`)
                    }
                  />
                ),
              },
              {
                id: 'versions',
                label: 'Versions',
                content: (
                  <VersionsTab
                    versions={versions}
                    aliases={aliases}
                    busy={busy}
                    onPublish={() => setModal('version')}
                    onDelete={(version) =>
                      change(
                        'delete-function',
                        { Qualifier: version.Version },
                        `deleted version ${version.Version}`,
                      )
                    }
                  />
                ),
              },
            ]}
          />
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
        visible={modal === 'alias'}
        busy={busy}
        versions={versions}
        initial={aliasEdit}
        onClose={() => {
          setModal('')
          setAliasEdit(null)
        }}
        onSave={(values) =>
          aliasEdit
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
        onSave={(values) =>
          change(
            url ? 'update-function-url' : 'create-function-url',
            values,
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
      <TriggerEditModal
        visible={modal === 'trigger-edit'}
        busy={busy}
        initial={triggerEdit}
        onClose={() => {
          setModal('')
          setTriggerEdit(null)
        }}
        onSave={(values) =>
          change('update-event-source-mapping', { UUID: triggerEdit?.UUID, ...values }, 'updated the trigger', {
            functionScoped: false,
          })
        }
      />
      <TriggerDetailModal
        visible={modal === 'trigger-detail'}
        detail={triggerDetail}
        onClose={() => {
          setModal('')
          setTriggerDetail(null)
        }}
      />
      <TagModal
        visible={modal === 'tag'}
        busy={busy}
        onClose={() => setModal('')}
        onSave={({ Key, Value }) =>
          change(
            'tag-resource',
            { Resource: arn, Tags: `${Key}=${Value}` },
            'added the tag',
            { functionScoped: false },
          )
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
      <UpdateCodeModal
        visible={modal === 'code'}
        busy={busy}
        config={config}
        onClose={() => setModal('')}
        onSave={(values) => change('update-function-code', values, 'updated the function code')}
      />
      <GeneralConfigModal
        visible={modal === 'general-config'}
        busy={busy}
        config={config}
        onClose={() => setModal('')}
        onSave={(values) =>
          change('update-function-configuration', values, 'updated the general configuration')
        }
      />
      <RuntimeSettingsModal
        visible={modal === 'runtime-config'}
        busy={busy}
        config={config}
        onClose={() => setModal('')}
        onSave={(values) =>
          change('update-function-configuration', values, 'updated the runtime settings')
        }
      />
      <TextConfigModal
        visible={modal === 'env'}
        busy={busy}
        title="Edit environment variables"
        label="Environment variables"
        initial={envText(config.Environment?.Variables)}
        description="Comma-separated KEY=value pairs."
        onClose={() => setModal('')}
        onSave={(value) =>
          change('update-function-configuration', { Environment: value }, 'updated the environment')
        }
      />
      <TextConfigModal
        visible={modal === 'layers'}
        busy={busy}
        title="Edit layers"
        label="Layer ARNs"
        initial={(config.Layers || []).map((entry) => entry.Arn).join(', ')}
        description="Comma-separated layer version ARNs, in merge order."
        onClose={() => setModal('')}
        onSave={(value) =>
          change('update-function-configuration', { Layers: value }, 'updated the layers')
        }
      />
      <VpcModal
        visible={modal === 'vpc'}
        busy={busy}
        config={config}
        onClose={() => setModal('')}
        onSave={(values) =>
          change('update-function-configuration', values, 'updated the VPC configuration')
        }
      />
      <MonitoringConfigModal
        visible={modal === 'monitoring'}
        busy={busy}
        config={config}
        onClose={() => setModal('')}
        onSave={(values) =>
          change('update-function-configuration', values, 'updated the monitoring configuration')
        }
      />
      <RecursionModal
        visible={modal === 'recursion'}
        busy={busy}
        current={recursion}
        onClose={() => setModal('')}
        onSave={(value) =>
          change('put-recursion-config', { RecursiveLoop: value }, 'updated the recursion configuration')
        }
      />
      <ProvisionedModal
        visible={modal === 'provisioned'}
        busy={busy}
        versions={versions}
        onClose={() => setModal('')}
        onSave={(values) =>
          change('put-provisioned-concurrency', values, 'set provisioned concurrency')
        }
      />
      <EventInvokeConfigModal
        visible={modal === 'event-invoke' || modal === 'event-invoke-update'}
        busy={busy}
        current={eventInvoke}
        onClose={() => setModal('')}
        onSave={(values) =>
          change(
            modal === 'event-invoke-update' ? 'update-event-invoke-config' : 'put-event-invoke-config',
            values,
            'saved the asynchronous invocation configuration',
          )
        }
      />
      <CodeSigningModal
        visible={modal === 'code-signing'}
        busy={busy}
        current={codeSigning?.CodeSigningConfigArn || ''}
        onClose={() => setModal('')}
        onSave={(value) =>
          change(
            'put-code-signing-config',
            { CodeSigningConfigArn: value },
            'attached the code signing configuration',
          )
        }
      />
      <ResourcePolicyModal
        visible={modal === 'resource-policy'}
        busy={busy}
        current={resourcePolicy}
        onClose={() => setModal('')}
        onSave={(value) =>
          change(
            'put-resource-policy',
            { ResourceArn: arn, Policy: value, RevisionId: resourcePolicy?.RevisionId },
            'saved the resource policy',
            { functionScoped: false },
          )
        }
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
                onClick={removeFunction}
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

function CodeTab({ config, code, busy, onUpdateCode, onRuntimeSettings, onLayers }) {
  const layers = config.Layers || []
  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            description="The deployed package, runtime settings and attached layers."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button loading={busy} onClick={onUpdateCode}>
                  Update code
                </Button>
              </SpaceBetween>
            }
          >
            Code properties
          </Header>
        }
      >
        <ColumnLayout columns={3} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Package size</Box>
            {bytes(config.CodeSize)}
          </Box>
          <Box>
            <Box variant="awsui-key-label">SHA256 hash</Box>
            <span className="mono">{config.CodeSha256 || '\u2014'}</span>
          </Box>
          <Box>
            <Box variant="awsui-key-label">Code storage mode</Box>
            {config.PackageType === 'Image' ? 'Container image' : code.RepositoryType || 'S3'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">S3 location</Box>
            <span className="mono">
              {config.PackageType === 'Image'
                ? code.ImageUri || '\u2014'
                : codePath(code.Location) || '\u2014'}
            </span>
          </Box>
          <Box>
            <Box variant="awsui-key-label">Code signing</Box>
            {config.CodeSigningConfigArn || '\u2014'}
          </Box>
        </ColumnLayout>
      </Container>
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <Button loading={busy} onClick={onRuntimeSettings}>
                Edit runtime settings
              </Button>
            }
          >
            Runtime settings
          </Header>
        }
      >
        <ColumnLayout columns={4} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Runtime</Box>
            {config.Runtime || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Handler</Box>
            {config.Handler || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Architecture</Box>
            {(config.Architectures || []).join(', ') || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">SnapStart</Box>
            {config.SnapStart?.OptimizationStatus || 'Off'}
          </Box>
        </ColumnLayout>
      </Container>
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${layers.length})`}
            actions={
              <Button loading={busy} onClick={onLayers}>
                Edit
              </Button>
            }
          >
            Layers
          </Header>
        }
      >
        <Table
          items={layers}
          trackBy={(item) => item.Arn}
          columnDefinitions={[
            { id: 'arn', header: 'Layer ARN', cell: (item) => item.Arn || '\u2014' },
            {
              id: 'size',
              header: 'Code size',
              cell: (item) => bytes(item.CodeSize),
              width: 140,
            },
          ]}
          empty={<Box textAlign="center">No layers attached to this function.</Box>}
        />
      </Container>
    </SpaceBetween>
  )
}

function TestTab({
  payload,
  onPayload,
  eventName,
  onEventName,
  invocationType,
  onInvocationType,
  busy,
  invoked,
  onInvoke,
  storageKey,
}) {
  const [saved, setSaved] = useState(() => {
    try {
      const raw = window.localStorage.getItem(storageKey)
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })

  const store = (items) => {
    setSaved(items)
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(items))
    } catch {
      // A browser with no storage still gets the in-memory list.
    }
  }

  const saveEvent = () => {
    if (!eventName.trim()) return
    const next = [
      ...saved.filter((entry) => entry.name !== eventName.trim()),
      { name: eventName.trim(), payload },
    ]
    store(next)
  }

  const loadEvent = (entry) => {
    onEventName(entry.name)
    onPayload(entry.payload)
  }

  const removeEvent = (entry) => {
    store(saved.filter((item) => item.name !== entry.name))
  }

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            description="Invoke the function with a JSON event, save events and choose the invocation type."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={saveEvent} disabled={!eventName.trim()}>
                  Save
                </Button>
                <Button variant="primary" loading={busy} onClick={onInvoke}>
                  Test
                </Button>
              </SpaceBetween>
            }
          >
            Test event
          </Header>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Event name">
            <Input value={eventName} onChange={({ detail }) => onEventName(detail.value)} />
          </FormField>
          <FormField label="Invocation type">
            <RadioGroup
              value={invocationType}
              onChange={({ detail }) => onInvocationType(detail.value)}
              items={INVOCATION_TYPES}
            />
          </FormField>
          <FormField label="Event JSON">
            <Textarea value={payload} onChange={({ detail }) => onPayload(detail.value)} rows={8} />
          </FormField>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2" counter={`(${saved.length})`}>Saved events</Header>}>
        <Table
          items={saved}
          trackBy={(item) => item.name}
          columnDefinitions={[
            { id: 'name', header: 'Event name', cell: (item) => item.name },
            {
              id: 'actions',
              header: '',
              width: 170,
              cell: (item) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="inline-link" onClick={() => loadEvent(item)}>
                    Load
                  </Button>
                  <Button variant="inline-link" onClick={() => removeEvent(item)}>
                    Delete
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No saved events.</Box>}
        />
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

const LAMBDA_METRICS = [
  { id: 'invocations', title: 'Invocations', metric: 'Invocations', stat: 'Sum', unit: 'Count' },
  { id: 'duration', title: 'Duration', metric: 'Duration', stat: 'Average', unit: 'Milliseconds' },
  { id: 'errors', title: 'Error count and success rate', metric: 'Errors', stat: 'Sum', unit: 'Count' },
  { id: 'throttles', title: 'Throttles', metric: 'Throttles', stat: 'Sum', unit: 'Count' },
  { id: 'concurrency', title: 'Total concurrent executions', metric: 'ConcurrentExecutions', stat: 'Maximum', unit: 'Count' },
  { id: 'recursive', title: 'Recursive invocations', metric: 'RecursiveInvocationsDropped', stat: 'Sum', unit: 'Count' },
]

function MonitorTab({ account, region, name, config, addFlash }) {
  const [metrics, setMetrics] = useState(null)
  const [metricsError, setMetricsError] = useState('')
  const [metricData, setMetricData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState(RANGES[1])

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const end = Math.floor(Date.now() / 1000) + 1
      const start = end - (Number(range.value) || 60) * 60
      const queries = LAMBDA_METRICS.map((entry) => ({
        Id: entry.id,
        Label: entry.metric,
        MetricStat: {
          Metric: {
            Namespace: 'AWS/Lambda',
            MetricName: entry.metric,
            Dimensions: [{ Name: 'FunctionName', Value: name }],
          },
          Period: 60,
          Stat: entry.stat,
        },
      }))
      const [listed, data] = await Promise.all([
        run({
          account,
          region,
          service: 'monitoring',
          operation: 'list-metrics',
          params: { Namespace: 'AWS/Lambda', Dimensions: `FunctionName=${name}` },
        }),
        run({
          account,
          region,
          service: 'monitoring',
          operation: 'get-metric-data',
          params: {
            QueriesJson: JSON.stringify(queries),
            StartTime: String(start),
            EndTime: String(end),
          },
        }),
      ])
      setMetrics(listed.ok ? payloadOf(listed) : null)
      setMetricData(data.ok ? payloadOf(data) : null)
      setMetricsError(
        listed.ok && data.ok
          ? ''
          : reply(listed, 'read CloudWatch metrics') || reply(data, 'read CloudWatch metric data') || '',
      )
    } catch (err) {
      setMetricsError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, name, range])

  useEffect(() => {
    load()
  }, [load])

  const results = metricData?.MetricDataResults || metricData?.metricDataResults || []
  const available = metrics?.Metrics || metrics?.metrics || []
  const cards = LAMBDA_METRICS.map((entry) => {
    const found = results.find((result) => result.Id === entry.id || result.id === entry.id)
    const values = found?.Values || found?.values || []
    const timestamps = found?.Timestamps || found?.timestamps || []
    return {
      ...entry,
      timestamps,
      values,
      latest: values.length ? values[values.length - 1] : null,
    }
  })

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            description="Runtime metrics and logs for this function."
            actions={
              <SpaceBetween direction="horizontal" size="s">
                <Select
                  selectedOption={range}
                  options={RANGES}
                  onChange={({ detail }) => setRange(detail.selectedOption)}
                  ariaLabel="Dashboard time range"
                />
                <Button iconName="refresh" ariaLabel="Refresh metrics" loading={loading} onClick={load} />
                <Button
                  onClick={() => window.location.assign(`/logs/home?region=${region}`)}
                >
                  View CloudWatch logs
                </Button>
              </SpaceBetween>
            }
          >
            CloudWatch metrics
          </Header>
        }
      >
        <SpaceBetween size="m">
          {metricsError && (
            <Alert type="info" header="CloudWatch metrics are unavailable">
              {metricsError} The monitoring service is optional; the rest of the function page still works.
            </Alert>
          )}
          <Box color="text-body-secondary" fontSize="body-s">
            {loading
              ? 'Reading CloudWatch metrics.'
              : `${available.length} AWS/Lambda metric${available.length === 1 ? '' : 's'} match this function.`}
          </Box>
          <ColumnLayout columns={3}>
            {cards.map((card) => (
              <Box key={card.id} border={{ color: 'border-divider-default' }}>
                <Box variant="h3">{card.title}</Box>
                <Box color="text-body-secondary" fontSize="body-s">
                  {card.unit}
                </Box>
                {card.latest === null || card.latest === undefined ? (
                  <Box color="text-body-secondary">
                    No data available. Try adjusting the dashboard time range.
                  </Box>
                ) : (
                  <>
                    <Box variant="h2">{card.latest}</Box>
                    <MetricChart
                      title={card.title}
                      series={[
                        {
                          label: `${card.metric} (${card.stat})`,
                          timestamps: card.timestamps,
                          values: card.values,
                        },
                      ]}
                    />
                  </>
                )}
              </Box>
            ))}
          </ColumnLayout>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">CloudWatch Logs</Header>}>
        <ColumnLayout columns={3} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Log group</Box>
            <span className="mono">
              {config.LoggingConfig?.LogGroup || `/aws/lambda/${name}`}
            </span>
          </Box>
          <Box>
            <Box variant="awsui-key-label">Recent invocations</Box>
            No data found.
          </Box>
          <Box>
            <Box variant="awsui-key-label">Failed invocations</Box>
            No data found.
          </Box>
        </ColumnLayout>
      </Container>
      <DurablePanel account={account} region={region} name={name} addFlash={addFlash} />
      <Container header={<Header variant="h2">AWS X-Ray</Header>}>
        <Box color="text-body-secondary">
          No services. The emulator injects the trace header for Active tracing, but it does not
          record X-Ray segments or a service map.
        </Box>
      </Container>
    </SpaceBetween>
  )
}

function DurablePanel({ account, region, name, addFlash }) {
  const [executions, setExecutions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [stateResult, setStateResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [token, setToken] = useState('')
  const [updates, setUpdates] = useState('[]')
  const [outcome, setOutcome] = useState('success')
  const [callbackId, setCallbackId] = useState('')
  const [result, setResult] = useState('')
  const [errorType, setErrorType] = useState('')

  const exec = useCallback(
    (operation, params = {}) => run({ account, region, service: 'lambda', operation, params }),
    [account, region],
  )

  const load = useCallback(async () => {
    if (!account || !name) return
    setLoading(true)
    try {
      const answer = await exec('list-durable-executions', { FunctionName: name })
      setExecutions(answer.ok ? payloadOf(answer).DurableExecutions || [] : [])
      setError(reply(answer, 'read durable executions') || '')
    } catch (err) {
      setError(err.message)
      setExecutions([])
    } finally {
      setLoading(false)
    }
  }, [account, name, exec])

  useEffect(() => {
    load()
  }, [load])

  const view = async (arn) => {
    const [execution, history] = await Promise.all([
      exec('get-durable-execution', { DurableExecutionArn: arn }),
      exec('get-durable-execution-history', { DurableExecutionArn: arn }),
    ])
    if (!execution.ok) {
      addFlash('error', reply(execution, 'read the durable execution'))
      return
    }
    setSelected({
      execution: payloadOf(execution),
      history: history.ok ? payloadOf(history).Events || [] : [],
    })
    setStateResult(null)
  }

  const stop = async () => {
    if (!selected) return
    setBusy(true)
    try {
      const answer = await exec('stop-durable-execution', {
        DurableExecutionArn: selected.execution.DurableExecutionArn,
        ErrorType: errorType.trim(),
        ErrorMessage: 'Stopped from the console',
      })
      const problem = reply(answer, 'stop the durable execution')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', 'Durable execution stopped.')
      setModal('')
      await load()
      await view(selected.execution.DurableExecutionArn)
    } finally {
      setBusy(false)
    }
  }

  const fetchState = async () => {
    if (!selected) return
    setBusy(true)
    try {
      const answer = await exec('get-durable-execution-state', {
        DurableExecutionArn: selected.execution.DurableExecutionArn,
        CheckpointToken: token.trim(),
      })
      const problem = reply(answer, 'read the durable execution state')
      if (problem) {
        addFlash('error', problem)
        return
      }
      setStateResult(payloadOf(answer).Operations || [])
      setModal('')
    } finally {
      setBusy(false)
    }
  }

  const checkpoint = async () => {
    if (!selected) return
    setBusy(true)
    try {
      const answer = await exec('checkpoint-durable-execution', {
        DurableExecutionArn: selected.execution.DurableExecutionArn,
        CheckpointToken: token.trim(),
        Updates: updates,
      })
      const problem = reply(answer, 'checkpoint the durable execution')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', 'Durable execution checkpointed.')
      setModal('')
      await view(selected.execution.DurableExecutionArn)
    } finally {
      setBusy(false)
    }
  }

  const sendCallback = async () => {
    setBusy(true)
    try {
      const operation = `send-durable-callback-${outcome}`
      const params = { CallbackId: callbackId.trim() }
      if (outcome === 'success') params.Result = result
      if (outcome === 'failure') {
        params.ErrorType = errorType.trim()
        params.ErrorMessage = 'Callback failed from the console'
      }
      const answer = await exec(operation, params)
      const problem = reply(answer, 'send the durable callback')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', `Callback ${outcome} sent.`)
      setModal('')
      if (selected) await view(selected.execution.DurableExecutionArn)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${executions.length})`}
          description="Durable executions started by this function."
          actions={
            <Button iconName="refresh" ariaLabel="Refresh durable executions" onClick={load}>
              Refresh
            </Button>
          }
        >
          Durable executions
        </Header>
      }
    >
      <SpaceBetween size="m">
        {error && <Alert type="error">{error}</Alert>}
        <Table
          items={executions}
          loading={loading}
          trackBy={(item) => item.DurableExecutionArn}
          columnDefinitions={[
            {
              id: 'arn',
              header: 'Durable execution ARN',
              cell: (item) => <span className="mono">{item.DurableExecutionArn}</span>,
            },
            { id: 'status', header: 'Status', cell: (item) => item.Status, width: 130 },
            {
              id: 'started',
              header: 'Started',
              cell: (item) => stamp(item.StartTimestamp),
              width: 190,
            },
            {
              id: 'actions',
              header: '',
              width: 90,
              cell: (item) => (
                <Button
                  variant="inline-link"
                  onClick={() => view(item.DurableExecutionArn)}
                >
                  View
                </Button>
              ),
            },
          ]}
          empty={<Box textAlign="center">No durable executions for this function.</Box>}
        />
        {selected && (
          <Container
            header={
              <Header
                variant="h3"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button onClick={() => { setToken(''); setModal('durable-state') }}>
                      Execution state
                    </Button>
                    <Button onClick={() => { setToken(''); setUpdates('[]'); setModal('durable-checkpoint') }}>
                      Checkpoint
                    </Button>
                    <Button onClick={() => { setCallbackId(''); setOutcome('success'); setModal('durable-callback') }}>
                      Send callback
                    </Button>
                    <Button onClick={() => { setErrorType(''); setModal('durable-stop') }}>
                      Stop
                    </Button>
                  </SpaceBetween>
                }
              >
                {selected.execution.DurableExecutionName || selected.execution.DurableExecutionArn}
              </Header>
            }
          >
            <SpaceBetween size="m">
              <ColumnLayout columns={3} variant="text-grid">
                <Box>
                  <Box variant="awsui-key-label">Status</Box>
                  {selected.execution.Status}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Function ARN</Box>
                  <span className="mono">{selected.execution.FunctionArn}</span>
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Start timestamp</Box>
                  {stamp(selected.execution.StartTimestamp)}
                </Box>
              </ColumnLayout>
              {stateResult && (
                <Table
                  items={stateResult}
                  trackBy={(item) => item.Id}
                  header={<Header variant="h4" counter={`(${stateResult.length})`}>Operations</Header>}
                  columnDefinitions={[
                    { id: 'id', header: 'Id', cell: (item) => item.Id },
                    { id: 'type', header: 'Type', cell: (item) => item.Type },
                    { id: 'status', header: 'Status', cell: (item) => item.Status },
                  ]}
                />
              )}
              <Table
                items={selected.history}
                trackBy={(item, index) => `${item.EventId}-${index}`}
                header={<Header variant="h4" counter={`(${selected.history.length})`}>History</Header>}
                columnDefinitions={[
                  { id: 'id', header: 'Event id', cell: (item) => item.EventId, width: 100 },
                  { id: 'type', header: 'Event type', cell: (item) => item.EventType },
                  { id: 'timestamp', header: 'Timestamp', cell: (item) => stamp(item.EventTimestamp) },
                ]}
              />
            </SpaceBetween>
          </Container>
        )}
      </SpaceBetween>
      <Modal
        visible={modal === 'durable-stop'}
        onDismiss={() => setModal('')}
        header="Stop durable execution"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={stop}>Stop</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Error type">
          <Input value={errorType} onChange={({ detail }) => setErrorType(detail.value)} />
        </FormField>
      </Modal>
      <Modal
        visible={modal === 'durable-state'}
        onDismiss={() => setModal('')}
        header="Read durable execution state"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={fetchState}>Read state</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Checkpoint token" description="The token returned by the invocation or checkpoint.">
          <Input value={token} onChange={({ detail }) => setToken(detail.value)} />
        </FormField>
      </Modal>
      <Modal
        visible={modal === 'durable-checkpoint'}
        onDismiss={() => setModal('')}
        header="Checkpoint durable execution"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={checkpoint}>Checkpoint</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Checkpoint token">
            <Input value={token} onChange={({ detail }) => setToken(detail.value)} />
          </FormField>
          <FormField label="Operation updates (JSON array)">
            <Textarea value={updates} rows={6} onChange={({ detail }) => setUpdates(detail.value)} />
          </FormField>
        </SpaceBetween>
      </Modal>
      <Modal
        visible={modal === 'durable-callback'}
        onDismiss={() => setModal('')}
        header="Send durable execution callback"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={sendCallback}>Send callback</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Callback ID">
            <Input value={callbackId} onChange={({ detail }) => setCallbackId(detail.value)} />
          </FormField>
          <FormField label="Outcome">
            <Select
              selectedOption={{ label: outcome, value: outcome }}
              onChange={({ detail }) => setOutcome(detail.selectedOption.value)}
              options={['success', 'failure', 'heartbeat'].map((value) => ({ label: value, value }))}
            />
          </FormField>
          {outcome === 'success' && (
            <FormField label="Result">
              <Textarea value={result} rows={4} onChange={({ detail }) => setResult(detail.value)} />
            </FormField>
          )}
          {outcome === 'failure' && (
            <FormField label="Error type">
              <Input value={errorType} onChange={({ detail }) => setErrorType(detail.value)} />
            </FormField>
          )}
        </SpaceBetween>
      </Modal>
    </Container>
  )
}

function ConfigurationTab({
  section,
  onSection,
  config,
  policy,
  resourcePolicy,
  tags,
  url,
  urlConfigs,
  concurrency,
  provisioned,
  recursion,
  codeSigning,
  eventInvoke,
  eventInvokeList,
  triggers,
  busy,
  onModal,
  onTriggerDetail,
  onRemoveConcurrency,
  onDeleteUrl,
  onRemoveTag,
  onDeleteTrigger,
  onDeleteEventInvoke,
  onDetachSigning,
  onDeleteProvisioned,
  onDeleteResourcePolicy,
  onRemovePermission,
}) {
  const { meta } = useSession()
  const statements = policyStatements(policy?.Policy)
  const envVariables = Object.entries(config.Environment?.Variables || {})
  const tagRows = Object.entries(tags || {}).map(([key, value]) => ({ key, value }))
  const destinations = eventInvoke?.DestinationConfig || {}
  const destinationRows = [
    ['OnSuccess', destinations.OnSuccess?.Destination],
    ['OnFailure', destinations.OnFailure?.Destination],
  ].filter(([, destination]) => destination)

  const content = {
    general: (
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h2"
              actions={<Button onClick={() => onModal('general-config')}>Edit</Button>}
            >
              General configuration
            </Header>
          }
        >
          <ColumnLayout columns={3} variant="text-grid">
            <Box>
              <Box variant="awsui-key-label">Description</Box>
              {config.Description || '\u2014'}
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
              <Box variant="awsui-key-label">Ephemeral storage</Box>
              {megabytes(config.EphemeralStorage?.Size ?? 512)}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Timeout</Box>
              {config.Timeout === undefined ? '\u2014' : `${config.Timeout} seconds`}
            </Box>
            <Box>
              <Box variant="awsui-key-label">SnapStart</Box>
              {config.SnapStart?.OptimizationStatus || 'None'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Architecture</Box>
              {(config.Architectures || []).join(', ') || '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">State</Box>
              {stateOf(config.State)}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Execution role</Box>
              <span className="mono">{config.Role || '\u2014'}</span>
            </Box>
            <Box>
              <Box variant="awsui-key-label">Last modified</Box>
              {stamp(config.LastModified)}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Package type</Box>
              {config.PackageType || 'Zip'}
            </Box>
          </ColumnLayout>
        </Container>
      </SpaceBetween>
    ),
    triggers: (
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${triggers.length})`}
            actions={<Button onClick={() => onModal('trigger')}>Add trigger</Button>}
          >
            Triggers
          </Header>
        }
      >
        <TableScroll minWidth={760} label="Triggers">
          <Table
            items={triggers}
            trackBy={(item) => item.UUID}
            columnDefinitions={[
              { id: 'source', header: 'Trigger', cell: (item) => item.EventSourceArn || '\u2014' },
              { id: 'batch', header: 'Batch size', cell: (item) => item.BatchSize ?? '\u2014', width: 100 },
              { id: 'state', header: 'State', cell: (item) => item.State || 'Enabled', width: 110 },
              {
                id: 'actions',
                header: '',
                width: 190,
                cell: (item) => (
                  <div className="table-actions">
                    <Button variant="inline-link" onClick={() => onTriggerDetail(item)}>
                      Details
                    </Button>
                    <Button variant="inline-link" onClick={() => onModal('trigger-edit', item)}>
                      Edit
                    </Button>
                    <Button variant="inline-link" onClick={() => onDeleteTrigger(item)} loading={busy}>
                      Delete
                    </Button>
                  </div>
                ),
              },
            ]}
            empty={<Box textAlign="center">No triggers. An event source mapping feeds a queue or stream into the function.</Box>}
          />
        </TableScroll>
      </Container>
    ),
    permissions: (
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Execution role</Header>}>
          <Box>
            <Box variant="awsui-key-label">Role name</Box>
            <span className="mono">{config.Role || '\u2014'}</span>
          </Box>
        </Container>
        <Container
          header={
            <Header
              variant="h2"
              counter={`(${statements.length})`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button onClick={() => onModal('permission')}>Add permission</Button>
                  <Button onClick={onRemovePermission} loading={busy}>
                    Remove statement
                  </Button>
                </SpaceBetween>
              }
            >
              Resource-based policy statements
            </Header>
          }
        >
          {statements.length ? (
            <PolicyStatements
              statements={statements}
              minWidth={760}
              empty={<Box textAlign="center">No statement.</Box>}
            />
          ) : (
            <Box color="text-body-secondary">No statement on this function.</Box>
          )}
        </Container>
        <Container
          header={
            <Header
              variant="h2"
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button onClick={() => onModal('resource-policy')}>Edit policy</Button>
                  <Button onClick={onDeleteResourcePolicy} disabled={!resourcePolicy} loading={busy}>
                    Delete policy
                  </Button>
                </SpaceBetween>
              }
            >
              Resource policy (2026-07-09)
            </Header>
          }
        >
          {resourcePolicy?.Policy ? (
            <pre className="result-body">{resourcePolicy.Policy}</pre>
          ) : (
            <Box color="text-body-secondary">No resource policy stored for this function.</Box>
          )}
        </Container>
      </SpaceBetween>
    ),
    destinations: (
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${destinationRows.length})`}
            actions={<Button onClick={() => onModal('event-invoke')}>Add destination</Button>}
          >
            Destinations
          </Header>
        }
      >
        {destinationRows.length ? (
          <TableScroll minWidth={520} label="Destinations">
            <Table
              items={destinationRows.map(([type, destination]) => ({ type, destination }))}
              trackBy={(item) => item.type}
              columnDefinitions={[
                { id: 'condition', header: 'Condition', cell: (item) => item.type },
                { id: 'destination', header: 'Destination', cell: (item) => item.destination },
              ]}
            />
          </TableScroll>
        ) : (
          <Box textAlign="center" color="text-body-secondary">
            No destinations. Asynchronous invocation destinations send success and failure events to a queue or topic.
          </Box>
        )}
      </Container>
    ),
    'function-url': (
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h2"
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button onClick={() => onModal('url')}>{url ? 'Edit' : 'Create function URL'}</Button>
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
          {url ? (
            <ColumnLayout columns={3} variant="text-grid">
              <Box>
                <Box variant="awsui-key-label">Function URL</Box>
                <CopyValue value={lambdaFunctionUrl(meta, url.FunctionUrl)} label="function URL" />
              </Box>
              <Box>
                <Box variant="awsui-key-label">Auth type</Box>
                {url.AuthType}
              </Box>
              <Box>
                <Box variant="awsui-key-label">Invoke mode</Box>
                {url.InvokeMode || 'BUFFERED'}
              </Box>
            </ColumnLayout>
          ) : (
            <Box textAlign="center" color="text-body-secondary">
              No Function URL. No Function URL is configured.
            </Box>
          )}
        </Container>
        <Container header={<Header variant="h2" counter={`(${urlConfigs.length})`}>Function URL configurations</Header>}>
          <TableScroll minWidth={560} label="Function URL configurations">
            <Table
              items={urlConfigs}
              trackBy={(item) => item.FunctionUrl || item.FunctionArn}
              columnDefinitions={[
                { id: 'url', header: 'Function URL', cell: (item) => <CopyValue value={lambdaFunctionUrl(meta, item.FunctionUrl)} label="function URL" /> },
                { id: 'auth', header: 'Auth type', cell: (item) => item.AuthType, width: 120 },
                { id: 'mode', header: 'Invoke mode', cell: (item) => item.InvokeMode || 'BUFFERED', width: 140 },
                { id: 'created', header: 'Created', cell: (item) => stamp(item.CreationTime) },
              ]}
              empty={<Box textAlign="center">No Function URL configurations.</Box>}
            />
          </TableScroll>
        </Container>
      </SpaceBetween>
    ),
    environment: (
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${envVariables.length})`}
            actions={<Button onClick={() => onModal('env')}>Edit</Button>}
          >
            Environment variables
          </Header>
        }
      >
        <SpaceBetween size="s">
          <Box color="text-body-secondary" fontSize="body-s">
            The environment variables below are encrypted at rest with the default Lambda service key.
          </Box>
          <TableScroll minWidth={480} label="Environment variables">
            <Table
              items={envVariables.map(([key, value]) => ({ key, value }))}
              trackBy={(item) => item.key}
              columnDefinitions={[
                { id: 'key', header: 'Key', cell: (item) => item.key },
                { id: 'value', header: 'Value', cell: (item) => <span className="mono">{item.value}</span> },
              ]}
              empty={<Box textAlign="center">No environment variables.</Box>}
            />
          </TableScroll>
        </SpaceBetween>
      </Container>
    ),
    tags: (
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${tagRows.length})`}
            actions={<Button onClick={() => onModal('tag')}>Add tag</Button>}
          >
            Tags
          </Header>
        }
      >
        <TableScroll minWidth={480} label="Tags">
          <Table
            items={tagRows}
            trackBy={(item) => item.key}
            columnDefinitions={[
              { id: 'key', header: 'Key', cell: (item) => item.key },
              { id: 'value', header: 'Value', cell: (item) => item.value || '\u2014' },
              {
                id: 'actions',
                header: '',
                width: 100,
                cell: (item) => (
                  <Button variant="inline-link" onClick={() => onRemoveTag(item.key)} loading={busy}>
                    Remove
                  </Button>
                ),
              },
            ]}
            empty={<Box textAlign="center">No tags on this function.</Box>}
          />
        </TableScroll>
      </Container>
    ),
    vpc: (
      <Container
        header={
          <Header variant="h2" actions={<Button onClick={() => onModal('vpc')}>Edit</Button>}>
            VPC
          </Header>
        }
      >
        {config.VpcConfig?.VpcId || (config.VpcConfig?.SubnetIds || []).length ? (
          <ColumnLayout columns={3} variant="text-grid">
            <Box>
              <Box variant="awsui-key-label">VPC</Box>
              {config.VpcConfig?.VpcId || '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Subnets</Box>
              {(config.VpcConfig?.SubnetIds || []).join(', ') || '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Security groups</Box>
              {(config.VpcConfig?.SecurityGroupIds || []).join(', ') || '\u2014'}
            </Box>
          </ColumnLayout>
        ) : (
          <Box textAlign="center" color="text-body-secondary">
            No VPC configuration. This function isn't connected to a VPC.
          </Box>
        )}
      </Container>
    ),
    rds: (
      <Container header={<Header variant="h2" counter="(0)">RDS databases</Header>}>
        <Box textAlign="center" color="text-body-secondary">
          No connected databases. This emulator does not model RDS Proxy database connections.
        </Box>
      </Container>
    ),
    monitoring: (
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h2"
              actions={<Button onClick={() => onModal('monitoring')}>Edit</Button>}
            >
              Logging configuration
            </Header>
          }
        >
          <ColumnLayout columns={3} variant="text-grid">
            <Box>
              <Box variant="awsui-key-label">Log destination</Box>
              <span className="mono">
                {config.LoggingConfig?.LogGroup || `/aws/lambda/${config.FunctionName || ''}`}
              </span>
            </Box>
            <Box>
              <Box variant="awsui-key-label">Log format</Box>
              {config.LoggingConfig?.LogFormat || 'Text'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Active tracing</Box>
              {config.TracingConfig?.Mode || 'PassThrough'}
            </Box>
          </ColumnLayout>
        </Container>
        <Container header={<Header variant="h2">Additional monitoring tools</Header>}>
          <ColumnLayout columns={3} variant="text-grid">
            <Box>
              <Box variant="awsui-key-label">Logs and metrics</Box>
              Enabled
            </Box>
            <Box>
              <Box variant="awsui-key-label">Lambda service traces</Box>
              {config.TracingConfig?.Mode === 'Active' ? 'Enabled' : 'Not enabled'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Application Signals</Box>
              Not enabled
            </Box>
            <Box>
              <Box variant="awsui-key-label">Lambda Insights enhanced monitoring</Box>
              Not enabled
            </Box>
            <Box>
              <Box variant="awsui-key-label">CloudTrail data events</Box>
              Not covered
            </Box>
          </ColumnLayout>
        </Container>
      </SpaceBetween>
    ),
    concurrency: (
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h2"
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button onClick={() => onModal('concurrency')}>Edit</Button>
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
              <Box variant="awsui-key-label">Function concurrency</Box>
              {concurrency === null || concurrency === undefined
                ? 'Use unreserved account concurrency'
                : `${concurrency} executions`}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Reserved concurrency</Box>
              {concurrency === null || concurrency === undefined ? '\u2014' : `${concurrency} executions`}
            </Box>
          </ColumnLayout>
        </Container>
        <Container
          header={
            <Header
              variant="h2"
              counter={`(${provisioned.length})`}
              actions={<Button onClick={() => onModal('provisioned')}>Add configuration</Button>}
            >
              Provisioned concurrency
            </Header>
          }
        >
          <TableScroll minWidth={620} label="Provisioned concurrency">
            <Table
              items={provisioned}
              trackBy={(item) => item.Qualifier}
              columnDefinitions={[
                { id: 'qualifier', header: 'Qualifier', cell: (item) => item.Qualifier || '\u2014' },
                { id: 'type', header: 'Type', cell: () => 'Provisioned' },
                {
                  id: 'requested',
                  header: 'Provisioned concurrency',
                  cell: (item) => item.RequestedProvisionedConcurrentExecutions ?? '\u2014',
                },
                { id: 'status', header: 'Status', cell: (item) => item.Status || '\u2014' },
                {
                  id: 'actions',
                  header: '',
                  width: 100,
                  cell: (item) => (
                    <Button
                      variant="inline-link"
                      onClick={() => onDeleteProvisioned(item.Qualifier)}
                      loading={busy}
                    >
                      Remove
                    </Button>
                  ),
                },
              ]}
              empty={<Box textAlign="center">No configurations.</Box>}
            />
          </TableScroll>
        </Container>
        <Container
          header={
            <Header variant="h2" actions={<Button onClick={() => onModal('recursion')}>Edit</Button>}>
              Recursive loop detection
            </Header>
          }
        >
          <Box>
            <Box variant="awsui-key-label">Recursion detection configuration</Box>
            {recursion === 'Allow' ? 'Allow recursive loops' : 'Terminate recursive loops'}
          </Box>
        </Container>
      </SpaceBetween>
    ),
    async: (
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h2"
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button onClick={() => onModal('event-invoke-update')}>Edit</Button>
                  <Button onClick={onDeleteEventInvoke} disabled={!eventInvoke} loading={busy}>
                    Delete
                  </Button>
                </SpaceBetween>
              }
            >
              Asynchronous invocation
            </Header>
          }
        >
          <ColumnLayout columns={3} variant="text-grid">
            <Box>
              <Box variant="awsui-key-label">Maximum event age</Box>
              {eventInvoke?.MaximumEventAgeInSeconds
                ? `${eventInvoke.MaximumEventAgeInSeconds} seconds`
                : 'Default (6 hours)'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Retry attempts</Box>
              {eventInvoke?.MaximumRetryAttempts ?? 'Default (2)'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Dead-letter queue</Box>
              {config.DeadLetterConfig?.TargetArn || 'None'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">On success destination</Box>
              {destinations.OnSuccess?.Destination || '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">On failure destination</Box>
              {destinations.OnFailure?.Destination || '\u2014'}
            </Box>
          </ColumnLayout>
        </Container>
        <Container
          header={<Header variant="h2" counter={`(${eventInvokeList.length})`}>Configurations across qualifiers</Header>}
        >
          <TableScroll minWidth={620} label="Asynchronous invocation configurations">
            <Table
              items={eventInvokeList}
              trackBy={(item) => item.FunctionArn}
              columnDefinitions={[
                { id: 'arn', header: 'Function ARN', cell: (item) => <span className="mono">{item.FunctionArn}</span> },
                { id: 'retries', header: 'Maximum retry attempts', cell: (item) => item.MaximumRetryAttempts ?? '\u2014' },
                { id: 'age', header: 'Maximum event age', cell: (item) => item.MaximumEventAgeInSeconds ?? '\u2014' },
                { id: 'modified', header: 'Last modified', cell: (item) => stamp(item.LastModified) },
              ]}
              empty={<Box textAlign="center">No asynchronous invocation configurations.</Box>}
            />
          </TableScroll>
        </Container>
      </SpaceBetween>
    ),
    'code-signing': (
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => onModal('code-signing')}>Edit</Button>
                {codeSigning?.CodeSigningConfigArn && (
                  <Button onClick={onDetachSigning} loading={busy}>
                    Detach
                  </Button>
                )}
              </SpaceBetween>
            }
          >
            Code signing configuration
          </Header>
        }
      >
        {codeSigning?.CodeSigningConfigArn ? (
          <Box>
            <Box variant="awsui-key-label">Code signing configuration ARN</Box>
            <span className="mono">{codeSigning.CodeSigningConfigArn}</span>
          </Box>
        ) : (
          <Box textAlign="center" color="text-body-secondary">
            No code signing configuration. Code signing isn't configured for this function.
          </Box>
        )}
      </Container>
    ),
    filesystems: (
      <Container header={<Header variant="h2">File systems</Header>}>
        {(config.FileSystemConfigs || []).length ? (
          <TableScroll minWidth={460} label="File systems">
            <Table
              items={config.FileSystemConfigs}
              trackBy={(item, index) => `${item.Arn}-${index}`}
              columnDefinitions={[
                { id: 'arn', header: 'ARN', cell: (item) => item.Arn || '\u2014' },
                { id: 'mount', header: 'Local mount path', cell: (item) => item.LocalMountPath || '\u2014' },
              ]}
            />
          </TableScroll>
        ) : (
          <Box textAlign="center" color="text-body-secondary">
            No file systems. The emulator stores FileSystemConfigs but does not mount EFS or S3 file systems.
          </Box>
        )}
      </Container>
    ),
    statemachines: (
      <Container header={<Header variant="h2" counter="(0)">State machines</Header>}>
        <Box textAlign="center" color="text-body-secondary">
          No state machines. Lambda-to-Step-Functions orchestration is not modelled by the emulator.
        </Box>
      </Container>
    ),
  }

  return (
    <Container>
      <div className="config-layout">
        <div
          role="navigation"
          aria-label="Configuration sections"
          className="config-section-nav"
        >
          <span className="awsui-key-label">Configuration</span>
          <SpaceBetween size="xxs">
            {SECTIONS.map(([id, label]) => (
              <Button
                key={id}
                variant={section === id ? 'primary' : 'link'}
                onClick={() => onSection(id)}
              >
                {label}
              </Button>
            ))}
          </SpaceBetween>
        </div>
        <div className="config-section-content">{content[section] || content.general}</div>
      </div>
    </Container>
  )
}

function AliasesTab({ aliases, busy, onCreate, onUpdate, onDelete }) {
  return (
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
        { id: 'name', header: 'Name', cell: (item) => item.Name, width: 170 },
        { id: 'version', header: 'Versions', cell: (item) => item.FunctionVersion || '\u2014', width: 130 },
        { id: 'description', header: 'Description', cell: (item) => item.Description || '\u2014' },
        {
          id: 'actions',
          header: '',
          width: 150,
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
        },
      ]}
      empty={<Box textAlign="center">No aliases. Publish a version, then point an alias at it.</Box>}
    />
  )
}

function VersionsTab({ versions, aliases, busy, onPublish, onDelete }) {
  const published = versions.filter((entry) => entry.Version && entry.Version !== '$LATEST')
  return (
    <Table
      items={published}
      trackBy={(item) => item.Version}
      header={
        <Header
          counter={`(${published.length})`}
          actions={<Button variant="primary" onClick={onPublish}>Publish new version</Button>}
        >
          Versions
        </Header>
      }
      columnDefinitions={[
        { id: 'version', header: 'Version', cell: (item) => item.Version, width: 100 },
        {
          id: 'aliases',
          header: 'Aliases',
          cell: (item) =>
            aliases
              .filter((alias) => alias.FunctionVersion === item.Version)
              .map((alias) => alias.Name)
              .join(', ') || '\u2014',
        },
        { id: 'description', header: 'Description', cell: (item) => item.Description || '\u2014' },
        { id: 'modified', header: 'Last modified', cell: (item) => stamp(item.LastModified), width: 190 },
        { id: 'arch', header: 'Architecture', cell: (item) => (item.Architectures || []).join(', ') || '\u2014', width: 130 },
        {
          id: 'actions',
          header: '',
          width: 100,
          cell: (item) => (
            <Button variant="inline-link" onClick={() => onDelete(item)} loading={busy}>
              Delete
            </Button>
          ),
        },
      ]}
      empty={<Box textAlign="center">No published versions yet.</Box>}
    />
  )
}

function VersionModal({ visible, busy, onClose, onPublish }) {
  const [description, setDescription] = useState('')
  useEffect(() => {
    if (visible) setDescription('')
  }, [visible])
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
            ? `Published versions: ${versions
                .filter((entry) => entry.Version !== '$LATEST')
                .map((entry) => entry.Version)
                .join(', ')}.`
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
  const [invokeMode, setInvokeMode] = useState(current?.InvokeMode || 'BUFFERED')
  useEffect(() => {
    if (visible) {
      setAuthType(current?.AuthType || 'NONE')
      setInvokeMode(current?.InvokeMode || 'BUFFERED')
    }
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
            <Button
              variant="primary"
              loading={busy}
              onClick={() => onSave({ AuthType: authType, InvokeMode: invokeMode })}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Auth type" description="NONE is public; AWS_IAM signs with SigV4.">
          <Input value={authType} onChange={({ detail }) => setAuthType(detail.value.toUpperCase())} />
        </FormField>
        <FormField label="Invoke mode" description="BUFFERED or RESPONSE_STREAM.">
          <Input value={invokeMode} onChange={({ detail }) => setInvokeMode(detail.value.toUpperCase())} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function TriggerModal({ visible, busy, onClose, onSave }) {
  if (!visible) return null
  return <TriggerModalForm busy={busy} onClose={onClose} onSave={onSave} />
}

function TriggerModalForm({ busy, onClose, onSave }) {
  const { region } = useSession()
  const sqsRows = useBrowseRows('sqs', region)
  const streamRows = useBrowseRows('kinesis', region)
  const [source, setSource] = useState('')
  const [batch, setBatch] = useState('10')
  const [window, setWindow] = useState('')
  const options = [...queueOptions(sqsRows), ...streamOptions(streamRows)]
  return (
    <Modal
      visible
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
              onClick={() =>
                onSave({
                  EventSourceArn: source.trim(),
                  BatchSize: batch,
                  MaximumBatchingWindowInSeconds: window,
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
        <ResourceArnPicker
          label="Event source ARN"
          description="An SQS queue, Kinesis stream or DynamoDB stream. Choose an account resource or type an ARN."
          value={source}
          onChange={setSource}
          options={options}
          placeholder="Choose an SQS queue or Kinesis stream"
          empty="No SQS queues or Kinesis streams exist in this account and Region."
          inputPlaceholder="arn:aws:sqs:…"
        />
        <FormField label="Batch size">
          <Input type="number" value={batch} onChange={({ detail }) => setBatch(detail.value)} />
        </FormField>
        <FormField label="Batching window (seconds)">
          <Input type="number" value={window} onChange={({ detail }) => setWindow(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function TriggerEditModal({ visible, busy, initial, onClose, onSave }) {
  const [batch, setBatch] = useState('')
  const [window, setWindow] = useState('')
  const [enabled, setEnabled] = useState(true)
  useEffect(() => {
    if (visible) {
      setBatch(String(initial?.BatchSize ?? ''))
      setWindow(String(initial?.MaximumBatchingWindowInSeconds ?? ''))
      setEnabled(initial?.State !== 'Disabled')
    }
  }, [visible, initial])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={`Edit trigger ${initial?.UUID || ''}`}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() =>
                onSave({
                  BatchSize: batch,
                  MaximumBatchingWindowInSeconds: window,
                  Enabled: enabled,
                })
              }
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Batch size">
          <Input type="number" value={batch} onChange={({ detail }) => setBatch(detail.value)} />
        </FormField>
        <FormField label="Batching window (seconds)">
          <Input type="number" value={window} onChange={({ detail }) => setWindow(detail.value)} />
        </FormField>
        <Checkbox checked={enabled} onChange={({ detail }) => setEnabled(detail.checked)}>
          Enabled
        </Checkbox>
      </SpaceBetween>
    </Modal>
  )
}

function TriggerDetailModal({ visible, detail, onClose }) {
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={`Trigger ${detail?.UUID || ''}`}
      footer={
        <Box float="right">
          <Button onClick={onClose}>Close</Button>
        </Box>
      }
    >
      {detail ? (
        <ColumnLayout columns={2} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Event source ARN</Box>
            <span className="mono">{detail.EventSourceArn || '\u2014'}</span>
          </Box>
          <Box>
            <Box variant="awsui-key-label">Function ARN</Box>
            <span className="mono">{detail.FunctionArn || '\u2014'}</span>
          </Box>
          <Box>
            <Box variant="awsui-key-label">State</Box>
            {detail.State || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Batch size</Box>
            {detail.BatchSize ?? '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Last modified</Box>
            {stamp(detail.LastModified)}
          </Box>
        </ColumnLayout>
      ) : (
        <Box color="text-body-secondary">No trigger details.</Box>
      )}
    </Modal>
  )
}

function TagModal({ visible, busy, onClose, onSave }) {
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  useEffect(() => {
    if (visible) {
      setKey('')
      setValue('')
    }
  }, [visible])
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
  useEffect(() => {
    if (visible) {
      setStatement('')
      setAction('lambda:InvokeFunction')
      setPrincipal('*')
    }
  }, [visible])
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
  useEffect(() => {
    if (visible) setStatement('')
  }, [visible])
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

function UpdateCodeModal({ visible, busy, config, onClose, onSave }) {
  const [files, setFiles] = useState([])
  const [imageUri, setImageUri] = useState(config.ImageUri || '')
  const [publish, setPublish] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (visible) {
      setFiles([])
      setImageUri(config.ImageUri || '')
      setPublish(false)
      setError('')
    }
  }, [visible, config.ImageUri])
  const image = config.PackageType === 'Image'

  const submit = async () => {
    setError('')
    try {
      if (image) {
        if (!imageUri.trim()) return
        await onSave({ ImageUri: imageUri.trim() })
        return
      }
      if (!files.length) return
      const zip = await readBase64(files[0])
      await onSave({ ZipFile: zip, Publish: publish })
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Update function code"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={image ? !imageUri.trim() : !files.length}
              onClick={submit}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {error && <Alert type="error">{error}</Alert>}
        {image ? (
          <FormField label="Container image URI">
            <Input value={imageUri} onChange={({ detail }) => setImageUri(detail.value)} />
          </FormField>
        ) : (
          <FileUpload
            value={files}
            onChange={({ detail }) => setFiles(detail.value)}
            accept=".zip,application/zip"
            showFileSize
            constraintText="One zip archive, sent as base64 to UpdateFunctionCode."
            i18nStrings={{
              uploadButtonText: () => 'Upload zip',
              dropzoneText: () => 'Drop a zip file here, or choose one',
              removeFileAriaLabel: (index) => `Remove file ${index + 1}`,
              limitShowFewer: 'Show fewer files',
              limitShowMore: 'Show more files',
              errorIconAriaLabel: 'Error',
              warningIconAriaLabel: 'Warning',
            }}
          />
        )}
        <Checkbox checked={publish} onChange={({ detail }) => setPublish(detail.checked)}>
          Publish a version
        </Checkbox>
      </SpaceBetween>
    </Modal>
  )
}

function GeneralConfigModal({ visible, busy, config, onClose, onSave }) {
  const [description, setDescription] = useState('')
  const [memory, setMemory] = useState('128')
  const [timeout, setTimeoutValue] = useState('3')
  const [ephemeral, setEphemeral] = useState('512')
  useEffect(() => {
    if (visible) {
      setDescription(config.Description || '')
      setMemory(String(config.MemorySize ?? 128))
      setTimeoutValue(String(config.Timeout ?? 3))
      setEphemeral(String(config.EphemeralStorage?.Size ?? 512))
    }
  }, [visible, config])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Edit general configuration"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() =>
                onSave({
                  Description: description,
                  MemorySize: memory,
                  Timeout: timeout,
                  EphemeralStorageSize: ephemeral,
                })
              }
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Description">
          <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
        </FormField>
        <FormField label="Memory (MB)">
          <Input type="number" value={memory} onChange={({ detail }) => setMemory(detail.value)} />
        </FormField>
        <FormField label="Timeout (seconds)">
          <Input type="number" value={timeout} onChange={({ detail }) => setTimeoutValue(detail.value)} />
        </FormField>
        <FormField label="Ephemeral storage (MB)">
          <Input type="number" value={ephemeral} onChange={({ detail }) => setEphemeral(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function RuntimeSettingsModal({ visible, busy, config, onClose, onSave }) {
  const [runtime, setRuntime] = useState(RUNTIMES[0])
  const [handler, setHandler] = useState('')
  useEffect(() => {
    if (visible) {
      setRuntime(
        RUNTIMES.find((option) => option.value === config.Runtime) || {
          label: config.Runtime || 'python3.12',
          value: config.Runtime || 'python3.12',
        },
      )
      setHandler(config.Handler || '')
    }
  }, [visible, config.Runtime, config.Handler])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Edit runtime settings"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() => onSave({ Runtime: runtime.value, Handler: handler })}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Runtime">
          <Select
            selectedOption={runtime}
            onChange={({ detail }) => setRuntime(detail.selectedOption)}
            options={RUNTIMES}
          />
        </FormField>
        <FormField label="Handler">
          <Input value={handler} onChange={({ detail }) => setHandler(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function TextConfigModal({ visible, busy, title, label, initial, description, onClose, onSave }) {
  const [value, setValue] = useState(initial)
  useEffect(() => {
    if (visible) setValue(initial)
  }, [visible, initial])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={title}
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
      <FormField label={label} description={description}>
        <Textarea value={value} rows={6} onChange={({ detail }) => setValue(detail.value)} />
      </FormField>
    </Modal>
  )
}

function VpcModal({ visible, busy, config, onClose, onSave }) {
  const { region } = useSession()
  const [vpc, setVpc] = useState('')
  const [subnets, setSubnets] = useState('')
  const [groups, setGroups] = useState('')
  const ec2Rows = useBrowseRows('ec2', region)
  useEffect(() => {
    if (visible) {
      setVpc(config.VpcConfig?.VpcId || '')
      setSubnets((config.VpcConfig?.SubnetIds || []).join(', '))
      setGroups((config.VpcConfig?.SecurityGroupIds || []).join(', '))
    }
  }, [visible, config])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Edit VPC"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() => onSave({ SubnetIds: subnets, SecurityGroupIds: groups })}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <ResourceSelect
          label="VPC ID"
          value={vpc}
          onChange={setVpc}
          options={vpcOptions(ec2Rows)}
          placeholder="Choose a VPC"
          description="Filters the subnets to this VPC. The function joins the VPC through its subnets."
          empty="No VPCs exist in this account and Region."
        />
        <ResourceMultiSelect
          label="Subnet IDs"
          value={subnets}
          onChange={setSubnets}
          options={subnetOptions(ec2Rows, vpc)}
          placeholder="Choose subnets"
          constraintText="Choose at least one subnet."
          empty="No subnets exist in this account and Region."
        />
        <ResourceMultiSelect
          label="Security group IDs"
          value={groups}
          onChange={setGroups}
          options={securityGroupOptions(ec2Rows)}
          placeholder="Choose security groups"
          empty="No security groups exist in this account and Region."
        />
      </SpaceBetween>
    </Modal>
  )
}

function MonitoringConfigModal({ visible, busy, config, onClose, onSave }) {
  const { region } = useSession()
  const [logGroup, setLogGroup] = useState('')
  const [logFormat, setLogFormat] = useState('Text')
  const [tracing, setTracing] = useState('PassThrough')
  const logRows = useBrowseRows('logs', region)
  useEffect(() => {
    if (visible) {
      setLogGroup(config.LoggingConfig?.LogGroup || '')
      setLogFormat(config.LoggingConfig?.LogFormat || 'Text')
      setTracing(config.TracingConfig?.Mode || 'PassThrough')
    }
  }, [visible, config])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Edit monitoring and operations tools"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() =>
                onSave({
                  LogGroup: logGroup,
                  LogFormat: logFormat,
                  TracingMode: tracing,
                })
              }
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <ResourceSelect
          label="Log group"
          value={logGroup}
          onChange={setLogGroup}
          options={logGroupOptions(logRows)}
          placeholder="Choose a log group"
          description="The CloudWatch Logs group the function writes to."
          empty="No log groups exist in this account and Region."
        />
        <FormField label="Log format" description="Text or JSON.">
          <Input value={logFormat} onChange={({ detail }) => setLogFormat(detail.value.toUpperCase())} />
        </FormField>
        <FormField label="Tracing mode" description="PassThrough or Active.">
          <Input value={tracing} onChange={({ detail }) => setTracing(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function RecursionModal({ visible, busy, current, onClose, onSave }) {
  const [value, setValue] = useState(current || 'Terminate')
  useEffect(() => {
    if (visible) setValue(current || 'Terminate')
  }, [visible, current])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Edit recursive loop detection"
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
      <FormField label="Recursion detection configuration">
        <RadioGroup
          value={value}
          onChange={({ detail }) => setValue(detail.value)}
          items={[
            { label: 'Terminate recursive loops', value: 'Terminate' },
            { label: 'Allow recursive loops', value: 'Allow' },
          ]}
        />
      </FormField>
    </Modal>
  )
}

function ProvisionedModal({ visible, busy, versions, onClose, onSave }) {
  const [qualifier, setQualifier] = useState('$LATEST')
  const [count, setCount] = useState('1')
  useEffect(() => {
    if (visible) {
      setQualifier('$LATEST')
      setCount('1')
    }
  }, [visible])
  const published = versions
    .filter((entry) => entry.Version && entry.Version !== '$LATEST')
    .map((entry) => entry.Version)
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Add provisioned concurrency configuration"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!qualifier.trim() || !count.trim()}
              onClick={() =>
                onSave({
                  Qualifier: qualifier.trim(),
                  ProvisionedConcurrentExecutions: count.trim(),
                })
              }
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField
          label="Qualifier"
          description={`$LATEST or a published version (${published.join(', ') || 'none yet'}).`}
        >
          <Input value={qualifier} onChange={({ detail }) => setQualifier(detail.value)} />
        </FormField>
        <FormField label="Provisioned concurrency">
          <Input type="number" value={count} onChange={({ detail }) => setCount(detail.value)} />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function EventInvokeConfigModal({ visible, busy, current, onClose, onSave }) {
  if (!visible) return null
  return (
    <EventInvokeConfigModalForm busy={busy} current={current} onClose={onClose} onSave={onSave} />
  )
}

function EventInvokeConfigModalForm({ busy, current, onClose, onSave }) {
  const { region } = useSession()
  const sqsRows = useBrowseRows('sqs', region)
  const topicRows = useBrowseRows('sns', region)
  const functionRows = useBrowseRows('lambda', region)
  const busRows = useBrowseRows('events', region)
  const destinationOptions = [
    ...queueOptions(sqsRows),
    ...topicOptions(topicRows),
    ...functionOptions(functionRows),
    ...busOptions(busRows),
  ]
  const [retries, setRetries] = useState(String(current?.MaximumRetryAttempts ?? ''))
  const [age, setAge] = useState(String(current?.MaximumEventAgeInSeconds ?? ''))
  const [onSuccess, setOnSuccess] = useState(
    current?.DestinationConfig?.OnSuccess?.Destination || '',
  )
  const [onFailure, setOnFailure] = useState(
    current?.DestinationConfig?.OnFailure?.Destination || '',
  )
  const ready =
    retries.trim() || age.trim() || onSuccess.trim() || onFailure.trim()
  return (
    <Modal
      visible
      onDismiss={onClose}
      header="Asynchronous invocation configuration"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!ready}
              onClick={() =>
                onSave({
                  MaximumRetryAttempts: retries,
                  MaximumEventAgeInSeconds: age,
                  OnSuccessDestination: onSuccess,
                  OnFailureDestination: onFailure,
                })
              }
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Maximum retry attempts">
          <Input type="number" value={retries} onChange={({ detail }) => setRetries(detail.value)} />
        </FormField>
        <FormField label="Maximum event age (seconds)">
          <Input type="number" value={age} onChange={({ detail }) => setAge(detail.value)} />
        </FormField>
        <ResourceArnPicker
          label="On success destination ARN"
          description="An SQS queue, SNS topic, Lambda function or EventBridge event bus. Choose a resource or type an ARN."
          value={onSuccess}
          onChange={setOnSuccess}
          options={destinationOptions}
          placeholder="Choose a destination"
          empty="No queues, topics, functions or event buses exist in this account and Region."
          inputPlaceholder="arn:aws:sqs:…"
        />
        <ResourceArnPicker
          label="On failure destination ARN"
          description="An SQS queue, SNS topic, Lambda function or EventBridge event bus. Choose a resource or type an ARN."
          value={onFailure}
          onChange={setOnFailure}
          options={destinationOptions}
          placeholder="Choose a destination"
          empty="No queues, topics, functions or event buses exist in this account and Region."
          inputPlaceholder="arn:aws:sqs:…"
        />
      </SpaceBetween>
    </Modal>
  )
}

function CodeSigningModal({ visible, busy, current, onClose, onSave }) {
  const [arn, setArn] = useState(current || '')
  useEffect(() => {
    if (visible) setArn(current || '')
  }, [visible, current])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Edit code signing configuration"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!arn.trim()}
              onClick={() => onSave(arn.trim())}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <FormField label="Code signing configuration ARN" constraintText="Required">
        <Input value={arn} onChange={({ detail }) => setArn(detail.value)} />
      </FormField>
    </Modal>
  )
}

function ResourcePolicyModal({ visible, busy, current, onClose, onSave }) {
  const [policy, setPolicy] = useState('')
  useEffect(() => {
    if (visible) setPolicy(current?.Policy || '')
  }, [visible, current])
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header="Edit resource policy"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!policy.trim()}
              onClick={() => onSave(policy)}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <PolicyEditor
        value={policy}
        onChange={setPolicy}
        label="Policy document"
        description="JSON with a Statement array and the function's ARN as Resource."
        rows={12}
        mode="resource"
      />
    </Modal>
  )
}
