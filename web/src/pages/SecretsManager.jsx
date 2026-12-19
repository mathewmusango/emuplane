// AWS Secrets Manager: the secrets list, the Store a new secret wizard and a secret's
// details, value, versions, rotation, replication, tags and resource policy.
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
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import Tiles from '@cloudscape-design/components/tiles'
import Toggle from '@cloudscape-design/components/toggle'
import Wizard from '@cloudscape-design/components/wizard'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import { PolicyEditor } from '../components/PolicyEditor'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

const SERVICE = 'secretsmanager'
const KMS_DEFAULT = 'aws/secretsmanager'

const run = (payload) => api.exec(payload, { keepErrors: true })

function payloadOf(answer) {
  try {
    return JSON.parse(answer?.body || '{}')
  } catch {
    return {}
  }
}

function reply(answer, what) {
  if (answer?.ok) return ''
  return `Could not ${what}: ${answer?.error || `HTTP ${answer?.status || 0}`}.`
}

function text(value, fallback = '\u2014') {
  return value === undefined || value === null || value === '' ? fallback : String(value)
}

function stamp(seconds) {
  const number = Number(seconds)
  if (!seconds || !number) return '\u2014'
  const millis = number < 1e12 ? number * 1000 : number
  return `${new Date(millis).toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

function base64Encode(value) {
  const bytes = new TextEncoder().encode(String(value))
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary)
}

function base64Decode(value) {
  const binary = atob(String(value || ''))
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function flatEntries(value) {
  try {
    const parsed = JSON.parse(value)
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Object.values(parsed).every(
        (item) => item === null || ['string', 'number', 'boolean'].includes(typeof item),
      )
    ) {
      return Object.entries(parsed).map(([key, item]) => ({
        key,
        value: item === null ? '' : String(item),
      }))
    }
  } catch {
    // A plaintext secret is expected to fail JSON parsing.
  }
  return null
}

function blankRow() {
  return { key: '', value: '', type: 'String' }
}

function secretPayload(mode, rows, plaintext) {
  if (mode === 'plaintext') return { SecretString: plaintext }
  const value = {}
  let binary = false
  for (const row of rows) {
    const key = String(row.key || '').trim()
    if (!key) continue
    value[key] = row.value
    if (row.type === 'Base64') binary = true
  }
  const json = JSON.stringify(value)
  return binary ? { SecretBinary: base64Encode(json) } : { SecretString: json }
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

function TagInputs({ tags, setTags }) {
  return (
    <SpaceBetween size="s">
      {tags.map((tag, index) => (
        <SpaceBetween key={index} direction="horizontal" size="xs">
          <Input
            ariaLabel={`Tag key ${index + 1}`}
            placeholder="Key"
            value={tag.key}
            onChange={({ detail }) =>
              setTags((all) =>
                all.map((item, position) =>
                  position === index ? { ...item, key: detail.value } : item,
                ),
              )
            }
          />
          <Input
            ariaLabel={`Tag value ${index + 1}`}
            placeholder="Value"
            value={tag.value}
            onChange={({ detail }) =>
              setTags((all) =>
                all.map((item, position) =>
                  position === index ? { ...item, value: detail.value } : item,
                ),
              )
            }
          />
          <Button
            variant="inline-link"
            onClick={() => setTags((all) => all.filter((_, position) => position !== index))}
          >
            Remove
          </Button>
        </SpaceBetween>
      ))}
      <Button onClick={() => setTags((all) => [...all, { key: '', value: '' }])}>
        Add new tag
      </Button>
    </SpaceBetween>
  )
}

function SecretValueEditor({ mode, setMode, rows, setRows, plaintext, setPlaintext }) {
  const keyValue = (
    <SpaceBetween size="s">
      <Table
        items={rows.map((row, index) => ({ ...row, index }))}
        trackBy={(item) => String(item.index)}
        columnDefinitions={[
          {
            id: 'key',
            header: 'Secret key',
            cell: (item) => (
              <Input
                ariaLabel={`Secret key ${item.index + 1}`}
                value={item.key}
                onChange={({ detail }) =>
                  setRows((all) =>
                    all.map((row, position) =>
                      position === item.index ? { ...row, key: detail.value } : row,
                    ),
                  )
                }
              />
            ),
          },
          {
            id: 'value',
            header: 'Secret value',
            cell: (item) => (
              <Input
                ariaLabel={`Secret value ${item.index + 1}`}
                value={item.value}
                onChange={({ detail }) =>
                  setRows((all) =>
                    all.map((row, position) =>
                      position === item.index ? { ...row, value: detail.value } : row,
                    ),
                  )
                }
              />
            ),
          },
          {
            id: 'type',
            header: 'Secret value type',
            cell: (item) => (
              <Select
                ariaLabel={`Secret value type ${item.index + 1}`}
                selectedOption={{ label: item.type || 'String', value: item.type || 'String' }}
                options={[
                  { label: 'String', value: 'String' },
                  { label: 'Base64', value: 'Base64' },
                ]}
                onChange={({ detail }) =>
                  setRows((all) =>
                    all.map((row, position) =>
                      position === item.index
                        ? { ...row, type: detail.selectedOption?.value || 'String' }
                        : row,
                    ),
                  )
                }
              />
            ),
          },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <Button
                variant="inline-link"
                onClick={() =>
                  setRows((all) =>
                    all.length === 1
                      ? [blankRow()]
                      : all.filter((_, position) => position !== item.index),
                  )
                }
              >
                Remove
              </Button>
            ),
          },
        ]}
        empty={<Box textAlign="center">No key/value pairs.</Box>}
      />
      <Button onClick={() => setRows((all) => [...all, blankRow()])}>Add row</Button>
    </SpaceBetween>
  )
  return (
    <Tabs
      activeTabId={mode}
      onChange={({ detail }) => setMode(detail.activeTabId)}
      tabs={[
        { id: 'keyvalue', label: 'Key/value', content: keyValue },
        {
          id: 'plaintext',
          label: 'Plaintext',
          content: (
            <FormField label="Plaintext secret value">
              <Textarea
                ariaLabel="Plaintext secret value"
                rows={5}
                value={plaintext}
                onChange={({ detail }) => setPlaintext(detail.value)}
              />
            </FormField>
          ),
        },
      ]}
    />
  )
}

function secretsBreadcrumbs(region, ...rest) {
  const home = `/secretsmanager/home?region=${region}`
  return [
    { text: 'AWS Secrets Manager', href: home },
    { text: 'Secrets', href: home },
    ...rest,
  ]
}

export function SecretsManagerSecrets() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'list-secrets',
        params: { IncludePlannedDeletion: true },
      })
      const problem = reply(answer, 'read secrets')
      if (problem) {
        setError(problem)
        setRows([])
        return
      }
      setRows(payloadOf(answer).SecretList || [])
      setError('')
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
    navigate(`/secretsmanager/secrets/${encodeURIComponent(item.ARN || item.Name)}?region=${region}`)

  return (
    <Shell activeHref="/secretsmanager/home" breadcrumbs={secretsBreadcrumbs(region)}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Secrets in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <ButtonDropdown
                  items={[{ id: 'store', text: 'Store a new secret' }]}
                  onItemClick={({ detail }) => {
                    if (detail.id === 'store') {
                      navigate(`/secretsmanager/create?region=${region}`)
                    }
                  }}
                >
                  Create
                </ButtonDropdown>
              </SpaceBetween>
            }
          >
            Secrets
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && (
            <Alert type="error" header="Could not read secrets">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="secretsmanager-secrets"
            items={rows}
            paginated
            itemNoun="secrets"
            preferencesTitle="Secret preferences"
            filterPlaceholder="Filter secrets by name, description, tag key, tag value, owning service or primary Region"
            loading={loading}
            loadingText="Reading secrets"
            trackBy={(item) => item.ARN || item.Name}
            columnDefinitions={[
              {
                id: 'name',
                header: 'Secret name',
                cell: (item) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant="inline-link" onClick={() => open(item)}>
                      {item.Name || item.ARN}
                    </Button>
                    {item.DeletedDate && (
                      <StatusIndicator type="pending">
                        Scheduled deletion
                      </StatusIndicator>
                    )}
                  </SpaceBetween>
                ),
                sortingField: 'Name',
              },
              {
                id: 'description',
                header: 'Description',
                cell: (item) => text(item.Description),
                sortingField: 'Description',
              },
              {
                id: 'retrieved',
                header: 'Last retrieved (UTC)',
                cell: (item) => stamp(item.LastAccessedDate),
                sortingValue: (item) => Number(item.LastAccessedDate) || 0,
                width: 220,
              },
              {
                id: 'created',
                header: 'Created on (UTC)',
                cell: (item) => stamp(item.CreatedDate),
                sortingValue: (item) => Number(item.CreatedDate) || 0,
                width: 220,
              },
            ]}
            header={<Header counter={`(${rows.length})`}>Secrets</Header>}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">
                    No secrets in this account and region yet.
                  </Box>
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/secretsmanager/create?region=${region}`)}
                  >
                    Store a new secret
                  </Button>
                </SpaceBetween>
              </Box>
            }
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

