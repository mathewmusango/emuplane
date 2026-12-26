// CloudFront: distributions and their tabs, origin access controls, policies and CloudFront Functions.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Link from '@cloudscape-design/components/link'
import CloudscapeModal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import { consoleUrl } from '../consoleUrl'
import ConsoleTable from '../components/ConsoleTable'
import CopyValue from '../components/CopyValue'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { cloudFrontViewerUrl } from '../gatewayUrls'
import {
  parseDistribution,
  parseDistributionConfig,
  parseDistributionList,
  parseFunctionList,
  parseFunctionSummaryXml,
  parseInvalidation,
  parseInvalidationList,
  parseOriginAccessControl,
  parseOriginAccessControlConfig,
  parseOriginAccessControlList,
  parsePolicy,
  parsePolicyConfig,
  parsePolicyList,
  parseTags,
} from './cloudfrontXml'

const SERVICE = 'cloudfront'
const dash = '\u2014'

const run = (payload) => api.exec(payload, { keepErrors: true })

function Modal({ visible, children, ...props }) {
  if (!visible) return null
  return (
    <CloudscapeModal visible {...props}>
      {children}
    </CloudscapeModal>
  )
}

function useFlash() {
  const [flash, setFlash] = useState([])
  const add = useCallback((type, content) => {
    const id = `flash-${Date.now()}-${Math.random().toString(16).slice(2)}`
    setFlash([{ id, type, content, dismissible: true, onDismiss: () => setFlash((all) => all.filter((item) => item.id !== id)) }])
  }, [])
  return [flash, add]
}

function text(value, fallback = dash) {
  return value === undefined || value === null || value === '' ? fallback : String(value)
}

function stamp(value) {
  if (!value) return dash
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return String(value)
  return `${parsed.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

function answerError(answer, what) {
  return `Could not ${what}: ${answer?.error || `HTTP ${answer?.status ?? 0}`}.`
}

async function action(account, region, operation, params = {}) {
  return run({ account, region, service: SERVICE, operation, params })
}

function EnabledStatus({ enabled }) {
  return (
    <StatusIndicator type={enabled ? 'success' : 'stopped'}>
      {enabled ? 'Enabled' : 'Disabled'}
    </StatusIndicator>
  )
}

function KeyValue({ label, children }) {
  return (
    <Box>
      <Box variant="awsui-key-label">{label}</Box>
      <Box>{children}</Box>
    </Box>
  )
}

function useDistribution(account, region, id) {
  const [summary, setSummary] = useState(null)
  const [config, setConfig] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const [detail, configAnswer] = await Promise.all([
        action(account, region, 'get-distribution', { Id: id }),
        action(account, region, 'get-distribution-config', { Id: id }),
      ])
      if (!detail.ok) {
        setError(answerError(detail, 'read the distribution'))
        setSummary(null)
        setConfig({})
        return
      }
      const parsed = parseDistribution(detail.body)
      setSummary(parsed.summary)
      if (configAnswer.ok) {
        setConfig(parseDistributionConfig(configAnswer.body))
      } else {
        setConfig(parsed.config)
      }
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, id])

  useEffect(() => {
    load()
  }, [load])

  return { summary, config, loading, error, reload: load }
}

export function CloudFrontDistributions() {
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
      const answer = await action(account, region, 'list-distributions')
      if (!answer.ok) {
        setError(answerError(answer, 'read distributions'))
        setRows([])
      } else {
        setRows(parseDistributionList(answer.body))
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

  const setEnabled = async (enabled) => {
    const row = selected[0]
    if (!row) return
    setBusy(true)
    try {
      const answer = await action(account, region, 'update-distribution', {
        Id: row.Id,
        Enabled: enabled ? 'true' : 'false',
      })
      if (!answer.ok) {
        addFlash('error', answerError(answer, `${enabled ? 'enable' : 'disable'} ${row.Id}`))
        return
      }
      addFlash('success', `Distribution ${row.Id} ${enabled ? 'enabled' : 'disabled'}.`)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await action(account, region, 'delete-distribution', { Id: deleting.Id })
      if (!answer.ok) {
        addFlash('error', answerError(answer, `delete ${deleting.Id}`))
        setDeleting(null)
        return
      }
      addFlash('success', `Distribution ${deleting.Id} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const active = selected[0]

  return (
    <Shell breadcrumbs={[{ text: 'CloudFront' }, { text: 'Distributions' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Distributions in this account. Open one for its origins, behaviors, invalidations and tags."
          >
            Distributions
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && <Alert type="error" header="Could not read distributions">{error}</Alert>}
          <ConsoleTable
            tableId="cloudfront-distributions"
            items={rows}
            loading={loading}
            itemNoun="distributions"
            preferencesTitle="Distribution preferences"
            filterPlaceholder="Find distributions"
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'id',
                header: 'ID',
                alwaysVisible: true,
                sortingField: 'Id',
                width: 160,
                cell: (item) => {
                  const href = `/cloudfront/distributions/${encodeURIComponent(item.Id)}?region=${region}`
                  return (
                    <Link
                      href={consoleUrl(href)}
                      onFollow={(event) => {
                        event.preventDefault()
                        navigate(href)
                      }}
                    >
                      <span className="mono">{item.Id}</span>
                    </Link>
                  )
                },
              },
              {
                id: 'status',
                header: 'Status',
                sortingValue: (item) => (item.Enabled ? 1 : 0),
                width: 130,
                cell: (item) => <EnabledStatus enabled={item.Enabled} />,
              },
              { id: 'comment', header: 'Description', sortingField: 'Comment', cell: (item) => text(item.Comment) },
              { id: 'type', header: 'Type', width: 110, cell: () => 'Standard' },
              {
                id: 'domain',
                header: 'Domain name',
                sortingField: 'DomainName',
                cell: (item) => <CopyValue value={item.DomainName} label="domain name" />,
              },
              {
                id: 'aliases',
                header: 'Alternate domain names',
                sortingValue: (item) => (item.Aliases || []).join(', '),
                cell: (item) => text((item.Aliases || []).join(', ')),
              },
              {
                id: 'origins',
                header: 'Origins',
                sortingValue: (item) => (item.Origins || []).map((origin) => origin.DomainName).join(', '),
                cell: (item) => text((item.Origins || []).map((origin) => origin.DomainName).join(', ')),
              },
              {
                id: 'modified',
                header: 'Last modified',
                sortingField: 'LastModifiedTime',
                width: 210,
                cell: (item) => stamp(item.LastModifiedTime),
              },
            ]}
            header={
              <Header
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                    <Button disabled={!active || active.Enabled || busy} onClick={() => setEnabled(true)}>
                      Enable
                    </Button>
                    <Button disabled={!active || !active.Enabled || busy} onClick={() => setEnabled(false)}>
                      Disable
                    </Button>
                    <Button disabled={!active || busy} onClick={() => setDeleting(active)}>
                      Delete
                    </Button>
                  </SpaceBetween>
                }
              >
                Distributions ({rows.length})
              </Header>
            }
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box variant="strong">No distributions</Box>
                  <Box color="text-body-secondary">No CloudFront distributions exist in this account.</Box>
                </SpaceBetween>
              </Box>
            }
          />
        </SpaceBetween>

        <Modal
          visible={Boolean(deleting)}
          onDismiss={() => setDeleting(null)}
          header={`Delete distribution ${deleting?.Id || ''}?`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(null)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={remove}>Delete</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            {deleting?.Enabled && (
              <Alert type="warning">
                The distribution is enabled. Disable it before deleting it.
              </Alert>
            )}
            <Box>Deleting distribution <code>{deleting?.Id}</code> cannot be undone.</Box>
          </SpaceBetween>
        </Modal>
      </ContentLayout>
    </Shell>
  )
}

