// AWS Key Management Service: the overview, customer and AWS managed keys, a key's
// policy, cryptographic configuration, tags, rotation, aliases and grants, and the
// six-step Create key wizard.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import CloudscapeModal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import KeyValueEditor from '../components/KeyValueEditor'
import { emptyTagRows, filledTagRows, tagRowsToText } from '../tags'
import { PolicyEditor, PolicyView } from '../components/PolicyEditor'
import { useBrowseRows } from '../components/ResourcePicker'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { policyProblem, policyStatements } from '../policy'

const SERVICE = 'kms'
const HMAC_SPECS = ['HMAC_224', 'HMAC_256', 'HMAC_384', 'HMAC_512']
const SYMMETRIC_SPECS = ['SYMMETRIC_DEFAULT', ...HMAC_SPECS]
const AWS_MANAGED_S3_ALIAS = 'alias/aws/s3'
// The AWS managed keys AWS's console lists; the emulator only creates aws/s3 on first use.
const AWS_MANAGED_ALIASES = [
  'aws/s3',
  'aws/rds',
  'aws/lambda',
  'aws/ebs',
  'aws/dynamodb',
  'aws/backup',
]

const USAGE_OPTIONS = {
  symmetric: [
    {
      value: 'ENCRYPT_DECRYPT',
      label: 'Encrypt and decrypt',
      description: 'A single key used for encrypting and decrypting data.',
    },
    {
      value: 'GENERATE_VERIFY_MAC',
      label: 'Generate and verify MAC',
      description: 'Use the key only to generate and verify hash-based message authentication codes (HMAC).',
    },
  ],
  asymmetric: [
    {
      value: 'SIGN_VERIFY',
      label: 'Sign and verify',
      description: 'A public and private key pair for signing and verification.',
    },
    {
      value: 'ENCRYPT_DECRYPT',
      label: 'Encrypt and decrypt',
      description: 'A public and private key pair for encrypting and decrypting data.',
    },
    {
      value: 'KEY_AGREEMENT',
      label: 'Key agreement',
      description: 'Key pairs for deriving shared secrets.',
    },
  ],
}

const SPECS_BY_USAGE = {
  ENCRYPT_DECRYPT: ['RSA_2048', 'RSA_3072', 'RSA_4096'],
  SIGN_VERIFY: [
    'RSA_2048',
    'RSA_3072',
    'RSA_4096',
    'ECC_NIST_P256',
    'ECC_NIST_P384',
    'ECC_NIST_P521',
    'ECC_SECG_P256K1',
    'ECC_NIST_EDWARDS25519',
  ],
  KEY_AGREEMENT: ['ECC_NIST_P256', 'ECC_NIST_P384', 'ECC_NIST_P521'],
  GENERATE_VERIFY_MAC: HMAC_SPECS,
}

const STEPS = [
  'Configure key',
  'Add labels',
  'Define key administrative permissions',
  'Define key usage permissions',
  'Edit key policy',
  'Review',
]

// A refusal from the emulator is a result on these pages: read `ok` rather than catching the status.
const run = (payload) => api.exec(payload, { keepErrors: true })

function payloadOf(answer) {
  try {
    return JSON.parse(answer.body || '{}')
  } catch {
    return {}
  }
}

function reply(answer, what) {
  if (answer.ok) return null
  return `Could not ${what}: ${answer.error || `HTTP ${answer.status || 0}`}.`
}

function text(value) {
  return value === undefined || value === null || value === '' ? '\u2014' : String(value)
}

function stamp(seconds) {
  const number = Number(seconds)
  if (!number) return '\u2014'
  const millis = number < 1e12 ? number * 1000 : number
  return `${new Date(millis).toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

function cap(value) {
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`
}

function fullAlias(value) {
  const name = String(value || '').trim()
  if (!name) return ''
  return name.startsWith('alias/') ? name : `alias/${name}`
}

