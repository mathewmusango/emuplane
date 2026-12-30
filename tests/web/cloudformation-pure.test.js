// The CloudFormation helpers and XML parsers, unit by unit: the tones, formatters and
// fallbacks the pages rely on, without rendering a page.

import { describe, expect, it, vi } from 'vitest'
import {
  DRIFT_STATUSES,
  STACK_STATUSES,
  cfnBreadcrumbs,
  cfnCall,
  changeActionType,
  changeSetStatusType,
  detailedStatusType,
  driftType,
  executionStatusType,
  instanceStatusType,
  linesFromPairs,
  pairsFromEntries,
  prettyTemplate,
  reply,
  resourceHref,
  stackDriftCounts,
  stackStatusGroups,
  stackStatusType,
  stamp,
  templateUrlNote,
  templateUrlPlaceholder,
  text,
} from '../../web/src/pages/cloudformationShared'
import {
  execResult,
  parseChangeSet,
  parseChangeSets,
  parseDriftDetection,
  parseDriftStatus,
  parseEvents,
  parseExports,
  parseResource,
  parseResourceDrift,
  parseResourceDrifts,
  parseResources,
  parseResultField,
  parseStackInstances,
  parseStackSet,
  parseStacks,
  parseStackSummaries,
  parseTemplate,
  parseTemplateSummary,
  parseTemplateValidation,
  stackNameFromArn,
} from '../../web/src/pages/cloudformationXml'

const xml = (root, body = '') => `<${root}>${body}</${root}>`

describe('CloudFormation formatters and tones', () => {
  it('maps every stack status to a status indicator type', () => {
    expect(stackStatusType('')).toBe('pending')
    expect(stackStatusType('CREATE_COMPLETE')).toBe('success')
    expect(stackStatusType('UPDATE_COMPLETE')).toBe('success')
    expect(stackStatusType('IMPORT_COMPLETE')).toBe('success')
    expect(stackStatusType('REVIEW_IN_PROGRESS')).toBe('pending')
    expect(stackStatusType('CREATE_IN_PROGRESS')).toBe('in-progress')
    expect(stackStatusType('CREATE_FAILED')).toBe('error')
    expect(stackStatusType('UPDATE_ROLLBACK_COMPLETE')).toBe('warning')
    expect(stackStatusType('ROLLBACK_COMPLETE')).toBe('warning')
    expect(stackStatusType('DELETE_COMPLETE')).toBe('stopped')
    expect(stackStatusType('SOMETHING_ELSE')).toBe('info')
    for (const status of STACK_STATUSES) expect(stackStatusType(status)).toBeTruthy()
  })

  it('maps change set, execution, drift and stack-set tones', () => {
    expect(changeSetStatusType('CREATE_COMPLETE')).toBe('success')
    expect(changeSetStatusType('CREATE_IN_PROGRESS')).toBe('in-progress')
    expect(changeSetStatusType('FAILED')).toBe('error')
    expect(changeSetStatusType('DELETE_COMPLETE')).toBe('stopped')
    expect(changeSetStatusType('OTHER')).toBe('info')

    expect(executionStatusType('EXECUTE_COMPLETE')).toBe('success')
    expect(executionStatusType('EXECUTE_IN_PROGRESS')).toBe('in-progress')
    expect(executionStatusType('EXECUTE_FAILED')).toBe('error')
    expect(executionStatusType('OBSOLETE')).toBe('stopped')
    expect(executionStatusType('AVAILABLE')).toBe('info')
    expect(executionStatusType('OTHER')).toBe('pending')

    expect(driftType('IN_SYNC')).toBe('success')
    expect(driftType('DRIFTED')).toBe('error')
    expect(driftType('MODIFIED')).toBe('warning')
    expect(driftType('DELETED')).toBe('error')
    expect(driftType('UNKNOWN')).toBe('warning')
    expect(driftType('NOT_CHECKED')).toBe('stopped')
    expect(driftType('OTHER')).toBe('info')
    for (const status of DRIFT_STATUSES) expect(driftType(status)).toBeTruthy()

    expect(changeActionType('Add')).toBe('success')
    expect(changeActionType('Modify')).toBe('warning')
    expect(changeActionType('Remove')).toBe('error')
    expect(changeActionType('Import')).toBe('info')
    expect(changeActionType('Other')).toBe('info')

    expect(instanceStatusType('CURRENT')).toBe('success')
    expect(instanceStatusType('OUTDATED')).toBe('warning')
    expect(instanceStatusType('INOPERABLE')).toBe('error')
    expect(instanceStatusType('OTHER')).toBe('info')

    expect(detailedStatusType('SUCCEEDED')).toBe('success')
    expect(detailedStatusType('RUNNING')).toBe('in-progress')
    expect(detailedStatusType('FAILED')).toBe('error')
    expect(detailedStatusType('CANCELLED')).toBe('stopped')
    expect(detailedStatusType('OTHER')).toBe('pending')
  })

  it('formats values, timestamps, replies and template bodies', () => {
    expect(text(undefined)).toBe('\u2014')
    expect(text(null)).toBe('\u2014')
    expect(text('')).toBe('\u2014')
    expect(text(0)).toBe('0')

    expect(stamp('')).toBe('\u2014')
    expect(stamp('not a date')).toBe('not a date')
    expect(stamp('2026-12-01T10:00:00.000Z')).toBe('2026-12-01 10:00:00 UTC')

    expect(reply({ ok: true }, 'read')).toBe('')
    expect(reply({ ok: false, error: 'denied' }, 'read')).toBe('Could not read: denied.')
    expect(reply({ ok: false, status: 502 }, 'read')).toBe('Could not read: HTTP 502.')

    expect(prettyTemplate('')).toBe('')
    expect(prettyTemplate('{"a":1}')).toBe('{\n  "a": 1\n}')
    expect(prettyTemplate('Yaml: value')).toBe('Yaml: value')

    expect(cfnBreadcrumbs('us-east-1')).toEqual([
      { text: 'CloudFormation', href: '/cloudformation/home?region=us-east-1' },
    ])
  })

  it('reports a call that never reached the control plane', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    const answer = await cfnCall('111111111111', 'us-east-1', 'list-stacks')
    expect(answer.ok).toBe(false)
    expect(answer.error).toMatch(/cannot reach|offline/i)
  })
})

