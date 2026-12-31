// API Gateway: v2 HTTP/WebSocket APIs and v1 REST APIs with routes, integrations, stages and deployments.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import KeyValueEditor from '../components/KeyValueEditor'
import { emptyTagRows, filledTagRows, tagRowsToText } from '../tags'
import { ResourceSelect, useBrowseRows } from '../components/ResourcePicker'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { executeApiUrl } from '../gatewayUrls'
import CopyValue from '../components/CopyValue'

// A refusal from the emulator is a result on these pages: read `ok` rather than catching the status.
const run = (payload) => api.exec(payload, { keepErrors: true })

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
  if (value === undefined || value === null || value === '') return '\u2014'
  const number = Number(value)
  if (!Number.isNaN(number) && /^[0-9.]+$/.test(String(value))) {
    const millis = number < 1e12 ? number * 1000 : number
    return `${new Date(millis).toISOString().replace('T', ' ').slice(0, 19)} UTC`
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return String(value)
  return `${parsed.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

function functionName(uri) {
  const match = /:function:([^:/]+)/.exec(String(uri || ''))
  return match ? match[1] : ''
}

function arnFor(kind, region, id) {
  return kind === 'v2'
    ? `arn:aws:apigateway:${region}::/apis/${id}`
    : `arn:aws:apigateway:${region}::/restapis/${id}`
}

function stageUrl(meta, apiId, stageName) {
  if (!stageName) return ''
  return executeApiUrl(meta, apiId, stageName)
}

// A v2 stage's address is the gateway's path form; v1 has no endpoint field, so it is the same path.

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

const option = (label, value) => ({ label, value })

function selectOption(options, value) {
  if (value === undefined || value === null || value === '') return null
  return options.find((item) => item.value === value) || option(String(value), String(value))
}

function FormModal({
  visible,
  title,
  busy,
  onClose,
  onSubmit,
  submitLabel = 'Save',
  canSubmit = true,
  children,
}) {
  if (!visible) return null
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={title}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!canSubmit}
              onClick={onSubmit}
            >
              {submitLabel}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">{children}</SpaceBetween>
    </Modal>
  )
}

function ConfirmModal({ visible, title, body, busy, action = 'Delete', onClose, onSave }) {
  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={title}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={onSave}>
              {action}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <Box>{body}</Box>
    </Modal>
  )
}

export function APIGatewayApis() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({ apiType: 'HTTP', name: '', description: '' })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [v2, v1] = await Promise.all([
        run({ account, region, service: 'apigateway', operation: 'v2-get-apis', params: {} }),
        run({ account, region, service: 'apigateway', operation: 'v1-get-rest-apis', params: {} }),
      ])
      const problems = [
        reply(v2, 'read HTTP and WebSocket APIs'),
        reply(v1, 'read REST APIs'),
      ].filter(Boolean)
      const v2rows = (payloadOf(v2).items || []).map((entry) => ({
        key: `v2:${entry.apiId}`,
        kind: 'v2',
        id: entry.apiId,
        name: entry.name || entry.apiId,
        protocol: entry.protocolType || 'HTTP',
        endpoint: entry.apiEndpoint || '',
        created: entry.createdDate,
        api: entry,
      }))
      const v1rows = (payloadOf(v1).item || []).map((entry) => ({
        key: `v1:${entry.id}`,
        kind: 'v1',
        id: entry.id,
        name: entry.name || entry.id,
        protocol: 'REST',
        endpoint: '',
        created: entry.createdDate,
        api: entry,
      }))
      setRows([...v2rows, ...v1rows])
      setError(problems.join(' '))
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
    setBusy(true)
    try {
      const params = { name: form.name.trim(), description: form.description }
      const operation = form.apiType === 'REST' ? 'v1-create-rest-api' : 'v2-create-api'
      if (form.apiType !== 'REST') params.protocolType = form.apiType
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation,
        params,
      })
      if (!answer.ok) {
        addFlash('error', reply(answer, 'create the API'))
        return
      }
      addFlash('success', 'API created.')
      setModal(null)
      setForm({ apiType: 'HTTP', name: '', description: '' })
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    const target = modal?.api
    if (!target) return
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: target.kind === 'v2' ? 'v2-delete-api' : 'v1-delete-rest-api',
        params: target.kind === 'v2' ? { apiId: target.id } : { restApiId: target.id },
      })
      if (!answer.ok) {
        addFlash('error', reply(answer, 'delete the API'))
        return
      }
      addFlash('success', 'API deleted.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const protocolLabel = (value) => {
    if (value === 'HTTP') return 'HTTP API'
    if (value === 'WEBSOCKET') return 'WebSocket API'
    return 'REST API'
  }

  const apiTypes = [
    option('HTTP API (API Gateway v2)', 'HTTP'),
    option('WebSocket API (API Gateway v2)', 'WEBSOCKET'),
    option('REST API (API Gateway v1)', 'REST'),
  ]

  return (
    <Shell
      breadcrumbs={[
        { text: 'API Gateway', href: `/apigateway/home?region=${region}` },
        { text: 'APIs' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="HTTP and WebSocket APIs (v2) and REST APIs (v1) in this account and Region."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setForm({ apiType: 'HTTP', name: '', description: '' })
                    setModal({ kind: 'create' })
                  }}
                >
                  Create API
                </Button>
              </SpaceBetween>
            }
          >
            APIs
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
            tableId="apigateway-apis"
            items={rows}
            paginated
            itemNoun="APIs"
            preferencesTitle="API preferences"
            filterPlaceholder="Find an API by name or ID"
            loading={loading}
            loadingText="Reading APIs"
            trackBy={(item) => item.key}
            columnDefinitions={[
              {
                id: 'name',
                header: 'API name',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() =>
                      navigate(`/apigateway/apis/${item.id}?region=${region}`)
                    }
                  >
                    {item.name}
                  </Button>
                ),
                sortingField: 'name',
              },
              {
                id: 'protocol',
                header: 'Type',
                cell: (item) => protocolLabel(item.protocol),
                sortingField: 'protocol',
                width: 160,
              },
              {
                id: 'id',
                header: 'API ID',
                cell: (item) => <span className="mono">{item.id}</span>,
                sortingField: 'id',
                width: 140,
              },
              {
                id: 'endpoint',
                header: 'Endpoint',
                cell: (item) => <CopyValue value={item.endpoint} label="endpoint URL" />,
                sortingField: 'endpoint',
              },
              {
                id: 'created',
                header: 'Created',
                cell: (item) => stamp(item.created),
                sortingValue: (item) => item.created || '',
                width: 210,
              },
              {
                id: 'actions',
                header: '',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() => setModal({ kind: 'delete', api: item })}
                  >
                    Delete
                  </Button>
                ),
                width: 90,
              },
            ]}
            header={<Header counter={`(${rows.length})`}>APIs</Header>}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">No APIs in this account.</Box>
                  <Button iconName="refresh" onClick={load}>
                    Refresh
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
        </SpaceBetween>
      </ContentLayout>

      <FormModal
        visible={modal?.kind === 'create'}
        title="Create API"
        submitLabel="Create API"
        busy={busy}
        canSubmit={Boolean(form.name.trim())}
        onClose={() => setModal(null)}
        onSubmit={create}
      >
        <FormField label="API type">
          <Select
            selectedOption={selectOption(apiTypes, form.apiType)}
            options={apiTypes}
            onChange={({ detail }) =>
              setForm((current) => ({
                ...current,
                apiType: detail.selectedOption?.value || 'HTTP',
              }))
            }
          />
        </FormField>
        <FormField label="Name">
          <Input
            value={form.name}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, name: detail.value }))
            }
          />
        </FormField>
        <FormField label="Description">
          <Textarea
            value={form.description}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, description: detail.value }))
            }
          />
        </FormField>
      </FormModal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        title="Delete API"
        body={`Delete ${modal?.api?.name || 'this API'}? Its routes, integrations and stages go with it.`}
        busy={busy}
        onClose={() => setModal(null)}
        onSave={remove}
      />
    </Shell>
  )
}

export function APIGatewayApi() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { account, region, meta } = useSession()
  const [flash, addFlash] = useFlash()
  const [kind, setKind] = useState('')
  const [api, setApi] = useState(null)
  const [tab, setTab] = useState('')
  const [, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [edit, setEdit] = useState({ name: '', description: '', version: '' })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const v2 = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-get-api',
        params: { apiId: id },
      })
      if (v2.ok) {
        const found = payloadOf(v2)
        setKind('v2')
        setApi(found)
        setEdit({
          name: found.name || '',
          description: found.description || '',
          version: found.version || '',
        })
        setTab((current) => current || 'routes')
        setError('')
        return
      }
      const v1 = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v1-get-rest-api',
        params: { restApiId: id },
      })
      if (v1.ok) {
        const found = payloadOf(v1)
        setKind('v1')
        setApi(found)
        setEdit({
          name: found.name || '',
          description: found.description || '',
          version: found.version || '',
        })
        setTab((current) => current || 'resources')
        setError('')
        return
      }
      setApi(null)
      setKind('')
      setError(
        missing(v2) && missing(v1)
          ? `API ${id} was not found in this account.`
          : reply(v1, 'read this API'),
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

  const saveApi = async () => {
    setBusy(true)
    try {
      const answer =
        kind === 'v2'
          ? await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v2-update-api',
              params: {
                apiId: id,
                name: edit.name,
                description: edit.description,
                version: edit.version,
              },
            })
          : await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v1-update-rest-api',
              params: {
                restApiId: id,
                name: edit.name,
                description: edit.description,
              },
            })
      if (!answer.ok) {
        addFlash('error', reply(answer, 'update the API'))
        return
      }
      addFlash('success', 'API updated.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const deleteApi = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: kind === 'v2' ? 'v2-delete-api' : 'v1-delete-rest-api',
        params: kind === 'v2' ? { apiId: id } : { restApiId: id },
      })
      if (!answer.ok) {
        addFlash('error', reply(answer, 'delete the API'))
        return
      }
      navigate(`/apigateway/home?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  const apiArn = arnFor(kind, region, id)
  const endpoint =
    executeApiUrl(meta, id) ||
    (kind === 'v2'
      ? api?.apiEndpoint || '\u2014'
      : `https://${id}.execute-api.${region}.amazonaws.com`)

  const tabs =
    kind === 'v2'
      ? [
          {
            id: 'routes',
            label: 'Routes',
            content: <V2RoutesTab account={account} region={region} apiId={id} flash={addFlash} />,
          },
          {
            id: 'authorization',
            label: 'Authorization',
            content: <V2AuthorizationTab account={account} region={region} apiId={id} />,
          },
          {
            id: 'integrations',
            label: 'Integrations',
            content: (
              <V2IntegrationsTab
                account={account}
                region={region}
                apiId={id}
                flash={addFlash}
              />
            ),
          },
          {
            id: 'cors',
            label: 'CORS',
            content: (
              <V2CorsTab
                account={account}
                region={region}
                apiId={id}
                api={api}
                flash={addFlash}
                onChanged={load}
              />
            ),
          },
          {
            id: 'stages',
            label: 'Stages',
            content: (
              <V2StagesTab
                account={account}
                region={region}
                apiId={id}
                flash={addFlash}
              />
            ),
          },
          {
            id: 'deployments',
            label: 'Deployments',
            content: (
              <V2DeploymentsTab
                account={account}
                region={region}
                apiId={id}
                flash={addFlash}
              />
            ),
          },
          {
            id: 'tags',
            label: 'Tags',
            content: (
              <TagsTab
                account={account}
                region={region}
                kind="v2"
                id={id}
                flash={addFlash}
              />
            ),
          },
        ]
      : [
          {
            id: 'resources',
            label: 'Resources',
            content: (
              <V1ResourcesTab
                account={account}
                region={region}
                apiId={id}
                flash={addFlash}
              />
            ),
          },
          {
            id: 'authorization',
            label: 'Authorization',
            content: <V1AuthorizationTab account={account} region={region} apiId={id} />,
          },
          {
            id: 'stages',
            label: 'Stages',
            content: (
              <V1StagesTab
                account={account}
                region={region}
                apiId={id}
                flash={addFlash}
              />
            ),
          },
          {
            id: 'deployments',
            label: 'Deployments',
            content: (
              <V1DeploymentsTab
                account={account}
                region={region}
                apiId={id}
                flash={addFlash}
              />
            ),
          },
          {
            id: 'tags',
            label: 'Tags',
            content: (
              <TagsTab
                account={account}
                region={region}
                kind="v1"
                id={id}
                flash={addFlash}
              />
            ),
          },
        ]

  return (
    <Shell
      breadcrumbs={[
        { text: 'API Gateway', href: `/apigateway/home?region=${region}` },
        { text: 'APIs', href: `/apigateway/home?region=${region}` },
        { text: api?.name || id },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={
              api?.description ||
              `${kind === 'v2' ? (api?.protocolType === 'WEBSOCKET' ? 'WebSocket API' : 'HTTP API') : 'REST API'} in ${region}`
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  onClick={() => setModal({ kind: 'edit' })}
                  disabled={!api}
                >
                  Edit
                </Button>
                <Button
                  onClick={() => setModal({ kind: 'delete' })}
                  disabled={!api}
                >
                  Delete
                </Button>
              </SpaceBetween>
            }
          >
            {api?.name || id}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read this API">
              {error}
            </Alert>
          )}
          {api && (
            <Container header={<Header variant="h2">API details</Header>}>
              <ColumnLayout columns={3} variant="text-grid">
                <Box>
                  <Box variant="awsui-key-label">API ID</Box>
                  <span className="mono">{id}</span>
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Protocol</Box>
                  {kind === 'v2' ? api.protocolType || 'HTTP' : 'REST'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Created</Box>
                  {stamp(api.createdDate)}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Default endpoint</Box>
                  <CopyValue value={endpoint} label="default endpoint URL" />
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Description</Box>
                  {api.description || '\u2014'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">ARN</Box>
                  <CopyToClipboard
                    variant="inline"
                    textToCopy={apiArn}
                    textToDisplay={<span className="mono">{apiArn}</span>}
                    copyButtonAriaLabel="Copy ARN"
                    copySuccessText="ARN copied"
                    copyErrorText="Could not copy the ARN"
                    wrapText={false}
                    onCopySuccess={() => addFlash('success', 'ARN copied.')}
                    onCopyFailure={() => addFlash('error', 'Could not copy the ARN.')}
                  />
                </Box>
              </ColumnLayout>
            </Container>
          )}
          {api && (
            <Tabs
              tabs={tabs}
              activeTabId={tab}
              onChange={({ detail }) => setTab(detail.activeTabId)}
            />
          )}
        </SpaceBetween>
      </ContentLayout>

      <FormModal
        visible={modal?.kind === 'edit'}
        title="Edit API"
        submitLabel="Save"
        busy={busy}
        canSubmit={Boolean(edit.name.trim())}
        onClose={() => setModal(null)}
        onSubmit={saveApi}
      >
        <FormField label="Name">
          <Input
            value={edit.name}
            onChange={({ detail }) =>
              setEdit((current) => ({ ...current, name: detail.value }))
            }
          />
        </FormField>
        <FormField label="Description">
          <Textarea
            value={edit.description}
            onChange={({ detail }) =>
              setEdit((current) => ({ ...current, description: detail.value }))
            }
          />
        </FormField>
        {kind === 'v2' && (
          <FormField label="Version">
            <Input
              value={edit.version}
              onChange={({ detail }) =>
                setEdit((current) => ({ ...current, version: detail.value }))
              }
            />
          </FormField>
        )}
      </FormModal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        title="Delete API"
        body={`Delete ${api?.name || id}? Its routes, integrations and stages go with it.`}
        busy={busy}
        onClose={() => setModal(null)}
        onSave={deleteApi}
      />
    </Shell>
  )
}

function V2RoutesTab({ account, region, apiId, flash }) {
  const [routes, setRoutes] = useState([])
  const [integrations, setIntegrations] = useState([])
  const [authorizers, setAuthorizers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({
    routeKey: '',
    target: '',
    authorizationType: 'NONE',
    authorizerId: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const [routeAnswer, integrationAnswer, authorizerAnswer] = await Promise.all([
        run({ account, region, service: 'apigateway', operation: 'v2-get-routes', params: { apiId } }),
        run({ account, region, service: 'apigateway', operation: 'v2-get-integrations', params: { apiId } }),
        run({ account, region, service: 'apigateway', operation: 'v2-get-authorizers', params: { apiId } }),
      ])
      setRoutes(payloadOf(routeAnswer).items || [])
      setIntegrations(payloadOf(integrationAnswer).items || [])
      setAuthorizers(payloadOf(authorizerAnswer).items || [])
      setError(reply(routeAnswer, 'read routes') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  const targetOptions = useMemo(
    () =>
      integrations.map((entry) => {
        const fn = functionName(entry.integrationUri)
        return option(
          `${entry.integrationType || 'Integration'}${fn ? ` · ${fn}` : ''} (${entry.integrationId})`,
          `integrations/${entry.integrationId}`,
        )
      }),
    [integrations],
  )

  const authorizerOptions = useMemo(
    () =>
      authorizers.map((entry) =>
        option(entry.name || entry.authorizerId, entry.authorizerId),
      ),
    [authorizers],
  )

  const targetLabel = (target) => {
    const match = /^integrations\/(.+)$/.exec(String(target || ''))
    const entry = match ? integrations.find((item) => item.integrationId === match[1]) : null
    if (!entry) return target || '\u2014'
    const fn = functionName(entry.integrationUri)
    return `${entry.integrationType || 'Integration'}${fn ? ` · ${fn}` : ''}`
  }

  const openCreate = () => {
    setForm({
      routeKey: '',
      target: targetOptions[0]?.value || '',
      authorizationType: 'NONE',
      authorizerId: '',
    })
    setModal({ kind: 'create' })
  }

  const openEdit = (route) => {
    setForm({
      routeKey: route.routeKey || '',
      target: route.target || '',
      authorizationType: route.authorizationType || 'NONE',
      authorizerId: route.authorizerId || '',
    })
    setModal({ kind: 'edit', route })
  }

  const submit = async () => {
    setBusy(true)
    try {
      const params = {
        apiId,
        routeKey: form.routeKey.trim(),
        target: form.target,
        authorizationType: form.authorizationType,
      }
      if (form.authorizerId) params.authorizerId = form.authorizerId
      const answer =
        modal.kind === 'edit'
          ? await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v2-update-route',
              params: { ...params, routeId: modal.route.routeId },
            })
          : await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v2-create-route',
              params,
            })
      if (!answer.ok) {
        flash('error', reply(answer, 'save the route'))
        return
      }
      flash('success', modal.kind === 'edit' ? 'Route updated.' : 'Route created.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-delete-route',
        params: { apiId, routeId: modal.route.routeId },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'delete the route'))
        return
      }
      flash('success', 'Route deleted.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const authorizationTypes = [
    option('NONE', 'NONE'),
    option('JWT', 'JWT'),
    option('CUSTOM', 'CUSTOM'),
  ]

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read routes">
          {error}
        </Alert>
      )}
      <Table
        items={routes}
        loading={loading}
        loadingText="Reading routes"
        trackBy={(item) => item.routeId}
        columnDefinitions={[
          {
            id: 'key',
            header: 'Route key',
            cell: (item) => <span className="mono">{item.routeKey}</span>,
          },
          {
            id: 'target',
            header: 'Target',
            cell: (item) => targetLabel(item.target),
          },
          {
            id: 'auth',
            header: 'Authorization',
            cell: (item) => item.authorizationType || 'NONE',
          },
          {
            id: 'authorizer',
            header: 'Authorizer',
            cell: (item) => item.authorizerId || '\u2014',
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => openEdit(item)}>
                  Edit
                </Button>
                <Button
                  variant="inline-link"
                  onClick={() => setModal({ kind: 'delete', route: item })}
                >
                  Delete
                </Button>
              </SpaceBetween>
            ),
            width: 150,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${routes.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={openCreate}>
                  Create route
                </Button>
              </SpaceBetween>
            }
          >
            Routes
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No routes on this API.
          </Box>
        }
      />

      <FormModal
        visible={modal?.kind === 'create' || modal?.kind === 'edit'}
        title={modal?.kind === 'edit' ? 'Edit route' : 'Create route'}
        submitLabel={modal?.kind === 'edit' ? 'Save' : 'Create'}
        busy={busy}
        canSubmit={Boolean(form.routeKey.trim()) && Boolean(form.target)}
        onClose={() => setModal(null)}
        onSubmit={submit}
      >
        <FormField label="Route key" description="For example POST /event or GET /health.">
          <Input
            value={form.routeKey}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, routeKey: detail.value }))
            }
          />
        </FormField>
        <FormField label="Target integration">
          <Select
            selectedOption={selectOption(targetOptions, form.target)}
            options={targetOptions}
            placeholder="Choose an integration"
            empty="Create an integration first."
            onChange={({ detail }) =>
              setForm((current) => ({
                ...current,
                target: detail.selectedOption?.value || '',
              }))
            }
          />
        </FormField>
        <FormField label="Authorization type">
          <Select
            selectedOption={selectOption(authorizationTypes, form.authorizationType)}
            options={authorizationTypes}
            onChange={({ detail }) =>
              setForm((current) => ({
                ...current,
                authorizationType: detail.selectedOption?.value || 'NONE',
              }))
            }
          />
        </FormField>
        {form.authorizationType !== 'NONE' && (
          <FormField label="Authorizer">
            <Select
              selectedOption={selectOption(authorizerOptions, form.authorizerId)}
              options={authorizerOptions}
              placeholder="Choose an authorizer"
              empty="No authorizers on this API."
              onChange={({ detail }) =>
                setForm((current) => ({
                  ...current,
                  authorizerId: detail.selectedOption?.value || '',
                }))
              }
            />
          </FormField>
        )}
      </FormModal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        title="Delete route"
        body={`Delete route ${modal?.route?.routeKey}?`}
        busy={busy}
        onClose={() => setModal(null)}
        onSave={remove}
      />
    </SpaceBetween>
  )
}