function GeneralTab({ summary, config }) {
  const certificate = config.ViewerCertificate || {}
  const aliases = config.Aliases || []
  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Settings</Header>}>
        <ColumnLayout columns={3} variant="text-grid">
          <KeyValue label="Description">{text(config.Comment)}</KeyValue>
          <KeyValue label="Price class">{text(config.PriceClass)}</KeyValue>
          <KeyValue label="Supported HTTP versions">{text(config.HttpVersion)}</KeyValue>
          <KeyValue label="IPV6">{config.IsIPV6Enabled ? 'Enabled' : 'Disabled'}</KeyValue>
          <KeyValue label="Connection mode">{text(config.ConnectionMode, 'direct')}</KeyValue>
          <KeyValue label="Default root object">{text(config.DefaultRootObject)}</KeyValue>
          <KeyValue label="Caller reference">{text(config.CallerReference)}</KeyValue>
          <KeyValue label="Status">{summary?.Enabled ? 'Enabled' : 'Disabled'}</KeyValue>
        </ColumnLayout>
      </Container>
      <Container header={<Header variant="h2">Domains and certificate</Header>}>
        <SpaceBetween size="m">
          <Box>
            {aliases.length ? aliases.join(', ') : 'No alternate domain names. This distribution serves content from its CloudFront domain name.'}
          </Box>
          <ColumnLayout columns={3} variant="text-grid">
            <KeyValue label="Viewer certificate">
              {certificate.CloudFrontDefaultCertificate ? 'Default CloudFront certificate' : text(certificate.CertificateSource)}
            </KeyValue>
            <KeyValue label="Minimum TLS version">
              {text(certificate.MinimumProtocolVersion, 'TLSv1')}
            </KeyValue>
            <KeyValue label="Certificate ARN">{text(certificate.ACMCertificateArn)}</KeyValue>
          </ColumnLayout>
          <Alert type="info">
            Viewer-certificate fields are read-only in the console. A distribution using the default
            CloudFront certificate is pinned to TLSv1 by CloudFront.
          </Alert>
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  )
}

function OriginsTab({ config }) {
  const origins = config.Origins || []
  return (
    <ConsoleTable
      tableId="cloudfront-origins"
      items={origins}
      itemNoun="origins"
      preferencesTitle="Origin preferences"
      columnDefinitions={[
        { id: 'id', header: 'Origin ID', alwaysVisible: true, sortingField: 'Id', cell: (item) => <span className="mono">{text(item.Id)}</span> },
        { id: 'domain', header: 'Origin domain name', sortingField: 'DomainName', cell: (item) => <CopyValue value={item.DomainName} label="origin domain name" /> },
        { id: 'path', header: 'Origin path', cell: (item) => text(item.OriginPath) },
        {
          id: 'type',
          header: 'Type',
          sortingValue: (item) => (item.S3OriginConfig ? 'S3' : item.CustomOriginConfig ? 'Custom' : 'Other'),
          cell: (item) => (item.S3OriginConfig ? 'S3' : item.CustomOriginConfig ? 'Custom' : 'Other'),
        },
        { id: 'oac', header: 'Origin access control', cell: (item) => <span className="mono">{text(item.OriginAccessControlId)}</span> },
        {
          id: 'protocol',
          header: 'Protocol',
          cell: (item) => item.CustomOriginConfig?.OriginProtocolPolicy || (item.S3OriginConfig ? 'S3' : dash),
        },
      ]}
      header={<Header>Origins ({origins.length})</Header>}
      empty={<Box textAlign="center">This distribution has no origins.</Box>}
    />
  )
}

function BehaviorsTab({ config }) {
  const behaviors = [
    ...(config.DefaultCacheBehavior ? [{ ...config.DefaultCacheBehavior, PathPattern: '(default)' }] : []),
    ...(config.CacheBehaviors || []),
  ]
  return (
    <ConsoleTable
      tableId="cloudfront-behaviors"
      items={behaviors}
      itemNoun="behaviors"
      preferencesTitle="Behavior preferences"
      columnDefinitions={[
        { id: 'path', header: 'Path pattern', alwaysVisible: true, sortingField: 'PathPattern', cell: (item) => <span className="mono">{text(item.PathPattern)}</span> },
        { id: 'origin', header: 'Origin', sortingField: 'TargetOriginId', cell: (item) => text(item.TargetOriginId) },
        { id: 'viewer', header: 'Viewer protocol policy', cell: (item) => text(item.ViewerProtocolPolicy) },
        { id: 'compress', header: 'Compress objects', cell: (item) => (item.Compress ? 'Yes' : 'No') },
        { id: 'cache', header: 'Cache policy', cell: (item) => <span className="mono">{text(item.CachePolicyId)}</span> },
        { id: 'request', header: 'Origin request policy', cell: (item) => <span className="mono">{text(item.OriginRequestPolicyId)}</span> },
        { id: 'headers', header: 'Response headers policy', cell: (item) => <span className="mono">{text(item.ResponseHeadersPolicyId)}</span> },
      ]}
      header={<Header>Behaviors ({behaviors.length})</Header>}
      empty={<Box textAlign="center">This distribution has no cache behaviors.</Box>}
    />
  )
}

