// The Lambda pages: the dashboard, Create function, a function's tabs, layers and layer versions.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const ARN = `arn:aws:lambda:us-east-1:${ACCOUNT}:function:metrics-writer`
const LAYER_ARN = `arn:aws:lambda:us-east-1:${ACCOUNT}:layer:shared-lib:2`

const FUNCTION = {
  FunctionName: 'metrics-writer',
  FunctionArn: ARN,
  Runtime: 'python3.12',
  Handler: 'index.handler',
  MemorySize: 256,
  Timeout: 30,
  CodeSize: 512,
  CodeSha256: 'hash-one',
  State: 'Active',
  Description: 'Writes the metrics',
  PackageType: 'Zip',
  Role: `arn:aws:iam::${ACCOUNT}:role/lambda-role`,
  LastModified: '2026-12-01T09:00:00.000+0000',
  Architectures: ['x86_64'],
  EphemeralStorage: { Size: 512 },
  Environment: { Variables: { TEAM: 'ops' } },
  Layers: [{ Arn: LAYER_ARN, CodeSize: 20 }],
  VpcConfig: { VpcId: '', SubnetIds: [], SecurityGroupIds: [] },
  LoggingConfig: { LogGroup: '/aws/lambda/metrics-writer', LogFormat: 'Text' },
  TracingConfig: { Mode: 'PassThrough' },
  LoggingConfig: { LogGroup: '/aws/lambda/metrics-writer', LogFormat: 'Text' },
  DeadLetterConfig: {},
  SnapStart: { OptimizationStatus: 'Off' },
}

const answer = (body) => ({
  ok: true,
  status: 200,
  body: typeof body === 'string' ? body : JSON.stringify(body),
  cli: '',
})
const refused = (message, status = 404, type = 'ResourceNotFoundException') => ({
  ok: false,
  status,
  body: JSON.stringify({ message, __type: type }),
  error: message,
})

const pick = async (user, container, placeholder, option) => {
  const trigger = within(container)
    .getAllByRole('button')
    .find((button) => button.textContent.trim() === placeholder)
  await user.click(trigger)
  await user.click(await screen.findByRole('option', { name: option }))
}

const pickMany = async (user, container, placeholder, options) => {
  const trigger = within(container)
    .getAllByRole('button')
    .find((button) => button.textContent.trim() === placeholder)
  await user.click(trigger)
  for (const option of options) {
    await user.click(await screen.findByRole('option', { name: option }))
  }
  await user.click(trigger)
}

function uploadFile(file) {
  const input = document.querySelector('input[type="file"]')
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  fireEvent.change(input)
}