function V2IntegrationsTab({ account, region, apiId, flash }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({
    integrationType: 'AWS_PROXY',
    integrationUri: '',
    integrationMethod: 'POST',
    payloadFormatVersion: '2.0',
    timeoutInMillis: '',
    description: '',
  })
  const browse = useBrowseRows('lambda', region)
  const lambdaOptions = useMemo(
    () =>
      (browse || [])
        .filter((entry) => entry.kind === 'function')
        .map((entry) =>
          option(
            entry.name,
            entry.detail?.arn ||
              `arn:aws:lambda:${region}:${account}:function:${entry.name}`,
          ),
        ),
    [browse, region, account],
  )

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-get-integrations',
        params: { apiId },
      })
      setRows(payloadOf(answer).items || [])
      setError(reply(answer, 'read integrations') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  const integrationTypes = [
    option('AWS_PROXY (Lambda proxy)', 'AWS_PROXY'),
    option('HTTP_PROXY', 'HTTP_PROXY'),
    option('MOCK', 'MOCK'),
  ]

  const openCreate = () => {
    setForm({
      integrationType: 'AWS_PROXY',
      integrationUri: lambdaOptions[0]?.value || '',
      integrationMethod: 'POST',
      payloadFormatVersion: '2.0',
      timeoutInMillis: '',
      description: '',
    })
    setModal({ kind: 'create' })
  }

  const openEdit = (entry) => {
    setForm({
      integrationType: entry.integrationType || 'AWS_PROXY',
      integrationUri: entry.integrationUri || '',
      integrationMethod: entry.integrationMethod || 'POST',
      payloadFormatVersion: entry.payloadFormatVersion || '2.0',
      timeoutInMillis: entry.timeoutInMillis ? String(entry.timeoutInMillis) : '',
      description: entry.description || '',
    })
    setModal({ kind: 'edit', integration: entry })
  }

  const submit = async () => {
    setBusy(true)
    try {
      const params = {
        apiId,
        integrationType: form.integrationType,
        integrationUri: form.integrationUri,
        integrationMethod: form.integrationMethod,
        payloadFormatVersion: form.payloadFormatVersion,
        description: form.description,
      }
      if (form.timeoutInMillis) params.timeoutInMillis = String(form.timeoutInMillis)
      const answer =
        modal.kind === 'edit'
          ? await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v2-update-integration',
              params: { ...params, integrationId: modal.integration.integrationId },
            })
          : await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v2-create-integration',
              params,
            })
      if (!answer.ok) {
        flash('error', reply(answer, 'save the integration'))
        return
      }
      flash(
        'success',
        modal.kind === 'edit' ? 'Integration updated.' : 'Integration created.',
      )
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-delete-integration',
        params: { apiId, integrationId: modal.integration.integrationId },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'delete the integration'))
        return
      }
      flash('success', 'Integration deleted.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read integrations">
          {error}
        </Alert>
      )}
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading integrations"
        trackBy={(item) => item.integrationId}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Integration ID',
            cell: (item) => <span className="mono">{item.integrationId}</span>,
          },
          {
            id: 'type',
            header: 'Type',
            cell: (item) => item.integrationType || '\u2014',
          },
          {
            id: 'method',
            header: 'Method',
            cell: (item) => item.integrationMethod || '\u2014',
          },
          {
            id: 'uri',
            header: 'Integration URI',
            cell: (item) => {
              const fn = functionName(item.integrationUri)
              return (
                <SpaceBetween size="xxs">
                  <CopyValue value={item.integrationUri} label="integration URI" />
                  {fn && <Box color="text-body-secondary">Lambda · {fn}</Box>}
                </SpaceBetween>
              )
            },
          },
          {
            id: 'payload',
            header: 'Payload format',
            cell: (item) => item.payloadFormatVersion || '\u2014',
            width: 140,
          },
          {
            id: 'timeout',
            header: 'Timeout (ms)',
            cell: (item) => item.timeoutInMillis || '\u2014',
            width: 130,
          },
          {
            id: 'description',
            header: 'Description',
            cell: (item) => item.description || '\u2014',
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => openEdit(item)}>
                  Edit
                </Button>
                <Button
                  variant="inline-link"
                  onClick={() => setModal({ kind: 'delete', integration: item })}
                >
                  Delete
                </Button>
              </SpaceBetween>
            ),
            width: 150,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={openCreate}>
                  Create integration
                </Button>
              </SpaceBetween>
            }
          >
            Integrations
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No integrations on this API.
          </Box>
        }
      />

      <FormModal
        visible={modal?.kind === 'create' || modal?.kind === 'edit'}
        title={modal?.kind === 'edit' ? 'Edit integration' : 'Create integration'}
        submitLabel={modal?.kind === 'edit' ? 'Save' : 'Create'}
        busy={busy}
        canSubmit={
          Boolean(form.integrationType) &&
          (form.integrationType !== 'AWS_PROXY' || Boolean(form.integrationUri))
        }
        onClose={() => setModal(null)}
        onSubmit={submit}
      >
        <FormField label="Integration type">
          <Select
            selectedOption={selectOption(integrationTypes, form.integrationType)}
            options={integrationTypes}
            onChange={({ detail }) =>
              setForm((current) => ({
                ...current,
                integrationType: detail.selectedOption?.value || 'AWS_PROXY',
              }))
            }
          />
        </FormField>
        {form.integrationType === 'AWS_PROXY' && lambdaOptions.length > 0 ? (
          <ResourceSelect
            label="Lambda function"
            value={form.integrationUri}
            options={lambdaOptions}
            placeholder="Choose a function"
            empty="No Lambda functions exist in this account and Region."
            onChange={(value) =>
              setForm((current) => ({ ...current, integrationUri: value }))
            }
          />
        ) : (
          <FormField label="Integration URI">
            <Input
              value={form.integrationUri}
              placeholder={
                form.integrationType === 'AWS_PROXY'
                  ? `arn:aws:lambda:${region}:${account}:function:<name>`
                  : 'https://example.com/'
              }
              onChange={({ detail }) =>
                setForm((current) => ({
                  ...current,
                  integrationUri: detail.value,
                }))
              }
            />
          </FormField>
        )}
        <FormField label="Integration method">
          <Input
            value={form.integrationMethod}
            onChange={({ detail }) =>
              setForm((current) => ({
                ...current,
                integrationMethod: detail.value,
              }))
            }
          />
        </FormField>
        <FormField label="Payload format version">
          <Input
            value={form.payloadFormatVersion}
            onChange={({ detail }) =>
              setForm((current) => ({
                ...current,
                payloadFormatVersion: detail.value,
              }))
            }
          />
        </FormField>
        <FormField label="Timeout in milliseconds">
          <Input
            type="number"
            value={form.timeoutInMillis}
            onChange={({ detail }) =>
              setForm((current) => ({
                ...current,
                timeoutInMillis: detail.value,
              }))
            }
          />
        </FormField>
        <FormField label="Description">
          <Input
            value={form.description}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, description: detail.value }))
            }
          />
        </FormField>
      </FormModal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        title="Delete integration"
        body={`Delete integration ${modal?.integration?.integrationId}? Routes targeting it lose their target.`}
        busy={busy}
        onClose={() => setModal(null)}
        onSave={remove}
      />
    </SpaceBetween>
  )
}

