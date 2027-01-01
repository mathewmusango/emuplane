// The CloudFormation pages: the stacks list, one stack's tabs and modals, Create stack,
// Template studio, Exports and Stack sets, driven through `/api/exec`.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const STACK_ID = `arn:aws:cloudformation:us-east-1:${ACCOUNT}:stack/console-demo/11111111-2222-3333-4444-555555555555`
const FAILED_ID = `arn:aws:cloudformation:us-east-1:${ACCOUNT}:stack/console-failed/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee`

const xml = (root, body) =>
  `<?xml version="1.0" encoding="UTF-8"?><${root} xmlns="http://cloudformation.amazonaws.com/doc/2010-05-15/">${body}</${root}>`

const LIST_STACKS = xml(
  'ListStacksResponse',
  `<ListStacksResult><StackSummaries>
    <member><StackName>console-demo</StackName><StackId>${STACK_ID}</StackId><StackStatus>CREATE_COMPLETE</StackStatus><CreationTime>2026-12-01T10:00:00.000Z</CreationTime><LastUpdatedTime>2026-12-01T10:01:00.000Z</LastUpdatedTime><TemplateDescription>Emuplane console stack</TemplateDescription><DriftInformation><StackDriftStatus>IN_SYNC</StackDriftStatus><LastCheckTimestamp>2026-12-02T10:00:00.000Z</LastCheckTimestamp></DriftInformation></member>
    <member><StackName>console-failed</StackName><StackId>${FAILED_ID}</StackId><StackStatus>CREATE_FAILED</StackStatus><CreationTime>2026-12-01T11:00:00.000Z</CreationTime></member>
  </StackSummaries></ListStacksResult>`,
)

const DESCRIBE_STACKS = xml(
  'DescribeStacksResponse',
  `<DescribeStacksResult><Stacks><member>
    <StackName>console-demo</StackName><StackId>${STACK_ID}</StackId>
    <StackStatus>CREATE_COMPLETE</StackStatus><StackStatusReason></StackStatusReason>
    <CreationTime>2026-12-01T10:00:00.000Z</CreationTime><LastUpdatedTime>2026-12-01T10:01:00.000Z</LastUpdatedTime>
    <Description>Emuplane console stack</Description>
    <DisableRollback>false</DisableRollback><EnableTerminationProtection>false</EnableTerminationProtection>
    <Capabilities><member>CAPABILITY_IAM</member></Capabilities>
    <Parameters><member><ParameterKey>TopicName</ParameterKey><ParameterValue>console-cfn-topic</ParameterValue></member></Parameters>
    <Outputs><member><OutputKey>TopicArn</OutputKey><OutputValue>arn:aws:sns:us-east-1:${ACCOUNT}:console-cfn-topic</OutputValue><Description>The topic the stack made.</Description><ExportName>console-cfn-export</ExportName></member></Outputs>
    <Tags><member><Key>owner</Key><Value>platform</Value></member></Tags>
    <DriftInformation><StackDriftStatus>IN_SYNC</StackDriftStatus><LastCheckTimestamp>2026-12-02T10:00:00.000Z</LastCheckTimestamp></DriftInformation>
  </member></Stacks></DescribeStacksResult>`,
)

const STACK_EVENTS = xml(
  'DescribeStackEventsResponse',
  `<DescribeStackEventsResult><StackEvents>
    <member><StackId>${STACK_ID}</StackId><StackName>console-demo</StackName><EventId>e-1</EventId><LogicalResourceId>console-demo</LogicalResourceId><ResourceType>AWS::CloudFormation::Stack</ResourceType><ResourceStatus>CREATE_COMPLETE</ResourceStatus><ResourceStatusReason>User Initiated</ResourceStatusReason><Timestamp>2026-12-01T10:00:00.000Z</Timestamp></member>
    <member><StackId>${STACK_ID}</StackId><StackName>console-demo</StackName><EventId>e-2</EventId><LogicalResourceId>Topic</LogicalResourceId><ResourceType>AWS::SNS::Topic</ResourceType><ResourceStatus>CREATE_COMPLETE</ResourceStatus><Timestamp>2026-12-01T10:00:05.000Z</Timestamp></member>
  </StackEvents></DescribeStackEventsResult>`,
)

