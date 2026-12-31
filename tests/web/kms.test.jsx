// The KMS pages: overview, key lists, a key's tabs and actions, the import flow and the Create key wizard.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const ROOT_ARN = `arn:aws:iam::${ACCOUNT}:root`
const SYM_ID = '2e200d85-2c33-421f-ab27-65e4330b3e47'
const ASYM_ID = '3f100d85-2c33-421f-ab27-65e4330b3e48'
const EXTERNAL_ID = '4a200d85-2c33-421f-ab27-65e4330b3e49'
const AWS_ID = '5b200d85-2c33-421f-ab27-65e4330b3e4a'

const arn = (keyId) => `arn:aws:kms:us-east-1:${ACCOUNT}:key/${keyId}`

const adminPolicy = () =>
  JSON.stringify(
    {
      Version: '2012-10-17',
      Id: 'key-console-policy-1',
      Statement: [
        {
          Sid: 'Enable IAM User Permissions',
          Effect: 'Allow',
          Principal: { AWS: ROOT_ARN },
          Action: 'kms:*',
          Resource: '*',
        },
        {
          Sid: 'Allow access for Key Administrators',
          Effect: 'Allow',
          Principal: { AWS: `arn:aws:iam::${ACCOUNT}:user/jdoe` },
          Action: ['kms:Create*', 'kms:Describe*', 'kms:ScheduleKeyDeletion', 'kms:CancelKeyDeletion'],
          Resource: '*',
        },
        {
          Sid: 'Allow use of the key',
          Effect: 'Allow',
          Principal: { AWS: `arn:aws:iam::${ACCOUNT}:role/s3files` },
          Action: ['kms:Encrypt', 'kms:Decrypt', 'kms:DescribeKey'],
          Resource: '*',
        },
      ],
    },
    null,
    2,
  )

const parseTags = (text) =>
  String(text || '')
    .split(',')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const [key, ...rest] = pair.split('=')
      return { TagKey: key.trim(), TagValue: rest.join('=').trim() }
    })

const refused = (type, message) => ({
  ok: false,
  status: 400,
  body: JSON.stringify({ __type: type, message }),
  error: message,
})

const metadataOf = (entry) => {
  const meta = {
    AWSAccountId: ACCOUNT,
    KeyId: entry.KeyId,
    Arn: entry.Arn,
    CreationDate: 1764000000,
    Enabled: entry.KeyState === 'Enabled',
    Description: entry.Description,
    KeyUsage: entry.KeyUsage,
    KeyState: entry.KeyState,
    Origin: entry.Origin,
    KeyManager: entry.KeyManager,
    KeySpec: entry.KeySpec,
    CustomerMasterKeySpec: entry.KeySpec,
    MultiRegion: entry.MultiRegion,
    EncryptionAlgorithms: entry.KeySpec === 'SYMMETRIC_DEFAULT' ? ['SYMMETRIC_DEFAULT'] : [],
    SigningAlgorithms: entry.KeyUsage === 'SIGN_VERIFY' ? ['RSASSA_PKCS1_V1_5_SHA_256'] : [],
  }
  if (entry.CurrentKeyMaterialId) meta.CurrentKeyMaterialId = entry.CurrentKeyMaterialId
  if (entry.MultiRegion) {
    meta.MultiRegionConfiguration = {
      MultiRegionKeyType: 'PRIMARY',
      PrimaryKey: { Arn: entry.Arn, Region: 'us-east-1' },
      ReplicaKeys: [],
    }
  }
  return meta
}

