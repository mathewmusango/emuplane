// The API Gateway pages: the API list, one API's routes, integrations, CORS, stages and deployments,
// and the v1 REST API resources, methods, integrations, stages and deployments.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const METRICS_API = {
  apiId: '53apeemw4c',
  name: 'my-portfolio-prod-metrics-api',
  protocolType: 'HTTP',
  apiEndpoint: 'https://53apeemw4c.execute-api.us-east-1.amazonaws.com',
  createdDate: '2026-08-27T00:00:00Z',
  description: 'metrics stack HTTP API',
  corsConfiguration: {
    allowOrigins: ['https://mathewmusango.github.io'],
    allowMethods: ['POST', 'OPTIONS', 'GET'],
    allowHeaders: ['content-type', 'x-metrics-type'],
    maxAge: 3600,
  },
}
const REST_API = {
  id: 'restapi1',
  name: 'legacy-orders',
  description: 'REST API',
  createdDate: 1764000000,
  rootResourceId: 'root1',
}

const answer = (body) => ({
  ok: true,
  status: 200,
  body: JSON.stringify(body),
  cli: '',
})

const refused = (type, message) => ({
  ok: false,
  status: 404,
  body: JSON.stringify({ __type: type, message }),
  error: message,
})

const unique = (prefix, items) => `${prefix}-${items.length + 1}`

const initialState = () => ({
  v2Apis: [{ ...METRICS_API }],
  v1Apis: [{ ...REST_API }],
  integrations: [
    {
      integrationId: 'int1',
      integrationType: 'AWS_PROXY',
      integrationUri: `arn:aws:lambda:us-east-1:${ACCOUNT}:function:metrics-writer`,
      integrationMethod: 'POST',
      payloadFormatVersion: '2.0',
      timeoutInMillis: 30000,
      description: 'metrics writer',
    },
    {
      integrationId: 'int2',
      integrationType: 'AWS_PROXY',
      integrationUri: `arn:aws:lambda:us-east-1:${ACCOUNT}:function:metrics-reader`,
      integrationMethod: 'POST',
      payloadFormatVersion: '2.0',
      timeoutInMillis: 30000,
      description: 'metrics reader',
    },
  ],
  routes: [
    { routeId: 'r1', routeKey: 'POST /event', target: 'integrations/int1', authorizationType: 'NONE' },
    { routeId: 'r2', routeKey: 'GET /views', target: 'integrations/int2', authorizationType: 'NONE' },
    { routeId: 'r3', routeKey: 'GET /summary', target: 'integrations/int2', authorizationType: 'NONE' },
    { routeId: 'r4', routeKey: 'GET /health', target: 'integrations/int2', authorizationType: 'NONE' },
  ],
  stages: [
    { stageName: '$default', autoDeploy: true, description: 'default stage', lastUpdatedDate: '2026-08-28T00:00:00Z' },
  ],
  deployments: [
    { deploymentId: 'dep1', description: 'initial', deploymentStatus: 'DEPLOYED', createdDate: '2026-08-27T00:00:00Z' },
  ],
  authorizers: [
    {
      authorizerId: 'auth1',
      name: 'metrics-jwt',
      authorizerType: 'JWT',
      identitySource: ['$request.header.Authorization'],
      issuer: 'https://issuer.example.com',
      authorizerResultTtlInSeconds: 300,
    },
  ],
  v2Tags: { project: 'my-portfolio', environment: 'prod' },
  v1Tags: { team: 'ops' },
  v1Resources: [
    { id: 'root1', parentId: null, pathPart: '', path: '/', resourceMethods: {} },
    {
      id: 'res1',
      parentId: 'root1',
      pathPart: 'orders',
      path: '/orders',
      resourceMethods: {
        GET: {
          httpMethod: 'GET',
          authorizationType: 'NONE',
          apiKeyRequired: false,
          methodResponses: { 200: { statusCode: '200', responseParameters: {} } },
          methodIntegration: {
            type: 'AWS_PROXY',
            httpMethod: 'POST',
            uri: `arn:aws:lambda:us-east-1:${ACCOUNT}:function:orders-writer`,
            connectionType: 'INTERNET',
            integrationResponses: { 200: { statusCode: '200', selectionPattern: '' } },
          },
        },
      },
    },
  ],
  v1Stages: [
    { stageName: 'prod', deploymentId: 'dep1', description: 'production', lastUpdatedDate: 1764000000 },
  ],
  v1Deployments: [{ id: 'dep1', description: 'initial', createdDate: 1764000000 }],
  v1Authorizers: [
    {
      id: 'auth-v1',
      name: 'orders-token',
      type: 'TOKEN',
      identitySource: 'method.request.header.Authorization',
      authorizerUri: `arn:aws:apigateway:us-east-1:lambda:path/2015-03-31/functions/arn:aws:lambda:us-east-1:${ACCOUNT}:function:orders-writer/invocations`,
      authorizerResultTtlInSeconds: 300,
    },
  ],
})