const STACK_RESOURCES = xml(
  'DescribeStackResourcesResponse',
  `<DescribeStackResourcesResult><StackResources>
    <member><LogicalResourceId>Topic</LogicalResourceId><PhysicalResourceId>arn:aws:sns:us-east-1:${ACCOUNT}:console-cfn-topic</PhysicalResourceId><ResourceType>AWS::SNS::Topic</ResourceType><ResourceStatus>CREATE_COMPLETE</ResourceStatus><Timestamp>2026-12-01T10:00:05.000Z</Timestamp><StackName>console-demo</StackName><StackId>${STACK_ID}</StackId><DriftInformation><StackResourceDriftStatus>IN_SYNC</StackResourceDriftStatus></DriftInformation></member>
    <member><LogicalResourceId>Queue</LogicalResourceId><PhysicalResourceId>http://localhost:4566/${ACCOUNT}/console-queue</PhysicalResourceId><ResourceType>AWS::SQS::Queue</ResourceType><ResourceStatus>CREATE_COMPLETE</ResourceStatus><Timestamp>2026-12-01T10:00:06.000Z</Timestamp><StackName>console-demo</StackName><StackId>${STACK_ID}</StackId><DriftInformation><StackResourceDriftStatus>NOT_CHECKED</StackResourceDriftStatus></DriftInformation></member>
  </StackResources></DescribeStackResourcesResult>`,
)

const STACK_RESOURCE = xml(
  'DescribeStackResourceResponse',
  `<DescribeStackResourceResult><StackResourceDetail>
    <LogicalResourceId>Topic</LogicalResourceId><PhysicalResourceId>arn:aws:sns:us-east-1:${ACCOUNT}:console-cfn-topic</PhysicalResourceId>
    <ResourceType>AWS::SNS::Topic</ResourceType><ResourceStatus>CREATE_COMPLETE</ResourceStatus>
    <LastUpdatedTimestamp>2026-12-01T10:00:05.000Z</LastUpdatedTimestamp><StackName>console-demo</StackName><StackId>${STACK_ID}</StackId>
    <Metadata>{&quot;Name&quot;: &quot;topic&quot;}</Metadata>
    <DriftInformation><StackResourceDriftStatus>IN_SYNC</StackResourceDriftStatus></DriftInformation>
  </StackResourceDetail></DescribeStackResourceResult>`,
)

const RESOURCE_DRIFT = xml(
  'DetectStackResourceDriftResponse',
  `<DetectStackResourceDriftResult><StackResourceDrift>
    <StackId>${STACK_ID}</StackId><LogicalResourceId>Topic</LogicalResourceId>
    <PhysicalResourceId>arn:aws:sns:us-east-1:${ACCOUNT}:console-cfn-topic</PhysicalResourceId>
    <ResourceType>AWS::SNS::Topic</ResourceType><StackResourceDriftStatus>IN_SYNC</StackResourceDriftStatus>
    <Timestamp>2026-12-02T10:00:00.000Z</Timestamp>
  </StackResourceDrift></DetectStackResourceDriftResult>`,
)

const TEMPLATE_BODY = JSON.stringify(
  {
    Description: 'Emuplane console stack',
    Resources: { Topic: { Type: 'AWS::SNS::Topic', Properties: { TopicName: 'console-cfn-topic' } } },
  },
  null,
  2,
)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')

const GET_TEMPLATE = xml(
  'GetTemplateResponse',
  `<GetTemplateResult><TemplateBody>${TEMPLATE_BODY}</TemplateBody><StagesAvailable><member>Original</member><member>Processed</member></StagesAvailable></GetTemplateResult>`,
)

const LIST_CHANGE_SETS = xml(
  'ListChangeSetsResponse',
  `<ListChangeSetsResult><Summaries>
    <member><ChangeSetId>arn:aws:cloudformation:us-east-1:${ACCOUNT}:changeSet/preview-update/11111111-2222-3333-4444-666666666666</ChangeSetId><ChangeSetName>preview-update</ChangeSetName><StackId>${STACK_ID}</StackId><StackName>console-demo</StackName><Status>CREATE_COMPLETE</Status><StatusReason></StatusReason><ExecutionStatus>AVAILABLE</ExecutionStatus><CreationTime>2026-12-01T12:00:00.000Z</CreationTime><Description>Change the queue</Description></member>
  </Summaries></ListChangeSetsResult>`,
)

const DESCRIBE_CHANGE_SET = xml(
  'DescribeChangeSetResponse',
  `<DescribeChangeSetResult>
    <ChangeSetId>arn:aws:cloudformation:us-east-1:${ACCOUNT}:changeSet/preview-update/11111111-2222-3333-4444-666666666666</ChangeSetId>
    <ChangeSetName>preview-update</ChangeSetName><StackId>${STACK_ID}</StackId><StackName>console-demo</StackName>
    <Status>CREATE_COMPLETE</Status><StatusReason></StatusReason><ExecutionStatus>AVAILABLE</ExecutionStatus>
    <CreationTime>2026-12-01T12:00:00.000Z</CreationTime><Description>Change the queue</Description>
    <Capabilities></Capabilities><Parameters></Parameters><Tags></Tags>
    <Changes><member><Type>Resource</Type><ResourceChange>
      <Action>Modify</Action><LogicalResourceId>Topic</LogicalResourceId><ResourceType>AWS::SNS::Topic</ResourceType>
      <Replacement>False</Replacement><Scope><member>Properties</member></Scope><Details></Details>
    </ResourceChange></member></Changes>
  </DescribeChangeSetResult>`,
)