const kmsFetch = () => {
  let next = 1
  const keys = [
    {
      KeyId: SYM_ID,
      Arn: arn(SYM_ID),
      KeySpec: 'SYMMETRIC_DEFAULT',
      KeyUsage: 'ENCRYPT_DECRYPT',
      Origin: 'AWS_KMS',
      KeyState: 'Enabled',
      KeyManager: 'CUSTOMER',
      Description: 'Application key',
      MultiRegion: false,
      tags: [{ TagKey: 'env', TagValue: 'prod' }],
      policy: adminPolicy(),
      rotation: { KeyRotationEnabled: false },
      grants: [],
      publicKey: '',
    },
    {
      KeyId: ASYM_ID,
      Arn: arn(ASYM_ID),
      KeySpec: 'RSA_2048',
      KeyUsage: 'SIGN_VERIFY',
      Origin: 'AWS_KMS',
      KeyState: 'Enabled',
      KeyManager: 'CUSTOMER',
      Description: 'Signing key',
      MultiRegion: false,
      tags: [],
      policy: adminPolicy(),
      rotation: { KeyRotationEnabled: false },
      grants: [],
      publicKey: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A',
    },
    {
      KeyId: EXTERNAL_ID,
      Arn: arn(EXTERNAL_ID),
      KeySpec: 'SYMMETRIC_DEFAULT',
      KeyUsage: 'ENCRYPT_DECRYPT',
      Origin: 'EXTERNAL',
      KeyState: 'PendingImport',
      KeyManager: 'CUSTOMER',
      Description: 'Imported key',
      MultiRegion: false,
      tags: [],
      policy: adminPolicy(),
      rotation: { KeyRotationEnabled: false },
      grants: [],
      publicKey: '',
    },
    {
      KeyId: AWS_ID,
      Arn: arn(AWS_ID),
      KeySpec: 'SYMMETRIC_DEFAULT',
      KeyUsage: 'ENCRYPT_DECRYPT',
      Origin: 'AWS_KMS',
      KeyState: 'Enabled',
      KeyManager: 'AWS',
      Description: 'Default key that protects my S3 objects when no other key is defined',
      MultiRegion: false,
      tags: [],
      policy: adminPolicy(),
      rotation: { KeyRotationEnabled: false },
      grants: [],
      publicKey: '',
    },
  ]
  const aliases = [
    {
      AliasName: 'alias/test',
      AliasArn: `arn:aws:kms:us-east-1:${ACCOUNT}:alias/test`,
      TargetKeyId: SYM_ID,
    },
    {
      AliasName: 'alias/aws/s3',
      AliasArn: `arn:aws:kms:us-east-1:${ACCOUNT}:alias/aws/s3`,
      TargetKeyId: AWS_ID,
    },
  ]
  const posts = []

  const findKey = (ref) => {
    if (!ref) return null
    if (aliases.some((alias) => alias.AliasName === ref)) {
      const alias = aliases.find((item) => item.AliasName === ref)
      return keys.find((entry) => entry.KeyId === alias?.TargetKeyId) || null
    }
    return keys.find((entry) => entry.KeyId === ref || entry.Arn === ref) || null
  }

  installFetch({
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      const params = sent.params || {}
      const key = findKey(params.KeyId)
      const ok = (body = {}) => ({ ok: true, status: 200, body: JSON.stringify(body) })
      switch (sent.operation) {
        case 'list-keys':
          return ok({ Keys: keys.map((entry) => ({ KeyId: entry.KeyId, KeyArn: entry.Arn })) })
        case 'describe-key': {
          const target = findKey(params.KeyId)
          if (!target) return refused('NotFoundException', 'Key not found')
          return ok({ KeyMetadata: metadataOf(target) })
        }
        case 'list-aliases': {
          const target = params.KeyId ? findKey(params.KeyId) : null
          const rows = target
            ? aliases.filter((alias) => alias.TargetKeyId === target.KeyId)
            : aliases
          return ok({ Aliases: rows.map((alias) => ({ ...alias })) })
        }
        case 'list-resource-tags':
          if (!key) return refused('NotFoundException', 'Key not found')
          return ok({ Tags: key.tags.map((tag) => ({ ...tag })) })
        case 'tag-resource':
          if (!key) return refused('NotFoundException', 'Key not found')
          for (const tag of parseTags(params.Tags)) {
            const existing = key.tags.find((entry) => entry.TagKey === tag.TagKey)
            if (existing) existing.TagValue = tag.TagValue
            else key.tags.push(tag)
          }
          return ok({})
        case 'untag-resource': {
          if (!key) return refused('NotFoundException', 'Key not found')
          const remove = String(params.TagKeys || '')
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean)
          key.tags = key.tags.filter((tag) => !remove.includes(tag.TagKey))
          return ok({})
        }
        case 'get-key-policy':
          if (!key) return refused('NotFoundException', 'Key not found')
          return ok({ Policy: key.policy, PolicyName: 'default' })
        case 'put-key-policy':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.policy = params.Policy
          return ok({})
        case 'list-key-policies':
          return ok({ PolicyNames: ['default'] })
        case 'get-key-rotation-status':
          if (!key) return refused('NotFoundException', 'Key not found')
          return ok({
            KeyId: key.KeyId,
            KeyRotationEnabled: Boolean(key.rotation.KeyRotationEnabled),
            ...(key.rotation.KeyRotationEnabled
              ? { RotationPeriodInDays: key.rotation.RotationPeriodInDays || 365 }
              : {}),
          })
        case 'enable-key-rotation':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.rotation = {
            KeyRotationEnabled: true,
            RotationPeriodInDays: Number(params.RotationPeriodInDays || 365),
          }
          return ok({})
        case 'disable-key-rotation':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.rotation = { KeyRotationEnabled: false }
          return ok({})
        case 'list-grants':
          if (!key) return refused('NotFoundException', 'Key not found')
          return ok({ Grants: key.grants.map((grant) => ({ ...grant })) })
        case 'create-grant': {
          if (!key) return refused('NotFoundException', 'Key not found')
          const grant = {
            GrantId: `grant-${next++}`,
            GranteePrincipal: params.GranteePrincipal,
            Operations: String(params.Operations || '')
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean),
            Name: params.Name || '',
            CreationDate: 1764000000,
          }
          key.grants.push(grant)
          return ok({ GrantId: grant.GrantId, GrantToken: 'grant-token' })
        }
        case 'revoke-grant': {
          if (!key) return refused('NotFoundException', 'Key not found')
          key.grants = key.grants.filter((grant) => grant.GrantId !== params.GrantId)
          return ok({})
        }
        case 'retire-grant': {
          if (!key) return refused('NotFoundException', 'Key not found')
          key.grants = key.grants.filter((grant) => grant.GrantId !== params.GrantId)
          return ok({})
        }
        case 'get-public-key':
          if (!key) return refused('NotFoundException', 'Key not found')
          return ok({
            KeyId: key.KeyId,
            KeyUsage: key.KeyUsage,
            KeySpec: key.KeySpec,
            PublicKey: key.publicKey || 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A',
            SigningAlgorithms: ['RSASSA_PKCS1_V1_5_SHA_256'],
          })
        case 'create-key': {
          const created = {
            KeyId: `created-${next++}`,
            KeySpec: params.KeySpec || 'SYMMETRIC_DEFAULT',
            KeyUsage: params.KeyUsage || 'ENCRYPT_DECRYPT',
            Origin: params.Origin || 'AWS_KMS',
            KeyState: params.Origin === 'EXTERNAL' ? 'PendingImport' : 'Enabled',
            KeyManager: 'CUSTOMER',
            Description: params.Description || '',
            MultiRegion: params.MultiRegion === 'true',
            tags: parseTags(params.Tags),
            policy: params.Policy || adminPolicy(),
            rotation: { KeyRotationEnabled: false },
            grants: [],
            publicKey: '',
          }
          created.Arn = arn(created.KeyId)
          keys.push(created)
          return ok({ KeyMetadata: metadataOf(created) })
        }
        case 'replicate-key': {
          if (!key) return refused('NotFoundException', 'Key not found')
          return ok({
            ReplicaKeyMetadata: {
              ...metadataOf(key),
              Arn: `arn:aws:kms:${params.ReplicaRegion}:${ACCOUNT}:key/${key.KeyId}`,
            },
          })
        }
        case 'update-key-description':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.Description = params.Description || ''
          return ok({})
        case 'enable-key':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.KeyState = 'Enabled'
          return ok({})
        case 'disable-key':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.KeyState = 'Disabled'
          return ok({})
        case 'schedule-key-deletion':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.KeyState = 'PendingDeletion'
          return ok({ KeyId: key.KeyId, KeyState: 'PendingDeletion', DeletionDate: 1764604800 })
        case 'cancel-key-deletion':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.KeyState = 'Disabled'
          return ok({ KeyId: key.KeyId })
        case 'create-alias': {
          const name = String(params.AliasName || '')
          if (!name.startsWith('alias/')) return refused('ValidationException', 'alias/ is required')
          if (aliases.some((alias) => alias.AliasName === name)) {
            return refused('AlreadyExistsException', 'An alias with the name already exists')
          }
          const target = findKey(params.TargetKeyId)
          if (!target) return refused('NotFoundException', 'Key not found')
          aliases.push({
            AliasName: name,
            AliasArn: `arn:aws:kms:us-east-1:${ACCOUNT}:${name}`,
            TargetKeyId: target.KeyId,
          })
          return ok({})
        }
        case 'update-alias': {
          const alias = aliases.find((item) => item.AliasName === params.AliasName)
          if (!alias) return refused('NotFoundException', 'Alias not found')
          const target = findKey(params.TargetKeyId)
          if (!target) return refused('NotFoundException', 'Key not found')
          alias.TargetKeyId = target.KeyId
          return ok({})
        }
        case 'delete-alias':
          {
            const index = aliases.findIndex((alias) => alias.AliasName === params.AliasName)
            if (index < 0) return refused('NotFoundException', 'Alias not found')
            aliases.splice(index, 1)
          }
          return ok({})
        case 'get-parameters-for-import':
          if (!key) return refused('NotFoundException', 'Key not found')
          return ok({
            KeyId: key.KeyId,
            ImportToken: 'aW1wb3J0LXRva2Vu',
            PublicKey: 'UHVibGljS2V5',
            ParametersValidTo: 1764604800,
          })
        case 'import-key-material':
          if (!key) return refused('NotFoundException', 'Key not found')
          if (params.ImportToken !== 'aW1wb3J0LXRva2Vu') {
            return refused('InvalidImportTokenException', 'The import token is invalid')
          }
          key.KeyState = 'Enabled'
          key.CurrentKeyMaterialId = '919bf4660a3be774408a5040c29d4602b2257f14e04a049b0c247ebf0b3fe87f'
          return ok({ KeyId: key.KeyId })
        case 'delete-imported-key-material':
          if (!key) return refused('NotFoundException', 'Key not found')
          key.KeyState = 'PendingImport'
          delete key.CurrentKeyMaterialId
          return ok({ KeyId: key.KeyId })
        default:
          return refused('InvalidAction', `unknown action ${sent.operation}`)
      }
    },
  })
  return { posts, keys, aliases }
}