function aliasShown(name) {
  return String(name || '').replace(/^alias\//, '')
}

function isSymmetricSpec(spec) {
  return SYMMETRIC_SPECS.includes(spec || 'SYMMETRIC_DEFAULT')
}

function keyTypeLabel(meta) {
  return isSymmetricSpec(meta?.KeySpec) ? 'Symmetric' : 'Asymmetric'
}

function usageLabel(value) {
  return (
    {
      ENCRYPT_DECRYPT: 'Encrypt and decrypt',
      SIGN_VERIFY: 'Sign and verify',
      GENERATE_VERIFY_MAC: 'Generate and verify MAC',
      KEY_AGREEMENT: 'Key agreement',
      ENCAPSULATE_DECAPSULATE: 'Encapsulate and decapsulate',
    }[value] || text(value)
  )
}

function originLabel(value) {
  return (
    {
      AWS_KMS: 'AWS KMS',
      EXTERNAL: 'External',
      AWS_CLOUDHSM: 'AWS CloudHSM key store',
      EXTERNAL_KEY_STORE: 'External key store',
    }[value] || text(value)
  )
}

function stateType(value) {
  if (value === 'Enabled') return 'success'
  if (value === 'Disabled') return 'stopped'
  if (value === 'PendingDeletion' || value === 'PendingReplicaDeletion') return 'error'
  if (value === 'PendingImport') return 'warning'
  return 'in-progress'
}

function regionalityLabel(meta) {
  return meta?.MultiRegion ? 'Multi-Region' : 'Single-Region'
}

function keyIdOf(answer) {
  return payloadOf(answer).KeyMetadata?.KeyId || ''
}

function useFlash() {
  const [flash, setFlash] = useState([])
  const add = useCallback((type, content) => {
    const id = `flash-${Date.now()}-${Math.random().toString(16).slice(2)}`
    setFlash((all) => [
      ...all,
      {
        id,
        type,
        content,
        dismissible: true,
        onDismiss: () => setFlash((items) => items.filter((item) => item.id !== id)),
      },
    ])
  }, [])
  return [flash, add]
}

// A closed Cloudscape modal stays in the DOM; this wrapper unmounts it instead.
function Modal({ visible, children, ...props }) {
  if (!visible) return null
  return (
    <CloudscapeModal visible {...props}>
      {children}
    </CloudscapeModal>
  )
}

function kmsBreadcrumbs(region, ...rest) {
  const home = `/kms/home?region=${region}`
  return [{ text: 'KMS', href: home }, ...rest]
}

async function fetchPages(account, region, operation, collection, params = {}) {
  const items = []
  let marker = ''
  for (let page = 0; page < 100; page += 1) {
    const answer = await run({
      account,
      region,
      service: SERVICE,
      operation,
      params: marker ? { ...params, Marker: marker } : params,
    })
    if (!answer.ok) {
      return { ok: false, error: reply(answer, `read ${collection}`) || 'HTTP error', items: [] }
    }
    const payload = payloadOf(answer)
    items.push(...(payload[collection] || []))
    if (!payload.Truncated || !payload.NextMarker) break
    marker = payload.NextMarker
  }
  return { ok: true, items }
}

async function loadKeyRows(account, region) {
  const keysAnswer = await fetchPages(account, region, 'list-keys', 'Keys')
  if (!keysAnswer.ok) return { ok: false, error: keysAnswer.error, rows: [] }
  const aliasesAnswer = await fetchPages(account, region, 'list-aliases', 'Aliases')
  const aliases = aliasesAnswer.ok ? aliasesAnswer.items : []
  const described = await Promise.all(
    keysAnswer.items.map((entry) =>
      run({
        account,
        region,
        service: SERVICE,
        operation: 'describe-key',
        params: { KeyId: entry.KeyId },
      }),
    ),
  )
  const rows = keysAnswer.items.map((entry, index) => {
    const answer = described[index]
    const meta = answer.ok ? payloadOf(answer).KeyMetadata || {} : {}
    const keyId = meta.KeyId || entry.KeyId
    const keyAliases = aliases
      .filter((alias) => alias.TargetKeyId === keyId)
      .map((alias) => alias.AliasName)
    return {
      ...meta,
      KeyId: keyId,
      KeyArn: meta.Arn || entry.KeyArn || '',
      AliasList: keyAliases,
      AliasText: keyAliases.length
        ? keyAliases.map(aliasShown).join(', ')
        : '\u2014',
    }
  })
  return { ok: true, rows }
}

function principalsFromStatement(statement) {
  const principal = statement?.Principal
  if (!principal || typeof principal !== 'object') return []
  const aws = principal.AWS
  const values = Array.isArray(aws) ? aws : aws ? [aws] : []
  return values
    .map((value) => String(value).trim())
    .filter((value) => value && value !== '*')
    .map((arn) => {
      const kind = arn.includes(':role/')
        ? 'Role'
        : arn.includes(':user/')
          ? 'User'
          : arn.includes(':root')
            ? 'Account'
            : 'Principal'
      const name =
        kind === 'Role' || kind === 'User'
          ? arn.slice(arn.lastIndexOf('/') + 1)
          : kind === 'Account'
            ? arn.split(':')[4] || arn
            : arn
      return { arn, name, type: kind }
    })
}

function policyViewOf(policy, ownAccount) {
  const result = {
    admins: [],
    users: [],
    accounts: [],
    allowDelete: false,
    error: '',
  }
  let doc
  try {
    doc = JSON.parse(policy || '')
  } catch {
    result.error = 'The key policy is not valid JSON.'
    return result
  }
  const statements = policyStatements(doc)
  const seen = new Set()
  const add = (bucket, entry) => {
    const key = `${bucket}:${entry.arn}`
    if (seen.has(key)) return
    seen.add(key)
    result[bucket].push(entry)
  }
  for (const statement of statements) {
    if (!statement || typeof statement !== 'object') continue
    const actions = Array.isArray(statement.Action)
      ? statement.Action.map(String)
      : statement.Action
        ? [String(statement.Action)]
        : []
    const sid = String(statement.Sid || '')
    if (/enable iam user permissions/i.test(sid) || actions.includes('kms:*')) continue
    const principals = principalsFromStatement(statement)
    if (!principals.length) continue
    const attachmentOnly =
      actions.some((action) => /^kms:(CreateGrant|ListGrants|RevokeGrant)$/i.test(action)) &&
      !actions.some((action) =>
        /^kms:(Encrypt|Decrypt|Sign|Verify|Generate|DescribeKey)/i.test(action),
      )
    if (attachmentOnly) continue
    const isAdmin =
      /admin/i.test(sid) ||
      actions.some((action) =>
        /^kms:(Create\*|Put\*|Update\*|Enable\*|Disable\*|Revoke\*|ScheduleKeyDeletion|CancelKeyDeletion)$/i.test(
          action,
        ),
      )
    if (isAdmin && actions.some((action) => /ScheduleKeyDeletion/i.test(action))) {
      result.allowDelete = true
    }
    for (const principal of principals) {
      const accountId = principal.arn.includes(':root') ? principal.arn.split(':')[4] : ''
      if (principal.type === 'Account' && accountId && accountId !== ownAccount) {
        add('accounts', principal)
      } else if (isAdmin) {
        add('admins', principal)
      } else {
        add('users', principal)
      }
    }
  }
  return result
}

function principalList(values) {
  const items = [...new Set(values.filter(Boolean))]
  if (!items.length) return null
  return items.length === 1 ? items[0] : items
}

function usageActions(keyUsage, keyType) {
  if (keyUsage === 'SIGN_VERIFY') {
    return ['kms:Sign', 'kms:Verify', 'kms:GetPublicKey', 'kms:DescribeKey']
  }
  if (keyUsage === 'GENERATE_VERIFY_MAC') {
    return ['kms:GenerateMac', 'kms:VerifyMac', 'kms:DescribeKey']
  }
  if (keyUsage === 'KEY_AGREEMENT') {
    return ['kms:DeriveSharedSecret', 'kms:DescribeKey']
  }
  if (keyType === 'asymmetric') {
    return ['kms:Encrypt', 'kms:Decrypt', 'kms:ReEncrypt*', 'kms:GenerateDataKey*', 'kms:DescribeKey']
  }
  return ['kms:Encrypt', 'kms:Decrypt', 'kms:ReEncrypt*', 'kms:GenerateDataKey*', 'kms:DescribeKey']
}

function buildDefaultPolicy({
  account,
  keyType,
  keyUsage,
  administrators,
  users,
  accounts,
  allowDelete,
}) {
  const statements = [
    {
      Sid: 'Enable IAM User Permissions',
      Effect: 'Allow',
      Principal: { AWS: `arn:aws:iam::${account}:root` },
      Action: 'kms:*',
      Resource: '*',
    },
  ]
  const arnOf = (entry) => entry?.detail?.arn || entry?.arn || ''
  const adminPrincipals = principalList(administrators.map(arnOf).filter(Boolean))
  if (adminPrincipals) {
    const actions = [
      'kms:Create*',
      'kms:Describe*',
      'kms:Enable*',
      'kms:List*',
      'kms:Put*',
      'kms:Update*',
      'kms:Revoke*',
      'kms:Disable*',
      'kms:Get*',
      'kms:Delete*',
      'kms:TagResource',
      'kms:UntagResource',
    ]
    if (allowDelete) actions.push('kms:ScheduleKeyDeletion', 'kms:CancelKeyDeletion')
    statements.push({
      Sid: 'Allow access for Key Administrators',
      Effect: 'Allow',
      Principal: { AWS: adminPrincipals },
      Action: actions,
      Resource: '*',
    })
  }
  const userPrincipals = principalList(users.map(arnOf).filter(Boolean))
  if (userPrincipals) {
    statements.push({
      Sid: 'Allow use of the key',
      Effect: 'Allow',
      Principal: { AWS: userPrincipals },
      Action: usageActions(keyUsage, keyType),
      Resource: '*',
    })
    statements.push({
      Sid: 'Allow attachment of persistent resources',
      Effect: 'Allow',
      Principal: { AWS: userPrincipals },
      Action: ['kms:CreateGrant', 'kms:ListGrants', 'kms:RevokeGrant'],
      Resource: '*',
      Condition: { Bool: { 'kms:GrantIsForAWSResource': 'true' } },
    })
  }
  const accountPrincipals = principalList(
    accounts
      .map((entry) => String(entry || '').trim())
      .filter(Boolean)
      .map((accountId) => `arn:aws:iam::${accountId}:root`),
  )
  if (accountPrincipals) {
    statements.push({
      Sid: 'Allow use by other AWS accounts',
      Effect: 'Allow',
      Principal: { AWS: accountPrincipals },
      Action: usageActions(keyUsage, keyType),
      Resource: '*',
    })
  }
  return JSON.stringify(
    {
      Version: '2012-10-17',
      Id: 'key-console-policy-1',
      Statement: statements,
    },
    null,
    2,
  )
}

function optionFor(options, value) {
  return options.find((option) => option.value === value) || null
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

export function KMSHome() {
  const navigate = useNavigate()
  const { region } = useSession()
  return (
    <Shell
      activeHref="/kms/home"
      breadcrumbs={kmsBreadcrumbs(region, { text: 'Overview' })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Easily create keys and control encryption across AWS and beyond."
          >
            AWS Key Management Service (KMS)
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/kms/create?region=${region}`)}
                  >
                    Create a key
                  </Button>
                }
              >
                Get started
              </Header>
            }
          >
            <SpaceBetween size="m">
              <Box>
                KMS lets you create and manage the keys that protect your data and the
                keys other AWS services use on your behalf. A key lives in one Region and
                the console reads the Region in the top bar.
              </Box>
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => navigate(`/kms/keys?region=${region}`)}>
                  Customer managed keys
                </Button>
                <Button onClick={() => navigate(`/kms/aws-managed?region=${region}`)}>
                  AWS managed keys
                </Button>
                <Button onClick={() => navigate(`/kms/shared?region=${region}`)}>
                  Keys shared with me
                </Button>
              </SpaceBetween>
            </SpaceBetween>
          </Container>
          <Container header={<Header variant="h2">How it works</Header>}>
            <SpaceBetween size="m">
              <Box>
                A customer managed key is a record with a key policy, optional aliases,
                tags and rotation settings. Creating one is a wizard: choose the key type,
                usage and key spec, add an alias and description, then set who may
                administer and use the key.
              </Box>
              <Box>
                Symmetric keys encrypt and decrypt with a key-derived pad in the emulator;
                asymmetric signing, MACs and imported material use the real primitives.
                Grants are stored and listed but not evaluated, and Multi-Region keys share
                their material between Regions.
              </Box>
            </SpaceBetween>
          </Container>
          <Container header={<Header variant="h2">Benefits and features</Header>}>
            <ColumnLayout columns={2} variant="text-grid">
              <Box>
                <Box variant="awsui-key-label">Centralised key management</Box>
                One place to create, rotate, disable and schedule deletion of keys.
              </Box>
              <Box>
                <Box variant="awsui-key-label">Key policies and grants</Box>
                Edit the JSON key policy and manage grants for AWS services and principals.
              </Box>
              <Box>
                <Box variant="awsui-key-label">Built-in auditing records</Box>
                Every key carries its creation date, state, aliases and tags.
              </Box>
              <Box>
                <Box variant="awsui-key-label">Imported key material</Box>
                Bring your own material to an external-origin key through the wrap-and-import
                flow.
              </Box>
            </ColumnLayout>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function KMSCustomerKeys() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [modal, setModal] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingWindow, setPendingWindow] = useState('30')
  const [tagRows, setTagRows] = useState(emptyTagRows())

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const result = await loadKeyRows(account, region)
      if (!result.ok) {
        setError(result.error || 'HTTP error')
        setRows([])
      } else {
        const nextRows = result.rows.filter((entry) => entry.KeyManager !== 'AWS')
        setRows(nextRows)
        setSelected((current) =>
          current
            .map((item) => nextRows.find((row) => row.KeyId === item.KeyId))
            .filter(Boolean),
        )
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  const open = (item) =>
    navigate(`/kms/keys/${encodeURIComponent(item.KeyId)}?region=${region}`)

  const apply = async (operation, buildParams, what) => {
    if (!selected.length || busy) return
    setBusy(true)
    try {
      let failed = 0
      for (const item of selected) {
        const answer = await run({
          account,
          region,
          service: SERVICE,
          operation,
          params: buildParams(item),
        })
        if (!answer.ok) {
          failed += 1
          addFlash('error', reply(answer, what) || `Could not ${what}.`)
        }
      }
      if (!failed) {
        addFlash('success', `${cap(what)}${selected.length > 1 ? ` for ${selected.length} keys` : ''}.`)
      }
      setModal('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const addTags = async () => {
    if (!filledTagRows(tagRows).length || !selected.length) return
    await apply(
      'tag-resource',
      (item) => ({ KeyId: item.KeyId, Tags: tagRowsToText(tagRows) }),
      'add the tags',
    )
    setTagRows(emptyTagRows())
  }

  const states = selected.map((item) => item.KeyState)
  const allEnabled = states.length > 0 && states.every((state) => state === 'Enabled')
  const allDisabled = states.length > 0 && states.every((state) => state === 'Disabled')
  const nothingDeleting = states.length > 0 && states.every((state) => !['PendingDeletion', 'PendingReplicaDeletion'].includes(state))
  const somethingDeleting = states.length > 0 && states.every((state) => ['PendingDeletion', 'PendingReplicaDeletion'].includes(state))
  const canDeleteMaterial =
    selected.length > 0 &&
    selected.every(
      (item) =>
        item.Origin === 'EXTERNAL' &&
        item.KeyState !== 'PendingImport' &&
        item.KeyState !== 'PendingDeletion',
    )

  const actionItems = [
    { id: 'enable', text: 'Enable', disabled: !allDisabled },
    { id: 'disable', text: 'Disable', disabled: !allEnabled },
    { id: 'schedule', text: 'Schedule key deletion', disabled: !nothingDeleting },
    { id: 'cancel', text: 'Cancel key deletion', disabled: !somethingDeleting },
    { id: 'delete-material', text: 'Delete current key material', disabled: !canDeleteMaterial },
    { id: 'tags', text: 'Add or edit tags', disabled: selected.length === 0 },
  ]

  const onItemClick = ({ detail }) => {
    if (detail.id === 'enable') {
      apply('enable-key', (item) => ({ KeyId: item.KeyId }), 'enable the key')
    } else if (detail.id === 'disable') {
      apply('disable-key', (item) => ({ KeyId: item.KeyId }), 'disable the key')
    } else if (detail.id === 'schedule') {
      setPendingWindow('30')
      setModal('schedule')
    } else if (detail.id === 'cancel') {
      setModal('cancel')
    } else if (detail.id === 'delete-material') {
      setModal('delete-material')
    } else if (detail.id === 'tags') {
      setTagRows(emptyTagRows())
      setModal('tags')
    }
  }

  return (
    <Shell
      activeHref="/kms/keys"
      breadcrumbs={kmsBreadcrumbs(region, { text: 'Customer managed keys' })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Keys this account owns in the selected Region."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <ButtonDropdown
                  disabled={selected.length === 0}
                  items={actionItems}
                  onItemClick={onItemClick}
                >
                  Key actions
                </ButtonDropdown>
                <Button
                  variant="primary"
                  onClick={() => navigate(`/kms/create?region=${region}`)}
                >
                  Create key
                </Button>
              </SpaceBetween>
            }
          >
            Customer managed keys
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read keys">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="kms-customer-keys"
            items={rows}
            paginated
            itemNoun="keys"
            preferencesTitle="Key preferences"
            filterPlaceholder="Filter keys by properties or tags"
            loading={loading}
            loadingText="Reading keys"
            trackBy={(item) => item.KeyId}
            selectionType="multi"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              {
                id: 'aliases',
                header: 'Aliases',
                cell: (item) =>
                  item.AliasList?.length ? (
                    <Button variant="inline-link" onClick={() => open(item)}>
                      {item.AliasText}
                    </Button>
                  ) : (
                    <Box color="text-body-secondary">{'\u2014'}</Box>
                  ),
                sortingField: 'AliasText',
              },
              {
                id: 'keyId',
                header: 'Key ID',
                cell: (item) => (
                  <span className="arn-value">
                    <CopyToClipboard
                      variant="icon"
                      textToCopy={item.KeyId}
                      copyButtonAriaLabel="Copy key ID"
                      copySuccessText="Key ID copied"
                      copyErrorText="Could not copy the key ID"
                    />
                    <Button variant="inline-link" onClick={() => open(item)}>
                      {item.KeyId}
                    </Button>
                  </span>
                ),
                sortingField: 'KeyId',
              },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={stateType(item.KeyState)}>
                    {text(item.KeyState)}
                  </StatusIndicator>
                ),
                sortingField: 'KeyState',
                width: 180,
              },
              {
                id: 'keyType',
                header: 'Key type',
                cell: (item) => keyTypeLabel(item),
                sortingValue: (item) => keyTypeLabel(item),
                width: 140,
              },
              {
                id: 'keySpec',
                header: 'Key spec',
                cell: (item) => text(item.KeySpec),
                sortingField: 'KeySpec',
                width: 200,
              },
              {
                id: 'keyUsage',
                header: 'Key usage',
                cell: (item) => usageLabel(item.KeyUsage),
                sortingValue: (item) => usageLabel(item.KeyUsage),
                width: 180,
              },
            ]}
            header={<Header counter={`(${rows.length})`}>Customer managed keys</Header>}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">
                    No customer managed keys in this account and Region yet.
                  </Box>
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/kms/create?region=${region}`)}
                  >
                    Create key
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={modal === 'schedule'}
        onDismiss={() => setModal('')}
        header="Schedule key deletion"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  apply(
                    'schedule-key-deletion',
                    (item) => ({ KeyId: item.KeyId, PendingWindowInDays: pendingWindow }),
                    'schedule key deletion',
                  )
                }
              >
                Schedule deletion
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Schedule deletion for {selected.length} selected key(s)? A key in
            PendingDeletion is disabled immediately and deleted when the window ends.
          </Box>
          <FormField
            label="Pending window in days"
            description="Between 7 and 30 days."
          >
            <Input
              type="number"
              value={pendingWindow}
              onChange={({ detail }) => setPendingWindow(detail.value)}
              ariaLabel="Pending window in days"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'cancel'}
        onDismiss={() => setModal('')}
        header="Cancel key deletion"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  apply(
                    'cancel-key-deletion',
                    (item) => ({ KeyId: item.KeyId }),
                    'cancel key deletion',
                  )
                }
              >
                Confirm
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>Cancel the scheduled deletion of the selected key(s)?</Box>
      </Modal>

      <Modal
        visible={modal === 'delete-material'}
        onDismiss={() => setModal('')}
        header="Delete current key material"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  apply(
                    'delete-imported-key-material',
                    (item) => ({ KeyId: item.KeyId }),
                    'delete the imported key material',
                  )
                }
              >
                Delete key material
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>
          Delete the imported key material for the selected key(s)? Each key moves to
          PendingImport and is disabled until material is imported again.
        </Box>
      </Modal>