const gateway = (posts, state = initialState()) => {
  const ok = (body) => answer(body)
  return (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const p = sent.params || {}
    const api = state.v2Apis.find((entry) => entry.apiId === p.apiId)
    const rest = state.v1Apis.find((entry) => entry.id === p.restApiId)
    const resource = state.v1Resources.find((entry) => entry.id === p.resourceId)
    switch (sent.operation) {
      case 'v2-get-apis':
        return ok({ items: state.v2Apis })
      case 'v1-get-rest-apis':
        return ok({ item: state.v1Apis })
      case 'v2-get-api':
        return api ? ok(api) : refused('NotFoundException', 'API not found')
      case 'v1-get-rest-api':
        return rest ? ok(rest) : refused('NotFoundException', 'API not found')
      case 'v2-create-api': {
        const created = {
          apiId: unique('api', state.v2Apis),
          name: p.name,
          protocolType: p.protocolType || 'HTTP',
          apiEndpoint: 'https://new.execute-api.us-east-1.amazonaws.com',
          createdDate: '2026-12-18T00:00:00Z',
          description: p.description || '',
        }
        state.v2Apis.push(created)
        return ok(created)
      }
      case 'v1-create-rest-api': {
        const created = {
          id: unique('rest', state.v1Apis),
          name: p.name,
          description: p.description || '',
          createdDate: 1764000000,
          rootResourceId: 'root1',
        }
        state.v1Apis.push(created)
        return ok(created)
      }
      case 'v2-update-api': {
        if (!api) return refused('NotFoundException', 'API not found')
        if (p.name !== undefined) api.name = p.name
        if (p.description !== undefined) api.description = p.description
        if (p.version !== undefined) api.version = p.version
        if (p.corsConfiguration) api.corsConfiguration = JSON.parse(p.corsConfiguration)
        return ok(api)
      }
      case 'v2-delete-cors':
        if (api) delete api.corsConfiguration
        return ok({})
      case 'v2-delete-api':
        state.v2Apis = state.v2Apis.filter((entry) => entry.apiId !== p.apiId)
        return ok({})
      case 'v1-delete-rest-api':
        state.v1Apis = state.v1Apis.filter((entry) => entry.id !== p.restApiId)
        return ok({})
      case 'v2-get-routes':
        return ok({ items: state.routes })
      case 'v2-create-route': {
        const created = {
          routeId: unique('route', state.routes),
          routeKey: p.routeKey,
          target: p.target,
          authorizationType: p.authorizationType || 'NONE',
        }
        state.routes.push(created)
        return ok(created)
      }
      case 'v2-update-route': {
        const entry = state.routes.find((item) => item.routeId === p.routeId)
        if (entry) Object.assign(entry, { ...p, apiId: undefined, routeId: entry.routeId })
        return ok(entry || {})
      }
      case 'v2-delete-route':
        state.routes = state.routes.filter((entry) => entry.routeId !== p.routeId)
        return ok({})
      case 'v2-get-integrations':
        return ok({ items: state.integrations })
      case 'v2-get-authorizers':
        return ok({ items: state.authorizers })
      case 'v2-create-integration': {
        const created = {
          integrationId: unique('int', state.integrations),
          integrationType: p.integrationType || 'AWS_PROXY',
          integrationUri: p.integrationUri || '',
          integrationMethod: p.integrationMethod || 'POST',
          payloadFormatVersion: p.payloadFormatVersion || '2.0',
          timeoutInMillis: Number(p.timeoutInMillis || 30000),
          description: p.description || '',
        }
        state.integrations.push(created)
        return ok(created)
      }
      case 'v2-update-integration': {
        const entry = state.integrations.find((item) => item.integrationId === p.integrationId)
        if (entry) Object.assign(entry, p, { integrationId: entry.integrationId })
        return ok(entry || {})
      }
      case 'v2-delete-integration':
        state.integrations = state.integrations.filter((entry) => entry.integrationId !== p.integrationId)
        return ok({})
      case 'v2-get-stages':
        return ok({ items: state.stages })
      case 'v2-create-stage': {
        const created = {
          stageName: p.stageName,
          autoDeploy: Boolean(p.autoDeploy),
          description: p.description || '',
          stageVariables: p.stageVariables ? JSON.parse(p.stageVariables) : {},
          lastUpdatedDate: '2026-12-18T00:00:00Z',
        }
        state.stages.push(created)
        return ok(created)
      }
      case 'v2-update-stage': {
        const entry = state.stages.find((item) => item.stageName === p.stageName)
        if (entry) {
          Object.assign(entry, {
            autoDeploy: Boolean(p.autoDeploy),
            description: p.description || '',
          })
        }
        return ok(entry || {})
      }
      case 'v2-delete-stage':
        state.stages = state.stages.filter((entry) => entry.stageName !== p.stageName)
        return ok({})
      case 'v2-get-deployments':
        return ok({ items: state.deployments })
      case 'v2-create-deployment': {
        const created = {
          deploymentId: unique('dep', state.deployments),
          description: p.description || '',
          deploymentStatus: 'DEPLOYED',
          createdDate: '2026-12-18T00:00:00Z',
        }
        state.deployments.push(created)
        return ok(created)
      }
      case 'v2-delete-deployment':
        state.deployments = state.deployments.filter((entry) => entry.deploymentId !== p.deploymentId)
        return ok({})
      case 'v2-get-tags':
        return ok({ tags: state.v2Tags })
      case 'v2-tag-resource':
        for (const pair of String(p.tags || '').split(',')) {
          const [key, value] = pair.split('=').map((part) => part.trim())
          if (key) state.v2Tags[key] = value || ''
        }
        return ok({})
      case 'v2-untag-resource':
        delete state.v2Tags[p.tagKeys]
        return ok({})
      case 'v1-get-resources':
        return ok({ item: state.v1Resources })
      case 'v1-create-resource': {
        const created = {
          id: unique('res', state.v1Resources),
          parentId: p.parentId,
          pathPart: p.pathPart,
          path: `/${p.pathPart}`,
          resourceMethods: {},
        }
        state.v1Resources.push(created)
        return ok(created)
      }
      case 'v1-update-resource': {
        const entry = state.v1Resources.find((item) => item.id === p.resourceId)
        if (entry) {
          entry.pathPart = p.pathPart
          entry.path = `/${p.pathPart}`
        }
        return ok(entry || {})
      }
      case 'v1-delete-resource':
        state.v1Resources = state.v1Resources.filter((entry) => entry.id !== p.resourceId)
        return ok({})
      case 'v1-put-method': {
        if (!resource) return refused('NotFoundException', 'Resource not found')
        const created = {
          httpMethod: p.method,
          authorizationType: p.authorizationType || 'NONE',
          apiKeyRequired: false,
          methodResponses: {},
          methodIntegration: null,
        }
        resource.resourceMethods[p.method] = created
        return ok(created)
      }
      case 'v1-update-method': {
        const entry = resource?.resourceMethods?.[p.method]
        if (entry) entry.authorizationType = p.authorizationType || 'NONE'
        return ok(entry || {})
      }
      case 'v1-delete-method':
        if (resource) delete resource.resourceMethods[p.method]
        return ok({})
      case 'v1-put-integration': {
        const entry = resource?.resourceMethods?.[p.method]
        if (!entry) return refused('NotFoundException', 'Method not found')
        entry.methodIntegration = {
          type: p.type || 'AWS_PROXY',
          httpMethod: p.httpMethod || 'POST',
          uri: p.uri || '',
          connectionType: p.connectionType || 'INTERNET',
          integrationResponses: {},
        }
        return ok(entry.methodIntegration)
      }
      case 'v1-update-integration': {
        const entry = resource?.resourceMethods?.[p.method]?.methodIntegration
        if (entry) {
          if (p.type) entry.type = p.type
          if (p.httpMethod) entry.httpMethod = p.httpMethod
          if (p.uri) entry.uri = p.uri
          if (p.connectionType) entry.connectionType = p.connectionType
        }
        return ok(entry || {})
      }
      case 'v1-delete-integration':
        if (resource?.resourceMethods?.[p.method]) {
          resource.resourceMethods[p.method].methodIntegration = null
        }
        return ok({})
      case 'v1-put-method-response': {
        const entry = resource?.resourceMethods?.[p.method]
        if (entry) entry.methodResponses[p.statusCode] = { statusCode: p.statusCode }
        return ok({ statusCode: p.statusCode })
      }
      case 'v1-delete-method-response':
        if (resource?.resourceMethods?.[p.method]) {
          delete resource.resourceMethods[p.method].methodResponses[p.statusCode]
        }
        return ok({})
      case 'v1-put-integration-response': {
        const entry = resource?.resourceMethods?.[p.method]?.methodIntegration
        if (entry) entry.integrationResponses[p.statusCode] = { statusCode: p.statusCode }
        return ok({ statusCode: p.statusCode })
      }
      case 'v1-delete-integration-response': {
        const entry = resource?.resourceMethods?.[p.method]?.methodIntegration
        if (entry) delete entry.integrationResponses[p.statusCode]
        return ok({})
      }
      case 'v1-get-stages':
        return ok({ item: state.v1Stages })
      case 'v1-create-stage': {
        const created = {
          stageName: p.stageName,
          deploymentId: p.deploymentId || '',
          description: p.description || '',
          lastUpdatedDate: 1764000000,
        }
        state.v1Stages.push(created)
        return ok(created)
      }
      case 'v1-update-stage': {
        const entry = state.v1Stages.find((item) => item.stageName === p.stageName)
        if (entry && p.description !== undefined) entry.description = p.description
        return ok(entry || {})
      }
      case 'v1-delete-stage':
        state.v1Stages = state.v1Stages.filter((entry) => entry.stageName !== p.stageName)
        return ok({})
      case 'v1-get-deployments':
        return ok({ item: state.v1Deployments })
      case 'v1-create-deployment': {
        const created = {
          id: unique('dep', state.v1Deployments),
          description: p.description || '',
          createdDate: 1764000000,
        }
        state.v1Deployments.push(created)
        return ok(created)
      }
      case 'v1-update-deployment': {
        const entry = state.v1Deployments.find((item) => item.id === p.deploymentId)
        if (entry && p.description !== undefined) entry.description = p.description
        return ok(entry || {})
      }
      case 'v1-delete-deployment':
        state.v1Deployments = state.v1Deployments.filter((entry) => entry.id !== p.deploymentId)
        return ok({})
      case 'v1-get-authorizers':
        return ok({ item: state.v1Authorizers })
      case 'v1-get-tags':
        return ok({ tags: state.v1Tags })
      case 'v1-tag-resource':
        for (const pair of String(p.tags || '').split(',')) {
          const [key, value] = pair.split('=').map((part) => part.trim())
          if (key) state.v1Tags[key] = value || ''
        }
        return ok({})
      case 'v1-untag-resource':
        delete state.v1Tags[p.tagKeys]
        return ok({})
      default:
        return ok({})
    }
  }
}

