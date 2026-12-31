// The Secrets Manager pages: the secrets list, the Store a new secret wizard and a secret's tabs.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const ARN = `arn:aws:secretsmanager:us-east-1:${ACCOUNT}:secret:ops/db-AbCdEf`
const SECOND_ARN = `arn:aws:secretsmanager:us-west-2:${ACCOUNT}:secret:ops/db-AbCdEf`

const secretFixture = (overrides = {}) => ({
  ARN,
  Name: 'ops/db',
  Description: 'Database credentials',
  CreatedDate: 1764000000,
  LastChangedDate: 1764003600,
  LastAccessedDate: 1764007200,
  Tags: [{ Key: 'env', Value: 'prod' }],
  RotationEnabled: false,
  ReplicationStatus: [],
  _versions: [
    {
      VersionId: 'v-current',
      SecretString: JSON.stringify({ username: 'jdoe', password: 'secret-value' }),
      VersionStages: ['AWSCURRENT'],
      CreatedDate: 1764003600,
    },
    {
      VersionId: 'v-old',
      SecretString: 'old-value',
      VersionStages: ['AWSPREVIOUS'],
      CreatedDate: 1764000000,
    },
  ],
  ...overrides,
})

const parseTags = (value) => {
  if (Array.isArray(value)) return value
  const raw = String(value || '').trim()
  if (!raw) return []
  if (raw.startsWith('[')) {
    return JSON.parse(raw).map((item) => ({ Key: item.Key || item.key, Value: item.Value || item.value }))
  }
  if (raw.startsWith('{')) {
    return Object.entries(JSON.parse(raw)).map(([Key, Value]) => ({ Key, Value }))
  }
  return raw
    .split(',')
    .map((pair) => {
      const [key, ...rest] = pair.split('=')
      return { Key: key.trim(), Value: rest.join('=').trim() }
    })
    .filter((item) => item.Key)
}