function V2AuthorizationTab({ account, region, apiId }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-get-authorizers',
        params: { apiId },
      })
      setRows(payloadOf(answer).items || [])
      setError(reply(answer, 'read authorizers') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read authorizers">
          {error}
        </Alert>
      )}
      <Alert type="info" header="Authorizers are read-only here">
        Create, update and delete authorizers with the API Gateway API; the console reads
        them and the routes that reference them.
      </Alert>
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading authorizers"
        trackBy={(item) => item.authorizerId}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Name',
            cell: (item) => item.name || '\u2014',
          },
          {
            id: 'id',
            header: 'Authorizer ID',
            cell: (item) => <span className="mono">{item.authorizerId}</span>,
          },
          {
            id: 'type',
            header: 'Type',
            cell: (item) => item.authorizerType || '\u2014',
          },
          {
            id: 'source',
            header: 'Identity source',
            cell: (item) => item.identitySource || '\u2014',
          },
          {
            id: 'issuer',
            header: 'Issuer / URI',
            cell: (item) => (
              <CopyValue
                value={item.issuer?.join?.(', ') || item.issuer || item.authorizerUri}
                label="authorizer URI"
              />
            ),
          },
          {
            id: 'ttl',
            header: 'TTL (s)',
            cell: (item) => item.authorizerResultTtlInSeconds ?? '\u2014',
            width: 100,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={load} />}
          >
            Authorizers
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No authorizers on this API.
          </Box>
        }
      />
    </SpaceBetween>
  )
}

