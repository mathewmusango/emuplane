// The ECR page: the repositories table, the create form, a repository's images and the delete dialog.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { RESPONSES, installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'

// The URI cell inserts zero-width spaces so the address can break at its slashes;
// strip them, and match the mono span itself rather than every ancestor that holds it.
const uriText = (text) => (_content, element) =>
  element?.tagName === 'SPAN' &&
  element.className === 'mono' &&
  element.textContent.replace(/\u200b/g, '') === text

// A command block is one <pre> with several lines: match on the text it contains.
const block = (dialog, text) =>
  within(dialog).getByText(
    (_content, element) => element?.tagName === 'PRE' && element.textContent.includes(text),
  )
const URI = `ministack.example.com/${ACCOUNT}/us-east-1/team/api`

const REPO = {
  name: 'team/api',
  kind: 'repository',
  region: 'us-east-1',
  owner: { account: ACCOUNT },
  detail: { uri: URI, tags: 'mutable', encryption: 'AES256', created: 1764000000 },
}

const IMAGE = {
  imageDigest: 'sha256:abc123',
  imageTags: ['v1'],
  imageSizeInBytes: 2048,
  imagePushedAt: 1764003600,
  imageManifestMediaType: 'application/vnd.oci.image.manifest.v1+json',
}

// One fetch picture per test: what /api/browse answers, and a small in-memory ECR behind /api/exec.
const ecrFetch = ({ repositories = [REPO], images = [IMAGE], posts = [], imageSizes = 1050112 } = {}) => {
  const state = { policy: null, lifecycle: null, tags: [], images: [...images], registryPolicy: null, rules: [], templates: [] }
  const refused = (type, message) => ({
    ok: false,
    status: 400,
    body: JSON.stringify({ __type: type, message }),
    error: message,
  })
  installFetch({
    '/api/browse': () => ({
      account: ACCOUNT,
      region: 'us-east-1',
      regions: ['us-east-1', 'us-west-2'],
      service: 'ecr',
      resources: repositories,
    }),
    '/api/ecr/image-sizes': (_url, init) => {
      const sent = JSON.parse(init.body)
      const sizes = {}
      for (const digest of sent.digests || []) {
        // The control sums the manifest's config and layers; the stand-in answers for one digest.
        if (digest === IMAGE.imageDigest && imageSizes !== null) sizes[digest] = imageSizes
      }
      return { sizes, cache_seconds: 0 }
    },
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      const params = sent.params || {}
      switch (sent.operation) {
        case 'describe-images':
          return { ok: true, status: 200, body: JSON.stringify({ imageDetails: state.images }) }
        case 'create-repository':
          return { ok: true, status: 200, body: JSON.stringify({ repository: { repositoryName: params.repositoryName } }) }
        case 'get-repository-policy':
          return state.policy
            ? { ok: true, status: 200, body: JSON.stringify({ policyText: state.policy }) }
            : refused('RepositoryPolicyNotFoundException', 'Repository policy does not exist for the repository')
        case 'set-repository-policy':
          state.policy = params.policyText
          return { ok: true, status: 200, body: '{}' }
        case 'delete-repository-policy':
          state.policy = null
          return { ok: true, status: 200, body: '{}' }
        case 'get-lifecycle-policy':
          return state.lifecycle
            ? { ok: true, status: 200, body: JSON.stringify({ lifecyclePolicyText: state.lifecycle }) }
            : refused('LifecyclePolicyNotFoundException', 'Lifecycle policy does not exist for the repository')
        case 'put-lifecycle-policy':
          state.lifecycle = params.lifecyclePolicyText
          return { ok: true, status: 200, body: '{}' }
        case 'delete-lifecycle-policy':
          state.lifecycle = null
          return { ok: true, status: 200, body: '{}' }
        case 'list-tags':
          return { ok: true, status: 200, body: JSON.stringify({ tags: state.tags }) }
        case 'tag-resource':
          state.tags = params.tags.split(',').map((pair) => {
            const [key, value] = pair.split('=').map((part) => part.trim())
            return { Key: key, Value: value }
          })
          return { ok: true, status: 200, body: '{}' }
        case 'untag-resource':
          state.tags = state.tags.filter((tag) => !params.tagKeys.split(',').map((key) => key.trim()).includes(tag.Key))
          return { ok: true, status: 200, body: '{}' }
        case 'describe-registry':
          return { ok: true, status: 200, body: JSON.stringify({ registryId: ACCOUNT, replicationConfiguration: { rules: [] } }) }
        case 'batch-get-image':
          return { ok: true, status: 200, body: JSON.stringify({ images: [{ imageManifest: '{"schemaVersion":2}' }] }) }
        case 'get-registry-policy':
          return state.registryPolicy
            ? { ok: true, status: 200, body: JSON.stringify({ policyText: state.registryPolicy }) }
            : refused('RegistryPolicyNotFoundException', 'The registry policy does not exist.')
        case 'put-registry-policy':
          state.registryPolicy = params.policyText
          return { ok: true, status: 200, body: JSON.stringify({ policyText: state.registryPolicy }) }
        case 'delete-registry-policy':
          state.registryPolicy = null
          return { ok: true, status: 200, body: '{}' }
        case 'describe-pull-through-cache-rules':
          return { ok: true, status: 200, body: JSON.stringify({ pullThroughCacheRules: state.rules }) }
        case 'create-pull-through-cache-rule':
          state.rules = [
            ...state.rules,
            {
              ecrRepositoryPrefix: params.ecrRepositoryPrefix,
              upstreamRegistryUrl: params.upstreamRegistryUrl,
              upstreamRegistry: 'quay',
              createdAt: 1797441203,
            },
          ]
          return { ok: true, status: 200, body: JSON.stringify({ ecrRepositoryPrefix: params.ecrRepositoryPrefix }) }
        case 'update-pull-through-cache-rule':
          state.rules = state.rules.map((rule) =>
            rule.ecrRepositoryPrefix === params.ecrRepositoryPrefix
              ? { ...rule, customRoleArn: params.customRoleArn }
              : rule,
          )
          return { ok: true, status: 200, body: '{}' }
        case 'delete-pull-through-cache-rule':
          state.rules = state.rules.filter((rule) => rule.ecrRepositoryPrefix !== params.ecrRepositoryPrefix)
          return { ok: true, status: 200, body: '{}' }
        case 'validate-pull-through-cache-rule':
          return { ok: true, status: 200, body: JSON.stringify({ ecrRepositoryPrefix: params.ecrRepositoryPrefix, isValid: true }) }
        case 'describe-repository-creation-templates':
          return { ok: true, status: 200, body: JSON.stringify({ repositoryCreationTemplates: state.templates }) }
        case 'create-repository-creation-template':
          state.templates = [
            ...state.templates,
            {
              prefix: params.prefix,
              appliedFor: String(params.appliedFor || '').split(',').filter(Boolean),
              description: params.description,
              imageTagMutability: 'MUTABLE',
            },
          ]
          return { ok: true, status: 200, body: JSON.stringify({ repositoryCreationTemplate: state.templates.at(-1) }) }
        case 'update-repository-creation-template':
          state.templates = state.templates.map((template) =>
            template.prefix === params.prefix ? { ...template, ...params } : template,
          )
          return { ok: true, status: 200, body: JSON.stringify({ repositoryCreationTemplate: state.templates.at(-1) }) }
        case 'delete-repository-creation-template':
          state.templates = state.templates.filter((template) => template.prefix !== params.prefix)
          return { ok: true, status: 200, body: '{}' }
        default:
          return { ok: true, status: 200, body: '{}' }
      }
    },
  })
  return posts
}