const CREATE_CHANGE_SET = xml(
  'CreateChangeSetResponse',
  `<CreateChangeSetResult><Id>arn:aws:cloudformation:us-east-1:${ACCOUNT}:changeSet/new-preview/22222222-2222-3333-4444-666666666666</Id><StackId>${STACK_ID}</StackId></CreateChangeSetResult>`,
)

const DETECT_STACK_DRIFT = xml(
  'DetectStackDriftResponse',
  '<DetectStackDriftResult><StackDriftDetectionId>detection-1</StackDriftDetectionId></DetectStackDriftResult>',
)

const DRIFT_STATUS = xml(
  'DescribeStackDriftDetectionStatusResponse',
  '<DescribeStackDriftDetectionStatusResult><StackId>' +
    STACK_ID +
    '</StackId><StackDriftDetectionId>detection-1</StackDriftDetectionId><StackDriftStatus>IN_SYNC</StackDriftStatus><DetectionStatus>DETECTION_COMPLETE</DetectionStatus><DriftedStackResourceCount>0</DriftedStackResourceCount><Timestamp>2026-12-02T10:00:00.000Z</Timestamp></DescribeStackDriftDetectionStatusResult>',
)

const RESOURCE_DRIFTS = xml(
  'DescribeStackResourceDriftsResponse',
  `<DescribeStackResourceDriftsResult><StackResourceDrifts>
    <member><StackId>${STACK_ID}</StackId><LogicalResourceId>Topic</LogicalResourceId><PhysicalResourceId>arn:aws:sns:us-east-1:${ACCOUNT}:console-cfn-topic</PhysicalResourceId><ResourceType>AWS::SNS::Topic</ResourceType><StackResourceDriftStatus>IN_SYNC</StackResourceDriftStatus><Timestamp>2026-12-02T10:00:00.000Z</Timestamp></member>
  </StackResourceDrifts></DescribeStackResourceDriftsResult>`,
)

const VALIDATE_TEMPLATE = xml(
  'ValidateTemplateResponse',
  `<ValidateTemplateResult><Description>Emuplane console stack</Description>
    <Parameters><member><ParameterKey>TopicName</ParameterKey><DefaultValue>console-cfn-topic</DefaultValue><NoEcho>false</NoEcho><Description>The topic the stack creates.</Description></member></Parameters>
    <Capabilities><member>CAPABILITY_IAM</member></Capabilities><CapabilitiesReason>The following resource(s) require capabilities: [AWS::IAM::Role]</CapabilitiesReason>
    <DeclaredTransforms><member>AWS::Serverless-2016-10-31</member></DeclaredTransforms>
  </ValidateTemplateResult>`,
)

const TEMPLATE_SUMMARY = xml(
  'GetTemplateSummaryResponse',
  `<GetTemplateSummaryResult><Description>Emuplane console stack</Description>
    <ResourceTypes><member>AWS::SNS::Topic</member><member>AWS::SQS::Queue</member></ResourceTypes>
    <Parameters><member><ParameterKey>TopicName</ParameterKey><DefaultValue>console-cfn-topic</DefaultValue><NoEcho>false</NoEcho><Description>The topic the stack creates.</Description></member></Parameters>
  </GetTemplateSummaryResult>`,
)

const LIST_EXPORTS = xml(
  'ListExportsResponse',
  `<ListExportsResult><Exports>
    <member><ExportingStackId>${STACK_ID}</ExportingStackId><Name>console-cfn-export</Name><Value>arn:aws:sns:us-east-1:${ACCOUNT}:console-cfn-topic</Value></member>
  </Exports></ListExportsResult>`,
)

const DESCRIBE_STACK_SET = xml(
  'DescribeStackSetResponse',
  `<DescribeStackSetResult><StackSet>
    <StackSetName>console-demo-set</StackSetName><StackSetId>console-demo-set:33333333-2222-3333-4444-555555555555</StackSetId>
    <Description>Emuplane console stack set</Description><Status>ACTIVE</Status>
    <TemplateBody>{&quot;Resources&quot;:{&quot;Topic&quot;:{&quot;Type&quot;:&quot;AWS::SNS::Topic&quot;}}}</TemplateBody>
    <Parameters></Parameters><Capabilities></Capabilities><Tags><member><Key>owner</Key><Value>platform</Value></member></Tags>
    <StackSetARN>arn:aws:cloudformation:us-east-1:${ACCOUNT}:stackset/console-demo-set:33333333-2222-3333-4444-555555555555</StackSetARN>
    <AdministrationRoleARN>arn:aws:iam::${ACCOUNT}:role/AWSCloudFormationStackSetAdministrationRole</AdministrationRoleARN>
    <ExecutionRoleName>AWSCloudFormationStackSetExecutionRole</ExecutionRoleName>
    <StackSetDriftDetectionDetails><DriftStatus>NOT_CHECKED</DriftStatus></StackSetDriftDetectionDetails>
    <ManagedExecution><Active>false</Active></ManagedExecution>
    <Regions><member>us-east-1</member></Regions>
  </StackSet></DescribeStackSetResult>`,
)

