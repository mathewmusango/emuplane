// CloudFormation answers the Query protocol as XML under Version=2010-05-15.
// `/api/exec` hands the document back verbatim, so the pages parse it once here.

const localName = (node) => node.localName || String(node.nodeName || '').replace(/^.*:/, '')

const childrenOf = (node) => (node ? Array.from(node.children || []) : [])

function childNamed(node, name) {
  return childrenOf(node).find((item) => localName(item) === name) || null
}

function childrenNamed(node, name) {
  return childrenOf(node).filter((item) => localName(item) === name)
}

function textOf(node, name, fallback = '') {
  const child = childNamed(node, name)
  if (!child) return fallback
  return (child.textContent || '').trim()
}

function numbers(child) {
  if (!child) return []
  return childrenNamed(child, 'member')
    .map((item) => (item.textContent || '').trim())
    .filter(Boolean)
}

function strings(node, containerName) {
  return numbers(childNamed(node, containerName))
}

function members(node, containerName) {
  const container = childNamed(node, containerName)
  if (!container) return []
  return childrenNamed(container, 'member')
}

function parseRoot(xml) {
  const text = String(xml || '').trim()
  if (!text) return null
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  const failure = doc.querySelector('parsererror')
  if (failure) throw new Error(failure.textContent.trim() || 'Invalid XML')
  return doc.documentElement || null
}

function resultOf(root, name) {
  if (!root) return null
  return childNamed(root, name) || root
}

/** One `/api/exec` answer: `{ ok, status, error }`, and the parsed root when it succeeded. */
export function execResult(answer) {
  if (!answer?.ok) {
    return {
      ok: false,
      status: answer?.status ?? 0,
      error: answer?.error || `HTTP ${answer?.status ?? 0}`,
      root: null,
    }
  }
  try {
    return { ok: true, status: answer?.status ?? 200, error: '', root: parseRoot(answer.body) }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: `Could not read the CloudFormation response: ${err.message}`,
      root: null,
    }
  }
}

function parseDriftInformation(node) {
  const info = childNamed(node, 'DriftInformation')
  return {
    StackDriftStatus: textOf(info, 'StackDriftStatus', 'NOT_CHECKED'),
    StackResourceDriftStatus: textOf(info, 'StackResourceDriftStatus', 'NOT_CHECKED'),
    LastCheckTimestamp: textOf(info, 'LastCheckTimestamp'),
  }
}

function parseParameters(node) {
  return members(node, 'Parameters').map((item) => ({
    ParameterKey: textOf(item, 'ParameterKey'),
    ParameterValue: textOf(item, 'ParameterValue'),
    NoEcho: textOf(item, 'NoEcho') === 'true',
  }))
}

function parseTags(node) {
  return members(node, 'Tags').map((item) => ({
    Key: textOf(item, 'Key'),
    Value: textOf(item, 'Value'),
  }))
}

function parseOutputs(node) {
  return members(node, 'Outputs').map((item) => ({
    OutputKey: textOf(item, 'OutputKey'),
    OutputValue: textOf(item, 'OutputValue'),
    Description: textOf(item, 'Description'),
    ExportName: textOf(item, 'ExportName'),
  }))
}

function parseStack(node) {
  return {
    StackName: textOf(node, 'StackName'),
    StackId: textOf(node, 'StackId'),
    StackStatus: textOf(node, 'StackStatus'),
    StackStatusReason: textOf(node, 'StackStatusReason'),
    CreationTime: textOf(node, 'CreationTime'),
    LastUpdatedTime: textOf(node, 'LastUpdatedTime'),
    DeletionTime: textOf(node, 'DeletionTime'),
    Description: textOf(node, 'Description'),
    TemplateDescription: textOf(node, 'TemplateDescription'),
    DisableRollback: textOf(node, 'DisableRollback') === 'true',
    EnableTerminationProtection: textOf(node, 'EnableTerminationProtection') === 'true',
    Capabilities: strings(node, 'Capabilities'),
    Parameters: parseParameters(node),
    Outputs: parseOutputs(node),
    Tags: parseTags(node),
    DriftInformation: parseDriftInformation(node),
    ParentId: textOf(node, 'ParentId'),
    RootId: textOf(node, 'RootId'),
  }
}