{modal === 'tags' && (
      <Modal
        visible={modal === 'tags'}
        onDismiss={() => setModal('')}
        header="Add or edit tags"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!filledTagRows(tagRows).length}
                onClick={addTags}
              >
                Save tag
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <KeyValueEditor items={tagRows} onChange={setTagRows} noun="Tag" />
          <Box color="text-body-secondary">
            Each tag is added to every selected key; an existing tag with the same key is updated.
          </Box>
        </SpaceBetween>
      </Modal>
)}
    </Shell>
  )
}

export function KMSAwsManagedKeys() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      // DescribeKey of alias/aws/s3 creates the account's AWS managed S3 key on first use, as AWS does.
      await run({
        account,
        region,
        service: SERVICE,
        operation: 'describe-key',
        params: { KeyId: AWS_MANAGED_S3_ALIAS },
      })
      const result = await loadKeyRows(account, region)
      if (!result.ok) {
        setError(result.error || 'HTTP error')
        setRows([])
      } else {
        const live = result.rows.filter((entry) => entry.KeyManager === 'AWS')
        const byAlias = new Map()
        for (const row of live) {
          for (const alias of row.AliasList || []) byAlias.set(aliasShown(alias), row)
        }
        const merged = AWS_MANAGED_ALIASES.map((alias) => {
          const row = byAlias.get(alias)
          if (row) return row
          return {
            KeyId: '',
            AliasText: alias,
            AliasList: [alias],
            KeyState: 'Unavailable',
            unavailable: true,
          }
        })
        const extra = live.filter(
          (row) =>
            !(row.AliasList || []).some((alias) => AWS_MANAGED_ALIASES.includes(aliasShown(alias))),
        )
        setRows([...merged, ...extra])
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  const open = (item) =>
    navigate(`/kms/keys/${encodeURIComponent(item.KeyId)}?region=${region}`)

  return (
    <Shell
      activeHref="/kms/aws-managed"
      breadcrumbs={kmsBreadcrumbs(region, { text: 'AWS managed keys' })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Keys AWS creates and manages in this account and Region on behalf of services."
            actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={load} />}
          >
            AWS managed keys
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert type="error" header="Could not read AWS managed keys">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="kms-aws-managed-keys"
            items={rows}
            paginated={false}
            itemNoun="keys"
            preferencesTitle="Key preferences"
            filterPlaceholder="Filter keys by properties or tags"
            loading={loading}
            loadingText="Reading keys"
            trackBy={(item) => item.KeyId}
            columnDefinitions={[
              {
                id: 'aliases',
                header: 'Aliases',
                cell: (item) =>
                  item.KeyId ? (
                    <Button variant="inline-link" onClick={() => open(item)}>
                      {item.AliasText || '\u2014'}
                    </Button>
                  ) : (
                    <Box color="text-body-secondary">{item.AliasText}</Box>
                  ),
                sortingField: 'AliasText',
              },
              {
                id: 'keyId',
                header: 'Key ID',
                cell: (item) =>
                  item.KeyId ? (
                    <span className="arn-value">
                      <CopyToClipboard
                        variant="icon"
                        textToCopy={item.KeyId}
                        copyButtonAriaLabel="Copy key ID"
                        copySuccessText="Key ID copied"
                        copyErrorText="Could not copy the key ID"
                      />
                      <Button variant="inline-link" onClick={() => open(item)}>
                        {item.KeyId}
                      </Button>
                    </span>
                  ) : (
                    <Box color="text-body-secondary">{'\u2014'}</Box>
                  ),
                sortingField: 'KeyId',
              },
              {
                id: 'status',
                header: 'Status',
                cell: (item) =>
                  item.unavailable ? (
                    <StatusIndicator type="stopped">Not available</StatusIndicator>
                  ) : (
                    <StatusIndicator type={stateType(item.KeyState)}>
                      {text(item.KeyState)}
                    </StatusIndicator>
                  ),
                sortingField: 'KeyState',
                width: 180,
              },
            ]}
            header={<Header counter={`(${rows.length})`}>AWS managed keys</Header>}
            empty={
              <Box textAlign="center">
                No AWS managed keys in this account and Region yet. They appear when a
                service such as S3 uses one.
              </Box>
            }
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function KMSSharedKeys() {
  const { region } = useSession()
  return (
    <Shell
      activeHref="/kms/shared"
      breadcrumbs={kmsBreadcrumbs(region, { text: 'Keys shared with me' })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Keys other AWS accounts have shared with this account through AWS Resource Access Manager."
          >
            Keys shared with me
          </Header>
        }
      >
        <Container>
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box variant="h3">No shared keys</Box>
              <Box color="text-body-secondary">
                Keys appear in this list after another AWS account shares them with you
                through AWS RAM. The emulator does not model resource shares, so this list
                stays empty.
              </Box>
            </SpaceBetween>
          </Box>
        </Container>
      </ContentLayout>
    </Shell>
  )
}

function KeyStoreEmpty({ title, description, href, linkText }) {
  const { region } = useSession()
  const navigate = useNavigate()
  return (
    <Shell
      activeHref={href}
      breadcrumbs={kmsBreadcrumbs(region, { text: title })}
    >
      <ContentLayout header={<Header variant="h1">{title}</Header>}>
        <Container>
          <SpaceBetween size="m">
            <Box>{description}</Box>
            <Box color="text-body-secondary">
              You don't have any custom key stores in this account and Region. The
              emulator does not implement the custom key store operations, so creating or
              connecting one is not offered here.
            </Box>
            <Box>
              <Button onClick={() => navigate(`/kms/home?region=${region}`)}>
                {linkText}
              </Button>
            </Box>
          </SpaceBetween>
        </Container>
      </ContentLayout>
    </Shell>
  )
}

export function KMSCloudHsmKeyStores() {
  return (
    <KeyStoreEmpty
      title="AWS CloudHSM key stores"
      description="You can store your KMS keys in a custom key store instead of the standard KMS key store, backed by an AWS CloudHSM cluster you own and manage."
      href="/kms/custom-key-stores/cloudhsm"
      linkText="Back to KMS"
    />
  )
}

export function KMSExternalKeyStores() {
  return (
    <KeyStoreEmpty
      title="External key stores"
      description="An external key store lets KMS use cryptographic keys in an external key manager outside of AWS."
      href="/kms/custom-key-stores/external"
      linkText="Back to KMS"
    />
  )
}

export function KMSCreateKey() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const iamRows = useBrowseRows('iam', region)
  const principals = useMemo(
    () => iamRows.filter((row) => ['user', 'role'].includes(row.kind)),
    [iamRows],
  )
  const [step, setStep] = useState(1)
  const [keyType, setKeyType] = useState('symmetric')
  const [keyUsage, setKeyUsage] = useState('ENCRYPT_DECRYPT')
  const [keySpec, setKeySpec] = useState('SYMMETRIC_DEFAULT')
  const [origin, setOrigin] = useState('AWS_KMS')
  const [multiRegion, setMultiRegion] = useState(false)
  const [alias, setAlias] = useState('')
  const [description, setDescription] = useState('')
  const [tags, setTags] = useState([])
  const [administrators, setAdministrators] = useState([])
  const [users, setUsers] = useState([])
  const [otherAccounts, setOtherAccounts] = useState([])
  const [allowDelete, setAllowDelete] = useState(true)
  const [policy, setPolicy] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const usageChoices = USAGE_OPTIONS[keyType]
  const specChoices =
    keyType === 'symmetric' && keyUsage === 'ENCRYPT_DECRYPT'
      ? ['SYMMETRIC_DEFAULT']
      : SPECS_BY_USAGE[keyUsage] || []

  const changeKeyType = (next) => {
    setKeyType(next)
    if (next === 'symmetric') {
      setKeyUsage('ENCRYPT_DECRYPT')
      setKeySpec('SYMMETRIC_DEFAULT')
    } else {
      setKeyUsage('SIGN_VERIFY')
      setKeySpec('RSA_2048')
    }
  }

  const changeUsage = (next) => {
    setKeyUsage(next)
    const specs = SPECS_BY_USAGE[next] || []
    setKeySpec(specs[0] || 'SYMMETRIC_DEFAULT')
  }

  const policyInput = () => ({
    account,
    keyType,
    keyUsage,
    administrators,
    users,
    accounts: otherAccounts,
    allowDelete,
  })

  const next = () => {
    if (step === 4) setPolicy(buildDefaultPolicy(policyInput()))
    setStep((current) => Math.min(6, current + 1))
  }

  const skipToReview = () => {
    if (step <= 4 || !policy.trim()) setPolicy(buildDefaultPolicy(policyInput()))
    setStep(6)
  }

  const finish = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const params = {
        KeyUsage: keyUsage,
        KeySpec: keySpec,
        Origin: origin,
      }
      if (description.trim()) params.Description = description.trim()
      if (multiRegion) params.MultiRegion = 'true'
      const cleanTags = tags
        .filter((tag) => tag.key.trim())
        .map((tag) => `${tag.key.trim()}=${tag.value}`)
      if (cleanTags.length) params.Tags = cleanTags.join(', ')
      const finalPolicy = policy.trim() ? policy : buildDefaultPolicy(policyInput())
      const problem = policyProblem(finalPolicy)
      if (problem) {
        setError(problem)
        return
      }
      params.Policy = finalPolicy
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'create-key',
        params,
      })
      const failure = reply(answer, 'create the key')
      if (failure) {
        setError(failure)
        return
      }
      const keyId = keyIdOf(answer)
      if (!keyId) {
        setError('The emulator answered no key ID.')
        return
      }
      let flash = { type: 'success', flash: `Key ${keyId} was created.` }
      if (alias.trim()) {
        const aliasAnswer = await run({
          account,
          region,
          service: SERVICE,
          operation: 'create-alias',
          params: { AliasName: fullAlias(alias), TargetKeyId: keyId },
        })
        if (!aliasAnswer.ok) {
          flash = {
            type: 'warning',
            flash: `Key ${keyId} was created, but the alias was not: ${
              aliasAnswer.error || `HTTP ${aliasAnswer.status || 0}`
            }.`,
          }
        }
      }
      navigate(`/kms/keys/${encodeURIComponent(keyId)}?region=${region}`, {
        state: flash,
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const addTagRow = () => setTags((all) => [...all, { key: '', value: '' }])
  const setTagAt = (index, field, value) =>
    setTags((all) =>
      all.map((tag, position) =>
        position === index ? { ...tag, [field]: value } : tag,
      ),
    )
  const removeTagRow = (index) =>
    setTags((all) => all.filter((_, position) => position !== index))

  const addAccount = () => setOtherAccounts((all) => [...all, ''])
  const setAccountAt = (index, value) =>
    setOtherAccounts((all) =>
      all.map((entry, position) => (position === index ? value : entry)),
    )
  const removeAccount = (index) =>
    setOtherAccounts((all) => all.filter((_, position) => position !== index))

  const cleanTags = tags.filter((tag) => tag.key.trim())
  const adminRows = administrators
  const userRows = users
  const accountRows = otherAccounts
    .map((entry) => String(entry || '').trim())
    .filter(Boolean)
    .map((accountId) => ({
      arn: `arn:aws:iam::${accountId}:root`,
      name: accountId,
      type: 'Account',
    }))

  return (
    <Shell
      activeHref="/kms/keys"
      breadcrumbs={kmsBreadcrumbs(
        region,
        { text: 'Customer managed keys', href: `/kms/keys?region=${region}` },
        { text: 'Create key' },
      )}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Configure the key, add a label, define who may administer and use it, then review."
          >
            Create key
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert type="error" header="The key was not created">
              {error}
            </Alert>
          )}
          <Container>
            <SpaceBetween size="xs">
              {STEPS.map((label, index) => (
                <Box key={label}>
                  <StatusIndicator type={step === index + 1 ? 'in-progress' : step > index + 1 ? 'success' : 'pending'}>
                    {`Step ${index + 1}: ${label}`}
                    {index >= 2 && index <= 4 ? ' - optional' : ''}
                  </StatusIndicator>
                </Box>
              ))}
            </SpaceBetween>
          </Container>

          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => navigate(`/kms/keys?region=${region}`)}>
                  Cancel
                </Button>
                {step > 1 && (
                  <Button onClick={() => setStep((current) => Math.max(1, current - 1))}>
                    Previous
                  </Button>
                )}
                {step >= 3 && step < 6 && (
                  <Button onClick={skipToReview}>Skip to Review</Button>
                )}
                {step < 6 && (
                  <Button variant="primary" onClick={next}>
                    Next
                  </Button>
                )}
                {step === 6 && (
                  <Button variant="primary" loading={busy} onClick={finish}>
                    Finish
                  </Button>
                )}
              </SpaceBetween>
            }
          >
            <SpaceBetween size="l">
              {step === 1 && (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Key type</Header>}>
                    <RadioGroup
                      value={keyType}
                      onChange={({ detail }) => changeKeyType(detail.value)}
                      items={[
                        {
                          value: 'symmetric',
                          label: 'Symmetric',
                          description:
                            'A single key used for encrypting and decrypting data or generating and verifying HMAC codes.',
                        },
                        {
                          value: 'asymmetric',
                          label: 'Asymmetric',
                          description:
                            'A public and private key pair used for encrypting and decrypting data, signing and verifying messages, or deriving shared secrets.',
                        },
                      ]}
                    />
                  </Container>
                  <Container header={<Header variant="h2">Key usage</Header>}>
                    <RadioGroup
                      value={keyUsage}
                      onChange={({ detail }) => changeUsage(detail.value)}
                      items={usageChoices}
                    />
                  </Container>
                  <Container header={<Header variant="h2">Key spec</Header>}>
                    {specChoices.length > 1 ? (
                      <FormField
                        label="Key spec"
                        description="Choose the type of key material in your key."
                      >
                        <Select
                          selectedOption={optionFor(
                            specChoices.map((value) => ({ label: value, value })),
                            keySpec,
                          )}
                          options={specChoices.map((value) => ({ label: value, value }))}
                          onChange={({ detail }) => setKeySpec(detail.selectedOption.value)}
                          placeholder="Select a key spec"
                          ariaLabel="Key spec"
                        />
                      </FormField>
                    ) : (
                      <Box>
                        <Box variant="awsui-key-label">Key spec</Box>
                        {keySpec}
                      </Box>
                    )}
                  </Container>
                  <Container header={<Header variant="h2">Advanced options</Header>}>
                    <SpaceBetween size="l">
                      <FormField
                        label="Key material origin"
                        description="Key material origin is a KMS key property that represents the source of the key material."
                      >
                        <RadioGroup
                          value={origin}
                          onChange={({ detail }) => setOrigin(detail.value)}
                          items={[
                            {
                              value: 'AWS_KMS',
                              label: 'KMS - recommended',
                              description: 'AWS KMS creates and manages the key material for the KMS key.',
                            },
                            {
                              value: 'EXTERNAL',
                              label: 'External (Import key material)',
                              description: 'You create and import the key material for the KMS key.',
                            },
                          ]}
                        />
                      </FormField>
                      {origin === 'EXTERNAL' && (
                        <Alert type="info">
                          An external-origin key is created in PendingImport. Import key material
                          from the key page before it can be used.
                        </Alert>
                      )}
                      <FormField
                        label="Regionality"
                        description="Create your KMS key in a single AWS Region or a multi-Region key that you can replicate into other Regions."
                      >
                        <RadioGroup
                          value={multiRegion ? 'MULTI' : 'SINGLE'}
                          onChange={({ detail }) => setMultiRegion(detail.value === 'MULTI')}
                          items={[
                            {
                              value: 'SINGLE',
                              label: 'Single-Region key',
                              description: 'Never allow this key to be replicated into other Regions.',
                            },
                            {
                              value: 'MULTI',
                              label: 'Multi-Region key',
                              description: 'Allow this key to be replicated into other Regions.',
                            },
                          ]}
                        />
                      </FormField>
                    </SpaceBetween>
                  </Container>
                </SpaceBetween>
              )}

              {step === 2 && (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Alias</Header>}>
                    <FormField
                      label="Alias"
                      description="You can change the alias at any time. It is saved as alias/<name>."
                    >
                      <Input
                        value={alias}
                        onChange={({ detail }) => setAlias(detail.value)}
                        placeholder="alias/my-key"
                        ariaLabel="Alias"
                      />
                    </FormField>
                  </Container>
                  <Container header={<Header variant="h2">Description - optional</Header>}>
                    <FormField label="Description">
                      <Textarea
                        value={description}
                        onChange={({ detail }) => setDescription(detail.value)}
                        placeholder="Description of the key"
                        ariaLabel="Description"
                        rows={3}
                      />
                    </FormField>
                  </Container>
                  <Container header={<Header variant="h2">Tags - optional</Header>}>
                    <SpaceBetween size="s">
                      {tags.map((tag, index) => (
                        <SpaceBetween key={index} direction="horizontal" size="xs">
                          <Input
                            value={tag.key}
                            onChange={({ detail }) => setTagAt(index, 'key', detail.value)}
                            placeholder="Key"
                            ariaLabel={`Tag key ${index + 1}`}
                          />
                          <Input
                            value={tag.value}
                            onChange={({ detail }) => setTagAt(index, 'value', detail.value)}
                            placeholder="Value"
                            ariaLabel={`Tag value ${index + 1}`}
                          />
                          <Button variant="inline-link" onClick={() => removeTagRow(index)}>
                            Remove
                          </Button>
                        </SpaceBetween>
                      ))}
                      <Box>
                        <Button onClick={addTagRow}>Add tag</Button>
                      </Box>
                    </SpaceBetween>
                  </Container>
                </SpaceBetween>
              )}

              {step === 3 && (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Key administrators - optional</Header>}>
                    <SpaceBetween size="m">
                      <Box color="text-body-secondary">
                        Select the IAM users and roles who may administer this key. They are added to
                        the key policy under the statement identifier Allow access for Key Administrators.
                      </Box>
                      <ConsoleTable
                        tableId="kms-create-administrators"
                        items={principals}
                        paginated={false}
                        itemNoun="principals"
                        preferencesTitle="Principal preferences"
                        trackBy={(item) => item.detail?.arn || item.name}
                        selectionType="multi"
                        selectedItems={administrators}
                        onSelectionChange={({ detail }) => setAdministrators(detail.selectedItems)}
                        columnDefinitions={[
                          {
                            id: 'name',
                            header: 'Name',
                            cell: (item) => item.name,
                            sortingField: 'name',
                          },
                          {
                            id: 'arn',
                            header: 'ARN',
                            cell: (item) => text(item.detail?.arn),
                          },
                          {
                            id: 'type',
                            header: 'Type',
                            cell: (item) => cap(item.kind),
                            sortingField: 'kind',
                            width: 110,
                          },
                        ]}
                        empty={<Box textAlign="center">No IAM users or roles in this account.</Box>}
                      />
                      <Checkbox
                        checked={allowDelete}
                        onChange={({ detail }) => setAllowDelete(detail.checked)}
                      >
                        Allow key administrators to delete this key.
                      </Checkbox>
                    </SpaceBetween>
                  </Container>
                </SpaceBetween>
              )}

              {step === 4 && (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Key users - optional</Header>}>
                    <SpaceBetween size="m">
                      <Box color="text-body-secondary">
                        Select the IAM users and roles who may use this key for cryptographic
                        operations.
                      </Box>
                      <ConsoleTable
                        tableId="kms-create-users"
                        items={principals}
                        paginated={false}
                        itemNoun="principals"
                        preferencesTitle="Principal preferences"
                        trackBy={(item) => item.detail?.arn || item.name}
                        selectionType="multi"
                        selectedItems={users}
                        onSelectionChange={({ detail }) => setUsers(detail.selectedItems)}
                        columnDefinitions={[
                          {
                            id: 'name',
                            header: 'Name',
                            cell: (item) => item.name,
                            sortingField: 'name',
                          },
                          {
                            id: 'arn',
                            header: 'ARN',
                            cell: (item) => text(item.detail?.arn),
                          },
                          {
                            id: 'type',
                            header: 'Type',
                            cell: (item) => cap(item.kind),
                            sortingField: 'kind',
                            width: 110,
                          },
                        ]}
                        empty={<Box textAlign="center">No IAM users or roles in this account.</Box>}
                      />
                    </SpaceBetween>
                  </Container>
                  <Container header={<Header variant="h2">Other AWS accounts - optional</Header>}>
                    <SpaceBetween size="s">
                      <Box color="text-body-secondary">
                        Specify the AWS accounts that can use this key. Administrators of those
                        accounts control which of their users and roles can use it.
                      </Box>
                      {otherAccounts.map((entry, index) => (
                        <SpaceBetween key={index} direction="horizontal" size="xs">
                          <Input
                            value={entry}
                            onChange={({ detail }) => setAccountAt(index, detail.value)}
                            placeholder="111122223333"
                            ariaLabel={`AWS account ID ${index + 1}`}
                          />
                          <Button variant="inline-link" onClick={() => removeAccount(index)}>
                            Remove
                          </Button>
                        </SpaceBetween>
                      ))}
                      <Box>
                        <Button onClick={addAccount}>Add another AWS account</Button>
                      </Box>
                    </SpaceBetween>
                  </Container>
                </SpaceBetween>
              )}

              {step === 5 && (
                <Container header={<Header variant="h2">Edit key policy - optional</Header>}>
                  <SpaceBetween size="m">
                    <Box color="text-body-secondary">
                      Review the key policy statements for this key. You can edit the JSON before
                      the key is created.
                    </Box>
                    <PolicyEditor
                      value={policy}
                      onChange={setPolicy}
                      label="Key policy (JSON)"
                      rows={14}
                      mode="resource"
                    />
                  </SpaceBetween>
                </Container>
              )}

              {step === 6 && (
                <SpaceBetween size="l">
                  <Header variant="h2">Review</Header>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        actions={<Button onClick={() => setStep(1)}>Edit</Button>}
                      >
                        Key configuration
                      </Header>
                    }
                  >
                    <ColumnLayout columns={3} variant="text-grid">
                      <Box>
                        <Box variant="awsui-key-label">Key type</Box>
                        {keyType === 'symmetric' ? 'Symmetric' : 'Asymmetric'}
                      </Box>
                      <Box>
                        <Box variant="awsui-key-label">Key spec</Box>
                        {keySpec}
                      </Box>
                      <Box>
                        <Box variant="awsui-key-label">Key usage</Box>
                        {usageLabel(keyUsage)}
                      </Box>
                      <Box>
                        <Box variant="awsui-key-label">Origin</Box>
                        {originLabel(origin)}
                      </Box>
                      <Box>
                        <Box variant="awsui-key-label">Regionality</Box>
                        {multiRegion ? 'Multi-Region key' : 'Single-Region key'}
                      </Box>
                      <Box>
                        <Box variant="awsui-key-label">Key material origin</Box>
                        {origin}
                      </Box>
                    </ColumnLayout>
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        actions={<Button onClick={() => setStep(2)}>Edit</Button>}
                      >
                        Alias and description
                      </Header>
                    }
                  >
                    <ColumnLayout columns={2} variant="text-grid">
                      <Box>
                        <Box variant="awsui-key-label">Alias</Box>
                        {alias.trim() ? alias.trim() : '\u2014'}
                      </Box>
                      <Box>
                        <Box variant="awsui-key-label">Description</Box>
                        {text(description)}
                      </Box>
                    </ColumnLayout>
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        actions={<Button onClick={() => setStep(2)}>Edit</Button>}
                      >
                        Tags
                      </Header>
                    }
                  >
                    <ConsoleTable
                      tableId="kms-create-review-tags"
                      items={cleanTags}
                      paginated={false}
                      itemNoun="tags"
                      preferencesTitle="Tag preferences"
                      trackBy={(item) => item.key}
                      columnDefinitions={[
                        { id: 'key', header: 'Key', cell: (item) => item.key },
                        { id: 'value', header: 'Value', cell: (item) => text(item.value) },
                      ]}
                      empty={<Box textAlign="center">No tags to display.</Box>}
                    />
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        actions={<Button onClick={() => setStep(3)}>Edit</Button>}
                      >
                        Key administrators
                      </Header>
                    }
                  >
                    <ConsoleTable
                      tableId="kms-create-review-administrators"
                      items={adminRows}
                      paginated={false}
                      itemNoun="administrators"
                      preferencesTitle="Administrator preferences"
                      trackBy={(item) => item.detail?.arn || item.name}
                      columnDefinitions={[
                        { id: 'name', header: 'Name', cell: (item) => item.name },
                        { id: 'arn', header: 'ARN', cell: (item) => text(item.detail?.arn) },
                        { id: 'type', header: 'Type', cell: (item) => cap(item.kind), width: 110 },
                      ]}
                      empty={<Box textAlign="center">No key administrators selected.</Box>}
                    />
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        actions={<Button onClick={() => setStep(4)}>Edit</Button>}
                      >
                        Key users
                      </Header>
                    }
                  >
                    <ConsoleTable
                      tableId="kms-create-review-users"
                      items={userRows}
                      paginated={false}
                      itemNoun="users"
                      preferencesTitle="User preferences"
                      trackBy={(item) => item.detail?.arn || item.name}
                      columnDefinitions={[
                        { id: 'name', header: 'Name', cell: (item) => item.name },
                        { id: 'arn', header: 'ARN', cell: (item) => text(item.detail?.arn) },
                        { id: 'type', header: 'Type', cell: (item) => cap(item.kind), width: 110 },
                      ]}
                      empty={<Box textAlign="center">No key users selected.</Box>}
                    />
                    {accountRows.length > 0 && (
                      <ConsoleTable
                        tableId="kms-create-review-accounts"
                        items={accountRows}
                        paginated={false}
                        itemNoun="accounts"
                        preferencesTitle="Account preferences"
                        trackBy={(item) => item.arn}
                        columnDefinitions={[
                          { id: 'name', header: 'Account', cell: (item) => item.name },
                          { id: 'arn', header: 'ARN', cell: (item) => item.arn },
                        ]}
                        empty={<Box textAlign="center">No other accounts.</Box>}
                      />
                    )}
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        actions={<Button onClick={() => setStep(5)}>Edit</Button>}
                      >
                        Key policy
                      </Header>
                    }
                  >
                    <PolicyView value={policy} label="Key policy" rows={12} />
                  </Container>
                </SpaceBetween>
              )}
            </SpaceBetween>
          </Form>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function KMSKeyDetail() {
  const { keyId: rawKeyId } = useParams()
  const keyId = rawKeyId || ''
  const location = useLocation()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [tab, setTab] = useState('policy')
  const [policyView, setPolicyView] = useState('default')
  const [details, setDetails] = useState(null)
  const [aliases, setAliases] = useState([])
  const [tags, setTags] = useState([])
  const [policy, setPolicy] = useState('')
  const [policyNames, setPolicyNames] = useState([])
  const [rotation, setRotation] = useState(null)
  const [grants, setGrants] = useState([])
  const [publicKey, setPublicKey] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [pendingWindow, setPendingWindow] = useState('30')
  const [rotationForm, setRotationForm] = useState({ enabled: false, period: '365' })
  const [policyDraft, setPolicyDraft] = useState('')
  const [policyError, setPolicyError] = useState('')
  const [tagRows, setTagRows] = useState(emptyTagRows())
  const [aliasForm, setAliasForm] = useState({ name: '', target: '' })
  const [activeAlias, setActiveAlias] = useState(null)
  const [selectedAliases, setSelectedAliases] = useState([])
  const [grantForm, setGrantForm] = useState({ principal: '', operations: '', name: '' })
  const [activeGrant, setActiveGrant] = useState(null)
  const [replicateForm, setReplicateForm] = useState({ region: 'us-west-2', description: '' })
  const [importForm, setImportForm] = useState({
    algorithm: 'RSAES_OAEP_SHA_256',
    keySpec: 'RSA_2048',
    token: '',
    publicKey: '',
    validTo: '',
    material: '',
    model: 'KEY_MATERIAL_DOES_NOT_EXPIRE',
    expiresAt: '',
  })

  useEffect(() => {
    if (location.state?.flash) {
      addFlash(location.state.type || 'success', location.state.flash)
    }
  }, [location.state, addFlash])

  const load = useCallback(async () => {
    if (!account || !keyId) return
    setLoading(true)
    try {
      const [described, aliasAnswer, tagAnswer, policyAnswer, policyListAnswer, rotationAnswer, grantsAnswer] = await Promise.all([
        run({ account, region, service: SERVICE, operation: 'describe-key', params: { KeyId: keyId } }),
        run({ account, region, service: SERVICE, operation: 'list-aliases', params: { KeyId: keyId } }),
        run({ account, region, service: SERVICE, operation: 'list-resource-tags', params: { KeyId: keyId } }),
        run({ account, region, service: SERVICE, operation: 'get-key-policy', params: { KeyId: keyId, PolicyName: 'default' } }),
        run({ account, region, service: SERVICE, operation: 'list-key-policies', params: { KeyId: keyId } }),
        run({ account, region, service: SERVICE, operation: 'get-key-rotation-status', params: { KeyId: keyId } }),
        run({ account, region, service: SERVICE, operation: 'list-grants', params: { KeyId: keyId } }),
      ])
      const problem = reply(described, 'read the key')
      if (problem) {
        setError(problem)
        setDetails(null)
      } else {
        setDetails(payloadOf(described).KeyMetadata || null)
        setError('')
      }
      setAliases(aliasAnswer.ok ? payloadOf(aliasAnswer).Aliases || [] : [])
      setSelectedAliases([])
      setTags(tagAnswer.ok ? payloadOf(tagAnswer).Tags || [] : [])
      setPolicy(policyAnswer.ok ? payloadOf(policyAnswer).Policy || '' : '')
      setPolicyNames(policyListAnswer.ok ? payloadOf(policyListAnswer).PolicyNames || [] : [])
      setRotation(rotationAnswer.ok ? payloadOf(rotationAnswer) : null)
      setGrants(grantsAnswer.ok ? payloadOf(grantsAnswer).Grants || [] : [])
      const meta = described.ok ? payloadOf(described).KeyMetadata || null : null
      if (meta && !isSymmetricSpec(meta.KeySpec) && meta.KeyState !== 'PendingImport') {
        const keyAnswer = await run({
          account,
          region,
          service: SERVICE,
          operation: 'get-public-key',
          params: { KeyId: keyId },
        })
        setPublicKey(keyAnswer.ok ? payloadOf(keyAnswer).PublicKey || '' : '')
      } else {
        setPublicKey('')
      }
    } catch (err) {
      setError(err.message)
      setDetails(null)
    } finally {
      setLoading(false)
    }
  }, [account, region, keyId])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, what) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation,
        params,
      })
      const problem = reply(answer, what)
      if (problem) {
        addFlash('error', problem)
        return false
      }
      addFlash('success', `${cap(what)}.`)
      setModal('')
      await load()
      return true
    } finally {
      setBusy(false)
    }
  }

  const meta = details || {}
  const isAwsManaged = meta.KeyManager === 'AWS'
  const isExternal = meta.Origin === 'EXTERNAL'
  const isHmac = String(meta.KeySpec || '').startsWith('HMAC_')
  const isMultiPrimary =
    Boolean(meta.MultiRegion) &&
    meta.MultiRegionConfiguration?.MultiRegionKeyType === 'PRIMARY'
  const rotationEnabled = Boolean(rotation?.KeyRotationEnabled)
  const materialRows = []
  if (meta.CurrentKeyMaterialId) {
    materialRows.push({
      id: meta.CurrentKeyMaterialId,
      date: meta.CreationDate,
      state: 'Current',
      rotation: '\u2014',
    })
  } else if (isExternal && meta.KeyState === 'PendingImport') {
    materialRows.push({ id: '\u2014', date: '\u2014', state: 'PendingImport', rotation: '\u2014' })
  } else if (isExternal) {
    materialRows.push({ id: '\u2014', date: '\u2014', state: 'Current', rotation: '\u2014' })
  }
  const policySummary = policyViewOf(policy, account)
  const canDeleteMaterial =
    isExternal && meta.KeyState !== 'PendingImport' && meta.KeyState !== 'PendingDeletion'
  const aliasCount = aliases.length

  const keyActionItems = [
    {
      id: 'enable',
      text: 'Enable',
      disabled: isAwsManaged || meta.KeyState === 'Enabled',
    },
    {
      id: 'disable',
      text: 'Disable',
      disabled: isAwsManaged || meta.KeyState !== 'Enabled',
    },
    {
      id: 'schedule',
      text: 'Schedule key deletion',
      disabled:
        isAwsManaged || ['PendingDeletion', 'PendingReplicaDeletion'].includes(meta.KeyState),
    },
    {
      id: 'cancel',
      text: 'Cancel key deletion',
      disabled:
        isAwsManaged || !['PendingDeletion', 'PendingReplicaDeletion'].includes(meta.KeyState),
    },
    {
      id: 'delete-material',
      text: 'Delete current key material',
      disabled: isAwsManaged || !canDeleteMaterial,
    },
    {
      id: 'replicate',
      text: 'Replicate key',
      disabled: isAwsManaged || !isMultiPrimary,
    },
  ]

  const onKeyAction = ({ detail }) => {
    if (detail.id === 'enable') {
      act('enable-key', { KeyId: keyId }, 'enable the key')
    } else if (detail.id === 'disable') {
      act('disable-key', { KeyId: keyId }, 'disable the key')
    } else if (detail.id === 'schedule') {
      setPendingWindow('30')
      setModal('schedule')
    } else if (detail.id === 'cancel') {
      setModal('cancel')
    } else if (detail.id === 'delete-material') {
      setModal('delete-material')
    } else if (detail.id === 'replicate') {
      setReplicateForm({ region: region === 'us-west-2' ? 'us-east-1' : 'us-west-2', description: '' })
      setModal('replicate')
    }
  }

  const openDescriptionEdit = () => {
    setEditDescription(meta.Description || '')
    setModal('edit-description')
  }

  const openPolicyEdit = () => {
    setPolicyDraft(policy)
    setPolicyError('')
    setModal('policy')
  }

  const savePolicy = async () => {
    const problem = policyProblem(policyDraft)
    if (problem) {
      setPolicyError(problem)
      return
    }
    await act('put-key-policy', { KeyId: keyId, Policy: policyDraft }, 'update the key policy')
  }

  const openRotationEdit = () => {
    setRotationForm({
      enabled: rotationEnabled,
      period: String(rotation?.RotationPeriodInDays || 365),
    })
    setModal('rotation')
  }

  const saveRotation = async () => {
    if (rotationForm.enabled) {
      await act(
        'enable-key-rotation',
        { KeyId: keyId, RotationPeriodInDays: rotationForm.period },
        'enable key rotation',
      )
    } else {
      await act('disable-key-rotation', { KeyId: keyId }, 'disable key rotation')
    }
  }

  const openAddTag = () => {
    setTagRows(emptyTagRows())
    setModal('add-tag')
  }

  const saveTag = async () => {
    if (!filledTagRows(tagRows).length) return
    await act('tag-resource', { KeyId: keyId, Tags: tagRowsToText(tagRows) }, 'add the tags')
  }

  const removeTag = (tag) => act('untag-resource', { KeyId: keyId, TagKeys: tag.TagKey }, `remove the tag ${tag.TagKey}`)

  const openCreateAlias = () => {
    setAliasForm({ name: '', target: keyId })
    setModal('create-alias')
  }

  const saveCreateAlias = async () => {
    if (!aliasForm.name.trim()) return
    await act(
      'create-alias',
      { AliasName: fullAlias(aliasForm.name), TargetKeyId: aliasForm.target.trim() || keyId },
      'create the alias',
    )
  }

  const openUpdateAlias = (alias) => {
    setActiveAlias(alias)
    setAliasForm({ name: alias.AliasName, target: alias.TargetKeyId || keyId })
    setModal('update-alias')
  }

  const saveUpdateAlias = async () => {
    if (!activeAlias || !aliasForm.target.trim()) return
    await act(
      'update-alias',
      { AliasName: activeAlias.AliasName, TargetKeyId: aliasForm.target.trim() },
      'update the alias',
    )
  }

  const deleteAliases = async () => {
    const targets = activeAlias ? [activeAlias] : selectedAliases
    if (!targets.length || busy) return
    setBusy(true)
    try {
      let failed = 0
      for (const alias of targets) {
        const answer = await run({
          account,
          region,
          service: SERVICE,
          operation: 'delete-alias',
          params: { AliasName: alias.AliasName },
        })
        if (!answer.ok) {
          failed += 1
          addFlash('error', reply(answer, 'delete the alias') || 'Could not delete the alias.')
        }
      }
      if (!failed) addFlash('success', `Deleted${targets.length > 1 ? ` ${targets.length} aliases` : ' the alias'}.`)
      setModal('')
      setActiveAlias(null)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const openImport = () => {
    setImportForm({
      algorithm: 'RSAES_OAEP_SHA_256',
      keySpec: 'RSA_2048',
      token: '',
      publicKey: '',
      validTo: '',
      material: '',
      model: 'KEY_MATERIAL_DOES_NOT_EXPIRE',
      expiresAt: '',
    })
    setModal('import-material')
  }

  const getImportParams = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'get-parameters-for-import',
        params: {
          KeyId: keyId,
          WrappingAlgorithm: importForm.algorithm,
          WrappingKeySpec: importForm.keySpec,
        },
      })
      const problem = reply(answer, 'get the import parameters')
      if (problem) {
        addFlash('error', problem)
        return
      }
      const payload = payloadOf(answer)
      setImportForm((current) => ({
        ...current,
        token: payload.ImportToken || '',
        publicKey: payload.PublicKey || '',
        validTo: payload.ParametersValidTo ? String(payload.ParametersValidTo) : '',
      }))
    } finally {
      setBusy(false)
    }
  }

  const submitImport = async () => {
    if (!importForm.token || !importForm.material.trim()) return
    setBusy(true)
    try {
      const params = {
        KeyId: keyId,
        ImportToken: importForm.token,
        EncryptedKeyMaterial: importForm.material.trim(),
        ExpirationModel: importForm.model,
      }
      if (importForm.model === 'KEY_MATERIAL_EXPIRES') params.ValidTo = importForm.expiresAt
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'import-key-material',
        params,
      })
      const problem = reply(answer, 'import the key material')
      if (problem) {
        addFlash('error', problem)
        return
      }
      addFlash('success', 'Imported the key material.')
      setModal('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const openCreateGrant = () => {
    setGrantForm({ principal: '', operations: '', name: '' })
    setModal('create-grant')
  }

  const saveGrant = async () => {
    if (!grantForm.principal.trim() || !grantForm.operations.trim()) return
    const params = {
      KeyId: keyId,
      GranteePrincipal: grantForm.principal.trim(),
      Operations: grantForm.operations,
    }
    if (grantForm.name.trim()) params.Name = grantForm.name.trim()
    await act('create-grant', params, 'create the grant')
  }

  const policyJsonLabel =
    policyNames.length > 0 ? policyNames.join(', ') : 'default'

  return (
    <Shell
      activeHref="/kms/keys"
      breadcrumbs={kmsBreadcrumbs(
        region,
        { text: 'Customer managed keys', href: `/kms/keys?region=${region}` },
        { text: meta.KeyId || keyId },
      )}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={
              meta.KeyManager === 'AWS'
                ? 'AWS managed key'
                : meta.Arn
                  ? <span className="mono">{meta.Arn}</span>
                  : undefined
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <ButtonDropdown
                  items={keyActionItems}
                  onItemClick={onKeyAction}
                >
                  Key actions
                </ButtonDropdown>
                {!isAwsManaged && <Button onClick={openDescriptionEdit}>Edit</Button>}
              </SpaceBetween>
            }
          >
            {meta.KeyId || keyId}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read the key">
              {error}
            </Alert>
          )}
          {loading && !details ? (
            <Box>Reading the key…</Box>
          ) : (
            details && (
              <SpaceBetween size="l">
                <Container header={<Header variant="h2">General configuration</Header>}>
                  <ColumnLayout columns={3} variant="text-grid">
                    <Box>
                      <Box variant="awsui-key-label">Alias</Box>
                      {aliasCount
                        ? aliases.map((alias) => aliasShown(alias.AliasName)).join(', ')
                        : '\u2014'}
                    </Box>
                    <Box>
                      <Box variant="awsui-key-label">Status</Box>
                      <StatusIndicator type={stateType(details.KeyState)}>
                        {text(details.KeyState)}
                      </StatusIndicator>
                    </Box>
                    <Box>
                      <Box variant="awsui-key-label">Creation date</Box>
                      {stamp(details.CreationDate)}
                    </Box>
                    <Box>
                      <Box variant="awsui-key-label">ARN</Box>
                      {details.Arn ? (
                        <CopyToClipboard
                          variant="inline"
                          textToCopy={details.Arn}
                          copyButtonAriaLabel="Copy ARN"
                          copySuccessText="Key ARN copied"
                          copyErrorText="Could not copy the ARN"
                          wrapText={false}
                        />
                      ) : (
                        '\u2014'
                      )}
                    </Box>
                    <Box>
                      <Box variant="awsui-key-label">Description</Box>
                      {text(details.Description || '\u2014')}
                    </Box>
                    <Box>
                      <Box variant="awsui-key-label">Last used</Box>
                      No record since key creation
                    </Box>
                    <Box>
                      <Box variant="awsui-key-label">Current key material ID</Box>
                      {text(details.CurrentKeyMaterialId)}
                    </Box>
                    <Box>
                      <Box variant="awsui-key-label">Regionality</Box>
                      {regionalityLabel(details)}
                    </Box>
                  </ColumnLayout>
                </Container>

                <Tabs
                  activeTabId={tab}
                  onChange={({ detail }) => setTab(detail.activeTabId)}
                  tabs={[
                    {
                      id: 'policy',
                      label: 'Key policy',
                      content: (
                        <SpaceBetween size="l">
                          {policySummary.error && (
                            <Alert type="error" header="Key policy">
                              {policySummary.error}
                            </Alert>
                          )}
                          <Container
                            header={
                              <Header
                                variant="h2"
                                actions={
                                  <SpaceBetween direction="horizontal" size="xs">
                                    <Button
                                      onClick={() =>
                                        setPolicyView((current) =>
                                          current === 'json' ? 'default' : 'json',
                                        )
                                      }
                                    >
                                      {policyView === 'json' ? 'Default view' : 'Policy view (JSON)'}
                                    </Button>
                                    {!isAwsManaged && (
                                      <Button onClick={openPolicyEdit}>Edit key policy</Button>
                                    )}
                                  </SpaceBetween>
                                }
                              >
                                Key policy
                              </Header>
                            }
                          >
                            {policyView === 'json' ? (
                              <PolicyView value={policy} label="Key policy" rows={14} />
                            ) : (
                              <SpaceBetween size="l">
                                <Box color="text-body-secondary">
                                  Policies: {policyJsonLabel}
                                </Box>
                                <ConsoleTable
                                  tableId="kms-key-administrators"
                                  items={policySummary.admins}
                                  paginated={false}
                                  itemNoun="administrators"
                                  preferencesTitle="Administrator preferences"
                                  trackBy={(item) => item.arn}
                                  header={
                                    <Header counter={`(${policySummary.admins.length})`}>
                                      Key administrators
                                    </Header>
                                  }
                                  columnDefinitions={[
                                    { id: 'name', header: 'Name', cell: (item) => item.name, sortingField: 'name' },
                                    { id: 'arn', header: 'ARN', cell: (item) => item.arn },
                                    { id: 'type', header: 'Type', cell: (item) => item.type, width: 100 },
                                  ]}
                                  empty={<Box textAlign="center">No key administrators in the policy.</Box>}
                                />
                                <Box>
                                  <Box variant="awsui-key-label">Allow key administrators to delete this key</Box>
                                  {policySummary.allowDelete ? 'Yes' : 'No'}
                                </Box>
                                <ConsoleTable
                                  tableId="kms-key-users"
                                  items={policySummary.users}
                                  paginated={false}
                                  itemNoun="users"
                                  preferencesTitle="User preferences"
                                  trackBy={(item) => item.arn}
                                  header={
                                    <Header counter={`(${policySummary.users.length})`}>
                                      Key users
                                    </Header>
                                  }
                                  columnDefinitions={[
                                    { id: 'name', header: 'Name', cell: (item) => item.name, sortingField: 'name' },
                                    { id: 'arn', header: 'ARN', cell: (item) => item.arn },
                                    { id: 'type', header: 'Type', cell: (item) => item.type, width: 100 },
                                  ]}
                                  empty={<Box textAlign="center">No key users in the policy.</Box>}
                                />
                                <ConsoleTable
                                  tableId="kms-key-accounts"
                                  items={policySummary.accounts}
                                  paginated={false}
                                  itemNoun="accounts"
                                  preferencesTitle="Account preferences"
                                  trackBy={(item) => item.arn}
                                  header={
                                    <Header counter={`(${policySummary.accounts.length})`}>
                                      Other AWS accounts
                                    </Header>
                                  }
                                  columnDefinitions={[
                                    { id: 'name', header: 'Account', cell: (item) => item.name },
                                    { id: 'arn', header: 'ARN', cell: (item) => item.arn },
                                  ]}
                                  empty={<Box textAlign="center">No other AWS accounts in the policy.</Box>}
                                />
                              </SpaceBetween>
                            )}
                          </Container>
                        </SpaceBetween>
                      ),
                    },
                    {
                      id: 'shares',
                      label: 'Resource shares',
                      content: (
                        <Container>
                          <Box textAlign="center">
                            <SpaceBetween size="s">
                              <Box variant="h3">No resource shares</Box>
                              <Box color="text-body-secondary">
                                The emulator does not model AWS Resource Access Manager resource
                                shares, so a key cannot be added to one from this console.
                              </Box>
                            </SpaceBetween>
                          </Box>
                        </Container>
                      ),
                    },
                    {
                      id: 'crypto',
                      label: 'Cryptographic configuration',
                      content: (
                        <SpaceBetween size="l">
                          <Container header={<Header variant="h2">Cryptographic configuration</Header>}>
                            <ColumnLayout columns={4} variant="text-grid">
                              <Box>
                                <Box variant="awsui-key-label">Key type</Box>
                                {keyTypeLabel(details)}
                              </Box>
                              <Box>
                                <Box variant="awsui-key-label">Origin</Box>
                                {originLabel(details.Origin)}
                              </Box>
                              <Box>
                                <Box variant="awsui-key-label">Key spec</Box>
                                {text(details.KeySpec)}
                              </Box>
                              <Box>
                                <Box variant="awsui-key-label">Key usage</Box>
                                {usageLabel(details.KeyUsage)}
                              </Box>
                            </ColumnLayout>
                          </Container>
                          {details.MultiRegion && (
                            <Container header={<Header variant="h2">Multi-Region configuration</Header>}>
                              <ColumnLayout columns={2} variant="text-grid">
                                <Box>
                                  <Box variant="awsui-key-label">Key type</Box>
                                  {details.MultiRegionConfiguration?.MultiRegionKeyType || '\u2014'}
                                </Box>
                                <Box>
                                  <Box variant="awsui-key-label">Primary key</Box>
                                  {text(details.MultiRegionConfiguration?.PrimaryKey?.Arn)}
                                </Box>
                              </ColumnLayout>
                              <ConsoleTable
                                tableId="kms-key-replicas"
                                items={details.MultiRegionConfiguration?.ReplicaKeys || []}
                                paginated={false}
                                itemNoun="replicas"
                                preferencesTitle="Replica preferences"
                                trackBy={(item) => item.Arn}
                                header={<Header variant="h3">Replica keys</Header>}
                                columnDefinitions={[
                                  { id: 'region', header: 'Region', cell: (item) => item.Region },
                                  { id: 'arn', header: 'ARN', cell: (item) => item.Arn },
                                ]}
                                empty={<Box textAlign="center">No replica keys.</Box>}
                              />
                            </Container>
                          )}
                          {publicKey && (
                            <Container header={<Header variant="h2">Public key</Header>}>
                              <SpaceBetween size="s">
                                <Box color="text-body-secondary">
                                  The base64 public key this asymmetric key exposes through
                                  GetPublicKey.
                                </Box>
                                <pre className="result-body">{publicKey}</pre>
                              </SpaceBetween>
                            </Container>
                          )}
                        </SpaceBetween>
                      ),
                    },
                    {
                      id: 'tags',
                      label: 'Tags',
                      content: (
                        <ConsoleTable
                          tableId="kms-key-tags"
                          items={tags}
                          paginated={false}
                          itemNoun="tags"
                          preferencesTitle="Tag preferences"
                          trackBy={(item) => item.TagKey}
                          header={
                            <Header
                              counter={`(${tags.length})`}
                              actions={<Button onClick={openAddTag}>Add tag</Button>}
                            >
                              Tags
                            </Header>
                          }
                          columnDefinitions={[
                            { id: 'key', header: 'Key', cell: (item) => text(item.TagKey), sortingField: 'TagKey' },
                            { id: 'value', header: 'Value', cell: (item) => text(item.TagValue), sortingField: 'TagValue' },
                            {
                              id: 'remove',
                              header: '',
                              width: 100,
                              cell: (item) => (
                                <Button variant="inline-link" onClick={() => removeTag(item)}>
                                  Remove
                                </Button>
                              ),
                            },
                          ]}
                          empty={
                            <Box textAlign="center">
                              <SpaceBetween size="s">
                                <Box color="text-body-secondary">No tags on this key.</Box>
                                <Button onClick={openAddTag}>Create tag</Button>
                              </SpaceBetween>
                            </Box>
                          }
                        />
                      ),
                    },
                    {
                      id: 'material',
                      label: 'Key material and rotations',
                      content: (
                        <SpaceBetween size="l">
                          <Container
                            header={
                              <Header
                                variant="h2"
                                actions={
                                  !isAwsManaged && !isHmac && (
                                    <Button ariaLabel="Edit key rotation" onClick={openRotationEdit}>
                                      Edit
                                    </Button>
                                  )
                                }
                              >
                                Automatic key rotation
                              </Header>
                            }
                          >
                            <SpaceBetween size="m">
                              <Box color="text-body-secondary">
                                AWS KMS automatically rotates the key based on the rotation period
                                that you define.
                              </Box>
                              <ColumnLayout columns={4} variant="text-grid">
                                <Box>
                                  <Box variant="awsui-key-label">Status</Box>
                                  <StatusIndicator type={rotationEnabled ? 'success' : 'stopped'}>
                                    {rotationEnabled ? 'Enabled' : 'Disabled'}
                                  </StatusIndicator>
                                </Box>
                                <Box>
                                  <Box variant="awsui-key-label">Rotation period</Box>
                                  {rotationEnabled ? `${rotation?.RotationPeriodInDays || 365} days` : '\u2014'}
                                </Box>
                                <Box>
                                  <Box variant="awsui-key-label">Date of last automatic rotation</Box>
                                  {'\u2014'}
                                </Box>
                                <Box>
                                  <Box variant="awsui-key-label">Next rotation date</Box>
                                  {'\u2014'}
                                </Box>
                              </ColumnLayout>
                              {isHmac && (
                                <Box color="text-body-secondary">
                                  Key rotation is not available for HMAC keys.
                                </Box>
                              )}
                            </SpaceBetween>
                          </Container>
                          <Container header={<Header variant="h2">On-demand key rotation</Header>}>
                            <SpaceBetween size="s">
                              <Box color="text-body-secondary">
                                The emulator does not implement RotateKeyOnDemand; automatic
                                rotation and its settings are still recorded on the key.
                              </Box>
                              <Box>
                                <Button disabled>Rotate now</Button>
                              </Box>
                            </SpaceBetween>
                          </Container>
                          <Container
                            header={
                              <Header
                                variant="h2"
                                actions={
                                  isExternal && !isAwsManaged && (
                                    <SpaceBetween direction="horizontal" size="xs">
                                      <Button onClick={openImport}>Import key material</Button>
                                      {canDeleteMaterial && (
                                        <Button onClick={() => setModal('delete-material')}>
                                          Delete current key material
                                        </Button>
                                      )}
                                    </SpaceBetween>
                                  )
                                }
                              >
                                Key materials
                              </Header>
                            }
                          >
                            <SpaceBetween size="m">
                              <Box color="text-body-secondary">
                                Manage AWS KMS key material and initiate automatic and on-demand key
                                rotations.
                              </Box>
                              {isExternal && meta.KeyState === 'PendingImport' && (
                                <Alert type="info">
                                  This key is pending import. Get the parameters for import, wrap
                                  your key material with the public key, then import it.
                                </Alert>
                              )}
                              <ConsoleTable
                                tableId="kms-key-materials"
                                items={materialRows}
                                paginated={false}
                                itemNoun="key materials"
                                preferencesTitle="Key material preferences"
                                trackBy={(item) => item.id}
                                columnDefinitions={[
                                  { id: 'id', header: 'Key material ID', cell: (item) => item.id },
                                  { id: 'date', header: 'Date', cell: (item) => stamp(item.date) },
                                  {
                                    id: 'state',
                                    header: 'Key material state',
                                    cell: (item) => (
                                      <StatusIndicator type={item.state === 'Current' ? 'success' : 'warning'}>
                                        {item.state}
                                      </StatusIndicator>
                                    ),
                                  },
                                  { id: 'rotation', header: 'Rotation type', cell: (item) => item.rotation },
                                ]}
                                empty={<Box textAlign="center">No key material details reported.</Box>}
                              />
                            </SpaceBetween>
                          </Container>
                        </SpaceBetween>
                      ),
                    },
                    {
                      id: 'aliases',
                      label: 'Aliases',
                      content: (
                        <ConsoleTable
                          tableId="kms-key-aliases"
                          items={aliases}
                          paginated={false}
                          itemNoun="aliases"
                          preferencesTitle="Alias preferences"
                          trackBy={(item) => item.AliasArn || item.AliasName}
                          selectionType="multi"
                          selectedItems={selectedAliases}
                          onSelectionChange={({ detail }) => setSelectedAliases(detail.selectedItems)}
                          header={
                            <Header
                              counter={`(${aliasCount})`}
                              actions={
                                <SpaceBetween direction="horizontal" size="xs">
                                  <Button
                                    disabled={selectedAliases.length === 0}
                                    onClick={() => {
                                      setActiveAlias(null)
                                      setModal('delete-aliases')
                                    }}
                                  >
                                    Delete
                                  </Button>
                                  {!isAwsManaged && (
                                    <Button onClick={openCreateAlias}>Create alias</Button>
                                  )}
                                </SpaceBetween>
                              }
                            >
                              Aliases
                            </Header>
                          }
                          columnDefinitions={[
                            {
                              id: 'name',
                              header: 'Alias name',
                              cell: (item) => aliasShown(item.AliasName),
                              sortingField: 'AliasName',
                            },
                            {
                              id: 'arn',
                              header: 'Alias ARN',
                              cell: (item) => (
                                <CopyToClipboard
                                  variant="inline"
                                  textToCopy={item.AliasArn || ''}
                                  copyButtonAriaLabel="Copy alias ARN"
                                  copySuccessText="Alias ARN copied"
                                  copyErrorText="Could not copy the alias ARN"
                                  wrapText={false}
                                />
                              ),
                            },
                            {
                              id: 'actions',
                              header: '',
                              width: 80,
                              cell: (item) => (
                                <Button variant="inline-link" onClick={() => openUpdateAlias(item)}>
                                  Edit
                                </Button>
                              ),
                            },
                          ]}
                          empty={<Box textAlign="center">No aliases for this key.</Box>}
                        />
                      ),
                    },
                    {
                      id: 'grants',
                      label: 'Grants',
                      content: (
                        <ConsoleTable
                          tableId="kms-key-grants"
                          items={grants}
                          paginated={false}
                          itemNoun="grants"
                          preferencesTitle="Grant preferences"
                          trackBy={(item) => item.GrantId}
                          header={
                            <Header
                              counter={`(${grants.length})`}
                              actions={
                                !isAwsManaged && (
                                  <Button onClick={openCreateGrant}>Create grant</Button>
                                )
                              }
                            >
                              Grants
                            </Header>
                          }
                          columnDefinitions={[
                            { id: 'id', header: 'Grant ID', cell: (item) => text(item.GrantId) },
                            { id: 'grantee', header: 'Grantee principal', cell: (item) => text(item.GranteePrincipal) },
                            { id: 'operations', header: 'Operations', cell: (item) => (item.Operations || []).join(', ') || '\u2014' },
                            { id: 'name', header: 'Name', cell: (item) => text(item.Name) },
                            { id: 'created', header: 'Creation date', cell: (item) => stamp(item.CreationDate), width: 220 },
                            {
                              id: 'actions',
                              header: '',
                              width: 150,
                              cell: (item) => (
                                <SpaceBetween direction="horizontal" size="xs">
                                  <Button
                                    variant="inline-link"
                                    onClick={() => {
                                      setActiveGrant(item)
                                      setModal('revoke-grant')
                                    }}
                                  >
                                    Revoke
                                  </Button>
                                  <Button
                                    variant="inline-link"
                                    onClick={() => {
                                      setActiveGrant(item)
                                      setModal('retire-grant')
                                    }}
                                  >
                                    Retire
                                  </Button>
                                </SpaceBetween>
                              ),
                            },
                          ]}
                          empty={<Box textAlign="center">No grants on this key.</Box>}
                        />
                      ),
                    },
                  ]}
                />
              </SpaceBetween>
            )
          )}
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={modal === 'edit-description'}
        onDismiss={() => setModal('')}
        header="Edit key configuration"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  act(
                    'update-key-description',
                    { KeyId: keyId, Description: editDescription },
                    'update the key description',
                  )
                }
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Description" description="An empty description clears it.">
          <Textarea
            value={editDescription}
            onChange={({ detail }) => setEditDescription(detail.value)}
            ariaLabel="Description"
            rows={3}
          />
        </FormField>
      </Modal>

      <Modal
        visible={modal === 'schedule'}
        onDismiss={() => setModal('')}
        header="Schedule key deletion"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  act(
                    'schedule-key-deletion',
                    { KeyId: keyId, PendingWindowInDays: pendingWindow },
                    'schedule key deletion',
                  )
                }
              >
                Schedule deletion
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Schedule deletion for key <span className="mono">{meta.KeyId || keyId}</span>? The key
            is disabled immediately and deleted when the window ends.
          </Box>
          <FormField label="Pending window in days" description="Between 7 and 30 days.">
            <Input
              type="number"
              value={pendingWindow}
              onChange={({ detail }) => setPendingWindow(detail.value)}
              ariaLabel="Pending window in days"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'cancel'}
        onDismiss={() => setModal('')}
        header="Cancel key deletion"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() => act('cancel-key-deletion', { KeyId: keyId }, 'cancel key deletion')}
              >
                Confirm
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>Cancel the scheduled deletion of this key?</Box>
      </Modal>

      <Modal
        visible={modal === 'delete-material'}
        onDismiss={() => setModal('')}
        header="Delete current key material"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  act('delete-imported-key-material', { KeyId: keyId }, 'delete the imported key material')
                }
              >
                Delete key material
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>
          Delete the imported key material for this key? The key moves to PendingImport and is
          disabled until material is imported again.
        </Box>
      </Modal>

      <Modal
        visible={modal === 'replicate'}
        onDismiss={() => setModal('')}
        header="Replicate key"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!replicateForm.region.trim()}
                onClick={() =>
                  act(
                    'replicate-key',
                    {
                      KeyId: keyId,
                      ReplicaRegion: replicateForm.region.trim(),
                      ...(replicateForm.description.trim()
                        ? { Description: replicateForm.description.trim() }
                        : {}),
                    },
                    'replicate the key',
                  )
                }
              >
                Replicate
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Replica Region" constraintText="Required">
            <Input
              value={replicateForm.region}
              onChange={({ detail }) =>
                setReplicateForm((current) => ({ ...current, region: detail.value }))
              }
              placeholder="us-west-2"
              ariaLabel="Replica Region"
            />
          </FormField>
          <FormField label="Description">
            <Input
              value={replicateForm.description}
              onChange={({ detail }) =>
                setReplicateForm((current) => ({ ...current, description: detail.value }))
              }
              ariaLabel="Replica description"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'policy'}
        onDismiss={() => setModal('')}
        header="Edit key policy"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={savePolicy}>
                Save policy
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {policyError && <Alert type="error">{policyError}</Alert>}
          <PolicyEditor
            value={policyDraft}
            onChange={setPolicyDraft}
            label="Key policy (JSON)"
            rows={14}
            mode="resource"
          />
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'rotation'}
        onDismiss={() => setModal('')}
        header="Edit automatic key rotation"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={saveRotation}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Automatic key rotation">
            <RadioGroup
              value={rotationForm.enabled ? 'ENABLED' : 'DISABLED'}
              onChange={({ detail }) =>
                setRotationForm((current) => ({
                  ...current,
                  enabled: detail.value === 'ENABLED',
                }))
              }
              items={[
                { value: 'DISABLED', label: 'Disabled' },
                { value: 'ENABLED', label: 'Enabled' },
              ]}
            />
          </FormField>
          {rotationForm.enabled && (
            <FormField label="Rotation period in days" description="Between 90 and 365 days.">
              <Input
                type="number"
                value={rotationForm.period}
                onChange={({ detail }) =>
                  setRotationForm((current) => ({ ...current, period: detail.value }))
                }
                ariaLabel="Rotation period in days"
              />
            </FormField>
          )}
        </SpaceBetween>
      </Modal>

