// The IAM console: dashboard, identities, policies and reports, each backed by the emulator's own API.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import PasswordInput from '../components/PasswordInput'
import { useSession } from '../context'
import { Shell } from '../components/Shell'
import IAMDashboard from './IAMDashboard'
import { column, documentText, members, parseIam, text, values } from '../iam'

const TRUST = JSON.stringify(
  {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: { Service: 'lambda.amazonaws.com' },
        Action: 'sts:AssumeRole',
      },
    ],
  },
  null,
  2,
)

const POLICY = JSON.stringify(
  {
    Version: '2012-10-17',
    Statement: [{ Effect: 'Allow', Action: 's3:GetObject', Resource: '*' }],
  },
  null,
  2,
)

export { TRUST, POLICY }

const DESCRIPTIONS = {
  dashboard: 'Security recommendations, the account behind this console, and what IAM holds.',
  users: 'An IAM user is an identity with long-term credentials inside this account.',
  groups: 'A user group is a collection of IAM users, so permissions can be granted once.',
  roles: 'A role is an identity with temporary credentials that a trusted entity can assume.',
  policies: 'A policy is a JSON document that defines what an identity may do.',
  providers:
    'Identity providers trust OpenID Connect or SAML identities from outside the account.',
  settings: 'The emulator password policy and its account alias.',
  report: 'The credential report lists every IAM user and the state of its credentials.',
}

const TITLES = {
  dashboard: 'IAM Dashboard',
  users: 'IAM users',
  groups: 'IAM user groups',
  roles: 'Roles',
  policies: 'Policies',
  providers: 'Identity providers',
  settings: 'Account settings',
  report: 'Credential report',
}

async function call(account, region, operation, params = {}) {
  const result = await api.exec({ account, region, service: 'iam', operation, params })
  if (!result.ok) throw new Error(result.error || `IAM ${operation} failed`)
  return parseIam(result.body)
}

export { call }

export function Page({
  section,
  counter,
  actions,
  children,
  activeHref,
  title: titleOverride,
  description: descriptionOverride,
  breadcrumbs: breadcrumbOverride,
}) {
  const title = titleOverride || TITLES[section]
  return (
    <Shell
      activeHref={activeHref || `/iam/${section}`}
      breadcrumbs={
        breadcrumbOverride || [
          { text: 'IAM', href: '/iam/dashboard' },
          { text: title },
        ]
      }
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            counter={counter}
            description={descriptionOverride || DESCRIPTIONS[section]}
            actions={actions}
          >
            {title}
          </Header>
        }
      >
        <SpaceBetween size="l">{children}</SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ErrorAlert({ error }) {
  return error ? <Alert type="error">{error}</Alert> : null
}

export function useIam() {
  const { account, region } = useSession()
  return useCallback(
    (operation, params) => call(account, region, operation, params),
    [account, region],
  )
}

export function policyProblem(raw) {
  if (!String(raw || '').trim()) return 'Enter a policy document.'
  let doc
  try {
    doc = JSON.parse(raw)
  } catch (err) {
    return `Invalid JSON: ${err.message}`
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return 'A policy document is a JSON object.'
  }
  if (!doc.Statement) return 'A policy document needs a Statement.'
  return ''
}

export function prettyDocument(raw) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw || ''
  }
}

function listText(value) {
  return Array.isArray(value) ? value.join(', ') : String(value ?? '')
}

function splitList(raw) {
  const items = String(raw)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  return items.length <= 1 ? items[0] || '' : items
}

export function PolicyEditor({
  value,
  onChange,
  label = 'Policy document (JSON)',
  rows = 10,
  mode = 'identity',
}) {
  const [view, setView] = useState('json')
  let doc = null
  let parseError = ''
  try {
    doc = JSON.parse(value)
  } catch (err) {
    parseError = `Invalid JSON: ${err.message}`
  }
  const modes = (
    <SpaceBetween direction="horizontal" size="xs">
      <Button
        variant={view === 'form' ? 'primary' : 'normal'}
        disabled={Boolean(parseError)}
        onClick={() => setView('form')}
      >
        Form builder
      </Button>
      <Button
        variant={view === 'json' ? 'primary' : 'normal'}
        onClick={() => setView('json')}
      >
        JSON
      </Button>
    </SpaceBetween>
  )
  if (view === 'form' && !parseError) {
    const statements = Array.isArray(doc.Statement)
      ? doc.Statement
      : doc.Statement
        ? [doc.Statement]
        : []
    const edit = (change) => {
      const next = JSON.parse(JSON.stringify(doc))
      next.Statement = Array.isArray(next.Statement)
        ? next.Statement
        : next.Statement
          ? [next.Statement]
          : []
      change(next)
      onChange(JSON.stringify(next, null, 2))
    }
    return (
      <SpaceBetween size="s">
        {modes}
        <FormField label="Version">
          <Input
            value={doc.Version || ''}
            onChange={({ detail }) =>
              edit((next) => {
                next.Version = detail.value
              })
            }
          />
        </FormField>
        {statements.map((statement, index) => {
          const principal = statement.Principal
          const kind =
            principal === '*'
              ? '*'
              : principal && typeof principal === 'object'
                ? Object.keys(principal)[0] || 'Service'
                : 'Service'
          const principalValue =
            principal === '*'
              ? '*'
              : typeof principal === 'string'
                ? principal
                : principal?.[kind] ?? ''
          return (
            <Container
              key={index}
              header={
                <Header
                  variant="h3"
                  actions={
                    <Button
                      variant="inline-link"
                      onClick={() =>
                        edit((next) => {
                          next.Statement.splice(index, 1)
                        })
                      }
                    >
                      Remove statement
                    </Button>
                  }
                >
                  Statement {index + 1}
                </Header>
              }
            >
              <SpaceBetween size="m">
                <FormField label="Effect">
                  <Select
                    selectedOption={{
                      label: statement.Effect || 'Allow',
                      value: statement.Effect || 'Allow',
                    }}
                    options={[
                      { label: 'Allow', value: 'Allow' },
                      { label: 'Deny', value: 'Deny' },
                    ]}
                    onChange={({ detail }) =>
                      edit((next) => {
                        next.Statement[index].Effect = detail.selectedOption.value
                      })
                    }
                  />
                </FormField>
                {mode === 'trust' && (
                  <SpaceBetween direction="horizontal" size="m">
                    <FormField label="Principal type">
                      <Select
                        selectedOption={{
                          label: kind === '*' ? 'Everyone (*)' : kind,
                          value: kind,
                        }}
                        options={['Service', 'AWS', 'Federated', '*'].map((item) => ({
                          label: item === '*' ? 'Everyone (*)' : item,
                          value: item,
                        }))}
                        onChange={({ detail }) =>
                          edit((next) => {
                            const selected = detail.selectedOption.value
                            next.Statement[index].Principal =
                              selected === '*'
                                ? '*'
                                : { [selected]: principalValue || '' }
                          })
                        }
                      />
                    </FormField>
                    <FormField label="Principal">
                      <Input
                        value={listText(principalValue)}
                        disabled={kind === '*'}
                        placeholder="lambda.amazonaws.com"
                        onChange={({ detail }) =>
                          edit((next) => {
                            next.Statement[index].Principal = {
                              [kind]: splitList(detail.value),
                            }
                          })
                        }
                      />
                    </FormField>
                  </SpaceBetween>
                )}
                <FormField label="Actions (comma separated)">
                  <Input
                    value={listText(statement.Action)}
                    placeholder="s3:GetObject"
                    onChange={({ detail }) =>
                      edit((next) => {
                        next.Statement[index].Action = splitList(detail.value)
                      })
                    }
                  />
                </FormField>
                {mode !== 'trust' && (
                  <FormField label="Resources (comma separated)">
                    <Input
                      value={listText(statement.Resource)}
                      placeholder="*"
                      onChange={({ detail }) =>
                        edit((next) => {
                          next.Statement[index].Resource = splitList(detail.value)
                        })
                      }
                    />
                  </FormField>
                )}
              </SpaceBetween>
            </Container>
          )
        })}
        <Button
          onClick={() =>
            edit((next) => {
              next.Statement.push(
                mode === 'trust'
                  ? { Effect: 'Allow', Principal: { Service: '' }, Action: '' }
                  : { Effect: 'Allow', Action: '', Resource: '*' },
              )
            })
          }
        >
          Add statement
        </Button>
        <Box color="text-body-secondary" fontSize="body-s">
          Conditions and advanced fields stay in the JSON view.
        </Box>
      </SpaceBetween>
    )
  }
  return (
    <SpaceBetween size="s">
      {modes}
      <FormField label={label} errorText={parseError}>
        <Textarea
          rows={rows}
          value={value}
          onChange={({ detail }) => onChange(detail.value)}
        />
      </FormField>
    </SpaceBetween>
  )
}