/** DescribeStacks: the full records, each with its parameters, outputs and tags. */
export function parseStacks(xml) {
  const result = resultOf(parseRoot(xml), 'DescribeStacksResult')
  return {
    stacks: members(result, 'Stacks').map(parseStack),
    nextToken: textOf(result, 'NextToken'),
  }
}

/** ListStacks: summaries, with no outputs or resources until DescribeStacks is asked. */
export function parseStackSummaries(xml) {
  const result = resultOf(parseRoot(xml), 'ListStacksResult')
  return {
    stacks: members(result, 'StackSummaries').map(parseStack),
    nextToken: textOf(result, 'NextToken'),
  }
}

export function parseEvents(xml) {
  const result = resultOf(parseRoot(xml), 'DescribeStackEventsResult')
  return {
    events: members(result, 'StackEvents').map((item) => ({
      StackId: textOf(item, 'StackId'),
      StackName: textOf(item, 'StackName'),
      EventId: textOf(item, 'EventId'),
      LogicalResourceId: textOf(item, 'LogicalResourceId'),
      PhysicalResourceId: textOf(item, 'PhysicalResourceId'),
      ResourceType: textOf(item, 'ResourceType'),
      ResourceStatus: textOf(item, 'ResourceStatus'),
      ResourceStatusReason: textOf(item, 'ResourceStatusReason'),
      Timestamp: textOf(item, 'Timestamp'),
      ClientRequestToken: textOf(item, 'ClientRequestToken'),
    })),
    nextToken: textOf(result, 'NextToken'),
  }
}

function parseResourceDetail(node) {
  return {
    LogicalResourceId: textOf(node, 'LogicalResourceId'),
    PhysicalResourceId: textOf(node, 'PhysicalResourceId'),
    ResourceType: textOf(node, 'ResourceType'),
    ResourceStatus: textOf(node, 'ResourceStatus'),
    ResourceStatusReason: textOf(node, 'ResourceStatusReason'),
    Timestamp: textOf(node, 'Timestamp') || textOf(node, 'LastUpdatedTimestamp'),
    StackName: textOf(node, 'StackName'),
    StackId: textOf(node, 'StackId'),
    Metadata: textOf(node, 'Metadata'),
    DriftInformation: parseDriftInformation(node),
  }
}

export function parseResources(xml) {
  const result = resultOf(parseRoot(xml), 'DescribeStackResourcesResult')
  return { resources: members(result, 'StackResources').map(parseResourceDetail) }
}

export function parseResource(xml) {
  const result = resultOf(parseRoot(xml), 'DescribeStackResourceResult')
  const detail = childNamed(result, 'StackResourceDetail')
  return { resource: detail ? parseResourceDetail(detail) : null }
}

export function parseTemplate(xml) {
  const result = resultOf(parseRoot(xml), 'GetTemplateResult')
  return {
    body: textOf(result, 'TemplateBody'),
    stages: strings(result, 'StagesAvailable'),
  }
}

function parseTemplateReport(node) {
  return {
    description: textOf(node, 'Description'),
    parameters: members(node, 'Parameters').map((item) => ({
      ParameterKey: textOf(item, 'ParameterKey'),
      DefaultValue: textOf(item, 'DefaultValue'),
      NoEcho: textOf(item, 'NoEcho') === 'true',
      Description: textOf(item, 'Description'),
    })),
    capabilities: strings(node, 'Capabilities'),
    capabilitiesReason: textOf(node, 'CapabilitiesReason'),
    declaredTransforms: strings(node, 'DeclaredTransforms'),
    resourceTypes: strings(node, 'ResourceTypes'),
  }
}

export function parseTemplateValidation(xml) {
  const result = resultOf(parseRoot(xml), 'ValidateTemplateResult')
  return parseTemplateReport(result)
}

export function parseTemplateSummary(xml) {
  const result = resultOf(parseRoot(xml), 'GetTemplateSummaryResult')
  return parseTemplateReport(result)
}