const LIST_STACK_INSTANCES = xml(
  'ListStackInstancesResponse',
  `<ListStackInstancesResult><Summaries>
    <member><StackSetId>console-demo-set:33333333-2222-3333-4444-555555555555</StackSetId><Region>us-east-1</Region><Account>${ACCOUNT}</Account><StackId>arn:aws:cloudformation:us-east-1:${ACCOUNT}:stack/StackSet-console-demo-set-abcdef/00000000-0000-0000-0000-000000000000</StackId><Status>CURRENT</Status><StackInstanceStatus><DetailedStatus>SUCCEEDED</DetailedStatus></StackInstanceStatus><DriftStatus>NOT_CHECKED</DriftStatus></member>
  </Summaries></ListStackInstancesResult>`,
)

const createStack = xml(
  'CreateStackResponse',
  `<CreateStackResult><StackId>${STACK_ID}</StackId></CreateStackResult>`,
)
const deleteStack = xml('DeleteStackResponse', '')
const updateStack = xml('UpdateStackResponse', `<UpdateStackResult><StackId>${STACK_ID}</StackId></UpdateStackResult>`)
const rollbackStack = xml('RollbackStackResponse', `<RollbackStackResult><StackId>${STACK_ID}</StackId></RollbackStackResult>`)
const executeChangeSet = xml('ExecuteChangeSetResponse', '')
const deleteChangeSet = xml('DeleteChangeSetResponse', '<DeleteChangeSetResult/>')

const ANSWERS = {
  'list-stacks': LIST_STACKS,
  'describe-stacks': DESCRIBE_STACKS,
  'describe-stack-events': STACK_EVENTS,
  'describe-stack-resources': STACK_RESOURCES,
  'describe-stack-resource': STACK_RESOURCE,
  'detect-stack-resource-drift': RESOURCE_DRIFT,
  'get-template': GET_TEMPLATE,
  'list-change-sets': LIST_CHANGE_SETS,
  'describe-change-set': DESCRIBE_CHANGE_SET,
  'create-change-set': CREATE_CHANGE_SET,
  'execute-change-set': executeChangeSet,
  'delete-change-set': deleteChangeSet,
  'detect-stack-drift': DETECT_STACK_DRIFT,
  'describe-stack-drift-detection-status': DRIFT_STATUS,
  'describe-stack-resource-drifts': RESOURCE_DRIFTS,
  'validate-template': VALIDATE_TEMPLATE,
  'get-template-summary': TEMPLATE_SUMMARY,
  'list-exports': LIST_EXPORTS,
  'describe-stack-set': DESCRIBE_STACK_SET,
  'list-stack-instances': LIST_STACK_INSTANCES,
  'create-stack': createStack,
  'update-stack': updateStack,
  'delete-stack': deleteStack,
  'rollback-stack': rollbackStack,
}

const cfnFetch = (overrides = {}) => {
  const calls = []
  installFetch({
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      calls.push(sent)
      const body = overrides[sent.operation] ?? ANSWERS[sent.operation]
      if (!body) {
        return { ok: false, status: 400, error: `no fixture for ${sent.operation}` }
      }
      return { ok: true, status: 200, body }
    },
  })
  return calls
}

const sentTo = (calls, operation) => calls.filter((call) => call.operation === operation)

