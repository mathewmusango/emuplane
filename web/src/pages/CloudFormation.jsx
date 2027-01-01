// AWS CloudFormation: stacks, template tools, exports and stack sets. Every action runs
// through `/api/exec` as the signed-in principal; the stack detail page lives beside
// this file in CloudFormationStack.jsx.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs'
import Modal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import Toggle from '@cloudscape-design/components/toggle'
import Wizard from '@cloudscape-design/components/wizard'
import ConsoleTable from '../components/ConsoleTable'
import CopyValue from '../components/CopyValue'
import KeyValueEditor from '../components/KeyValueEditor'
import S3UrlInput from '../components/S3UrlInput'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import {
  cfnBreadcrumbs,
  cfnCall,
  detailedStatusType,
  driftType,
  instanceStatusType,
  linesFromPairs,
  prettyTemplate,
  reply,
  stackDriftCounts,
  stackStatusGroups,
  stackStatusType,
  stamp,
  templateUrlNote,
  templateUrlPlaceholder,
  text,
} from './cloudformationShared'
import {
  parseExports,
  parseStackInstances,
  parseStackSet,
  parseStackSummaries,
  parseTemplateSummary,
  parseTemplateValidation,
  stackNameFromArn,
} from './cloudformationXml'

// The AWS Stacks filter groups; the overview counts and the Filter status Select share one choice.
const STATUS_FILTERS = [
  { value: 'active', label: 'Active' },
  { value: 'failed', label: 'Failed' },
  { value: 'rolledBack', label: 'Rolled back' },
  { value: 'busy', label: 'In progress' },
  { value: 'deleted', label: 'Deleted' },
]
const ACTIVE_FILTER = STATUS_FILTERS[0]
const STACK_ACTIONS = [
  { id: 'drift', text: 'Detect drift' },
  { id: 'rollback', text: 'Continue update rollback', disabled: true },
]

// An overview count is the stacks table's filter, never a list of names.
function StackCount({ label, count, tone = '', active, onPick }) {
  return (
    <button
      type="button"
      className={`cfn-count${tone ? ` cfn-count--${tone}` : ''}`}
      aria-pressed={active}
      aria-label={`${label}: ${count}`}
      onClick={onPick}
    >
      <Box variant="awsui-key-label">{label}</Box>
      <span className="cfn-count__number">{count}</span>
    </button>
  )
}