export function parseChangeSets(xml) {
  const result = resultOf(parseRoot(xml), 'ListChangeSetsResult')
  return {
    changeSets: members(result, 'Summaries').map((item) => ({
      ChangeSetId: textOf(item, 'ChangeSetId'),
      ChangeSetName: textOf(item, 'ChangeSetName'),
      StackId: textOf(item, 'StackId'),
      StackName: textOf(item, 'StackName'),
      Status: textOf(item, 'Status'),
      StatusReason: textOf(item, 'StatusReason'),
      ExecutionStatus: textOf(item, 'ExecutionStatus'),
      CreationTime: textOf(item, 'CreationTime'),
      Description: textOf(item, 'Description'),
    })),
    nextToken: textOf(result, 'NextToken'),
  }
}

export function parseChangeSet(xml) {
  const result = resultOf(parseRoot(xml), 'DescribeChangeSetResult')
  return {
    ChangeSetId: textOf(result, 'ChangeSetId'),
    ChangeSetName: textOf(result, 'ChangeSetName'),
    StackId: textOf(result, 'StackId'),
    StackName: textOf(result, 'StackName'),
    Status: textOf(result, 'Status'),
    StatusReason: textOf(result, 'StatusReason'),
    ExecutionStatus: textOf(result, 'ExecutionStatus'),
    CreationTime: textOf(result, 'CreationTime'),
    Description: textOf(result, 'Description'),
    OnStackFailure: textOf(result, 'OnStackFailure'),
    Capabilities: strings(result, 'Capabilities'),
    Parameters: parseParameters(result),
    Tags: parseTags(result),
    Changes: members(result, 'Changes').map((entry) => {
      const change = childNamed(entry, 'ResourceChange') || entry
      return {
        Action: textOf(change, 'Action'),
        LogicalResourceId: textOf(change, 'LogicalResourceId'),
        PhysicalResourceId: textOf(change, 'PhysicalResourceId'),
        ResourceType: textOf(change, 'ResourceType'),
        Replacement: textOf(change, 'Replacement'),
        Scope: strings(change, 'Scope'),
        Details: members(change, 'Details').map((detail) => {
          const target = childNamed(detail, 'Target')
          return {
            Target: {
              Attribute: textOf(target, 'Attribute'),
              Name: textOf(target, 'Name'),
              RequiresRecreation: textOf(target, 'RequiresRecreation'),
            },
            Evaluation: textOf(detail, 'Evaluation'),
            ChangeSource: textOf(detail, 'ChangeSource'),
            CausingEntity: textOf(detail, 'CausingEntity'),
          }
        }),
      }
    }),
  }
}

export function parseExports(xml) {
  const result = resultOf(parseRoot(xml), 'ListExportsResult')
  return {
    exports: members(result, 'Exports').map((item) => ({
      ExportingStackId: textOf(item, 'ExportingStackId'),
      Name: textOf(item, 'Name'),
      Value: textOf(item, 'Value'),
    })),
    nextToken: textOf(result, 'NextToken'),
  }
}

export function parseStackSet(xml) {
  const result = resultOf(parseRoot(xml), 'DescribeStackSetResult')
  const set = childNamed(result, 'StackSet')
  if (!set) return null
  const drift = childNamed(set, 'StackSetDriftDetectionDetails')
  const managed = childNamed(set, 'ManagedExecution')
  return {
    StackSetName: textOf(set, 'StackSetName'),
    StackSetId: textOf(set, 'StackSetId'),
    Description: textOf(set, 'Description'),
    Status: textOf(set, 'Status'),
    TemplateBody: textOf(set, 'TemplateBody'),
    Parameters: members(set, 'Parameters').map((item) => ({
      ParameterKey: textOf(item, 'ParameterKey'),
      ParameterValue: textOf(item, 'ParameterValue'),
    })),
    Capabilities: strings(set, 'Capabilities'),
    Tags: parseTags(set),
    StackSetARN: textOf(set, 'StackSetARN'),
    AdministrationRoleARN: textOf(set, 'AdministrationRoleARN'),
    ExecutionRoleName: textOf(set, 'ExecutionRoleName'),
    DriftStatus: textOf(drift, 'DriftStatus', 'NOT_CHECKED'),
    Regions: strings(set, 'Regions'),
    ManagedActive: textOf(managed, 'Active') === 'true',
  }
}