describe('CloudFormation XML parsers', () => {
  it('reads the envelopes and treats an empty document as empty data', () => {
    expect(execResult({ ok: false, status: 400, error: 'denied' })).toMatchObject({
      ok: false,
      error: 'denied',
    })
    expect(execResult({ ok: false })).toMatchObject({ ok: false, status: 0 })
    const invalid = execResult({ ok: true, body: '<Response><unclosed>' })
    expect(invalid.ok).toBe(false)
    expect(invalid.error).toMatch(/Could not read/)
    expect(execResult({ ok: true, body: '' }).root).toBeNull()

    expect(parseStacks('')).toEqual({ stacks: [], nextToken: '' })
    expect(parseStackSummaries(xml('ListStacksResponse'))).toEqual({
      stacks: [],
      nextToken: '',
    })
    expect(parseEvents(xml('DescribeStackEventsResponse'))).toEqual({
      events: [],
      nextToken: '',
    })
    expect(parseResources(xml('DescribeStackResourcesResponse'))).toEqual({ resources: [] })
    expect(parseResource(xml('DescribeStackResourceResponse'))).toEqual({ resource: null })
    expect(parseTemplate(xml('GetTemplateResponse'))).toEqual({ body: '', stages: [] })
    expect(parseChangeSets(xml('ListChangeSetsResponse'))).toEqual({
      changeSets: [],
      nextToken: '',
    })
    expect(parseExports(xml('ListExportsResponse'))).toEqual({ exports: [], nextToken: '' })
    expect(parseStackSet(xml('DescribeStackSetResponse'))).toBeNull()
    expect(parseStackInstances(xml('ListStackInstancesResponse'))).toEqual({
      instances: [],
      nextToken: '',
    })
    expect(parseDriftDetection(xml('DetectStackDriftResponse'))).toEqual({ detectionId: '' })
    expect(parseDriftStatus(xml('DescribeStackDriftDetectionStatusResponse'))).toMatchObject({
      StackDriftDetectionId: '',
    })
    expect(parseResourceDrift(xml('DetectStackResourceDriftResponse'))).toEqual({
      drift: null,
    })
    expect(parseResourceDrifts(xml('DescribeStackResourceDriftsResponse'))).toEqual({
      drifts: [],
      nextToken: '',
    })
    expect(parseResultField(xml('X', '<XResult><Id>one</Id></XResult>'), 'XResult', 'Id')).toBe(
      'one',
    )
    expect(parseResultField('', 'XResult', 'Id')).toBe('')
  })

  it('reads parameters, outputs, tags and drift information of a stack', () => {
    const response = xml(
      'DescribeStacksResponse',
      `<DescribeStacksResult><Stacks><member>
        <StackName>one</StackName><StackId>arn:stack/one/1</StackId>
        <StackStatus>CREATE_COMPLETE</StackStatus>
        <DisableRollback>true</DisableRollback>
        <EnableTerminationProtection>true</EnableTerminationProtection>
        <Capabilities><member>CAPABILITY_IAM</member><member>CAPABILITY_NAMED_IAM</member></Capabilities>
        <Parameters><member><ParameterKey>Key</ParameterKey><ParameterValue>Value</ParameterValue><NoEcho>true</NoEcho></member></Parameters>
        <Outputs><member><OutputKey>Out</OutputKey><OutputValue>Val</OutputValue><Description>Desc</Description><ExportName>Export</ExportName></member></Outputs>
        <Tags><member><Key>owner</Key><Value>platform</Value></member></Tags>
        <DriftInformation><StackDriftStatus>DRIFTED</StackDriftStatus><LastCheckTimestamp>2026-12-01T10:00:00.000Z</LastCheckTimestamp></DriftInformation>
        <ParentId>parent</ParentId><RootId>root</RootId>
      </member></Stacks><NextToken>next</NextToken></DescribeStacksResult>`,
    )
    const page = parseStacks(response)
    expect(page.nextToken).toBe('next')
    const stack = page.stacks[0]
    expect(stack.Parameters).toEqual([
      { ParameterKey: 'Key', ParameterValue: 'Value', NoEcho: true },
    ])
    expect(stack.Outputs[0]).toMatchObject({ OutputKey: 'Out', ExportName: 'Export' })
    expect(stack.Tags).toEqual([{ Key: 'owner', Value: 'platform' }])
    expect(stack.DriftInformation).toMatchObject({ StackDriftStatus: 'DRIFTED' })
    expect(stack.DisableRollback).toBe(true)
    expect(stack.EnableTerminationProtection).toBe(true)
    expect(stack.Capabilities).toEqual(['CAPABILITY_IAM', 'CAPABILITY_NAMED_IAM'])
    expect(stack.ParentId).toBe('parent')
    expect(stack.RootId).toBe('root')
  })

  it('reads events, resources, templates and template reports', () => {
    const events = parseEvents(
      xml(
        'DescribeStackEventsResponse',
        `<DescribeStackEventsResult><StackEvents><member><EventId>e-1</EventId>
          <LogicalResourceId>Topic</LogicalResourceId><ResourceType>AWS::SNS::Topic</ResourceType>
          <ResourceStatus>CREATE_COMPLETE</ResourceStatus><Timestamp>2026-12-01T10:00:00.000Z</Timestamp>
          <ClientRequestToken>token</ClientRequestToken></member></StackEvents><NextToken>more</NextToken></DescribeStackEventsResult>`,
      ),
    )
    expect(events.events[0]).toMatchObject({
      EventId: 'e-1',
      LogicalResourceId: 'Topic',
      ClientRequestToken: 'token',
    })
    expect(events.nextToken).toBe('more')

    const resource = parseResource(
      xml(
        'DescribeStackResourceResponse',
        `<DescribeStackResourceResult><StackResourceDetail><LogicalResourceId>Topic</LogicalResourceId>
          <ResourceStatus>CREATE_COMPLETE</ResourceStatus><Metadata>{&quot;a&quot;:1}</Metadata>
          <DriftInformation><StackResourceDriftStatus>IN_SYNC</StackResourceDriftStatus></DriftInformation>
        </StackResourceDetail></DescribeStackResourceResult>`,
      ),
    ).resource
    expect(resource.Metadata).toBe('{"a":1}')
    expect(resource.DriftInformation.StackResourceDriftStatus).toBe('IN_SYNC')

    const validation = parseTemplateValidation(
      xml(
        'ValidateTemplateResponse',
        `<ValidateTemplateResult><Description>desc</Description>
          <Parameters><member><ParameterKey>P</ParameterKey><DefaultValue>d</DefaultValue><NoEcho>true</NoEcho><Description>p</Description></member></Parameters>
          <Capabilities><member>CAPABILITY_IAM</member></Capabilities><CapabilitiesReason>reason</CapabilitiesReason>
          <DeclaredTransforms><member>AWS::Serverless-2016-10-31</member></DeclaredTransforms>
        </ValidateTemplateResult>`,
      ),
    )
    expect(validation).toMatchObject({
      description: 'desc',
      capabilities: ['CAPABILITY_IAM'],
      capabilitiesReason: 'reason',
      declaredTransforms: ['AWS::Serverless-2016-10-31'],
    })
    expect(validation.parameters[0].NoEcho).toBe(true)

    const summary = parseTemplateSummary(
      xml(
        'GetTemplateSummaryResponse',
        `<GetTemplateSummaryResult><Description>desc</Description>
          <ResourceTypes><member>AWS::SNS::Topic</member></ResourceTypes></GetTemplateSummaryResult>`,
      ),
    )
    expect(summary.resourceTypes).toEqual(['AWS::SNS::Topic'])
  })

  it('reads change sets with changes and their details', () => {
    const changeSet = parseChangeSet(
      xml(
        'DescribeChangeSetResponse',
        `<DescribeChangeSetResult><ChangeSetName>preview</ChangeSetName><Status>CREATE_COMPLETE</Status>
          <ExecutionStatus>AVAILABLE</ExecutionStatus><Description>desc</Description>
          <Capabilities><member>CAPABILITY_IAM</member></Capabilities>
          <Parameters><member><ParameterKey>P</ParameterKey><ParameterValue>V</ParameterValue></member></Parameters>
          <Changes><member><Type>Resource</Type><ResourceChange>
            <Action>Modify</Action><LogicalResourceId>Topic</LogicalResourceId>
            <PhysicalResourceId>arn:topic</PhysicalResourceId><ResourceType>AWS::SNS::Topic</ResourceType>
            <Replacement>False</Replacement>
            <Scope><member>Properties</member></Scope>
            <Details><member><Target><Attribute>Properties.TopicName</Attribute><Name>TopicName</Name><RequiresRecreation>Never</RequiresRecreation></Target>
              <Evaluation>Static</Evaluation><ChangeSource>DirectModification</ChangeSource><CausingEntity>TopicName</CausingEntity></member></Details>
          </ResourceChange></member></Changes>
        </DescribeChangeSetResult>`,
      ),
    )
    expect(changeSet.ChangeSetName).toBe('preview')
    expect(changeSet.Capabilities).toEqual(['CAPABILITY_IAM'])
    expect(changeSet.Changes[0]).toMatchObject({
      Action: 'Modify',
      LogicalResourceId: 'Topic',
      Replacement: 'False',
      Scope: ['Properties'],
    })
    expect(changeSet.Changes[0].Details[0].Target).toMatchObject({
      Attribute: 'Properties.TopicName',
      Name: 'TopicName',
      RequiresRecreation: 'Never',
    })
    expect(changeSet.Changes[0].Details[0].CausingEntity).toBe('TopicName')

    expect(
      parseChangeSets(
        xml(
          'ListChangeSetsResponse',
          `<ListChangeSetsResult><Summaries><member><ChangeSetName>one</ChangeSetName><Status>CREATE_COMPLETE</Status></member></Summaries><NextToken>n</NextToken></ListChangeSetsResult>`,
        ),
      ),
    ).toMatchObject({ nextToken: 'n' })
  })

  it('reads exports, stack sets, stack instances and drifts', () => {
    const exports = parseExports(
      xml(
        'ListExportsResponse',
        `<ListExportsResult><Exports><member><Name>out</Name><Value>v</Value><ExportingStackId>arn:stack/x/1</ExportingStackId></member></Exports><NextToken>n</NextToken></ListExportsResult>`,
      ),
    )
    expect(exports.exports[0]).toMatchObject({ Name: 'out', Value: 'v' })
    expect(exports.nextToken).toBe('n')

    const set = parseStackSet(
      xml(
        'DescribeStackSetResponse',
        `<DescribeStackSetResult><StackSet><StackSetName>set</StackSetName><StackSetId>set:1</StackSetId>
          <Status>ACTIVE</Status><Description>d</Description><TemplateBody>{}</TemplateBody>
          <Parameters><member><ParameterKey>P</ParameterKey><ParameterValue>V</ParameterValue></member></Parameters>
          <Capabilities><member>CAPABILITY_IAM</member></Capabilities>
          <Tags><member><Key>k</Key><Value>v</Value></member></Tags>
          <StackSetARN>arn:set</StackSetARN><AdministrationRoleARN>arn:role</AdministrationRoleARN>
          <ExecutionRoleName>Role</ExecutionRoleName>
          <StackSetDriftDetectionDetails><DriftStatus>IN_SYNC</DriftStatus></StackSetDriftDetectionDetails>
          <ManagedExecution><Active>true</Active></ManagedExecution>
          <Regions><member>us-east-1</member></Regions>
        </StackSet></DescribeStackSetResult>`,
      ),
    )
    expect(set).toMatchObject({
      StackSetName: 'set',
      Status: 'ACTIVE',
      DriftStatus: 'IN_SYNC',
      ManagedActive: true,
      Regions: ['us-east-1'],
      AdministrationRoleARN: 'arn:role',
      ExecutionRoleName: 'Role',
    })
    expect(set.Tags).toEqual([{ Key: 'k', Value: 'v' }])
    expect(set.Parameters).toEqual([{ ParameterKey: 'P', ParameterValue: 'V' }])

    const instances = parseStackInstances(
      xml(
        'ListStackInstancesResponse',
        `<ListStackInstancesResult><Summaries><member><Account>111111111111</Account><Region>us-east-1</Region>
          <Status>CURRENT</Status><StackInstanceStatus><DetailedStatus>SUCCEEDED</DetailedStatus></StackInstanceStatus>
          <DriftStatus>NOT_CHECKED</DriftStatus><StackId>arn:stack/s/1</StackId></member></Summaries></ListStackInstancesResult>`,
      ),
    )
    expect(instances.instances[0]).toMatchObject({
      Account: '111111111111',
      Status: 'CURRENT',
      DetailedStatus: 'SUCCEEDED',
    })

    const drifts = parseResourceDrifts(
      xml(
        'DescribeStackResourceDriftsResponse',
        `<DescribeStackResourceDriftsResult><StackResourceDrifts><member>
          <LogicalResourceId>Queue</LogicalResourceId><ResourceType>AWS::SQS::Queue</ResourceType>
          <StackResourceDriftStatus>MODIFIED</StackResourceDriftStatus><Timestamp>2026-12-01T10:00:00.000Z</Timestamp>
          <ExpectedProperties>{&quot;a&quot;:1}</ExpectedProperties><ActualProperties>{&quot;a&quot;:2}</ActualProperties>
          <PropertyDifferences><member><PropertyPath>/a</PropertyPath><ExpectedValue>1</ExpectedValue><ActualValue>2</ActualValue><DifferenceType>NOT_EQUAL</DifferenceType></member></PropertyDifferences>
        </member></StackResourceDrifts><NextToken>n</NextToken></DescribeStackResourceDriftsResult>`,
      ),
    )
    expect(drifts.nextToken).toBe('n')
    expect(drifts.drifts[0].PropertyDifferences[0]).toEqual({
      PropertyPath: '/a',
      ExpectedValue: '1',
      ActualValue: '2',
      DifferenceType: 'NOT_EQUAL',
    })

    const drift = parseResourceDrift(
      xml(
        'DetectStackResourceDriftResponse',
        `<DetectStackResourceDriftResult><StackResourceDrift><LogicalResourceId>Topic</LogicalResourceId>
          <StackResourceDriftStatus>IN_SYNC</StackResourceDriftStatus></StackResourceDrift></DetectStackResourceDriftResult>`,
      ),
    ).drift
    expect(drift.LogicalResourceId).toBe('Topic')

    const detection = parseDriftStatus(
      xml(
        'DescribeStackDriftDetectionStatusResponse',
        '<DescribeStackDriftDetectionStatusResult><StackDriftDetectionId>d-1</StackDriftDetectionId><StackDriftStatus>IN_SYNC</StackDriftStatus><DetectionStatus>DETECTION_COMPLETE</DetectionStatus><DriftedStackResourceCount>0</DriftedStackResourceCount></DescribeStackDriftDetectionStatusResult>',
      ),
    )
    expect(detection).toMatchObject({
      StackDriftDetectionId: 'd-1',
      DetectionStatus: 'DETECTION_COMPLETE',
    })
  })

  it('reads the stack name out of an ARN or a stack id', () => {
    expect(
      stackNameFromArn(
        'arn:aws:cloudformation:us-east-1:111111111111:stack/console-demo/11111111-2222-3333-4444-555555555555',
      ),
    ).toBe('console-demo')
    expect(stackNameFromArn('arn:aws:cloudformation:us-east-1:111111111111:stackset/one/1')).toBe(
      '',
    )
    expect(stackNameFromArn('not-an-arn')).toBe('')
    expect(stackNameFromArn('')).toBe('')
    expect(stackNameFromArn('arn:aws:cloudformation:us-east-1:1:stack/plain-name')).toBe(
      'plain-name',
    )
    expect(stackNameFromArn('arn:aws:cloudformation:us-east-1:1:stack/a%20b/1')).toBe('a b')
    expect(stackNameFromArn('arn:aws:cloudformation:us-east-1:1:stack/%E0%A4%A/1')).toBe(
      '%E0%A4%A',
    )
  })
})