{modal === 'add-tag' && (
      <Modal
        visible={modal === 'add-tag'}
        onDismiss={() => setModal('')}
        header="Add tag"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!filledTagRows(tagRows).length} onClick={saveTag}>
                Add
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <KeyValueEditor items={tagRows} onChange={setTagRows} noun="Tag" />
      </Modal>
)}

      <Modal
        visible={modal === 'create-alias'}
        onDismiss={() => setModal('')}
        header="Create alias"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!aliasForm.name.trim()} onClick={saveCreateAlias}>
                Create alias
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Alias name" description="The console adds the alias/ prefix when it is missing.">
            <Input
              value={aliasForm.name}
              onChange={({ detail }) => setAliasForm((current) => ({ ...current, name: detail.value }))}
              placeholder="alias/my-key"
              ariaLabel="Alias name"
            />
          </FormField>
          <FormField label="Target key ID">
            <Input
              value={aliasForm.target}
              onChange={({ detail }) => setAliasForm((current) => ({ ...current, target: detail.value }))}
              ariaLabel="Target key ID"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'update-alias'}
        onDismiss={() => setModal('')}
        header="Update alias"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!aliasForm.target.trim()} onClick={saveUpdateAlias}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Alias <span className="mono">{activeAlias?.AliasName}</span>
          </Box>
          <FormField label="Target key ID">
            <Input
              value={aliasForm.target}
              onChange={({ detail }) => setAliasForm((current) => ({ ...current, target: detail.value }))}
              ariaLabel="Target key ID"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'delete-aliases'}
        onDismiss={() => setModal('')}
        header="Delete alias"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={deleteAliases}>
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>
          Delete {activeAlias ? activeAlias.AliasName : `${selectedAliases.length} selected alias(es)`}?
          Deleting an alias does not delete the key it points to.
        </Box>
      </Modal>

      <Modal
        visible={modal === 'import-material'}
        onDismiss={() => setModal('')}
        header="Import key material"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!importForm.token || !importForm.material.trim()}
                onClick={submitImport}
              >
                Import key material
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Wrapping algorithm">
            <Select
              selectedOption={optionFor(
                ['RSAES_OAEP_SHA_256', 'RSAES_OAEP_SHA_1', 'RSAES_PKCS1_V1_5'].map((value) => ({
                  label: value,
                  value,
                })),
                importForm.algorithm,
              )}
              options={['RSAES_OAEP_SHA_256', 'RSAES_OAEP_SHA_1', 'RSAES_PKCS1_V1_5'].map((value) => ({
                label: value,
                value,
              }))}
              onChange={({ detail }) =>
                setImportForm((current) => ({ ...current, algorithm: detail.selectedOption.value }))
              }
              ariaLabel="Wrapping algorithm"
            />
          </FormField>
          <FormField label="Wrapping key spec">
            <Select
              selectedOption={optionFor(
                ['RSA_2048', 'RSA_3072', 'RSA_4096'].map((value) => ({ label: value, value })),
                importForm.keySpec,
              )}
              options={['RSA_2048', 'RSA_3072', 'RSA_4096'].map((value) => ({ label: value, value }))}
              onChange={({ detail }) =>
                setImportForm((current) => ({ ...current, keySpec: detail.selectedOption.value }))
              }
              ariaLabel="Wrapping key spec"
            />
          </FormField>
          <Button onClick={getImportParams} loading={busy}>
            Get parameters for import
          </Button>
          {importForm.token && (
            <SpaceBetween size="m">
              <FormField label="Public key (base64)">
                <Textarea value={importForm.publicKey} readOnly rows={4} ariaLabel="Public key" />
              </FormField>
              <FormField
                label="Import token"
                description={importForm.validTo ? `Valid to ${stamp(importForm.validTo)}` : undefined}
              >
                <Textarea value={importForm.token} readOnly rows={2} ariaLabel="Import token" />
              </FormField>
              <FormField label="Encrypted key material (base64)">
                <Textarea
                  value={importForm.material}
                  onChange={({ detail }) =>
                    setImportForm((current) => ({ ...current, material: detail.value }))
                  }
                  rows={4}
                  ariaLabel="Encrypted key material"
                />
              </FormField>
              <FormField label="Expiration model">
                <Select
                  selectedOption={optionFor(
                    [
                      { label: 'Key material does not expire', value: 'KEY_MATERIAL_DOES_NOT_EXPIRE' },
                      { label: 'Key material expires', value: 'KEY_MATERIAL_EXPIRES' },
                    ],
                    importForm.model,
                  )}
                  options={[
                    { label: 'Key material does not expire', value: 'KEY_MATERIAL_DOES_NOT_EXPIRE' },
                    { label: 'Key material expires', value: 'KEY_MATERIAL_EXPIRES' },
                  ]}
                  onChange={({ detail }) =>
                    setImportForm((current) => ({ ...current, model: detail.selectedOption.value }))
                  }
                  ariaLabel="Expiration model"
                />
              </FormField>
              {importForm.model === 'KEY_MATERIAL_EXPIRES' && (
                <FormField label="Valid to (Unix seconds)">
                  <Input
                    value={importForm.expiresAt}
                    onChange={({ detail }) =>
                      setImportForm((current) => ({ ...current, expiresAt: detail.value }))
                    }
                    ariaLabel="Valid to"
                  />
                </FormField>
              )}
            </SpaceBetween>
          )}
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'create-grant'}
        onDismiss={() => setModal('')}
        header="Create grant"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!grantForm.principal.trim() || !grantForm.operations.trim()}
                onClick={saveGrant}
              >
                Create grant
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Grantee principal" constraintText="Required">
            <Input
              value={grantForm.principal}
              onChange={({ detail }) => setGrantForm((current) => ({ ...current, principal: detail.value }))}
              placeholder="arn:aws:iam::111111111111:role/example"
              ariaLabel="Grantee principal"
            />
          </FormField>
          <FormField label="Operations" constraintText="Required" description="Comma-separated grant operations.">
            <Input
              value={grantForm.operations}
              onChange={({ detail }) => setGrantForm((current) => ({ ...current, operations: detail.value }))}
              placeholder="Encrypt, Decrypt"
              ariaLabel="Operations"
            />
          </FormField>
          <FormField label="Grant name">
            <Input
              value={grantForm.name}
              onChange={({ detail }) => setGrantForm((current) => ({ ...current, name: detail.value }))}
              ariaLabel="Grant name"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'revoke-grant'}
        onDismiss={() => setModal('')}
        header="Revoke grant"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  act(
                    'revoke-grant',
                    { KeyId: keyId, GrantId: activeGrant?.GrantId || '' },
                    'revoke the grant',
                  )
                }
              >
                Revoke
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>Revoke grant <span className="mono">{activeGrant?.GrantId}</span>?</Box>
      </Modal>

      <Modal
        visible={modal === 'retire-grant'}
        onDismiss={() => setModal('')}
        header="Retire grant"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  act(
                    'retire-grant',
                    { KeyId: meta.Arn || keyId, GrantId: activeGrant?.GrantId || '' },
                    'retire the grant',
                  )
                }
              >
                Retire
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>Retire grant <span className="mono">{activeGrant?.GrantId}</span>?</Box>
      </Modal>
    </Shell>
  )
}