const parseList = (value) => {
  if (Array.isArray(value)) return value
  const raw = String(value || '').trim()
  if (!raw) return []
  if (raw.startsWith('[')) return JSON.parse(raw)
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

const smFetch = ({ secrets = [secretFixture()] } = {}) => {
  const posts = []
  let next = 1
  const state = {
    secrets: secrets.map((entry) => ({
      ...entry,
      Tags: [...(entry.Tags || [])],
      ReplicationStatus: [...(entry.ReplicationStatus || [])],
      _versions: (entry._versions || []).map((version) => ({
        ...version,
        VersionStages: [...(version.VersionStages || [])],
      })),
    })),
    policies: {},
  }
  const find = (id) => state.secrets.find((entry) => entry.ARN === id || entry.Name === id)
  const ok = (body = {}) => ({ ok: true, status: 200, body: JSON.stringify(body) })
  const refused = (type, message) => ({
    ok: false,
    status: 400,
    body: JSON.stringify({ __type: type, message }),
    error: message,
  })
  const stages = (secret) =>
    Object.fromEntries(
      secret._versions
        .filter((version) => version.VersionStages.length)
        .map((version) => [version.VersionId, [...version.VersionStages]]),
    )
  const described = (secret) => ({
    ARN: secret.ARN,
    Name: secret.Name,
    Description: secret.Description || '',
    CreatedDate: secret.CreatedDate,
    LastChangedDate: secret.LastChangedDate,
    ...(secret.LastAccessedDate ? { LastAccessedDate: secret.LastAccessedDate } : {}),
    Tags: secret.Tags || [],
    VersionIdsToStages: stages(secret),
    RotationEnabled: Boolean(secret.RotationEnabled),
    ...(secret.RotationLambdaARN ? { RotationLambdaARN: secret.RotationLambdaARN } : {}),
    ...(secret.RotationRules ? { RotationRules: secret.RotationRules } : {}),
    ...(secret.PrimaryRegion ? { PrimaryRegion: secret.PrimaryRegion } : {}),
    ...(secret.DeletedDate ? { DeletedDate: secret.DeletedDate } : {}),
    ...(secret.ReplicationStatus?.length ? { ReplicationStatus: secret.ReplicationStatus } : {}),
    ...(secret.KmsKeyId ? { KmsKeyId: secret.KmsKeyId } : {}),
  })
  const addVersion = (secret, params) => {
    const version = {
      VersionId: params.ClientRequestToken || `v-${next++}`,
      SecretString: params.SecretString,
      SecretBinary: params.SecretBinary,
      VersionStages: parseList(params.VersionStages).length
        ? parseList(params.VersionStages)
        : ['AWSCURRENT'],
      CreatedDate: 1764010000,
    }
    if (version.VersionStages.includes('AWSCURRENT')) {
      for (const existing of secret._versions) {
        existing.VersionStages = existing.VersionStages.filter(
          (label) => label !== 'AWSCURRENT' && label !== 'AWSPENDING',
        )
      }
      const previous = secret._versions.find((item) => !item.VersionStages.includes('AWSPREVIOUS'))
      if (previous) previous.VersionStages.push('AWSPREVIOUS')
    }
    secret._versions.push(version)
    secret.LastChangedDate = 1764010000
    return version
  }

  installFetch({
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      const params = sent.params || {}
      const secret = find(params.SecretId)
      switch (sent.operation) {
        case 'list-secrets': {
          const list = state.secrets
            .filter((entry) => params.IncludePlannedDeletion || !entry.DeletedDate)
            .map((entry) => ({
              ARN: entry.ARN,
              Name: entry.Name,
              Description: entry.Description,
              CreatedDate: entry.CreatedDate,
              LastAccessedDate: entry.LastAccessedDate,
              Tags: entry.Tags,
              ...(entry.DeletedDate ? { DeletedDate: entry.DeletedDate } : {}),
            }))
          return ok({ SecretList: list })
        }
        case 'create-secret': {
          const name = params.Name
          if (state.secrets.some((entry) => entry.Name === name)) {
            return refused('ResourceExistsException', `The secret ${name} already exists.`)
          }
          const created = {
            ARN: `arn:aws:secretsmanager:us-east-1:${ACCOUNT}:secret:${name}-${next++}`,
            Name: name,
            Description: params.Description || '',
            CreatedDate: 1764010000,
            LastChangedDate: 1764010000,
            Tags: parseTags(params.Tags),
            RotationEnabled: false,
            ReplicationStatus: [],
            KmsKeyId: params.KmsKeyId || undefined,
            _versions: [],
          }
          if (params.SecretString !== undefined || params.SecretBinary !== undefined) {
            addVersion(created, params)
          }
          state.secrets.push(created)
          return ok({ ARN: created.ARN, Name: name, VersionId: created._versions[0]?.VersionId })
        }
        case 'describe-secret':
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          return ok(described(secret))
        case 'get-secret-value': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          if (secret.DeletedDate) {
            return refused('InvalidRequestException', 'The secret is marked for deletion.')
          }
          const version =
            secret._versions.find((item) => item.VersionId === params.VersionId) ||
            secret._versions.find((item) =>
              item.VersionStages.includes(params.VersionStage || 'AWSCURRENT'),
            )
          if (!version) return refused('ResourceNotFoundException', 'No version for that stage.')
          secret.LastAccessedDate = 1764013600
          return ok({
            ARN: secret.ARN,
            Name: secret.Name,
            VersionId: version.VersionId,
            VersionStages: version.VersionStages,
            CreatedDate: version.CreatedDate,
            ...(version.SecretString !== undefined ? { SecretString: version.SecretString } : {}),
            ...(version.SecretBinary !== undefined ? { SecretBinary: version.SecretBinary } : {}),
          })
        }
        case 'put-secret-value': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          const version = addVersion(secret, { ...params, ClientRequestToken: params.ClientRequestToken || undefined })
          return ok({
            ARN: secret.ARN,
            Name: secret.Name,
            VersionId: version.VersionId,
            VersionStages: version.VersionStages,
          })
        }
        case 'update-secret': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          if ('Description' in params) secret.Description = params.Description
          if (params.KmsKeyId) secret.KmsKeyId = params.KmsKeyId
          if (params.SecretString !== undefined) addVersion(secret, params)
          return ok({ ARN: secret.ARN, Name: secret.Name })
        }
        case 'list-secret-version-ids':
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          return ok({
            ARN: secret.ARN,
            Name: secret.Name,
            Versions: secret._versions.map((version) => ({
              VersionId: version.VersionId,
              VersionStages: version.VersionStages,
              CreatedDate: version.CreatedDate,
            })),
          })
        case 'get-resource-policy':
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          return ok({
            ARN: secret.ARN,
            Name: secret.Name,
            ...(state.policies[secret.ARN] ? { ResourcePolicy: state.policies[secret.ARN] } : {}),
          })
        case 'put-resource-policy':
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          state.policies[secret.ARN] = params.ResourcePolicy
          return ok({ ARN: secret.ARN, Name: secret.Name })
        case 'delete-resource-policy':
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          delete state.policies[secret.ARN]
          return ok({ ARN: secret.ARN, Name: secret.Name })
        case 'validate-resource-policy':
          return ok({ PolicyValidationPassed: true, ValidationErrors: [] })
        case 'delete-secret': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          if (params.ForceDeleteWithoutRecovery) {
            state.secrets = state.secrets.filter((entry) => entry !== secret)
            return ok({ ARN: secret.ARN, Name: secret.Name })
          }
          secret.DeletedDate = 1764100000
          return ok({ ARN: secret.ARN, Name: secret.Name, DeletionDate: 1764100000 })
        }
        case 'restore-secret': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          delete secret.DeletedDate
          return ok({ ARN: secret.ARN, Name: secret.Name })
        }
        case 'rotate-secret': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          secret.RotationEnabled = true
          if (params.RotationLambdaARN) secret.RotationLambdaARN = params.RotationLambdaARN
          if (params.AutomaticallyAfterDays) {
            secret.RotationRules = { AutomaticallyAfterDays: Number(params.AutomaticallyAfterDays) }
          }
          return ok({ ARN: secret.ARN, Name: secret.Name, VersionId: `rot-${next++}` })
        }
        case 'cancel-rotate-secret': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          secret.RotationEnabled = false
          return ok({ ARN: secret.ARN, Name: secret.Name })
        }
        case 'get-random-password': {
          const length = Number(params.PasswordLength) || 32
          return ok({ RandomPassword: `A1${'b'.repeat(Math.max(0, length - 2))}` })
        }
        case 'update-secret-version-stage': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          if (params.RemoveFromVersionId) {
            const version = secret._versions.find((item) => item.VersionId === params.RemoveFromVersionId)
            if (version) {
              version.VersionStages = version.VersionStages.filter((label) => label !== params.VersionStage)
            }
          }
          if (params.MoveToVersionId) {
            for (const version of secret._versions) {
              version.VersionStages = version.VersionStages.filter((label) => label !== params.VersionStage)
            }
            const version = secret._versions.find((item) => item.VersionId === params.MoveToVersionId)
            if (version) version.VersionStages.push(params.VersionStage)
          }
          return ok({ ARN: secret.ARN, Name: secret.Name })
        }
        case 'replicate-secret-to-regions': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          const regions = JSON.parse(params.AddReplicaRegions || '[]')
          for (const entry of regions) {
            const existing = secret.ReplicationStatus.find((item) => item.Region === entry.Region)
            if (!existing) {
              secret.ReplicationStatus.push({
                Region: entry.Region,
                Status: 'InSync',
                StatusMessage: 'Replication succeeded (stub).',
                ...(entry.KmsKeyId ? { KmsKeyId: entry.KmsKeyId } : {}),
              })
            }
          }
          return ok({ ARN: secret.ARN, ReplicationStatus: secret.ReplicationStatus })
        }
        case 'remove-regions-from-replication': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          const regions = parseList(params.RemoveReplicaRegions)
          secret.ReplicationStatus = secret.ReplicationStatus.filter(
            (item) => !regions.includes(item.Region),
          )
          return ok({ ARN: secret.ARN, ReplicationStatus: secret.ReplicationStatus })
        }
        case 'stop-replication-to-replica': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          delete secret.PrimaryRegion
          return ok({ ARN: secret.ARN })
        }
        case 'tag-resource': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          const incoming = parseTags(params.Tags)
          const map = new Map(secret.Tags.map((tag) => [tag.Key, tag]))
          for (const tag of incoming) map.set(tag.Key, tag)
          secret.Tags = [...map.values()]
          return ok({})
        }
        case 'untag-resource': {
          if (!secret) return refused('ResourceNotFoundException', 'Secrets Manager can\'t find the specified secret.')
          const keys = parseList(params.TagKeys).map((item) => item.split('=')[0].trim())
          secret.Tags = secret.Tags.filter((tag) => !keys.includes(tag.Key))
          return ok({})
        }
        default:
          return refused('InvalidRequestException', `Unknown action: ${sent.operation}`)
      }
    },
  })
  return { posts, state }
}