describe('ecr', () => {
  it('lists the repositories with their URI and created time', async () => {
    ecrFetch()
    renderAt(<App />, ['/ecr/home'])
    expect(await screen.findByText('team/api')).toBeTruthy()
    expect((await screen.findAllByText(uriText(URI))).length).toBeGreaterThan(0)
    // AWS's own columns, and no page-level hero above the table.
    expect(screen.getByRole('columnheader', { name: 'Repository name' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Created at' })).toBeTruthy()
    // The two settings AWS's list carries beside the creation time.
    expect(screen.getByRole('columnheader', { name: 'Tag immutability' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Encryption type' })).toBeTruthy()
    expect(screen.getAllByText('Mutable').length).toBeGreaterThan(0)
    expect(screen.getAllByText('AES256').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Private registry').length).toBeGreaterThan(0)
  })

  it('sorts the repositories by every column, not just the name', async () => {
    // The address, the created time and the two settings have no top-level field, so each column
    // compares the value its cell prints; the returned order starts unsorted on purpose.
    const repository = (name, detail) => ({ ...REPO, name, detail: { ...REPO.detail, ...detail } })
    ecrFetch({
      repositories: [
        repository('zebra', { created: 300, tags: 'immutable', encryption: 'KMS' }),
        repository('alpha', { created: 100 }),
        repository('mike', { created: 200, encryption: 'KMS' }),
      ],
    })
    renderAt(<App />, ['/ecr/home'])
    await screen.findByText('alpha')

    const order = () =>
      screen
        .getAllByRole('row')
        .map((row) => row.textContent)
        .map((text) => ['alpha', 'mike', 'zebra'].find((name) => text.includes(name)))
        .filter(Boolean)
    const clickHeader = (header) => {
      const cell = screen.getAllByRole('columnheader', { name: header })[0]
      fireEvent.click(cell.querySelector('[data-focus-id^="sorting-control"]'))
    }

    expect(order()).toEqual(['zebra', 'alpha', 'mike'])

    clickHeader('Created at')
    await waitFor(() => expect(order()).toEqual(['alpha', 'mike', 'zebra']))

    clickHeader('Tag immutability')
    await waitFor(() => expect(order()).toEqual(['zebra', 'alpha', 'mike']))

    clickHeader('Encryption type')
    await waitFor(() => expect(order()).toEqual(['alpha', 'zebra', 'mike']))

    clickHeader('URI')
    await waitFor(() => expect(order()).toEqual(['alpha', 'mike', 'zebra']))
  })

  it('lets a reader resize, hide and reorder the columns', async () => {
    ecrFetch()
    renderAt(<App />, ['/ecr/home'])
    await screen.findByText('team/api')

    // Every column carries a resize control, so a long address can be given its own width.
    for (const id of ['name', 'uri', 'created', 'immutability', 'encryption']) {
      expect(document.querySelector(`[data-focus-id="resize-control-${id}"]`)).toBeTruthy()
    }

    fireEvent.click(screen.getByRole('button', { name: 'Repository preferences' }))
    const dialog = screen
      .getAllByRole('dialog')
      .find((item) => item.textContent.includes('Column preferences'))
    expect(dialog).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('switch', { name: 'URI' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    await waitFor(() =>
      expect(screen.queryByRole('columnheader', { name: 'URI' })).toBeNull(),
    )
    // The name stays on the table: it is the only way into a repository.
    expect(screen.getByRole('columnheader', { name: 'Repository name' })).toBeTruthy()
  })

  it('brings the documentation panel back from Repository preferences', async () => {
    localStorage.clear()
    ecrFetch()
    renderAt(<App />, ['/ecr/home'])
    expect(await screen.findByText('ECR documentation')).toBeTruthy()

    // The panel's own close button hides it...
    fireEvent.click(screen.getByRole('button', { name: 'Hide ECR documentation' }))
    await waitFor(() => expect(screen.queryByText('ECR documentation')).toBeNull())

    // ...and the preferences toggle is the second way back.
    fireEvent.click(screen.getByRole('button', { name: 'Repository preferences' }))
    const dialog = screen
      .getAllByRole('dialog')
      .find((item) => item.textContent.includes('Column preferences'))
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Resource documentation' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('ECR documentation')).toBeTruthy()
  })

  it('records a service in Recently visited from any of its pages', async () => {
    localStorage.clear()
    ecrFetch()
    renderAt(<App />, ['/ecr/home?region=us-east-1'])
    await screen.findByText('team/api')
    await waitFor(() =>
      expect(
        JSON.parse(localStorage.getItem('emuplane:recent:111111111111') || '[]'),
      ).toEqual(['ecr']),
    )
    localStorage.clear()
  })

  it('creates a repository from the create page and reports it on the list', async () => {
    const posts = ecrFetch()
    renderAt(<App />, ['/ecr/home'])
    await screen.findByText('team/api')

    fireEvent.click(screen.getByRole('button', { name: 'Create repository' }))
    const name = await screen.findByRole('textbox', { name: 'Repository name' })
    await userEvent.type(name, 'team/web')
    await userEvent.click(screen.getByRole('button', { name: 'Create repository' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-repository')).toBe(true),
    )
    expect(posts.find((post) => post.operation === 'create-repository')).toMatchObject({
      service: 'ecr',
      params: { repositoryName: 'team/web', imageTagMutability: 'MUTABLE', scanOnPush: false },
    })
    expect(await screen.findByText('Repository team/web created.')).toBeTruthy()
  })

  it('deletes the selected repository after its name is typed', async () => {
    const posts = ecrFetch()
    renderAt(<App />, ['/ecr/home'])
    await screen.findByText('team/api')

    // Single selection: each row carries a radio, and the first is the only repository.
    fireEvent.click(screen.getAllByRole('radio')[0])
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))

    const dialog = await screen.findByRole('dialog', { name: 'Delete team/api?' })
    await user.type(within(dialog).getByRole('textbox'), 'team/api')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-repository')).toBe(true),
    )
    expect(posts.find((post) => post.operation === 'delete-repository').params).toEqual({
      repositoryName: 'team/api',
      force: false,
    })
    expect(await screen.findByText('Repository team/api deleted.')).toBeTruthy()
  })

  it("reads a repository's images from DescribeImages", async () => {
    const posts = ecrFetch()
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    await userEvent.click(await screen.findByRole('tab', { name: 'Images' }))
    expect(await screen.findByText('v1')).toBeTruthy()
    expect(screen.getByText('sha256:abc123')).toBeTruthy()
    expect(screen.getByText('1.00 MB')).toBeTruthy()
    // The media type is named, not shown as a bare `v1+json` that an index shares.
    expect(screen.getByText('OCI')).toBeTruthy()
    // The emulator reports no pull time, so the column is not drawn rather than filled with dashes.
    expect(screen.queryByText('Last pulled at')).toBeNull()
    expect(posts.find((post) => post.operation === 'describe-images')).toMatchObject({
      service: 'ecr',
      operation: 'describe-images',
      params: { repositoryName: 'team/api' },
    })
  })

  it('offers the repository\'s own tabs, in the console\'s order', async () => {
    ecrFetch()
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent.trim())).toEqual([
      'Summary',
      'Images',
      'Lifecycle policy',
      'Permissions',
      'Repository tags',
    ])
  })

  it('shows the repository details on Summary', async () => {
    ecrFetch()
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    expect(await screen.findByText('Repository details')).toBeTruthy()
    expect((await screen.findAllByText(uriText(URI))).length).toBeGreaterThan(0)
    expect(screen.getByText('arn:aws:ecr:us-east-1:111111111111:repository/team/api')).toBeTruthy()
    expect(screen.getByText('Configuration')).toBeTruthy()
    // Scanning is a stored setting: the page says so rather than offering a Scan that would fail.
    expect(screen.getByText(/runs no scanner and\s+answers no findings/)).toBeTruthy()
  })

  it('writes a repository policy from the Permissions tab and reads it back', async () => {
    const posts = ecrFetch()
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    await userEvent.click(await screen.findByRole('tab', { name: 'Permissions' }))
    expect(await screen.findByText('No statements. No repository permission policy is set.')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Edit JSON' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit permissions policy' })
    const editor = within(dialog).getByRole('textbox')
    await userEvent.clear(editor)
    await userEvent.type(editor, '{{"Version":"2012-10-17"}')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(posts.filter((post) => post.operation === 'set-repository-policy').length).toBe(1),
    )
    expect(posts.find((post) => post.operation === 'set-repository-policy').params).toMatchObject({
      repositoryName: 'team/api',
      policyText: '{"Version":"2012-10-17"}',
    })
    // The page reads the policy back rather than assuming the write landed.
    expect((await screen.findAllByText('{"Version":"2012-10-17"}')).length).toBeGreaterThan(0)
  })

  it('adds and removes tags one key and value at a time', async () => {
    const posts = ecrFetch()
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    await userEvent.click(await screen.findByRole('tab', { name: 'Repository tags' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))

    const dialog = await screen.findByRole('dialog', { name: 'Edit repository tags' })
    await userEvent.type(within(dialog).getByLabelText('Tag key'), 'owner')
    await userEvent.type(within(dialog).getByLabelText('Tag value'), 'platform')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('platform')).toBeTruthy()
    expect(posts.find((post) => post.operation === 'tag-resource').params).toEqual({
      repositoryName: 'team/api',
      tags: 'owner=platform',
    })

    fireEvent.click(screen.getAllByRole('radio')[0])
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'untag-resource')).toBe(true),
    )
    expect(posts.find((post) => post.operation === 'untag-resource').params).toEqual({
      repositoryName: 'team/api',
      tagKeys: 'owner',
    })
  })

  it('creates a lifecycle rule from the form', async () => {
    const posts = ecrFetch()
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    await userEvent.click(await screen.findByRole('tab', { name: 'Lifecycle policy' }))
    expect(await screen.findByText('No lifecycle policy was found for this registry.')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Create rule' }))
    expect(await screen.findByText('Create lifecycle rule')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-lifecycle-policy')).toBe(true),
    )
    const saved = JSON.parse(
      posts.find((post) => post.operation === 'put-lifecycle-policy').params.lifecyclePolicyText,
    )
    expect(saved.rules[0]).toMatchObject({
      rulePriority: 1,
      selection: { tagStatus: 'tagged', countType: 'sinceImagePushed', countNumber: 1 },
      action: { type: 'expire' },
    })
  })

  it('reads a refused policy as no policy, not as a failure', async () => {
    ecrFetch()
    const base = globalThis.fetch
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init = {}) => {
        const sent = init.body ? JSON.parse(init.body) : {}
        if (sent.operation === 'get-repository-policy') {
          // The control mirrors the emulator's status, so the refusal arrives as HTTP 400.
          return {
            ok: false,
            status: 400,
            text: async () =>
              JSON.stringify({
                ok: false,
                status: 400,
                error: "Repository policy does not exist for the repository with name 'team/api'",
                body: '{"__type":"RepositoryPolicyNotFoundException"}',
              }),
          }
        }
        return base(url, init)
      }),
    )
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    await userEvent.click(await screen.findByRole('tab', { name: 'Permissions' }))
    expect(
      await screen.findByText(
        'No statements. No repository permission policy is set.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText('Could not read the repository policy')).toBeNull()
  })

  it('follows the gateway address the deployment reports', async () => {
    // Changing the deployment's gateway must change every address the page prints.
    const original = RESPONSES['/api/meta']
    RESPONSES['/api/meta'] = { ...original, gateway: 'https://gateway.example.org' }
    try {
      ecrFetch()
      renderAt(<App />, ['/ecr/home'])
      expect(
        await screen.findByText(uriText(`gateway.example.org/${ACCOUNT}/us-east-1/team/api`)),
      ).toBeTruthy()

      fireEvent.click(screen.getAllByRole('radio')[0])
      await userEvent.click(screen.getByRole('button', { name: 'View push commands' }))
      const dialog = await screen.findByRole('dialog', { name: 'View push commands' })
      // The login names the host alone; the tenant travels in the repository path.
      expect(
        within(dialog).getByText(
          `aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin gateway.example.org`,
        ),
      ).toBeTruthy()
      // The dialog shows the latest and a tag of your own, side by side.
      expect(
        block(dialog, `docker push gateway.example.org/${ACCOUNT}/us-east-1/team/api:latest`),
      ).toBeTruthy()
      expect(
        block(dialog, `docker push gateway.example.org/${ACCOUNT}/us-east-1/team/api:<tag>`),
      ).toBeTruthy()
      expect(block(dialog, 'docker build -t team/api:<tag> .')).toBeTruthy()
      // Nothing to configure, and nothing to pull: the dialog is the commands alone.
      expect(within(dialog).queryByText('Requirement')).toBeNull()
      expect(within(dialog).queryByText(/docker pull/)).toBeNull()
    } finally {
      RESPONSES['/api/meta'] = original
    }
  })

  it('keeps the tenant in the path when the gateway is an address', async () => {
    // An address used to lose the tenant; now the path carries it, so nothing is lost.
    const original = RESPONSES['/api/meta']
    RESPONSES['/api/meta'] = { ...original, gateway: 'http://127.0.0.1:4571' }
    try {
      ecrFetch()
      renderAt(<App />, ['/ecr/home'])
      expect(
        await screen.findByText(uriText(`127.0.0.1:4571/${ACCOUNT}/us-east-1/team/api`)),
      ).toBeTruthy()

      fireEvent.click(screen.getAllByRole('radio')[0])
      await userEvent.click(screen.getByRole('button', { name: 'View push commands' }))
      const dialog = await screen.findByRole('dialog', { name: 'View push commands' })
      expect(
        block(dialog, `docker push 127.0.0.1:4571/${ACCOUNT}/us-east-1/team/api:<tag>`),
      ).toBeTruthy()
    } finally {
      RESPONSES['/api/meta'] = original
    }
  })

  it('shows an em dash for a size the control could not work out', async () => {
    // Two of five images used to read 0.00 MB; an unknown size is an em dash, never a zero.
    ecrFetch({ imageSizes: null })
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    await userEvent.click(await screen.findByRole('tab', { name: 'Images' }))
    expect(await screen.findByText('v1')).toBeTruthy()
    expect(screen.queryByText('0.00 MB')).toBeNull()
    expect(screen.getAllByText('\u2014').length).toBeGreaterThan(0)
  })

  it('fixes the region on a repository, and leaves it free on the list', async () => {
    // A repository belongs to one region, so switching under it can only produce an error page.
    sessionStorage.setItem('emuplane:region', 'us-east-1')
    ecrFetch()
    const first = renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    const locked = await screen.findByRole('button', { name: /N\. Virginia/ })
    expect(locked.disabled).toBe(true)
    first.unmount()

    renderAt(<App />, ['/ecr/home'])
    const free = await screen.findByRole('button', { name: /N\. Virginia/ })
    expect(free.disabled).toBe(false)
  })

  it('opens the region the address bar names, not the stored one', async () => {
    sessionStorage.setItem('emuplane:region', 'us-east-1')
    ecrFetch()
    renderAt(<App />, ['/ecr/home?region=us-west-2'])
    expect(
      await screen.findByText(uriText(`ministack.example.com/${ACCOUNT}/us-west-2/team/api`)),
    ).toBeTruthy()
  })

  it('reads the registry from DescribeRegistry', async () => {
    ecrFetch()
    renderAt(<App />, ['/ecr/registry'])
    expect(await screen.findByText(ACCOUNT)).toBeTruthy()
    expect(screen.getByText('Not configured')).toBeTruthy()
  })

  it('shows an image manifest from the Details window', async () => {
    const posts = ecrFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/ecr/repositories/team%2Fapi'])
    await user.click(await screen.findByRole('tab', { name: 'Images' }))
    expect(await screen.findByText('v1')).toBeTruthy()
    await user.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: 'Details' }))
    expect(await screen.findByText('Image details')).toBeTruthy()
    expect(screen.getByText('{"schemaVersion":2}')).toBeTruthy()
    expect(posts.find((post) => post.operation === 'batch-get-image')).toMatchObject({
      params: { repositoryName: 'team/api', imageIds: IMAGE.imageDigest },
    })
  })

  it('offers Features & Settings tabs and writes the registry policy', async () => {
    const posts = ecrFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/ecr/registry'])
    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent.trim())).toEqual([
      'Registry',
      'Permissions',
      'Pull through cache',
      'Repository creation templates',
    ])
    await user.click(screen.getByRole('tab', { name: 'Permissions' }))
    const editor = await screen.findByRole('textbox', { name: /Registry policy/ })
    fireEvent.change(editor, {
      target: { value: '{"Version":"2012-10-17","Statement":[]}' },
    })
    await user.click(screen.getByRole('button', { name: 'Save policy' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'put-registry-policy' &&
            post.params.policyText === '{"Version":"2012-10-17","Statement":[]}',
        ),
      ).toBe(true),
    )
    expect(await screen.findByText('Registry policy saved.')).toBeTruthy()
  })

  it('creates and validates a pull through cache rule', async () => {
    const posts = ecrFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/ecr/registry'])
    await user.click(await screen.findByRole('tab', { name: 'Pull through cache' }))
    await user.click(await screen.findByRole('button', { name: 'Create rule' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create pull through cache rule' })
    await user.type(within(dialog).getByRole('textbox', { name: /Repository prefix/ }), 'dockerhub')
    await user.type(within(dialog).getByRole('textbox', { name: /Upstream registry URL/ }), 'registry-1.docker.io')
    await user.click(within(dialog).getByRole('button', { name: 'Create rule' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-pull-through-cache-rule')).toBe(true),
    )
    expect(await screen.findByText('dockerhub')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Validate' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'validate-pull-through-cache-rule')).toBe(true),
    )
  })

  it('creates and edits a repository creation template', async () => {
    const posts = ecrFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/ecr/registry'])
    await user.click(await screen.findByRole('tab', { name: 'Repository creation templates' }))
    await user.click(await screen.findByRole('button', { name: 'Create template' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create repository creation template' })
    await user.type(within(dialog).getByRole('textbox', { name: /^Prefix/ }), 'team/')
    await user.type(within(dialog).getByRole('textbox', { name: /Applied for/ }), 'REPLICATION')
    await user.click(within(dialog).getByRole('button', { name: 'Create template' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-repository-creation-template')).toBe(true),
    )
    expect(
      posts.find((post) => post.operation === 'create-repository-creation-template').params.prefix,
    ).toBe('team/')
    expect(await screen.findByText('team/')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByText('Update repository creation template')).toBeTruthy()
  })
})