const SECRET_TYPES = [
  {
    value: 'rds',
    label: 'Credentials for Amazon RDS database',
    description: 'Credentials for an Amazon RDS database.',
  },
  {
    value: 'docdb',
    label: 'Credentials for Amazon DocumentDB database',
    description: 'Credentials for an Amazon DocumentDB cluster.',
  },
  {
    value: 'redshift',
    label: 'Credentials for Amazon Redshift data warehouse',
    description: 'Credentials for an Amazon Redshift data warehouse.',
  },
  {
    value: 'other-db',
    label: 'Credentials for other database',
    description: 'Credentials for a database outside AWS.',
  },
  {
    value: 'external',
    label: 'Managed external secret',
    description: 'Secrets managed by your third-party software platforms.',
  },
  {
    value: 'other',
    label: 'Other type of secret',
    description: 'API key, OAuth token, other.',
  },
]

const TYPE_LABEL = Object.fromEntries(SECRET_TYPES.map((item) => [item.value, item.label]))

const OTHER_ENGINES = [
  { value: 'mariadb', label: 'MariaDB', port: '3306' },
  { value: 'mysql', label: 'MySQL', port: '3306' },
  { value: 'postgresql', label: 'PostgreSQL', port: '5432' },
  { value: 'oracle', label: 'Oracle Database', port: '1521' },
  { value: 'sqlserver', label: 'SQL Server', port: '1433' },
]

const PARTNERS = [
  {
    value: 'auth0',
    label: 'Auth0 OAuth Client Secret',
    description: 'Automatically rotate the client secret of an Auth0 application.',
  },
  {
    value: 'bigid',
    label: 'BigID Refresh Token',
    description: 'Automate token rotation for scanners deployed in your environment.',
  },
  {
    value: 'cisco',
    label: 'Cisco Security Platform API Key',
    description: 'Automatically rotate Cisco Security Platform API keys.',
  },
  {
    value: 'confluent',
    label: 'Confluent Cloud API Key Credentials',
    description: 'Manage and automatically rotate Confluent Cloud API key credentials.',
  },
  {
    value: 'databricks-pat',
    label: 'Databricks Personal Access Token',
    description: 'Automatically rotate Databricks personal access tokens.',
  },
  {
    value: 'databricks-oauth',
    label: 'Databricks Service Principal OAuth Client Secret',
    description: 'Automatically rotate Databricks service principal OAuth client secrets.',
  },
]

