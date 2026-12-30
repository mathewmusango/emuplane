// AWS CloudFormation stack detail: the stack's overview, events, resources,
// parameters, outputs, template, change sets and drift. Every call is one
// `/api/exec` action, signed as the signed-in principal.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs'
import Link from '@cloudscape-design/components/link'
import CloudscapeModal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Spinner from '@cloudscape-design/components/spinner'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import ConsoleTable from '../components/ConsoleTable'
import CopyValue from '../components/CopyValue'
import KeyValueEditor from '../components/KeyValueEditor'
import S3UrlInput from '../components/S3UrlInput'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { consoleUrl } from '../consoleUrl'
import {
  DRIFT_STATUSES,
  cfnBreadcrumbs,
  cfnCall,
  changeActionType,
  changeSetStatusType,
  driftType,
  executionStatusType,
  linesFromPairs,
  pairsFromEntries,
  prettyTemplate,
  reply,
  resourceHref,
  stackStatusType,
  stamp,
  templateUrlNote,
  templateUrlPlaceholder,
  text,
} from './cloudformationShared'
import {
  parseChangeSet,
  parseChangeSets,
  parseDriftDetection,
  parseDriftStatus,
  parseEvents,
  parseResource,
  parseResourceDrift,
  parseResourceDrifts,
  parseResources,
  parseStacks,
  parseTemplate,
} from './cloudformationXml'

const ALL_DRIFT = { value: '', label: 'All drifts' }
const DRIFT_OPTIONS = [ALL_DRIFT, ...DRIFT_STATUSES.map((status) => ({ value: status, label: status }))]
const CAPABILITIES = ['CAPABILITY_IAM', 'CAPABILITY_NAMED_IAM', 'CAPABILITY_AUTO_EXPAND']

// A closed Cloudscape modal stays in the DOM; this wrapper unmounts it instead.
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

export function CloudFormationStack() {
  const { name } = useParams()
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [stack, setStack] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [tab, setTab] = useState('overview')
  const [refreshKey, setRefreshKey] = useState(0)
  const [modal, setModal] = useState('')

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true)
      const answer = await cfnCall(account, region, 'describe-stacks', { StackName: name })
      if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
        if (!quiet) setStack(null)
      } else {
        try {
          const found = parseStacks(answer.body).stacks[0] || null
          setStack(found)
          setError(found ? '' : `Stack ${name} was not found.`)
        } catch (err) {
          setError(err.message)
          if (!quiet) setStack(null)
        }
      }
      setLoading(false)
    },
    [account, region, name],
  )

  useEffect(() => {
    load()
  }, [load])

  const bump = useCallback(() => {
    load(true)
    setRefreshKey((key) => key + 1)
  }, [load])

  const inProgress = String(stack?.StackStatus || '').endsWith('_IN_PROGRESS')
  useEffect(() => {
    if (!inProgress) return undefined
    const timer = setInterval(bump, 5000)
    return () => clearInterval(timer)
  }, [inProgress, bump])

  const done = (message) => {
    setModal('')
    if (message) addFlash('success', message)
    bump()
  }

  const home = `/cloudformation/home?region=${region}`

  return (
    <Shell
      activeHref="/cloudformation/home"
      breadcrumbs={cfnBreadcrumbs(
        region,
        { text: 'Stacks', href: home },
        { text: name || 'Stack' },
      )}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={
              stack ? (
                <span>
                  Stack ID: <CopyValue value={stack.StackId} label="stack ID" />
                </span>
              ) : (
                'Reads the stack and everything the deploy recorded.'
              )
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh stack" onClick={bump} />
                <Button disabled={!stack} onClick={() => setModal('update')}>
                  Update stack
                </Button>
                <Button disabled={!stack} onClick={() => setModal('rollback')}>
                  Rollback stack
                </Button>
                <Button disabled={!stack} onClick={() => setModal('delete')}>
                  Delete stack
                </Button>
              </SpaceBetween>
            }
          >
            {name || 'Stack'}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert
              type="error"
              header="Could not read the stack"
              action={<Button onClick={bump}>Retry</Button>}
            >
              {error}
            </Alert>
          )}
          {loading && !stack ? (
            <Box textAlign="center" padding="xxl">
              <Spinner size="large" />
            </Box>
          ) : stack ? (
            <Tabs
              activeTabId={tab}
              onChange={({ detail }) => setTab(detail.activeTabId)}
              tabs={[
                { id: 'overview', label: 'Overview', content: <OverviewTab stack={stack} /> },
                {
                  id: 'events',
                  label: 'Events',
                  content: <EventsTab stack={stack} refreshKey={refreshKey} />,
                },
                {
                  id: 'resources',
                  label: 'Resources',
                  content: <ResourcesTab stack={stack} refreshKey={refreshKey} onChanged={bump} />,
                },
                {
                  id: 'parameters',
                  label: 'Parameters',
                  content: <ParametersTab stack={stack} />,
                },
                { id: 'outputs', label: 'Outputs', content: <OutputsTab stack={stack} /> },
                {
                  id: 'template',
                  label: 'Template',
                  content: <TemplateTab stack={stack} refreshKey={refreshKey} />,
                },
                {
                  id: 'changesets',
                  label: 'Change sets',
                  content: (
                    <ChangeSetsTab
                      stack={stack}
                      refreshKey={refreshKey}
                      onChanged={bump}
                      onMessage={addFlash}
                    />
                  ),
                },
                {
                  id: 'drift',
                  label: 'Drift',
                  content: <DriftTab stack={stack} refreshKey={refreshKey} onChanged={bump} />,
                },
              ]}
            />
          ) : (
            <Box textAlign="center">
              <Button onClick={() => navigate(home)}>Back to stacks</Button>
            </Box>
          )}
        </SpaceBetween>
      </ContentLayout>

      {stack && (
        <>
          <UpdateStackModal
            visible={modal === 'update'}
            stack={stack}
            onClose={() => setModal('')}
            onDone={done}
          />
          <RollbackStackModal
            visible={modal === 'rollback'}
            stack={stack}
            onClose={() => setModal('')}
            onDone={done}
          />
          <DeleteStackModal
            visible={modal === 'delete'}
            stack={stack}
            onClose={() => setModal('')}
            onDone={() => {
              setModal('')
              navigate(home)
            }}
          />
        </>
      )}
    </Shell>
  )
}