function InvalidationsTab({ distributionId }) {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [creating, setCreating] = useState(false)
  const [paths, setPaths] = useState('')
  const [callerReference, setCallerReference] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const answer = await action(account, region, 'list-invalidations', { DistributionId: distributionId })
      if (!answer.ok) {
        setError(answerError(answer, 'read invalidations'))
        setRows([])
      } else {
        setRows(parseInvalidationList(answer.body))
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region, distributionId])

  useEffect(() => {
    load()
  }, [load])

  const create = async () => {
    if (!paths.trim()) {
      setFormError('Enter at least one object path.')
      return
    }
    setBusy(true)
    setFormError('')
    try {
      const params = { DistributionId: distributionId, Paths: paths }
      if (callerReference.trim()) params.CallerReference = callerReference.trim()
      const answer = await action(account, region, 'create-invalidation', params)
      if (!answer.ok) {
        setFormError(answer.error || `HTTP ${answer.status}`)
        return
      }
      const created = parseInvalidation(answer.body)
      addFlash('success', `Invalidation ${created.Id || ''} created.`)
      setCreating(false)
      setPaths('')
      setCallerReference('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const view = async (row) => {
    setDetailLoading(true)
    setDetail({ Id: row.Id, loading: true })
    try {
      const answer = await action(account, region, 'get-invalidation', {
        DistributionId: distributionId,
        Id: row.Id,
      })
      if (!answer.ok) {
        setDetail({ Id: row.Id, error: answer.error || `HTTP ${answer.status}` })
      } else {
        setDetail(parseInvalidation(answer.body))
      }
    } finally {
      setDetailLoading(false)
    }
  }

  const active = selected[0]

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      {error && <Alert type="error" header="Could not read invalidations">{error}</Alert>}
      <ConsoleTable
        tableId="cloudfront-invalidations"
        items={rows}
        loading={loading}
        itemNoun="invalidations"
        preferencesTitle="Invalidation preferences"
        filterPlaceholder="Find invalidations"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail: change }) => setSelected(change.selectedItems)}
        columnDefinitions={[
          { id: 'id', header: 'Invalidation ID', alwaysVisible: true, sortingField: 'Id', cell: (item) => <span className="mono">{text(item.Id)}</span> },
          { id: 'status', header: 'Status', sortingField: 'Status', cell: (item) => <StatusIndicator type={item.Status === 'Completed' ? 'success' : 'in-progress'}>{text(item.Status)}</StatusIndicator> },
          { id: 'created', header: 'Date created', sortingField: 'CreateTime', cell: (item) => stamp(item.CreateTime) },
        ]}
        header={
          <Header
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button disabled={!active || detailLoading} onClick={() => view(active)}>
                  View details
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setFormError('')
                    setCreating(true)
                  }}
                >
                  Create invalidation
                </Button>
              </SpaceBetween>
            }
          >
            Invalidations ({rows.length})
          </Header>
        }
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box variant="strong">No invalidations</Box>
              <Box color="text-body-secondary">Create an invalidation to remove cached objects from edge locations.</Box>
            </SpaceBetween>
          </Box>
        }
      />

      <Modal
        visible={creating}
        onDismiss={() => setCreating(false)}
        header="Create invalidation"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreating(false)}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={create}>
                Create invalidation
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {formError && <Alert type="error">{formError}</Alert>}
          <FormField
            label="Object paths to invalidate"
            description="One path per line. Wildcards (*) are valid only at the end of a path."
          >
            <Textarea
              value={paths}
              onChange={({ detail }) => setPaths(detail.value)}
              placeholder={'/index.html\n/images/*'}
              rows={5}
            />
          </FormField>
          <FormField label="Caller reference - optional" description="Leave blank to let the console generate one.">
            <Input value={callerReference} onChange={({ detail }) => setCallerReference(detail.value)} />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={Boolean(detail)}
        onDismiss={() => setDetail(null)}
        header={`Invalidation ${detail?.Id || ''}`}
        footer={
          <Box float="right">
            <Button onClick={() => setDetail(null)}>Close</Button>
          </Box>
        }
      >
        {detail?.error && <Alert type="error">{detail.error}</Alert>}
        {detail && !detail.error && (
          <ColumnLayout columns={2} variant="text-grid">
            <KeyValue label="ID">{text(detail.Id)}</KeyValue>
            <KeyValue label="Status">{text(detail.Status)}</KeyValue>
            <KeyValue label="Date created">{stamp(detail.CreateTime)}</KeyValue>
            <KeyValue label="Caller reference">{text(detail.CallerReference)}</KeyValue>
            <KeyValue label="Paths">
              <SpaceBetween size="xs">
                {(detail.Paths || []).map((path) => (
                  <span className="mono" key={path}>{path}</span>
                ))}
                {!(detail.Paths || []).length && <span>{dash}</span>}
              </SpaceBetween>
            </KeyValue>
          </ColumnLayout>
        )}
      </Modal>
    </SpaceBetween>
  )
}

function TagsTab({ resourceArn }) {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [rows, setRows] = useState([])
  const [formError, setFormError] = useState('')
  const [selected, setSelected] = useState([])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const answer = await action(account, region, 'list-tags', { Resource: resourceArn })
      if (!answer.ok) {
        setError(answerError(answer, 'read tags'))
        setTags([])
      } else {
        setTags(parseTags(answer.body))
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setTags([])
    } finally {
      setLoading(false)
    }
  }, [account, region, resourceArn])

  useEffect(() => {
    load()
  }, [load])

  const openEditor = () => {
    setRows(tags.length ? tags.map((tag) => ({ key: tag.Key, value: tag.Value })) : [{ key: '', value: '' }])
    setFormError('')
    setEditing(true)
  }

  const save = async () => {
    const filled = rows.filter((row) => row.key.trim())
    const keys = filled.map((row) => row.key.trim())
    if (new Set(keys).size !== keys.length) {
      setFormError('Two tags cannot share a key.')
      return
    }
    const removed = tags.map((tag) => tag.Key).filter((key) => !keys.includes(key))
    if (filled.length) {
      const answer = await action(account, region, 'tag-resource', {
        Resource: resourceArn,
        Tags: filled.map((row) => `${row.key.trim()}=${row.value}`).join(', '),
      })
      if (!answer.ok) {
        setFormError(answer.error || `HTTP ${answer.status}`)
        return
      }
    }
    if (removed.length) {
      const answer = await action(account, region, 'untag-resource', {
        Resource: resourceArn,
        Keys: removed.join(', '),
      })
      if (!answer.ok) {
        setFormError(answer.error || `HTTP ${answer.status}`)
        return
      }
    }
    addFlash('success', 'Tags saved.')
    setEditing(false)
    await load()
  }

  const remove = async () => {
    if (!selected.length) return
    const answer = await action(account, region, 'untag-resource', {
      Resource: resourceArn,
      Keys: selected.map((tag) => tag.Key).join(', '),
    })
    if (!answer.ok) {
      addFlash('error', answerError(answer, 'remove tags'))
      return
    }
    addFlash('success', 'Tags removed.')
    setSelected([])
    await load()
  }

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      {error && <Alert type="error" header="Could not read tags">{error}</Alert>}
      <ConsoleTable
        tableId="cloudfront-tags"
        items={tags}
        loading={loading}
        itemNoun="tags"
        preferencesTitle="Tag preferences"
        selectionType="multi"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'key', header: 'Key', alwaysVisible: true, sortingField: 'Key', cell: (item) => <span className="mono">{item.Key}</span> },
          { id: 'value', header: 'Value', sortingField: 'Value', cell: (item) => text(item.Value) },
        ]}
        header={
          <Header
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button disabled={!selected.length} onClick={remove}>Remove</Button>
                <Button onClick={openEditor}>Manage tags</Button>
              </SpaceBetween>
            }
          >
            Tags ({tags.length})
          </Header>
        }
        empty={<Box textAlign="center">No tags. Manage tags adds a key and a value.</Box>}
      />

      <Modal
        visible={editing}
        onDismiss={() => setEditing(false)}
        header="Manage tags"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(false)}>Cancel</Button>
              <Button variant="primary" onClick={save}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {formError && <Alert type="error">{formError}</Alert>}
          {rows.map((row, index) => (
            <SpaceBetween key={index} direction="horizontal" size="xs">
              <Input
                value={row.key}
                ariaLabel="Tag key"
                placeholder="Key"
                onChange={({ detail }) => setRows(rows.map((item, at) => (at === index ? { ...item, key: detail.value } : item)))}
              />
              <Input
                value={row.value}
                ariaLabel="Tag value"
                placeholder="Value"
                onChange={({ detail }) => setRows(rows.map((item, at) => (at === index ? { ...item, value: detail.value } : item)))}
              />
              <Button
                variant="icon"
                iconName="remove"
                ariaLabel="Remove tag"
                onClick={() => setRows(rows.length === 1 ? [{ key: '', value: '' }] : rows.filter((_item, at) => at !== index))}
              />
            </SpaceBetween>
          ))}
          <Button onClick={() => setRows([...rows, { key: '', value: '' }])}>Add tag</Button>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