const lambdaBrowse = (url) => {
  const service = new URL(String(url), 'http://console').searchParams.get('service')
  if (service !== 'lambda') return { account: ACCOUNT, region: 'us-east-1', service, resources: [] }
  return {
    account: ACCOUNT,
    region: 'us-east-1',
    service: 'lambda',
    resources: [
      {
        name: 'metrics-writer',
        kind: 'function',
        region: 'us-east-1',
        detail: { arn: `arn:aws:lambda:us-east-1:${ACCOUNT}:function:metrics-writer` },
      },
    ],
  }
}

const open = (posts, route, state = initialState()) => {
  installFetch({
    '/api/browse': lambdaBrowse,
    '/api/exec': gateway(posts, state),
  })
  renderAt(<App />, [route])
}

const dialog = async (name) => {
  const dialogs = await screen.findAllByRole('dialog', { name })
  return dialogs[dialogs.length - 1]
}

const rowFor = (text) => screen.getByText(text).closest('tr')

const pickOption = async (user, container, current, optionName) => {
  const trigger = (await within(container).findAllByRole('button')).find(
    (button) => button.textContent.trim() === current,
  )
  await user.click(trigger)
  const options = await screen.findAllByRole('option', { name: optionName })
  await user.click(options[options.length - 1])
}