// One in-memory Lambda behind /api/exec, so the page's own calls decide what it shows.
const lambda = (posts, options = {}) => {
  options = options || {}
  const state = {
    functions: [{ ...FUNCTION }],
    versions: [
      { ...FUNCTION, Version: '$LATEST' },
      { ...FUNCTION, Version: '1', Description: 'first', CodeSize: 512, LastModified: '2026-12-02T09:00:00.000+0000' },
    ],
    aliases: options.aliases ?? [{ Name: 'prod', FunctionVersion: '1', Description: 'production' }],
    triggers: options.triggers ?? [
      {
        UUID: 'esm-1',
        EventSourceArn: `arn:aws:sqs:us-east-1:${ACCOUNT}:events`,
        BatchSize: 10,
        State: 'Enabled',
        MaximumBatchingWindowInSeconds: 0,
        LastModified: 1764600000,
      },
    ],
    tags: options.tags ?? { team: 'ops' },
    concurrency: options.concurrency === undefined ? 4 : options.concurrency,
    codeSigning: options.codeSigning ?? `arn:aws:lambda:us-east-1:${ACCOUNT}:code-signing-config:csc-1`,
    recursion: options.recursion ?? 'Terminate',
    layers: options.layers ?? [
      {
        LayerName: 'shared-lib',
        LatestMatchingVersion: {
          Version: 2,
          LayerVersionArn: LAYER_ARN,
          CompatibleRuntimes: ['python3.12'],
        },
      },
    ],
    layerVersions: options.layerVersions ?? [
      {
        Version: 2,
        Description: 'shared helpers',
        LayerVersionArn: LAYER_ARN,
        CompatibleRuntimes: ['python3.12'],
        CompatibleArchitectures: ['x86_64'],
        CreatedDate: '2026-12-03T09:00:00.000+0000',
        Content: { CodeSize: 20, CodeSha256: 'layer-hash', Location: 'http://127.0.0.1:4566/layer' },
      },
    ],
    layerPolicy: options.layerPolicy === undefined ? null : options.layerPolicy,
    url: options.url ?? null,
    policy: options.policy ?? null,
    resourcePolicy: options.resourcePolicy ?? null,
    provisioned: options.provisioned ?? {
      '$LATEST': {
        RequestedProvisionedConcurrentExecutions: 2,
        AvailableProvisionedConcurrentExecutions: 2,
        AllocatedProvisionedConcurrentExecutions: 2,
        Status: 'READY',
        LastModified: '2026-12-03T10:00:00.000+0000',
      },
    },
    eventInvoke: options.eventInvoke ?? {
      FunctionArn: `${ARN}:$LATEST`,
      MaximumRetryAttempts: 2,
      MaximumEventAgeInSeconds: 120,
      DestinationConfig: {
        OnSuccess: { Destination: `arn:aws:sqs:us-east-1:${ACCOUNT}:ok` },
        OnFailure: {},
      },
      LastModified: 1764600000,
    },
    eventInvokeList: options.eventInvokeList ?? [
      {
        FunctionArn: `${ARN}:$LATEST`,
        MaximumRetryAttempts: 2,
        MaximumEventAgeInSeconds: 120,
        LastModified: 1764600000,
      },
    ],
    durableExecutions: options.durableExecutions ?? [
      {
        DurableExecutionArn: `${ARN}:$LATEST/durable-execution/token/exec-1`,
        DurableExecutionName: 'exec-1',
        FunctionArn: ARN,
        Status: 'RUNNING',
        StartTimestamp: 1764600000,
      },
    ],
    durableDetail: {
      DurableExecutionArn: `${ARN}:$LATEST/durable-execution/token/exec-1`,
      DurableExecutionName: 'exec-1',
      FunctionArn: ARN,
      Status: 'RUNNING',
      StartTimestamp: 1764600000,
    },
    durableHistory: [
      {
        EventId: 1,
        EventType: 'ExecutionStarted',
        EventTimestamp: 1764600000,
      },
    ],
    durableOperations: [
      { Id: 'exec-1', Type: 'EXECUTION', Status: 'STARTED' },
    ],
    metrics: options.metrics ?? [],
    metricResults: options.metricResults ?? [],
    failConfig: Boolean(options.failConfig),
  }

  const configFor = () => state.functions[0]

  return (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const params = sent.params || {}
    if (sent.service === 'monitoring') {
      if (sent.operation === 'list-metrics') return answer({ Metrics: state.metrics })
      if (sent.operation === 'get-metric-data') {
        return answer({ MetricDataResults: state.metricResults })
      }
      return answer({})
    }
    switch (sent.operation) {
      case 'list-functions':
        return answer({ Functions: state.functions })
      case 'get-account-settings':
        return answer({
          AccountLimit: {
            ConcurrentExecutions: 1000,
            UnreservedConcurrentExecutions: 990,
            TotalCodeSize: 80530636800,
          },
          AccountUsage: { FunctionCount: state.functions.length, TotalCodeSize: 2048 },
        })
      case 'get-configuration':
        return state.failConfig ? refused('Function not found', 404) : answer(configFor())
      case 'get-function':
        return answer({
          Configuration: configFor(),
          Code: {
            RepositoryType: 'S3',
            Location: `http://127.0.0.1:4566/_ministack/lambda-code/111111111111/us-east-1/${configFor().FunctionName}?X-Amz-Signature=local`,
          },
        })
      case 'get-alias': {
        const found = state.aliases.find((entry) => entry.Name === params.Name)
        return found ? answer(found) : refused('Alias not found')
      }
      case 'get-event-source-mapping': {
        const found = state.triggers.find((entry) => entry.UUID === params.UUID)
        return found ? answer(found) : refused('Mapping not found')
      }
      case 'list-versions':
        return answer({ Versions: state.versions })
      case 'list-aliases':
        return answer({ Aliases: state.aliases })
      case 'list-event-source-mappings':
        return answer({ EventSourceMappings: state.triggers })
      case 'list-tags':
        return answer({ Tags: state.tags })
      case 'get-function-url':
        return state.url ? answer(state.url) : refused('No function URL')
      case 'list-function-urls':
        return answer({ FunctionUrlConfigs: state.url ? [state.url] : [] })
      case 'get-policy':
        return state.policy ? answer(state.policy) : refused('No policy')
      case 'get-resource-policy':
        return state.resourcePolicy ? answer(state.resourcePolicy) : refused('No resource policy')
      case 'get-concurrency':
        return answer(
          state.concurrency === null ? {} : { ReservedConcurrentExecutions: state.concurrency },
        )
      case 'get-code-signing-config':
        return answer({ FunctionName: configFor().FunctionName, CodeSigningConfigArn: state.codeSigning || '' })
      case 'get-recursion-config':
        return answer({ RecursiveLoop: state.recursion })
      case 'get-provisioned-concurrency': {
        const qualifier = params.Qualifier || '$LATEST'
        return state.provisioned[qualifier]
          ? answer(state.provisioned[qualifier])
          : refused('No provisioned concurrency')
      }
      case 'get-event-invoke-config':
        return state.eventInvoke ? answer(state.eventInvoke) : refused('No event invoke config')
      case 'list-event-invoke-configs':
        return answer({ FunctionEventInvokeConfigs: state.eventInvokeList })
      case 'invoke-function':
        return answer({ echo: JSON.parse(params.Payload || '{}').value })
      case 'invoke-with-response-stream':
        return answer('framed: InvokeComplete')
      case 'create-function': {
        const created = {
          ...FUNCTION,
          FunctionName: params.FunctionName,
          FunctionArn: `arn:aws:lambda:us-east-1:${ACCOUNT}:function:${params.FunctionName}`,
          Runtime: params.Runtime || 'python3.12',
          Handler: params.Handler || 'index.handler',
          Description: params.Description || '',
          MemorySize: Number(params.MemorySize || 128),
          Timeout: Number(params.Timeout || 3),
          PackageType: params.ImageUri ? 'Image' : 'Zip',
        }
        state.functions = [created]
        return answer(created)
      }
      case 'update-function-code':
        return answer({ ...configFor(), CodeSha256: 'hash-two' })
      case 'update-function-configuration': {
        const next = { ...configFor() }
        if (params.Description !== undefined) next.Description = params.Description
        if (params.MemorySize) next.MemorySize = Number(params.MemorySize)
        if (params.Timeout) next.Timeout = Number(params.Timeout)
        if (params.EphemeralStorageSize) next.EphemeralStorage = { Size: Number(params.EphemeralStorageSize) }
        if (params.Runtime) next.Runtime = params.Runtime
        if (params.Handler) next.Handler = params.Handler
        if (params.Environment !== undefined) {
          next.Environment = {
            Variables: Object.fromEntries(
              params.Environment.split(',').map((pair) => {
                const [key, ...rest] = pair.split('=')
                return [key.trim(), rest.join('=').trim()]
              }).filter(([key]) => key),
            ),
          }
        }
        if (params.Layers !== undefined) {
          next.Layers = params.Layers.split(',').map((value) => ({ Arn: value.trim(), CodeSize: 20 })).filter((item) => item.Arn)
        }
        if (params.SubnetIds !== undefined || params.SecurityGroupIds !== undefined) {
          next.VpcConfig = {
            VpcId: 'vpc-1',
            SubnetIds: (params.SubnetIds || '').split(',').map((value) => value.trim()).filter(Boolean),
            SecurityGroupIds: (params.SecurityGroupIds || '').split(',').map((value) => value.trim()).filter(Boolean),
          }
        }
        if (params.TracingMode) next.TracingConfig = { Mode: params.TracingMode }
        if (params.LogGroup || params.LogFormat) {
          next.LoggingConfig = {
            LogGroup: params.LogGroup || next.LoggingConfig.LogGroup,
            LogFormat: params.LogFormat || next.LoggingConfig.LogFormat,
          }
        }
        state.functions = [next]
        return answer(next)
      }
      case 'publish-version': {
        const version = String(Math.max(...state.versions.map((entry) => Number(entry.Version) || 0)) + 1)
        const created = {
          ...configFor(),
          Version: version,
          Description: params.Description || '',
          LastModified: '2026-12-04T09:00:00.000+0000',
        }
        state.versions = [...state.versions, created]
        return answer(created)
      }
      case 'create-alias': {
        const created = {
          Name: params.Name,
          FunctionVersion: params.FunctionVersion || '$LATEST',
          Description: params.Description || '',
        }
        state.aliases = [...state.aliases, created]
        return answer(created)
      }
      case 'update-alias':
        state.aliases = state.aliases.map((entry) =>
          entry.Name === params.Name
            ? { ...entry, FunctionVersion: params.FunctionVersion, Description: params.Description }
            : entry,
        )
        return answer(state.aliases.find((entry) => entry.Name === params.Name))
      case 'delete-alias':
        state.aliases = state.aliases.filter((entry) => entry.Name !== params.Name)
        return answer({})
      case 'create-event-source-mapping': {
        const created = {
          UUID: `esm-${state.triggers.length + 1}`,
          EventSourceArn: params.EventSourceArn,
          BatchSize: Number(params.BatchSize || 10),
          MaximumBatchingWindowInSeconds: Number(params.MaximumBatchingWindowInSeconds || 0),
          State: 'Enabled',
          LastModified: 1764600000,
        }
        state.triggers = [...state.triggers, created]
        return answer(created)
      }
      case 'update-event-source-mapping':
        state.triggers = state.triggers.map((entry) =>
          entry.UUID === params.UUID
            ? {
                ...entry,
                BatchSize: params.BatchSize ? Number(params.BatchSize) : entry.BatchSize,
                MaximumBatchingWindowInSeconds:
                  params.MaximumBatchingWindowInSeconds !== undefined
                    ? Number(params.MaximumBatchingWindowInSeconds)
                    : entry.MaximumBatchingWindowInSeconds,
                State: params.Enabled === true || params.Enabled === 'true' ? 'Enabled' : 'Disabled',
              }
            : entry,
        )
        return answer(state.triggers.find((entry) => entry.UUID === params.UUID))
      case 'delete-event-source-mapping':
        state.triggers = state.triggers.filter((entry) => entry.UUID !== params.UUID)
        return answer({})
      case 'tag-resource': {
        const [key, ...rest] = String(params.Tags || '').split('=')
        state.tags = { ...state.tags, [key]: rest.join('=') }
        return answer({})
      }
      case 'untag-resource':
        state.tags = Object.fromEntries(
          Object.entries(state.tags).filter(([key]) => key !== params.TagKeys),
        )
        return answer({})
      case 'create-function-url':
        state.url = {
          FunctionUrl: 'https://abc123.lambda-url.us-east-1.on.aws/',
          FunctionArn: ARN,
          AuthType: params.AuthType || 'NONE',
          InvokeMode: params.InvokeMode || 'BUFFERED',
          CreationTime: '2026-12-03T10:00:00.000+0000',
        }
        return answer(state.url)
      case 'update-function-url':
        state.url = {
          ...state.url,
          AuthType: params.AuthType || state.url.AuthType,
          InvokeMode: params.InvokeMode || state.url.InvokeMode,
        }
        return answer(state.url)
      case 'delete-function-url':
        state.url = null
        return answer({})
      case 'add-permission': {
        const policy = state.policy
          ? JSON.parse(state.policy.Policy)
          : { Version: '2012-10-17', Statement: [] }
        policy.Statement.push({
          Sid: params.StatementId,
          Effect: 'Allow',
          Principal: params.Principal === '*' ? '*' : { AWS: params.Principal },
          Action: params.Action,
          Resource: ARN,
        })
        state.policy = { Policy: JSON.stringify(policy) }
        return answer({ Statement: JSON.stringify(policy.Statement[policy.Statement.length - 1]) })
      }
      case 'remove-permission': {
        const policy = JSON.parse(state.policy.Policy)
        policy.Statement = policy.Statement.filter((entry) => entry.Sid !== params.StatementId)
        state.policy = policy.Statement.length ? { Policy: JSON.stringify(policy) } : null
        return answer({})
      }
      case 'put-resource-policy':
        state.resourcePolicy = { Policy: params.Policy, RevisionId: 'rev-2' }
        return answer(state.resourcePolicy)
      case 'delete-resource-policy':
        state.resourcePolicy = null
        return answer({})
      case 'put-concurrency':
        state.concurrency = Number(params.ReservedConcurrentExecutions)
        return answer({ ReservedConcurrentExecutions: state.concurrency })
      case 'delete-concurrency':
        state.concurrency = null
        return answer({})
      case 'put-provisioned-concurrency': {
        const qualifier = params.Qualifier || '$LATEST'
        state.provisioned = {
          ...state.provisioned,
          [qualifier]: {
            RequestedProvisionedConcurrentExecutions: Number(params.ProvisionedConcurrentExecutions),
            AvailableProvisionedConcurrentExecutions: Number(params.ProvisionedConcurrentExecutions),
            Status: 'READY',
            LastModified: '2026-12-04T10:00:00.000+0000',
          },
        }
        return answer(state.provisioned[qualifier])
      }
      case 'delete-provisioned-concurrency': {
        const qualifier = params.Qualifier || '$LATEST'
        state.provisioned = Object.fromEntries(
          Object.entries(state.provisioned).filter(([key]) => key !== qualifier),
        )
        return answer({})
      }
      case 'put-recursion-config':
        state.recursion = params.RecursiveLoop
        return answer({ RecursiveLoop: state.recursion })
      case 'put-code-signing-config':
        state.codeSigning = params.CodeSigningConfigArn
        return answer({
          FunctionName: configFor().FunctionName,
          CodeSigningConfigArn: state.codeSigning,
        })
      case 'delete-code-signing-config':
        state.codeSigning = ''
        return answer({})
      case 'put-event-invoke-config':
      case 'update-event-invoke-config': {
        const previous = state.eventInvoke || {}
        const next = { ...previous }
        if (params.MaximumRetryAttempts !== undefined && params.MaximumRetryAttempts !== '') {
          next.MaximumRetryAttempts = Number(params.MaximumRetryAttempts)
        }
        if (params.MaximumEventAgeInSeconds !== undefined && params.MaximumEventAgeInSeconds !== '') {
          next.MaximumEventAgeInSeconds = Number(params.MaximumEventAgeInSeconds)
        }
        if (params.OnSuccessDestination || params.OnFailureDestination) {
          next.DestinationConfig = {
            OnSuccess: params.OnSuccessDestination ? { Destination: params.OnSuccessDestination } : {},
            OnFailure: params.OnFailureDestination ? { Destination: params.OnFailureDestination } : {},
          }
        }
        next.FunctionArn = `${ARN}:$LATEST`
        next.LastModified = 1764600000
        state.eventInvoke = next
        state.eventInvokeList = [next]
        return answer(next)
      }
      case 'delete-event-invoke-config':
        state.eventInvoke = null
        state.eventInvokeList = []
        return answer({})
      case 'publish-layer-version': {
        const version = 3
        const detail = {
          Version: version,
          Description: params.Description || '',
          LayerVersionArn: `arn:aws:lambda:us-east-1:${ACCOUNT}:layer:${params.LayerName}:${version}`,
          CompatibleRuntimes: (params.CompatibleRuntimes || '').split(',').map((v) => v.trim()).filter(Boolean),
          CreatedDate: '2026-12-04T09:00:00.000+0000',
          Content: { CodeSize: 20, CodeSha256: 'layer-hash', Location: 'http://127.0.0.1:4566/layer' },
        }
        state.layerVersions = [detail, ...state.layerVersions]
        state.layers = [
          {
            LayerName: params.LayerName,
            LatestMatchingVersion: {
              Version: version,
              LayerVersionArn: detail.LayerVersionArn,
              CompatibleRuntimes: detail.CompatibleRuntimes,
            },
          },
          ...state.layers.filter((entry) => entry.LayerName !== params.LayerName),
        ]
        return answer(detail)
      }
      case 'list-layers':
        return answer({ Layers: state.layers })
      case 'list-layer-versions':
        return answer({ LayerVersions: state.layerVersions })
      case 'get-layer-version': {
        const found = state.layerVersions.find((entry) => String(entry.Version) === String(params.VersionNumber))
        return found ? answer(found) : refused('Layer version not found')
      }
      case 'get-layer-version-by-arn': {
        const found = state.layerVersions.find(
          (entry) =>
            entry.LayerVersionArn === params.Arn ||
            `arn:aws:lambda:us-east-1:${ACCOUNT}:layer:shared-lib:${entry.Version}` === params.Arn,
        )
        return found ? answer(found) : refused('Layer version not found')
      }
      case 'get-layer-version-policy':
        return state.layerPolicy
          ? answer({ Policy: JSON.stringify(state.layerPolicy), RevisionId: 'layer-rev-1' })
          : refused('No policy')
      case 'add-layer-version-permission': {
        const statement = {
          Sid: params.StatementId,
          Effect: 'Allow',
          Principal: params.Principal === '*' ? '*' : { AWS: params.Principal },
          Action: params.Action || 'lambda:GetLayerVersion',
          Resource: LAYER_ARN,
        }
        state.layerPolicy = state.layerPolicy || { Version: '2012-10-17', Statement: [] }
        state.layerPolicy.Statement = [...state.layerPolicy.Statement, statement]
        return answer({ Statement: JSON.stringify(statement), RevisionId: 'layer-rev-2' })
      }
      case 'remove-layer-version-permission':
        state.layerPolicy.Statement = state.layerPolicy.Statement.filter(
          (entry) => entry.Sid !== params.StatementId,
        )
        return answer({})
      case 'delete-layer-version':
        state.layerVersions = state.layerVersions.filter(
          (entry) => String(entry.Version) !== String(params.VersionNumber),
        )
        return answer({})
      case 'list-durable-executions':
        return answer({ DurableExecutions: state.durableExecutions })
      case 'get-durable-execution':
        return answer(state.durableDetail)
      case 'get-durable-execution-history':
        return answer({ Events: state.durableHistory })
      case 'get-durable-execution-state':
        return answer({ Operations: state.durableOperations })
      case 'checkpoint-durable-execution':
        return answer({ CheckpointToken: 'token-2', NewExecutionState: { Operations: [] } })
      case 'stop-durable-execution':
        state.durableDetail = { ...state.durableDetail, Status: 'STOPPED' }
        state.durableExecutions = state.durableExecutions.map((entry) => ({ ...entry, Status: 'STOPPED' }))
        return answer({ StopTimestamp: 1764600100 })
      case 'send-durable-callback-success':
      case 'send-durable-callback-failure':
      case 'send-durable-callback-heartbeat':
        return answer({})
      case 'delete-function':
        if (params.Qualifier) {
          state.versions = state.versions.filter((entry) => entry.Version !== params.Qualifier)
        } else {
          state.functions = []
        }
        return answer({})
      default:
        return answer({})
    }
  }
}