function V1AuthorizationTab({ account, region, apiId }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v1-get-authorizers',
        params: { restApiId: apiId },
      })
      setRows(payloadOf(answer).item || [])
      setError(reply(answer, 'read authorizers') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read authorizers">
          {error}
        </Alert>
      )}
      <Alert type="info" header="Authorizers are read-only here">
        Create, update and delete authorizers with the API Gateway API; the console reads
        them and the routes that reference them.
      </Alert>
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading authorizers"
        trackBy={(item) => item.id}
        columnDefinitions={[
          { id: 'name', header: 'Name', cell: (item) => item.name || '\u2014' },
          {
            id: 'id',
            header: 'Authorizer ID',
            cell: (item) => <span className="mono">{item.id}</span>,
          },
          { id: 'type', header: 'Type', cell: (item) => item.type || '\u2014' },
          {
            id: 'source',
            header: 'Identity source',
            cell: (item) => item.identitySource || '\u2014',
          },
          {
            id: 'uri',
            header: 'Authorizer URI / provider ARNs',
            cell: (item) => (
              <CopyValue
                value={item.authorizerUri || (item.providerARNs || []).join(', ')}
                label="authorizer URI"
              />
            ),
          },
          {
            id: 'ttl',
            header: 'TTL (s)',
            cell: (item) => item.authorizerResultTtlInSeconds ?? '\u2014',
            width: 100,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={load} />}
          >
            Authorizers
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No authorizers on this REST API.
          </Box>
        }
      />
    </SpaceBetween>
  )
}

function V2CorsTab({ account, region, apiId, api, flash, onChanged }) {
  const config = api?.corsConfiguration || null
  const [modal, setModal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    origins: '',
    methods: '',
    headers: '',
    exposeHeaders: '',
    maxAge: '',
    allowCredentials: false,
  })

  const open = () => {
    setForm({
      origins: (config?.allowOrigins || []).join(', '),
      methods: (config?.allowMethods || []).join(', '),
      headers: (config?.allowHeaders || []).join(', '),
      exposeHeaders: (config?.exposeHeaders || []).join(', '),
      maxAge: config?.maxAge !== undefined ? String(config.maxAge) : '3600',
      allowCredentials: Boolean(config?.allowCredentials),
    })
    setModal(true)
  }

  const split = (value) =>
    String(value || '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)

  const save = async () => {
    setBusy(true)
    try {
      const next = {}
      if (split(form.origins).length) next.allowOrigins = split(form.origins)
      if (split(form.methods).length) next.allowMethods = split(form.methods)
      if (split(form.headers).length) next.allowHeaders = split(form.headers)
      if (split(form.exposeHeaders).length) next.exposeHeaders = split(form.exposeHeaders)
      if (String(form.maxAge).trim()) next.maxAge = Number(form.maxAge)
      if (form.allowCredentials) next.allowCredentials = true
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-update-api',
        params: { apiId, corsConfiguration: JSON.stringify(next) },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'save CORS configuration'))
        return
      }
      flash('success', 'CORS configuration saved.')
      setModal(false)
      await onChanged?.()
    } finally {
      setBusy(false)
    }
  }

  const clear = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-delete-cors',
        params: { apiId },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'clear CORS configuration'))
        return
      }
      flash('success', 'CORS configuration cleared.')
      await onChanged?.()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                {config && (
                  <Button onClick={clear} loading={busy}>
                    Clear
                  </Button>
                )}
                <Button variant="primary" onClick={open}>
                  {config ? 'Configure' : 'Configure CORS'}
                </Button>
              </SpaceBetween>
            }
          >
            Cross-Origin Resource Sharing
          </Header>
        }
      >
        {config ? (
          <ColumnLayout columns={3} variant="text-grid">
            <Box>
              <Box variant="awsui-key-label">Access-Control-Allow-Origin</Box>
              {(config.allowOrigins || []).join(', ') || '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Access-Control-Allow-Headers</Box>
              {(config.allowHeaders || []).join(', ') || '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Access-Control-Allow-Methods</Box>
              {(config.allowMethods || []).join(', ') || '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Access-Control-Expose-Headers</Box>
              {(config.exposeHeaders || []).join(', ') || '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Access-Control-Max-Age</Box>
              {config.maxAge !== undefined ? `${config.maxAge} seconds` : '\u2014'}
            </Box>
            <Box>
              <Box variant="awsui-key-label">Access-Control-Allow-Credentials</Box>
              {config.allowCredentials ? 'Yes' : 'No'}
            </Box>
          </ColumnLayout>
        ) : (
          <Box color="text-body-secondary">
            No CORS configuration on this API. Configure origins, methods and headers so
            browsers can call it from other domains.
          </Box>
        )}
      </Container>

      <FormModal
        visible={modal}
        title="Configure CORS"
        submitLabel="Save"
        busy={busy}
        onClose={() => setModal(false)}
        onSubmit={save}
      >
        <FormField label="Access-Control-Allow-Origin" description="Comma-separated origins, for example https://example.com, *">
          <Input
            value={form.origins}
            placeholder="https://example.com, *"
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, origins: detail.value }))
            }
          />
        </FormField>
        <FormField label="Access-Control-Allow-Methods" description="Comma-separated methods, for example GET, POST, OPTIONS">
          <Input
            value={form.methods}
            placeholder="GET, POST, OPTIONS"
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, methods: detail.value }))
            }
          />
        </FormField>
        <FormField label="Access-Control-Allow-Headers" description="Comma-separated headers">
          <Input
            value={form.headers}
            placeholder="content-type, authorization"
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, headers: detail.value }))
            }
          />
        </FormField>
        <FormField label="Access-Control-Expose-Headers" description="Comma-separated headers">
          <Input
            value={form.exposeHeaders}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, exposeHeaders: detail.value }))
            }
          />
        </FormField>
        <FormField label="Access-Control-Max-Age" description="Seconds">
          <Input
            type="number"
            value={form.maxAge}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, maxAge: detail.value }))
            }
          />
        </FormField>
        <Checkbox
          checked={form.allowCredentials}
          onChange={({ detail }) =>
            setForm((current) => ({
              ...current,
              allowCredentials: detail.checked,
            }))
          }
        >
          Allow credentials
        </Checkbox>
      </FormModal>
    </SpaceBetween>
  )
}