describe('the API Gateway console', () => {
  it('lists HTTP, WebSocket and REST APIs and opens one', async () => {
    const posts = []
    open(posts, '/apigateway/home?region=us-east-1')

    const apiLink = await screen.findByRole('button', { name: METRICS_API.name })
    expect(screen.getByText('HTTP API')).toBeTruthy()
    expect(screen.getByRole('button', { name: REST_API.name })).toBeTruthy()
    fireEvent.click(apiLink)

    expect(await screen.findByRole('heading', { name: METRICS_API.name })).toBeTruthy()
    expect(await screen.findByText('POST /event')).toBeTruthy()
    expect(screen.getByText('GET /health')).toBeTruthy()
  })

  it('shows the metrics routes, integrations pointing at functions, stage URL and authorizers', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`)

    for (const key of ['POST /event', 'GET /views', 'GET /summary', 'GET /health']) {
      expect(await screen.findByText(key)).toBeTruthy()
    }
    expect(screen.getAllByText('AWS_PROXY · metrics-writer').length).toBeGreaterThan(0)
    expect(screen.getAllByText('AWS_PROXY · metrics-reader').length).toBeGreaterThan(0)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Integrations' }))
    expect(
      await screen.findByText(`arn:aws:lambda:us-east-1:${ACCOUNT}:function:metrics-writer`),
    ).toBeTruthy()
    expect(screen.getAllByText('Lambda · metrics-writer').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Lambda · metrics-reader').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('tab', { name: 'Stages' }))
    expect(await screen.findByText('$default')).toBeTruthy()
    expect(
      screen.getAllByText('https://ministack.example.com/_emuplane/execute-api/53apeemw4c').length,
    ).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('button', { name: 'Copy invoke URL' }).length,
    ).toBeGreaterThan(0)

    await user.click(screen.getByRole('tab', { name: 'Authorization' }))
    expect(await screen.findByText('metrics-jwt')).toBeTruthy()
    expect(screen.getByText('JWT')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'CORS' }))
    expect(await screen.findByText('https://mathewmusango.github.io')).toBeTruthy()
    expect(screen.getByText('3600 seconds')).toBeTruthy()
  })

  it('creates a route from the Routes tab', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`)
    const user = userEvent.setup()

    await screen.findByText('POST /event')
    await user.click(screen.getByRole('button', { name: 'Create route' }))
    const modal = await dialog('Create route')
    fireEvent.change(within(modal).getByLabelText('Route key'), {
      target: { value: 'GET /extra' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-create-route')
      expect(posted?.params.routeKey).toBe('GET /extra')
      expect(posted?.params.target).toBe('integrations/int1')
    })
    expect(await screen.findByText('GET /extra')).toBeTruthy()
  })

  it('creates an integration with a Lambda function picker', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('tab', { name: 'Integrations' }))
    await screen.findByText('metrics writer')
    await user.click(screen.getByRole('button', { name: 'Create integration' }))
    const modal = await dialog('Create integration')
    expect(within(modal).getByRole('button', { name: /^Lambda function/ })).toBeTruthy()
    fireEvent.change(within(modal).getByLabelText('Description'), {
      target: { value: 'extra writer' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-create-integration')
      expect(posted?.params.integrationUri).toBe(
        `arn:aws:lambda:us-east-1:${ACCOUNT}:function:metrics-writer`,
      )
      expect(posted?.params.description).toBe('extra writer')
    })
  })

  it('edits and clears the CORS configuration', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('tab', { name: 'CORS' }))
    await screen.findByText('https://mathewmusango.github.io')
    await user.click(screen.getByRole('button', { name: 'Configure' }))
    const modal = await dialog('Configure CORS')
    fireEvent.change(within(modal).getByLabelText('Access-Control-Allow-Origin'), {
      target: { value: 'https://example.com, https://*.example.com' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      const posted = posts.find(
        (post) => post.operation === 'v2-update-api' && post.params.corsConfiguration,
      )
      expect(JSON.parse(posted.params.corsConfiguration).allowOrigins).toEqual([
        'https://example.com',
        'https://*.example.com',
      ])
    })
    expect(await screen.findByText('https://example.com, https://*.example.com')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v2-delete-cors')).toBe(true),
    )
    expect(await screen.findByText(/No CORS configuration on this API/)).toBeTruthy()
  })

  it('creates a stage and shows its invoke URL', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`)
    const user = userEvent.setup()

    await user.click(await screen.findByRole('tab', { name: 'Stages' }))
    await screen.findByText('$default')
    await user.click(screen.getByRole('button', { name: 'Create stage' }))
    const modal = await dialog('Create stage')
    fireEvent.change(within(modal).getByLabelText('Stage name'), {
      target: { value: 'staging' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-create-stage')
      expect(posted?.params.stageName).toBe('staging')
    })
    expect(await screen.findByText('staging')).toBeTruthy()
    expect(
      screen.getByText('https://ministack.example.com/_emuplane/execute-api/53apeemw4c/staging'),
    ).toBeTruthy()
  })

  it('runs the v1 REST API resource, method, integration, stage and deployment pages', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${REST_API.id}?region=us-east-1`)
    const user = userEvent.setup()

    expect(await screen.findByText('/orders')).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: '/orders' }))
    const method = await screen.findByRole('button', { name: 'GET' })
    fireEvent.click(method)
    expect(await screen.findByText('Method GET')).toBeTruthy()
    expect(screen.getByText('AWS_PROXY · orders-writer')).toBeTruthy()
    expect(screen.getByText('orders-writer')).toBeTruthy()

    await user.click(screen.getAllByRole('button', { name: 'Create resource' })[0])
    const modal = await dialog('Create resource')
    fireEvent.change(within(modal).getByLabelText('Path part'), {
      target: { value: 'customers' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v1-create-resource')
      expect(posted?.params.pathPart).toBe('customers')
      expect(posted?.params.parentId).toBe('root1')
    })
    expect(await screen.findByText('/customers')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Stages' }))
    expect(await screen.findByText('prod')).toBeTruthy()
    expect(
      screen.getByText('https://ministack.example.com/_emuplane/execute-api/restapi1/prod'),
    ).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Deployments' }))
    expect(await screen.findByText('initial')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create deployment' }))
    const deployModal = await dialog('Create deployment')
    fireEvent.change(within(deployModal).getByLabelText('Description'), {
      target: { value: 'v2 release' },
    })
    await user.click(within(deployModal).getByRole('button', { name: 'Create' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-create-deployment')).toBe(true),
    )

    await user.click(screen.getByRole('tab', { name: 'Authorization' }))
    expect(await screen.findByText('orders-token')).toBeTruthy()
  })

  it('creates an API from the list page', async () => {
    const posts = []
    open(posts, '/apigateway/home?region=us-east-1')
    const user = userEvent.setup()

    await screen.findByRole('button', { name: METRICS_API.name })
    await user.click(screen.getAllByRole('button', { name: 'Create API' })[0])
    const modal = await dialog('Create API')
    fireEvent.change(within(modal).getByLabelText('Name'), {
      target: { value: 'orders-api' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create API' }))

    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-create-api')
      expect(posted?.params.name).toBe('orders-api')
      expect(posted?.params.protocolType).toBe('HTTP')
    })
    expect(await screen.findByRole('button', { name: 'orders-api' })).toBeTruthy()
  })

  it('edits and deletes a v2 API', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`)
    const user = userEvent.setup()

    await screen.findByText('POST /event')
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[0])
    const editModal = await dialog('Edit API')
    fireEvent.change(within(editModal).getByLabelText('Name'), {
      target: { value: 'metrics-api-renamed' },
    })
    fireEvent.change(within(editModal).getByLabelText('Description'), {
      target: { value: 'renamed description' },
    })
    fireEvent.change(within(editModal).getByLabelText('Version'), {
      target: { value: '3' },
    })
    await user.click(within(editModal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-update-api')
      expect(posted?.params.name).toBe('metrics-api-renamed')
      expect(posted?.params.version).toBe('3')
    })
    expect(await screen.findByRole('heading', { name: 'metrics-api-renamed' })).toBeTruthy()

    await user.click(screen.getAllByRole('button', { name: 'Delete' })[0])
    const deleteModal = await dialog('Delete API')
    await user.click(within(deleteModal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v2-delete-api')).toBe(true),
    )
    expect(await screen.findByRole('heading', { name: 'APIs' })).toBeTruthy()
  })

  it('reports an API that does not exist', async () => {
    open([], '/apigateway/apis/missing?region=us-east-1')
    expect(await screen.findByText('API missing was not found in this account.')).toBeTruthy()
  })

  it('edits and deletes v2 routes, integrations, stages, deployments and tags', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`)
    const user = userEvent.setup()

    await screen.findByText('POST /event')
    await user.click(within(rowFor('POST /event')).getByRole('button', { name: 'Edit' }))
    let modal = await dialog('Edit route')
    fireEvent.change(within(modal).getByLabelText('Route key'), {
      target: { value: 'POST /event-v2' },
    })
    await pickOption(user, modal, 'NONE', 'JWT')
    await pickOption(user, modal, 'Choose an authorizer', 'metrics-jwt')
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-update-route')
      expect(posted?.params.routeKey).toBe('POST /event-v2')
      expect(posted?.params.authorizationType).toBe('JWT')
      expect(posted?.params.authorizerId).toBe('auth1')
    })
    expect(await screen.findAllByText('POST /event-v2')).toBeTruthy()

    await user.click(within(rowFor('GET /views')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete route')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v2-delete-route')).toBe(true),
    )

    await user.click(screen.getByRole('tab', { name: 'Integrations' }))
    await screen.findByText('metrics writer')
    await user.click(within(rowFor('metrics writer')).getByRole('button', { name: 'Edit' }))
    modal = await dialog('Edit integration')
    fireEvent.change(within(modal).getByLabelText('Description'), {
      target: { value: 'metrics writer edited' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-update-integration')
      expect(posted?.params.integrationId).toBe('int1')
      expect(posted?.params.description).toBe('metrics writer edited')
    })

    await user.click(within(rowFor('metrics reader')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete integration')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v2-delete-integration')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Create integration' }))
    modal = await dialog('Create integration')
    await pickOption(user, modal, 'AWS_PROXY (Lambda proxy)', 'HTTP_PROXY')
    fireEvent.change(within(modal).getByLabelText('Integration URI'), {
      target: { value: 'https://example.com/metrics' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))
    await waitFor(() => {
      const posted = posts.find(
        (post) =>
          post.operation === 'v2-create-integration' &&
          post.params.integrationType === 'HTTP_PROXY',
      )
      expect(posted?.params.integrationUri).toBe('https://example.com/metrics')
    })

    await user.click(screen.getByRole('tab', { name: 'Stages' }))
    await screen.findByText('$default')
    await user.click(within(rowFor('$default')).getByRole('button', { name: 'Edit' }))
    modal = await dialog('Edit stage')
    fireEvent.change(within(modal).getByLabelText('Description'), {
      target: { value: 'default edited' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-update-stage')
      expect(posted?.params.stageName).toBe('$default')
      expect(posted?.params.description).toBe('default edited')
    })
    await user.click(within(rowFor('$default')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete stage')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v2-delete-stage')).toBe(true),
    )
    expect(await screen.findByText('No stages on this API.')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Deployments' }))
    await screen.findByText('initial')
    await user.click(screen.getByRole('button', { name: 'Create deployment' }))
    modal = await dialog('Create deployment')
    fireEvent.change(within(modal).getByLabelText('Description'), {
      target: { value: 'release 2' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-create-deployment')
      expect(posted?.params.description).toBe('release 2')
    })
    await user.click(within(rowFor('initial')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete deployment')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v2-delete-deployment')).toBe(true),
    )

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    await screen.findByText('project')
    await user.click(screen.getByRole('button', { name: 'Add tags' }))
    modal = await dialog('Add tags')
    fireEvent.click(within(modal).getByRole('button', { name: 'Add tag' }))
    fireEvent.change(within(modal).getByLabelText('Tag key 1'), { target: { value: 'owner' } })
    fireEvent.change(within(modal).getByLabelText('Tag value 1'), { target: { value: 'platform' } })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-tag-resource')
      expect(posted?.params.tags).toBe('owner=platform')
    })
    await waitFor(() => expect(screen.getByText('owner')).toBeTruthy())
    await user.click(within(rowFor('project')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v2-untag-resource')
      expect(posted?.params.tagKeys).toBe('project')
    })
  })

  it('shows the empty states on an API with nothing configured', async () => {
    const state = initialState()
    state.routes = []
    state.integrations = []
    state.authorizers = []
    state.stages = []
    state.deployments = []
    state.v2Tags = {}
    open([], `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`, state)
    const user = userEvent.setup()

    expect(await screen.findByText('No routes on this API.')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Integrations' }))
    expect(await screen.findByText('No integrations on this API.')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Authorization' }))
    expect(await screen.findByText('No authorizers on this API.')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Stages' }))
    expect(await screen.findByText('No stages on this API.')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Deployments' }))
    expect(await screen.findByText('No deployments on this API.')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('No tags on this resource.')).toBeTruthy()
  })

  it('configures CORS on an API with no configuration', async () => {
    const posts = []
    const state = initialState()
    delete state.v2Apis[0].corsConfiguration
    open(posts, `/apigateway/apis/${METRICS_API.apiId}?region=us-east-1`, state)
    const user = userEvent.setup()

    await screen.findByText('POST /event')
    await user.click(screen.getByRole('tab', { name: 'CORS' }))
    expect(await screen.findByText(/No CORS configuration on this API/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Configure CORS' }))
    const modal = await dialog('Configure CORS')
    fireEvent.change(within(modal).getByLabelText('Access-Control-Allow-Origin'), {
      target: { value: 'https://example.com' },
    })
    fireEvent.change(within(modal).getByLabelText('Access-Control-Allow-Methods'), {
      target: { value: 'GET, POST' },
    })
    fireEvent.change(within(modal).getByLabelText('Access-Control-Allow-Headers'), {
      target: { value: 'content-type' },
    })
    fireEvent.change(within(modal).getByLabelText('Access-Control-Expose-Headers'), {
      target: { value: 'x-request-id' },
    })
    fireEvent.change(within(modal).getByLabelText('Access-Control-Max-Age'), {
      target: { value: '' },
    })
    await user.click(within(modal).getByRole('checkbox'))
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find(
        (post) => post.operation === 'v2-update-api' && post.params.corsConfiguration,
      )
      const cors = JSON.parse(posted.params.corsConfiguration)
      expect(cors.allowOrigins).toEqual(['https://example.com'])
      expect(cors.allowMethods).toEqual(['GET', 'POST'])
      expect(cors.allowHeaders).toEqual(['content-type'])
      expect(cors.exposeHeaders).toEqual(['x-request-id'])
      expect(cors.allowCredentials).toBe(true)
      expect(cors.maxAge).toBeUndefined()
    })
  })

  it('edits and creates v1 resources and methods', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${REST_API.id}?region=us-east-1`)
    const user = userEvent.setup()

    await screen.findByText('/orders')
    await user.click(screen.getByRole('button', { name: '/orders' }))
    await user.click(within(rowFor('/orders')).getByRole('button', { name: 'Edit' }))
    let modal = await dialog('Edit resource')
    fireEvent.change(within(modal).getByLabelText('Path part'), {
      target: { value: 'orders-v2' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v1-update-resource')
      expect(posted?.params.pathPart).toBe('orders-v2')
    })
    expect(await screen.findAllByText('/orders-v2')).toBeTruthy()

    await user.click(screen.getAllByRole('button', { name: 'Create resource' })[0])
    modal = await dialog('Create resource')
    fireEvent.change(within(modal).getByLabelText('Path part'), {
      target: { value: 'temp' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-create-resource')).toBe(true),
    )
    await screen.findByText('/temp')
    await user.click(within(rowFor('/temp')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete resource')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-delete-resource')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Add method' }))
    modal = await dialog('Add method')
    await pickOption(user, modal, 'GET', 'POST')
    await pickOption(user, modal, 'NONE', 'AWS_IAM')
    await user.click(within(modal).getByRole('button', { name: 'Create' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v1-put-method')
      expect(posted?.params.method).toBe('POST')
      expect(posted?.params.authorizationType).toBe('AWS_IAM')
    })

    const methodRow = screen.getAllByRole('button', { name: 'POST' })[0].closest('tr')
    await user.click(within(methodRow).getByRole('button', { name: 'Edit' }))
    modal = await dialog('Edit method')
    await pickOption(user, modal, 'AWS_IAM', 'CUSTOM')
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v1-update-method')
      expect(posted?.params.authorizationType).toBe('CUSTOM')
    })

    const methodRowAgain = screen.getAllByRole('button', { name: 'POST' })[0].closest('tr')
    await user.click(within(methodRowAgain).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete method')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-delete-method')).toBe(true),
    )
  })

  it('edits v1 integrations, responses and replaces an integration', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${REST_API.id}?region=us-east-1`)
    const user = userEvent.setup()

    await screen.findByText('/orders')
    await user.click(screen.getByRole('button', { name: '/orders' }))
    await user.click(screen.getByRole('button', { name: 'GET' }))
    expect(await screen.findByText('Method GET')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Edit integration' }))
    let modal = await dialog('Edit integration')
    await pickOption(user, modal, 'AWS_PROXY (Lambda proxy)', 'HTTP_PROXY')
    fireEvent.change(within(modal).getByLabelText('Integration URI'), {
      target: { value: 'https://example.com/orders' },
    })
    fireEvent.change(within(modal).getByLabelText('Integration HTTP method'), {
      target: { value: 'POST' },
    })
    fireEvent.change(within(modal).getByLabelText('Connection type'), {
      target: { value: 'VPC_LINK' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v1-update-integration')
      expect(posted?.params.type).toBe('HTTP_PROXY')
      expect(posted?.params.uri).toBe('https://example.com/orders')
    })

    await user.click(screen.getByRole('button', { name: 'Add integration response' }))
    modal = await dialog('Add integration response')
    fireEvent.change(within(modal).getByLabelText('Status code'), {
      target: { value: '404' },
    })
    fireEvent.change(within(modal).getByLabelText('Selection pattern'), {
      target: { value: '.*NotFound.*' },
    })
    fireEvent.change(within(modal).getByLabelText('Response parameters (JSON)'), {
      target: { value: '{}' },
    })
    fireEvent.change(within(modal).getByLabelText('Response templates (JSON)'), {
      target: { value: '{}' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-put-integration-response')).toBe(true),
    )
    await screen.findByText('404')
    await user.click(within(rowFor('404')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete integration response')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(
        posts.some((post) => post.operation === 'v1-delete-integration-response'),
      ).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Add method response' }))
    modal = await dialog('Add method response')
    fireEvent.change(within(modal).getByLabelText('Status code'), {
      target: { value: '201' },
    })
    fireEvent.change(within(modal).getByLabelText('Response parameters (JSON)'), {
      target: { value: '{"method.response.header.X-Test":"true"}' },
    })
    fireEvent.change(within(modal).getByLabelText('Response models (JSON)'), {
      target: { value: '{}' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Create' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-put-method-response')).toBe(true),
    )
    await screen.findByText('201')
    await user.click(within(rowFor('201')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete method response')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-delete-method-response')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Delete integration' }))
    modal = await dialog('Delete integration')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-delete-integration')).toBe(true),
    )
    expect(await screen.findByText(/No integration on this method/)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Set integration' }))
    modal = await dialog('Set integration')
    await pickOption(user, modal, 'AWS_PROXY (Lambda proxy)', 'MOCK')
    fireEvent.change(within(modal).getByLabelText('Integration URI'), {
      target: { value: 'https://example.com/mock' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find(
        (post) => post.operation === 'v1-put-integration' && post.params.type === 'MOCK',
      )
      expect(posted?.params.uri).toBe('https://example.com/mock')
    })
  })

  it('edits and deletes v1 stages, deployments and tags', async () => {
    const posts = []
    open(posts, `/apigateway/apis/${REST_API.id}?region=us-east-1`)
    const user = userEvent.setup()

    await screen.findByText('/orders')
    await user.click(screen.getByRole('tab', { name: 'Stages' }))
    await screen.findByText('prod')
    await user.click(within(rowFor('prod')).getByRole('button', { name: 'Edit' }))
    let modal = await dialog('Edit stage')
    fireEvent.change(within(modal).getByLabelText('Description'), {
      target: { value: 'prod edited' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v1-update-stage')
      expect(posted?.params.description).toBe('prod edited')
    })
    await user.click(within(rowFor('prod')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete stage')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-delete-stage')).toBe(true),
    )
    expect(await screen.findByText('No stages on this REST API.')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Deployments' }))
    await screen.findByText('initial')
    await user.click(within(rowFor('initial')).getByRole('button', { name: 'Edit' }))
    modal = await dialog('Edit deployment')
    fireEvent.change(within(modal).getByLabelText('Description'), {
      target: { value: 'initial edited' },
    })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v1-update-deployment')
      expect(posted?.params.description).toBe('initial edited')
    })
    await user.click(within(rowFor('initial edited')).getByRole('button', { name: 'Delete' }))
    modal = await dialog('Delete deployment')
    await user.click(within(modal).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-delete-deployment')).toBe(true),
    )

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    await screen.findByText('team')
    await user.click(screen.getByRole('button', { name: 'Add tags' }))
    modal = await dialog('Add tags')
    fireEvent.click(within(modal).getByRole('button', { name: 'Add tag' }))
    fireEvent.change(within(modal).getByLabelText('Tag key 1'), { target: { value: 'owner' } })
    fireEvent.change(within(modal).getByLabelText('Tag value 1'), { target: { value: 'ops' } })
    await user.click(within(modal).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'v1-tag-resource')).toBe(true),
    )
    await waitFor(() => expect(screen.getByText('owner')).toBeTruthy())
    await user.click(within(rowFor('team')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => {
      const posted = posts.find((post) => post.operation === 'v1-untag-resource')
      expect(posted?.params.tagKeys).toBe('team')
    })
  })

  it('shows the empty authorizers state on a v1 REST API', async () => {
    const state = initialState()
    state.v1Authorizers = []
    open([], `/apigateway/apis/${REST_API.id}?region=us-east-1`, state)
    const user = userEvent.setup()

    await screen.findByText('/orders')
    await user.click(screen.getByRole('tab', { name: 'Authorization' }))
    expect(await screen.findByText('No authorizers on this REST API.')).toBeTruthy()
  })
})