describe('kms', () => {
  it('renders the KMS overview with a Create a key action', async () => {
    kmsFetch()
    renderAt(<App />, ['/kms/home'])

    expect(
      await screen.findByRole('heading', { name: /AWS Key Management Service/ }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create a key' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Customer managed keys' })).toBeTruthy()
  })

  it('lists customer managed keys with aliases, status, type, spec and usage', async () => {
    const { posts } = kmsFetch()
    renderAt(<App />, ['/kms/keys'])

    expect(await screen.findByText(SYM_ID)).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: /Aliases/ })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: /Key ID/ })).toBeTruthy()
    const firstRow = (await screen.findByText(SYM_ID)).closest('tr')
    expect(within(firstRow).getByText('test')).toBeTruthy()
    expect(within(firstRow).getByRole('button', { name: 'Copy key ID' })).toBeTruthy()
    expect(screen.getAllByText('SYMMETRIC_DEFAULT').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Symmetric').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Encrypt and decrypt').length).toBeGreaterThan(0)
    // The AWS managed key is filtered out of the customer managed list.
    expect(screen.queryByText('aws/s3')).toBeNull()
    expect(
      posts.some((post) => post.operation === 'describe-key' && post.params.KeyId === SYM_ID),
    ).toBe(true)
    expect(posts.some((post) => post.operation === 'list-aliases')).toBe(true)
  })

  it('lists AWS managed keys and keeps the shared and custom key store pages honest', async () => {
    kmsFetch()
    const first = renderAt(<App />, ['/kms/aws-managed'])
    expect(await screen.findByText('aws/s3')).toBeTruthy()
    expect(screen.getByText(AWS_ID)).toBeTruthy()
    for (const alias of [
      'aws/rds',
      'aws/lambda',
      'aws/ebs',
      'aws/dynamodb',
      'aws/backup',
    ]) {
      expect(screen.getByText(alias)).toBeTruthy()
    }
    expect(screen.getAllByText('Not available')).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Copy key ID' })).toBeTruthy()
    first.unmount()

    const shared = renderAt(<App />, ['/kms/shared'])
    expect(await screen.findByRole('heading', { name: 'Keys shared with me' })).toBeTruthy()
    expect(screen.getByText('No shared keys')).toBeTruthy()
    shared.unmount()

    const cloudhsm = renderAt(<App />, ['/kms/custom-key-stores/cloudhsm'])
    expect(await screen.findByRole('heading', { name: 'AWS CloudHSM key stores' })).toBeTruthy()
    expect(screen.getByText(/does not implement the custom key store operations/)).toBeTruthy()
    cloudhsm.unmount()

    const external = renderAt(<App />, ['/kms/custom-key-stores/external'])
    expect(await screen.findByRole('heading', { name: 'External key stores' })).toBeTruthy()
    external.unmount()
  })

  it('opens a key with general configuration, policy views and cryptographic configuration', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${SYM_ID}?region=us-east-1`])

    expect(await screen.findByRole('heading', { name: SYM_ID })).toBeTruthy()
    expect(await screen.findByText('General configuration')).toBeTruthy()
    expect(screen.getAllByText('test').length).toBeGreaterThan(0)
    expect(screen.getByText('Enabled')).toBeTruthy()
    expect(screen.getByText('Application key')).toBeTruthy()
    expect(await screen.findByText('jdoe')).toBeTruthy()
    expect(await screen.findByText('s3files')).toBeTruthy()
    expect(screen.getByText('Yes')).toBeTruthy()
    expect(posts.some((post) => post.operation === 'list-key-policies')).toBe(true)
    expect(posts.some((post) => post.operation === 'get-key-policy')).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Policy view (JSON)' }))
    expect(await screen.findByRole('textbox', { name: 'Key policy' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Default view' }))

    await user.click(screen.getByRole('tab', { name: 'Cryptographic configuration' }))
    expect(await screen.findByText('SYMMETRIC_DEFAULT')).toBeTruthy()
    expect(screen.getAllByText('AWS KMS').length).toBeGreaterThan(0)
    expect(screen.getByText('Encrypt and decrypt')).toBeTruthy()
  })

  it('loads an asymmetric public key in the cryptographic configuration', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${ASYM_ID}?region=us-east-1`])

    await screen.findByRole('heading', { name: ASYM_ID })
    expect(posts.some((post) => post.operation === 'get-public-key')).toBe(true)
    await user.click(screen.getByRole('tab', { name: 'Cryptographic configuration' }))
    expect(await screen.findByText('Public key')).toBeTruthy()
    expect(await screen.findByText('MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A')).toBeTruthy()
    expect(screen.getByText('Asymmetric')).toBeTruthy()
    expect(screen.getByText('RSA_2048')).toBeTruthy()
    expect(screen.getByText('Sign and verify')).toBeTruthy()
  })

  it('edits the description and runs the key lifecycle actions', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${SYM_ID}?region=us-east-1`])
    await screen.findByRole('heading', { name: SYM_ID })

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const editDialog = await screen.findByRole('dialog', { name: 'Edit key configuration' })
    const description = within(editDialog).getByLabelText('Description')
    await user.clear(description)
    await user.type(description, 'Updated application key')
    await user.click(within(editDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'update-key-description' &&
            post.params.Description === 'Updated application key',
        ),
      ).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Key actions' }))
    await user.click(await screen.findByText('Disable'))
    await waitFor(() => expect(posts.some((post) => post.operation === 'disable-key')).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Key actions' }))
    await user.click(await screen.findByText('Schedule key deletion'))
    const scheduleDialog = await screen.findByRole('dialog', { name: 'Schedule key deletion' })
    const days = within(scheduleDialog).getByLabelText('Pending window in days')
    await user.clear(days)
    await user.type(days, '7')
    await user.click(within(scheduleDialog).getByRole('button', { name: 'Schedule deletion' }))
    await waitFor(() => {
      const sent = posts.find((post) => post.operation === 'schedule-key-deletion')
      expect(sent?.params).toMatchObject({ KeyId: SYM_ID, PendingWindowInDays: '7' })
    })

    await user.click(screen.getByRole('button', { name: 'Key actions' }))
    await user.click(await screen.findByText('Cancel key deletion'))
    const cancelDialog = await screen.findByRole('dialog', { name: 'Cancel key deletion' })
    await user.click(within(cancelDialog).getByRole('button', { name: 'Confirm' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'cancel-key-deletion')).toBe(true),
    )
  })

  it('keeps the selection after disabling so the key can be scheduled for deletion', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/kms/keys?region=us-east-1'])
    const row = (await screen.findByText(SYM_ID)).closest('tr')
    fireEvent.click(within(row).getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Key actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Disable' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'disable-key')).toBe(true))

    await user.click(await screen.findByRole('button', { name: 'Key actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Schedule key deletion' }))
    const dialog = await screen.findByRole('dialog', { name: 'Schedule key deletion' })
    await user.click(within(dialog).getByRole('button', { name: 'Schedule deletion' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'schedule-key-deletion')).toBe(true),
    )
  })

  it('adds and removes tags and edits the key policy', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${SYM_ID}?region=us-east-1`])
    await screen.findByRole('heading', { name: SYM_ID })

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('env')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    const tagDialog = await screen.findByRole('dialog', { name: 'Add tag' })
    await user.type(within(tagDialog).getByLabelText('Tag key 1'), 'team')
    await user.type(within(tagDialog).getByLabelText('Tag value 1'), 'platform')
    await user.click(within(tagDialog).getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) => post.operation === 'tag-resource' && post.params.Tags === 'team=platform',
        ),
      ).toBe(true),
    )
    const row = (await screen.findByText('env')).closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) => post.operation === 'untag-resource' && post.params.TagKeys === 'env',
        ),
      ).toBe(true),
    )

    await user.click(screen.getByRole('tab', { name: 'Key policy' }))
    await user.click(screen.getByRole('button', { name: 'Edit key policy' }))
    const policyDialog = await screen.findByRole('dialog', { name: 'Edit key policy' })
    const editor = within(policyDialog).getByRole('textbox', { name: 'Key policy (JSON)' })
    const replacement = JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Sid: 'Allow the account',
          Effect: 'Allow',
          Principal: { AWS: ROOT_ARN },
          Action: 'kms:*',
          Resource: '*',
        },
      ],
    })
    fireEvent.change(editor, { target: { value: replacement } })
    await user.click(within(policyDialog).getByRole('button', { name: 'Save policy' }))
    await waitFor(() => {
      const sent = posts.find((post) => post.operation === 'put-key-policy')
      expect(sent?.params.Policy).toBe(replacement)
    })
  })

  it('enables and disables automatic key rotation', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${SYM_ID}?region=us-east-1`])
    await screen.findByRole('heading', { name: SYM_ID })

    await user.click(screen.getByRole('tab', { name: 'Key material and rotations' }))
    expect(await screen.findByText('Automatic key rotation')).toBeTruthy()
    expect(screen.getByText('Rotate now').closest('button').disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Edit key rotation' }))
    const rotationDialog = await screen.findByRole('dialog', { name: 'Edit automatic key rotation' })
    await user.click(within(rotationDialog).getByRole('radio', { name: 'Enabled' }))
    const period = within(rotationDialog).getByLabelText('Rotation period in days')
    await user.clear(period)
    await user.type(period, '180')
    await user.click(within(rotationDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const sent = posts.find((post) => post.operation === 'enable-key-rotation')
      expect(sent?.params).toMatchObject({ KeyId: SYM_ID, RotationPeriodInDays: '180' })
    })
    expect(posts.some((post) => post.operation === 'get-key-rotation-status')).toBe(true)
  })

  it('creates, updates and deletes aliases on a key', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${SYM_ID}?region=us-east-1`])
    await screen.findByRole('heading', { name: SYM_ID })

    await user.click(screen.getByRole('tab', { name: 'Aliases' }))
    expect((await screen.findAllByText('test')).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Create alias' }))
    const createDialog = await screen.findByRole('dialog', { name: 'Create alias' })
    await user.type(within(createDialog).getByLabelText('Alias name'), 'console-key')
    await user.click(within(createDialog).getByRole('button', { name: 'Create alias' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'create-alias' &&
            post.params.AliasName === 'alias/console-key' &&
            post.params.TargetKeyId === SYM_ID,
        ),
      ).toBe(true),
    )

    const createdRow = (await screen.findByText('console-key')).closest('tr')
    await user.click(within(createdRow).getByRole('button', { name: 'Edit' }))
    const updateDialog = await screen.findByRole('dialog', { name: 'Update alias' })
    const target = within(updateDialog).getByLabelText('Target key ID')
    await user.clear(target)
    await user.type(target, ASYM_ID)
    await user.click(within(updateDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const sent = posts.find((post) => post.operation === 'update-alias')
      expect(sent?.params).toMatchObject({
        AliasName: 'alias/console-key',
        TargetKeyId: ASYM_ID,
      })
    })

    await user.click(screen.getByRole('button', { name: 'Create alias' }))
    const again = await screen.findByRole('dialog', { name: 'Create alias' })
    await user.type(within(again).getByLabelText('Alias name'), 'doomed-alias')
    await user.click(within(again).getByRole('button', { name: 'Create alias' }))
    const doomedRow = (await screen.findByText('doomed-alias')).closest('tr')
    await user.click(within(doomedRow).getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const deleteDialog = await screen.findByRole('dialog', { name: 'Delete alias' })
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'delete-alias' &&
            post.params.AliasName === 'alias/doomed-alias',
        ),
      ).toBe(true),
    )
  })

  it('imports and deletes key material on an external key', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${EXTERNAL_ID}?region=us-east-1`])
    await screen.findByRole('heading', { name: EXTERNAL_ID })
    expect(await screen.findByText('PendingImport')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Key material and rotations' }))
    expect(await screen.findByText(/This key is pending import/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Import key material' }))
    const dialog = await screen.findByRole('dialog', { name: 'Import key material' })
    await user.click(within(dialog).getByRole('button', { name: 'Get parameters for import' }))
    const material = await within(dialog).findByLabelText('Encrypted key material (base64)')
    await user.type(material, 'd3JhcHBlZA==')
    await user.click(within(dialog).getByRole('button', { name: 'Import key material' }))
    await waitFor(() => {
      const sent = posts.find((post) => post.operation === 'import-key-material')
      expect(sent?.params).toMatchObject({
        KeyId: EXTERNAL_ID,
        ImportToken: 'aW1wb3J0LXRva2Vu',
        EncryptedKeyMaterial: 'd3JhcHBlZA==',
        ExpirationModel: 'KEY_MATERIAL_DOES_NOT_EXPIRE',
      })
    })
    expect(posts.some((post) => post.operation === 'get-parameters-for-import')).toBe(true)

    await user.click(
      await screen.findByRole('button', { name: 'Delete current key material' }),
    )
    const deleteDialog = await screen.findByRole('dialog', { name: 'Delete current key material' })
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete key material' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-imported-key-material')).toBe(true),
    )
  })

  it('creates and revokes a grant on a key', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${SYM_ID}?region=us-east-1`])
    await screen.findByRole('heading', { name: SYM_ID })

    await user.click(screen.getByRole('tab', { name: 'Grants' }))
    await user.click(await screen.findByRole('button', { name: 'Create grant' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create grant' })
    await user.type(
      within(dialog).getByLabelText('Grantee principal'),
      `arn:aws:iam::${ACCOUNT}:role/s3files`,
    )
    await user.type(within(dialog).getByLabelText('Operations'), 'Encrypt, Decrypt')
    await user.type(within(dialog).getByLabelText('Grant name'), 'console-grant')
    await user.click(within(dialog).getByRole('button', { name: 'Create grant' }))
    await waitFor(() => {
      const sent = posts.find((post) => post.operation === 'create-grant')
      expect(sent?.params).toMatchObject({
        KeyId: SYM_ID,
        GranteePrincipal: `arn:aws:iam::${ACCOUNT}:role/s3files`,
        Operations: 'Encrypt, Decrypt',
        Name: 'console-grant',
      })
    })
    const row = (await screen.findByText('console-grant')).closest('tr')
    expect(row).toBeTruthy()

    await user.click(within(row).getByRole('button', { name: 'Revoke' }))
    const revokeDialog = await screen.findByRole('dialog', { name: 'Revoke grant' })
    await user.click(within(revokeDialog).getByRole('button', { name: 'Revoke' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'revoke-grant')).toBe(true))
  })

  it('retires a grant on a key', async () => {
    const { posts } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/kms/keys/${SYM_ID}?region=us-east-1`])
    await screen.findByRole('heading', { name: SYM_ID })

    await user.click(screen.getByRole('tab', { name: 'Grants' }))
    await user.click(await screen.findByRole('button', { name: 'Create grant' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create grant' })
    await user.type(
      within(dialog).getByLabelText('Grantee principal'),
      `arn:aws:iam::${ACCOUNT}:role/s3files`,
    )
    await user.type(within(dialog).getByLabelText('Operations'), 'Encrypt')
    await user.type(within(dialog).getByLabelText('Grant name'), 'console-retire')
    await user.click(within(dialog).getByRole('button', { name: 'Create grant' }))
    const row = (await screen.findByText('console-retire')).closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Retire' }))
    const retireDialog = await screen.findByRole('dialog', { name: 'Retire grant' })
    await user.click(within(retireDialog).getByRole('button', { name: 'Retire' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'retire-grant')).toBe(true))
  })

  it('walks the six-step Create key wizard and creates the key with its alias, tags and policy', async () => {
    const { posts, keys } = kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/kms/create'])

    expect(await screen.findByRole('heading', { name: 'Create key' })).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: /Multi-Region key/ }))
    await user.click(screen.getByRole('button', { name: 'Next' }))

    await user.type(await screen.findByLabelText('Alias'), 'console-key')
    await user.type(screen.getByLabelText('Description'), 'Created by the console wizard')
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    await user.type(screen.getByLabelText('Tag key 1'), 'env')
    await user.type(screen.getByLabelText('Tag value 1'), 'dev')
    await user.click(screen.getByRole('button', { name: 'Next' }))

    const adminRow = (await screen.findByText('s3files')).closest('tr')
    await user.click(within(adminRow).getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Next' }))

    const userRow = (await screen.findByText('lambda-role')).closest('tr')
    await user.click(within(userRow).getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Add another AWS account' }))
    await user.type(screen.getByLabelText('AWS account ID 1'), '222222222222')
    await user.click(screen.getByRole('button', { name: 'Next' }))

    const policyEditor = await screen.findByRole('textbox', { name: 'Key policy (JSON)' })
    expect(policyEditor.value).toContain('Allow access for Key Administrators')
    expect(policyEditor.value).toContain('arn:aws:iam::222222222222:root')
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(await screen.findByRole('heading', { name: 'Review' })).toBeTruthy()
    expect(screen.getByText('Multi-Region key')).toBeTruthy()
    expect(screen.getByText('console-key')).toBeTruthy()
    expect(screen.getByText('Created by the console wizard')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Finish' }))

    expect(await screen.findByRole('heading', { name: /created-/ })).toBeTruthy()
    const created = posts.find((post) => post.operation === 'create-key')
    expect(created.params).toMatchObject({
      KeyUsage: 'ENCRYPT_DECRYPT',
      KeySpec: 'SYMMETRIC_DEFAULT',
      MultiRegion: 'true',
      Description: 'Created by the console wizard',
      Tags: 'env=dev',
    })
    expect(created.params.Policy).toContain('Allow access for Key Administrators')
    const alias = posts.find((post) => post.operation === 'create-alias')
    const createdKey = keys.find((entry) => entry.Description === 'Created by the console wizard')
    expect(createdKey).toBeTruthy()
    expect(alias.params).toMatchObject({
      AliasName: 'alias/console-key',
      TargetKeyId: createdKey.KeyId,
    })
  })

  it('can switch key type and usage to HMAC and asymmetric specs in the wizard', async () => {
    kmsFetch()
    const user = userEvent.setup()
    renderAt(<App />, ['/kms/create'])
    await screen.findByRole('heading', { name: 'Create key' })

    await user.click(screen.getByRole('radio', { name: /Generate and verify MAC/ }))
    expect(await screen.findByText('HMAC_224')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Key spec/ }))
    await user.click(await screen.findByRole('option', { name: 'HMAC_512' }))
    expect(screen.getByText('HMAC_512')).toBeTruthy()

    await user.click(screen.getByRole('radio', { name: /Asymmetric/ }))
    expect(await screen.findByText('Sign and verify')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Key spec/ }))
    await user.click(await screen.findByRole('option', { name: 'ECC_NIST_P256' }))
    expect(screen.getByText('ECC_NIST_P256')).toBeTruthy()
  })
})