function V2StagesTab({ account, region, apiId, flash }) {
  const { meta } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({
    stageName: '',
    autoDeploy: false,
    description: '',
    stageVariables: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-get-stages',
        params: { apiId },
      })
      setRows(payloadOf(answer).items || [])
      setError(reply(answer, 'read stages') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setForm({ stageName: '', autoDeploy: true, description: '', stageVariables: '' })
    setModal({ kind: 'create' })
  }

  const openEdit = (stage) => {
    setForm({
      stageName: stage.stageName || '',
      autoDeploy: Boolean(stage.autoDeploy),
      description: stage.description || '',
      stageVariables: stage.stageVariables
        ? JSON.stringify(stage.stageVariables)
        : '',
    })
    setModal({ kind: 'edit', stage })
  }

  const submit = async () => {
    setBusy(true)
    try {
      const params = {
        apiId,
        stageName: form.stageName.trim(),
        autoDeploy: form.autoDeploy,
        description: form.description,
      }
      if (form.stageVariables.trim()) params.stageVariables = form.stageVariables
      const answer =
        modal.kind === 'edit'
          ? await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v2-update-stage',
              params: { ...params, stageName: modal.stage.stageName },
            })
          : await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v2-create-stage',
              params,
            })
      if (!answer.ok) {
        flash('error', reply(answer, 'save the stage'))
        return
      }
      flash('success', modal.kind === 'edit' ? 'Stage updated.' : 'Stage created.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-delete-stage',
        params: { apiId, stageName: modal.stage.stageName },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'delete the stage'))
        return
      }
      flash('success', 'Stage deleted.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read stages">
          {error}
        </Alert>
      )}
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading stages"
        trackBy={(item) => item.stageName}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Stage name',
            cell: (item) => item.stageName,
          },
          {
            id: 'url',
            header: 'Invoke URL',
            cell: (item) => {
              const url = stageUrl(meta, apiId, item.stageName)
              return url ? (
                <CopyToClipboard
                  variant="inline"
                  textToCopy={url}
                  textToDisplay={<span className="mono">{url}</span>}
                  copyButtonAriaLabel="Copy invoke URL"
                  copySuccessText="Invoke URL copied"
                  copyErrorText="Could not copy the invoke URL"
                  wrapText={false}
                  onCopySuccess={() => flash('success', 'Invoke URL copied.')}
                  onCopyFailure={() => flash('error', 'Could not copy the invoke URL.')}
                />
              ) : (
                '\u2014'
              )
            },
          },
          {
            id: 'auto',
            header: 'Auto deploy',
            cell: (item) => (item.autoDeploy ? 'Enabled' : 'Disabled'),
            width: 130,
          },
          {
            id: 'description',
            header: 'Description',
            cell: (item) => item.description || '\u2014',
          },
          {
            id: 'updated',
            header: 'Last updated',
            cell: (item) => stamp(item.lastUpdatedDate),
            width: 210,
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => openEdit(item)}>
                  Edit
                </Button>
                <Button
                  variant="inline-link"
                  onClick={() => setModal({ kind: 'delete', stage: item })}
                >
                  Delete
                </Button>
              </SpaceBetween>
            ),
            width: 150,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={openCreate}>
                  Create stage
                </Button>
              </SpaceBetween>
            }
          >
            Stages
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No stages on this API.
          </Box>
        }
      />

      <FormModal
        visible={modal?.kind === 'create' || modal?.kind === 'edit'}
        title={modal?.kind === 'edit' ? 'Edit stage' : 'Create stage'}
        submitLabel={modal?.kind === 'edit' ? 'Save' : 'Create'}
        busy={busy}
        canSubmit={Boolean(form.stageName.trim())}
        onClose={() => setModal(null)}
        onSubmit={submit}
      >
        <FormField label="Stage name">
          <Input
            value={form.stageName}
            disabled={modal?.kind === 'edit'}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, stageName: detail.value }))
            }
          />
        </FormField>
        <Checkbox
          checked={form.autoDeploy}
          onChange={({ detail }) =>
            setForm((current) => ({ ...current, autoDeploy: detail.checked }))
          }
        >
          Auto deploy
        </Checkbox>
        <FormField label="Description">
          <Input
            value={form.description}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, description: detail.value }))
            }
          />
        </FormField>
        <FormField label="Stage variables (JSON)">
          <Textarea
            value={form.stageVariables}
            placeholder='{"env": "prod"}'
            onChange={({ detail }) =>
              setForm((current) => ({
                ...current,
                stageVariables: detail.value,
              }))
            }
          />
        </FormField>
      </FormModal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        title="Delete stage"
        body={`Delete stage ${modal?.stage?.stageName}?`}
        busy={busy}
        onClose={() => setModal(null)}
        onSave={remove}
      />
    </SpaceBetween>
  )
}

function V2DeploymentsTab({ account, region, apiId, flash }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [description, setDescription] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-get-deployments',
        params: { apiId },
      })
      setRows(payloadOf(answer).items || [])
      setError(reply(answer, 'read deployments') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  const create = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-create-deployment',
        params: { apiId, description },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'create the deployment'))
        return
      }
      flash('success', 'Deployment created.')
      setModal(null)
      setDescription('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v2-delete-deployment',
        params: { apiId, deploymentId: modal.deployment.deploymentId },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'delete the deployment'))
        return
      }
      flash('success', 'Deployment deleted.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read deployments">
          {error}
        </Alert>
      )}
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading deployments"
        trackBy={(item) => item.deploymentId}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Deployment ID',
            cell: (item) => <span className="mono">{item.deploymentId}</span>,
          },
          {
            id: 'status',
            header: 'Status',
            cell: (item) => item.deploymentStatus || '\u2014',
          },
          {
            id: 'description',
            header: 'Description',
            cell: (item) => item.description || '\u2014',
          },
          {
            id: 'created',
            header: 'Created',
            cell: (item) => stamp(item.createdDate),
            width: 210,
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <Button
                variant="inline-link"
                onClick={() => setModal({ kind: 'delete', deployment: item })}
              >
                Delete
              </Button>
            ),
            width: 90,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setDescription('')
                    setModal({ kind: 'create' })
                  }}
                >
                  Create deployment
                </Button>
              </SpaceBetween>
            }
          >
            Deployments
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No deployments on this API.
          </Box>
        }
      />

      <FormModal
        visible={modal?.kind === 'create'}
        title="Create deployment"
        submitLabel="Create"
        busy={busy}
        onClose={() => setModal(null)}
        onSubmit={create}
      >
        <FormField label="Description">
          <Input
            value={description}
            onChange={({ detail }) => setDescription(detail.value)}
          />
        </FormField>
      </FormModal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        title="Delete deployment"
        body={`Delete deployment ${modal?.deployment?.deploymentId}?`}
        busy={busy}
        onClose={() => setModal(null)}
        onSave={remove}
      />
    </SpaceBetween>
  )
}

function TagsTab({ account, region, kind, id, flash }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [tagRows, setTagRows] = useState(emptyTagRows())
  const resourceArn = arnFor(kind, region, id)
  const prefix = kind === 'v2' ? 'v2' : 'v1'

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: `${prefix}-get-tags`,
        params: { resourceArn },
      })
      const found = payloadOf(answer).tags || {}
      setRows(Object.entries(found).map(([key, value]) => ({ key, value })))
      setError(reply(answer, 'read tags') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, prefix, resourceArn])

  useEffect(() => {
    load()
  }, [load])

  const add = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: `${prefix}-tag-resource`,
        params: { resourceArn, tags: tagRowsToText(tagRows) },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'add tags'))
        return
      }
      flash('success', 'Tags added.')
      setModal(null)
      setTagRows(emptyTagRows())
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async (key) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: `${prefix}-untag-resource`,
        params: { resourceArn, tagKeys: key },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'remove the tag'))
        return
      }
      flash('success', 'Tag removed.')
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read tags">
          {error}
        </Alert>
      )}
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading tags"
        trackBy={(item) => item.key}
        columnDefinitions={[
          { id: 'key', header: 'Key', cell: (item) => item.key },
          { id: 'value', header: 'Value', cell: (item) => item.value || '\u2014' },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <Button
                variant="inline-link"
                onClick={() => remove(item.key)}
                disabled={busy}
              >
                Remove
              </Button>
            ),
            width: 100,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setTagRows(emptyTagRows())
                    setModal({ kind: 'add' })
                  }}
                >
                  Add tags
                </Button>
              </SpaceBetween>
            }
          >
            Tags
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No tags on this resource.
          </Box>
        }
      />
      <FormModal
        visible={modal?.kind === 'add'}
        title="Add tags"
        submitLabel="Save"
        busy={busy}
        canSubmit={Boolean(filledTagRows(tagRows).length)}
        onClose={() => setModal(null)}
        onSubmit={add}
      >
        <KeyValueEditor items={tagRows} onChange={setTagRows} noun="Tag" />
      </FormModal>
    </SpaceBetween>
  )
}