describe('secrets manager', () => {
  it('lists secrets and opens one', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/secretsmanager/home?region=us-east-1'])

    expect(await screen.findByRole('button', { name: 'ops/db' })).toBeTruthy()
    expect(screen.getByText('Database credentials')).toBeTruthy()
    expect(screen.getByText('Last retrieved (UTC)')).toBeTruthy()
    expect(screen.getByText('Created on (UTC)')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'ops/db' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'ops/db' })).toBeTruthy()
    await user.click(await screen.findByRole('tab', { name: 'Secret value' }))
    expect(await screen.findByRole('button', { name: 'Retrieve secret value' })).toBeTruthy()
    expect(posts.some((post) => post.operation === 'describe-secret')).toBe(true)
  })

  it('shows the empty list with a Store a new secret action', async () => {
    smFetch({ secrets: [] })
    const user = userEvent.setup()
    renderAt(<App />, ['/secretsmanager/home?region=us-east-1'])

    expect(await screen.findByText('No secrets in this account and region yet.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Store a new secret' }))
    expect(await screen.findByRole('radio', { name: /Other type of secret/ })).toBeTruthy()
  })

  it('stores a key/value secret from the wizard with tags', async () => {
    const { posts } = smFetch({ secrets: [] })
    const user = userEvent.setup()
    renderAt(<App />, ['/secretsmanager/create?region=us-east-1'])

    expect(await screen.findByRole('radio', { name: /Other type of secret/ })).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: /Other type of secret/ }))
    await user.type(screen.getByLabelText('Secret key 1'), 'USER')
    await user.type(screen.getByLabelText('Secret value 1'), 'jdoe')
    await user.click(screen.getByRole('button', { name: 'Add row' }))
    await user.type(screen.getByLabelText('Secret key 2'), 'TOKEN')
    await user.type(screen.getByLabelText('Secret value 2'), 'abc123')
    await user.click(screen.getByRole('button', { name: 'Next' }))

    await user.type(await screen.findByLabelText('Secret name'), 'console/keyvalue')
    await user.type(screen.getByLabelText('Description'), 'wizard created')
    await user.click(screen.getByRole('button', { name: 'Add new tag' }))
    await user.type(screen.getByLabelText('Tag key 1'), 'team')
    await user.type(screen.getByLabelText('Tag value 1'), 'platform')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: 'Next' }))

    expect(await screen.findByText('Key/value pairs (2)')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Store' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-secret')).toBe(true),
    )
    const post = posts.find((item) => item.operation === 'create-secret')
    expect(post.params.Name).toBe('console/keyvalue')
    expect(post.params.Description).toBe('wizard created')
    expect(JSON.parse(post.params.SecretString)).toEqual({ USER: 'jdoe', TOKEN: 'abc123' })
    expect(JSON.parse(post.params.Tags)).toEqual([{ Key: 'team', Value: 'platform' }])
    expect(await screen.findByRole('heading', { level: 1, name: 'console/keyvalue' })).toBeTruthy()
  })

  it('validates step one and stores other database credentials', async () => {
    const { posts } = smFetch({ secrets: [] })
    const user = userEvent.setup()
    renderAt(<App />, ['/secretsmanager/create?region=us-east-1'])

    await user.click(await screen.findByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Enter a username and password.')).toBeTruthy()

    await user.click(screen.getByRole('radio', { name: /Credentials for other database/ }))
    await user.click(screen.getByRole('radio', { name: 'MySQL' }))
    await user.type(screen.getByLabelText('Username'), 'root')
    await user.type(screen.getByLabelText('Password'), 'pw')
    await user.type(screen.getByLabelText('Database name'), 'appdb')
    await user.type(screen.getByLabelText('Port'), '3307')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(await screen.findByLabelText('Secret name'), 'console/otherdb')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: 'Store' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-secret')).toBe(true),
    )
    const post = posts.find((item) => item.operation === 'create-secret')
    expect(JSON.parse(post.params.SecretString)).toEqual({
      engine: 'mysql',
      host: '127.0.0.1',
      port: 3307,
      username: 'root',
      password: 'pw',
      dbname: 'appdb',
    })
  })

  it('warns that managed external secrets are unavailable and generates a password', async () => {
    smFetch({ secrets: [] })
    const user = userEvent.setup()
    renderAt(<App />, ['/secretsmanager/create?region=us-east-1'])

    expect(await screen.findByRole('radio', { name: /Managed external secret/ })).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: /Managed external secret/ }))
    expect(await screen.findByText(/Managed external secrets need a third-party partner integration/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(
      await screen.findByText(
        'Managed external secrets are not available in this emulator. Choose Other type of secret.',
      ),
    ).toBeTruthy()

    await user.click(screen.getByRole('radio', { name: /Credentials for Amazon RDS database/ }))
    await user.type(screen.getByLabelText('Username'), 'admin')
    await user.click(screen.getByRole('button', { name: 'Generate password' }))
    await waitFor(() => expect(screen.getByLabelText('Password').value).toHaveLength(32))
  })

  it('stores a plaintext secret with automatic rotation', async () => {
    const { posts } = smFetch({ secrets: [] })
    const user = userEvent.setup()
    renderAt(<App />, ['/secretsmanager/create?region=us-east-1'])

    await user.click(await screen.findByRole('radio', { name: /Other type of secret/ }))
    await user.click(screen.getByRole('tab', { name: 'Plaintext' }))
    await user.type(screen.getByLabelText('Plaintext secret value'), 'top-secret')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(await screen.findByLabelText('Secret name'), 'console/plain')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(await screen.findByRole('switch', { name: /Turn on automatic rotation/ }))
    await user.type(
      screen.getByLabelText('Rotation function ARN'),
      `arn:aws:lambda:us-east-1:${ACCOUNT}:function:rotate`,
    )
    fireEvent.change(screen.getByLabelText('Rotate every (days)'), { target: { value: '15' } })
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(await screen.findByRole('button', { name: 'Store' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'rotate-secret')).toBe(true),
    )
    const created = posts.find((post) => post.operation === 'create-secret')
    expect(created.params.SecretString).toBe('top-secret')
    const rotated = posts.find((post) => post.operation === 'rotate-secret')
    expect(rotated.params).toMatchObject({
      RotationLambdaARN: `arn:aws:lambda:us-east-1:${ACCOUNT}:function:rotate`,
      AutomaticallyAfterDays: '15',
    })
  })

  it('retrieves and edits the secret value and edits the description', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(ARN)}?region=us-east-1`,
    ])

    expect(await screen.findByRole('heading', { level: 1, name: 'ops/db' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const edit = await screen.findByRole('dialog', { name: 'Edit secret' })
    fireEvent.change(within(edit).getByLabelText('Description'), {
      target: { value: 'Edited description' },
    })
    await user.click(within(edit).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts.find((post) => post.operation === 'update-secret')?.params.Description,
      ).toBe('Edited description'),
    )
    expect(await screen.findByText('Edited description')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Secret value' }))
    await user.click(await screen.findByRole('button', { name: 'Retrieve secret value' }))
    expect(await screen.findByText('jdoe')).toBeTruthy()
    expect(screen.getByText('secret-value')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const valueDialog = await screen.findByRole('dialog', { name: 'Edit secret value' })
    const valueInput = within(valueDialog).getByLabelText('Secret value 2')
    await user.clear(valueInput)
    await user.type(valueInput, 'new-password')
    await user.click(within(valueDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts.find((post) => post.operation === 'put-secret-value')?.params.SecretString,
      ).toBe(JSON.stringify({ username: 'jdoe', password: 'new-password' })),
    )
  })

  it('lists versions and edits staging labels', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(ARN)}?region=us-east-1`,
    ])

    await screen.findByRole('heading', { level: 1, name: 'ops/db' })
    await user.click(screen.getByRole('tab', { name: 'Versions' }))
    expect(await screen.findByText('v-current')).toBeTruthy()
    expect(screen.getByText('v-old')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Edit staging labels' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit staging labels' })
    fireEvent.change(within(dialog).getByLabelText('Version stage'), {
      target: { value: 'CUSTOM' },
    })
    await user.click(within(dialog).getByRole('button', { name: /Move to version ID/ }))
    await user.click(await screen.findByRole('option', { name: /v-old/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts.find((post) => post.operation === 'update-secret-version-stage')?.params,
      ).toMatchObject({ VersionStage: 'CUSTOM', MoveToVersionId: 'v-old' }),
    )
  })

  it('configures and cancels rotation', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(ARN)}?region=us-east-1`,
    ])

    await screen.findByRole('heading', { level: 1, name: 'ops/db' })
    await user.click(screen.getByRole('tab', { name: 'Rotation' }))
    await user.click(await screen.findByRole('button', { name: 'Configure rotation' }))
    const dialog = await screen.findByRole('dialog', { name: 'Configure rotation' })
    await user.type(
      within(dialog).getByLabelText('Rotation function ARN'),
      `arn:aws:lambda:us-east-1:${ACCOUNT}:function:rotate`,
    )
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'rotate-secret')).toBe(true),
    )
    expect(await screen.findByText('Enabled')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Cancel rotation' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'cancel-rotate-secret')).toBe(true),
    )
    expect(await screen.findByText('Disabled')).toBeTruthy()
  })

  it('replicates a secret to a Region and removes the replica', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(ARN)}?region=us-east-1`,
    ])

    await screen.findByRole('heading', { level: 1, name: 'ops/db' })
    await user.click(screen.getByRole('tab', { name: 'Replication' }))
    await user.click(
      await screen.findByRole('button', { name: 'Replicate secret to additional Regions' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Replicate secret to additional Regions' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'replicate-secret-to-regions')).toBe(true),
    )
    const replicate = posts.find((post) => post.operation === 'replicate-secret-to-regions')
    expect(JSON.parse(replicate.params.AddReplicaRegions)).toEqual([{ Region: 'us-west-2' }])
    const row = (await screen.findByText('InSync')).closest('tr')
    expect(within(row).getByText('us-west-2')).toBeTruthy()

    await user.click(within(row).getByRole('button', { name: 'Remove' }))
    const removeDialog = await screen.findByRole('dialog', { name: 'Remove replica in us-west-2' })
    await user.click(within(removeDialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(
        posts.some((post) => post.operation === 'remove-regions-from-replication'),
      ).toBe(true),
    )
  })

  it('adds and removes tags on the Tags tab', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(ARN)}?region=us-east-1`,
    ])

    await screen.findByRole('heading', { level: 1, name: 'ops/db' })
    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    await user.click(await screen.findByRole('button', { name: 'Add tag' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add tag' })
    await user.type(within(dialog).getByLabelText('Tag key 1'), 'team')
    await user.type(within(dialog).getByLabelText('Tag value 1'), 'platform')
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'tag-resource')).toBe(true),
    )
    const tagged = posts.find((post) => post.operation === 'tag-resource')
    expect(JSON.parse(tagged.params.Tags)).toEqual([{ Key: 'team', Value: 'platform' }])
    expect(await screen.findByText('team')).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0])
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'untag-resource')).toBe(true),
    )
  })

  it('saves, validates and deletes the resource policy', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(ARN)}?region=us-east-1`,
    ])
    const policy = JSON.stringify({
      Version: '2012-10-17',
      Statement: [{ Effect: 'Allow', Principal: { AWS: '*' }, Action: 'secretsmanager:GetSecretValue', Resource: '*' }],
    })

    await screen.findByRole('heading', { level: 1, name: 'ops/db' })
    await user.click(screen.getByRole('tab', { name: 'Resource policy' }))
    const editor = await screen.findByRole('textbox', { name: 'Resource policy' })
    fireEvent.change(editor, { target: { value: policy } })
    await user.click(screen.getByRole('button', { name: 'Validate' }))
    expect(await screen.findByText('Policy validation passed.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save policy' }))
    await waitFor(() =>
      expect(posts.find((post) => post.operation === 'put-resource-policy')?.params.ResourcePolicy).toBe(policy),
    )
    await user.click(screen.getByRole('button', { name: 'Delete policy' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-resource-policy')).toBe(true),
    )
  })

  it('schedules deletion and restores the secret', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(ARN)}?region=us-east-1`,
    ])

    await screen.findByRole('heading', { level: 1, name: 'ops/db' })
    await user.click(screen.getByRole('button', { name: 'Delete secret' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete secret' })
    fireEvent.change(within(dialog).getByLabelText('Recovery window (days)'), {
      target: { value: '7' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(
        posts.find((post) => post.operation === 'delete-secret')?.params.RecoveryWindowInDays,
      ).toBe('7'),
    )
    expect(await screen.findByText('This secret is scheduled for deletion')).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: 'Restore secret' })[0])
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'restore-secret')).toBe(true),
    )
  })

  it('force deletes a secret and returns to the list', async () => {
    const { posts } = smFetch()
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(ARN)}?region=us-east-1`,
    ])

    await screen.findByRole('heading', { level: 1, name: 'ops/db' })
    await user.click(screen.getByRole('button', { name: 'Delete secret' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete secret' })
    await user.click(within(dialog).getByRole('radio', { name: /Force delete without recovery/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(
        posts.find((post) => post.operation === 'delete-secret')?.params.ForceDeleteWithoutRecovery,
      ).toBe(true),
    )
    expect(await screen.findByText('No secrets in this account and region yet.')).toBeTruthy()
  })

  it('stops replication from a replica secret', async () => {
    const { posts } = smFetch({
      secrets: [
        secretFixture({
          ARN: SECOND_ARN,
          PrimaryRegion: 'us-east-1',
          ReplicationStatus: [],
        }),
      ],
    })
    const user = userEvent.setup()
    renderAt(<App />, [
      `/secretsmanager/secrets/${encodeURIComponent(SECOND_ARN)}?region=us-west-2`,
    ])

    await screen.findByRole('heading', { level: 1, name: 'ops/db' })
    expect(await screen.findByText(/This is a replica secret/)).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Replication' }))
    await user.click(await screen.findByRole('button', { name: 'Stop replication to replica' }))
    const dialog = await screen.findByRole('dialog', { name: 'Stop replication to replica' })
    await user.click(within(dialog).getByRole('button', { name: 'Stop replication' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'stop-replication-to-replica')).toBe(true),
    )
  })
})