const install = (posts, options) =>
  installFetch({
    '/api/exec': lambda(posts, options),
  })

const openFunction = (posts, options, route = '/lambda/functions/metrics-writer?region=us-east-1') => {
  install(posts, options)
  renderAt(<App />, [route])
}

const dialogWith = (name) =>
  screen
    .getAllByRole('dialog')
    .find((dialog) => within(dialog).queryByRole('button', { name }))

describe('the Lambda dashboard', () => {
  it('lists functions, reads account settings and opens Create function', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/lambda/home?region=us-east-1'])

    const row = await screen.findByRole('button', { name: 'metrics-writer' })
    expect(screen.getByText('Writes the metrics')).toBeTruthy()
    expect(screen.getByText('python3.12')).toBeTruthy()
    expect(screen.getByText('Resources for us-east-1')).toBeTruthy()
    expect(await screen.findByText('990')).toBeTruthy()
    expect(posts.some((post) => post.operation === 'get-account-settings')).toBe(true)

    fireEvent.click(row)
    await screen.findByText('Code properties')
  })

  it('copies the function ARN from the list and the function page', async () => {
    const copied = []
    install([])
    renderAt(<App />, ['/lambda/home?region=us-east-1'])
    await screen.findByRole('button', { name: 'metrics-writer' })
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (value) => (copied.push(value), Promise.resolve()) },
    })

    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Copy ARN' }))
    await waitFor(() => expect(copied).toContain(ARN))
    expect(await screen.findByText('Function ARN copied.')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'metrics-writer' }))
    await screen.findByText('Code properties')
    await user.click(screen.getByRole('button', { name: 'Copy ARN' }))
    await waitFor(() => expect(copied.length).toBeGreaterThanOrEqual(2))
  })

  it('deletes the selected function from the list after its name is typed', async () => {
    const posts = []
    install(posts)
    renderAt(<App />, ['/lambda/home?region=us-east-1'])
    await screen.findByRole('button', { name: 'metrics-writer' })
    const user = userEvent.setup()

    fireEvent.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete function' }))

    const dialog = await screen.findByRole('dialog', { name: 'Delete metrics-writer?' })
    await user.type(within(dialog).getByRole('textbox'), 'metrics-writer')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-function')).toBe(true),
    )
    expect(posts.find((post) => post.operation === 'delete-function').params).toEqual({
      FunctionName: 'metrics-writer',
    })
    expect(await screen.findByText('Function metrics-writer deleted.')).toBeTruthy()
  })
})