function V1ResourcesTab({ account, region, apiId, flash }) {
  const [resources, setResources] = useState([])
  const [selectedResourceId, setSelectedResourceId] = useState('')
  const [selectedMethod, setSelectedMethod] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const browse = useBrowseRows('lambda', region)
  const lambdaOptions = useMemo(
    () =>
      (browse || [])
        .filter((entry) => entry.kind === 'function')
        .map((entry) =>
          option(
            entry.name,
            entry.detail?.arn ||
              `arn:aws:lambda:${region}:${account}:function:${entry.name}`,
          ),
        ),
    [browse, region, account],
  )

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v1-get-resources',
        params: { restApiId: apiId },
      })
      const found = payloadOf(answer).item || []
      setResources(found)
      setError(reply(answer, 'read resources') || '')
      setSelectedResourceId((current) => {
        if (current && found.some((entry) => entry.id === current)) return current
        return found.find((entry) => entry.path === '/')?.id || found[0]?.id || ''
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  const resource = resources.find((entry) => entry.id === selectedResourceId) || null
  const methods = useMemo(
    () =>
      Object.entries(resource?.resourceMethods || {}).map(([method, value]) => ({
        method,
        ...value,
      })),
    [resource],
  )
  const method = methods.find((entry) => entry.method === selectedMethod) || null
  const integration = method?.methodIntegration || null

  const resourceOptions = useMemo(
    () =>
      resources.map((entry) =>
        option(`${entry.path} (${entry.id})`, entry.id),
      ),
    [resources],
  )

  const openModal = (kind, extra = {}, form = {}) =>
    setModal({ kind, ...extra, form })

  const change = (name, value) =>
    setModal((current) =>
      current ? { ...current, form: { ...current.form, [name]: value } } : current,
    )

  const after = async (message) => {
    flash('success', message)
    setModal(null)
    await load()
  }

  const submitModal = async () => {
    if (!modal) return
    setBusy(true)
    try {
      const f = modal.form || {}
      let answer
      switch (modal.kind) {
        case 'resource-create':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-create-resource',
            params: {
              restApiId: apiId,
              parentId: f.parentId,
              pathPart: String(f.pathPart || '').trim(),
            },
          })
          if (answer.ok) await after('Resource created.')
          break
        case 'resource-edit':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-update-resource',
            params: {
              restApiId: apiId,
              resourceId: modal.resource.id,
              pathPart: String(f.pathPart || '').trim(),
            },
          })
          if (answer.ok) await after('Resource updated.')
          break
        case 'resource-delete':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-delete-resource',
            params: { restApiId: apiId, resourceId: modal.resource.id },
          })
          if (answer.ok) {
            setSelectedMethod('')
            await after('Resource deleted.')
          }
          break
        case 'method-create':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-put-method',
            params: {
              restApiId: apiId,
              resourceId: selectedResourceId,
              method: String(f.method || 'GET').toUpperCase(),
              authorizationType: f.authorizationType || 'NONE',
            },
          })
          if (answer.ok) {
            setSelectedMethod(String(f.method || 'GET').toUpperCase())
            await after('Method added.')
          }
          break
        case 'method-edit':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-update-method',
            params: {
              restApiId: apiId,
              resourceId: selectedResourceId,
              method: modal.method.method,
              authorizationType: f.authorizationType || 'NONE',
            },
          })
          if (answer.ok) await after('Method updated.')
          break
        case 'method-delete':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-delete-method',
            params: {
              restApiId: apiId,
              resourceId: selectedResourceId,
              method: modal.method.method,
            },
          })
          if (answer.ok) {
            setSelectedMethod('')
            await after('Method deleted.')
          }
          break
        case 'integration-set': {
          const integrationParams = {
            restApiId: apiId,
            resourceId: selectedResourceId,
            method: modal.method.method,
            type: f.type || 'AWS_PROXY',
            httpMethod: f.httpMethod || 'POST',
            connectionType: f.connectionType || 'INTERNET',
            uri: f.uri || '',
          }
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: modal.editing ? 'v1-update-integration' : 'v1-put-integration',
            params: integrationParams,
          })
          if (answer.ok) await after(modal.editing ? 'Integration updated.' : 'Integration set.')
          break
        }
        case 'integration-delete':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-delete-integration',
            params: {
              restApiId: apiId,
              resourceId: selectedResourceId,
              method: modal.method.method,
            },
          })
          if (answer.ok) await after('Integration deleted.')
          break
        case 'method-response-add':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-put-method-response',
            params: {
              restApiId: apiId,
              resourceId: selectedResourceId,
              method: modal.method.method,
              statusCode: String(f.statusCode || '200').trim(),
              ...(String(f.responseParameters || '').trim()
                ? { responseParameters: f.responseParameters }
                : {}),
              ...(String(f.responseModels || '').trim()
                ? { responseModels: f.responseModels }
                : {}),
            },
          })
          if (answer.ok) await after('Method response added.')
          break
        case 'method-response-delete':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-delete-method-response',
            params: {
              restApiId: apiId,
              resourceId: selectedResourceId,
              method: modal.method.method,
              statusCode: modal.statusCode,
            },
          })
          if (answer.ok) await after('Method response deleted.')
          break
        case 'integration-response-add':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-put-integration-response',
            params: {
              restApiId: apiId,
              resourceId: selectedResourceId,
              method: modal.method.method,
              statusCode: String(f.statusCode || '200').trim(),
              selectionPattern: f.selectionPattern || '',
              ...(String(f.responseParameters || '').trim()
                ? { responseParameters: f.responseParameters }
                : {}),
              ...(String(f.responseTemplates || '').trim()
                ? { responseTemplates: f.responseTemplates }
                : {}),
            },
          })
          if (answer.ok) await after('Integration response added.')
          break
        case 'integration-response-delete':
          answer = await run({
            account,
            region,
            service: 'apigateway',
            operation: 'v1-delete-integration-response',
            params: {
              restApiId: apiId,
              resourceId: selectedResourceId,
              method: modal.method.method,
              statusCode: modal.statusCode,
            },
          })
          if (answer.ok) await after('Integration response deleted.')
          break
        default:
          return
      }
      if (answer && !answer.ok) {
        flash('error', reply(answer, 'save the change'))
      }
    } finally {
      setBusy(false)
    }
  }

  const methodResponses = Object.entries(method?.methodResponses || {}).map(
    ([statusCode, value]) => ({ statusCode, ...value }),
  )
  const integrationResponses = Object.entries(
    integration?.integrationResponses || {},
  ).map(([statusCode, value]) => ({ statusCode, ...value }))

  const authorizationTypes = [
    option('NONE', 'NONE'),
    option('AWS_IAM', 'AWS_IAM'),
    option('CUSTOM', 'CUSTOM'),
    option('COGNITO_USER_POOLS', 'COGNITO_USER_POOLS'),
  ]
  const integrationTypes = [
    option('AWS_PROXY (Lambda proxy)', 'AWS_PROXY'),
    option('HTTP_PROXY', 'HTTP_PROXY'),
    option('AWS', 'AWS'),
    option('MOCK', 'MOCK'),
  ]
  const methodOptions = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'].map(
    (name) => option(name, name),
  )

  const modalTitle = {
    'resource-create': 'Create resource',
    'resource-edit': 'Edit resource',
    'resource-delete': 'Delete resource',
    'method-create': 'Add method',
    'method-edit': 'Edit method',
    'method-delete': 'Delete method',
    'integration-set': modal?.editing ? 'Edit integration' : 'Set integration',
    'integration-delete': 'Delete integration',
    'method-response-add': 'Add method response',
    'method-response-delete': 'Delete method response',
    'integration-response-add': 'Add integration response',
    'integration-response-delete': 'Delete integration response',
  }[modal?.kind] || 'Edit'

  const destructive = ['resource-delete', 'method-delete', 'integration-delete', 'method-response-delete', 'integration-response-delete'].includes(modal?.kind)

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read resources">
          {error}
        </Alert>
      )}
      <Table
        items={resources}
        loading={loading}
        loadingText="Reading resources"
        trackBy={(item) => item.id}
        selectedItems={resources.filter((entry) => entry.id === selectedResourceId)}
        selectionType="single"
        onSelectionChange={({ detail }) => {
          setSelectedResourceId(detail.selectedItems[0]?.id || '')
          setSelectedMethod('')
        }}
        columnDefinitions={[
          {
            id: 'path',
            header: 'Resource path',
            cell: (item) => (
              <Button
                variant="inline-link"
                onClick={() => {
                  setSelectedResourceId(item.id)
                  setSelectedMethod('')
                }}
              >
                <span className="mono">{item.path}</span>
              </Button>
            ),
          },
          {
            id: 'id',
            header: 'Resource ID',
            cell: (item) => <span className="mono">{item.id}</span>,
          },
          {
            id: 'methods',
            header: 'Methods',
            cell: (item) =>
              Object.keys(item.resourceMethods || {}).join(', ') || '\u2014',
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  variant="inline-link"
                  onClick={() =>
                    openModal(
                      'resource-create',
                      {},
                      { parentId: item.id, pathPart: '' },
                    )
                  }
                >
                  Create resource
                </Button>
                <Button
                  variant="inline-link"
                  onClick={() =>
                    openModal(
                      'resource-edit',
                      { resource: item },
                      { pathPart: item.pathPart || '' },
                    )
                  }
                >
                  Edit
                </Button>
                <Button
                  variant="inline-link"
                  onClick={() => openModal('resource-delete', { resource: item })}
                >
                  Delete
                </Button>
              </SpaceBetween>
            ),
            width: 240,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${resources.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() =>
                    openModal(
                      'resource-create',
                      {},
                      {
                        parentId:
                          resources.find((entry) => entry.path === '/')?.id ||
                          resources[0]?.id ||
                          '',
                        pathPart: '',
                      },
                    )
                  }
                >
                  Create resource
                </Button>
              </SpaceBetween>
            }
          >
            Resources
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No resources on this REST API.
          </Box>
        }
      />

      {resource && (
        <Container
          header={
            <Header
              variant="h2"
              counter={`(${methods.length})`}
              actions={
                <Button
                  variant="primary"
                  onClick={() =>
                    openModal(
                      'method-create',
                      {},
                      { method: 'GET', authorizationType: 'NONE' },
                    )
                  }
                >
                  Add method
                </Button>
              }
            >
              Methods for {resource.path}
            </Header>
          }
        >
          <Table
            items={methods}
            loading={loading}
            trackBy={(item) => item.method}
            selectedItems={methods.filter((entry) => entry.method === selectedMethod)}
            selectionType="single"
            onSelectionChange={({ detail }) =>
              setSelectedMethod(detail.selectedItems[0]?.method || '')
            }
            columnDefinitions={[
              {
                id: 'method',
                header: 'Method',
                cell: (item) => (
                  <Button
                    variant="inline-link"
                    onClick={() => setSelectedMethod(item.method)}
                  >
                    {item.method}
                  </Button>
                ),
              },
              {
                id: 'auth',
                header: 'Authorization',
                cell: (item) => item.authorizationType || 'NONE',
              },
              {
                id: 'integration',
                header: 'Integration',
                cell: (item) => {
                  const entry = item.methodIntegration
                  if (!entry) return '\u2014'
                  const fn = functionName(entry.uri)
                  return `${entry.type || 'Integration'}${fn ? ` · ${fn}` : ''}`
                },
              },
              {
                id: 'actions',
                header: '',
                cell: (item) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      variant="inline-link"
                      onClick={() =>
                        openModal(
                          'method-edit',
                          { method: item },
                          { authorizationType: item.authorizationType || 'NONE' },
                        )
                      }
                    >
                      Edit
                    </Button>
                    <Button
                      variant="inline-link"
                      onClick={() => openModal('method-delete', { method: item })}
                    >
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
                width: 150,
              },
            ]}
            empty={
              <Box textAlign="center" color="text-body-secondary">
                No methods on this resource.
              </Box>
            }
          />
        </Container>
      )}

      {method && (
        <SpaceBetween size="l">
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      onClick={() =>
                        openModal(
                          'method-edit',
                          { method },
                          { authorizationType: method.authorizationType || 'NONE' },
                        )
                      }
                    >
                      Edit method
                    </Button>
                    <Button onClick={() => openModal('method-delete', { method })}>
                      Delete method
                    </Button>
                  </SpaceBetween>
                }
              >
                Method {method.method}
              </Header>
            }
          >
            <ColumnLayout columns={3} variant="text-grid">
              <Box>
                <Box variant="awsui-key-label">HTTP method</Box>
                {method.method}
              </Box>
              <Box>
                <Box variant="awsui-key-label">Authorization</Box>
                {method.authorizationType || 'NONE'}
              </Box>
              <Box>
                <Box variant="awsui-key-label">API key required</Box>
                {method.apiKeyRequired ? 'Yes' : 'No'}
              </Box>
            </ColumnLayout>
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    {integration && (
                      <Button onClick={() => openModal('integration-delete', { method })}>
                        Delete integration
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      onClick={() =>
                        openModal(
                          'integration-set',
                          { method, editing: Boolean(integration) },
                          {
                            type: integration?.type || 'AWS_PROXY',
                            httpMethod: integration?.httpMethod || 'POST',
                            uri: integration?.uri || lambdaOptions[0]?.value || '',
                            connectionType: integration?.connectionType || 'INTERNET',
                          },
                        )
                      }
                    >
                      {integration ? 'Edit integration' : 'Set integration'}
                    </Button>
                  </SpaceBetween>
                }
              >
                Integration
              </Header>
            }
          >
            {integration ? (
              <ColumnLayout columns={3} variant="text-grid">
                <Box>
                  <Box variant="awsui-key-label">Type</Box>
                  {integration.type || '\u2014'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">HTTP method</Box>
                  {integration.httpMethod || '\u2014'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">Connection type</Box>
                  {integration.connectionType || '\u2014'}
                </Box>
                <Box>
                  <Box variant="awsui-key-label">URI</Box>
                  <CopyValue value={integration.uri} label="integration URI" />
                </Box>
                {functionName(integration.uri) && (
                  <Box>
                    <Box variant="awsui-key-label">Lambda function</Box>
                    {functionName(integration.uri)}
                  </Box>
                )}
              </ColumnLayout>
            ) : (
              <Box color="text-body-secondary">
                No integration on this method. Set one to send requests to Lambda, HTTP or
                a mock response.
              </Box>
            )}
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                counter={`(${methodResponses.length})`}
                actions={
                  <Button
                    variant="primary"
                    onClick={() =>
                      openModal(
                        'method-response-add',
                        { method },
                        { statusCode: '200', responseParameters: '', responseModels: '' },
                      )
                    }
                  >
                    Add method response
                  </Button>
                }
              >
                Method responses
              </Header>
            }
          >
            <Table
              items={methodResponses}
              trackBy={(item) => item.statusCode}
              columnDefinitions={[
                { id: 'code', header: 'Status code', cell: (item) => item.statusCode },
                {
                  id: 'params',
                  header: 'Response parameters',
                  cell: (item) =>
                    Object.keys(item.responseParameters || {}).join(', ') || '\u2014',
                },
                {
                  id: 'actions',
                  header: '',
                  cell: (item) => (
                    <Button
                      variant="inline-link"
                      onClick={() =>
                        openModal('method-response-delete', {
                          method,
                          statusCode: item.statusCode,
                        })
                      }
                    >
                      Delete
                    </Button>
                  ),
                  width: 90,
                },
              ]}
              empty={
                <Box textAlign="center" color="text-body-secondary">
                  No method responses.
                </Box>
              }
            />
          </Container>

          {integration && (
            <Container
              header={
                <Header
                  variant="h2"
                  counter={`(${integrationResponses.length})`}
                  actions={
                    <Button
                      variant="primary"
                      onClick={() =>
                        openModal(
                          'integration-response-add',
                          { method },
                          {
                            statusCode: '200',
                            selectionPattern: '',
                            responseParameters: '',
                            responseTemplates: '',
                          },
                        )
                      }
                    >
                      Add integration response
                    </Button>
                  }
                >
                  Integration responses
                </Header>
              }
            >
              <Table
                items={integrationResponses}
                trackBy={(item) => item.statusCode}
                columnDefinitions={[
                  { id: 'code', header: 'Status code', cell: (item) => item.statusCode },
                  {
                    id: 'pattern',
                    header: 'Selection pattern',
                    cell: (item) => item.selectionPattern || '\u2014',
                  },
                  {
                    id: 'actions',
                    header: '',
                    cell: (item) => (
                      <Button
                        variant="inline-link"
                        onClick={() =>
                          openModal('integration-response-delete', {
                            method,
                            statusCode: item.statusCode,
                          })
                        }
                      >
                        Delete
                      </Button>
                    ),
                    width: 90,
                  },
                ]}
                empty={
                  <Box textAlign="center" color="text-body-secondary">
                    No integration responses.
                  </Box>
                }
              />
            </Container>
          )}
        </SpaceBetween>
      )}

      {destructive ? (
        <ConfirmModal
          visible={Boolean(modal)}
          title={modalTitle}
          body={
            modal?.kind === 'resource-delete'
              ? `Delete resource ${modal?.resource?.path}? Its methods go with it.`
              : modal?.kind === 'method-delete'
                ? `Delete method ${modal?.method?.method}?`
                : modal?.kind === 'integration-delete'
                  ? `Delete the integration on ${modal?.method?.method}?`
                  : modal?.kind === 'method-response-delete'
                    ? `Delete method response ${modal?.statusCode}?`
                    : `Delete integration response ${modal?.statusCode}?`
          }
          busy={busy}
          onClose={() => setModal(null)}
          onSave={submitModal}
        />
      ) : (
        <FormModal
          visible={Boolean(modal)}
          title={modalTitle}
          submitLabel={modal?.kind === 'resource-edit' || modal?.kind === 'method-edit' || modal?.kind === 'integration-set' ? 'Save' : 'Create'}
          busy={busy}
          canSubmit={
            modal?.kind === 'resource-create'
              ? Boolean(modal?.form?.parentId) && Boolean(String(modal?.form?.pathPart || '').trim())
              : modal?.kind === 'resource-edit'
                ? Boolean(String(modal?.form?.pathPart || '').trim())
                : true
          }
          onClose={() => setModal(null)}
          onSubmit={submitModal}
        >
          {modal?.kind === 'resource-create' && (
            <>
              <FormField label="Parent resource">
                <Select
                  selectedOption={selectOption(resourceOptions, modal.form.parentId)}
                  options={resourceOptions}
                  onChange={({ detail }) =>
                    change('parentId', detail.selectedOption?.value || '')
                  }
                />
              </FormField>
              <FormField label="Path part">
                <Input
                  value={modal.form.pathPart || ''}
                  onChange={({ detail }) => change('pathPart', detail.value)}
                />
              </FormField>
            </>
          )}
          {modal?.kind === 'resource-edit' && (
            <FormField label="Path part">
              <Input
                value={modal.form.pathPart || ''}
                onChange={({ detail }) => change('pathPart', detail.value)}
              />
            </FormField>
          )}
          {modal?.kind === 'method-create' && (
            <>
              <FormField label="HTTP method">
                <Select
                  selectedOption={selectOption(methodOptions, modal.form.method)}
                  options={methodOptions}
                  onChange={({ detail }) =>
                    change('method', detail.selectedOption?.value || 'GET')
                  }
                />
              </FormField>
              <FormField label="Authorization type">
                <Select
                  selectedOption={selectOption(
                    authorizationTypes,
                    modal.form.authorizationType,
                  )}
                  options={authorizationTypes}
                  onChange={({ detail }) =>
                    change('authorizationType', detail.selectedOption?.value || 'NONE')
                  }
                />
              </FormField>
            </>
          )}
          {modal?.kind === 'method-edit' && (
            <FormField label="Authorization type">
              <Select
                selectedOption={selectOption(
                  authorizationTypes,
                  modal.form.authorizationType,
                )}
                options={authorizationTypes}
                onChange={({ detail }) =>
                  change('authorizationType', detail.selectedOption?.value || 'NONE')
                }
              />
            </FormField>
          )}
          {modal?.kind === 'integration-set' && (
            <>
              <FormField label="Integration type">
                <Select
                  selectedOption={selectOption(integrationTypes, modal.form.type)}
                  options={integrationTypes}
                  onChange={({ detail }) =>
                    change('type', detail.selectedOption?.value || 'AWS_PROXY')
                  }
                />
              </FormField>
              {modal.form.type === 'AWS_PROXY' && lambdaOptions.length > 0 ? (
                <ResourceSelect
                  label="Lambda function"
                  value={modal.form.uri}
                  options={lambdaOptions}
                  placeholder="Choose a function"
                  empty="No Lambda functions exist in this account and Region."
                  onChange={(value) => change('uri', value)}
                />
              ) : (
                <FormField label="Integration URI">
                  <Input
                    value={modal.form.uri || ''}
                    onChange={({ detail }) => change('uri', detail.value)}
                  />
                </FormField>
              )}
              <FormField label="Integration HTTP method">
                <Input
                  value={modal.form.httpMethod || ''}
                  onChange={({ detail }) => change('httpMethod', detail.value)}
                />
              </FormField>
              <FormField label="Connection type">
                <Input
                  value={modal.form.connectionType || ''}
                  onChange={({ detail }) => change('connectionType', detail.value)}
                />
              </FormField>
            </>
          )}
          {modal?.kind === 'method-response-add' && (
            <>
              <FormField label="Status code">
                <Input
                  value={modal.form.statusCode || ''}
                  onChange={({ detail }) => change('statusCode', detail.value)}
                />
              </FormField>
              <FormField label="Response parameters (JSON)">
                <Textarea
                  value={modal.form.responseParameters || ''}
                  onChange={({ detail }) => change('responseParameters', detail.value)}
                />
              </FormField>
              <FormField label="Response models (JSON)">
                <Textarea
                  value={modal.form.responseModels || ''}
                  onChange={({ detail }) => change('responseModels', detail.value)}
                />
              </FormField>
            </>
          )}
          {modal?.kind === 'integration-response-add' && (
            <>
              <FormField label="Status code">
                <Input
                  value={modal.form.statusCode || ''}
                  onChange={({ detail }) => change('statusCode', detail.value)}
                />
              </FormField>
              <FormField label="Selection pattern">
                <Input
                  value={modal.form.selectionPattern || ''}
                  onChange={({ detail }) => change('selectionPattern', detail.value)}
                />
              </FormField>
              <FormField label="Response parameters (JSON)">
                <Textarea
                  value={modal.form.responseParameters || ''}
                  onChange={({ detail }) => change('responseParameters', detail.value)}
                />
              </FormField>
              <FormField label="Response templates (JSON)">
                <Textarea
                  value={modal.form.responseTemplates || ''}
                  onChange={({ detail }) => change('responseTemplates', detail.value)}
                />
              </FormField>
            </>
          )}
        </FormModal>
      )}
    </SpaceBetween>
  )
}