export function CloudFrontDistribution() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { account, region, meta } = useSession()
  const [tab, setTab] = useState('general')
  const [flash, addFlash] = useFlash()
  const { summary, config, loading, error, reload } = useDistribution(account, region, id)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [comment, setComment] = useState('')
  const [formError, setFormError] = useState('')

  const arn = summary?.ARN || `arn:aws:cloudfront::${account}:distribution/${id}`

  const edit = async (fields) => {
    setBusy(true)
    try {
      const answer = await action(account, region, 'update-distribution', { Id: id, ...fields })
      if (!answer.ok) {
        return { ok: false, error: answer.error || `HTTP ${answer.status}` }
      }
      await reload()
      return { ok: true }
    } finally {
      setBusy(false)
    }
  }

  const setEnabled = async (enabled) => {
    const result = await edit({ Enabled: enabled ? 'true' : 'false' })
    if (!result.ok) {
      addFlash('error', `Could not ${enabled ? 'enable' : 'disable'} ${id}: ${result.error}.`)
      return
    }
    addFlash('success', `Distribution ${enabled ? 'enabled' : 'disabled'}.`)
  }

  const saveComment = async () => {
    const result = await edit({ Comment: comment })
    if (!result.ok) {
      setFormError(result.error)
      return
    }
    setEditing(false)
    addFlash('success', 'Distribution updated.')
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await action(account, region, 'delete-distribution', { Id: id })
      if (!answer.ok) {
        setDeleting(false)
        addFlash('error', answerError(answer, `delete ${id}`))
        return
      }
      navigate(`/cloudfront/home?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell breadcrumbs={[{ text: 'CloudFront' }, { text: 'Distributions' }, { text: id }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={<CopyValue value={summary?.DomainName} label="distribution domain name" />}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} />
                {summary && (
                  <Button disabled={busy} onClick={() => setEnabled(!summary.Enabled)}>
                    {summary.Enabled ? 'Disable' : 'Enable'}
                  </Button>
                )}
                {summary && (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      setComment(config.Comment || summary.Comment || '')
                      setFormError('')
                      setEditing(true)
                    }}
                  >
                    Edit comment
                  </Button>
                )}
                {summary && (
                  <Button disabled={busy} onClick={() => setDeleting(true)}>
                    Delete
                  </Button>
                )}
              </SpaceBetween>
            }
          >
            {id}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && <Alert type="error" header="Could not read the distribution">{error}</Alert>}
          {loading && !summary && <Box>Reading distribution {id}...</Box>}
          {summary && (
            <SpaceBetween size="l">
              <Container>
                <ColumnLayout columns={4} variant="text-grid">
                  <KeyValue label="Distribution domain name">
                    <CopyValue value={summary.DomainName} label="distribution domain name" />
                  </KeyValue>
                  <KeyValue label="Viewer URL">
                    <CopyValue
                      value={cloudFrontViewerUrl(meta, summary.DomainName)}
                      label="viewer URL"
                    />
                  </KeyValue>
                  <KeyValue label="Status">
                    <EnabledStatus enabled={summary.Enabled} />
                  </KeyValue>
                  <KeyValue label="ARN">
                    <span className="mono">{arn}</span>
                  </KeyValue>
                  <KeyValue label="Last modified">{stamp(summary.LastModifiedTime)}</KeyValue>
                </ColumnLayout>
              </Container>
              <Tabs
                activeTabId={tab}
                onChange={({ detail }) => setTab(detail.activeTabId)}
                tabs={[
                  { id: 'general', label: 'General', content: tab === 'general' ? <GeneralTab summary={summary} config={config} /> : null },
                  { id: 'origins', label: 'Origins', content: tab === 'origins' ? <OriginsTab config={config} /> : null },
                  { id: 'behaviors', label: 'Behaviors', content: tab === 'behaviors' ? <BehaviorsTab config={config} /> : null },
                  { id: 'invalidations', label: 'Invalidations', content: tab === 'invalidations' ? <InvalidationsTab distributionId={id} /> : null },
                  { id: 'tags', label: 'Tags', content: tab === 'tags' ? <TagsTab resourceArn={arn} /> : null },
                ]}
              />
            </SpaceBetween>
          )}
        </SpaceBetween>

        <Modal
          visible={editing}
          onDismiss={() => setEditing(false)}
          header="Edit comment"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEditing(false)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={saveComment}>Save</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            {formError && <Alert type="error">{formError}</Alert>}
            <FormField label="Comment">
              <Input value={comment} onChange={({ detail }) => setComment(detail.value)} />
            </FormField>
          </SpaceBetween>
        </Modal>

        <Modal
          visible={deleting}
          onDismiss={() => setDeleting(false)}
          header={`Delete distribution ${id}?`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(false)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={remove}>Delete</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            {summary?.Enabled && (
              <Alert type="warning">The distribution must be disabled before it can be deleted.</Alert>
            )}
            <Box>Deleting distribution <code>{id}</code> cannot be undone.</Box>
          </SpaceBetween>
        </Modal>
      </ContentLayout>
    </Shell>
  )
}

const POLICY_KINDS = {
  'origin-request': {
    label: 'Origin request',
    noun: 'origin request policy',
    list: 'list-origin-request-policies',
    get: 'get-origin-request-policy',
    config: 'get-origin-request-policy-config',
    create: 'create-origin-request-policy',
    update: 'update-origin-request-policy',
    remove: 'delete-origin-request-policy',
  },
  'response-headers': {
    label: 'Response headers',
    noun: 'response headers policy',
    list: 'list-response-headers-policies',
    get: 'get-response-headers-policy',
    config: 'get-response-headers-policy-config',
    create: 'create-response-headers-policy',
    update: 'update-response-headers-policy',
    remove: 'delete-response-headers-policy',
  },
  cache: {
    label: 'Cache',
    noun: 'cache policy',
    list: 'list-cache-policies',
    get: 'get-cache-policy',
    config: 'get-cache-policy-config',
    create: 'create-cache-policy',
    update: 'update-cache-policy',
    remove: 'delete-cache-policy',
  },
}

const ORP_HEADER_BEHAVIORS = [
  { label: 'None', value: 'none' },
  { label: 'Whitelist', value: 'whitelist' },
  { label: 'All viewer headers', value: 'allViewer' },
  { label: 'All viewer headers and CloudFront headers whitelist', value: 'allViewerAndWhitelistCloudFront' },
  { label: 'All except', value: 'allExcept' },
]
const CACHE_HEADER_BEHAVIORS = [
  { label: 'None', value: 'none' },
  { label: 'Whitelist', value: 'whitelist' },
]
const VALUE_BEHAVIORS = [
  { label: 'None', value: 'none' },
  { label: 'Whitelist', value: 'whitelist' },
  { label: 'All', value: 'all' },
  { label: 'All except', value: 'allExcept' },
]

function emptyPolicyForm(kind) {
  if (kind === 'response-headers') return { Name: '', Comment: '' }
  if (kind === 'cache') {
    return {
      Name: '',
      Comment: '',
      MinTTL: '0',
      DefaultTTL: '86400',
      MaxTTL: '31536000',
      HeaderBehavior: 'none',
      Headers: '',
      CookieBehavior: 'none',
      Cookies: '',
      QueryStringBehavior: 'none',
      QueryStrings: '',
      EnableAcceptEncodingGzip: true,
      EnableAcceptEncodingBrotli: false,
    }
  }
  return {
    Name: '',
    Comment: '',
    HeaderBehavior: 'none',
    Headers: '',
    CookieBehavior: 'none',
    Cookies: '',
    QueryStringBehavior: 'none',
    QueryStrings: '',
  }
}

function policyFormFrom(kind, policy) {
  const base = emptyPolicyForm(kind)
  if (!policy) return base
  if (kind === 'response-headers') {
    return { Name: policy.Name || '', Comment: policy.Comment || '' }
  }
  const form = {
    ...base,
    Name: policy.Name || '',
    Comment: policy.Comment || '',
    HeaderBehavior: policy.HeaderBehavior || 'none',
    Headers: (policy.Headers || []).join(', '),
    CookieBehavior: policy.CookieBehavior || 'none',
    Cookies: (policy.Cookies || []).join(', '),
    QueryStringBehavior: policy.QueryStringBehavior || 'none',
    QueryStrings: (policy.QueryStrings || []).join(', '),
  }
  if (kind === 'cache') {
    return {
      ...form,
      MinTTL: policy.MinTTL ?? '0',
      DefaultTTL: policy.DefaultTTL ?? '',
      MaxTTL: policy.MaxTTL ?? '',
      EnableAcceptEncodingGzip: Boolean(policy.EnableAcceptEncodingGzip),
      EnableAcceptEncodingBrotli: Boolean(policy.EnableAcceptEncodingBrotli),
    }
  }
  return form
}

function policyParams(kind, form) {
  const params = { Name: form.Name.trim(), Comment: form.Comment }
  if (kind === 'response-headers') return params
  Object.assign(params, {
    HeaderBehavior: form.HeaderBehavior,
    Headers: form.Headers,
    CookieBehavior: form.CookieBehavior,
    Cookies: form.Cookies,
    QueryStringBehavior: form.QueryStringBehavior,
    QueryStrings: form.QueryStrings,
  })
  if (kind === 'cache') {
    Object.assign(params, {
      MinTTL: form.MinTTL,
      DefaultTTL: form.DefaultTTL,
      MaxTTL: form.MaxTTL,
      EnableAcceptEncodingGzip: form.EnableAcceptEncodingGzip ? 'true' : 'false',
      EnableAcceptEncodingBrotli: form.EnableAcceptEncodingBrotli ? 'true' : 'false',
    })
  }
  return params
}

function PolicyDetails({ kind, policy }) {
  if (!policy) return null
  if (kind === 'response-headers') {
    const security = policy.Security || {}
    const custom = policy.CustomHeaders || []
    const remove = policy.RemoveHeaders || []
    return (
      <SpaceBetween size="m">
        <ColumnLayout columns={2} variant="text-grid">
          <KeyValue label="Name">{text(policy.Name)}</KeyValue>
          <KeyValue label="Comment">{text(policy.Comment)}</KeyValue>
          <KeyValue label="CORS">
            {policy.Cors
              ? `Origins ${(policy.Cors.AllowOrigins || []).join(', ') || dash}; methods ${(policy.Cors.AllowMethods || []).join(', ') || dash}`
              : 'None'}
          </KeyValue>
          <KeyValue label="Security headers">
            {Object.entries(security)
              .filter(([, value]) => value)
              .map(([key, value]) => `${key}${value.Override ? ' (override)' : ''}`)
              .join(', ') || 'None'}
          </KeyValue>
          <KeyValue label="Custom headers">
            {custom.length
              ? custom.map((header) => `${header.Header}: ${header.Value}`).join('; ')
              : 'None'}
          </KeyValue>
          <KeyValue label="Remove headers">
            {remove.length ? remove.map((header) => header.Header).join(', ') : 'None'}
          </KeyValue>
          <KeyValue label="Server-Timing header">
            {policy.ServerTiming?.Enabled ? 'Enabled' : 'Disabled'}
          </KeyValue>
        </ColumnLayout>
      </SpaceBetween>
    )
  }
  const cache = kind === 'cache'
  return (
    <SpaceBetween size="m">
      <ColumnLayout columns={2} variant="text-grid">
        <KeyValue label="Name">{text(policy.Name)}</KeyValue>
        <KeyValue label="Comment">{text(policy.Comment)}</KeyValue>
        {cache && <KeyValue label="Minimum TTL">{text(policy.MinTTL)}</KeyValue>}
        {cache && <KeyValue label="Default TTL">{text(policy.DefaultTTL)}</KeyValue>}
        {cache && <KeyValue label="Maximum TTL">{text(policy.MaxTTL)}</KeyValue>}
        <KeyValue label="Header behavior">
          {text(policy.HeaderBehavior)} {policy.Headers?.length ? `(${policy.Headers.join(', ')})` : ''}
        </KeyValue>
        <KeyValue label="Cookie behavior">
          {text(policy.CookieBehavior)} {policy.Cookies?.length ? `(${policy.Cookies.join(', ')})` : ''}
        </KeyValue>
        <KeyValue label="Query string behavior">
          {text(policy.QueryStringBehavior)} {policy.QueryStrings?.length ? `(${policy.QueryStrings.join(', ')})` : ''}
        </KeyValue>
        {cache && (
          <KeyValue label="Compress objects">
            {policy.EnableAcceptEncodingGzip ? 'gzip' : 'No gzip'}
            {policy.EnableAcceptEncodingBrotli ? ', Brotli' : ''}
          </KeyValue>
        )}
      </ColumnLayout>
    </SpaceBetween>
  )
}

export function CloudFrontPolicies() {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [tab, setTab] = useState('origin-request')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [viewing, setViewing] = useState(null)
  const [viewError, setViewError] = useState('')
  const [viewLoading, setViewLoading] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [form, setForm] = useState(emptyPolicyForm('origin-request'))
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  const kind = tab
  const labels = POLICY_KINDS[kind]
  const label = labels.label

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    setSelected([])
    try {
      const answer = await action(account, region, labels.list)
      if (!answer.ok) {
        setError(answerError(answer, `read ${label.toLowerCase()} policies`))
        setRows([])
      } else {
        setRows(parsePolicyList(answer.body, kind))
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region, kind, label, labels.list])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setForm(emptyPolicyForm(kind))
    setFormError('')
    setEditing({ mode: 'create' })
  }

  const openEdit = async (row) => {
    setFormError('')
    setForm(policyFormFrom(kind, row))
    setEditing({ mode: 'edit', Id: row.Id })
    const answer = await action(account, region, labels.config, { Id: row.Id })
    if (answer.ok) {
      const config = parsePolicyConfig(answer.body, kind)
      setForm(policyFormFrom(kind, config))
    }
  }

  const save = async () => {
    if (!form.Name.trim()) {
      setFormError('Name is required.')
      return
    }
    setBusy(true)
    setFormError('')
    try {
      const params = policyParams(kind, form)
      const answer =
        editing?.mode === 'edit'
          ? await action(account, region, labels.update, { Id: editing.Id, ...params })
          : await action(account, region, labels.create, params)
      if (!answer.ok) {
        setFormError(answer.error || `HTTP ${answer.status}`)
        return
      }
      addFlash('success', `${labels.noun} ${form.Name.trim()} ${editing?.mode === 'edit' ? 'updated' : 'created'}.`)
      setEditing(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await action(account, region, labels.remove, { Id: deleting.Id })
      if (!answer.ok) {
        addFlash('error', answerError(answer, `delete ${deleting.Name || deleting.Id}`))
        setDeleting(null)
        return
      }
      addFlash('success', `${labels.noun} ${deleting.Name || deleting.Id} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const view = async (row) => {
    setViewLoading(true)
    setViewError('')
    setViewing({ Id: row.Id, Name: row.Name })
    try {
      const [policyAnswer, configAnswer] = await Promise.all([
        action(account, region, labels.get, { Id: row.Id }),
        action(account, region, labels.config, { Id: row.Id }),
      ])
      if (!policyAnswer.ok) {
        setViewError(policyAnswer.error || `HTTP ${policyAnswer.status}`)
        return
      }
      const policy = parsePolicy(policyAnswer.body, kind)
      const config = configAnswer.ok ? parsePolicyConfig(configAnswer.body, kind) : policy
      setViewing({ Id: row.Id, Type: row.Type, LastModifiedTime: row.LastModifiedTime, ...policy, ...config })
    } finally {
      setViewLoading(false)
    }
  }

  const active = selected[0]
  const editable = active && active.Type !== 'managed'

  return (
    <Shell breadcrumbs={[{ text: 'CloudFront' }, { text: 'Policies' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Managed and custom origin request, response headers and cache policies."
          >
            Policies
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => {
              setTab(detail.activeTabId)
              setSelected([])
            }}
            tabs={[
              { id: 'origin-request', label: 'Origin request', content: null },
              { id: 'response-headers', label: 'Response headers', content: null },
              { id: 'cache', label: 'Cache', content: null },
            ]}
          />
          {error && <Alert type="error" header={`Could not read ${label.toLowerCase()} policies`}>{error}</Alert>}
          <ConsoleTable
            tableId={`cloudfront-policies-${kind}`}
            items={rows}
            loading={loading}
            itemNoun="policies"
            preferencesTitle="Policy preferences"
            filterPlaceholder="Find policies"
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              { id: 'name', header: 'Name', alwaysVisible: true, sortingField: 'Name', cell: (item) => <span className="mono">{text(item.Name)}</span> },
              { id: 'type', header: 'Type', sortingField: 'Type', width: 110, cell: (item) => (item.Type === 'managed' ? 'Managed' : 'Custom') },
              { id: 'description', header: 'Description', sortingField: 'Comment', cell: (item) => text(item.Comment) },
              { id: 'modified', header: 'Last modified', sortingField: 'LastModifiedTime', width: 210, cell: (item) => stamp(item.LastModifiedTime) },
              { id: 'id', header: 'ID', cell: (item) => <span className="mono">{text(item.Id)}</span> },
            ]}
            header={
              <Header
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                    <Button disabled={!selected.length || viewLoading} onClick={() => view(selected[0])}>
                      View details
                    </Button>
                    <Button disabled={!editable || busy} onClick={() => openEdit(active)}>
                      Edit
                    </Button>
                    <Button disabled={!editable || busy} onClick={() => setDeleting(active)}>
                      Delete
                    </Button>
                    <Button variant="primary" onClick={openCreate}>
                      Create policy
                    </Button>
                  </SpaceBetween>
                }
              >
                {label} policies ({rows.length})
              </Header>
            }
            empty={<Box textAlign="center">No {label.toLowerCase()} policies.</Box>}
          />
        </SpaceBetween>

        <Modal
          visible={Boolean(viewing)}
          onDismiss={() => setViewing(null)}
          header={`${label} policy ${viewing?.Name || viewing?.Id || ''}`}
          size="large"
          footer={
            <Box float="right">
              <Button onClick={() => setViewing(null)}>Close</Button>
            </Box>
          }
        >
          {viewError && <Alert type="error">{viewError}</Alert>}
          {viewing && !viewError && (
            <SpaceBetween size="m">
              <PolicyDetails kind={kind} policy={viewing} />
              <ColumnLayout columns={2} variant="text-grid">
                <KeyValue label="ID">{text(viewing.Id)}</KeyValue>
                <KeyValue label="Last modified">{stamp(viewing.LastModifiedTime)}</KeyValue>
              </ColumnLayout>
            </SpaceBetween>
          )}
        </Modal>

        <Modal
          visible={Boolean(editing)}
          onDismiss={() => setEditing(null)}
          header={editing?.mode === 'edit' ? `Edit ${labels.noun}` : `Create ${labels.noun}`}
          size="large"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEditing(null)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={save}>
                  {editing?.mode === 'edit' ? 'Save changes' : 'Create'}
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            {formError && <Alert type="error">{formError}</Alert>}
            <FormField label="Name">
              <Input value={form.Name} onChange={({ detail }) => setForm({ ...form, Name: detail.value })} />
            </FormField>
            <FormField label="Description - optional">
              <Input value={form.Comment} onChange={({ detail }) => setForm({ ...form, Comment: detail.value })} />
            </FormField>
            {kind !== 'response-headers' && (
              <SpaceBetween size="m">
                <FormField label="Header behavior">
                  <Select
                    selectedOption={optionsFor(kind === 'cache' ? CACHE_HEADER_BEHAVIORS : ORP_HEADER_BEHAVIORS, form.HeaderBehavior)}
                    onChange={({ detail }) => setForm({ ...form, HeaderBehavior: detail.selectedOption?.value || 'none' })}
                    options={kind === 'cache' ? CACHE_HEADER_BEHAVIORS : ORP_HEADER_BEHAVIORS}
                  />
                </FormField>
                <FormField label="Headers" description="Comma-separated header names, used when the behavior is whitelist.">
                  <Input value={form.Headers} onChange={({ detail }) => setForm({ ...form, Headers: detail.value })} placeholder="Host, Origin" />
                </FormField>
                <FormField label="Cookie behavior">
                  <Select
                    selectedOption={optionsFor(VALUE_BEHAVIORS, form.CookieBehavior)}
                    onChange={({ detail }) => setForm({ ...form, CookieBehavior: detail.selectedOption?.value || 'none' })}
                    options={VALUE_BEHAVIORS}
                  />
                </FormField>
                <FormField label="Cookies" description="Comma-separated cookie names, used when the behavior is whitelist.">
                  <Input value={form.Cookies} onChange={({ detail }) => setForm({ ...form, Cookies: detail.value })} />
                </FormField>
                <FormField label="Query string behavior">
                  <Select
                    selectedOption={optionsFor(VALUE_BEHAVIORS, form.QueryStringBehavior)}
                    onChange={({ detail }) => setForm({ ...form, QueryStringBehavior: detail.selectedOption?.value || 'none' })}
                    options={VALUE_BEHAVIORS}
                  />
                </FormField>
                <FormField label="Query strings" description="Comma-separated query string names, used when the behavior is whitelist.">
                  <Input value={form.QueryStrings} onChange={({ detail }) => setForm({ ...form, QueryStrings: detail.value })} />
                </FormField>
              </SpaceBetween>
            )}
            {kind === 'cache' && (
              <SpaceBetween size="m">
                <FormField label="Minimum TTL (seconds)">
                  <Input value={form.MinTTL} onChange={({ detail }) => setForm({ ...form, MinTTL: detail.value })} />
                </FormField>
                <FormField label="Default TTL (seconds)">
                  <Input value={form.DefaultTTL} onChange={({ detail }) => setForm({ ...form, DefaultTTL: detail.value })} />
                </FormField>
                <FormField label="Maximum TTL (seconds)">
                  <Input value={form.MaxTTL} onChange={({ detail }) => setForm({ ...form, MaxTTL: detail.value })} />
                </FormField>
                <Checkbox
                  checked={form.EnableAcceptEncodingGzip}
                  onChange={({ detail }) => setForm({ ...form, EnableAcceptEncodingGzip: detail.checked })}
                >
                  Compress objects automatically with gzip
                </Checkbox>
                <Checkbox
                  checked={form.EnableAcceptEncodingBrotli}
                  onChange={({ detail }) => setForm({ ...form, EnableAcceptEncodingBrotli: detail.checked })}
                >
                  Compress objects automatically with Brotli
                </Checkbox>
              </SpaceBetween>
            )}
            {kind === 'response-headers' && (
              <Alert type="info">
                The console edits the name and description here; existing CORS, security, custom and remove-header
                settings are preserved. Create, edit and delete are also available to clients.
              </Alert>
            )}
          </SpaceBetween>
        </Modal>

        <Modal
          visible={Boolean(deleting)}
          onDismiss={() => setDeleting(null)}
          header={`Delete ${labels.noun} ${deleting?.Name || deleting?.Id || ''}?`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(null)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={remove}>Delete</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Box>Deleting this {labels.noun} cannot be undone.</Box>
        </Modal>
      </ContentLayout>
    </Shell>
  )
}

export function CloudFrontFunctions() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await action(account, region, 'list-functions')
      if (!answer.ok) {
        setError(answerError(answer, 'read functions'))
        setRows([])
      } else {
        setRows(parseFunctionList(answer.body))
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

  const publish = async (row) => {
    if (!row) return
    setBusy(true)
    try {
      const answer = await action(account, region, 'publish-function', { Name: row.Name })
      if (!answer.ok) {
        addFlash('error', answerError(answer, `publish ${row.Name}`))
        return
      }
      addFlash('success', `Function ${row.Name} published.`)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell breadcrumbs={[{ text: 'CloudFront' }, { text: 'Functions' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="CloudFront Functions in this account. Open one for its code and to publish it."
          >
            Functions
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && <Alert type="error" header="Could not read functions">{error}</Alert>}
          <ConsoleTable
            tableId="cloudfront-functions"
            items={rows}
            loading={loading}
            itemNoun="functions"
            preferencesTitle="Function preferences"
            filterPlaceholder="Find functions"
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Name',
                alwaysVisible: true,
                sortingField: 'Name',
                cell: (item) => {
                  const href = `/cloudfront/functions/${encodeURIComponent(item.Name)}?region=${region}`
                  return (
                    <Link
                      href={consoleUrl(href)}
                      onFollow={(event) => {
                        event.preventDefault()
                        navigate(href)
                      }}
                    >
                      <span className="mono">{item.Name}</span>
                    </Link>
                  )
                },
              },
              { id: 'stage', header: 'Stage', sortingField: 'Stage', width: 130, cell: (item) => text(item.Stage) },
              { id: 'status', header: 'Status', sortingField: 'Status', width: 140, cell: (item) => text(item.Status) },
              { id: 'runtime', header: 'Runtime', sortingField: 'Runtime', cell: (item) => text(item.Runtime) },
              { id: 'comment', header: 'Description', sortingField: 'Comment', cell: (item) => text(item.Comment) },
              { id: 'modified', header: 'Last modified', sortingField: 'LastModifiedTime', width: 210, cell: (item) => stamp(item.LastModifiedTime) },
            ]}
            header={
              <Header
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                    <Button
                      disabled={!selected.length}
                      onClick={() => navigate(`/cloudfront/functions/${encodeURIComponent(selected[0].Name)}?region=${region}`)}
                    >
                      View details
                    </Button>
                    <Button variant="primary" disabled={!selected.length || busy} onClick={() => publish(selected[0])}>
                      Publish
                    </Button>
                  </SpaceBetween>
                }
              >
                Functions ({rows.length})
              </Header>
            }
            empty={<Box textAlign="center">No CloudFront Functions exist in this account.</Box>}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function CloudFrontFunction() {
  const { name } = useParams()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [stage, setStage] = useState('DEVELOPMENT')
  const [summary, setSummary] = useState(null)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account || !name) return
    setLoading(true)
    try {
      const detail = await action(account, region, 'describe-function', { Name: name, Stage: stage })
      if (!detail.ok) {
        setError(answerError(detail, `read ${name}`))
        setSummary(null)
      } else {
        setSummary(parseFunctionSummaryXml(detail.body))
        setError('')
      }
      const source = await action(account, region, 'get-function', { Name: name, Stage: stage })
      if (source.ok) {
        setCode(source.body || '')
        setCodeError('')
      } else {
        setCode('')
        setCodeError(source.error || `HTTP ${source.status}`)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, name, stage])

  useEffect(() => {
    load()
  }, [load])

  const publish = async () => {
    setBusy(true)
    try {
      const answer = await action(account, region, 'publish-function', { Name: name })
      if (!answer.ok) {
        addFlash('error', answerError(answer, `publish ${name}`))
        return
      }
      addFlash('success', `Function ${name} published.`)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const stageOptions = [
    { label: 'DEVELOPMENT', value: 'DEVELOPMENT' },
    { label: 'LIVE', value: 'LIVE' },
  ]

  return (
    <Shell breadcrumbs={[{ text: 'CloudFront' }, { text: 'Functions' }, { text: name }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={summary?.Comment || undefined}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button variant="primary" loading={busy} onClick={publish}>
                  Publish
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
          {error && <Alert type="error" header="Could not read the function">{error}</Alert>}
          <Container header={<Header variant="h2">Function details</Header>}>
            <SpaceBetween size="m">
              <FormField label="Stage">
                <Select
                  selectedOption={stageOptions.find((option) => option.value === stage) || stageOptions[0]}
                  onChange={({ detail }) => setStage(detail.selectedOption?.value || 'DEVELOPMENT')}
                  options={stageOptions}
                />
              </FormField>
              {summary && (
                <ColumnLayout columns={3} variant="text-grid">
                  <KeyValue label="Name">{text(summary.Name)}</KeyValue>
                  <KeyValue label="Status">{text(summary.Status)}</KeyValue>
                  <KeyValue label="Runtime">{text(summary.Runtime)}</KeyValue>
                  <KeyValue label="Stage">{text(summary.Stage)}</KeyValue>
                  <KeyValue label="Last modified">{stamp(summary.LastModifiedTime)}</KeyValue>
                  <KeyValue label="ARN"><span className="mono">{text(summary.FunctionARN)}</span></KeyValue>
                </ColumnLayout>
              )}
            </SpaceBetween>
          </Container>
          <Container header={<Header variant="h2">Function code</Header>}>
            {loading && <Box>Reading code...</Box>}
            {!loading && codeError && <Alert type="error" header="Could not read the code">{codeError}</Alert>}
            {!loading && !codeError && (
              <pre className="result-body" style={{ whiteSpace: 'pre-wrap' }}>{code || dash}</pre>
            )}
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

const ORIGIN_TYPES = [
  { label: 'S3', value: 's3' },
  { label: 'MediaStore', value: 'mediastore' },
  { label: 'MediaPackage V2', value: 'mediapackagev2' },
  { label: 'Lambda', value: 'lambda' },
]
const SIGNING_BEHAVIORS = [
  { label: 'Always sign requests', value: 'always' },
  { label: 'Do not sign requests', value: 'never' },
  { label: 'Do not override authorization header', value: 'no-override' },
]
const SIGNING_PROTOCOLS = [{ label: 'Signature V4', value: 'sigv4' }]

function optionsFor(list, value) {
  return list.find((option) => option.value === value) || list[0]
}

export function CloudFrontOriginAccess() {
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [form, setForm] = useState({
    Name: '',
    Description: '',
    OriginType: 's3',
    SigningBehavior: 'always',
    SigningProtocol: 'sigv4',
  })
  const [viewing, setViewing] = useState(null)
  const [viewError, setViewError] = useState('')
  const [deleting, setDeleting] = useState(null)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await action(account, region, 'list-origin-access-controls')
      if (!answer.ok) {
        setError(answerError(answer, 'read origin access controls'))
        setRows([])
      } else {
        setRows(parseOriginAccessControlList(answer.body))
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

  const openCreate = () => {
    setForm({
      Name: '',
      Description: '',
      OriginType: 's3',
      SigningBehavior: 'always',
      SigningProtocol: 'sigv4',
    })
    setFormError('')
    setEditing({ mode: 'create' })
  }

  const openEdit = async (row) => {
    setFormError('')
    setEditing({ mode: 'edit', Id: row.Id })
    setForm({
      Name: row.Name || '',
      Description: row.Description || '',
      OriginType: row.OriginAccessControlOriginType || 's3',
      SigningBehavior: row.SigningBehavior || 'always',
      SigningProtocol: row.SigningProtocol || 'sigv4',
    })
    const answer = await action(account, region, 'get-origin-access-control-config', { Id: row.Id })
    if (answer.ok) {
      const config = parseOriginAccessControlConfig(answer.body)
      setForm({
        Name: config.Name || row.Name || '',
        Description: config.Description || '',
        OriginType: config.OriginAccessControlOriginType || row.OriginAccessControlOriginType || 's3',
        SigningBehavior: config.SigningBehavior || row.SigningBehavior || 'always',
        SigningProtocol: config.SigningProtocol || row.SigningProtocol || 'sigv4',
      })
    }
  }

  const save = async () => {
    if (!form.Name.trim()) {
      setFormError('Name is required.')
      return
    }
    setBusy(true)
    setFormError('')
    try {
      const params = {
        Name: form.Name.trim(),
        Description: form.Description.trim(),
        OriginType: form.OriginType,
        SigningBehavior: form.SigningBehavior,
        SigningProtocol: form.SigningProtocol,
      }
      const answer =
        editing?.mode === 'edit'
          ? await action(account, region, 'update-origin-access-control', { Id: editing.Id, ...params })
          : await action(account, region, 'create-origin-access-control', params)
      if (!answer.ok) {
        setFormError(answer.error || `HTTP ${answer.status}`)
        return
      }
      addFlash('success', `Origin access control ${form.Name.trim()} ${editing?.mode === 'edit' ? 'updated' : 'created'}.`)
      setEditing(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const view = async (row) => {
    setViewError('')
    setViewing({ Id: row.Id, Name: row.Name })
    const answer = await action(account, region, 'get-origin-access-control', { Id: row.Id })
    if (!answer.ok) {
      setViewError(answer.error || `HTTP ${answer.status}`)
      return
    }
    setViewing(parseOriginAccessControl(answer.body))
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await action(account, region, 'delete-origin-access-control', { Id: deleting.Id })
      if (!answer.ok) {
        addFlash('error', answerError(answer, `delete ${deleting.Id}`))
        setDeleting(null)
        return
      }
      addFlash('success', `Origin access control ${deleting.Name || deleting.Id} deleted.`)
      setDeleting(null)
      setSelected([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const active = selected[0]

  return (
    <Shell breadcrumbs={[{ text: 'CloudFront' }, { text: 'Origin access' }]}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Origin access controls (OAC) sign CloudFront requests to private origins."
          >
            Origin access
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && <Alert type="error" header="Could not read origin access controls">{error}</Alert>}
          <ConsoleTable
            tableId="cloudfront-oacs"
            items={rows}
            loading={loading}
            itemNoun="origin access controls"
            preferencesTitle="Origin access control preferences"
            filterPlaceholder="Find origin access controls"
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              { id: 'id', header: 'ID', alwaysVisible: true, sortingField: 'Id', width: 160, cell: (item) => <span className="mono">{text(item.Id)}</span> },
              { id: 'name', header: 'Name', sortingField: 'Name', cell: (item) => text(item.Name) },
              { id: 'origin', header: 'Origin type', sortingField: 'OriginAccessControlOriginType', cell: (item) => text(item.OriginAccessControlOriginType) },
              { id: 'behavior', header: 'Signing behavior', sortingField: 'SigningBehavior', cell: (item) => text(item.SigningBehavior) },
              { id: 'protocol', header: 'Signing protocol', sortingField: 'SigningProtocol', cell: (item) => text(item.SigningProtocol) },
              { id: 'description', header: 'Description', sortingField: 'Description', cell: (item) => text(item.Description) },
            ]}
            header={
              <Header
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                    <Button disabled={!active} onClick={() => view(active)}>View details</Button>
                    <Button disabled={!active} onClick={() => openEdit(active)}>Edit</Button>
                    <Button disabled={!active} onClick={() => setDeleting(active)}>Delete</Button>
                    <Button variant="primary" onClick={openCreate}>Create access control</Button>
                  </SpaceBetween>
                }
              >
                Origin access controls ({rows.length})
              </Header>
            }
            empty={<Box textAlign="center">No origin access controls exist in this account.</Box>}
          />
        </SpaceBetween>

        <Modal
          visible={Boolean(editing)}
          onDismiss={() => setEditing(null)}
          header={editing?.mode === 'edit' ? 'Edit origin access control' : 'Create origin access control'}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEditing(null)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={save}>
                  {editing?.mode === 'edit' ? 'Save changes' : 'Create'}
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            {formError && <Alert type="error">{formError}</Alert>}
            <FormField label="Name" description="Unique across this account. Valid characters: letters, numbers and most special characters.">
              <Input value={form.Name} onChange={({ detail }) => setForm({ ...form, Name: detail.value })} />
            </FormField>
            <FormField label="Description - optional">
              <Input value={form.Description} onChange={({ detail }) => setForm({ ...form, Description: detail.value })} />
            </FormField>
            <FormField label="Signing behavior">
              <Select
                selectedOption={optionsFor(SIGNING_BEHAVIORS, form.SigningBehavior)}
                onChange={({ detail }) => setForm({ ...form, SigningBehavior: detail.selectedOption?.value || 'always' })}
                options={SIGNING_BEHAVIORS}
              />
            </FormField>
            <FormField label="Origin type">
              <Select
                selectedOption={optionsFor(ORIGIN_TYPES, form.OriginType)}
                onChange={({ detail }) => setForm({ ...form, OriginType: detail.selectedOption?.value || 's3' })}
                options={ORIGIN_TYPES}
              />
            </FormField>
            <FormField label="Signing protocol">
              <Select
                selectedOption={optionsFor(SIGNING_PROTOCOLS, form.SigningProtocol)}
                onChange={({ detail }) => setForm({ ...form, SigningProtocol: detail.selectedOption?.value || 'sigv4' })}
                options={SIGNING_PROTOCOLS}
              />
            </FormField>
          </SpaceBetween>
        </Modal>

        <Modal
          visible={Boolean(viewing)}
          onDismiss={() => setViewing(null)}
          header={`Origin access control ${viewing?.Name || viewing?.Id || ''}`}
          footer={
            <Box float="right">
              <Button onClick={() => setViewing(null)}>Close</Button>
            </Box>
          }
        >
          {viewError && <Alert type="error">{viewError}</Alert>}
          {viewing && !viewError && (
            <ColumnLayout columns={2} variant="text-grid">
              <KeyValue label="ID">{text(viewing.Id)}</KeyValue>
              <KeyValue label="Name">{text(viewing.Name)}</KeyValue>
              <KeyValue label="Origin type">{text(viewing.OriginAccessControlOriginType)}</KeyValue>
              <KeyValue label="Signing behavior">{text(viewing.SigningBehavior)}</KeyValue>
              <KeyValue label="Signing protocol">{text(viewing.SigningProtocol)}</KeyValue>
              <KeyValue label="Description">{text(viewing.Description)}</KeyValue>
            </ColumnLayout>
          )}
        </Modal>

        <Modal
          visible={Boolean(deleting)}
          onDismiss={() => setDeleting(null)}
          header={`Delete origin access control ${deleting?.Name || deleting?.Id || ''}?`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(null)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={remove}>Delete</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Box>Deleting this origin access control cannot be undone.</Box>
        </Modal>
      </ContentLayout>
    </Shell>
  )
}