describe('Create function', () => {
  it('creates a function from a zip package and opens it', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/lambda/create?region=us-east-1'])

    await user.type(await screen.findByRole('textbox', { name: 'Function name' }), 'new-function')
    uploadFile(new File(['zip-bytes'], 'code.zip', { type: 'application/zip' }))
    await user.click(screen.getByRole('button', { name: 'Create function' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-function')).toBe(true),
    )
    const sent = posts.find((post) => post.operation === 'create-function')
    expect(sent.params.FunctionName).toBe('new-function')
    expect(sent.params.Runtime).toBe('python3.12')
    expect(sent.params.Handler).toBe('index.handler')
    expect(atob(sent.params.ZipFile)).toBe('zip-bytes')
    expect(await screen.findByText('Function new-function created.')).toBeTruthy()
  })

  it('creates a container image function with an image URI', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/lambda/create?region=us-east-1'])

    await user.type(await screen.findByRole('textbox', { name: 'Function name' }), 'image-function')
    await user.click(screen.getByRole('radio', { name: 'Container image' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Container image URI' }),
      '123456789012.dkr.ecr.us-east-1.amazonaws.com/repo:latest',
    )
    await user.click(screen.getByRole('button', { name: 'Create function' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-function')).toBe(true),
    )
    const sent = posts.find((post) => post.operation === 'create-function')
    expect(sent.params.ImageUri).toBe('123456789012.dkr.ecr.us-east-1.amazonaws.com/repo:latest')
  })
})

describe('a Lambda function page', () => {
  it('shows the overview and Code tab, with code, runtime settings and layers', async () => {
    const posts = []
    openFunction(posts)
    expect(await screen.findByRole('heading', { name: 'metrics-writer' })).toBeTruthy()
    expect(await screen.findByText('Code properties')).toBeTruthy()
    expect(screen.getByText('Runtime settings')).toBeTruthy()
    expect(screen.getAllByText('python3.12').length).toBeGreaterThan(0)
    expect(screen.getAllByText('index.handler').length).toBeGreaterThan(0)
    expect(screen.getByText('/_ministack/lambda-code/111111111111/us-east-1/metrics-writer')).toBeTruthy()
    expect(screen.getAllByText('Function overview').length).toBeGreaterThan(0)
    expect(screen.getByText(LAYER_ARN)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'get-account-settings')).toBe(false)
  })

  it('updates code, runtime settings and layers from the Code tab', async () => {
    const posts = []
    openFunction(posts)
    const user = userEvent.setup()
    await screen.findByText('Code properties')

    await user.click(screen.getByRole('button', { name: 'Update code' }))
    const codeDialog = await screen.findByRole('dialog', { name: 'Update function code' })
    uploadFile(new File(['new-zip'], 'code.zip', { type: 'application/zip' }))
    await user.click(within(codeDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-function-code')).toBe(true),
    )
    expect(atob(posts.find((post) => post.operation === 'update-function-code').params.ZipFile)).toBe('new-zip')

    await user.click(screen.getByRole('button', { name: 'Edit runtime settings' }))
    const runtimeDialog = await screen.findByRole('dialog', { name: 'Edit runtime settings' })
    const handler = within(runtimeDialog).getByRole('textbox', { name: 'Handler' })
    await user.clear(handler)
    await user.type(handler, 'app.handler')
    await user.click(within(runtimeDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-function-configuration')).toBe(true),
    )
    expect(
      posts.filter((post) => post.operation === 'update-function-configuration').at(-1).params.Handler,
    ).toBe('app.handler')

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const layersDialog = await screen.findByRole('dialog', { name: 'Edit layers' })
    const layerInput = within(layersDialog).getByRole('textbox', { name: 'Layer ARNs' })
    await user.clear(layerInput)
    await user.type(layerInput, LAYER_ARN)
    await user.click(within(layersDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts.filter((post) => post.operation === 'update-function-configuration').some((post) => post.params.Layers),
      ).toBe(true),
    )
  })

  it('invokes synchronously, asynchronously and with a response stream, and saves events', async () => {
    const posts = []
    openFunction(posts, null, '/lambda/functions/metrics-writer?region=us-east-1&tab=test')
    const user = userEvent.setup()

    await screen.findByText('Test event')
    await user.click(screen.getByRole('button', { name: 'Test' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'invoke-function')).toBe(true),
    )
    expect(await screen.findByText(/"echo":"from the console"/)).toBeTruthy()

    await user.click(screen.getByRole('radio', { name: 'Asynchronous' }))
    await user.click(screen.getByRole('button', { name: 'Test' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) => post.operation === 'invoke-function' && post.params.InvocationType === 'Event',
        ),
      ).toBe(true),
    )

    await user.click(screen.getByRole('radio', { name: 'Response stream' }))
    await user.click(screen.getByRole('button', { name: 'Test' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'invoke-with-response-stream')).toBe(true),
    )
    expect(await screen.findByText('framed: InvokeComplete')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('MyEventName')).toBeTruthy()
    const textarea = screen.getByRole('textbox', { name: 'Event JSON' })
    fireEvent.change(textarea, { target: { value: '{"value": "changed"}' } })
    await user.click(screen.getByRole('button', { name: 'Load' }))
    expect(screen.getByRole('textbox', { name: 'Event JSON' }).value).toContain('from the console')
  })

  it('keeps the function name, aliases, versions and tags from the other tabs', async () => {
    const posts = []
    openFunction(posts)
    const user = userEvent.setup()
    await screen.findByText('Code properties')

    await user.click(screen.getByRole('tab', { name: 'Aliases' }))
    expect(await screen.findByText('production')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create alias' }))
    const createDialog = await screen.findByRole('dialog', { name: 'Create an alias' })
    await user.type(within(createDialog).getByRole('textbox', { name: 'Alias name' }), 'live')
    await user.click(within(createDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-alias')).toBe(true))

    const row = screen.getByText('prod').closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Edit' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-alias')).toBe(true),
    )
    const editDialog = await screen.findByRole('dialog', { name: 'Edit alias prod' })
    const description = within(editDialog).getByRole('textbox', { name: 'Description' })
    await user.clear(description)
    await user.type(description, 'production moved')
    await user.click(within(editDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-alias')).toBe(true),
    )

    await user.click(screen.getByRole('tab', { name: 'Versions' }))
    await screen.findByText('first')
    await user.click(screen.getByRole('button', { name: 'Publish new version' }))
    const versionDialog = await screen.findByRole('dialog', { name: 'Publish a version' })
    await user.type(within(versionDialog).getByRole('textbox', { name: 'Description' }), 'second')
    await user.click(within(versionDialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'publish-version')).toBe(true),
    )
    expect(await screen.findByText('second')).toBeTruthy()

    const versionRow = screen.getByText('second').closest('tr')
    await user.click(within(versionRow).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) => post.operation === 'delete-function' && post.params.Qualifier === '2',
        ),
      ).toBe(true),
    )
  })

  it('deletes the function from its own page after typing its name', async () => {
    const posts = []
    openFunction(posts)
    const user = userEvent.setup()
    await screen.findByText('Code properties')

    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete function' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete metrics-writer?' })
    await user.type(within(dialog).getByRole('textbox'), 'metrics-writer')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-function')).toBe(true),
    )
    expect(await screen.findByText('Function metrics-writer deleted.')).toBeTruthy()
  })

  it('reports a function it cannot read', async () => {
    openFunction([], { failConfig: true })
    expect(await screen.findByText('Could not read this function')).toBeTruthy()
  })
})