function OverviewTab({ stack }) {
  const drift = stack.DriftInformation || {}
  const driftStatus = drift.StackDriftStatus || 'NOT_CHECKED'
  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Stack info</Header>}>
        <KeyValuePairs
          columns={3}
          items={[
            { label: 'Stack name', value: stack.StackName },
            {
              label: 'Stack ID',
              value: <CopyValue value={stack.StackId} label="stack ID" />,
            },
            {
              label: 'Status',
              value: (
                <StatusIndicator type={stackStatusType(stack.StackStatus)}>
                  {text(stack.StackStatus)}
                </StatusIndicator>
              ),
            },
            { label: 'Status reason', value: text(stack.StackStatusReason) },
            { label: 'Description', value: text(stack.Description) },
            { label: 'Creation time', value: stamp(stack.CreationTime) },
            { label: 'Last updated', value: stamp(stack.LastUpdatedTime) },
            {
              label: 'Drift status',
              value: (
                <SpaceBetween size="xxs">
                  <StatusIndicator type={driftType(driftStatus)}>{driftStatus}</StatusIndicator>
                  {drift.LastCheckTimestamp && (
                    <Box color="text-body-secondary" fontSize="body-s">
                      Last checked {stamp(drift.LastCheckTimestamp)}
                    </Box>
                  )}
                </SpaceBetween>
              ),
            },
            {
              label: 'Termination protection',
              value: stack.EnableTerminationProtection ? 'Enabled' : 'Disabled',
            },
            {
              label: 'Rollback on failure',
              value: stack.DisableRollback ? 'Disabled' : 'Enabled',
            },
            {
              label: 'Capabilities',
              value: stack.Capabilities.length ? stack.Capabilities.join(', ') : 'None',
            },
          ]}
        />
      </Container>
      {stack.Tags.length > 0 && (
        <Container
          header={
            <Header variant="h2" counter={`(${stack.Tags.length})`}>
              Tags
            </Header>
          }
        >
          <ConsoleTable
            tableId="cloudformation-stack-tags"
            items={stack.Tags}
            trackBy={(item) => item.Key}
            columnDefinitions={[
              {
                id: 'key',
                header: 'Key',
                cell: (item) => text(item.Key),
                sortingField: 'Key',
              },
              {
                id: 'value',
                header: 'Value',
                cell: (item) => text(item.Value),
                sortingField: 'Value',
              },
            ]}
          />
        </Container>
      )}
    </SpaceBetween>
  )
}

function ParametersTab({ stack }) {
  return (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${stack.Parameters.length})`}
          description="The values the deploy resolved for the template's parameters; a NoEcho value reads back masked."
        >
          Parameters
        </Header>
      }
    >
      <ConsoleTable
        tableId="cloudformation-stack-parameters"
        items={stack.Parameters}
        trackBy={(item) => item.ParameterKey}
        columnDefinitions={[
          {
            id: 'key',
            header: 'Parameter key',
            cell: (item) => <span className="mono">{item.ParameterKey}</span>,
            sortingField: 'ParameterKey',
          },
          {
            id: 'value',
            header: 'Parameter value',
            cell: (item) => <span className="mono">{text(item.ParameterValue)}</span>,
          },
        ]}
        empty={<Box color="text-body-secondary">The stack declares no parameters.</Box>}
      />
    </Container>
  )
}

function OutputsTab({ stack }) {
  return (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${stack.Outputs.length})`}
          description="Values the template's Outputs section published. An output with an Export name is a cross-stack export."
        >
          Outputs
        </Header>
      }
    >
      <ConsoleTable
        tableId="cloudformation-stack-outputs"
        items={stack.Outputs}
        trackBy={(item) => item.OutputKey}
        columnDefinitions={[
          {
            id: 'key',
            header: 'Key',
            cell: (item) => <span className="mono">{item.OutputKey}</span>,
            sortingField: 'OutputKey',
          },
          {
            id: 'value',
            header: 'Value',
            cell: (item) => <CopyValue value={item.OutputValue} label="output value" />,
          },
          {
            id: 'description',
            header: 'Description',
            cell: (item) => text(item.Description),
          },
          {
            id: 'export',
            header: 'Export name',
            cell: (item) => text(item.ExportName),
          },
        ]}
        empty={
          <Box color="text-body-secondary">
            The stack publishes no outputs. An output appears once the deploy completes.
          </Box>
        }
      />
    </Container>
  )
}

function EventsTab({ stack, refreshKey }) {
  const { account, region } = useSession()
  const [events, setEvents] = useState([])
  const [nextToken, setNextToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [moreLoading, setMoreLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(
    async (token = '') => {
      if (token) setMoreLoading(true)
      else setLoading(true)
      setError('')
      const params = { StackName: stack.StackName }
      if (token) params.NextToken = token
      const answer = await cfnCall(account, region, 'describe-stack-events', params)
      if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
        if (!token) {
          setEvents([])
          setNextToken('')
        }
      } else {
        try {
          const page = parseEvents(answer.body)
          setEvents((current) => (token ? [...current, ...page.events] : page.events))
          setNextToken(page.nextToken || '')
        } catch (err) {
          setError(err.message)
          if (!token) {
            setEvents([])
            setNextToken('')
          }
        }
      }
      setLoading(false)
      setMoreLoading(false)
    },
    [account, region, stack.StackName],
  )

  useEffect(() => {
    load()
  }, [load, refreshKey])

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read the stack events">
          {error}
        </Alert>
      )}
      <ConsoleTable
        tableId="cloudformation-stack-events"
        items={events}
        paginated
        itemNoun="events"
        preferencesTitle="Event preferences"
        filterPlaceholder="Find an event by logical ID or reason"
        loading={loading}
        loadingText="Reading stack events"
        trackBy={(item) => item.EventId}
        header={
          <Header
            counter={`(${events.length})`}
            description="Newest first. Every status change of the stack and each resource it provisions."
            actions={
              <Button iconName="refresh" ariaLabel="Refresh events" onClick={() => load()} />
            }
          >
            Stack events
          </Header>
        }
        columnDefinitions={[
          {
            id: 'time',
            header: 'Timestamp',
            cell: (item) => stamp(item.Timestamp),
            sortingValue: (item) => Date.parse(item.Timestamp) || 0,
            width: 220,
          },
          {
            id: 'logical',
            header: 'Logical ID',
            cell: (item) => <span className="mono">{text(item.LogicalResourceId)}</span>,
            sortingField: 'LogicalResourceId',
          },
          {
            id: 'type',
            header: 'Type',
            cell: (item) => text(item.ResourceType),
            sortingField: 'ResourceType',
          },
          {
            id: 'status',
            header: 'Status',
            cell: (item) => (
              <StatusIndicator type={stackStatusType(item.ResourceStatus)}>
                {text(item.ResourceStatus)}
              </StatusIndicator>
            ),
            sortingField: 'ResourceStatus',
            width: 180,
          },
          {
            id: 'reason',
            header: 'Status reason',
            cell: (item) => text(item.ResourceStatusReason),
          },
        ]}
        empty={
          <Box color="text-body-secondary">No events recorded for this stack yet.</Box>
        }
      />
      {nextToken && (
        <Box textAlign="center">
          <Button loading={moreLoading} onClick={() => load(nextToken)}>
            Load more events
          </Button>
        </Box>
      )}
    </SpaceBetween>
  )
}