function V1StagesTab({ account, region, apiId, flash }) {
  const { meta } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({
    stageName: '',
    deploymentId: '',
    description: '',
    variables: '',
  })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v1-get-stages',
        params: { restApiId: apiId },
      })
      setRows(payloadOf(answer).item || [])
      setError(reply(answer, 'read stages') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setForm({ stageName: '', deploymentId: '', description: '', variables: '' })
    setModal({ kind: 'create' })
  }

  const openEdit = (stage) => {
    setForm({
      stageName: stage.stageName || '',
      deploymentId: stage.deploymentId || '',
      description: stage.description || '',
      variables: stage.variables ? JSON.stringify(stage.variables) : '',
    })
    setModal({ kind: 'edit', stage })
  }

  const submit = async () => {
    setBusy(true)
    try {
      const params = {
        restApiId: apiId,
        stageName: form.stageName.trim(),
        description: form.description,
      }
      if (form.deploymentId.trim()) params.deploymentId = form.deploymentId.trim()
      if (form.variables.trim()) params.variables = form.variables
      const answer =
        modal.kind === 'edit'
          ? await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v1-update-stage',
              params: {
                restApiId: apiId,
                stageName: modal.stage.stageName,
                description: form.description,
              },
            })
          : await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v1-create-stage',
              params,
            })
      if (!answer.ok) {
        flash('error', reply(answer, 'save the stage'))
        return
      }
      flash('success', modal.kind === 'edit' ? 'Stage updated.' : 'Stage created.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v1-delete-stage',
        params: { restApiId: apiId, stageName: modal.stage.stageName },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'delete the stage'))
        return
      }
      flash('success', 'Stage deleted.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read stages">
          {error}
        </Alert>
      )}
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading stages"
        trackBy={(item) => item.stageName}
        columnDefinitions={[
          { id: 'name', header: 'Stage name', cell: (item) => item.stageName },
          {
            id: 'url',
            header: 'Invoke URL',
            cell: (item) => {
              const url = stageUrl(meta, apiId, item.stageName)
              return url ? (
                <CopyToClipboard
                  variant="inline"
                  textToCopy={url}
                  textToDisplay={<span className="mono">{url}</span>}
                  copyButtonAriaLabel="Copy invoke URL"
                  copySuccessText="Invoke URL copied"
                  copyErrorText="Could not copy the invoke URL"
                  wrapText={false}
                  onCopySuccess={() => flash('success', 'Invoke URL copied.')}
                  onCopyFailure={() => flash('error', 'Could not copy the invoke URL.')}
                />
              ) : (
                '\u2014'
              )
            },
          },
          {
            id: 'deployment',
            header: 'Deployment',
            cell: (item) => item.deploymentId || '\u2014',
          },
          {
            id: 'description',
            header: 'Description',
            cell: (item) => item.description || '\u2014',
          },
          {
            id: 'updated',
            header: 'Last updated',
            cell: (item) => stamp(item.lastUpdatedDate),
            width: 210,
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => openEdit(item)}>
                  Edit
                </Button>
                <Button
                  variant="inline-link"
                  onClick={() => setModal({ kind: 'delete', stage: item })}
                >
                  Delete
                </Button>
              </SpaceBetween>
            ),
            width: 150,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" onClick={openCreate}>
                  Create stage
                </Button>
              </SpaceBetween>
            }
          >
            Stages
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No stages on this REST API.
          </Box>
        }
      />

      <FormModal
        visible={modal?.kind === 'create' || modal?.kind === 'edit'}
        title={modal?.kind === 'edit' ? 'Edit stage' : 'Create stage'}
        submitLabel={modal?.kind === 'edit' ? 'Save' : 'Create'}
        busy={busy}
        canSubmit={Boolean(form.stageName.trim())}
        onClose={() => setModal(null)}
        onSubmit={submit}
      >
        <FormField label="Stage name">
          <Input
            value={form.stageName}
            disabled={modal?.kind === 'edit'}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, stageName: detail.value }))
            }
          />
        </FormField>
        {modal?.kind === 'create' && (
          <FormField label="Deployment ID">
            <Input
              value={form.deploymentId}
              onChange={({ detail }) =>
                setForm((current) => ({ ...current, deploymentId: detail.value }))
              }
            />
          </FormField>
        )}
        <FormField label="Description">
          <Input
            value={form.description}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, description: detail.value }))
            }
          />
        </FormField>
        {modal?.kind === 'create' && (
          <FormField label="Stage variables (JSON)">
            <Textarea
              value={form.variables}
              placeholder='{"env": "prod"}'
              onChange={({ detail }) =>
                setForm((current) => ({ ...current, variables: detail.value }))
              }
            />
          </FormField>
        )}
      </FormModal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        title="Delete stage"
        body={`Delete stage ${modal?.stage?.stageName}?`}
        busy={busy}
        onClose={() => setModal(null)}
        onSave={remove}
      />
    </SpaceBetween>
  )
}

