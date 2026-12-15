// The Lambda pages: the function list, a function's tabs, and the test event.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'

const FUNCTION = {
  FunctionName: 'metrics-writer',
  FunctionArn: `arn:aws:lambda:us-east-1:${ACCOUNT}:function:metrics-writer`,
  Runtime: 'python3.12',
  Handler: 'index.handler',
  MemorySize: 256,
  Timeout: 30,
  CodeSize: 512,
  State: 'Active',
  LastModified: '2026-12-01T09:00:00.000+0000',
}

const answer = (body) => ({
  ok: true,
  status: 200,
  body: typeof body === 'string' ? body : JSON.stringify(body),
  cli: '',
})
const refused = (message, status = 404) => ({
  ok: false,
  status,
  body: JSON.stringify({ message, __type: 'ResourceNotFoundException' }),
  error: message,
})

// One in-memory Lambda behind /api/exec, so the page's own calls decide what it shows.
const lambda = (posts) => {
  const state = {
    functions: [{ ...FUNCTION }],
    versions: [{ Version: '1', Description: 'first', CodeSize: 512 }],
    aliases: [],
    triggers: [],
    tags: { team: 'ops' },
    concurrency: 4,
    codeSigning: `arn:aws:lambda:us-east-1:${ACCOUNT}:code-signing-config:csc-1`,
    url: null,
    policy: null,
  }

  return (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const params = sent.params || {}
    switch (sent.operation) {
      case 'list-functions':
        return answer({ Functions: state.functions })
      case 'get-configuration':
        return answer(state.functions[0])
      case 'get-code-signing-config':
        return answer({
          FunctionName: state.functions[0].FunctionName,
          CodeSigningConfigArn: state.codeSigning,
        })
      case 'delete-function':
        state.functions = []
        return answer({})
      case 'list-tags':
        return answer({ Tags: state.tags })
      case 'list-versions':
        return answer({ Versions: state.versions })
      case 'list-aliases':
        return answer({ Aliases: state.aliases })
      case 'list-event-source-mappings':
        return answer({ EventSourceMappings: state.triggers })
      case 'get-function-url':
        return state.url ? answer(state.url) : refused('No function URL')
      case 'get-policy':
        return state.policy ? answer(state.policy) : refused('No policy')
      case 'get-concurrency':
        return answer(
          state.concurrency === null ? {} : { ReservedConcurrentExecutions: state.concurrency },
        )
      case 'invoke-function':
        return answer({ echo: JSON.parse(params.Payload || '{}').value })
      case 'publish-version': {
        const created = {
          Version: String(state.versions.length + 1),
          Description: params.Description || '',
          CodeSize: 512,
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
      case 'delete-alias':
        state.aliases = state.aliases.filter((entry) => entry.Name !== params.Name)
        return answer({})
      default:
        return answer({})
    }
  }
}

describe('the Lambda console', () => {
  it('lists the functions and opens one', async () => {
    const posts = []
    installFetch({ '/api/exec': lambda(posts) })
    renderAt(<App />, ['/lambda/home?region=us-east-1'])

    const row = await screen.findByRole('button', { name: 'metrics-writer' })
    expect(screen.getByText('python3.12')).toBeTruthy()
    fireEvent.click(row)

    await screen.findByText('General configuration')
    expect(screen.getByText('index.handler')).toBeTruthy()
    expect(screen.getByText('4 executions')).toBeTruthy()
    expect(screen.getByText(/code-signing-config:csc-1/)).toBeTruthy()
    await userEvent.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('team')).toBeTruthy()
  })

  it('invokes the function from the Test tab and shows the response', async () => {
    const posts = []
    installFetch({ '/api/exec': lambda(posts) })
    renderAt(<App />, ['/lambda/functions/metrics-writer?region=us-east-1'])

    await screen.findByText('General configuration')
    await userEvent.click(screen.getByRole('tab', { name: 'Test' }))
    await userEvent.click(screen.getByRole('button', { name: 'Invoke function' }))

    await waitFor(() =>
      expect(
        screen.getAllByText((content) => content.includes('"echo":"from the console"')),
      ).not.toHaveLength(0),
    )
    expect(posts.some((post) => post.operation === 'invoke-function')).toBe(true)
  })

  it('publishes a version and lists it', async () => {
    const posts = []
    installFetch({ '/api/exec': lambda(posts) })
    renderAt(<App />, ['/lambda/functions/metrics-writer?region=us-east-1'])

    await screen.findByText('General configuration')
    await userEvent.click(screen.getByRole('button', { name: 'Publish version' }))
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'publish-version')).toBe(true),
    )
    await userEvent.click(screen.getByRole('tab', { name: 'Versions' }))
    expect(await screen.findByText('2')).toBeTruthy()
  })

  it('deletes the function after its name is typed', async () => {
    const posts = []
    installFetch({ '/api/exec': lambda(posts) })
    renderAt(<App />, ['/lambda/functions/metrics-writer?region=us-east-1'])
    const user = userEvent.setup()

    await screen.findByText('General configuration')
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

  it('creates an alias from the Aliases tab', async () => {
    const posts = []
    installFetch({ '/api/exec': lambda(posts) })
    renderAt(<App />, ['/lambda/functions/metrics-writer?region=us-east-1'])

    await screen.findByText('General configuration')
    await userEvent.click(screen.getByRole('tab', { name: 'Aliases' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create alias' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create an alias' })
    await userEvent.type(within(dialog).getByLabelText('Alias name'), 'live')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      const created = posts.find((post) => post.operation === 'create-alias')
      expect(created?.params.Name).toBe('live')
    })
    expect(await screen.findByText('live')).toBeTruthy()
  })
})