describe('the Monitor tab', () => {
  it('reads CloudWatch metrics with empty data and keeps the durable execution controls', async () => {
    const posts = []
    openFunction(posts, {}, '/lambda/functions/metrics-writer?region=us-east-1&tab=monitor')
    const user = userEvent.setup()

    expect(await screen.findByText('CloudWatch metrics')).toBeTruthy()
    expect((await screen.findAllByText('No data available. Try adjusting the dashboard time range.')).length).toBeGreaterThan(0)
    await waitFor(() => {
      expect(
        posts.some((post) => post.service === 'monitoring' && post.operation === 'list-metrics'),
      ).toBe(true)
      expect(
        posts.some((post) => post.service === 'monitoring' && post.operation === 'get-metric-data'),
      ).toBe(true)
    })
    expect((await screen.findAllByText(/exec-1/)).length).toBeGreaterThan(0)
    expect(screen.getByText(/No services/)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'View' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-durable-execution')).toBe(true),
    )
    expect(posts.some((post) => post.operation === 'get-durable-execution-history')).toBe(true)
    expect(await screen.findByText('ExecutionStarted')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Execution state' }))
    const stateDialog = await screen.findByRole('dialog', { name: 'Read durable execution state' })
    await user.type(within(stateDialog).getByRole('textbox', { name: 'Checkpoint token' }), 'token-1')
    await user.click(within(stateDialog).getByRole('button', { name: 'Read state' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-durable-execution-state')).toBe(true),
    )
    expect(await screen.findByText('EXECUTION')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Checkpoint' }))
    const checkpointDialog = await screen.findByRole('dialog', { name: 'Checkpoint durable execution' })
    await user.type(
      within(checkpointDialog).getByRole('textbox', { name: 'Checkpoint token' }),
      'token-1',
    )
    const updates = within(checkpointDialog).getByRole('textbox', {
      name: 'Operation updates (JSON array)',
    })
    fireEvent.change(updates, { target: { value: '[{"Id":"step","Type":"STEP","Action":"START"}]' } })
    await user.click(within(checkpointDialog).getByRole('button', { name: 'Checkpoint' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'checkpoint-durable-execution')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Send callback' }))
    const callbackDialog = await screen.findByRole('dialog', {
      name: 'Send durable execution callback',
    })
    await user.type(within(callbackDialog).getByRole('textbox', { name: 'Callback ID' }), 'cb-1')
    await user.click(within(callbackDialog).getByRole('button', { name: 'Send callback' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'send-durable-callback-success')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Send callback' }))
    const failureDialog = await screen.findByRole('dialog', {
      name: 'Send durable execution callback',
    })
    await user.type(within(failureDialog).getByRole('textbox', { name: 'Callback ID' }), 'cb-2')
    await user.click(within(failureDialog).getByRole('button', { name: /success/ }))
    await user.click(await screen.findByRole('option', { name: 'failure' }))
    await user.type(
      within(failureDialog).getByRole('textbox', { name: 'Error type' }),
      'OpsFailed',
    )
    await user.click(within(failureDialog).getByRole('button', { name: 'Send callback' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'send-durable-callback-failure')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Send callback' }))
    const heartbeatDialog = await screen.findByRole('dialog', {
      name: 'Send durable execution callback',
    })
    await user.type(within(heartbeatDialog).getByRole('textbox', { name: 'Callback ID' }), 'cb-3')
    await user.click(within(heartbeatDialog).getByRole('button', { name: /success/ }))
    await user.click(await screen.findByRole('option', { name: 'heartbeat' }))
    await user.click(within(heartbeatDialog).getByRole('button', { name: 'Send callback' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'send-durable-callback-heartbeat')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Stop' }))
    const stopDialog = await screen.findByRole('dialog', { name: 'Stop durable execution' })
    await user.type(within(stopDialog).getByRole('textbox', { name: 'Error type' }), 'OpsStopped')
    await user.click(within(stopDialog).getByRole('button', { name: 'Stop' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'stop-durable-execution')).toBe(true),
    )
  })

  it('shows the latest CloudWatch data point when the monitoring service answers', async () => {
    openFunction(
      [],
      {
        metrics: [{ Namespace: 'AWS/Lambda', MetricName: 'Invocations' }],
        metricResults: [{ Id: 'invocations', Values: [7] }],
      },
      '/lambda/functions/metrics-writer?region=us-east-1&tab=monitor',
    )
    expect(await screen.findByText('7')).toBeTruthy()
    expect(await screen.findByText(/AWS\/Lambda metric/)).toBeTruthy()
  })
})

describe('the Configuration tab', () => {
  it('edits general configuration, environment, VPC, monitoring and tags', async () => {
    const posts = []
    openFunction(posts, {}, '/lambda/functions/metrics-writer?region=us-east-1&tab=configuration')
    const user = userEvent.setup()

    expect((await screen.findAllByText('General configuration')).length).toBeGreaterThan(0)
    const section = await screen.findByRole('navigation', { name: 'Configuration sections' })

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const general = await screen.findByRole('dialog', { name: 'Edit general configuration' })
    const description = within(general).getByRole('textbox', { name: 'Description' })
    await user.clear(description)
    await user.type(description, 'Updated description')
    await user.click(within(general).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-function-configuration')).toBe(true),
    )
    expect(
      posts.filter((post) => post.operation === 'update-function-configuration').at(-1).params
        .Description,
    ).toBe('Updated description')

    await user.click(within(section).getByRole('button', { name: 'Environment variables' }))
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const envDialog = await screen.findByRole('dialog', { name: 'Edit environment variables' })
    const envInput = within(envDialog).getByRole('textbox', { name: 'Environment variables' })
    fireEvent.change(envInput, { target: { value: 'TEAM=platform, STAGE=dev' } })
    await user.click(within(envDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts
          .filter((post) => post.operation === 'update-function-configuration')
          .some((post) => post.params.Environment === 'TEAM=platform, STAGE=dev'),
      ).toBe(true),
    )

    await user.click(within(section).getByRole('button', { name: 'VPC' }))
    expect(screen.getByText("No VPC configuration. This function isn't connected to a VPC.")).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const vpcDialog = await screen.findByRole('dialog', { name: 'Edit VPC' })
    await pick(user, vpcDialog, 'Choose a VPC', /vpc-0123456789abcdef0/)
    await pickMany(user, vpcDialog, 'Choose subnets', [
      /subnet-0123456789abcdef0/,
      /subnet-0123456789abcdef1/,
    ])
    await pickMany(user, vpcDialog, 'Choose security groups', [/sg-0123456789abcdef0/])
    await user.click(within(vpcDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts
          .filter((post) => post.operation === 'update-function-configuration')
          .some(
            (post) =>
              post.params.SubnetIds ===
              'subnet-0123456789abcdef0, subnet-0123456789abcdef1',
          ),
      ).toBe(true),
    )

    await user.click(within(section).getByRole('button', { name: 'Monitoring and operations tools' }))
    expect(screen.getByText('Logging configuration')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const monitoringDialog = await screen.findByRole('dialog', {
      name: 'Edit monitoring and operations tools',
    })
    const tracing = within(monitoringDialog).getByRole('textbox', { name: 'Tracing mode' })
    await user.clear(tracing)
    await user.type(tracing, 'Active')
    await user.click(within(monitoringDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts
          .filter((post) => post.operation === 'update-function-configuration')
          .some((post) => post.params.TracingMode === 'Active'),
      ).toBe(true),
    )

    await user.click(within(section).getByRole('button', { name: 'Tags' }))
    expect(screen.getByText('team')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    const tagDialog = await screen.findByRole('dialog', { name: 'Add a tag' })
    await user.type(within(tagDialog).getByRole('textbox', { name: 'Tag key 1' }), 'stage')
    await user.type(within(tagDialog).getByRole('textbox', { name: 'Tag value 1' }), 'prod')
    await user.click(within(tagDialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'tag-resource')).toBe(true))
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0])
    await waitFor(() => expect(posts.some((post) => post.operation === 'untag-resource')).toBe(true))

    await user.click(within(section).getByRole('button', { name: 'RDS databases' }))
    expect(screen.getByText(/No connected databases/)).toBeTruthy()
    await user.click(within(section).getByRole('button', { name: 'File systems' }))
    expect(screen.getByText(/No file systems/)).toBeTruthy()
    await user.click(within(section).getByRole('button', { name: 'State machines' }))
    expect(screen.getByText(/No state machines/)).toBeTruthy()
  })

  it('edits concurrency, provisioned concurrency, recursion and code signing', async () => {
    const posts = []
    openFunction(posts, {}, '/lambda/functions/metrics-writer?region=us-east-1&tab=configuration')
    const user = userEvent.setup()
    const section = await screen.findByRole('navigation', { name: 'Configuration sections' })

    await user.click(within(section).getByRole('button', { name: 'Concurrency and recursion detection' }))
    expect(screen.getAllByText('4 executions').length).toBeGreaterThan(0)
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[0])
    const concurrencyDialog = await screen.findByRole('dialog', { name: 'Reserve concurrency' })
    const reserved = within(concurrencyDialog).getByLabelText('Reserved concurrent executions')
    await user.clear(reserved)
    await user.type(reserved, '7')
    await user.click(within(concurrencyDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-concurrency')).toBe(true),
    )
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0])
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-concurrency')).toBe(true),
    )

    expect(screen.getByText('READY')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add configuration' }))
    const provisionedDialog = await screen.findByRole('dialog', {
      name: 'Add provisioned concurrency configuration',
    })
    const count = within(provisionedDialog).getByLabelText('Provisioned concurrency')
    await user.clear(count)
    await user.type(count, '3')
    await user.click(within(provisionedDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-provisioned-concurrency')).toBe(true),
    )
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-provisioned-concurrency')).toBe(true),
    )

    await user.click(screen.getAllByRole('button', { name: 'Edit' })[1])
    const recursionDialog = await screen.findByRole('dialog', {
      name: 'Edit recursive loop detection',
    })
    await user.click(within(recursionDialog).getByRole('radio', { name: 'Allow recursive loops' }))
    await user.click(within(recursionDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-recursion-config')).toBe(true),
    )

    await user.click(within(section).getByRole('button', { name: 'Code signing' }))
    expect(screen.getByText(/code-signing-config:csc-1/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const signingDialog = await screen.findByRole('dialog', {
      name: 'Edit code signing configuration',
    })
    const signingInput = within(signingDialog).getByRole('textbox', {
      name: 'Code signing configuration ARN',
    })
    await user.clear(signingInput)
    await user.type(signingInput, `arn:aws:lambda:us-east-1:${ACCOUNT}:code-signing-config:csc-2`)
    await user.click(within(signingDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-code-signing-config')).toBe(true),
    )
    await user.click(screen.getByRole('button', { name: 'Detach' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-code-signing-config')).toBe(true),
    )
  })

  it('manages triggers, permissions and resource policy', async () => {
    const posts = []
    const policy = {
      Policy: JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Sid: 'apigw-invoke',
            Effect: 'Allow',
            Principal: { Service: 'apigateway.amazonaws.com' },
            Action: 'lambda:InvokeFunction',
            Resource: ARN,
            Condition: { ArnLike: { 'AWS:SourceArn': 'arn:aws:execute-api:us-east-1::2c8e3100/*' } },
          },
        ],
      }),
    }
    const resourcePolicy = {
      Policy: JSON.stringify({ Version: '2012-10-17', Statement: [] }),
      RevisionId: 'rev-1',
    }
    openFunction(
      posts,
      { policy, resourcePolicy },
      '/lambda/functions/metrics-writer?region=us-east-1&tab=configuration',
    )
    const user = userEvent.setup()
    const section = await screen.findByRole('navigation', { name: 'Configuration sections' })

    await user.click(within(section).getByRole('button', { name: 'Triggers' }))
    expect(screen.getByText(`arn:aws:sqs:us-east-1:${ACCOUNT}:events`)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add trigger' }))
    const createTrigger = await screen.findByRole('dialog', { name: 'Add a trigger' })
    await user.type(
      within(createTrigger).getByRole('textbox', { name: 'Event source ARN' }),
      `arn:aws:sqs:us-east-1:${ACCOUNT}:more`,
    )
    await user.click(within(createTrigger).getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-event-source-mapping')).toBe(true),
    )
    const triggerRow = screen.getByText(`arn:aws:sqs:us-east-1:${ACCOUNT}:events`).closest('tr')
    await user.click(within(triggerRow).getByRole('button', { name: 'Details' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-event-source-mapping')).toBe(true),
    )
    const detailDialog = await screen.findByRole('dialog', { name: 'Trigger esm-1' })
    await user.click(within(detailDialog).getByRole('button', { name: 'Close' }))
    await user.click(within(triggerRow).getByRole('button', { name: 'Edit' }))
    const editTrigger = await screen.findByRole('dialog', { name: 'Edit trigger esm-1' })
    const batch = within(editTrigger).getByLabelText('Batch size')
    await user.clear(batch)
    await user.type(batch, '5')
    await user.click(within(editTrigger).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-event-source-mapping')).toBe(true),
    )
    const updatedRow = screen.getByText(`arn:aws:sqs:us-east-1:${ACCOUNT}:events`).closest('tr')
    await user.click(within(updatedRow).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-event-source-mapping')).toBe(true),
    )

    await user.click(within(section).getByRole('button', { name: 'Permissions' }))
    expect(screen.getByText('apigw-invoke')).toBeTruthy()
    expect(screen.getByText('Service: apigateway.amazonaws.com')).toBeTruthy()
    expect(screen.getByText('ArnLike AWS:SourceArn: arn:aws:execute-api:us-east-1::2c8e3100/*')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add permission' }))
    const permissionDialog = await screen.findByRole('dialog', { name: 'Add a permission' })
    await user.type(within(permissionDialog).getByRole('textbox', { name: 'Statement ID' }), 'console')
    await user.click(within(permissionDialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'add-permission')).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Remove statement' }))
    const removePermission = await screen.findByRole('dialog', { name: 'Remove a permission' })
    await user.type(within(removePermission).getByRole('textbox', { name: 'Statement ID' }), 'console')
    await user.click(within(removePermission).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'remove-permission')).toBe(true),
    )
    await user.click(screen.getByRole('button', { name: 'Edit policy' }))
    const resourcePolicyDialog = await screen.findByRole('dialog', { name: 'Edit resource policy' })
    const policyInput = within(resourcePolicyDialog).getByRole('textbox', { name: 'Policy document' })
    fireEvent.change(policyInput, {
      target: {
        value: JSON.stringify({
          Version: '2012-10-17',
          Statement: [{ Effect: 'Allow', Principal: '*', Action: 'lambda:InvokeFunction', Resource: ARN }],
        }),
      },
    })
    await user.click(within(resourcePolicyDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-resource-policy')).toBe(true),
    )
    await user.click(screen.getByRole('button', { name: 'Delete policy' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-resource-policy')).toBe(true),
    )
  })

  it('manages destinations, function URL and asynchronous invocation', async () => {
    const posts = []
    openFunction(posts, {}, '/lambda/functions/metrics-writer?region=us-east-1&tab=configuration')
    const user = userEvent.setup()
    const section = await screen.findByRole('navigation', { name: 'Configuration sections' })

    await user.click(within(section).getByRole('button', { name: 'Destinations' }))
    expect(screen.getByText(`arn:aws:sqs:us-east-1:${ACCOUNT}:ok`)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add destination' }))
    const destinationDialog = await screen.findByRole('dialog', {
      name: 'Asynchronous invocation configuration',
    })
    const retries = within(destinationDialog).getByLabelText('Maximum retry attempts')
    await user.clear(retries)
    await user.type(retries, '3')
    await user.click(within(destinationDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-event-invoke-config')).toBe(true),
    )

    await user.click(within(section).getByRole('button', { name: 'Function URL' }))
    await user.click(screen.getByRole('button', { name: 'Create function URL' }))
    const urlDialog = await screen.findByRole('dialog', { name: 'Create a function URL' })
    await user.click(within(urlDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-function-url')).toBe(true),
    )
    expect(
      (await screen.findAllByText('https://ministack.example.com/_emuplane/lambda-url/abc123/')).length,
    ).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('button', { name: 'Copy function URL' }).length,
    ).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const editUrlDialog = await screen.findByRole('dialog', { name: 'Edit the function URL' })
    const invokeMode = within(editUrlDialog).getByRole('textbox', { name: 'Invoke mode' })
    await user.clear(invokeMode)
    await user.type(invokeMode, 'RESPONSE_STREAM')
    await user.click(within(editUrlDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-function-url')).toBe(true),
    )
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-function-url')).toBe(true),
    )

    await user.click(within(section).getByRole('button', { name: 'Asynchronous invocation' }))
    expect((await screen.findAllByText('Asynchronous invocation')).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const asyncDialog = await screen.findByRole('dialog', {
      name: 'Asynchronous invocation configuration',
    })
    const retryAttempts = within(asyncDialog).getByLabelText('Maximum retry attempts')
    await user.clear(retryAttempts)
    await user.type(retryAttempts, '1')
    await user.click(within(asyncDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'update-event-invoke-config')).toBe(true),
    )
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-event-invoke-config')).toBe(true),
    )
  })

  it('auto-populates trigger and destination ARNs from account resources', async () => {
    const posts = []
    openFunction(posts, {}, '/lambda/functions/metrics-writer?region=us-east-1&tab=configuration')
    const user = userEvent.setup()
    const section = await screen.findByRole('navigation', { name: 'Configuration sections' })

    await user.click(within(section).getByRole('button', { name: 'Triggers' }))
    expect(document.querySelector('.config-layout .table-scroll')).toBeTruthy()
    expect(document.querySelector('.table-actions')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add trigger' }))
    const triggerDialog = await screen.findByRole('dialog', { name: 'Add a trigger' })
    await pick(user, triggerDialog, 'Choose an SQS queue or Kinesis stream', /ops-queue/)
    expect(
      within(triggerDialog).getByRole('textbox', { name: 'Event source ARN' }).value,
    ).toBe('arn:aws:sqs:us-east-1:111111111111:ops-queue')
    await user.click(within(triggerDialog).getByRole('button', { name: 'Cancel' }))

    await user.click(within(section).getByRole('button', { name: 'Destinations' }))
    await user.click(screen.getByRole('button', { name: 'Add destination' }))
    const destinationDialog = await screen.findByRole('dialog', {
      name: 'Asynchronous invocation configuration',
    })
    const successTrigger = within(destinationDialog).getByRole('button', {
      name: /On success destination ARN from account resources/,
    })
    await user.click(successTrigger)
    await user.click(await screen.findByRole('option', { name: /ops-bus/ }))
    expect(
      within(destinationDialog).getByRole('textbox', { name: 'On success destination ARN' }).value,
    ).toBe('arn:aws:events:us-east-1:111111111111:event-bus/ops-bus')
    await user.click(within(destinationDialog).getByRole('button', { name: 'Cancel' }))
  })
})

describe('Lambda layers', () => {
  it('lists layers, publishes a version and looks one up by ARN', async () => {
    const posts = []
    install(posts)
    const user = userEvent.setup()
    renderAt(<App />, ['/lambda/layers?region=us-east-1'])

    expect(await screen.findByText('shared-lib')).toBeTruthy()
    await user.type(
      screen.getByRole('textbox', { name: 'Layer version ARN' }),
      LAYER_ARN,
    )
    await user.click(screen.getByRole('button', { name: 'Find layer version' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-layer-version-by-arn')).toBe(true),
    )
    expect(await screen.findByText('Open layer version 2')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Publish layer version' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish a layer version' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Layer name' }), 'shared-lib')
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Compatible runtimes' }),
      'python3.12',
    )
    const file = new File(['zip-bytes'], 'layer.zip', { type: 'application/zip' })
    uploadFile(file)
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'publish-layer-version')).toBe(true),
    )
    expect(atob(posts.find((post) => post.operation === 'publish-layer-version').params.ZipFile)).toBe(
      'zip-bytes',
    )
  })

  it('opens a layer, reads its version and manages its permissions', async () => {
    const posts = []
    const layerPolicy = {
      Version: '2012-10-17',
      Statement: [
        {
          Sid: 'public',
          Effect: 'Allow',
          Principal: '*',
          Action: 'lambda:GetLayerVersion',
          Resource: LAYER_ARN,
        },
      ],
    }
    install(posts, { layerPolicy })
    const user = userEvent.setup()
    renderAt(<App />, ['/lambda/layers/shared-lib?region=us-east-1'])

    expect(await screen.findByText('Layer version 2')).toBeTruthy()
    expect(screen.getAllByText('shared helpers').length).toBeGreaterThan(0)
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-layer-version')).toBe(true),
    )
    expect(posts.some((post) => post.operation === 'get-layer-version-policy')).toBe(true)
    expect(await screen.findByText('public')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Add permission' }))
    const permissionDialog = await screen.findByRole('dialog', { name: 'Add a layer permission' })
    await user.type(within(permissionDialog).getByRole('textbox', { name: 'Statement ID' }), 'org')
    await user.click(within(permissionDialog).getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'add-layer-version-permission')).toBe(true),
    )
    const row = screen.getByText('public').closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Remove' }))
    const removeDialog = await screen.findByRole('dialog', { name: 'Remove permission public?' })
    await user.click(within(removeDialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'remove-layer-version-permission')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Delete version' }))
    const deleteDialog = await screen.findByRole('dialog', { name: 'Delete layer version 2?' })
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-layer-version')).toBe(true),
    )
  })
})