function V1DeploymentsTab({ account, region, apiId, flash }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({ description: '', stageName: '' })

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v1-get-deployments',
        params: { restApiId: apiId },
      })
      setRows(payloadOf(answer).item || [])
      setError(reply(answer, 'read deployments') || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, apiId])

  useEffect(() => {
    load()
  }, [load])

  const submit = async () => {
    setBusy(true)
    try {
      const answer =
        modal.kind === 'edit'
          ? await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v1-update-deployment',
              params: {
                restApiId: apiId,
                deploymentId: modal.deployment.id,
                description: form.description,
              },
            })
          : await run({
              account,
              region,
              service: 'apigateway',
              operation: 'v1-create-deployment',
              params: {
                restApiId: apiId,
                description: form.description,
                ...(form.stageName.trim()
                  ? { stageName: form.stageName.trim() }
                  : {}),
              },
            })
      if (!answer.ok) {
        flash('error', reply(answer, 'save the deployment'))
        return
      }
      flash('success', modal.kind === 'edit' ? 'Deployment updated.' : 'Deployment created.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'apigateway',
        operation: 'v1-delete-deployment',
        params: { restApiId: apiId, deploymentId: modal.deployment.id },
      })
      if (!answer.ok) {
        flash('error', reply(answer, 'delete the deployment'))
        return
      }
      flash('success', 'Deployment deleted.')
      setModal(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read deployments">
          {error}
        </Alert>
      )}
      <Table
        items={rows}
        loading={loading}
        loadingText="Reading deployments"
        trackBy={(item) => item.id}
        columnDefinitions={[
          {
            id: 'id',
            header: 'Deployment ID',
            cell: (item) => <span className="mono">{item.id}</span>,
          },
          {
            id: 'description',
            header: 'Description',
            cell: (item) => item.description || '\u2014',
          },
          {
            id: 'created',
            header: 'Created',
            cell: (item) => stamp(item.createdDate),
            width: 210,
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  variant="inline-link"
                  onClick={() => {
                    setForm({ description: item.description || '', stageName: '' })
                    setModal({ kind: 'edit', deployment: item })
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant="inline-link"
                  onClick={() => setModal({ kind: 'delete', deployment: item })}
                >
                  Delete
                </Button>
              </SpaceBetween>
            ),
            width: 150,
          },
        ]}
        header={
          <Header
            variant="h2"
            counter={`(${rows.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  variant="primary"
                  onClick={() => {
                    setForm({ description: '', stageName: '' })
                    setModal({ kind: 'create' })
                  }}
                >
                  Create deployment
                </Button>
              </SpaceBetween>
            }
          >
            Deployments
          </Header>
        }
        empty={
          <Box textAlign="center" color="text-body-secondary">
            No deployments on this REST API.
          </Box>
        }
      />

      <FormModal
        visible={modal?.kind === 'create' || modal?.kind === 'edit'}
        title={modal?.kind === 'edit' ? 'Edit deployment' : 'Create deployment'}
        submitLabel={modal?.kind === 'edit' ? 'Save' : 'Create'}
        busy={busy}
        onClose={() => setModal(null)}
        onSubmit={submit}
      >
        <FormField label="Description">
          <Input
            value={form.description}
            onChange={({ detail }) =>
              setForm((current) => ({ ...current, description: detail.value }))
            }
          />
        </FormField>
        {modal?.kind === 'create' && (
          <FormField
            label="Stage name"
            description="Optional: point or create this stage when the deployment is made."
          >
            <Input
              value={form.stageName}
              onChange={({ detail }) =>
                setForm((current) => ({ ...current, stageName: detail.value }))
              }
            />
          </FormField>
        )}
      </FormModal>

      <ConfirmModal
        visible={modal?.kind === 'delete'}
        title="Delete deployment"
        body={`Delete deployment ${modal?.deployment?.id}?`}
        busy={busy}
        onClose={() => setModal(null)}
        onSave={remove}
      />
    </SpaceBetween>
  )
}