export function parseStackInstances(xml) {
  const result = resultOf(parseRoot(xml), 'ListStackInstancesResult')
  return {
    instances: members(result, 'Summaries').map((item) => {
      const detail = childNamed(item, 'StackInstanceStatus')
      return {
        StackSetId: textOf(item, 'StackSetId'),
        Region: textOf(item, 'Region'),
        Account: textOf(item, 'Account'),
        StackId: textOf(item, 'StackId'),
        Status: textOf(item, 'Status'),
        StatusReason: textOf(item, 'StatusReason'),
        DetailedStatus: textOf(detail, 'DetailedStatus'),
        DriftStatus: textOf(item, 'DriftStatus') || 'NOT_CHECKED',
      }
    }),
    nextToken: textOf(result, 'NextToken'),
  }
}

export function parseDriftDetection(xml) {
  const result = resultOf(parseRoot(xml), 'DetectStackDriftResult')
  return { detectionId: textOf(result, 'StackDriftDetectionId') }
}

export function parseDriftStatus(xml) {
  const result = resultOf(parseRoot(xml), 'DescribeStackDriftDetectionStatusResult')
  return {
    StackId: textOf(result, 'StackId'),
    StackDriftDetectionId: textOf(result, 'StackDriftDetectionId'),
    StackDriftStatus: textOf(result, 'StackDriftStatus'),
    DetectionStatus: textOf(result, 'DetectionStatus'),
    DetectionStatusReason: textOf(result, 'DetectionStatusReason'),
    DriftedStackResourceCount: textOf(result, 'DriftedStackResourceCount'),
    Timestamp: textOf(result, 'Timestamp'),
  }
}

function parseDrift(node) {
  return {
    StackId: textOf(node, 'StackId'),
    LogicalResourceId: textOf(node, 'LogicalResourceId'),
    PhysicalResourceId: textOf(node, 'PhysicalResourceId'),
    ResourceType: textOf(node, 'ResourceType'),
    StackResourceDriftStatus: textOf(node, 'StackResourceDriftStatus'),
    Timestamp: textOf(node, 'Timestamp'),
    ExpectedProperties: textOf(node, 'ExpectedProperties'),
    ActualProperties: textOf(node, 'ActualProperties'),
    DriftStatusReason: textOf(node, 'DriftStatusReason'),
    PropertyDifferences: members(node, 'PropertyDifferences').map((item) => ({
      PropertyPath: textOf(item, 'PropertyPath'),
      ExpectedValue: textOf(item, 'ExpectedValue'),
      ActualValue: textOf(item, 'ActualValue'),
      DifferenceType: textOf(item, 'DifferenceType'),
    })),
  }
}

export function parseResourceDrift(xml) {
  const result = resultOf(parseRoot(xml), 'DetectStackResourceDriftResult')
  const drift = childNamed(result, 'StackResourceDrift')
  return { drift: drift ? parseDrift(drift) : null }
}

export function parseResourceDrifts(xml) {
  const result = resultOf(parseRoot(xml), 'DescribeStackResourceDriftsResult')
  return {
    drifts: members(result, 'StackResourceDrifts').map(parseDrift),
    nextToken: textOf(result, 'NextToken'),
  }
}

/** The text of one result field, for the calls whose answer is a bare id. */
export function parseResultField(xml, resultName, fieldName) {
  return textOf(resultOf(parseRoot(xml), resultName), fieldName)
}

/** The stack name an ARN or stack id names: `arn:…:stack/<name>/<uuid>`. */
export function stackNameFromArn(arn) {
  const text = String(arn || '')
  const marker = text.indexOf(':stack/')
  if (marker < 0) return ''
  const rest = text.slice(marker + ':stack/'.length)
  const slash = rest.indexOf('/')
  const name = slash >= 0 ? rest.slice(0, slash) : rest
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}