describe('CloudFormation stacks', () => {
  it('lists the stacks and opens one', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/home'])

    expect(await screen.findByRole('heading', { name: 'Stacks', level: 1 })).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'console-demo' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'console-failed' })).toHaveLength(1)
    expect(screen.getAllByText('CREATE_COMPLETE').length).toBeGreaterThan(0)
    expect(await screen.findByText('1 in sync')).toBeTruthy()
    expect(screen.getAllByText('Emuplane console stack').length).toBeGreaterThan(0)
    expect(screen.getByText('Description')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Filter status/ })).toBeTruthy()
    expect(screen.getByText('View nested')).toBeTruthy()
    expect(await screen.findByText('Overview')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Stacks: 2' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Failed: 1' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Rolled back: 0' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'In progress: 0' })).toBeTruthy()
    expect(screen.queryByText('None')).toBeNull()
    expect(sentTo(calls, 'list-stacks')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'console-demo' }))
    expect(await screen.findByText('Stack info')).toBeTruthy()
    expect(screen.getAllByText('Emuplane console stack').length).toBeGreaterThan(0)
    const described = sentTo(calls, 'describe-stacks')
    expect(described.length).toBeGreaterThan(0)
    expect(described[0].params.StackName).toBe('console-demo')
  })

  it('filters the stacks from the overview counts and the Filter status select', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/home'])

    const all = await screen.findByRole('button', { name: 'Stacks: 2' })
    const failed = screen.getByRole('button', { name: 'Failed: 1' })
    expect(all.getAttribute('aria-pressed')).toBe('true')
    expect(failed.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'console-demo' })).toBeTruthy()

    await user.click(failed)
    expect(failed.getAttribute('aria-pressed')).toBe('true')
    expect(all.getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByRole('button', { name: 'console-demo' })).toBeNull()
    expect(screen.getByRole('button', { name: 'console-failed' })).toBeTruthy()

    await user.click(all)
    expect(await screen.findByRole('button', { name: 'console-demo' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: /^Filter status/ }))
    await user.click(await screen.findByRole('option', { name: 'Failed' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'console-demo' })).toBeNull())
    expect(failed.getAttribute('aria-pressed')).toBe('true')

    await user.click(screen.getByRole('button', { name: /^Filter status/ }))
    await user.click(await screen.findByRole('option', { name: 'Active' }))
    expect(await screen.findByRole('button', { name: 'console-demo' })).toBeTruthy()
    expect(all.getAttribute('aria-pressed')).toBe('true')
    expect(
      sentTo(calls, 'list-stacks').every((call) => call.params.StackStatusFilter === undefined),
    ).toBe(true)
  })

  it('deletes the selected stack and detects drift on it from the list actions', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/home'])

    await screen.findByRole('button', { name: 'console-demo' })
    const deleteButton = screen.getByRole('button', { name: 'Delete stack' })
    expect(deleteButton.disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Update stack' }).disabled).toBe(true)

    const row = screen.getByRole('button', { name: 'console-demo' }).closest('tr')
    await user.click(within(row).getByRole('checkbox'))
    expect(screen.getByRole('button', { name: 'Delete stack' }).disabled).toBe(false)
    expect(screen.getByRole('button', { name: 'Update stack' }).disabled).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Stack actions' }))
    await user.click(await screen.findByText('Detect drift'))
    await waitFor(() => expect(sentTo(calls, 'detect-stack-drift')).toHaveLength(1))
    expect(sentTo(calls, 'detect-stack-drift')[0].params.StackName).toBe('console-demo')
    expect(await screen.findByText('Drift detection started for 1 stack.')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Delete stack' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Delete console-demo')).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Delete stack' }))
    await waitFor(() => expect(sentTo(calls, 'delete-stack')).toHaveLength(1))
    expect(sentTo(calls, 'delete-stack')[0].params.StackName).toBe('console-demo')
    expect(await screen.findByText('Delete started for 1 stack.')).toBeTruthy()
  })

  it('reads the events, resources, template and drift tabs', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/stacks/console-demo'])

    expect(await screen.findByText('Stack info')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Events' }))
    expect(await screen.findByText('User Initiated')).toBeTruthy()
    expect(sentTo(calls, 'describe-stack-events')[0].params.StackName).toBe('console-demo')

    await user.click(screen.getByRole('tab', { name: 'Resources' }))
    expect(await screen.findByRole('button', { name: 'Topic' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Topic' }))
    const detail = await screen.findByRole('dialog')
    expect(await within(detail).findByText('Metadata')).toBeTruthy()
    expect(sentTo(calls, 'describe-stack-resource')[0].params).toMatchObject({
      StackName: 'console-demo',
      LogicalResourceId: 'Topic',
    })
    await user.click(within(detail).getByRole('button', { name: 'Detect drift' }))
    expect(await within(detail).findByText('Resource drift')).toBeTruthy()
    expect(sentTo(calls, 'detect-stack-resource-drift')[0].params).toMatchObject({
      StackName: 'console-demo',
      LogicalResourceId: 'Topic',
    })
    await user.click(within(detail).getByRole('button', { name: 'Close' }))

    await user.click(screen.getByRole('tab', { name: 'Template' }))
    expect(await screen.findByText('Stages available: Original, Processed')).toBeTruthy()
    expect(sentTo(calls, 'get-template')[0].params).toMatchObject({
      StackName: 'console-demo',
      TemplateStage: 'Processed',
    })

    await user.click(screen.getByRole('tab', { name: 'Drift' }))
    await user.click(await screen.findByRole('button', { name: 'Detect drift' }))
    expect(await screen.findByText('Drift detection DETECTION_COMPLETE')).toBeTruthy()
    expect(sentTo(calls, 'detect-stack-drift')[0].params).toEqual({ StackName: 'console-demo' })
    expect(sentTo(calls, 'describe-stack-drift-detection-status')[0].params).toEqual({
      StackDriftDetectionId: 'detection-1',
    })
    expect(sentTo(calls, 'describe-stack-resource-drifts').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Dismiss drift detection message' }))
    await waitFor(() =>
      expect(screen.queryByText('Drift detection DETECTION_COMPLETE')).toBeNull(),
    )
  })

  it('creates a change set, describes, executes and deletes it', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/stacks/console-demo'])
    await screen.findByText('Stack info')

    await user.click(screen.getByRole('tab', { name: 'Change sets' }))
    expect(await screen.findByRole('button', { name: 'preview-update' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'preview-update' }))
    expect(await screen.findByText('Modify')).toBeTruthy()
    expect(sentTo(calls, 'describe-change-set')[0].params).toMatchObject({
      ChangeSetName: 'preview-update',
      StackName: 'console-demo',
    })

    await user.click(screen.getByRole('button', { name: 'Create change set' }))
    const createDialog = await screen.findByRole('dialog')
    await user.type(
      within(createDialog).getByRole('textbox', { name: 'Change set name' }),
      'new-preview',
    )
    await user.click(within(createDialog).getByRole('button', { name: 'Create change set' }))
    await waitFor(() => expect(sentTo(calls, 'create-change-set')).toHaveLength(1))
    expect(sentTo(calls, 'create-change-set')[0].params).toMatchObject({
      StackName: 'console-demo',
      ChangeSetName: 'new-preview',
      ChangeSetType: 'UPDATE',
      UsePreviousTemplate: 'true',
    })
    await waitFor(() =>
      expect(sentTo(calls, 'describe-change-set').some((call) => call.params.ChangeSetName === 'new-preview')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Execute change set' }))
    const executeDialog = await screen.findByRole('dialog')
    await user.click(within(executeDialog).getByRole('button', { name: 'Execute' }))
    await waitFor(() => expect(sentTo(calls, 'execute-change-set')).toHaveLength(1))
    expect(sentTo(calls, 'execute-change-set')[0].params).toMatchObject({
      ChangeSetName: 'new-preview',
      StackName: 'console-demo',
    })

    await user.click(screen.getByRole('button', { name: 'Delete change set' }))
    const deleteDialog = await screen.findByRole('dialog')
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(sentTo(calls, 'delete-change-set')).toHaveLength(1))
    expect(sentTo(calls, 'delete-change-set')[0].params).toMatchObject({
      ChangeSetName: 'new-preview',
      StackName: 'console-demo',
    })
  })

  it('updates, rolls back and deletes the stack from the page header', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/stacks/console-demo'])
    await screen.findByText('Stack info')

    await user.click(screen.getByRole('button', { name: 'Update stack' }))
    const updateDialog = await screen.findByRole('dialog')
    expect(within(updateDialog).getByRole('textbox', { name: 'Parameter key 1' }).value).toBe(
      'TopicName',
    )
    expect(within(updateDialog).getByRole('textbox', { name: 'Tag key 1' }).value).toBe('owner')
    fireEvent.change(within(updateDialog).getByRole('textbox', { name: 'Parameter value 1' }), {
      target: { value: 'console-cfn-topic-v2' },
    })
    await user.click(within(updateDialog).getByRole('button', { name: 'Add tag' }))
    await user.type(within(updateDialog).getByRole('textbox', { name: 'Tag key 2' }), 'team')
    await user.type(within(updateDialog).getByRole('textbox', { name: 'Tag value 2' }), 'core')
    await user.click(within(updateDialog).getByRole('checkbox', { name: 'Use the previous template' }))
    await user.click(within(updateDialog).getByRole('button', { name: 'Update stack' }))
    await waitFor(() => expect(sentTo(calls, 'update-stack')).toHaveLength(1))
    expect(sentTo(calls, 'update-stack')[0].params).toEqual({
      StackName: 'console-demo',
      UsePreviousTemplate: 'true',
      Parameters: 'TopicName=console-cfn-topic-v2',
      Tags: 'owner=platform\nteam=core',
    })

    await user.click(screen.getByRole('button', { name: 'Rollback stack' }))
    const rollbackDialog = await screen.findByRole('dialog')
    await user.click(within(rollbackDialog).getByRole('button', { name: 'Rollback stack' }))
    await waitFor(() => expect(sentTo(calls, 'rollback-stack')).toHaveLength(1))
    expect(sentTo(calls, 'rollback-stack')[0].params).toEqual({ StackName: 'console-demo' })

    await user.click(screen.getByRole('button', { name: 'Delete stack' }))
    const deleteDialog = await screen.findByRole('dialog')
    await user.type(
      within(deleteDialog).getByRole('textbox', { name: 'Retain resources - optional' }),
      'Topic',
    )
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete stack' }))
    await waitFor(() => expect(sentTo(calls, 'delete-stack')).toHaveLength(1))
    expect(sentTo(calls, 'delete-stack')[0].params).toEqual({
      StackName: 'console-demo',
      RetainResources: 'Topic',
    })
  })
})

describe('CloudFormation create and tools', () => {
  it('carries the AWS navigation order with only the areas the emulator backs visible', async () => {
    installFetch()
    renderAt(<App />, ['/cloudformation/home'])

    const nav = await screen.findByRole('navigation', { name: 'Console navigation' })
    const text = nav.textContent
    expect(text.indexOf('Stacks')).toBeLessThan(text.indexOf('StackSets'))
    expect(text.indexOf('StackSets')).toBeLessThan(text.indexOf('Exports'))
    expect(text.indexOf('Exports')).toBeLessThan(text.indexOf('Template studio'))
    expect(within(nav).getByRole('link', { name: 'StackSets' })).toBeTruthy()
    expect(within(nav).getByRole('link', { name: 'Exports' })).toBeTruthy()
    expect(within(nav).getByRole('link', { name: 'Template studio' })).toBeTruthy()
    for (const hidden of ['Stack refactors', 'IaC generator', 'Hooks overview', 'Registry', 'Spotlight']) {
      expect(within(nav).queryByRole('link', { name: hidden })).toBeNull()
    }
  })

  it('keeps the areas the emulator cannot back behind their routes', async () => {
    installFetch()
    renderAt(<App />, ['/cloudformation/registry/publisher'])
    expect(await screen.findByRole('heading', { name: 'Registry: Publisher', level: 1 })).toBeTruthy()
    expect(
      await screen.findByText('Registry: Publisher is not available in this emulator'),
    ).toBeTruthy()
    expect(screen.getByText('This account is not registered as a publisher.')).toBeTruthy()
  })

  it('puts S3 under Related services for CloudFormation, opening in a new tab', async () => {
    installFetch()
    renderAt(<App />, ['/cloudformation/home'])

    const nav = await screen.findByRole('navigation', { name: 'Console navigation' })
    const link = within(nav).getByRole('link', { name: /^Amazon S3/ })
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('href')).toMatch(/\/s3\/home\?region=us-east-1$/)
    expect(within(link).getByRole('img', { name: 'Opens in a new tab' })).toBeTruthy()
  })

  it('creates a stack with a template, parameters, tags, capabilities and failure option', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/create'])

    await user.click(await screen.findByRole('radio', { name: 'Template body' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Paste the template body.')).toBeTruthy()

    fireEvent.change(screen.getByRole('textbox', { name: 'Template body' }), {
      target: { value: '{"Resources":{"Topic":{"Type":"AWS::SNS::Topic"}}}' },
    })
    await user.click(screen.getByRole('button', { name: 'Next' }))

    await user.type(await screen.findByRole('textbox', { name: 'Stack name' }), 'new-stack')
    expect(screen.getByText('Character count: 9/128')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add parameter' }))
    await user.type(screen.getByRole('textbox', { name: 'Parameter key 1' }), 'TopicName')
    await user.type(screen.getByRole('textbox', { name: 'Parameter value 1' }), 'new-topic')
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    await user.type(screen.getByRole('textbox', { name: 'Tag key 1' }), 'owner')
    await user.type(screen.getByRole('textbox', { name: 'Tag value 1' }), 'platform')
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    await user.click(screen.getByRole('button', { name: 'Remove tag 2' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))

    await user.click(await screen.findByRole('checkbox', { name: /CAPABILITY_IAM —/ }))
    await user.click(
      screen.getByRole('radio', { name: /Preserve successfully provisioned resources/ }),
    )
    await user.click(screen.getByRole('checkbox', { name: /Enable termination protection/ }))
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(await screen.findByText('new-stack')).toBeTruthy()
    expect(screen.getByText('TopicName=new-topic')).toBeTruthy()
    expect(screen.getByText('owner=platform')).toBeTruthy()
    expect(screen.getByText('CAPABILITY_IAM')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create stack' }))

    await waitFor(() => expect(sentTo(calls, 'create-stack')).toHaveLength(1))
    expect(sentTo(calls, 'create-stack')[0].params).toEqual({
      StackName: 'new-stack',
      TemplateBody: '{"Resources":{"Topic":{"Type":"AWS::SNS::Topic"}}}',
      Parameters: 'TopicName=new-topic',
      Tags: 'owner=platform',
      Capabilities: 'CAPABILITY_IAM',
      DisableRollback: 'true',
      EnableTerminationProtection: 'true',
    })
  })

  it('reads an uploaded template file into the stack body', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/create'])

    await user.click(await screen.findByRole('radio', { name: 'Upload a template file' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Choose a template file.')).toBeTruthy()

    const file = new File(['{"Resources":{"Queue":{"Type":"AWS::SQS::Queue"}}}'], 'template.yaml', {
      type: 'text/yaml',
    })
    fireEvent.change(screen.getByLabelText('Choose a template file'), {
      target: { files: [file] },
    })
    expect(await screen.findByText('template.yaml')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(await screen.findByRole('textbox', { name: 'Stack name' }), 'uploaded-stack')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: 'Create stack' }))

    await waitFor(() => expect(sentTo(calls, 'create-stack')).toHaveLength(1))
    expect(sentTo(calls, 'create-stack')[0].params).toEqual({
      StackName: 'uploaded-stack',
      TemplateBody: '{"Resources":{"Queue":{"Type":"AWS::SQS::Queue"}}}',
    })
  })

  it('names the Region when the exports list is empty', async () => {
    cfnFetch({
      'list-exports': xml('ListExportsResponse', '<ListExportsResult><Exports/></ListExportsResult>'),
    })
    renderAt(<App />, ['/cloudformation/exports?region=us-east-1'])

    expect(await screen.findByText(/No exports in us-east-1/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Create stack' }).length).toBe(2)
  })

  it('suggests the account S3 buckets and objects in the Amazon S3 URL field', async () => {
    installFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/create'])

    await user.click(await screen.findByRole('radio', { name: 'Amazon S3 URL' }))
    const field = await screen.findByLabelText('Template URL')
    fireEvent.focus(field)
    fireEvent.change(field, { target: { value: 'https://ministack.example.com/' } })
    expect(await screen.findByText('logs-bucket')).toBeTruthy()

    fireEvent.change(field, {
      target: { value: 'https://ministack.example.com/logs-bucket/' },
    })
    expect(await screen.findByText('reports/2026.csv')).toBeTruthy()
  })

  it('refreshes the S3 suggestions from the Amazon S3 URL field', async () => {
    installFetch()
    const base = globalThis.fetch
    const urls = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, options = {}) => {
        urls.push(String(url))
        return base(url, options)
      }),
    )
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/create'])

    await user.click(await screen.findByRole('radio', { name: 'Amazon S3 URL' }))
    const field = await screen.findByLabelText('Template URL')
    fireEvent.focus(field)
    fireEvent.change(field, {
      target: { value: 'https://ministack.example.com/logs-bucket/' },
    })
    expect(await screen.findByText('reports/2026.csv')).toBeTruthy()
    const before = urls.length

    await user.click(screen.getByRole('button', { name: 'Refresh S3 buckets and objects' }))
    await waitFor(() => expect(urls.length).toBeGreaterThan(before))
    expect(urls.slice(before).some((url) => url.includes('/api/browse'))).toBe(true)
    expect(urls.slice(before).some((url) => url.includes('/api/s3/objects'))).toBe(true)
  })

  it('validates a template and reads its summary', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/cloudformation/templates'])

    fireEvent.change(await screen.findByRole('textbox', { name: 'Template body' }), {
      target: { value: '{"Resources":{"Topic":{"Type":"AWS::SNS::Topic"}}}' },
    })
    await user.click(screen.getByRole('button', { name: 'Validate template' }))
    expect(await screen.findByText('The template is valid')).toBeTruthy()
    expect(screen.getByText('CAPABILITY_IAM')).toBeTruthy()
    expect(screen.getByText('The topic the stack creates.')).toBeTruthy()
    expect(sentTo(calls, 'validate-template')[0].params).toEqual({
      TemplateBody: '{"Resources":{"Topic":{"Type":"AWS::SNS::Topic"}}}',
    })

    await user.click(screen.getByRole('tab', { name: 'Template summary' }))
    await user.click(screen.getByRole('button', { name: 'Read template summary' }))
    expect(await screen.findByText('AWS::SQS::Queue')).toBeTruthy()
    expect(sentTo(calls, 'get-template-summary')[0].params).toEqual({
      TemplateBody: '{"Resources":{"Topic":{"Type":"AWS::SNS::Topic"}}}',
    })
  })

  it('lists exports and reads a stack set with its instances', async () => {
    const calls = cfnFetch()
    const user = userEvent.setup()
    const first = renderAt(<App />, ['/cloudformation/exports'])

    expect(await screen.findByText('console-cfn-export')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'console-demo' })).toBeTruthy()
    expect(sentTo(calls, 'list-exports')).toHaveLength(1)
    first.unmount()

    const callsForSet = cfnFetch()
    renderAt(<App />, ['/cloudformation/stack-sets?name=console-demo-set'])
    const button = await screen.findByRole('button', { name: 'Read stack set' })
    await user.click(button)
    expect(await screen.findByText('Emuplane console stack set')).toBeTruthy()
    expect(await screen.findByText('Stack instances')).toBeTruthy()
    await waitFor(() => expect(sentTo(callsForSet, 'list-stack-instances')).toHaveLength(1))
    expect(sentTo(callsForSet, 'describe-stack-set')[0].params).toEqual({
      StackSetName: 'console-demo-set',
    })
    expect(screen.getByText('StackSet-console-demo-set-abcdef')).toBeTruthy()
  })

  it('suggests the declared stack sets in the stack set name field', async () => {
    installFetch()
    renderAt(<App />, ['/cloudformation/stack-sets'])
    const input = await screen.findByLabelText('Stack set name')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'demo' } })
    expect(await screen.findByTitle('console-demo-set')).toBeTruthy()
    expect(screen.queryByTitle('console-demo')).toBeNull()
  })
})