export function SecretsManagerCreate() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [secretType, setSecretType] = useState('rds')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [engine, setEngine] = useState('mariadb')
  const [host, setHost] = useState('127.0.0.1')
  const [database, setDatabase] = useState('')
  const [port, setPort] = useState('')
  const [partner, setPartner] = useState('')
  const [partnerSearch, setPartnerSearch] = useState('')
  const [valueMode, setValueMode] = useState('keyvalue')
  const [valueRows, setValueRows] = useState([blankRow()])
  const [plaintext, setPlaintext] = useState('')
  const [kmsMode, setKmsMode] = useState(KMS_DEFAULT)
  const [kmsArn, setKmsArn] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [tags, setTags] = useState([])
  const [rotationOn, setRotationOn] = useState(false)
  const [rotationLambda, setRotationLambda] = useState('')
  const [rotationDays, setRotationDays] = useState('30')

  const engineOption = OTHER_ENGINES.find((item) => item.value === engine) || OTHER_ENGINES[0]
  const partnerItems = PARTNERS.filter((item) =>
    `${item.label} ${item.description}`.toLowerCase().includes(partnerSearch.trim().toLowerCase()),
  )

  const generatePassword = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'get-random-password',
        params: { PasswordLength: '32', ExcludePunctuation: true },
      })
      const problem = reply(answer, 'generate a password')
      if (problem) {
        setError(problem)
        return
      }
      setPassword(payloadOf(answer).RandomPassword || '')
      setShowPassword(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const buildSecret = () => {
    if (secretType === 'other') return secretPayload(valueMode, valueRows, plaintext)
    if (secretType === 'other-db') {
      const value = {
        engine,
        host: host.trim(),
        port: Number(port) || Number(engineOption.port),
        username,
        password,
      }
      if (database.trim()) value.dbname = database.trim()
      return { SecretString: JSON.stringify(value) }
    }
    return { SecretString: JSON.stringify({ username, password }) }
  }

  const validateStep = (index) => {
    if (index === 0) {
      if (secretType === 'external') {
        return 'Managed external secrets are not available in this emulator. Choose Other type of secret.'
      }
      if (secretType === 'other') {
        if (valueMode === 'keyvalue') {
          return valueRows.some((row) => row.key.trim() && String(row.value ?? '').trim())
            ? ''
            : 'Enter at least one secret key and value.'
        }
        return plaintext.trim() ? '' : 'Enter a secret value.'
      }
      if (!username.trim() || !password) return 'Enter a username and password.'
      return ''
    }
    if (index === 1) return name.trim() ? '' : 'Enter a secret name.'
    if (index === 2) {
      if (!rotationOn) return ''
      if (!rotationLambda.trim()) return 'Enter the rotation function ARN.'
      const days = Number(rotationDays)
      if (!Number.isInteger(days) || days < 1 || days > 1000) {
        return 'Rotation frequency must be between 1 and 1000 days.'
      }
      return ''
    }
    return ''
  }

  const onNavigate = ({ detail }) => {
    const target = detail.requestedStepIndex
    if (target === step || target < 0 || target > 3) return
    if (target > step) {
      for (let index = step; index < target; index += 1) {
        const problem = validateStep(index)
        if (problem) {
          setStep(index)
          setError(problem)
          return
        }
      }
    }
    setError('')
    setStep(target)
  }

  const submit = async () => {
    for (let index = 0; index < 3; index += 1) {
      const problem = validateStep(index)
      if (problem) {
        setStep(index)
        setError(problem)
        return
      }
    }
    setBusy(true)
    setError('')
    try {
      const cleanTags = tags
        .filter((tag) => tag.key.trim())
        .map((tag) => ({ Key: tag.key.trim(), Value: tag.value }))
      const params = {
        Name: name.trim(),
        Description: description,
        ...buildSecret(),
      }
      if (cleanTags.length) params.Tags = JSON.stringify(cleanTags)
      if (kmsMode === 'custom' && kmsArn.trim()) params.KmsKeyId = kmsArn.trim()
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'create-secret',
        params,
      })
      const problem = reply(answer, 'create the secret')
      if (problem) {
        setError(problem)
        return
      }
      const arn = payloadOf(answer).ARN || name.trim()
      let notice = ''
      if (rotationOn) {
        const rotated = await run({
          account,
          region,
          service: SERVICE,
          operation: 'rotate-secret',
          params: {
            SecretId: arn,
            RotationLambdaARN: rotationLambda.trim(),
            AutomaticallyAfterDays: rotationDays,
          },
        })
        if (!rotated.ok) {
          // The secret exists; report the rotation refusal on its page instead of losing it.
          notice = reply(rotated, 'configure rotation')
        }
      }
      navigate(`/secretsmanager/secrets/${encodeURIComponent(arn)}?region=${region}`, {
        state: notice ? { emuplaneFlash: notice } : null,
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const credentialFields = (
    <Container header={<Header variant="h2">Credentials</Header>}>
      <SpaceBetween size="m">
        <FormField label="Username">
          <Input
            ariaLabel="Username"
            value={username}
            onChange={({ detail }) => setUsername(detail.value)}
          />
        </FormField>
        <FormField label="Password">
          <SpaceBetween direction="horizontal" size="xs">
            <Input
              ariaLabel="Password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={({ detail }) => setPassword(detail.value)}
            />
            <Button loading={busy} onClick={generatePassword}>
              Generate password
            </Button>
          </SpaceBetween>
        </FormField>
        <Checkbox
          checked={showPassword}
          onChange={({ detail }) => setShowPassword(detail.checked)}
        >
          Show password
        </Checkbox>
      </SpaceBetween>
    </Container>
  )

  const encryptionKey = (
    <Container header={<Header variant="h2">Encryption key</Header>}>
      <SpaceBetween size="m">
        <FormField
          label="Encryption key"
          description="Choose the KMS key Secrets Manager uses to encrypt the secret."
        >
          <Select
            selectedOption={{
              label: kmsMode === KMS_DEFAULT ? KMS_DEFAULT : 'Customer managed key ARN',
              value: kmsMode,
            }}
            options={[
              { label: KMS_DEFAULT, value: KMS_DEFAULT },
              { label: 'Customer managed key ARN', value: 'custom' },
            ]}
            onChange={({ detail }) => setKmsMode(detail.selectedOption?.value || KMS_DEFAULT)}
          />
        </FormField>
        {kmsMode === 'custom' && (
          <FormField label="Customer managed key ARN">
            <Input
              ariaLabel="Customer managed key ARN"
              value={kmsArn}
              placeholder="arn:aws:kms:us-east-1:111111111111:key/…"
              onChange={({ detail }) => setKmsArn(detail.value)}
            />
          </FormField>
        )}
      </SpaceBetween>
    </Container>
  )

  const databasePlaceholder = (
    <Container header={<Header variant="h2">Database</Header>}>
      <SpaceBetween size="m">
        <Table
          items={[]}
          columnDefinitions={[
            { id: 'instance', header: 'DB instance', cell: (item) => item.name },
            { id: 'engine', header: 'DB engine', cell: (item) => item.engine },
            { id: 'status', header: 'Status', cell: (item) => item.status },
          ]}
          empty={<Box textAlign="center">No databases</Box>}
        />
        <Box color="text-body-secondary">
          This console has no RDS, DocumentDB or Redshift inventory to attach; the
          credentials JSON is stored as the secret. Rotation can be configured with a
          Lambda ARN on the secret's page.
        </Box>
      </SpaceBetween>
    </Container>
  )

  const stepOne = (
    <SpaceBetween size="l">
      <FormField label="Secret type">
        <Tiles
          columns={3}
          value={secretType}
          onChange={({ detail }) => {
            setSecretType(detail.value)
            setError('')
          }}
          items={SECRET_TYPES}
        />
      </FormField>

      {secretType === 'other' && (
        <Container header={<Header variant="h2">Key/value pairs</Header>}>
          <SecretValueEditor
            mode={valueMode}
            setMode={setValueMode}
            rows={valueRows}
            setRows={setValueRows}
            plaintext={plaintext}
            setPlaintext={setPlaintext}
          />
        </Container>
      )}

      {(secretType === 'rds' || secretType === 'docdb' || secretType === 'redshift') && (
        <>
          {credentialFields}
          {databasePlaceholder}
        </>
      )}

      {secretType === 'other-db' && (
        <>
          {credentialFields}
          <Container header={<Header variant="h2">Database</Header>}>
            <SpaceBetween size="m">
              <FormField label="Database engine">
                <Tiles
                  columns={3}
                  value={engine}
                  onChange={({ detail }) => setEngine(detail.value)}
                  items={OTHER_ENGINES.map((entry) => ({
                    value: entry.value,
                    label: entry.label,
                  }))}
                />
              </FormField>
              <ColumnLayout columns={3}>
                <FormField label="Server address">
                  <Input
                    ariaLabel="Server address"
                    value={host}
                    onChange={({ detail }) => setHost(detail.value)}
                  />
                </FormField>
                <FormField label="Database name">
                  <Input
                    ariaLabel="Database name"
                    value={database}
                    onChange={({ detail }) => setDatabase(detail.value)}
                  />
                </FormField>
                <FormField label="Port">
                  <Input
                    ariaLabel="Port"
                    value={port}
                    placeholder={engineOption.port}
                    onChange={({ detail }) => setPort(detail.value)}
                  />
                </FormField>
              </ColumnLayout>
            </SpaceBetween>
          </Container>
        </>
      )}

      {secretType === 'external' && (
        <Container header={<Header variant="h2">Managed external secret</Header>}>
          <SpaceBetween size="m">
            <Alert type="info">
              Managed external secrets need a third-party partner integration, which this
              emulator does not provide. Choose Other type of secret to store a value.
            </Alert>
            <FormField label="Search for partners">
              <Input
                ariaLabel="Search for partners"
                value={partnerSearch}
                onChange={({ detail }) => setPartnerSearch(detail.value)}
              />
            </FormField>
            <Tiles
              columns={3}
              value={partner}
              onChange={({ detail }) => setPartner(detail.value)}
              items={partnerItems}
            />
          </SpaceBetween>
        </Container>
      )}

      {encryptionKey}
    </SpaceBetween>
  )

  const stepTwo = (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Secret details</Header>}>
        <SpaceBetween size="m">
          <FormField
            label="Secret name"
            description="Secret names must be unique in this account and Region."
            constraintText="Required"
          >
            <Input
              ariaLabel="Secret name"
              value={name}
              onChange={({ detail }) => setName(detail.value)}
            />
          </FormField>
          <FormField label="Description - optional">
            <Input
              ariaLabel="Description"
              value={description}
              onChange={({ detail }) => setDescription(detail.value)}
            />
          </FormField>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Tags</Header>}>
        <TagInputs tags={tags} setTags={setTags} />
      </Container>
    </SpaceBetween>
  )

  const stepThree = (
    <Container header={<Header variant="h2">Automatic rotation</Header>}>
      <SpaceBetween size="m">
        <Toggle
          checked={rotationOn}
          onChange={({ detail }) => setRotationOn(detail.checked)}
        >
          Turn on automatic rotation
        </Toggle>
        {rotationOn && (
          <>
            <FormField
              label="Rotation function ARN"
              description="The Lambda function Secrets Manager calls to rotate this secret."
            >
              <Input
                ariaLabel="Rotation function ARN"
                value={rotationLambda}
                placeholder={`arn:aws:lambda:${region}:${account}:function:rotate-secret`}
                onChange={({ detail }) => setRotationLambda(detail.value)}
              />
            </FormField>
            <FormField label="Rotate every (days)">
              <Input
                ariaLabel="Rotate every (days)"
                type="number"
                value={rotationDays}
                onChange={({ detail }) => setRotationDays(detail.value)}
              />
            </FormField>
          </>
        )}
      </SpaceBetween>
    </Container>
  )

  const cleanTags = tags.filter((tag) => tag.key.trim())
  const valueSummary =
    secretType === 'other'
      ? valueMode === 'keyvalue'
        ? `Key/value pairs (${valueRows.filter((row) => row.key.trim()).length})`
        : 'Plaintext'
      : secretType === 'other-db'
        ? `${engineOption.label} · ${host || 'no host'}${database ? ` · ${database}` : ''}`
        : `${username || 'no username'} · password set`

  const stepFour = (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Review</Header>}>
        <ColumnLayout columns={3} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Secret type</Box>
            {TYPE_LABEL[secretType] || secretType}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Secret name</Box>
            {name || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Description</Box>
            {description || '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Secret value</Box>
            {valueSummary}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Encryption key</Box>
            {kmsMode === 'custom' ? kmsArn || 'Customer managed key' : KMS_DEFAULT}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Tags</Box>
            {cleanTags.length ? `${cleanTags.length} tag(s)` : '\u2014'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Automatic rotation</Box>
            {rotationOn ? `Every ${rotationDays} day(s) · ${rotationLambda || 'no function'}` : 'Off'}
          </Box>
        </ColumnLayout>
      </Container>
    </SpaceBetween>
  )

  const steps = [
    {
      title: 'Choose secret type',
      description: 'Choose the type of secret you want to store.',
      content: stepOne,
      errorText: step === 0 ? error || undefined : undefined,
    },
    {
      title: 'Configure secret',
      description: 'Name the secret, describe it and add any tags.',
      content: stepTwo,
      errorText: step === 1 ? error || undefined : undefined,
    },
    {
      title: 'Configure rotation',
      description: 'Optionally turn on automatic rotation.',
      content: stepThree,
      isOptional: true,
      errorText: step === 2 ? error || undefined : undefined,
    },
    {
      title: 'Review',
      description: 'Review the secret before storing it.',
      content: stepFour,
      errorText: step === 3 ? error || undefined : undefined,
    },
  ]

  return (
    <Shell
      activeHref="/secretsmanager/home"
      breadcrumbs={secretsBreadcrumbs(region, { text: 'Store a new secret' })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Choose a secret type, configure it and optionally set up rotation."
          >
            Store a new secret
          </Header>
        }
      >
        <Wizard
          steps={steps}
          activeStepIndex={step}
          onNavigate={onNavigate}
          onSubmit={submit}
          onCancel={() => navigate(`/secretsmanager/home?region=${region}`)}
          submitButtonText="Store"
          isLoadingNextStep={busy}
          i18nStrings={{
            stepNumberLabel: (number) => `Step ${number}`,
            collapsedStepsLabel: (number, total) => `Step ${number} of ${total}`,
            optional: ' - optional',
            cancelButton: 'Cancel',
            previousButton: 'Previous',
            nextButton: 'Next',
            navigationAriaLabel: 'Steps',
          }}
        />
      </ContentLayout>
    </Shell>
  )
}

function optionForRegion(value) {
  return value ? { label: value, value } : null
}

export function SecretsManagerSecret() {
  const { name: rawName } = useParams()
  const secretId = rawName || ''
  const navigate = useNavigate()
  const location = useLocation()
  const { account, region, meta } = useSession()
  const [flash, addFlash] = useFlash()
  const [tab, setTab] = useState('details')
  const [details, setDetails] = useState(null)
  const [versions, setVersions] = useState([])
  const [policy, setPolicy] = useState('')
  const [policyDraft, setPolicyDraft] = useState('')
  const [policyNotice, setPolicyNotice] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')

  const [editDescription, setEditDescription] = useState('')
  const [editKms, setEditKms] = useState('')
  const [deleteMode, setDeleteMode] = useState('window')
  const [deleteDays, setDeleteDays] = useState('30')

  const [retrieved, setRetrieved] = useState(null)
  const [valueLoading, setValueLoading] = useState(false)
  const [valueMode, setValueMode] = useState('keyvalue')
  const [valueRows, setValueRows] = useState([blankRow()])
  const [valuePlaintext, setValuePlaintext] = useState('')

  const [stageForm, setStageForm] = useState({ stage: '', moveTo: '', removeFrom: '' })
  const [newVersion, setNewVersion] = useState({ secret: '', stages: '' })

  const [rotationLambda, setRotationLambda] = useState('')
  const [rotationDays, setRotationDays] = useState('30')

  const [replicaRegion, setReplicaRegion] = useState('')
  const [replicaKms, setReplicaKms] = useState('')
  const [replicaForce, setReplicaForce] = useState(false)
  const [removeRegion, setRemoveRegion] = useState('')

  const [tagKey, setTagKey] = useState('')
  const [tagValue, setTagValue] = useState('')

  useEffect(() => {
    const pending = location.state?.emuplaneFlash
    if (pending) addFlash('error', pending)
  }, [addFlash, location.state])

  useEffect(() => {
    setRetrieved(null)
  }, [secretId, region])

  const load = useCallback(async () => {
    if (!account || !secretId) return
    setLoading(true)
    try {
      const [described, listed, gotPolicy] = await Promise.all([
        run({
          account,
          region,
          service: SERVICE,
          operation: 'describe-secret',
          params: { SecretId: secretId },
        }),
        run({
          account,
          region,
          service: SERVICE,
          operation: 'list-secret-version-ids',
          params: { SecretId: secretId },
        }),
        run({
          account,
          region,
          service: SERVICE,
          operation: 'get-resource-policy',
          params: { SecretId: secretId },
        }),
      ])
      const problem = reply(described, 'read the secret')
      if (problem) {
        setError(problem)
        setDetails(null)
      } else {
        setError('')
        setDetails(payloadOf(described))
      }
      setVersions(listed.ok ? payloadOf(listed).Versions || [] : [])
      setPolicy(gotPolicy.ok ? payloadOf(gotPolicy).ResourcePolicy || '' : '')
    } catch (err) {
      setError(err.message)
      setDetails(null)
    } finally {
      setLoading(false)
    }
  }, [account, region, secretId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    setPolicyDraft(policy || '')
  }, [policy])

  const act = async (operation, params, done) => {
    setBusy(true)
    try {
      const answer = await run({ account, region, service: SERVICE, operation, params })
      const problem = reply(answer, done)
      if (problem) {
        addFlash('error', problem)
        return false
      }
      addFlash('success', `${done.charAt(0).toUpperCase()}${done.slice(1)}.`)
      await load()
      return true
    } finally {
      setBusy(false)
    }
  }

  const retrieve = async () => {
    setValueLoading(true)
    try {
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'get-secret-value',
        params: { SecretId: secretId },
      })
      const problem = reply(answer, 'retrieve the secret value')
      if (problem) {
        addFlash('error', problem)
        return
      }
      setRetrieved(payloadOf(answer))
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setValueLoading(false)
    }
  }

  const retrievedView = useMemo(() => {
    if (!retrieved) return null
    if (retrieved.SecretString !== undefined && retrieved.SecretString !== null) {
      return {
        binary: false,
        text: retrieved.SecretString,
        entries: flatEntries(retrieved.SecretString),
      }
    }
    if (retrieved.SecretBinary !== undefined && retrieved.SecretBinary !== null) {
      let decoded = ''
      try {
        decoded = base64Decode(retrieved.SecretBinary)
      } catch {
        decoded = ''
      }
      return {
        binary: true,
        text: decoded || String(retrieved.SecretBinary),
        entries: decoded ? flatEntries(decoded) : null,
      }
    }
    return { binary: false, text: '', entries: null }
  }, [retrieved])

  const openEditDetails = () => {
    setEditDescription(details?.Description || '')
    setEditKms(details?.KmsKeyId || '')
    setModal('edit')
  }

  const saveDetails = async () => {
    const params = { SecretId: secretId, Description: editDescription }
    if (editKms.trim()) params.KmsKeyId = editKms.trim()
    const ok = await act('update-secret', params, 'update the secret')
    if (ok) setModal('')
  }

  const deleteSecret = async () => {
    const params = { SecretId: secretId }
    if (deleteMode === 'force') params.ForceDeleteWithoutRecovery = true
    else params.RecoveryWindowInDays = deleteDays
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'delete-secret',
        params,
      })
      const problem = reply(answer, 'delete the secret')
      if (problem) {
        addFlash('error', problem)
        return
      }
      setModal('')
      if (deleteMode === 'force') {
        navigate(`/secretsmanager/home?region=${region}`)
      } else {
        addFlash('success', 'Secret scheduled for deletion.')
        await load()
      }
    } finally {
      setBusy(false)
    }
  }

  const restoreSecret = () => act('restore-secret', { SecretId: secretId }, 'restore the secret')

  const startValueEdit = () => {
    if (retrievedView?.entries) {
      setValueMode('keyvalue')
      setValueRows(retrievedView.entries.map((row) => ({ ...row, type: 'String' })))
      setValuePlaintext('')
    } else {
      setValueMode('plaintext')
      setValuePlaintext(retrievedView?.text || '')
      setValueRows([blankRow()])
    }
    setModal('value')
  }

  const saveValue = async () => {
    const payload = secretPayload(valueMode, valueRows, valuePlaintext)
    const hasValue =
      valueMode === 'plaintext'
        ? Boolean(valuePlaintext.trim())
        : valueRows.some((row) => row.key.trim() && String(row.value ?? '').trim())
    if (!hasValue) {
      addFlash('error', 'Enter the secret value before saving.')
      return
    }
    const ok = await act('put-secret-value', { SecretId: secretId, ...payload }, 'update the secret value')
    if (ok) {
      setModal('')
      await retrieve()
    }
  }

  const saveNewVersion = async () => {
    if (!newVersion.secret.trim()) {
      addFlash('error', 'Enter a secret value before saving.')
      return
    }
    const params = { SecretId: secretId, SecretString: newVersion.secret }
    if (newVersion.stages.trim()) params.VersionStages = newVersion.stages.trim()
    const ok = await act('put-secret-value', params, 'put the new version')
    if (ok) {
      setModal('')
      setNewVersion({ secret: '', stages: '' })
    }
  }

  const saveStage = async () => {
    const params = { SecretId: secretId, VersionStage: stageForm.stage.trim() }
    if (stageForm.moveTo) params.MoveToVersionId = stageForm.moveTo
    if (stageForm.removeFrom) params.RemoveFromVersionId = stageForm.removeFrom
    const ok = await act(
      'update-secret-version-stage',
      params,
      'update the version stage',
    )
    if (ok) setModal('')
  }

  const openRotation = () => {
    setRotationLambda(details?.RotationLambdaARN || '')
    setRotationDays(String(details?.RotationRules?.AutomaticallyAfterDays || 30))
    setModal('rotation')
  }

  const saveRotation = async () => {
    const params = {
      SecretId: secretId,
      RotationLambdaARN: rotationLambda.trim(),
      AutomaticallyAfterDays: rotationDays,
    }
    const ok = await act('rotate-secret', params, 'configure rotation')
    if (ok) setModal('')
  }

  const cancelRotation = () =>
    act('cancel-rotate-secret', { SecretId: secretId }, 'cancel rotation')

  const openReplica = () => {
    const options = (meta?.all_regions || meta?.regions || []).filter(
      (entry) => entry !== region && !(details?.ReplicationStatus || []).some((item) => item.Region === entry),
    )
    setReplicaRegion(options[0] || '')
    setReplicaKms('')
    setReplicaForce(false)
    setModal('replica')
  }

  const saveReplica = async () => {
    if (!replicaRegion.trim()) {
      addFlash('error', 'Choose a replica Region.')
      return
    }
    const entry = { Region: replicaRegion.trim() }
    if (replicaKms.trim()) entry.KmsKeyId = replicaKms.trim()
    const ok = await act(
      'replicate-secret-to-regions',
      {
        SecretId: secretId,
        AddReplicaRegions: JSON.stringify([entry]),
        ForceOverwriteReplicaSecret: replicaForce,
      },
      'replicate the secret',
    )
    if (ok) setModal('')
  }

  const removeReplica = async () => {
    const ok = await act(
      'remove-regions-from-replication',
      { SecretId: secretId, RemoveReplicaRegions: removeRegion },
      `remove the replica in ${removeRegion}`,
    )
    if (ok) {
      setRemoveRegion('')
      setModal('')
    }
  }

  const stopReplica = async () => {
    const ok = await act(
      'stop-replication-to-replica',
      { SecretId: secretId },
      'stop replication to the replica',
    )
    if (ok) setModal('')
  }

  const addTag = async () => {
    if (!tagKey.trim()) return
    const ok = await act(
      'tag-resource',
      {
        SecretId: secretId,
        Tags: JSON.stringify([{ Key: tagKey.trim(), Value: tagValue }]),
      },
      'add the tag',
    )
    if (ok) {
      setTagKey('')
      setTagValue('')
      setModal('')
    }
  }

  const removeTag = (key) =>
    act(
      'untag-resource',
      { SecretId: secretId, TagKeys: JSON.stringify([key]) },
      `remove the tag ${key}`,
    )

  const savePolicy = async () => {
    const ok = await act(
      'put-resource-policy',
      { SecretId: secretId, ResourcePolicy: policyDraft },
      'save the resource policy',
    )
    if (ok) setPolicyNotice(null)
  }

  const deletePolicy = async () => {
    const ok = await act(
      'delete-resource-policy',
      { SecretId: secretId },
      'delete the resource policy',
    )
    if (ok) setPolicyNotice(null)
  }

  const validatePolicy = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'validate-resource-policy',
        params: { SecretId: secretId, ResourcePolicy: policyDraft },
      })
      const problem = reply(answer, 'validate the resource policy')
      if (problem) {
        setPolicyNotice({ type: 'error', text: problem })
        return
      }
      const result = payloadOf(answer)
      const errors = result.ValidationErrors || []
      setPolicyNotice(
        result.PolicyValidationPassed && !errors.length
          ? { type: 'success', text: 'Policy validation passed.' }
          : {
              type: 'error',
              text: `Policy validation failed: ${errors.map((item) => item.Message || JSON.stringify(item)).join('; ')}`,
            },
      )
    } finally {
      setBusy(false)
    }
  }

  const isReplica = Boolean(details?.PrimaryRegion)
  const isDeleted = Boolean(details?.DeletedDate)
  const rotationEnabled = Boolean(details?.RotationEnabled)
  const tagRows = details?.Tags || []
  const replicationRows = details?.ReplicationStatus || []
  const regionOptions = (meta?.all_regions || meta?.regions || [])
    .filter(
      (entry) =>
        entry !== region &&
        !replicationRows.some((item) => item.Region === entry),
    )
    .map((entry) => ({ label: entry, value: entry }))
  const versionOptions = versions.map((version) => ({
    label: `${version.VersionId} (${(version.VersionStages || []).join(', ') || 'no labels'})`,
    value: version.VersionId,
  }))

  const pageName = details?.Name || secretId

  return (
    <Shell
      activeHref="/secretsmanager/home"
      breadcrumbs={secretsBreadcrumbs(region, { text: pageName })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={<span className="mono">{details?.ARN || secretId}</span>}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                {isDeleted ? (
                  <Button variant="primary" loading={busy} onClick={restoreSecret}>
                    Restore secret
                  </Button>
                ) : (
                  <Button onClick={() => setModal('delete')}>Delete secret</Button>
                )}
              </SpaceBetween>
            }
          >
            {pageName}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read the secret">
              {error}
            </Alert>
          )}
          {isDeleted && (
            <Alert
              type="warning"
              header="This secret is scheduled for deletion"
              action={<Button onClick={restoreSecret}>Restore secret</Button>}
            >
              Deletion is scheduled for {stamp(details?.DeletedDate)}. Restore it before then
              to keep its versions.
            </Alert>
          )}
          {isReplica && (
            <Alert type="info" header="This is a replica secret">
              The primary secret is in {details.PrimaryRegion}. Manage its value from the
              primary Region; stop replication here to keep this copy as a standalone
              secret.
            </Alert>
          )}
          {loading && !details ? (
            <Box>Reading the secret…</Box>
          ) : (
            details && (
              <Tabs
                activeTabId={tab}
                onChange={({ detail }) => setTab(detail.activeTabId)}
                tabs={[
                  {
                    id: 'details',
                    label: 'Secret details',
                    content: (
                      <SpaceBetween size="l">
                        <Container
                          header={
                            <Header
                              variant="h2"
                              actions={<Button onClick={openEditDetails}>Edit</Button>}
                            >
                              Secret details
                            </Header>
                          }
                        >
                          <ColumnLayout columns={3} variant="text-grid">
                            <Box>
                              <Box variant="awsui-key-label">Secret name</Box>
                              {text(details.Name)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Secret ARN</Box>
                              <CopyToClipboard
                                variant="inline"
                                textToCopy={details.ARN || ''}
                                copyButtonAriaLabel="Copy ARN"
                                copySuccessText="Secret ARN copied"
                                copyErrorText="Could not copy the ARN"
                                wrapText={false}
                              />
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Description</Box>
                              {text(details.Description)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Encryption key</Box>
                              {details.KmsKeyId || `${KMS_DEFAULT} (default)`}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Created</Box>
                              {stamp(details.CreatedDate)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Last changed</Box>
                              {stamp(details.LastChangedDate)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Last retrieved</Box>
                              {stamp(details.LastAccessedDate)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Automatic rotation</Box>
                              {rotationEnabled ? 'Enabled' : 'Disabled'}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Primary Region</Box>
                              {text(details.PrimaryRegion)}
                            </Box>
                          </ColumnLayout>
                        </Container>

                        <Container header={<Header variant="h2">Replication</Header>}>
                          {replicationRows.length ? (
                            <Box>
                              {replicationRows.map((item) => item.Region).join(', ')}
                            </Box>
                          ) : (
                            <Box color="text-body-secondary">
                              Not replicated to another Region.
                            </Box>
                          )}
                        </Container>
                      </SpaceBetween>
                    ),
                  },
                  {
                    id: 'value',
                    label: 'Secret value',
                    content: retrieved ? (
                      <SpaceBetween size="l">
                        <Container
                          header={
                            <Header
                              variant="h2"
                              actions={<Button onClick={startValueEdit}>Edit</Button>}
                            >
                              Secret value
                            </Header>
                          }
                        >
                          <SpaceBetween size="m">
                            <ColumnLayout columns={3} variant="text-grid">
                              <Box>
                                <Box variant="awsui-key-label">Version ID</Box>
                                <span className="mono">{text(retrieved.VersionId)}</span>
                              </Box>
                              <Box>
                                <Box variant="awsui-key-label">Staging labels</Box>
                                {text((retrieved.VersionStages || []).join(', '))}
                              </Box>
                              <Box>
                                <Box variant="awsui-key-label">Created</Box>
                                {stamp(retrieved.CreatedDate)}
                              </Box>
                            </ColumnLayout>
                            {retrievedView?.entries ? (
                              <ConsoleTable
                                tableId="secretsmanager-secret-value"
                                items={retrievedView.entries.map((entry, index) => ({
                                  ...entry,
                                  id: `${entry.key}-${index}`,
                                }))}
                                trackBy={(item) => item.id}
                                header={<Header variant="h3">Secret value</Header>}
                                columnDefinitions={[
                                  {
                                    id: 'key',
                                    header: 'Secret key',
                                    cell: (item) => item.key,
                                  },
                                  {
                                    id: 'value',
                                    header: 'Secret value',
                                    cell: (item) => <span className="mono">{item.value}</span>,
                                  },
                                ]}
                              />
                            ) : (
                              <pre className="result-body">{retrievedView?.text || ''}</pre>
                            )}
                            {retrievedView?.binary && (
                              <Box color="text-body-secondary">
                                This is a binary secret; the value is shown decoded above.
                              </Box>
                            )}
                          </SpaceBetween>
                        </Container>
                      </SpaceBetween>
                    ) : (
                      <Container>
                        <SpaceBetween size="m">
                          <Box color="text-body-secondary">
                            Retrieve the current value to read it in the console.
                          </Box>
                          <Button loading={valueLoading} onClick={retrieve}>
                            Retrieve secret value
                          </Button>
                        </SpaceBetween>
                      </Container>
                    ),
                  },
                  {
                    id: 'versions',
                    label: 'Versions',
                    content: (
                      <ConsoleTable
                        tableId="secretsmanager-versions"
                        items={versions}
                        itemNoun="versions"
                        trackBy={(item) => item.VersionId}
                        loading={loading}
                        header={
                          <Header
                            counter={`(${versions.length})`}
                            actions={
                              <SpaceBetween direction="horizontal" size="xs">
                                <Button
                                  onClick={() => {
                                    setNewVersion({ secret: '', stages: '' })
                                    setModal('new-version')
                                  }}
                                >
                                  Put new version
                                </Button>
                                <Button
                                  onClick={() => {
                                    setStageForm({ stage: '', moveTo: '', removeFrom: '' })
                                    setModal('stage')
                                  }}
                                >
                                  Edit staging labels
                                </Button>
                              </SpaceBetween>
                            }
                          >
                            Versions
                          </Header>
                        }
                        columnDefinitions={[
                          {
                            id: 'version',
                            header: 'Version ID',
                            cell: (item) => <span className="mono">{item.VersionId}</span>,
                            sortingField: 'VersionId',
                          },
                          {
                            id: 'stages',
                            header: 'Staging labels',
                            cell: (item) => text((item.VersionStages || []).join(', ')),
                          },
                          {
                            id: 'created',
                            header: 'Created (UTC)',
                            cell: (item) => stamp(item.CreatedDate),
                            sortingValue: (item) => Number(item.CreatedDate) || 0,
                            width: 220,
                          },
                        ]}
                        empty={<Box textAlign="center">No versions of this secret.</Box>}
                      />
                    ),
                  },
                  {
                    id: 'rotation',
                    label: 'Rotation',
                    content: (
                      <SpaceBetween size="l">
                        <Container
                          header={
                            <Header
                              variant="h2"
                              actions={
                                <SpaceBetween direction="horizontal" size="xs">
                                  {rotationEnabled && (
                                    <Button loading={busy} onClick={cancelRotation}>
                                      Cancel rotation
                                    </Button>
                                  )}
                                  <Button variant="primary" onClick={openRotation}>
                                    Configure rotation
                                  </Button>
                                </SpaceBetween>
                              }
                            >
                              Rotation
                            </Header>
                          }
                        >
                          <ColumnLayout columns={3} variant="text-grid">
                            <Box>
                              <Box variant="awsui-key-label">Rotation status</Box>
                              <StatusIndicator type={rotationEnabled ? 'success' : 'stopped'}>
                                {rotationEnabled ? 'Enabled' : 'Disabled'}
                              </StatusIndicator>
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Rotation function</Box>
                              {text(details.RotationLambdaARN)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Rotation schedule</Box>
                              {details.RotationRules?.AutomaticallyAfterDays
                                ? `Every ${details.RotationRules.AutomaticallyAfterDays} day(s)`
                                : text(details.RotationRules)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Last rotated</Box>
                              {stamp(details.LastRotatedDate)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Next rotation</Box>
                              {stamp(details.NextRotationDate)}
                            </Box>
                          </ColumnLayout>
                        </Container>
                      </SpaceBetween>
                    ),
                  },
                  {
                    id: 'replication',
                    label: 'Replication',
                    content: (
                      <SpaceBetween size="l">
                        <ConsoleTable
                          tableId="secretsmanager-replication"
                          items={replicationRows}
                          itemNoun="replicas"
                          trackBy={(item) => item.Region}
                          header={
                            <Header
                              counter={`(${replicationRows.length})`}
                              actions={
                                isReplica ? (
                                  <Button onClick={() => setModal('stop-replica')}>
                                    Stop replication to replica
                                  </Button>
                                ) : (
                                  <Button variant="primary" onClick={openReplica}>
                                    Replicate secret to additional Regions
                                  </Button>
                                )
                              }
                            >
                              Replication
                            </Header>
                          }
                          columnDefinitions={[
                            {
                              id: 'region',
                              header: 'Region',
                              cell: (item) => item.Region,
                              sortingField: 'Region',
                              width: 180,
                            },
                            {
                              id: 'status',
                              header: 'Status',
                              cell: (item) => (
                                <StatusIndicator type={item.Status === 'InSync' ? 'success' : 'in-progress'}>
                                  {item.Status}
                                </StatusIndicator>
                              ),
                            },
                            {
                              id: 'message',
                              header: 'Status message',
                              cell: (item) => text(item.StatusMessage),
                            },
                            {
                              id: 'kms',
                              header: 'KMS key',
                              cell: (item) => text(item.KmsKeyId),
                            },
                            ...(isReplica
                              ? []
                              : [
                                  {
                                    id: 'actions',
                                    header: '',
                                    cell: (item) => (
                                      <Button
                                        variant="inline-link"
                                        onClick={() => {
                                          setRemoveRegion(item.Region)
                                          setModal('remove-region')
                                        }}
                                      >
                                        Remove
                                      </Button>
                                    ),
                                  },
                                ]),
                          ]}
                          empty={
                            <Box textAlign="center">
                              Not replicated to another Region.
                            </Box>
                          }
                        />
                      </SpaceBetween>
                    ),
                  },
                  {
                    id: 'tags',
                    label: 'Tags',
                    content: (
                      <ConsoleTable
                        tableId="secretsmanager-tags"
                        items={tagRows}
                        itemNoun="tags"
                        trackBy={(item) => item.Key}
                        header={
                          <Header
                            counter={`(${tagRows.length})`}
                            actions={
                              <Button
                                variant="primary"
                                onClick={() => {
                                  setTagKey('')
                                  setTagValue('')
                                  setModal('tag')
                                }}
                              >
                                Add tag
                              </Button>
                            }
                          >
                            Tags
                          </Header>
                        }
                        columnDefinitions={[
                          { id: 'key', header: 'Key', cell: (item) => item.Key, sortingField: 'Key' },
                          { id: 'value', header: 'Value', cell: (item) => item.Value },
                          {
                            id: 'actions',
                            header: '',
                            cell: (item) => (
                              <Button variant="inline-link" onClick={() => removeTag(item.Key)}>
                                Remove
                              </Button>
                            ),
                          },
                        ]}
                        empty={<Box textAlign="center">No tags on this secret.</Box>}
                      />
                    ),
                  },
                  {
                    id: 'policy',
                    label: 'Resource policy',
                    content: (
                      <SpaceBetween size="m">
                        <Container
                          header={
                            <Header
                              variant="h2"
                              actions={
                                <SpaceBetween direction="horizontal" size="xs">
                                  <Button
                                    loading={busy}
                                    disabled={!policyDraft.trim()}
                                    onClick={validatePolicy}
                                  >
                                    Validate
                                  </Button>
                                  <Button
                                    loading={busy}
                                    disabled={!policy}
                                    onClick={deletePolicy}
                                  >
                                    Delete policy
                                  </Button>
                                  <Button
                                    variant="primary"
                                    loading={busy}
                                    disabled={!policyDraft.trim()}
                                    onClick={savePolicy}
                                  >
                                    Save policy
                                  </Button>
                                </SpaceBetween>
                              }
                            >
                              Resource policy
                            </Header>
                          }
                        >
                          <SpaceBetween size="m">
                            <PolicyEditor
                              value={policyDraft}
                              onChange={setPolicyDraft}
                              label="Resource policy"
                              rows={10}
                              mode="resource"
                            />
                            {policyNotice && (
                              <Alert type={policyNotice.type}>{policyNotice.text}</Alert>
                            )}
                          </SpaceBetween>
                        </Container>
                      </SpaceBetween>
                    ),
                  },
                ]}
              />
            )
          )}
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={modal === 'edit'}
        onDismiss={() => setModal('')}
        header="Edit secret"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={saveDetails}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Description">
            <Input
              ariaLabel="Description"
              value={editDescription}
              onChange={({ detail }) => setEditDescription(detail.value)}
            />
          </FormField>
          <FormField
            label="KMS key ID - optional"
            description="Leave blank to keep the current encryption key."
          >
            <Input
              ariaLabel="KMS key ID"
              value={editKms}
              onChange={({ detail }) => setEditKms(detail.value)}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'delete'}
        onDismiss={() => setModal('')}
        header="Delete secret"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={deleteSecret}>
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Delete <span className="mono">{pageName}</span>?
          </Box>
          <FormField label="Deletion option">
            <RadioGroup
              value={deleteMode}
              onChange={({ detail }) => setDeleteMode(detail.value)}
              items={[
                {
                  value: 'window',
                  label: 'Schedule deletion with a recovery window',
                  description: 'The secret can be restored until the recovery window ends.',
                },
                {
                  value: 'force',
                  label: 'Force delete without recovery',
                  description: 'The secret and its versions are removed immediately.',
                },
              ]}
            />
          </FormField>
          {deleteMode === 'window' && (
            <FormField label="Recovery window (days)" description="Between 7 and 30 days.">
              <Input
                ariaLabel="Recovery window (days)"
                type="number"
                value={deleteDays}
                onChange={({ detail }) => setDeleteDays(detail.value)}
              />
            </FormField>
          )}
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'value'}
        onDismiss={() => setModal('')}
        header="Edit secret value"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={saveValue}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SecretValueEditor
          mode={valueMode}
          setMode={setValueMode}
          rows={valueRows}
          setRows={setValueRows}
          plaintext={valuePlaintext}
          setPlaintext={setValuePlaintext}
        />
      </Modal>

      <Modal
        visible={modal === 'new-version'}
        onDismiss={() => setModal('')}
        header="Put new version"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={saveNewVersion}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Secret value">
            <Textarea
              ariaLabel="Secret value"
              rows={5}
              value={newVersion.secret}
              onChange={({ detail }) =>
                setNewVersion((current) => ({ ...current, secret: detail.value }))
              }
            />
          </FormField>
          <FormField
            label="Version stages - optional"
            description="Comma-separated staging labels; leave blank for AWSCURRENT."
          >
            <Input
              ariaLabel="Version stages"
              value={newVersion.stages}
              onChange={({ detail }) =>
                setNewVersion((current) => ({ ...current, stages: detail.value }))
              }
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'stage'}
        onDismiss={() => setModal('')}
        header="Edit staging labels"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!stageForm.stage.trim() || (!stageForm.moveTo && !stageForm.removeFrom)}
                onClick={saveStage}
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Version stage" description="The staging label to move or remove.">
            <Input
              ariaLabel="Version stage"
              value={stageForm.stage}
              placeholder="AWSCURRENT"
              onChange={({ detail }) =>
                setStageForm((current) => ({ ...current, stage: detail.value }))
              }
            />
          </FormField>
          <FormField label="Move to version ID - optional">
            <Select
              selectedOption={versionOptions.find((item) => item.value === stageForm.moveTo) || null}
              options={versionOptions}
              placeholder="Choose a version"
              onChange={({ detail }) =>
                setStageForm((current) => ({
                  ...current,
                  moveTo: detail.selectedOption?.value || '',
                }))
              }
            />
          </FormField>
          <FormField label="Remove from version ID - optional">
            <Select
              selectedOption={
                versionOptions.find((item) => item.value === stageForm.removeFrom) || null
              }
              options={versionOptions}
              placeholder="Choose a version"
              onChange={({ detail }) =>
                setStageForm((current) => ({
                  ...current,
                  removeFrom: detail.selectedOption?.value || '',
                }))
              }
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'rotation'}
        onDismiss={() => setModal('')}
        header="Configure rotation"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!rotationLambda.trim()}
                onClick={saveRotation}
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField
            label="Rotation function ARN"
            description="The Lambda function Secrets Manager calls to rotate this secret."
          >
            <Input
              ariaLabel="Rotation function ARN"
              value={rotationLambda}
              placeholder={`arn:aws:lambda:${region}:${account}:function:rotate-secret`}
              onChange={({ detail }) => setRotationLambda(detail.value)}
            />
          </FormField>
          <FormField label="Rotate every (days)">
            <Input
              ariaLabel="Rotate every (days)"
              type="number"
              value={rotationDays}
              onChange={({ detail }) => setRotationDays(detail.value)}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'replica'}
        onDismiss={() => setModal('')}
        header="Replicate secret to additional Regions"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!replicaRegion.trim()}
                onClick={saveReplica}
              >
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Region">
            <Select
              selectedOption={optionForRegion(replicaRegion)}
              options={regionOptions}
              placeholder={regionOptions.length ? 'Choose a Region' : 'No other Region is enabled'}
              filteringType="auto"
              onChange={({ detail }) => setReplicaRegion(detail.selectedOption?.value || '')}
            />
          </FormField>
          <FormField label="KMS key ID - optional">
            <Input
              ariaLabel="Replica KMS key ID"
              value={replicaKms}
              onChange={({ detail }) => setReplicaKms(detail.value)}
            />
          </FormField>
          <Checkbox
            checked={replicaForce}
            onChange={({ detail }) => setReplicaForce(detail.checked)}
          >
            Force overwrite an existing replica secret
          </Checkbox>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'remove-region'}
        onDismiss={() => setModal('')}
        header={`Remove replica in ${removeRegion}`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={removeReplica}>
                Remove
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        The replica secret in {removeRegion} is removed. The primary secret and its other
        replicas are untouched.
      </Modal>

      <Modal
        visible={modal === 'stop-replica'}
        onDismiss={() => setModal('')}
        header="Stop replication to replica"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={stopReplica}>
                Stop replication
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        This replica becomes a standalone secret in {region} and keeps its current value.
      </Modal>

      <Modal
        visible={modal === 'tag'}
        onDismiss={() => setModal('')}
        header="Add tag"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!tagKey.trim()}
                onClick={addTag}
              >
                Add
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Key" constraintText="Required">
            <Input
              ariaLabel="Tag key"
              value={tagKey}
              onChange={({ detail }) => setTagKey(detail.value)}
            />
          </FormField>
          <FormField label="Value">
            <Input
              ariaLabel="Tag value"
              value={tagValue}
              onChange={({ detail }) => setTagValue(detail.value)}
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </Shell>
  )
}