describe('CloudFormation stack health and template URL hints', () => {
  it('groups failed, rolled-back and in-progress stacks for the stacks banner', () => {
    const groups = stackStatusGroups([
      { StackName: 'ok', StackStatus: 'CREATE_COMPLETE' },
      { StackName: 'failed', StackStatus: 'CREATE_FAILED' },
      { StackName: 'rollback-failed', StackStatus: 'ROLLBACK_FAILED' },
      { StackName: 'rolled', StackStatus: 'ROLLBACK_COMPLETE' },
      { StackName: 'update-rolled', StackStatus: 'UPDATE_ROLLBACK_COMPLETE' },
      { StackName: 'busy', StackStatus: 'UPDATE_IN_PROGRESS' },
      { StackName: 'blank' },
    ])
    expect(groups.failed.map((stack) => stack.StackName)).toEqual(['failed', 'rollback-failed'])
    expect(groups.rolledBack.map((stack) => stack.StackName)).toEqual(['rolled', 'update-rolled'])
    expect(groups.busy.map((stack) => stack.StackName)).toEqual(['busy'])
    expect(stackStatusGroups(undefined)).toEqual({ failed: [], rolledBack: [], busy: [] })
    expect(stackStatusGroups([{}])).toEqual({ failed: [], rolledBack: [], busy: [] })
  })

  it('tallies drift for the stacks overview', () => {
    const drift = stackDriftCounts([
      { DriftInformation: { StackDriftStatus: 'IN_SYNC' } },
      { DriftInformation: { StackDriftStatus: 'DRIFTED' } },
      { DriftInformation: { StackDriftStatus: 'NOT_CHECKED' } },
      { DriftInformation: {} },
      {},
    ])
    expect(drift).toEqual({ inSync: 1, drifted: 1, unchecked: 3 })
    expect(stackDriftCounts(undefined)).toEqual({ inSync: 0, drifted: 0, unchecked: 0 })
  })

  it('links provisioned resources to the page that shows them', () => {
    expect(resourceHref({ ResourceType: 'AWS::S3::Bucket', PhysicalResourceId: 'logs' })).toBe(
      '/s3/buckets/logs',
    )
    expect(
      resourceHref({
        ResourceType: 'AWS::Lambda::Function',
        PhysicalResourceId: 'arn:aws:lambda:us-east-1:111111111111:function:demo',
      }),
    ).toBe('/lambda/functions/demo')
    expect(
      resourceHref({
        ResourceType: 'AWS::DynamoDB::Table',
        PhysicalResourceId: 'arn:aws:dynamodb:us-east-1:111111111111:table/orders/index/1',
      }),
    ).toBe('/dynamodb/tables/orders%2Findex%2F1')
    expect(
      resourceHref({
        ResourceType: 'AWS::IAM::Role',
        PhysicalResourceId: 'arn:aws:iam::111111111111:role/ops/reader',
      }),
    ).toBe('/iam/roles/ops%2Freader')
    expect(
      resourceHref({
        ResourceType: 'AWS::EC2::SecurityGroup',
        PhysicalResourceId: 'sg-123',
      }),
    ).toBe('/vpc/security-groups/sg-123')
    expect(
      resourceHref({
        ResourceType: 'AWS::CloudFormation::Stack',
        PhysicalResourceId:
          'arn:aws:cloudformation:us-east-1:111111111111:stack/nested/0a0a0a0a-1111-2222-3333-444444444444',
      }),
    ).toBe('/cloudformation/stacks/nested')
    expect(
      resourceHref({
        ResourceType: 'AWS::CloudFormation::StackSet',
        PhysicalResourceId: 'ops-set:a00a7bb1-1111-2222-3333-444444444444',
      }),
    ).toBe('/cloudformation/stack-sets?name=ops-set')
    expect(resourceHref({ ResourceType: 'AWS::S3::Bucket' })).toBe('')
    expect(
      resourceHref({ ResourceType: 'AWS::SNS::Topic', PhysicalResourceId: 'arn:aws:sns:us-east-1:1:t' }),
    ).toBe('')
    expect(resourceHref(undefined)).toBe('')
  })

  it('names the emulator S3 and the gateway origin in a Template URL hint', () => {
    const meta = { gateway: 'https://ministack.example.com' }
    expect(templateUrlPlaceholder(meta)).toBe(
      'https://ministack.example.com/my-bucket/template.yaml',
    )
    expect(templateUrlPlaceholder(undefined)).toBe(
      'https://s3.amazonaws.com/my-bucket/template.yaml',
    )
    const note = templateUrlNote(meta)
    expect(note).toContain("An S3 URL for a template in this emulator's S3")
    expect(note).toContain('https://ministack.example.com/my-bucket/template.yaml')
    expect(note).toContain('The host is ignored')
    expect(templateUrlNote(undefined)).toContain("this emulator's S3")
  })

  it('reads and writes the key/value rows the parameters and tags fields edit', () => {
    expect(pairsFromEntries([{ Key: 'owner', Value: 'platform' }])).toEqual([
      { key: 'owner', value: 'platform' },
    ])
    expect(
      pairsFromEntries(
        [{ ParameterKey: 'TopicName', ParameterValue: 'demo-topic' }],
        'ParameterKey',
        'ParameterValue',
      ),
    ).toEqual([{ key: 'TopicName', value: 'demo-topic' }])
    expect(pairsFromEntries(undefined)).toEqual([])
    expect(pairsFromEntries([{ Key: 'only-key' }])).toEqual([{ key: 'only-key', value: '' }])

    expect(
      linesFromPairs([
        { key: ' TopicName ', value: ' demo-topic ' },
        { key: '', value: 'ignored' },
        { key: 'Empty', value: '' },
      ]),
    ).toBe('TopicName=demo-topic\nEmpty=')
    expect(linesFromPairs([])).toBe('')
  })
})