export function CloudFormationStacks() {
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [stacks, setStacks] = useState([])
  const [nextToken, setNextToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [moreLoading, setMoreLoading] = useState(false)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState(ACTIVE_FILTER)
  const [viewNested, setViewNested] = useState(false)
  const [selected, setSelected] = useState([])
  const [modal, setModal] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(
    async (token = '') => {
      if (token) setMoreLoading(true)
      else setLoading(true)
      setError('')
      const params = {}
      if (token) params.NextToken = token
      const answer = await cfnCall(account, region, 'list-stacks', params)
      if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
        if (!token) {
          setStacks([])
          setNextToken('')
        }
      } else {
        try {
          const page = parseStackSummaries(answer.body)
          setStacks((current) => (token ? [...current, ...page.stacks] : page.stacks))
          setNextToken(page.nextToken || '')
        } catch (err) {
          setError(err.message)
          if (!token) {
            setStacks([])
            setNextToken('')
          }
        }
      }
      setLoading(false)
      setMoreLoading(false)
    },
    [account, region],
  )

  useEffect(() => {
    load()
  }, [load])

  const live = useMemo(
    () => stacks.filter((stack) => stack.StackStatus !== 'DELETE_COMPLETE'),
    [stacks],
  )
  const deleted = useMemo(
    () => stacks.filter((stack) => stack.StackStatus === 'DELETE_COMPLETE'),
    [stacks],
  )
  const attention = useMemo(() => stackStatusGroups(live), [live])
  const drift = useMemo(() => stackDriftCounts(live), [live])

  const rows = useMemo(() => {
    const groups = {
      active: live,
      failed: attention.failed,
      rolledBack: attention.rolledBack,
      busy: attention.busy,
      deleted,
    }
    const picked = groups[statusFilter.value] || live
    return viewNested ? picked : picked.filter((stack) => !stack.ParentId)
  }, [statusFilter.value, live, attention, deleted, viewNested])

  const open = (stack) =>
    navigate(`/cloudformation/stacks/${encodeURIComponent(stack.StackName)}?region=${region}`)

  // A card picks the Select's choice, so the two never disagree.
  const pickCard = (key) => {
    const value = key === 'all' ? 'active' : key
    setStatusFilter(STATUS_FILTERS.find((option) => option.value === value) || ACTIVE_FILTER)
    setSelected([])
  }

  const card = statusFilter.value === 'active' ? 'all' : statusFilter.value

  const filterStatus = (option) => {
    setStatusFilter(option || ACTIVE_FILTER)
    setSelected([])
  }

  const stackAction = async (id) => {
    if (id !== 'drift') return
    setNotice('')
    setError('')
    const answers = await Promise.all(
      selected.map((stack) =>
        cfnCall(account, region, 'detect-stack-drift', { StackName: stack.StackName }),
      ),
    )
    const problem = answers
      .map((answer, index) => reply(answer, `detect drift on ${selected[index].StackName}`))
      .find(Boolean)
    if (problem) setError(problem)
    else {
      setNotice(
        `Drift detection started for ${selected.length} stack${selected.length === 1 ? '' : 's'}.`,
      )
    }
    load()
  }

  return (
    <Shell
      activeHref="/cloudformation/home"
      breadcrumbs={cfnBreadcrumbs(region, { text: 'Stacks' }).slice(0, 2)}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Stacks in this account and the region the console is reading. A stack provisions the resources its template declares."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh stacks" onClick={() => load()} />
                <Button disabled={!selected.length} onClick={() => setModal('delete')}>
                  Delete stack
                </Button>
                <Button disabled={selected.length !== 1} onClick={() => open(selected[0])}>
                  Update stack
                </Button>
                <ButtonDropdown
                  disabled={!selected.length}
                  onItemClick={({ detail }) => stackAction(detail.id)}
                  items={STACK_ACTIONS}
                >
                  Stack actions
                </ButtonDropdown>
                <Button
                  variant="primary"
                  onClick={() => navigate(`/cloudformation/create?region=${region}`)}
                >
                  Create stack
                </Button>
              </SpaceBetween>
            }
          >
            Stacks
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert
              type="error"
              header="Could not read stacks"
              action={<Button onClick={() => load()}>Retry</Button>}
            >
              {error}
            </Alert>
          )}
          {notice && (
            <Alert type="success" dismissible onDismiss={() => setNotice('')}>
              {notice}
            </Alert>
          )}
          {!error && !loading && (
            <Container
              header={
                <Header
                  variant="h2"
                  description={`Stacks in this account and the Region the console is reading (${region}).`}
                >
                  Overview
                </Header>
              }
            >
              <ColumnLayout columns={4} variant="text-grid">
                <div>
                  <StackCount
                    label="Stacks"
                    count={live.length}
                    active={card === 'all'}
                    onPick={() => pickCard('all')}
                  />
                  <Box color="text-body-secondary">
                    {drift.inSync} in sync
                    {drift.drifted > 0 ? ` · ${drift.drifted} drifted` : ''}
                  </Box>
                </div>
                <div>
                  <StackCount
                    label="Failed"
                    count={attention.failed.length}
                    tone="error"
                    active={card === 'failed'}
                    onPick={() => pickCard('failed')}
                  />
                </div>
                <div>
                  <StackCount
                    label="Rolled back"
                    count={attention.rolledBack.length}
                    tone="warning"
                    active={card === 'rolledBack'}
                    onPick={() => pickCard('rolledBack')}
                  />
                </div>
                <div>
                  <StackCount
                    label="In progress"
                    count={attention.busy.length}
                    tone="info"
                    active={card === 'busy'}
                    onPick={() => pickCard('busy')}
                  />
                </div>
              </ColumnLayout>
            </Container>
          )}
          <ConsoleTable
            tableId="cloudformation-stacks"
            items={rows}
            paginated
            itemNoun="stacks"
            preferencesTitle="Stack preferences"
            filterPlaceholder="Search by stack name"
            filterAddon={
              <SpaceBetween direction="horizontal" size="xs" alignItems="end">
                <FormField label="Filter status" stretch={false}>
                  <Select
                    selectedOption={statusFilter}
                    options={STATUS_FILTERS}
                    onChange={({ detail }) => filterStatus(detail.selectedOption)}
                  />
                </FormField>
                <Toggle
                  checked={viewNested}
                  onChange={({ detail }) => {
                    setViewNested(detail.checked)
                    setSelected([])
                  }}
                >
                  View nested
                </Toggle>
              </SpaceBetween>
            }
            selectionType="multi"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            loading={loading}
            loadingText="Reading stacks"
            trackBy={(item) => item.StackId || item.StackName}
            header={<Header counter={`(${rows.length})`}>Stacks</Header>}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Stack name',
                cell: (item) => (
                  <Button variant="inline-link" onClick={() => open(item)}>
                    {item.StackName || item.StackId}
                  </Button>
                ),
                sortingField: 'StackName',
              },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={stackStatusType(item.StackStatus)}>
                    {text(item.StackStatus)}
                  </StatusIndicator>
                ),
                sortingField: 'StackStatus',
                width: 220,
              },
              {
                id: 'created',
                header: 'Created time',
                cell: (item) => stamp(item.CreationTime),
                sortingValue: (item) => Date.parse(item.CreationTime) || 0,
                width: 220,
              },
              {
                id: 'description',
                header: 'Description',
                cell: (item) => text(item.TemplateDescription || item.Description),
                sortingValue: (item) => item.TemplateDescription || item.Description || '',
              },
            ]}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">No stacks to display.</Box>
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/cloudformation/create?region=${region}`)}
                  >
                    Create stack
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
          {nextToken && (
            <Box textAlign="center">
              <Button loading={moreLoading} onClick={() => load(nextToken)}>
                Load more stacks
              </Button>
            </Box>
          )}
        </SpaceBetween>
      </ContentLayout>
      <DeleteStacksModal
        visible={modal === 'delete'}
        stacks={selected}
        onClose={() => setModal('')}
        onDone={(message) => {
          setModal('')
          setSelected([])
          setNotice(message)
          load()
        }}
      />
    </Shell>
  )
}

// Delete stack from the list: one call per selected stack, with the retain option on a single one.
function DeleteStacksModal({ visible, stacks, onClose, onDone }) {
  const { account, region } = useSession()
  const [retainResources, setRetainResources] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!visible) return
    setRetainResources('')
    setError('')
  }, [visible])

  if (!visible) return null

  const single = stacks.length === 1

  const submit = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    const problems = []
    for (const stack of stacks) {
      const params = { StackName: stack.StackName }
      if (single && retainResources.trim()) params.RetainResources = retainResources.trim()
      const answer = await cfnCall(account, region, 'delete-stack', params)
      const problem = reply(answer, `delete ${stack.StackName}`)
      if (problem) problems.push(problem)
    }
    setBusy(false)
    if (problems.length) {
      setError(problems.join(' '))
      return
    }
    onDone(`Delete started for ${stacks.length} stack${single ? '' : 's'}.`)
  }

  return (
    <Modal
      visible
      onDismiss={onClose}
      header={single ? `Delete ${stacks[0].StackName}` : `Delete ${stacks.length} stacks`}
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
          Deleting a stack removes the resources it provisioned.{' '}
          {single
            ? 'A resource can be retained by logical ID instead of being deleted with the stack.'
            : 'Every selected stack is deleted, one call each.'}
        </Box>
        {!single && (
          <Box color="text-body-secondary">
            {stacks.map((stack) => stack.StackName).join(', ')}
          </Box>
        )}
        {single && (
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
        )}
        {error && (
          <Alert type="error" header="The stacks were not deleted">
            {error}
          </Alert>
        )}
      </SpaceBetween>
    </Modal>
  )
}

export function CloudFormationCreate() {
  const { account, region, meta } = useSession()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [prepare, setPrepare] = useState('existing')
  const [stackName, setStackName] = useState('')
  const [source, setSource] = useState('url')
  const [templateBody, setTemplateBody] = useState('')
  const [fileName, setFileName] = useState('')
  const [templateUrl, setTemplateUrl] = useState('')
  const [parameters, setParameters] = useState([])
  const [tags, setTags] = useState([])
  const [capabilities, setCapabilities] = useState([])
  const [failureMode, setFailureMode] = useState('ROLLBACK')
  const [termination, setTermination] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const home = `/cloudformation/home?region=${region}`

  const toggleCapability = (value, checked) =>
    setCapabilities((current) =>
      checked ? [...new Set([...current, value])] : current.filter((item) => item !== value),
    )

  const readTemplate = async (event) => {
    const file = event.target.files && event.target.files[0]
    if (!file) return
    setFileName(file.name)
    setError('')
    setTemplateBody(await file.text())
  }

  const rowsOf = (pairs) =>
    pairs.filter((pair) => String(pair.key || '').trim()).map((pair) => `${pair.key}=${pair.value}`)

  // A step keeps Next until what it asks for is filled in.
  const stepProblem = () => {
    if (step === 0) {
      if (source === 'url') {
        return templateUrl.trim() ? '' : 'Enter the Amazon S3 URL of the template.'
      }
      if (source === 'upload') return templateBody.trim() ? '' : 'Choose a template file.'
      return templateBody.trim() ? '' : 'Paste the template body.'
    }
    if (step === 1) return stackName.trim() ? '' : 'Enter a stack name.'
    return ''
  }

  const submit = async () => {
    const name = stackName.trim()
    if (busy) return
    if (source === 'url' ? !templateUrl.trim() : !templateBody.trim()) {
      setError(
        source === 'url'
          ? 'Enter the Amazon S3 URL of the template.'
          : source === 'upload'
            ? 'Choose a template file.'
            : 'Paste the template body.',
      )
      return
    }
    setBusy(true)
    setError('')
    const params = { StackName: name }
    if (source === 'url') params.TemplateURL = templateUrl.trim()
    else params.TemplateBody = templateBody
    const parameterLines = linesFromPairs(parameters)
    const tagLines = linesFromPairs(tags)
    if (parameterLines) params.Parameters = parameterLines
    if (tagLines) params.Tags = tagLines
    if (capabilities.length) params.Capabilities = capabilities.join(', ')
    if (failureMode === 'DELETE') params.OnFailure = 'DELETE'
    if (failureMode === 'DO_NOTHING') params.DisableRollback = 'true'
    if (termination) params.EnableTerminationProtection = 'true'
    const answer = await cfnCall(account, region, 'create-stack', params)
    setBusy(false)
    const problem = reply(answer, 'create the stack')
    if (problem) {
      setError(problem)
      return
    }
    navigate(`/cloudformation/stacks/${encodeURIComponent(name)}?region=${region}`)
  }

  const failureLabel = {
    ROLLBACK: 'Roll back all stack resources',
    DELETE: 'Delete all resources created during the failed stack operation',
    DO_NOTHING: 'Preserve successfully provisioned resources',
  }[failureMode]

  return (
    <Shell
      activeHref="/cloudformation/home"
      breadcrumbs={cfnBreadcrumbs(
        region,
        { text: 'Stacks', href: home },
        { text: 'Create stack' },
      )}
    >
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => {
          const problem = stepProblem()
          if (problem && detail.reason === 'next') {
            setError(problem)
            return
          }
          setError('')
          setStep(detail.requestedStepIndex)
        }}
        onCancel={() => navigate(home)}
        onSubmit={submit}
        submitButtonText="Create stack"
        cancelButtonText="Cancel"
        i18nStrings={{
          stepNumberLabel: (number) => `Step ${number}`,
          collapsedStepsLabel: (number, total) => `Step ${number} of ${total}`,
          skipToButtonLabel: (stepItem, number) => `Skip to ${stepItem.title} (step ${number})`,
          navigationAriaLabel: 'Wizard steps',
          errorIconAriaLabel: 'Error',
          optional: 'optional',
        }}
        steps={[
          {
            title: 'Create stack',
            description: 'Provide a template: an S3 URL, an uploaded file, or the body itself.',
            content: (
              <SpaceBetween size="l">
                {error && step === 0 && (
                  <Alert type="error" header="The template is not ready">
                    {error}
                  </Alert>
                )}
                <Container
                  header={
                    <Header
                      variant="h2"
                      description="Every stack is based on a template: a JSON or YAML file that declares the resources to create."
                    >
                      Prerequisite - Prepare template
                    </Header>
                  }
                >
                  <FormField label="Prepare template">
                    <RadioGroup
                      value={prepare}
                      onChange={({ detail }) => setPrepare(detail.value)}
                      items={[
                        {
                          value: 'existing',
                          label: 'Choose an existing template',
                          description: 'Upload or choose an existing template.',
                        },
                        {
                          value: 'studio',
                          label: 'Build with template studio',
                          description: 'Validate the template in Template studio first.',
                        },
                      ]}
                    />
                  </FormField>
                </Container>

                {prepare === 'studio' && (
                  <Container
                    header={
                      <Header
                        variant="h2"
                        description="Validate the template in Template studio, then paste it into Template body here."
                      >
                        Template studio
                      </Header>
                    }
                  >
                    <Button onClick={() => navigate(`/cloudformation/templates?region=${region}`)}>
                      Open Template studio
                    </Button>
                  </Container>
                )}

                <Container header={<Header variant="h2">Specify template</Header>}>
                  <SpaceBetween size="l">
                    <FormField label="Template source">
                      <RadioGroup
                        value={source}
                        onChange={({ detail }) => setSource(detail.value)}
                        items={[
                          { value: 'url', label: 'Amazon S3 URL' },
                          { value: 'upload', label: 'Upload a template file' },
                          { value: 'body', label: 'Template body' },
                        ]}
                      />
                    </FormField>

                    {source === 'url' && (
                      <FormField label="Amazon S3 URL" description={templateUrlNote(meta)}>
                        <S3UrlInput
                          value={templateUrl}
                          onChange={({ detail }) => setTemplateUrl(detail.value)}
                          placeholder={templateUrlPlaceholder(meta)}
                        />
                      </FormField>
                    )}

                    {source === 'upload' && (
                      <FormField
                        label="Upload a template file"
                        description="JSON or YAML formatted file. The file is read into the stack's TemplateBody."
                      >
                        <SpaceBetween size="xs">
                          <input
                            type="file"
                            accept=".json,.yaml,.yml,application/json,text/yaml"
                            aria-label="Choose a template file"
                            onChange={readTemplate}
                          />
                          <Box color="text-body-secondary">{fileName || 'No file chosen.'}</Box>
                        </SpaceBetween>
                      </FormField>
                    )}

                    {source === 'body' && (
                      <FormField
                        label="Template body"
                        description="JSON or YAML. The template declares the resources the stack creates."
                      >
                        <Textarea
                          value={templateBody}
                          onChange={({ detail }) => setTemplateBody(detail.value)}
                          rows={12}
                          placeholder={
                            '{\n  "Resources": {\n    "Topic": { "Type": "AWS::SNS::Topic" }\n  }\n}'
                          }
                        />
                      </FormField>
                    )}
                  </SpaceBetween>
                </Container>
              </SpaceBetween>
            ),
          },
          {
            title: 'Specify stack details',
            description: 'Name the stack and fill in the values its template asks for.',
            content: (
              <SpaceBetween size="l">
                {error && step === 1 && (
                  <Alert type="error" header="The stack is not named">
                    {error}
                  </Alert>
                )}
                <Container header={<Header variant="h2">Provide a stack name</Header>}>
                  <FormField
                    label="Stack name"
                    description="Stack name must contain only letters (a-z, A-Z), numbers (0-9), and hyphens (-) and start with a letter. Max 128 characters."
                    constraintText={`Character count: ${stackName.length}/128`}
                  >
                    <Input
                      value={stackName}
                      onChange={({ detail }) => setStackName(detail.value)}
                      placeholder="Enter a stack name"
                    />
                  </FormField>
                </Container>
                <Container header={<Header variant="h2">Parameters</Header>}>
                  <FormField
                    label="Parameters"
                    description="Key and value per row. A parameter the template defaults can be left out."
                  >
                    <KeyValueEditor
                      items={parameters}
                      onChange={setParameters}
                      noun="Parameter"
                      keyPlaceholder="ParameterKey"
                      valuePlaceholder="ParameterValue"
                    />
                  </FormField>
                </Container>
                <Container header={<Header variant="h2">Tags - optional</Header>}>
                  <FormField
                    label="Tags"
                    description="Tags are key-value pairs applied to the stack. A stack carries up to 50 unique tags."
                  >
                    <KeyValueEditor items={tags} onChange={setTags} noun="Tag" />
                  </FormField>
                </Container>
              </SpaceBetween>
            ),
          },
          {
            title: 'Configure stack options',
            description: 'Acknowledge capabilities and choose what a failed deploy does.',
            content: (
              <SpaceBetween size="l">
                <Container header={<Header variant="h2">Capabilities</Header>}>
                  <FormField
                    label="Capabilities"
                    description="Acknowledge the resources the template creates that need a capability."
                  >
                    <SpaceBetween size="xs">
                      <Checkbox
                        checked={capabilities.includes('CAPABILITY_IAM')}
                        onChange={({ detail }) => toggleCapability('CAPABILITY_IAM', detail.checked)}
                      >
                        CAPABILITY_IAM — the template creates or updates IAM resources
                      </Checkbox>
                      <Checkbox
                        checked={capabilities.includes('CAPABILITY_NAMED_IAM')}
                        onChange={({ detail }) =>
                          toggleCapability('CAPABILITY_NAMED_IAM', detail.checked)
                        }
                      >
                        CAPABILITY_NAMED_IAM — the template names IAM resources
                      </Checkbox>
                      <Checkbox
                        checked={capabilities.includes('CAPABILITY_AUTO_EXPAND')}
                        onChange={({ detail }) =>
                          toggleCapability('CAPABILITY_AUTO_EXPAND', detail.checked)
                        }
                      >
                        CAPABILITY_AUTO_EXPAND — process transforms such as macros
                      </Checkbox>
                    </SpaceBetween>
                  </FormField>
                </Container>
                <Container header={<Header variant="h2">Stack failure options</Header>}>
                  <FormField
                    label="Stack failure options"
                    description="What the stack does if creating a resource fails."
                  >
                    <RadioGroup
                      value={failureMode}
                      onChange={({ detail }) => setFailureMode(detail.value)}
                      items={[
                        {
                          value: 'ROLLBACK',
                          label: 'Roll back all stack resources',
                          description: 'The stack returns to its previous state.',
                        },
                        {
                          value: 'DELETE',
                          label: 'Delete all resources created during the failed stack operation',
                          description: 'Everything the failed deploy made is removed.',
                        },
                        {
                          value: 'DO_NOTHING',
                          label: 'Preserve successfully provisioned resources',
                          description: 'The stack keeps what was created so you can inspect it.',
                        },
                      ]}
                    />
                  </FormField>
                </Container>
                <Container header={<Header variant="h2">Termination protection</Header>}>
                  <Checkbox
                    checked={termination}
                    onChange={({ detail }) => setTermination(detail.checked)}
                  >
                    Enable termination protection — refuse DeleteStack until it is turned off
                  </Checkbox>
                </Container>
              </SpaceBetween>
            ),
          },
          {
            title: 'Review and create',
            description: 'Check what the stack will carry, then create it.',
            content: (
              <SpaceBetween size="l">
                {error && (
                  <Alert type="error" header="The stack was not created">
                    {error}
                  </Alert>
                )}
                <Container header={<Header variant="h2">Review and create</Header>}>
                  <KeyValuePairs
                    columns={2}
                    items={[
                      {
                        label: 'Prepare template',
                        value:
                          prepare === 'studio'
                            ? 'Build with template studio'
                            : 'Choose an existing template',
                      },
                      {
                        label: 'Template source',
                        value:
                          source === 'url'
                            ? 'Amazon S3 URL'
                            : source === 'upload'
                              ? `Upload: ${fileName || 'no file chosen'}`
                              : 'Template body',
                      },
                      { label: 'Stack name', value: text(stackName.trim()) },
                      { label: 'Parameters', value: text(rowsOf(parameters).join(', ')) },
                      { label: 'Tags', value: text(rowsOf(tags).join(', ')) },
                      {
                        label: 'Capabilities',
                        value: text(capabilities.join(', ')),
                      },
                      { label: 'Stack failure option', value: failureLabel },
                      {
                        label: 'Termination protection',
                        value: termination ? 'Enabled' : 'Disabled',
                      },
                    ]}
                  />
                </Container>
              </SpaceBetween>
            ),
          },
        ]}
      />
    </Shell>
  )
}

function TemplateReport({ report }) {
  return (
    <SpaceBetween size="l">
      {report.capabilitiesReason && (
        <Alert type="warning" header="Capabilities required">
          {report.capabilitiesReason}
        </Alert>
      )}
      <Container header={<Header variant="h2">Template details</Header>}>
        <KeyValuePairs
          columns={2}
          items={[
            { label: 'Description', value: text(report.description) },
            {
              label: 'Capabilities',
              value: report.capabilities.length ? report.capabilities.join(', ') : 'None required',
            },
            {
              label: 'Declared transforms',
              value: report.declaredTransforms.length
                ? report.declaredTransforms.join(', ')
                : 'None',
            },
          ]}
        />
      </Container>
      {report.resourceTypes.length > 0 && (
        <Container
          header={
            <Header variant="h2" counter={`(${report.resourceTypes.length})`}>
              Resource types
            </Header>
          }
        >
          <SpaceBetween size="xs">
            {report.resourceTypes.map((type) => (
              <Box key={type}>
                <span className="mono">{type}</span>
              </Box>
            ))}
          </SpaceBetween>
        </Container>
      )}
      <Container
        header={
          <Header variant="h2" counter={`(${report.parameters.length})`}>
            Parameters
          </Header>
        }
      >
        <ConsoleTable
          tableId="cloudformation-template-parameters"
          items={report.parameters}
          trackBy={(item) => item.ParameterKey}
          columnDefinitions={[
            {
              id: 'key',
              header: 'Parameter key',
              cell: (item) => <span className="mono">{item.ParameterKey}</span>,
              sortingField: 'ParameterKey',
            },
            {
              id: 'default',
              header: 'Default value',
              cell: (item) => (item.NoEcho ? '****' : text(item.DefaultValue)),
            },
            {
              id: 'noEcho',
              header: 'NoEcho',
              cell: (item) => (item.NoEcho ? 'Yes' : 'No'),
              width: 90,
            },
            {
              id: 'description',
              header: 'Description',
              cell: (item) => text(item.Description),
            },
          ]}
          empty={<Box color="text-body-secondary">The template declares no parameters.</Box>}
        />
      </Container>
    </SpaceBetween>
  )
}

export function CloudFormationTemplateTools() {
  const { account, region, meta } = useSession()
  const [tab, setTab] = useState('validate')
  const [templateBody, setTemplateBody] = useState('')
  const [templateUrl, setTemplateUrl] = useState('')
  const [stackName, setStackName] = useState('')
  const [validating, setValidating] = useState(false)
  const [validation, setValidation] = useState(null)
  const [summarising, setSummarising] = useState(false)
  const [summary, setSummary] = useState(null)

  const templateParams = () => {
    const params = {}
    if (templateBody.trim()) params.TemplateBody = templateBody
    if (templateUrl.trim()) params.TemplateURL = templateUrl.trim()
    return params
  }

  const validate = async () => {
    setValidating(true)
    setValidation(null)
    const params = templateParams()
    if (!templateBody.trim() && !templateUrl.trim()) {
      setValidating(false)
      setValidation({ ok: false, error: 'Paste a template body or enter a template URL first.' })
      return
    }
    const answer = await cfnCall(account, region, 'validate-template', params)
    setValidating(false)
    if (!answer.ok) {
      setValidation({ ok: false, error: answer.error || `HTTP ${answer.status || 0}` })
      return
    }
    try {
      setValidation({ ok: true, report: parseTemplateValidation(answer.body) })
    } catch (err) {
      setValidation({ ok: false, error: err.message })
    }
  }

  const summarise = async () => {
    setSummarising(true)
    setSummary(null)
    const params = templateParams()
    if (stackName.trim()) params.StackName = stackName.trim()
    if (!params.TemplateBody && !params.TemplateURL && !params.StackName) {
      setSummarising(false)
      setSummary({ ok: false, error: 'Paste a template body, enter a URL, or name a stack.' })
      return
    }
    const answer = await cfnCall(account, region, 'get-template-summary', params)
    setSummarising(false)
    if (!answer.ok) {
      setSummary({ ok: false, error: answer.error || `HTTP ${answer.status || 0}` })
      return
    }
    try {
      setSummary({ ok: true, report: parseTemplateSummary(answer.body) })
    } catch (err) {
      setSummary({ ok: false, error: err.message })
    }
  }

  const templateFields = (
    <SpaceBetween size="l">
      <FormField
        label="Template body"
        description="JSON or YAML. Pasting a body takes precedence over a URL."
      >
        <Textarea
          value={templateBody}
          onChange={({ detail }) => setTemplateBody(detail.value)}
          rows={10}
          placeholder={'{\n  "Resources": {\n    "Topic": { "Type": "AWS::SNS::Topic" }\n  }\n}'}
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
  )

  return (
    <Shell
      activeHref="/cloudformation/templates"
      breadcrumbs={cfnBreadcrumbs(region, { text: 'Template studio' }).slice(0, 2)}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Check a template before a stack uses it, and read what the template declares."
          >
            Template studio
          </Header>
        }
      >
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: 'validate',
              label: 'Validate template',
              content: (
                <SpaceBetween size="l">
                  <Form
                    actions={
                      <Button variant="primary" loading={validating} onClick={validate}>
                        Validate template
                      </Button>
                    }
                  >
                    <Container header={<Header variant="h2">Template to validate</Header>}>
                      {templateFields}
                    </Container>
                  </Form>
                  {validation && !validation.ok && (
                    <Alert type="error" header="The template is not valid">
                      {validation.error}
                    </Alert>
                  )}
                  {validation?.ok && (
                    <Alert type="success" header="The template is valid">
                      ValidateTemplate accepted the template and reports what it declares.
                    </Alert>
                  )}
                  {validation?.ok && <TemplateReport report={validation.report} />}
                </SpaceBetween>
              ),
            },
            {
              id: 'summary',
              label: 'Template summary',
              content: (
                <SpaceBetween size="l">
                  <Form
                    actions={
                      <Button variant="primary" loading={summarising} onClick={summarise}>
                        Read template summary
                      </Button>
                    }
                  >
                    <Container header={<Header variant="h2">Template to summarise</Header>}>
                      <SpaceBetween size="l">
                        {templateFields}
                        <FormField
                          label="Stack name - optional"
                          description="With no template given, the summary reads the template a deployed stack stores."
                        >
                          <Input
                            value={stackName}
                            onChange={({ detail }) => setStackName(detail.value)}
                            placeholder="my-stack"
                          />
                        </FormField>
                      </SpaceBetween>
                    </Container>
                  </Form>
                  {summary && !summary.ok && (
                    <Alert type="error" header="Could not read the template">
                      {summary.error}
                    </Alert>
                  )}
                  {summary?.ok && <TemplateReport report={summary.report} />}
                </SpaceBetween>
              ),
            },
          ]}
        />
      </ContentLayout>
    </Shell>
  )
}

export function CloudFormationExports() {
  const { account, region } = useSession()
  const navigate = useNavigate()
  const [exports, setExports] = useState([])
  const [nextToken, setNextToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [moreLoading, setMoreLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(
    async (token = '') => {
      if (token) setMoreLoading(true)
      else setLoading(true)
      setError('')
      const params = token ? { NextToken: token } : {}
      const answer = await cfnCall(account, region, 'list-exports', params)
      if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
        if (!token) {
          setExports([])
          setNextToken('')
        }
      } else {
        try {
          const page = parseExports(answer.body)
          setExports((current) => (token ? [...current, ...page.exports] : page.exports))
          setNextToken(page.nextToken || '')
        } catch (err) {
          setError(err.message)
          if (!token) {
            setExports([])
            setNextToken('')
          }
        }
      }
      setLoading(false)
      setMoreLoading(false)
    },
    [account, region],
  )

  useEffect(() => {
    load()
  }, [load])

  const openStack = (stackId) => {
    const name = stackNameFromArn(stackId)
    if (name) navigate(`/cloudformation/stacks/${encodeURIComponent(name)}?region=${region}`)
  }

  return (
    <Shell
      activeHref="/cloudformation/exports"
      breadcrumbs={cfnBreadcrumbs(region, { text: 'Exports' }).slice(0, 2)}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Values a stack publishes from its outputs, in this account and Region, which another stack imports with Fn::ImportValue. A stack publishes one when an output declares an Export name; create or update the stack to publish it."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh exports" onClick={() => load()} />
                <Button
                  variant="primary"
                  onClick={() => navigate(`/cloudformation/create?region=${region}`)}
                >
                  Create stack
                </Button>
              </SpaceBetween>
            }
          >
            Exports
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert type="error" header="Could not read exports">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="cloudformation-exports"
            items={exports}
            paginated
            itemNoun="exports"
            preferencesTitle="Export preferences"
            filterPlaceholder="Find an export by name"
            loading={loading}
            loadingText="Reading exports"
            trackBy={(item) => `${item.ExportingStackId}:${item.Name}`}
            header={<Header counter={`(${exports.length})`}>Exports</Header>}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Name',
                cell: (item) => <span className="mono">{text(item.Name)}</span>,
                sortingField: 'Name',
              },
              {
                id: 'value',
                header: 'Value',
                cell: (item) => <CopyValue value={item.Value} label="export value" />,
                sortingField: 'Value',
              },
              {
                id: 'stack',
                header: 'Exporting stack',
                cell: (item) => {
                  const name = stackNameFromArn(item.ExportingStackId)
                  return name ? (
                    <Button variant="inline-link" onClick={() => openStack(item.ExportingStackId)}>
                      {name}
                    </Button>
                  ) : (
                    text(item.ExportingStackId)
                  )
                },
                sortingField: 'ExportingStackId',
              },
              {
                id: 'stackId',
                header: 'Exporting stack ID',
                cell: (item) => <CopyValue value={item.ExportingStackId} label="stack ID" />,
              },
            ]}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">
                    {`No exports in ${region}. A stack publishes one when an output in its template declares an Export name:`}
                  </Box>
                  <Box textAlign="left" display="inline-block">
                    <pre className="result-body">
                      {'Outputs:\n  TopicArn:\n    Value: !Ref Topic\n    Export:\n      Name: my-topic-arn'}
                    </pre>
                  </Box>
                  <Box>
                    <Button
                      variant="primary"
                      onClick={() => navigate(`/cloudformation/create?region=${region}`)}
                    >
                      Create stack
                    </Button>
                  </Box>
                </SpaceBetween>
              </Box>
            }
          />
          {nextToken && (
            <Box textAlign="center">
              <Button loading={moreLoading} onClick={() => load(nextToken)}>
                Load more exports
              </Button>
            </Box>
          )}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function CloudFormationStackSets() {
  const { account, region } = useSession()
  const [searchParams] = useSearchParams()
  const [name, setName] = useState(() => searchParams.get('name') || '')
  const [accountFilter, setAccountFilter] = useState('')
  const [regionFilter, setRegionFilter] = useState('')
  const [stackSet, setStackSet] = useState(null)
  const [instances, setInstances] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [instanceError, setInstanceError] = useState('')

  const loadInstances = useCallback(
    async (setName) => {
      setInstanceError('')
      const params = { StackSetName: setName }
      if (accountFilter.trim()) params.StackInstanceAccount = accountFilter.trim()
      if (regionFilter.trim()) params.StackInstanceRegion = regionFilter.trim()
      const answer = await cfnCall(account, region, 'list-stack-instances', params)
      if (!answer.ok) {
        setInstanceError(answer.error || `HTTP ${answer.status || 0}`)
        setInstances([])
        return
      }
      try {
        setInstances(parseStackInstances(answer.body).instances)
      } catch (err) {
        setInstanceError(err.message)
        setInstances([])
      }
    },
    [account, region, accountFilter, regionFilter],
  )

  const describe = async (event) => {
    if (event) event.preventDefault()
    const wanted = name.trim()
    if (!wanted) {
      setError('Enter a stack set name.')
      return
    }
    setLoading(true)
    setError('')
    setLoaded(false)
    const answer = await cfnCall(account, region, 'describe-stack-set', { StackSetName: wanted })
    if (!answer.ok) {
      setError(answer.error || `HTTP ${answer.status || 0}`)
      setStackSet(null)
      setInstances([])
      setLoaded(true)
      setLoading(false)
      return
    }
    try {
      const set = parseStackSet(answer.body)
      if (!set) {
        setError(`Stack set ${wanted} was not found.`)
        setStackSet(null)
        setInstances([])
      } else {
        setStackSet(set)
        await loadInstances(wanted)
      }
    } catch (err) {
      setError(err.message)
      setStackSet(null)
      setInstances([])
    }
    setLoaded(true)
    setLoading(false)
  }

  return (
    <Shell
      activeHref="/cloudformation/stack-sets"
      breadcrumbs={cfnBreadcrumbs(region, { text: 'Stack sets' }).slice(0, 2)}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Stack sets deployed by an AWS::CloudFormation::StackSet resource. Pick an existing set or type its name to read it and its instances."
          >
            Stack sets
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Form
            onSubmit={describe}
            actions={
              <Button variant="primary" loading={loading} onClick={() => describe()}>
                Read stack set
              </Button>
            }
          >
            <Container header={<Header variant="h2">Stack set</Header>}>
              <FormField
                label="Stack set name"
                description="The StackSetName an AWS::CloudFormation::StackSet resource declared. Existing stack sets are suggested as you type."
              >
                <Input
                  value={name}
                  onChange={({ detail }) => setName(detail.value)}
                  placeholder="my-stack-set"
                />
              </FormField>
            </Container>
          </Form>

          {error && (
            <Alert type="error" header="Could not read the stack set">
              {error}
            </Alert>
          )}

          {loaded && stackSet && (
            <SpaceBetween size="l">
              <Container
                header={
                  <Header
                    variant="h2"
                    actions={
                      <Button
                        iconName="refresh"
                        ariaLabel="Refresh stack set"
                        onClick={() => describe()}
                      />
                    }
                  >
                    {stackSet.StackSetName}
                  </Header>
                }
              >
                <KeyValuePairs
                  columns={3}
                  items={[
                    { label: 'Stack set name', value: stackSet.StackSetName },
                    {
                      label: 'Stack set ID',
                      value: <CopyValue value={stackSet.StackSetId} label="stack set ID" />,
                    },
                    {
                      label: 'ARN',
                      value: <CopyValue value={stackSet.StackSetARN} label="stack set ARN" />,
                    },
                    {
                      label: 'Status',
                      value: (
                        <StatusIndicator type={stackSet.Status === 'ACTIVE' ? 'success' : 'stopped'}>
                          {text(stackSet.Status)}
                        </StatusIndicator>
                      ),
                    },
                    {
                      label: 'Drift status',
                      value: (
                        <StatusIndicator type={driftType(stackSet.DriftStatus)}>
                          {stackSet.DriftStatus}
                        </StatusIndicator>
                      ),
                    },
                    {
                      label: 'Managed execution',
                      value: stackSet.ManagedActive ? 'Active' : 'Inactive',
                    },
                    { label: 'Description', value: text(stackSet.Description) },
                    { label: 'Administration role', value: text(stackSet.AdministrationRoleARN) },
                    { label: 'Execution role', value: text(stackSet.ExecutionRoleName) },
                    { label: 'Regions', value: stackSet.Regions.length ? stackSet.Regions.join(', ') : '\u2014' },
                    {
                      label: 'Capabilities',
                      value: stackSet.Capabilities.length
                        ? stackSet.Capabilities.join(', ')
                        : 'None',
                    },
                  ]}
                />
              </Container>

              <Container
                header={
                  <Header variant="h2" counter={`(${stackSet.Parameters.length})`}>
                    Parameters
                  </Header>
                }
              >
                <ConsoleTable
                  tableId="cloudformation-stack-set-parameters"
                  items={stackSet.Parameters}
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
                      cell: (item) => text(item.ParameterValue),
                    },
                  ]}
                  empty={<Box color="text-body-secondary">The stack set declares no parameters.</Box>}
                />
              </Container>

              {stackSet.Tags.length > 0 && (
                <Container header={<Header variant="h2">Tags</Header>}>
                  <ConsoleTable
                    tableId="cloudformation-stack-set-tags"
                    items={stackSet.Tags}
                    trackBy={(item) => item.Key}
                    columnDefinitions={[
                      { id: 'key', header: 'Key', cell: (item) => text(item.Key), sortingField: 'Key' },
                      { id: 'value', header: 'Value', cell: (item) => text(item.Value) },
                    ]}
                  />
                </Container>
              )}

              <Container header={<Header variant="h2">Template body</Header>}>
                <pre className="result-body">{prettyTemplate(stackSet.TemplateBody)}</pre>
              </Container>

              <Container
                header={
                  <Header
                    variant="h2"
                    counter={`(${instances.length})`}
                    description="Each stack instance the set deploys, filtered by the account and Region you name."
                  >
                    Stack instances
                  </Header>
                }
              >
                <SpaceBetween size="l">
                  <Form
                    actions={
                      <Button onClick={() => loadInstances(stackSet.StackSetName)}>
                        Apply filters
                      </Button>
                    }
                  >
                    <ColumnLayout columns={2}>
                      <FormField label="Stack instance account - optional">
                        <Input
                          value={accountFilter}
                          onChange={({ detail }) => setAccountFilter(detail.value)}
                          placeholder="111122223333"
                        />
                      </FormField>
                      <FormField label="Stack instance region - optional">
                        <Input
                          value={regionFilter}
                          onChange={({ detail }) => setRegionFilter(detail.value)}
                          placeholder="us-east-1"
                        />
                      </FormField>
                    </ColumnLayout>
                  </Form>
                  {instanceError && (
                    <Alert type="error" header="Could not read the stack instances">
                      {instanceError}
                    </Alert>
                  )}
                  <ConsoleTable
                    tableId="cloudformation-stack-instances"
                    items={instances}
                    trackBy={(item) => `${item.Account}:${item.Region}`}
                    columnDefinitions={[
                      {
                        id: 'account',
                        header: 'Account',
                        cell: (item) => <span className="mono">{text(item.Account)}</span>,
                        sortingField: 'Account',
                      },
                      {
                        id: 'region',
                        header: 'Region',
                        cell: (item) => text(item.Region),
                        sortingField: 'Region',
                      },
                      {
                        id: 'status',
                        header: 'Status',
                        cell: (item) => (
                          <StatusIndicator type={instanceStatusType(item.Status)}>
                            {text(item.Status)}
                          </StatusIndicator>
                        ),
                        sortingField: 'Status',
                      },
                      {
                        id: 'detailed',
                        header: 'Detailed status',
                        cell: (item) => (
                          <StatusIndicator type={detailedStatusType(item.DetailedStatus)}>
                            {text(item.DetailedStatus)}
                          </StatusIndicator>
                        ),
                      },
                      {
                        id: 'drift',
                        header: 'Drift',
                        cell: (item) => (
                          <StatusIndicator type={driftType(item.DriftStatus)}>
                            {item.DriftStatus}
                          </StatusIndicator>
                        ),
                      },
                      {
                        id: 'stack',
                        header: 'Stack',
                        cell: (item) => {
                          const stackName = stackNameFromArn(item.StackId)
                          return stackName ? (
                            <span className="mono">{stackName}</span>
                          ) : (
                            text(item.StackId)
                          )
                        },
                      },
                      {
                        id: 'reason',
                        header: 'Status reason',
                        cell: (item) => text(item.StatusReason),
                      },
                    ]}
                    empty={
                      <Box color="text-body-secondary">
                        The set has no stack instance in this account and Region.
                      </Box>
                    }
                  />
                </SpaceBetween>
              </Container>
            </SpaceBetween>
          )}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