function PhysicalId({ resource, region }) {
  const href = resourceHref(resource)
  const value = resource?.PhysicalResourceId
  if (!href) return <span className="mono">{text(value)}</span>
  return (
    <Link
      external
      href={consoleUrl(`${href}${href.includes('?') ? '&' : '?'}region=${encodeURIComponent(region)}`)}
      externalIconAriaLabel="Opens in a new tab"
    >
      {value}
    </Link>
  )
}

function ResourcesTab({ stack, refreshKey, onChanged }) {
  const { account, region } = useSession()
  const [resources, setResources] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [drift, setDrift] = useState(null)
  const [driftError, setDriftError] = useState('')
  const [driftLoading, setDriftLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const answer = await cfnCall(account, region, 'describe-stack-resources', {
      StackName: stack.StackName,
    })
    if (!answer.ok) {
      setError(answer.error || `HTTP ${answer.status || 0}`)
      setResources([])
    } else {
      try {
        setResources(parseResources(answer.body).resources)
      } catch (err) {
        setError(err.message)
        setResources([])
      }
    }
    setLoading(false)
  }, [account, region, stack.StackName])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const openResource = async (resource) => {
    const logicalId = resource.LogicalResourceId
    setSelected(logicalId)
    setDetail(null)
    setDetailError('')
    setDrift(null)
    setDriftError('')
    setDetailLoading(true)
    const answer = await cfnCall(account, region, 'describe-stack-resource', {
      StackName: stack.StackName,
      LogicalResourceId: logicalId,
    })
    if (!answer.ok) {
      setDetailError(answer.error || `HTTP ${answer.status || 0}`)
    } else {
      try {
        setDetail(parseResource(answer.body).resource)
      } catch (err) {
        setDetailError(err.message)
      }
    }
    setDetailLoading(false)
  }

  const detectDrift = async () => {
    if (!selected) return
    setDriftLoading(true)
    setDriftError('')
    setDrift(null)
    const answer = await cfnCall(account, region, 'detect-stack-resource-drift', {
      StackName: stack.StackName,
      LogicalResourceId: selected,
    })
    if (!answer.ok) {
      setDriftError(answer.error || `HTTP ${answer.status || 0}`)
    } else {
      try {
        setDrift(parseResourceDrift(answer.body).drift)
        onChanged?.()
      } catch (err) {
        setDriftError(err.message)
      }
    }
    setDriftLoading(false)
  }

  const close = () => setSelected('')

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read the stack resources">
          {error}
        </Alert>
      )}
      <ConsoleTable
        tableId="cloudformation-stack-resources"
        items={resources}
        paginated
        itemNoun="resources"
        preferencesTitle="Resource preferences"
        filterPlaceholder="Find a resource by logical ID or type"
        loading={loading}
        loadingText="Reading stack resources"
        trackBy={(item) => item.LogicalResourceId}
        header={
          <Header
            counter={`(${resources.length})`}
            description="The resources this stack provisions. Open one to read its detail and check it for drift."
            actions={
              <Button iconName="refresh" ariaLabel="Refresh resources" onClick={() => load()} />
            }
          >
            Resources
          </Header>
        }
        columnDefinitions={[
          {
            id: 'logical',
            header: 'Logical ID',
            cell: (item) => (
              <button
                type="button"
                className="cfn-logical-id"
                title="Open resource details"
                onClick={() => openResource(item)}
              >
                {item.LogicalResourceId}
              </button>
            ),
            sortingField: 'LogicalResourceId',
            width: 180,
          },
          {
            id: 'physical',
            header: 'Physical ID',
            cell: (item) => <PhysicalId resource={item} region={region} />,
            sortingField: 'PhysicalResourceId',
            width: 320,
          },
          {
            id: 'type',
            header: 'Type',
            cell: (item) => text(item.ResourceType),
            sortingField: 'ResourceType',
            width: 260,
          },
          {
            id: 'status',
            header: 'Status',
            cell: (item) => (
              <StatusIndicator type={stackStatusType(item.ResourceStatus)}>
                {text(item.ResourceStatus)}
              </StatusIndicator>
            ),
            sortingField: 'ResourceStatus',
            width: 200,
          },
          {
            id: 'reason',
            header: 'Status reason',
            cell: (item) => text(item.ResourceStatusReason),
          },
        ]}
        empty={
          <Box color="text-body-secondary">
            No resources recorded for this stack yet. Resources appear as the deploy provisions them.
          </Box>
        }
      />

      <Modal
        visible={Boolean(selected)}
        onDismiss={close}
        size="large"
        header={`Resource ${selected}`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={close}>
                Close
              </Button>
              <Button loading={driftLoading} onClick={detectDrift}>
                Detect drift
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="l">
          {detailLoading && (
            <Box textAlign="center" padding="l">
              <Spinner size="large" />
            </Box>
          )}
          {detailError && (
            <Alert type="error" header="Could not read the resource">
              {detailError}
            </Alert>
          )}
          {detail && (
            <KeyValuePairs
              columns={2}
              items={[
                { label: 'Logical ID', value: detail.LogicalResourceId },
                {
                  label: 'Physical ID',
                  value: <PhysicalId resource={detail} region={region} />,
                },
                { label: 'Type', value: text(detail.ResourceType) },
                {
                  label: 'Status',
                  value: (
                    <StatusIndicator type={stackStatusType(detail.ResourceStatus)}>
                      {text(detail.ResourceStatus)}
                    </StatusIndicator>
                  ),
                },
                { label: 'Status reason', value: text(detail.ResourceStatusReason) },
                { label: 'Last updated', value: stamp(detail.Timestamp) },
                {
                  label: 'Drift status',
                  value: (
                    <StatusIndicator
                      type={driftType(detail.DriftInformation?.StackResourceDriftStatus)}
                    >
                      {detail.DriftInformation?.StackResourceDriftStatus || 'NOT_CHECKED'}
                    </StatusIndicator>
                  ),
                },
              ]}
            />
          )}
          {detail?.Metadata && (
            <Container header={<Header variant="h3">Metadata</Header>}>
              <pre className="result-body">{prettyTemplate(detail.Metadata)}</pre>
            </Container>
          )}
          {driftError && (
            <Alert
              type="error"
              header="Drift was not detected"
              dismissible
              onDismiss={() => setDriftError('')}
              i18nStrings={{ dismissAriaLabel: 'Dismiss drift error' }}
            >
              {driftError}
            </Alert>
          )}
          {drift && (
            <Container header={<Header variant="h3">Resource drift</Header>}>
              <SpaceBetween size="m">
                <StatusIndicator type={driftType(drift.StackResourceDriftStatus)}>
                  {drift.StackResourceDriftStatus}
                </StatusIndicator>
                {drift.DriftStatusReason && (
                  <Box color="text-body-secondary">{drift.DriftStatusReason}</Box>
                )}
                {drift.PropertyDifferences.length > 0 && (
                  <ConsoleTable
                    tableId="cloudformation-resource-drift-differences"
                    items={drift.PropertyDifferences}
                    trackBy={(item) => item.PropertyPath}
                    columnDefinitions={[
                      {
                        id: 'path',
                        header: 'Property',
                        cell: (item) => <span className="mono">{text(item.PropertyPath)}</span>,
                      },
                      {
                        id: 'expected',
                        header: 'Expected',
                        cell: (item) => text(item.ExpectedValue),
                      },
                      {
                        id: 'actual',
                        header: 'Actual',
                        cell: (item) => text(item.ActualValue),
                      },
                      {
                        id: 'type',
                        header: 'Difference',
                        cell: (item) => text(item.DifferenceType),
                        width: 130,
                      },
                    ]}
                  />
                )}
                {drift.PropertyDifferences.length === 0 && (
                  <Box color="text-body-secondary">
                    No property differs from what the template sets.
                  </Box>
                )}
              </SpaceBetween>
            </Container>
          )}
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

function TemplateTab({ stack, refreshKey }) {
  const { account, region } = useSession()
  const [stage, setStage] = useState({ value: 'Processed', label: 'Processed' })
  const [body, setBody] = useState('')
  const [stages, setStages] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const answer = await cfnCall(account, region, 'get-template', {
      StackName: stack.StackName,
      TemplateStage: stage.value,
    })
    if (!answer.ok) {
      setError(answer.error || `HTTP ${answer.status || 0}`)
      setBody('')
    } else {
      try {
        const template = parseTemplate(answer.body)
        setBody(template.body)
        setStages(template.stages)
      } catch (err) {
        setError(err.message)
        setBody('')
      }
    }
    setLoading(false)
  }, [account, region, stack.StackName, stage.value])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  return (
    <Container
      header={
        <Header
          variant="h2"
          description="The template the stack was created with. Processed is after its transforms; Original is as sent."
          actions={
            <SpaceBetween direction="horizontal" size="s">
              <Select
                selectedOption={stage}
                options={[
                  { value: 'Processed', label: 'Processed' },
                  { value: 'Original', label: 'Original' },
                ]}
                onChange={({ detail }) => setStage(detail.selectedOption)}
                ariaLabel="Template stage"
              />
              {body && (
                <CopyToClipboard
                  textToCopy={body}
                  textToDisplay="Copy template"
                  copyButtonAriaLabel="Copy template"
                  copySuccessText="Template copied"
                  copyErrorText="Could not copy the template"
                />
              )}
            </SpaceBetween>
          }
        >
          Template
        </Header>
      }
    >
      <SpaceBetween size="m">
        {error && (
          <Alert type="error" header="Could not read the template">
            {error}
          </Alert>
        )}
        {loading ? (
          <Box textAlign="center" padding="l">
            <Spinner size="large" />
          </Box>
        ) : (
          <pre className="result-body">{prettyTemplate(body)}</pre>
        )}
        {stages.length > 0 && (
          <Box color="text-body-secondary" fontSize="body-s">
            Stages available: {stages.join(', ')}
          </Box>
        )}
      </SpaceBetween>
    </Container>
  )
}