export function TagsPanel({
  iam,
  ownerParam,
  ownerName,
  listOp,
  tagOp,
  untagOp,
  busy,
  setBusy,
  onError,
}) {
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const doc = await iam(listOp, { [ownerParam]: ownerName })
      setTags(
        members(doc, 'Tags')
          .map((tag) => ({ Key: text(tag, 'Key'), Value: text(tag, 'Value') }))
          .filter((tag) => tag.Key),
      )
    } catch (err) {
      onError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam, listOp, ownerParam, ownerName, onError])

  useEffect(() => {
    load()
  }, [load])

  const add = async () => {
    if (!key.trim()) return
    setBusy(true)
    onError('')
    try {
      await iam(tagOp, {
        [ownerParam]: ownerName,
        'Tags.member.1.Key': key.trim(),
        'Tags.member.1.Value': value,
      })
      setKey('')
      setValue('')
      await load()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (tagKey) => {
    setBusy(true)
    onError('')
    try {
      await iam(untagOp, {
        [ownerParam]: ownerName,
        'TagKeys.member.1': tagKey,
      })
      await load()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Container
      header={
        <Header variant="h2" counter={`(${tags.length})`}>
          Tags
        </Header>
      }
    >
      <SpaceBetween size="m">
        <SpaceBetween direction="horizontal" size="xs">
          <FormField label="Tag key">
            <Input value={key} onChange={({ detail }) => setKey(detail.value)} />
          </FormField>
          <FormField label="Tag value">
            <Input value={value} onChange={({ detail }) => setValue(detail.value)} />
          </FormField>
          <Button
            variant="primary"
            disabled={!key.trim() || busy}
            loading={busy}
            onClick={add}
          >
            Add tag
          </Button>
        </SpaceBetween>
        <ConsoleTable
          tableId={`iam-tags-${ownerParam}-${ownerName}`}
          items={tags}
          loading={loading}
          loadingText="Reading tags"
          trackBy={(tag) => tag.Key}
          itemNoun="tags"
          preferencesTitle="Tag preferences"
          columnDefinitions={[
            { id: 'key', header: 'Key', cell: (tag) => tag.Key, sortingField: 'Key' },
            { id: 'value', header: 'Value', cell: (tag) => tag.Value, sortingField: 'Value' },
            {
              id: 'remove',
              header: '',
              cell: (tag) => (
                <Button
                  variant="inline-link"
                  disabled={busy}
                  onClick={() => remove(tag.Key)}
                >
                  Remove
                </Button>
              ),
            },
          ]}
          empty={<Box textAlign="center">No tags.</Box>}
        />
      </SpaceBetween>
    </Container>
  )
}

export function AttachedPoliciesPanel({
  attached,
  allPolicies,
  iam,
  ownerParam,
  ownerName,
  attachOp,
  detachOp,
  busy,
  setBusy,
  onError,
  onChanged,
}) {
  const [choice, setChoice] = useState(null)
  const [policyView, setPolicyView] = useState(null)
  const attachedArns = new Set(attached.map((policy) => policy.arn))
  const options = allPolicies
    .filter((policy) => !attachedArns.has(policy.arn))
    .map((policy) => ({ label: policy.name, value: policy.arn, description: policy.arn }))

  const run = async (operation, params) => {
    setBusy(true)
    onError('')
    try {
      await iam(operation, params)
      setChoice(null)
      await onChanged()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const openPolicy = async (policy) => {
    setPolicyView({ ...policy, loading: true, error: '', document: '', description: '', defaultVersion: '' })
    try {
      const detail = await iam('get-policy', { PolicyArn: policy.arn })
      const document = detail?.getElementsByTagName('Policy')[0] || detail
      const defaultVersion = text(document, 'DefaultVersionId')
      const version = defaultVersion
        ? await iam('get-policy-version', { PolicyArn: policy.arn, VersionId: defaultVersion }).catch(() => null)
        : null
      const raw = documentText(text(version, 'Document'))
      setPolicyView((current) =>
        current && current.arn === policy.arn
          ? {
              ...current,
              loading: false,
              description: text(document, 'Description'),
              defaultVersion,
              document: raw ? prettyDocument(raw) : '{}',
            }
          : current,
      )
    } catch (err) {
      setPolicyView((current) =>
        current && current.arn === policy.arn ? { ...current, loading: false, error: err.message } : current,
      )
    }
  }

  return (
    <Container header={<Header variant="h2" counter={`(${attached.length})`}>Attached policies</Header>}>
      <SpaceBetween size="m">
        {attached.length ? (
          attached.map((policy) => (
            <Box key={policy.arn}>
              <Button variant="link" disabled={busy} onClick={() => openPolicy(policy)}>
                {policy.name}
              </Button>{' '}
              <Box variant="small" color="text-status-inactive" display="inline">
                {policy.arn}
              </Box>{' '}
              <Button
                variant="inline-link"
                disabled={busy}
                onClick={() =>
                  run(detachOp, { [ownerParam]: ownerName, PolicyArn: policy.arn })
                }
              >
                Detach
              </Button>
            </Box>
          ))
        ) : (
          <Box color="text-status-inactive">No attached policies.</Box>
        )}
        <Modal
          visible={Boolean(policyView)}
          onDismiss={() => setPolicyView(null)}
          header={`Policy ${policyView?.name || ''}`}
          footer={
            <Box float="right">
              <Button variant="link" onClick={() => setPolicyView(null)}>
                Close
              </Button>
            </Box>
          }
        >
          {policyView?.loading ? (
            <Box>Reading the policy…</Box>
          ) : policyView?.error ? (
            <Alert type="error">{policyView.error}</Alert>
          ) : policyView ? (
            <SpaceBetween size="m">
              <ColumnLayout columns={2} variant="text-grid">
                <div>
                  <Box variant="awsui-key-label">Name</Box>
                  <Box>{policyView.name}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Default version</Box>
                  <Box>{policyView.defaultVersion || '—'}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">ARN</Box>
                  <Box variant="small">{policyView.arn}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Description</Box>
                  <Box>{policyView.description || '—'}</Box>
                </div>
              </ColumnLayout>
              <Box variant="h3">Policy document</Box>
              <Textarea readOnly rows={14} value={policyView.document} />
            </SpaceBetween>
          ) : null}
        </Modal>
        {options.length > 0 && (
          <SpaceBetween direction="horizontal" size="xs">
            <Select
              selectedOption={choice}
              onChange={({ detail }) => setChoice(detail.selectedOption)}
              options={options}
              placeholder="Select a policy"
              filteringType="auto"
              ariaLabel="Policy to attach"
            />
            <Button
              disabled={!choice || busy}
              loading={busy}
              onClick={() =>
                run(attachOp, { [ownerParam]: ownerName, PolicyArn: choice.value })
              }
            >
              Attach policy
            </Button>
          </SpaceBetween>
        )}
      </SpaceBetween>
    </Container>
  )
}

export function InlinePoliciesPanel({
  names,
  iam,
  ownerParam,
  ownerName,
  getOp,
  putOp,
  deleteOp,
  busy,
  setBusy,
  onError,
  onChanged,
}) {
  const [editor, setEditor] = useState(null)
  const [problem, setProblem] = useState('')

  const openNew = () => {
    setProblem('')
    onError('')
    setEditor({ existing: '', name: '', document: POLICY })
  }

  const openEdit = async (name) => {
    setBusy(true)
    setProblem('')
    onError('')
    try {
      const doc = await iam(getOp, { [ownerParam]: ownerName, PolicyName: name })
      setEditor({
        existing: name,
        name,
        document: prettyDocument(documentText(text(doc, 'PolicyDocument'))),
      })
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    const invalid = policyProblem(editor.document)
    if (invalid || !editor.name.trim()) {
      setProblem(invalid || 'Enter a policy name.')
      return
    }
    setBusy(true)
    setProblem('')
    onError('')
    try {
      await iam(putOp, {
        [ownerParam]: ownerName,
        PolicyName: editor.name.trim(),
        PolicyDocument: editor.document,
      })
      setEditor(null)
      await onChanged()
    } catch (err) {
      setProblem(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (name) => {
    setBusy(true)
    onError('')
    try {
      await iam(deleteOp, { [ownerParam]: ownerName, PolicyName: name })
      if (editor?.existing === name) setEditor(null)
      await onChanged()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const invalid = editor ? policyProblem(editor.document) : ''

  return (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${names.length})`}
          actions={<Button onClick={openNew}>Add inline policy</Button>}
        >
          Inline policies
        </Header>
      }
    >
      <SpaceBetween size="m">
        {names.length ? (
          names.map((name) => (
            <Box key={name}>
              {name}{' '}
              <Button variant="inline-link" disabled={busy} onClick={() => openEdit(name)}>
                Edit
              </Button>{' '}
              <Button variant="inline-link" disabled={busy} onClick={() => remove(name)}>
                Delete
              </Button>
            </Box>
          ))
        ) : (
          <Box color="text-status-inactive">No inline policies.</Box>
        )}
        {editor && (
          <Container
            header={
              <Header variant="h3">
                {editor.existing ? `Edit ${editor.existing}` : 'New inline policy'}
              </Header>
            }
          >
            <SpaceBetween size="m">
              <FormField label="Policy name" constraintText="Required">
                <Input
                  value={editor.name}
                  disabled={Boolean(editor.existing)}
                  onChange={({ detail }) =>
                    setEditor((current) => ({ ...current, name: detail.value }))
                  }
                />
              </FormField>
              <PolicyEditor
                value={editor.document}
                onChange={(value) =>
                  setEditor((current) => ({ ...current, document: value }))
                }
                label="Policy document (JSON)"
                rows={10}
                mode="identity"
              />
              {problem && <Alert type="error">{problem}</Alert>}
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  variant="link"
                  onClick={() => {
                    setEditor(null)
                    setProblem('')
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={Boolean(invalid) || !editor.name.trim()}
                  onClick={save}
                >
                  Save policy
                </Button>
              </SpaceBetween>
            </SpaceBetween>
          </Container>
        )}
      </SpaceBetween>
    </Container>
  )
}

// ---------------------------------------------------------------------- users

const EMPTY_USER = { username: '', email: '', password: '', reset: false }

function Users() {
  const { account } = useSession()
  const iam = useIam()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_USER)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [passwordFor, setPasswordFor] = useState(null)
  const [password, setPassword] = useState('')
  const [resetRequired, setResetRequired] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [doc, accounts] = await Promise.all([iam('list-users'), api.users()])
      const principals = (
        accounts.find((entry) => entry.account_id === account)?.users || []
      ).filter((user) => user.role !== 'root')
      const consoleNames = new Set(principals.map((user) => user.username))
      const listed = await Promise.all(
        members(doc, 'Users').map(async (user) => {
          const name = text(user, 'UserName')
          const [groups, mfa] = await Promise.all([
            iam('list-groups-for-user', { UserName: name }).catch(() => null),
            iam('list-mfa-devices', { UserName: name }).catch(() => null),
          ])
          return {
            name,
            path: text(user, 'Path') || '/',
            created: text(user, 'CreateDate'),
            groups: members(groups, 'Groups').length,
            mfa: members(mfa, 'MFADevices').length,
            console: consoleNames.has(name),
          }
        }),
      )
      const seen = new Set(listed.map((row) => row.name))
      const consoleOnly = principals
        .filter((user) => !seen.has(user.username))
        .map((user) => ({
          name: user.username,
          path: '/',
          created: '',
          groups: 0,
          mfa: 0,
          console: true,
        }))
      setRows([...listed, ...consoleOnly].sort((a, b) => a.name.localeCompare(b.name)))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, iam])

  useEffect(() => {
    load()
  }, [load])

  const create = async () => {
    setBusy(true)
    setError('')
    try {
      await api.createUser({
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        account,
        reset_required: form.reset,
      })
      setCreateOpen(false)
      setForm(EMPTY_USER)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!confirm) return
    setBusy(true)
    setError('')
    try {
      await api.deleteUser(confirm.name, account)
      setConfirm(null)
      setSelected([])
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const setPasswordNow = async () => {
    setBusy(true)
    setError('')
    try {
      await api.setUserPassword(passwordFor, password, account, resetRequired)
      setPasswordFor(null)
      setPassword('')
      setResetRequired(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const navigate = useNavigate()
  const item = selected[0]

  return (
    <Page
      section="users"
      counter={`(${rows.length})`}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
          <Button
            disabled={!item || !item.console}
            onClick={() => {
              if (!item || !item.console) return
              setResetRequired(false)
              setPasswordFor(item.name)
            }}
          >
            Set password
          </Button>
          <Button disabled={!item} onClick={() => item && setConfirm(item)}>
            Delete user
          </Button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            Create user
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error} />
      <ConsoleTable
        tableId="iam-users"
        paginated
        items={rows}
        loading={loading}
        loadingText="Reading IAM users"
        trackBy="name"
        itemNoun="users"
        preferencesTitle="User preferences"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail: change }) => setSelected(change.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'User name',
            alwaysVisible: true,
            cell: (row) => (
              <Button
                variant="link"
                onClick={() => navigate(`/iam/users/${encodeURIComponent(row.name)}`)}
              >
                {row.name}
              </Button>
            ),
            sortingField: 'name',
          },
          { id: 'groups', header: 'Groups', cell: (row) => row.groups, width: 120 },
          {
            id: 'mfa',
            header: 'MFA',
            cell: (row) => (row.mfa ? `${row.mfa} device(s)` : '—'),
            width: 140,
          },
          {
            id: 'console',
            header: 'Sign-in',
            cell: (row) => (row.console ? 'Console' : 'Outside Emuplane'),
            width: 170,
          },
          { id: 'created', header: 'Creation time', cell: (row) => row.created || '—' },
        ]}
        empty={
          <Box textAlign="center">
            No IAM users. Create one to give a person its own credentials.
          </Box>
        }
      />

      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Create user"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={create}>
                Create user
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Form>
          <SpaceBetween size="m">
            <FormField
              label="User name"
              description="3-32 letters, digits, dot, dash or underscore."
            >
              <Input
                value={form.username}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, username: detail.value }))
                }
                placeholder="deploy-bot"
              />
            </FormField>
            <FormField
              label="Email address"
              description="Optional; used by password reset."
            >
              <Input
                value={form.email}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, email: detail.value }))
                }
                placeholder="owner@example.com"
              />
            </FormField>
            <FormField
              label="Console password"
              description="At least 8 characters. The user signs in to this console with it."
            >
              <PasswordInput
                value={form.password}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, password: detail.value }))
                }
              />
            </FormField>
            <Checkbox
              checked={form.reset}
              onChange={({ detail }) =>
                setForm((current) => ({ ...current, reset: detail.checked }))
              }
            >
              Require a password reset on next sign-in
            </Checkbox>
          </SpaceBetween>
        </Form>
      </Modal>

      <Modal
        visible={Boolean(confirm)}
        onDismiss={() => setConfirm(null)}
        header="Delete user?"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={remove}>
                Delete user
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            This deletes <strong>{confirm?.name}</strong>, its access keys and its
            policies.
          </Box>
          <Box color="text-status-warning">
            Credentials that still use this identity stop working immediately.
          </Box>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={Boolean(passwordFor)}
        onDismiss={() => setPasswordFor(null)}
        header="Set console password"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setPasswordFor(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={setPasswordNow}>
                Set password
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Form>
          <FormField
            label={`New password for ${passwordFor || ''}`}
            description="At least 8 characters; open sessions for this user are revoked."
          >
            <PasswordInput
              value={password}
              autoComplete="new-password"
              onChange={({ detail }) => setPassword(detail.value)}
            />
          </FormField>
          <Checkbox
            checked={resetRequired}
            onChange={({ detail }) => setResetRequired(detail.checked)}
          >
            Require a password reset on next sign-in
          </Checkbox>
        </Form>
      </Modal>

    </Page>
  )
}

// --------------------------------------------------------------------- groups

const EMPTY_GROUP = { name: '', path: '/' }

function Groups() {
  const iam = useIam()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_GROUP)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const doc = await iam('list-groups')
      const listed = await Promise.all(
        members(doc, 'Groups').map(async (group) => {
          const name = text(group, 'GroupName')
          const [groupDoc, attached, inline] = await Promise.all([
            iam('get-group', { GroupName: name }).catch(() => null),
            iam('list-attached-group-policies', { GroupName: name }).catch(() => null),
            iam('list-group-policies', { GroupName: name }).catch(() => null),
          ])
          return {
            name,
            path: text(group, 'Path') || '/',
            created: text(group, 'CreateDate'),
            users: members(groupDoc, 'Users').length,
            policies:
              members(attached, 'AttachedPolicies').length +
              members(inline, 'PolicyNames').length,
          }
        }),
      )
      setRows(listed.sort((a, b) => a.name.localeCompare(b.name)))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam])

  useEffect(() => {
    load()
  }, [load])

  const create = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('create-group', { GroupName: form.name.trim(), Path: form.path.trim() })
      setCreateOpen(false)
      setForm(EMPTY_GROUP)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('delete-group', { GroupName: confirm.name })
      setConfirm(null)
      setSelected([])
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const navigate = useNavigate()
  const item = selected[0]

  return (
    <Page
      section="groups"
      counter={`(${rows.length})`}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
          <Button disabled={!item} onClick={() => item && setConfirm(item)}>
            Delete
          </Button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            Create group
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error} />
      <ConsoleTable
        tableId="iam-groups"
        paginated
        items={rows}
        loading={loading}
        loadingText="Reading IAM user groups"
        trackBy="name"
        itemNoun="groups"
        preferencesTitle="Group preferences"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail: change }) => setSelected(change.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Group name',
            alwaysVisible: true,
            cell: (row) => (
              <Button
                variant="link"
                onClick={() => navigate(`/iam/groups/${encodeURIComponent(row.name)}`)}
              >
                {row.name}
              </Button>
            ),
            sortingField: 'name',
          },
          { id: 'users', header: 'Users', cell: (row) => row.users, width: 100 },
          { id: 'policies', header: 'Policies', cell: (row) => row.policies, width: 110 },
          { id: 'created', header: 'Creation time', cell: (row) => row.created || '—' },
        ]}
        empty={<Box textAlign="center">No user groups. Create one to grant permissions once.</Box>}
      />

      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Create group"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={create}>
                Create group
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Form>
          <SpaceBetween size="m">
            <FormField label="Group name">
              <Input
                value={form.name}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, name: detail.value }))
                }
                placeholder="platform"
              />
            </FormField>
            <FormField label="Path">
              <Input
                value={form.path}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, path: detail.value }))
                }
                placeholder="/"
              />
            </FormField>
          </SpaceBetween>
        </Form>
      </Modal>

      <Modal
        visible={Boolean(confirm)}
        onDismiss={() => setConfirm(null)}
        header="Delete group?"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={remove}>
                Delete group
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>
          This deletes <strong>{confirm?.name}</strong> and its inline policies. Its
          members keep their own identities.
        </Box>
      </Modal>

    </Page>
  )
}

// ---------------------------------------------------------------------- roles

const EMPTY_ROLE = { name: '', description: '', trust: TRUST }

function trustedEntity(role) {
  try {
    const doc = JSON.parse(documentText(text(role, 'AssumeRolePolicyDocument')))
    const statement = Array.isArray(doc.Statement) ? doc.Statement[0] : doc.Statement
    const principal = statement?.Principal
    if (!principal) return '—'
    if (principal.Service) return `AWS service: ${principal.Service}`
    if (principal.Federated) return `Federated: ${principal.Federated}`
    if (principal.AWS) return `AWS: ${principal.AWS}`
    return '—'
  } catch {
    return '—'
  }
}

function Roles() {
  const iam = useIam()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_ROLE)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [linkedOpen, setLinkedOpen] = useState(false)
  const [linked, setLinked] = useState({ service: '', suffix: '', description: '' })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const doc = await iam('list-roles')
      setRows(
        members(doc, 'Roles')
          .map((role) => ({
            name: text(role, 'RoleName'),
            path: text(role, 'Path') || '/',
            created: text(role, 'CreateDate'),
            max: text(role, 'MaxSessionDuration') || '3600',
            trusted: trustedEntity(role),
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      )
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam])

  useEffect(() => {
    load()
  }, [load])

  const create = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('create-role', {
        RoleName: form.name.trim(),
        Description: form.description.trim(),
        AssumeRolePolicyDocument: form.trust,
      })
      setCreateOpen(false)
      setForm(EMPTY_ROLE)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('delete-role', { RoleName: confirm.name })
      setConfirm(null)
      setSelected([])
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const item = selected[0]

  return (
    <Page
      section="roles"
      counter={`(${rows.length})`}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
          <Button disabled={!item} onClick={() => item && setConfirm(item)}>
            Delete
          </Button>
          <Button onClick={() => navigate('/iam/instance-profiles')}>
            Instance profiles
          </Button>
          <Button onClick={() => setLinkedOpen(true)}>Service-linked role</Button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            Create role
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error} />
      <ConsoleTable
        tableId="iam-roles"
        paginated
        items={rows}
        loading={loading}
        loadingText="Reading IAM roles"
        trackBy="name"
        itemNoun="roles"
        preferencesTitle="Role preferences"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail: change }) => setSelected(change.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Role name',
            alwaysVisible: true,
            cell: (row) => (
              <Button
                variant="link"
                onClick={() => navigate(`/iam/roles/${encodeURIComponent(row.name)}`)}
              >
                {row.name}
              </Button>
            ),
            sortingField: 'name',
          },
          { id: 'trusted', header: 'Trusted entities', cell: (row) => row.trusted },
          { id: 'path', header: 'Path', cell: (row) => row.path, width: 160 },
          {
            id: 'max',
            header: 'Max session',
            sortingValue: (row) => Number(row.max || 0),
            cell: (row) => `${row.max}s`,
            width: 130,
          },
          { id: 'created', header: 'Creation time', cell: (row) => row.created || '—' },
        ]}
        empty={<Box textAlign="center">No roles. Create one to delegate access.</Box>}
      />

      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Create role"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={create}>
                Create role
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Form>
          <SpaceBetween size="m">
            <FormField label="Role name">
              <Input
                value={form.name}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, name: detail.value }))
                }
                placeholder="metrics-reader"
              />
            </FormField>
            <FormField label="Description">
              <Input
                value={form.description}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, description: detail.value }))
                }
              />
            </FormField>
            <FormField
              label="Trust policy"
              description="The entities allowed to assume this role."
            >
              <PolicyEditor
                value={form.trust}
                onChange={(value) =>
                  setForm((current) => ({ ...current, trust: value }))
                }
                label="Trust policy (JSON)"
                rows={8}
                mode="trust"
              />
            </FormField>
          </SpaceBetween>
        </Form>
      </Modal>

      <Modal
        visible={Boolean(confirm)}
        onDismiss={() => setConfirm(null)}
        header="Delete role?"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={remove}>
                Delete role
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>
          This deletes <strong>{confirm?.name}</strong>. The emulator refuses while a
          policy or instance profile still references it.
        </Box>
      </Modal>

      <Modal
        visible={linkedOpen}
        onDismiss={() => setLinkedOpen(false)}
        header="Create service-linked role"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setLinkedOpen(false)}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={async () => {
                  setBusy(true)
                  setError('')
                  try {
                    await iam('create-service-linked-role', {
                      AWSServiceName: linked.service.trim(),
                      CustomSuffix: linked.suffix.trim(),
                      Description: linked.description.trim(),
                    })
                    setLinkedOpen(false)
                    setLinked({ service: '', suffix: '', description: '' })
                    await load()
                  } catch (err) {
                    setError(err.message)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Create service-linked role
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="AWS service name">
            <Input value={linked.service} onChange={({ detail: change }) => setLinked((current) => ({ ...current, service: change.value }))} placeholder="autoscaling.amazonaws.com" />
          </FormField>
          <FormField label="Custom suffix">
            <Input value={linked.suffix} onChange={({ detail: change }) => setLinked((current) => ({ ...current, suffix: change.value }))} />
          </FormField>
          <FormField label="Description">
            <Input value={linked.description} onChange={({ detail: change }) => setLinked((current) => ({ ...current, description: change.value }))} />
          </FormField>
        </SpaceBetween>
      </Modal>
    </Page>
  )
}

// ------------------------------------------------------------------- policies

const EMPTY_POLICY = { name: '', description: '', document: POLICY }

function isAwsManaged(arn) {
  return arn.includes(':policy/') && arn.includes('::aws:')
}

function Policies() {
  const iam = useIam()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_POLICY)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const doc = await iam('list-policies')
      setRows(
        members(doc, 'Policies')
          .map((policy) => {
            const arn = text(policy, 'Arn')
            return {
              name: text(policy, 'PolicyName'),
              arn,
              type: isAwsManaged(arn) ? 'AWS managed' : 'Customer managed',
              attachments: text(policy, 'AttachmentCount') || '0',
              description: text(policy, 'Description'),
            }
          })
          .sort((a, b) => a.name.localeCompare(b.name)),
      )
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam])

  useEffect(() => {
    load()
  }, [load])

  const create = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('create-policy', {
        PolicyName: form.name.trim(),
        Description: form.description.trim(),
        PolicyDocument: form.document,
      })
      setCreateOpen(false)
      setForm(EMPTY_POLICY)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('delete-policy', { PolicyArn: confirm.arn })
      setConfirm(null)
      setSelected([])
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const item = selected[0]
  const deletable = item && item.type === 'Customer managed'

  return (
    <Page
      section="policies"
      counter={`(${rows.length})`}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
          <Button disabled={!deletable} onClick={() => deletable && setConfirm(item)}>
            Delete
          </Button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            Create policy
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error} />
      <ConsoleTable
        tableId="iam-policies"
        paginated
        items={rows}
        loading={loading}
        loadingText="Reading IAM policies"
        trackBy="arn"
        itemNoun="policies"
        preferencesTitle="Policy preferences"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail: change }) => setSelected(change.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Policy name',
            alwaysVisible: true,
            cell: (row) => (
              <Button
                variant="link"
                onClick={() =>
                  navigate(
                    `/iam/policies/${encodeURIComponent(row.name)}?arn=${encodeURIComponent(row.arn)}`,
                  )
                }
              >
                {row.name}
              </Button>
            ),
            sortingField: 'name',
          },
          { id: 'type', header: 'Type', cell: (row) => row.type, width: 170 },
          { id: 'attachments', header: 'Attachments', cell: (row) => row.attachments, width: 150 },
          { id: 'description', header: 'Description', cell: (row) => row.description || '—' },
        ]}
        empty={<Box textAlign="center">No policies.</Box>}
      />

      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Create policy"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={create}>
                Create policy
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Form>
          <SpaceBetween size="m">
            <FormField label="Policy name">
              <Input
                value={form.name}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, name: detail.value }))
                }
                placeholder="read-logs"
              />
            </FormField>
            <FormField label="Description">
              <Input
                value={form.description}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, description: detail.value }))
                }
              />
            </FormField>
            <FormField label="Policy document">
              <PolicyEditor
                value={form.document}
                onChange={(value) =>
                  setForm((current) => ({ ...current, document: value }))
                }
                label="Policy document (JSON)"
                rows={10}
                mode="identity"
              />
            </FormField>
          </SpaceBetween>
        </Form>
      </Modal>

      <Modal
        visible={Boolean(confirm)}
        onDismiss={() => setConfirm(null)}
        header="Delete policy?"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={remove}>
                Delete policy
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>
          This deletes <strong>{confirm?.name}</strong>. Detach it from every identity
          first.
        </Box>
      </Modal>
    </Page>
  )
}

// ---------------------------------------------------------- identity providers

const EMPTY_PROVIDER = {
  type: { label: 'OpenID Connect', value: 'oidc' },
  url: '',
  clientId: '',
  thumbprint: '',
  name: '',
  metadata: '',
  jsonMode: false,
  json: '',
}

const PROVIDER_JSON = {
  oidc: JSON.stringify(
    {
      Url: 'https://oidc.example.com',
      ClientIDList: ['client-id'],
      ThumbprintList: ['0123456789abcdef0123456789abcdef01234567'],
    },
    null,
    2,
  ),
  saml: JSON.stringify(
    { Name: 'corporate-saml', SAMLMetadataDocument: '<EntityDescriptor …>' },
    null,
    2,
  ),
}

function listMembers(valuesList, param) {
  const items = String(valuesList || '')
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
  return Object.fromEntries(items.map((item, index) => [`${param}.member.${index + 1}`, item]))
}

function Providers() {
  const iam = useIam()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_PROVIDER)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [detail, setDetail] = useState(null)
  const [metadata, setMetadata] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [oidc, saml] = await Promise.all([
        iam('list-open-id-connect-providers'),
        iam('list-saml-providers'),
      ])
      const oidcRows = await Promise.all(
        column(oidc, 'OpenIDConnectProviderList', 'Arn').map(async (arn) => {
          const detail = await iam('get-open-id-connect-provider', {
            OpenIDConnectProviderArn: arn,
          }).catch(() => null)
          return {
            arn,
            name: arn.split('/').slice(1).join('/'),
            type: 'OpenID Connect',
            created: text(detail, 'CreateDate'),
          }
        }),
      )
      const samlRows = members(saml, 'SAMLProviderList').map((row) => {
        const arn = text(row, 'Arn')
        return {
          arn,
          name: arn.split('/').slice(1).join('/'),
          type: 'SAML',
          created: text(row, 'CreateDate'),
        }
      })
      setRows([...oidcRows, ...samlRows].sort((a, b) => a.name.localeCompare(b.name)))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam])

  useEffect(() => {
    load()
  }, [load])

  const openDetail = async (row) => {
    setDetail({ ...row, loading: true })
    try {
      if (row.arn.includes(':oidc-provider/')) {
        const doc = await iam('get-open-id-connect-provider', {
          OpenIDConnectProviderArn: row.arn,
        })
        setDetail({
          ...row,
          loading: false,
          url: text(doc, 'Url'),
          clientIds: values(doc, 'ClientIDList'),
          thumbprints: values(doc, 'ThumbprintList'),
        })
      } else {
        const doc = await iam('get-saml-provider', { SAMLProviderArn: row.arn })
        setMetadata(text(doc, 'SAMLMetadataDocument'))
        setDetail({
          ...row,
          loading: false,
          created: text(doc, 'CreateDate') || row.created,
          validUntil: text(doc, 'ValidUntil'),
          encryption: text(doc, 'AssertionEncryptionMode'),
        })
      }
    } catch (err) {
      setError(err.message)
      setDetail({ ...row, loading: false })
    }
  }

  const create = async () => {
    setBusy(true)
    setError('')
    try {
      if (form.jsonMode) {
        let parsed
        try {
          parsed = JSON.parse(form.json)
        } catch (err) {
          throw new Error(`Invalid JSON: ${err.message}`)
        }
        let kind = form.type.value
        if (kind === 'custom') {
          if (parsed.Url || parsed.url || parsed.ClientIDList || parsed.ThumbprintList) {
            kind = 'oidc'
          } else if (parsed.SAMLMetadataDocument || parsed.metadata || parsed.Name || parsed.name) {
            kind = 'saml'
          } else {
            throw new Error(
              'Custom provider JSON needs OIDC fields (Url) or SAML fields (SAMLMetadataDocument).',
            )
          }
        }
        if (kind === 'oidc') {
          const url = parsed.Url || parsed.url || ''
          if (!url) throw new Error('OIDC provider JSON needs Url.')
          await iam('create-open-id-connect-provider', {
            Url: url,
            ...listMembers((parsed.ClientIDList || parsed.clientIds || []).join(','), 'ClientIDList'),
            ...listMembers((parsed.ThumbprintList || parsed.thumbprints || []).join(','), 'ThumbprintList'),
          })
        } else {
          const name = parsed.Name || parsed.name || ''
          if (!name) throw new Error('SAML provider JSON needs Name.')
          await iam('create-saml-provider', {
            Name: name,
            SAMLMetadataDocument: parsed.SAMLMetadataDocument || parsed.metadata || '',
          })
        }
      } else if (form.type.value === 'oidc') {
        await iam('create-open-id-connect-provider', {
          Url: form.url.trim(),
          ...listMembers(form.clientId, 'ClientIDList'),
          ...listMembers(form.thumbprint, 'ThumbprintList'),
        })
      } else {
        await iam('create-saml-provider', {
          Name: form.name.trim(),
          SAMLMetadataDocument: form.metadata,
        })
      }
      setCreateOpen(false)
      setForm(EMPTY_PROVIDER)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      if (confirm.arn.includes(':oidc-provider/')) {
        await iam('delete-open-id-connect-provider', {
          OpenIDConnectProviderArn: confirm.arn,
        })
      } else {
        await iam('delete-saml-provider', { SAMLProviderArn: confirm.arn })
      }
      setConfirm(null)
      setSelected([])
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const item = selected[0]

  return (
    <Page
      section="providers"
      counter={`(${rows.length})`}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
          <Button disabled={!item} onClick={() => item && setConfirm(item)}>
            Delete
          </Button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            Add provider
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error} />
      <ConsoleTable
        tableId="iam-providers"
        paginated
        items={rows}
        loading={loading}
        loadingText="Reading identity providers"
        trackBy="arn"
        itemNoun="providers"
        preferencesTitle="Provider preferences"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail: change }) => setSelected(change.selectedItems)}
        columnDefinitions={[
          {
            id: 'name',
            header: 'Provider name',
            alwaysVisible: true,
            cell: (row) => (
              <Button variant="link" onClick={() => openDetail(row)}>
                {row.name}
              </Button>
            ),
            sortingField: 'name',
          },
          { id: 'type', header: 'Type', cell: (row) => row.type, width: 170 },
          { id: 'created', header: 'Creation time', cell: (row) => row.created || '—' },
          {
            id: 'arn',
            header: 'ARN',
            sortingValue: (row) => row.arn,
            cell: (row) => <span className="mono">{row.arn}</span>,
          },
        ]}
        empty={<Box textAlign="center">No identity providers.</Box>}
      />

      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Add identity provider"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={create}>
                Add provider
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Form>
          <SpaceBetween size="m">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant={form.jsonMode ? 'normal' : 'primary'}
                disabled={form.type.value === 'custom'}
                onClick={() => setForm((current) => ({ ...current, jsonMode: false }))}
              >
                Form
              </Button>
              <Button
                variant={form.jsonMode ? 'primary' : 'normal'}
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    jsonMode: true,
                    json: current.json || PROVIDER_JSON[current.type.value] || '',
                  }))
                }
              >
                JSON
              </Button>
            </SpaceBetween>
            <FormField label="Provider type">
              <Select
                selectedOption={form.type}
                onChange={({ detail }) => {
                  const value = detail.selectedOption.value
                  setForm((current) => ({
                    ...current,
                    type: detail.selectedOption,
                    jsonMode: value === 'custom' ? true : current.jsonMode,
                    json:
                      value === 'custom'
                        ? current.json
                        : PROVIDER_JSON[value] || current.json,
                  }))
                }}
                options={[
                  { label: 'OpenID Connect', value: 'oidc' },
                  { label: 'SAML', value: 'saml' },
                  { label: 'Custom (from JSON)', value: 'custom' },
                ]}
              />
            </FormField>
            {form.jsonMode ? (
              <FormField
                label="Provider configuration (JSON)"
                description="OIDC: Url, ClientIDList, ThumbprintList. SAML: Name, SAMLMetadataDocument. Custom picks the type from the JSON fields."
              >
                <Textarea
                  rows={12}
                  value={form.json}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, json: detail.value }))
                  }
                />
              </FormField>
            ) : form.type.value === 'oidc' ? (
              <>
                <FormField label="Provider URL">
                  <Input
                    value={form.url}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, url: detail.value }))
                    }
                    placeholder="https://oidc.example.com"
                  />
                </FormField>
                <FormField label="Client IDs" description="Comma separated; one per entry.">
                  <Textarea
                    rows={3}
                    value={form.clientId}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, clientId: detail.value }))
                    }
                  />
                </FormField>
                <FormField label="Thumbprints" description="Comma separated SHA-1 fingerprints.">
                  <Textarea
                    rows={3}
                    value={form.thumbprint}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, thumbprint: detail.value }))
                    }
                  />
                </FormField>
              </>
            ) : (
              <>
                <FormField label="Provider name">
                  <Input
                    value={form.name}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, name: detail.value }))
                    }
                    placeholder="corporate-saml"
                  />
                </FormField>
                <FormField label="SAML metadata XML">
                  <Textarea
                    rows={8}
                    value={form.metadata}
                    onChange={({ detail }) =>
                      setForm((current) => ({ ...current, metadata: detail.value }))
                    }
                  />
                </FormField>
              </>
            )}
          </SpaceBetween>
        </Form>
      </Modal>

      <Modal
        visible={Boolean(confirm)}
        onDismiss={() => setConfirm(null)}
        header="Delete identity provider?"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={remove}>
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box>
          This deletes <strong>{confirm?.name}</strong>. Roles that trust it keep their
          trust policy but can no longer assume it.
        </Box>
      </Modal>
      <Modal
        visible={Boolean(detail)}
        onDismiss={() => setDetail(null)}
        header={`Identity provider ${detail?.name || ''}`}
        size="large"
        footer={<Box float="right"><Button onClick={() => setDetail(null)}>Close</Button></Box>}
      >
        {detail?.loading ? (
          <Box>Reading the provider…</Box>
        ) : detail ? (
          <SpaceBetween size="m">
            <Box>ARN: <span className="mono">{detail.arn}</span></Box>
            <Box>Type: {detail.type} · Created: {detail.created || '—'}</Box>
            {detail.type === 'SAML' ? (
              <>
                {detail.validUntil && <Box>Valid until: {detail.validUntil}</Box>}
                <FormField label="SAML metadata XML">
                  <Textarea rows={10} value={metadata} onChange={({ detail: change }) => setMetadata(change.value)} />
                </FormField>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={async () => {
                    setBusy(true)
                    setError('')
                    try {
                      await iam('update-s-a-m-l-provider', {
                        SAMLProviderArn: detail.arn,
                        SAMLMetadataDocument: metadata,
                      })
                      await load()
                    } catch (err) {
                      setError(err.message)
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  Save metadata
                </Button>
              </>
            ) : (
              <>
                <Box>URL: {detail.url || '—'}</Box>
                <Box>Client IDs: {detail.clientIds?.join(', ') || '—'}</Box>
                <Box>Thumbprints: {detail.thumbprints?.join(', ') || '—'}</Box>
              </>
            )}
          </SpaceBetween>
        ) : null}
      </Modal>
    </Page>
  )
}

// ------------------------------------------------------------------- settings

const EMPTY_POLICY_FORM = {
  length: '12',
  maxAge: '',
  reuse: '',
  symbols: true,
  numbers: true,
  upper: true,
  lower: true,
  change: true,
}

function Settings() {
  const iam = useIam()
  const [policy, setPolicy] = useState(null)
  const [aliases, setAliases] = useState([])
  const [alias, setAlias] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(EMPTY_POLICY_FORM)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [policyDoc, aliasDoc] = await Promise.all([
        iam('get-account-password-policy').catch(() => null),
        iam('list-account-aliases').catch(() => null),
      ])
      setPolicy(
        policyDoc
          ? {
              length: text(policyDoc, 'MinimumPasswordLength') || '6',
              maxAge: text(policyDoc, 'MaxPasswordAge'),
              reuse: text(policyDoc, 'PasswordReusePrevention'),
              symbols: text(policyDoc, 'RequireSymbols') === 'true',
              numbers: text(policyDoc, 'RequireNumbers') === 'true',
              upper: text(policyDoc, 'RequireUppercaseCharacters') === 'true',
              lower: text(policyDoc, 'RequireLowercaseCharacters') === 'true',
              change: text(policyDoc, 'AllowUsersToChangePassword') === 'true',
            }
          : null,
      )
      const box = aliasDoc?.getElementsByTagName('AccountAliases')[0]
      const found = box
        ? [...box.children].map((child) => child.textContent || '').filter(Boolean)
        : []
      setAliases(found)
      setAlias(found[0] || '')
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam])

  useEffect(() => {
    load()
  }, [load])

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('update-account-password-policy', {
        MinimumPasswordLength: form.length,
        MaxPasswordAge: form.maxAge,
        PasswordReusePrevention: form.reuse,
        RequireSymbols: String(form.symbols),
        RequireNumbers: String(form.numbers),
        RequireUppercaseCharacters: String(form.upper),
        RequireLowercaseCharacters: String(form.lower),
        AllowUsersToChangePassword: String(form.change),
      })
      setEditing(false)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const removePolicy = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('delete-account-password-policy')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const saveAlias = async () => {
    const next = alias.trim()
    const current = aliases[0] || ''
    if (!next || next === current) return
    setBusy(true)
    setError('')
    try {
      if (current) await iam('delete-account-alias', { AccountAlias: current })
      await iam('create-account-alias', { AccountAlias: next })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const addAlias = saveAlias

  const removeAlias = async (name) => {
    setBusy(true)
    setError('')
    try {
      await iam('delete-account-alias', { AccountAlias: name })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page section="settings">
      <ErrorAlert error={error} />
      <Container
        header={
          <Header
            variant="h2"
            description="Configure the password requirements for IAM users. The emulator stores these; Emuplane's own sign-in still requires at least 8 characters."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                {policy && (
                  <Button onClick={removePolicy} loading={busy}>
                    Delete policy
                  </Button>
                )}
                <Button
                  onClick={() => {
                    setForm(policy || EMPTY_POLICY_FORM)
                    setEditing(true)
                  }}
                >
                  Edit
                </Button>
              </SpaceBetween>
            }
          >
            Password policy
          </Header>
        }
      >
        {loading ? (
          <Box>Reading the account password policy…</Box>
        ) : policy ? (
          <ColumnLayout columns={2}>
            <div>
              <Box variant="awsui-key-label">Minimum password length</Box>
              <Box>{policy.length} characters</Box>
              <Box variant="awsui-key-label" margin={{ top: 'm' }}>
                Required character types
              </Box>
              <Box>
                {[
                  policy.upper && 'uppercase',
                  policy.lower && 'lowercase',
                  policy.numbers && 'numbers',
                  policy.symbols && 'non-alphanumeric',
                ]
                  .filter(Boolean)
                  .join(', ') || 'none'}
              </Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Other requirements</Box>
              <Box>
                {policy.maxAge ? `Expire after ${policy.maxAge} days` : 'Never expire'}
              </Box>
              <Box>
                {policy.reuse
                  ? `Password reuse prevented for ${policy.reuse} generations`
                  : 'Reuse not restricted'}
              </Box>
              <Box>
                {policy.change ? 'Users may change their own password' : 'Users cannot change it'}
              </Box>
            </div>
          </ColumnLayout>
        ) : (
          <Box color="text-body-secondary">
            No account password policy is set. The emulator's defaults apply.
          </Box>
        )}
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            description="An IAM account alias stored by the emulator. Emuplane's sign-in keeps using the account name shown in the top bar."
          >
            Account alias
          </Header>
        }
      >
        <SpaceBetween size="m">
          {aliases.length ? (
            aliases.map((name) => (
              <SpaceBetween key={name} direction="horizontal" size="s">
                <Box>{name}</Box>
                <Button variant="inline-link" onClick={() => removeAlias(name)}>
                  Delete
                </Button>
              </SpaceBetween>
            ))
          ) : (
            <Box color="text-body-secondary">No alias.</Box>
          )}
          <SpaceBetween direction="horizontal" size="xs">
            <Input
              value={alias}
              onChange={({ detail }) => setAlias(detail.value)}
              placeholder="platform-team"
              ariaLabel="Account alias"
            />
            <Button
              variant="primary"
              onClick={addAlias}
              loading={busy}
              disabled={!alias.trim() || alias.trim() === (aliases[0] || '')}
            >
              {aliases.length ? 'Modify' : 'Create alias'}
            </Button>
          </SpaceBetween>
        </SpaceBetween>
      </Container>

      <Modal
        visible={editing}
        onDismiss={() => setEditing(false)}
        header="Edit password policy"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={save}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Form>
          <SpaceBetween size="m">
            {[
              ['length', 'Minimum password length'],
              ['maxAge', 'Expire after (days)'],
              ['reuse', 'Prevent reuse (generations)'],
            ].map(([key, label]) => (
              <FormField key={key} label={label}>
                <Input
                  value={form[key]}
                  onChange={({ detail }) =>
                    setForm((current) => ({ ...current, [key]: detail.value }))
                  }
                />
              </FormField>
            ))}
            {[
              ['symbols', 'Require symbols'],
              ['numbers', 'Require numbers'],
              ['upper', 'Require uppercase characters'],
              ['lower', 'Require lowercase characters'],
              ['change', 'Allow users to change their password'],
            ].map(([key, label]) => (
              <Checkbox
                key={key}
                checked={form[key]}
                onChange={({ detail }) =>
                  setForm((current) => ({ ...current, [key]: detail.checked }))
                }
              >
                {label}
              </Checkbox>
            ))}
          </SpaceBetween>
        </Form>
      </Modal>
    </Page>
  )
}

// ------------------------------------------------------------------- report

function Report() {
  const { account } = useSession()
  const iam = useIam()
  const [state, setState] = useState(null)
  const [generated, setGenerated] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [authFilter, setAuthFilter] = useState({ label: 'All entities', value: '' })
  const [authSummary, setAuthSummary] = useState('')
  const [lastArn, setLastArn] = useState('')
  const [jobId, setJobId] = useState('')
  const [jobStatus, setJobStatus] = useState('')

  const download = async () => {
    setBusy(true)
    setError('')
    try {
      const generatedDoc = await iam('generate-credential-report')
      setState(text(generatedDoc, 'State') || 'COMPLETE')
      const report = await iam('get-credential-report')
      const content = text(report, 'Content')
      const csv = content ? atob(content) : ''
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `credential-report-${account}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setGenerated(text(report, 'GeneratedTime'))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page section="report">
      <ErrorAlert error={error} />
      <Container
        header={
          <Header
            variant="h2"
            description="Lists every IAM user in this account and the state of its credentials. The emulator regenerates it on every request."
          >
            Credentials report
          </Header>
        }
      >
        <SpaceBetween size="m">
          <Box>
            The emulator regenerates the report on every request and answers with the
            CSV download.
          </Box>
          <SpaceBetween direction="horizontal" size="s">
            <Button variant="primary" loading={busy} onClick={download}>
              Generate and download report
            </Button>
            {state && <StatusIndicator type="success">{state}</StatusIndicator>}
          </SpaceBetween>
          {generated && (
            <Box color="text-body-secondary">Generated {generated}.</Box>
          )}
        </SpaceBetween>
      </Container>
      <Container
        header={
          <Header
            variant="h2"
            description="Every IAM user, group, role and policy with its policies and attachments."
          >
            Authorization details
          </Header>
        }
      >
        <SpaceBetween size="m">
          <SpaceBetween direction="horizontal" size="xs">
            <Select
              selectedOption={authFilter}
              onChange={({ detail: change }) => setAuthFilter(change.selectedOption)}
              options={[
                { label: 'All entities', value: '' },
                { label: 'Users', value: 'User' },
                { label: 'Groups', value: 'Group' },
                { label: 'Roles', value: 'Role' },
              ]}
              ariaLabel="Authorization detail filter"
            />
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  const doc = await iam('get-account-authorization-details', authFilter.value ? { 'Filter.member.1': authFilter.value } : {})
                  setAuthSummary(
                    `Users ${members(doc, 'UserDetailList').length} · Groups ${members(doc, 'GroupDetailList').length} · Roles ${members(doc, 'RoleDetailList').length} · Policies ${members(doc, 'Policies').length}`,
                  )
                } catch (err) {
                  setError(err.message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              Read authorization details
            </Button>
          </SpaceBetween>
          {authSummary && <Box>{authSummary}</Box>}
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Service last accessed</Header>}>
        <SpaceBetween size="m">
          <SpaceBetween direction="horizontal" size="xs">
            <Input value={lastArn} onChange={({ detail: change }) => setLastArn(change.value)} placeholder="arn:aws:iam::111111111111:role/example" />
            <Button
              loading={busy}
              disabled={!lastArn.trim()}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  const doc = await iam('generate-service-last-accessed-details', { Arn: lastArn.trim() })
                  setJobId(text(doc, 'JobId'))
                  setJobStatus('')
                } catch (err) {
                  setError(err.message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              Generate report
            </Button>
          </SpaceBetween>
          <SpaceBetween direction="horizontal" size="xs">
            <Input value={jobId} onChange={({ detail: change }) => setJobId(change.value)} placeholder="Job ID" />
            <Button
              loading={busy}
              disabled={!jobId.trim()}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  const doc = await iam('get-service-last-accessed-details', { JobId: jobId.trim() })
                  setJobStatus(text(doc, 'JobStatus') || 'Unknown')
                } catch (err) {
                  setError(err.message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              Read report status
            </Button>
          </SpaceBetween>
          {jobStatus && <Box>Status: {jobStatus}</Box>}
        </SpaceBetween>
      </Container>
    </Page>
  )
}

// ---------------------------------------------------------------------- entry

const PAGES = {
  dashboard: IAMDashboard,
  users: Users,
  groups: Groups,
  roles: Roles,
  policies: Policies,
  providers: Providers,
  settings: Settings,
  report: Report,
}

export default function IAMSection({ section = 'dashboard' }) {
  const Chosen = useMemo(() => PAGES[section] || IAMDashboard, [section])
  return <Chosen />
}