function ChangeSetsTab({ stack, refreshKey, onChanged, onMessage }) {
  const { account, region } = useSession()
  const [changeSets, setChangeSets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedName, setSelectedName] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [confirm, setConfirm] = useState('') // '' | 'execute' | 'delete'
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const answer = await cfnCall(account, region, 'list-change-sets', { StackName: stack.StackName })
    if (!answer.ok) {
      setError(answer.error || `HTTP ${answer.status || 0}`)
      setChangeSets([])
    } else {
      try {
        setChangeSets(parseChangeSets(answer.body).changeSets)
      } catch (err) {
        setError(err.message)
        setChangeSets([])
      }
    }
    setLoading(false)
  }, [account, region, stack.StackName])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const openSet = useCallback(
    async (changeSetName) => {
      setSelectedName(changeSetName)
      setDetail(null)
      setDetailError('')
      setActionError('')
      setDetailLoading(true)
      const answer = await cfnCall(account, region, 'describe-change-set', {
        ChangeSetName: changeSetName,
        StackName: stack.StackName,
      })
      if (!answer.ok) {
        setDetailError(answer.error || `HTTP ${answer.status || 0}`)
      } else {
        try {
          setDetail(parseChangeSet(answer.body))
        } catch (err) {
          setDetailError(err.message)
        }
      }
      setDetailLoading(false)
    },
    [account, region, stack.StackName],
  )

  const execute = async () => {
    if (!selectedName || busy) return
    setBusy(true)
    setActionError('')
    const answer = await cfnCall(account, region, 'execute-change-set', {
      ChangeSetName: selectedName,
      StackName: stack.StackName,
    })
    setBusy(false)
    const problem = reply(answer, 'execute the change set')
    if (problem) {
      setActionError(problem)
      return
    }
    setConfirm('')
    onMessage?.('success', `Change set ${selectedName} is executing.`)
    onChanged?.()
    openSet(selectedName)
  }

  const remove = async () => {
    if (!selectedName || busy) return
    setBusy(true)
    setActionError('')
    const answer = await cfnCall(account, region, 'delete-change-set', {
      ChangeSetName: selectedName,
      StackName: stack.StackName,
    })
    setBusy(false)
    const problem = reply(answer, 'delete the change set')
    if (problem) {
      setActionError(problem)
      return
    }
    setConfirm('')
    onMessage?.('success', `Change set ${selectedName} was deleted.`)
    setSelectedName('')
    setDetail(null)
    onChanged?.()
  }

  return (
    <SpaceBetween size="l">
      {error && (
        <Alert type="error" header="Could not read the change sets">
          {error}
        </Alert>
      )}
      <ConsoleTable
        tableId="cloudformation-change-sets"
        items={changeSets}
        paginated
        itemNoun="change sets"
        preferencesTitle="Change set preferences"
        filterPlaceholder="Find a change set by name"
        loading={loading}
        loadingText="Reading change sets"
        trackBy={(item) => item.ChangeSetId || item.ChangeSetName}
        header={
          <Header
            counter={`(${changeSets.length})`}
            description="A change set previews what a stack update would change before you execute it."
            actions={
              <SpaceBetween direction="horizontal" size="s">
                <Button iconName="refresh" ariaLabel="Refresh change sets" onClick={() => load()} />
                <Button variant="primary" onClick={() => setCreateOpen(true)}>
                  Create change set
                </Button>
              </SpaceBetween>
            }
          >
            Change sets
          </Header>
        }
        columnDefinitions={[
          {
            id: 'name',
            header: 'Change set name',
            cell: (item) => (
              <Button variant="inline-link" onClick={() => openSet(item.ChangeSetName)}>
                {item.ChangeSetName}
              </Button>
            ),
            sortingField: 'ChangeSetName',
          },
          {
            id: 'status',
            header: 'Status',
            cell: (item) => (
              <StatusIndicator type={changeSetStatusType(item.Status)}>
                {text(item.Status)}
              </StatusIndicator>
            ),
            sortingField: 'Status',
            width: 180,
          },
          {
            id: 'execution',
            header: 'Execution status',
            cell: (item) => (
              <StatusIndicator type={executionStatusType(item.ExecutionStatus)}>
                {text(item.ExecutionStatus)}
              </StatusIndicator>
            ),
            sortingField: 'ExecutionStatus',
            width: 180,
          },
          {
            id: 'created',
            header: 'Created',
            cell: (item) => stamp(item.CreationTime),
            sortingValue: (item) => Date.parse(item.CreationTime) || 0,
            width: 220,
          },
          {
            id: 'description',
            header: 'Description',
            cell: (item) => text(item.Description),
          },
        ]}
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box color="text-body-secondary">
                No change sets for this stack yet. Create one to preview an update.
              </Box>
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                Create change set
              </Button>
            </SpaceBetween>
          </Box>
        }
      />

      {selectedName && (
        <Container
          header={
            <Header
              variant="h2"
              description={detail ? detail.ChangeSetId : 'Reading the change set'}
              actions={
                <SpaceBetween direction="horizontal" size="s">
                  <Button
                    disabled={!detail || detail.ExecutionStatus !== 'AVAILABLE'}
                    onClick={() => {
                      setActionError('')
                      setConfirm('execute')
                    }}
                  >
                    Execute change set
                  </Button>
                  <Button
                    onClick={() => {
                      setActionError('')
                      setConfirm('delete')
                    }}
                  >
                    Delete change set
                  </Button>
                </SpaceBetween>
              }
            >
              {selectedName}
            </Header>
          }
        >
          <SpaceBetween size="l">
            {actionError && (
              <Alert type="error" header="The change set action was refused">
                {actionError}
              </Alert>
            )}
            {detailLoading && (
              <Box textAlign="center" padding="l">
                <Spinner size="large" />
              </Box>
            )}
            {detailError && (
              <Alert type="error" header="Could not read the change set">
                {detailError}
              </Alert>
            )}
            {detail && (
              <SpaceBetween size="l">
                <KeyValuePairs
                  columns={3}
                  items={[
                    {
                      label: 'Status',
                      value: (
                        <StatusIndicator type={changeSetStatusType(detail.Status)}>
                          {text(detail.Status)}
                        </StatusIndicator>
                      ),
                    },
                    {
                      label: 'Execution status',
                      value: (
                        <StatusIndicator type={executionStatusType(detail.ExecutionStatus)}>
                          {text(detail.ExecutionStatus)}
                        </StatusIndicator>
                      ),
                    },
                    { label: 'Status reason', value: text(detail.StatusReason) },
                    { label: 'Created', value: stamp(detail.CreationTime) },
                    { label: 'Description', value: text(detail.Description) },
                    {
                      label: 'Change set ID',
                      value: <CopyValue value={detail.ChangeSetId} label="change set ID" />,
                    },
                  ]}
                />
                <Header variant="h3" counter={`(${detail.Changes.length})`}>
                  Changes
                </Header>
                <ConsoleTable
                  tableId="cloudformation-change-set-changes"
                  items={detail.Changes}
                  trackBy={(item) => `${item.Action}:${item.LogicalResourceId}`}
                  columnDefinitions={[
                    {
                      id: 'action',
                      header: 'Action',
                      cell: (item) => (
                        <StatusIndicator type={changeActionType(item.Action)}>
                          {text(item.Action)}
                        </StatusIndicator>
                      ),
                      sortingField: 'Action',
                      width: 130,
                    },
                    {
                      id: 'logical',
                      header: 'Logical ID',
                      cell: (item) => <span className="mono">{text(item.LogicalResourceId)}</span>,
                      sortingField: 'LogicalResourceId',
                    },
                    {
                      id: 'type',
                      header: 'Resource type',
                      cell: (item) => text(item.ResourceType),
                      sortingField: 'ResourceType',
                    },
                    {
                      id: 'replacement',
                      header: 'Replacement',
                      cell: (item) => (item.Replacement ? text(item.Replacement) : '\u2014'),
                      width: 150,
                    },
                    {
                      id: 'scope',
                      header: 'Scope',
                      cell: (item) =>
                        item.Scope.length ? item.Scope.join(', ') : '\u2014',
                    },
                  ]}
                  empty={
                    <Box color="text-body-secondary">
                      This change set changes no resource. A set with no changes cannot be executed.
                    </Box>
                  }
                />
              </SpaceBetween>
            )}
          </SpaceBetween>
        </Container>
      )}

      <CreateChangeSetModal
        visible={createOpen}
        stack={stack}
        onClose={() => setCreateOpen(false)}
        onCreated={async (changeSetName) => {
          setCreateOpen(false)
          onMessage?.('success', `Change set ${changeSetName} was created.`)
          await load()
          openSet(changeSetName)
        }}
      />

      <Modal
        visible={confirm === 'execute'}
        onDismiss={() => setConfirm('')}
        header={`Execute ${selectedName}`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirm('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={execute}>
                Execute
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Executing starts the stack update this change set previews. The stack page follows the
            update as it runs.
          </Box>
          {actionError && (
            <Alert type="error" header="The change set was not executed">
              {actionError}
            </Alert>
          )}
        </SpaceBetween>
      </Modal>

      <Modal
        visible={confirm === 'delete'}
        onDismiss={() => setConfirm('')}
        header={`Delete ${selectedName}`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirm('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={remove}>
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Deleting the change set discards the preview. The stack and its resources are not changed.
          </Box>
          {actionError && (
            <Alert type="error" header="The change set was not deleted">
              {actionError}
            </Alert>
          )}
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

function CreateChangeSetModal({ visible, stack, onClose, onCreated }) {
  const { account, region, meta } = useSession()
  const [changeSetName, setChangeSetName] = useState('')
  const [changeSetType, setChangeSetType] = useState('UPDATE')
  const [usePrevious, setUsePrevious] = useState(true)
  const [templateBody, setTemplateBody] = useState('')
  const [templateUrl, setTemplateUrl] = useState('')
  const [description, setDescription] = useState('')
  const [parameters, setParameters] = useState([])
  const [tags, setTags] = useState([])
  const [capabilities, setCapabilities] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const toggleCapability = (value, checked) =>
    setCapabilities((current) =>
      checked ? [...new Set([...current, value])] : current.filter((item) => item !== value),
    )

  const submit = async () => {
    const name = changeSetName.trim()
    if (busy) return
    if (!name) {
      setError('Enter a change set name.')
      return
    }
    if (!usePrevious && !templateBody.trim() && !templateUrl.trim()) {
      setError('Paste a template body, enter a URL, or use the previous template.')
      return
    }
    setBusy(true)
    setError('')
    const params = {
      StackName: stack.StackName,
      ChangeSetName: name,
      ChangeSetType: changeSetType,
    }
    if (usePrevious) params.UsePreviousTemplate = 'true'
    else if (templateBody.trim()) params.TemplateBody = templateBody
    else params.TemplateURL = templateUrl.trim()
    if (description.trim()) params.Description = description.trim()
    const parameterLines = linesFromPairs(parameters)
    const tagLines = linesFromPairs(tags)
    if (parameterLines) params.Parameters = parameterLines
    if (tagLines) params.Tags = tagLines
    if (capabilities.length) params.Capabilities = capabilities.join(', ')
    const answer = await cfnCall(account, region, 'create-change-set', params)
    setBusy(false)
    const problem = reply(answer, 'create the change set')
    if (problem) {
      setError(problem)
      return
    }
    setChangeSetName('')
    setTemplateBody('')
    setDescription('')
    setParameters([])
    setTags([])
    onCreated(name)
  }

  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      size="large"
      header="Create change set"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              Create change set
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="l">
        {error && (
          <Alert type="error" header="The change set was not created">
            {error}
          </Alert>
        )}
        <FormField
          label="Change set name"
          description="A name the stack's change set list addresses it by."
        >
          <Input
            value={changeSetName}
            onChange={({ detail }) => setChangeSetName(detail.value)}
            placeholder="preview-update"
          />
        </FormField>
        <FormField label="Change set type">
          <RadioGroup
            value={changeSetType}
            onChange={({ detail }) => setChangeSetType(detail.value)}
            items={[
              { value: 'UPDATE', label: 'Update — preview a change to this stack' },
              { value: 'CREATE', label: 'Create — preview a new stack' },
            ]}
          />
        </FormField>
        <Checkbox
          checked={usePrevious}
          onChange={({ detail }) => setUsePrevious(detail.checked)}
        >
          Use the previous template
        </Checkbox>
        {!usePrevious && (
          <SpaceBetween size="m">
            <FormField label="Template body">
              <Textarea
                value={templateBody}
                onChange={({ detail }) => setTemplateBody(detail.value)}
                rows={8}
              />
            </FormField>
            <FormField label="Template URL" description={templateUrlNote(meta)}>
              <S3UrlInput
                value={templateUrl}
                onChange={({ detail }) => setTemplateUrl(detail.value)}
                placeholder={templateUrlPlaceholder(meta)}
              />
            </FormField>
          </SpaceBetween>
        )}
        <FormField label="Description">
          <Input
            value={description}
            onChange={({ detail }) => setDescription(detail.value)}
            placeholder="What this change set changes"
          />
        </FormField>
        <FormField label="Parameters" description="Key and value per row.">
          <KeyValueEditor
            items={parameters}
            onChange={setParameters}
            noun="Parameter"
            keyPlaceholder="ParameterKey"
            valuePlaceholder="ParameterValue"
          />
        </FormField>
        <FormField label="Tags" description="Key and value per row.">
          <KeyValueEditor items={tags} onChange={setTags} noun="Tag" />
        </FormField>
        <FormField label="Capabilities">
          <SpaceBetween size="xs">
            {CAPABILITIES.map((capability) => (
              <Checkbox
                key={capability}
                checked={capabilities.includes(capability)}
                onChange={({ detail }) => toggleCapability(capability, detail.checked)}
              >
                {capability}
              </Checkbox>
            ))}
          </SpaceBetween>
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function DriftTab({ stack, refreshKey, onChanged }) {
  const { account, region } = useSession()
  const [filter, setFilter] = useState(ALL_DRIFT)
  const [drifts, setDrifts] = useState([])
  const [nextToken, setNextToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [moreLoading, setMoreLoading] = useState(false)
  const [error, setError] = useState('')
  const [detecting, setDetecting] = useState(false)
  const [detection, setDetection] = useState(null)
  const [detectionError, setDetectionError] = useState('')
  const [selected, setSelected] = useState(null)

  const load = useCallback(
    async (token = '') => {
      if (token) setMoreLoading(true)
      else setLoading(true)
      setError('')
      const params = { StackName: stack.StackName }
      if (filter.value) params.StackResourceDriftStatusFilters = filter.value
      if (token) params.NextToken = token
      const answer = await cfnCall(account, region, 'describe-stack-resource-drifts', params)
      if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
        if (!token) {
          setDrifts([])
          setNextToken('')
        }
      } else {
        try {
          const page = parseResourceDrifts(answer.body)
          setDrifts((current) => (token ? [...current, ...page.drifts] : page.drifts))
          setNextToken(page.nextToken || '')
        } catch (err) {
          setError(err.message)
          if (!token) {
            setDrifts([])
            setNextToken('')
          }
        }
      }
      setLoading(false)
      setMoreLoading(false)
    },
    [account, region, stack.StackName, filter.value],
  )

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const detect = async () => {
    setDetecting(true)
    setDetection(null)
    setDetectionError('')
    const answer = await cfnCall(account, region, 'detect-stack-drift', {
      StackName: stack.StackName,
    })
    if (!answer.ok) {
      setDetecting(false)
      setDetectionError(answer.error || `HTTP ${answer.status || 0}`)
      return
    }
    let detectionId
    try {
      detectionId = parseDriftDetection(answer.body).detectionId
    } catch (err) {
      setDetecting(false)
      setDetectionError(err.message)
      return
    }
    const statusAnswer = await cfnCall(account, region, 'describe-stack-drift-detection-status', {
      StackDriftDetectionId: detectionId,
    })
    setDetecting(false)
    if (!statusAnswer.ok) {
      setDetectionError(statusAnswer.error || `HTTP ${statusAnswer.status || 0}`)
      return
    }
    try {
      setDetection(parseDriftStatus(statusAnswer.body))
    } catch (err) {
      setDetectionError(err.message)
      return
    }
    onChanged?.()
  }

  const detectionType =
    detection?.StackDriftStatus === 'IN_SYNC'
      ? 'success'
      : detection?.StackDriftStatus === 'DRIFTED'
        ? 'error'
        : detection?.StackDriftStatus === 'UNKNOWN'
          ? 'warning'
          : 'info'

  return (
    <SpaceBetween size="l">
      {detectionError && (
        <Alert
          type="error"
          header="Drift was not detected"
          dismissible
          onDismiss={() => setDetectionError('')}
          i18nStrings={{ dismissAriaLabel: 'Dismiss drift error' }}
        >
          {detectionError}
        </Alert>
      )}
      {detection && (
        <Alert
          type={detectionType}
          header={`Drift detection ${detection.DetectionStatus}`}
          action={<Button onClick={() => load()}>Refresh drifts</Button>}
          dismissible
          onDismiss={() => setDetection(null)}
          i18nStrings={{ dismissAriaLabel: 'Dismiss drift detection message' }}
        >
          Stack drift status: {detection.StackDriftStatus || 'UNKNOWN'}
          {detection.DriftedStackResourceCount
            ? ` — ${detection.DriftedStackResourceCount} drifted ${detection.DriftedStackResourceCount === '1' ? 'resource' : 'resources'}.`
            : '.'}
          {detection.DetectionStatusReason ? ` ${detection.DetectionStatusReason}` : ''}
        </Alert>
      )}
      {error && (
        <Alert type="error" header="Could not read the resource drifts">
          {error}
        </Alert>
      )}
      <ConsoleTable
        tableId="cloudformation-resource-drifts"
        items={drifts}
        paginated
        itemNoun="resource drifts"
        preferencesTitle="Drift preferences"
        loading={loading}
        loadingText="Reading resource drifts"
        trackBy={(item) => item.LogicalResourceId}
        header={
          <Header
            counter={`(${drifts.length})`}
            description="Only resources that were checked appear. Run Detect drift to compare them with the service's current record."
            actions={
              <SpaceBetween direction="horizontal" size="s">
                <Select
                  selectedOption={filter}
                  options={DRIFT_OPTIONS}
                  onChange={({ detail }) => setFilter(detail.selectedOption)}
                  ariaLabel="Drift status filter"
                />
                <Button iconName="refresh" ariaLabel="Refresh drifts" onClick={() => load()} />
                <Button variant="primary" loading={detecting} onClick={detect}>
                  Detect drift
                </Button>
              </SpaceBetween>
            }
          >
            Resource drifts
          </Header>
        }
        columnDefinitions={[
          {
            id: 'logical',
            header: 'Logical ID',
            cell: (item) => (
              <Button variant="inline-link" onClick={() => setSelected(item)}>
                {item.LogicalResourceId}
              </Button>
            ),
            sortingField: 'LogicalResourceId',
          },
          {
            id: 'type',
            header: 'Resource type',
            cell: (item) => text(item.ResourceType),
            sortingField: 'ResourceType',
          },
          {
            id: 'status',
            header: 'Drift status',
            cell: (item) => (
              <StatusIndicator type={driftType(item.StackResourceDriftStatus)}>
                {text(item.StackResourceDriftStatus)}
              </StatusIndicator>
            ),
            sortingField: 'StackResourceDriftStatus',
            width: 170,
          },
          {
            id: 'differences',
            header: 'Property differences',
            cell: (item) => String(item.PropertyDifferences.length),
            sortingValue: (item) => item.PropertyDifferences.length,
            width: 160,
          },
          {
            id: 'checked',
            header: 'Last checked',
            cell: (item) => stamp(item.Timestamp),
            sortingValue: (item) => Date.parse(item.Timestamp) || 0,
            width: 220,
          },
        ]}
        empty={
          <Box color="text-body-secondary">
            No resource drifts recorded. Run Detect drift to check the stack's resources.
          </Box>
        }
      />
      {nextToken && (
        <Box textAlign="center">
          <Button loading={moreLoading} onClick={() => load(nextToken)}>
            Load more drifts
          </Button>
        </Box>
      )}

      <Modal
        visible={Boolean(selected)}
        onDismiss={() => setSelected(null)}
        size="large"
        header={`Drift of ${selected?.LogicalResourceId || ''}`}
        footer={
          <Box float="right">
            <Button variant="link" onClick={() => setSelected(null)}>
              Close
            </Button>
          </Box>
        }
      >
        {selected && (
          <SpaceBetween size="l">
            <KeyValuePairs
              columns={2}
              items={[
                { label: 'Logical ID', value: selected.LogicalResourceId },
                {
                  label: 'Physical ID',
                  value: <CopyValue value={selected.PhysicalResourceId} label="physical ID" />,
                },
                { label: 'Type', value: text(selected.ResourceType) },
                {
                  label: 'Drift status',
                  value: (
                    <StatusIndicator type={driftType(selected.StackResourceDriftStatus)}>
                      {text(selected.StackResourceDriftStatus)}
                    </StatusIndicator>
                  ),
                },
                { label: 'Last checked', value: stamp(selected.Timestamp) },
                { label: 'Status reason', value: text(selected.DriftStatusReason) },
              ]}
            />
            {selected.PropertyDifferences.length > 0 && (
              <ConsoleTable
                tableId="cloudformation-drift-differences"
                items={selected.PropertyDifferences}
                trackBy={(item) => item.PropertyPath}
                columnDefinitions={[
                  {
                    id: 'path',
                    header: 'Property',
                    cell: (item) => <span className="mono">{text(item.PropertyPath)}</span>,
                  },
                  { id: 'expected', header: 'Expected', cell: (item) => text(item.ExpectedValue) },
                  { id: 'actual', header: 'Actual', cell: (item) => text(item.ActualValue) },
                  {
                    id: 'difference',
                    header: 'Difference',
                    cell: (item) => text(item.DifferenceType),
                    width: 130,
                  },
                ]}
              />
            )}
            {selected.ExpectedProperties && (
              <Container header={<Header variant="h3">Expected properties</Header>}>
                <pre className="result-body">{prettyTemplate(selected.ExpectedProperties)}</pre>
              </Container>
            )}
            {selected.ActualProperties && (
              <Container header={<Header variant="h3">Actual properties</Header>}>
                <pre className="result-body">{prettyTemplate(selected.ActualProperties)}</pre>
              </Container>
            )}
          </SpaceBetween>
        )}
      </Modal>
    </SpaceBetween>
  )
}

function UpdateStackModal({ visible, stack, onClose, onDone }) {
  const { account, region, meta } = useSession()
  const [usePrevious, setUsePrevious] = useState(false)
  const [templateBody, setTemplateBody] = useState('')
  const [templateUrl, setTemplateUrl] = useState('')
  const [parameters, setParameters] = useState([])
  const [tags, setTags] = useState([])
  const [capabilities, setCapabilities] = useState([])
  const [disableRollback, setDisableRollback] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!visible) return
    setUsePrevious(false)
    setTemplateBody('')
    setTemplateUrl('')
    setParameters(pairsFromEntries(stack.Parameters, 'ParameterKey', 'ParameterValue'))
    setTags(pairsFromEntries(stack.Tags, 'Key', 'Value'))
    setCapabilities([])
    setDisableRollback(false)
    setError('')
    // The form opens with the stack's current parameters and tags; a later poll does not reset edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const toggleCapability = (value, checked) =>
    setCapabilities((current) =>
      checked ? [...new Set([...current, value])] : current.filter((item) => item !== value),
    )

  const submit = async () => {
    if (busy) return
    if (!usePrevious && !templateBody.trim() && !templateUrl.trim()) {
      setError('Paste a template body, enter a URL, or use the previous template.')
      return
    }
    setBusy(true)
    setError('')
    const params = { StackName: stack.StackName }
    if (usePrevious) params.UsePreviousTemplate = 'true'
    else if (templateBody.trim()) params.TemplateBody = templateBody
    else params.TemplateURL = templateUrl.trim()
    const parameterLines = linesFromPairs(parameters)
    const tagLines = linesFromPairs(tags)
    if (parameterLines) params.Parameters = parameterLines
    if (tagLines) params.Tags = tagLines
    if (capabilities.length) params.Capabilities = capabilities.join(', ')
    if (disableRollback) params.DisableRollback = 'true'
    const answer = await cfnCall(account, region, 'update-stack', params)
    setBusy(false)
    const problem = reply(answer, 'update the stack')
    if (problem) {
      setError(problem)
      return
    }
    onDone('Stack update started.')
  }

  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      size="large"
      header={`Update ${stack.StackName}`}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              Update stack
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="l">
        {error && (
          <Alert type="error" header="The stack was not updated">
            {error}
          </Alert>
        )}
        <Checkbox
          checked={usePrevious}
          onChange={({ detail }) => setUsePrevious(detail.checked)}
        >
          Use the previous template
        </Checkbox>
        {!usePrevious && (
          <SpaceBetween size="m">
            <FormField label="Template body">
              <Textarea
                value={templateBody}
                onChange={({ detail }) => setTemplateBody(detail.value)}
                rows={8}
              />
            </FormField>
            <FormField label="Template URL" description={templateUrlNote(meta)}>
              <S3UrlInput
                value={templateUrl}
                onChange={({ detail }) => setTemplateUrl(detail.value)}
                placeholder={templateUrlPlaceholder(meta)}
              />
            </FormField>
          </SpaceBetween>
        )}
        <FormField
          label="Parameters"
          description="Key and value per row. Values the template defaults are filled in."
        >
          <KeyValueEditor
            items={parameters}
            onChange={setParameters}
            noun="Parameter"
            keyPlaceholder="ParameterKey"
            valuePlaceholder="ParameterValue"
          />
        </FormField>
        <FormField
          label="Tags"
          description="Key and value per row. These are the stack's current tags; edit a value, add a tag or remove one."
        >
          <KeyValueEditor items={tags} onChange={setTags} noun="Tag" />
        </FormField>
        <FormField label="Capabilities">
          <SpaceBetween size="xs">
            {CAPABILITIES.map((capability) => (
              <Checkbox
                key={capability}
                checked={capabilities.includes(capability)}
                onChange={({ detail }) => toggleCapability(capability, detail.checked)}
              >
                {capability}
              </Checkbox>
            ))}
          </SpaceBetween>
        </FormField>
        <Checkbox
          checked={disableRollback}
          onChange={({ detail }) => setDisableRollback(detail.checked)}
        >
          Disable rollback on failure
        </Checkbox>
      </SpaceBetween>
    </Modal>
  )
}

function RollbackStackModal({ visible, stack, onClose, onDone }) {
  const { account, region } = useSession()
  const [retain, setRetain] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!visible) return
    setRetain(false)
    setError('')
  }, [visible])

  const submit = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    const params = { StackName: stack.StackName }
    if (retain) params.RetainExceptOnCreate = 'true'
    const answer = await cfnCall(account, region, 'rollback-stack', params)
    setBusy(false)
    const problem = reply(answer, 'roll back the stack')
    if (problem) {
      setError(problem)
      return
    }
    onDone('Stack rollback started.')
  }

  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={`Rollback ${stack.StackName}`}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              Rollback stack
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>
          RollbackStack rolls a stack that failed with rollback disabled back to its last known
          stable state. It is available for a stack in CREATE_FAILED or UPDATE_FAILED; a healthy
          stack is refused.
        </Box>
        <Checkbox checked={retain} onChange={({ detail }) => setRetain(detail.checked)}>
          Retain resources created by the failed operation
        </Checkbox>
        {error && (
          <Alert type="error" header="The stack was not rolled back">
            {error}
          </Alert>
        )}
      </SpaceBetween>
    </Modal>
  )
}

function DeleteStackModal({ visible, stack, onClose, onDone }) {
  const { account, region } = useSession()
  const [retainResources, setRetainResources] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!visible) return
    setRetainResources('')
    setError('')
  }, [visible])

  const submit = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    const params = { StackName: stack.StackName }
    if (retainResources.trim()) params.RetainResources = retainResources.trim()
    const answer = await cfnCall(account, region, 'delete-stack', params)
    setBusy(false)
    const problem = reply(answer, 'delete the stack')
    if (problem) {
      setError(problem)
      return
    }
    onDone()
  }

  return (
    <Modal
      visible={visible}
      onDismiss={onClose}
      header={`Delete ${stack.StackName}`}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              Delete stack
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>
          Deleting a stack removes the resources it provisioned. A resource can be retained by
          logical ID instead of being deleted with the stack.
        </Box>
        <FormField
          label="Retain resources - optional"
          description="Comma-separated logical IDs to leave in place."
        >
          <Input
            value={retainResources}
            onChange={({ detail }) => setRetainResources(detail.value)}
            placeholder="Topic, Queue"
          />
        </FormField>
        {error && (
          <Alert type="error" header="The stack was not deleted">
            {error}
          </Alert>
        )}
      </SpaceBetween>
    </Modal>
  )
}
