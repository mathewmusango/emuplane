// AWS Organizations: the Policies page (policy types and their status), one policy type's
// policies with create, delete and enable/disable, and a policy's details, content, targets and tags.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Link from '@cloudscape-design/components/link'
import Modal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import ConsoleTable from '../components/ConsoleTable'
import CopyValue from '../components/CopyValue'
import KeyValueEditor from '../components/KeyValueEditor'
import { PolicyEditor, PolicyView } from '../components/PolicyEditor'
import { Shell } from '../components/Shell'
import Redirect from '../components/Redirect'
import { useSession } from '../context'
import { policyProblem } from '../policy'
import { emptyTagRows, filledTagRows, tagRowsFromList, tagRowsToText } from '../tags'
import { organizationOf } from './Organizations'
import {
  orgCall,
  orgPayload,
  orgReply,
  organizationsBreadcrumbs,
  POLICY_CATEGORIES,
  POLICY_TYPES,
  policyTypeEnabled,
  policyTypeOf,
  targetLabel,
} from './organizationsShared'

const DEFAULT_POLICY = JSON.stringify(
  { Version: '2012-10-17', Statement: [{ Effect: 'Deny', Action: [], Resource: '*' }] },
  null,
  2,
)

const typeParam = (value) => String(value || '').toUpperCase()

const useRoot = (account, region) => {
  const [root, setRoot] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    if (!account) return
    const answer = await orgCall(account, region, 'list-roots')
    if (!answer.ok) {
      setError(orgReply(answer, 'list the roots') || '')
      return
    }
    setError('')
    setRoot((orgPayload(answer).Roots || [])[0] || null)
  }, [account, region])
  useEffect(() => {
    load()
  }, [load])
  return { root, error, reload: load }
}

export function OrganizationsPolicies() {
  const { meta, account, region } = useSession()
  const navigate = useNavigate()
  const { root, error } = useRoot(account, region)

  if (meta && !organizationOf(meta)) return <Redirect to="/organizations/home" />

  return (
    <Shell
      activeHref="/organizations/policies"
      breadcrumbs={organizationsBreadcrumbs({
        text: 'Policies',
        href: '/organizations/policies',
      })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Policies let you apply additional types of management to the accounts in your organization. Enable a policy type before you create and attach policies of that type."
          >
            Policies
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && <Alert type="error">{error}</Alert>}
          {POLICY_CATEGORIES.map((category) => (
            <ConsoleTable
              key={category}
              tableId={`organizations-policy-types-${category.split(' ')[0].toLowerCase()}`}
              items={POLICY_TYPES.filter((entry) => entry.category === category)}
              trackBy="type"
              itemNoun="policy types"
              preferencesTitle="Policy type preferences"
              header={<Header variant="h2">{category}</Header>}
              columnDefinitions={[
                {
                  id: 'name',
                  header: 'Policy type',
                  alwaysVisible: true,
                  cell: (item) => (
                    <Link
                      href={`/organizations/policies/${item.type.toLowerCase()}`}
                      onFollow={(event) => {
                        event.preventDefault()
                        navigate(`/organizations/policies/${item.type.toLowerCase()}`)
                      }}
                    >
                      {item.label}
                    </Link>
                  ),
                  sortingField: 'label',
                },
                {
                  id: 'description',
                  header: 'Description',
                  cell: (item) => item.description,
                },
                {
                  id: 'status',
                  header: 'Status',
                  cell: (item) =>
                    policyTypeEnabled(root, item.type) ? (
                      <StatusIndicator type="success">Enabled</StatusIndicator>
                    ) : (
                      <StatusIndicator type="stopped">Disabled</StatusIndicator>
                    ),
                  width: 160,
                },
              ]}
            />
          ))}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function OrganizationsPolicyType() {
  const { meta, account, region } = useSession()
  const navigate = useNavigate()
  const params = useParams()
  const type = typeParam(params.type)
  const policyKind = policyTypeOf(type)
  const { root, error: rootError, reload: reloadRoot } = useRoot(account, region)

  const [policies, setPolicies] = useState([])
  const [selected, setSelected] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [content, setContent] = useState(DEFAULT_POLICY)
  const [touched, setTouched] = useState(false)

  const enabled = policyTypeEnabled(root, type)

  const loadPolicies = useCallback(async () => {
    if (!account) return
    setLoading(true)
    const answer = await orgCall(account, region, 'list-policies', { Filter: type })
    setPolicies(answer.ok ? orgPayload(answer).Policies || [] : [])
    if (!answer.ok) setError(orgReply(answer, 'list the policies') || '')
    setLoading(false)
  }, [account, region, type])

  useEffect(() => {
    loadPolicies()
  }, [loadPolicies])

  const toggleType = async () => {
    if (!root) return
    setBusy(true)
    setError('')
    const operation = enabled ? 'disable-policy-type' : 'enable-policy-type'
    const answer = await orgCall(account, region, operation, {
      RootId: root.Id,
      PolicyType: type,
    })
    setBusy(false)
    const failure = orgReply(answer, `${enabled ? 'disable' : 'enable'} ${policyKind.label.toLowerCase()}`)
    if (failure) {
      setError(failure)
      return
    }
    setNotice(`${policyKind.label} ${enabled ? 'disabled' : 'enabled'}.`)
    await reloadRoot()
    await loadPolicies()
  }

  const contentProblem = touched ? policyProblem(content) : ''
  const nameProblem = touched && !name.trim() ? 'Enter a policy name.' : ''

  const createPolicy = async () => {
    setTouched(true)
    if (!name.trim() || policyProblem(content)) return
    setBusy(true)
    setError('')
    const answer = await orgCall(account, region, 'create-policy', {
      Name: name.trim(),
      Description: description.trim(),
      Content: content,
      Type: type,
    })
    setBusy(false)
    const failure = orgReply(answer, 'create the policy')
    if (failure) {
      setError(failure)
      return
    }
    setCreating(false)
    setName('')
    setDescription('')
    setContent(DEFAULT_POLICY)
    setTouched(false)
    setNotice(`Successfully created policy '${name.trim()}'.`)
    await loadPolicies()
  }

  const deletable =
    selected.length === 1 && !selected[0].AwsManaged ? selected[0] : null

  const deletePolicy = async () => {
    if (!deletable) return
    setBusy(true)
    setError('')
    const answer = await orgCall(account, region, 'delete-policy', {
      PolicyId: deletable.Id,
    })
    setBusy(false)
    const failure = orgReply(answer, 'delete the policy')
    if (failure) {
      setError(failure)
      return
    }
    setNotice(`Successfully deleted policy '${deletable.Name}'.`)
    setSelected([])
    await loadPolicies()
  }

  if (meta && !organizationOf(meta)) return <Redirect to="/organizations/home" />

  const policyStatus = (
    <Header
      variant="h1"
      description={policyKind.description}
      actions={
        enabled && type !== 'SERVICE_CONTROL_POLICY' ? (
          <Button loading={busy} onClick={toggleType}>
            {`Disable ${policyKind.label.toLowerCase()}`}
          </Button>
        ) : undefined
      }
    >
      {policyKind.label}
    </Header>
  )

  return (
    <Shell
      activeHref="/organizations/policies"
      breadcrumbs={organizationsBreadcrumbs(
        { text: 'Policies', href: '/organizations/policies' },
        { text: policyKind.label, href: `/organizations/policies/${type.toLowerCase()}` },
      )}
    >
      <ContentLayout header={policyStatus}>
        <SpaceBetween size="l">
          {(error || rootError) && <Alert type="error">{error || rootError}</Alert>}
          {notice && (
            <Alert type="success" dismissible onDismiss={() => setNotice('')}>
              {notice}
            </Alert>
          )}
          {enabled ? (
            <Container
              header={
                <Header
                  variant="h2"
                  counter={`(${policies.length})`}
                  actions={
                    <SpaceBetween direction="horizontal" size="xs">
                      <Button loading={busy} disabled={!deletable} onClick={deletePolicy}>
                        Delete
                      </Button>
                      <Button variant="primary" onClick={() => setCreating(true)}>
                        Create policy
                      </Button>
                    </SpaceBetween>
                  }
                >
                  Available policies
                </Header>
              }
            >
              <ConsoleTable
                tableId="organizations-policies"
                items={policies}
                trackBy="Id"
                itemNoun="policies"
                preferencesTitle="Policy preferences"
                loading={loading}
                loadingText="Loading policies"
                selectionType="multi"
                selectedItems={selected}
                onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
                empty={
                  <Box textAlign="center" color="text-body-secondary">
                    No policies
                  </Box>
                }
                columnDefinitions={[
                  {
                    id: 'name',
                    header: 'Name',
                    alwaysVisible: true,
                    cell: (item) => (
                      <Link
                        href={`/organizations/policies/${type.toLowerCase()}/${item.Id}`}
                        onFollow={(event) => {
                          event.preventDefault()
                          navigate(`/organizations/policies/${type.toLowerCase()}/${item.Id}`)
                        }}
                      >
                        {item.Name}
                      </Link>
                    ),
                    sortingField: 'Name',
                  },
                  {
                    id: 'kind',
                    header: 'Type',
                    cell: (item) => (item.AwsManaged ? 'AWS managed' : 'Customer managed'),
                  },
                  {
                    id: 'description',
                    header: 'Description',
                    cell: (item) => item.Description || '—',
                  },
                ]}
              />
            </Container>
          ) : (
            <Container>
              <SpaceBetween size="m">
                <Box>
                  {policyKind.label} are disabled in this organization. Enable them to create and
                  attach policies of this type.
                </Box>
                <div>
                  <Button loading={busy} variant="primary" onClick={toggleType}>
                    {`Enable ${policyKind.label.toLowerCase()}`}
                  </Button>
                </div>
              </SpaceBetween>
            </Container>
          )}
        </SpaceBetween>
      </ContentLayout>

      {creating && (
        <Modal
          visible
          size="large"
          onDismiss={() => setCreating(false)}
          header={`Create new ${policyKind.label.toLowerCase()}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setCreating(false)}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={createPolicy}>
                  Create policy
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Form>
            <SpaceBetween size="m">
              <FormField label="Policy name" errorText={nameProblem}>
                <Input
                  value={name}
                  onChange={({ detail }) => setName(detail.value)}
                  ariaLabel="Policy name"
                />
              </FormField>
              <FormField label="Policy description - optional">
                <Input
                  value={description}
                  onChange={({ detail }) => setDescription(detail.value)}
                  ariaLabel="Policy description"
                />
              </FormField>
              <PolicyEditor
                value={content}
                onChange={setContent}
                label="Policy content (JSON)"
                description="Statements this policy applies to the targets it is attached to."
                constraintText={contentProblem}
                rows={12}
                mode="resource"
              />
            </SpaceBetween>
          </Form>
        </Modal>
      )}
    </Shell>
  )
}

export function OrganizationsPolicyDetail() {
  const { meta, account, region } = useSession()
  const params = useParams()
  const policyId = params.policyId || ''
  const type = typeParam(params.type)
  const policyKind = policyTypeOf(type)

  const [policy, setPolicy] = useState(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [content, setContent] = useState('')
  const [targets, setTargets] = useState([])
  const [targetDraft, setTargetDraft] = useState('')
  const [tagRows, setTagRows] = useState(emptyTagRows())
  const [savedTags, setSavedTags] = useState(emptyTagRows())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const loadPolicy = useCallback(async () => {
    if (!account || !policyId) return
    setLoading(true)
    const answer = await orgCall(account, region, 'describe-policy', { PolicyId: policyId })
    if (!answer.ok) {
      setError(orgReply(answer, 'read the policy') || '')
      setLoading(false)
      return
    }
    const found = orgPayload(answer).Policy || {}
    const summary = found.PolicySummary || {}
    setPolicy(summary)
    setName(summary.Name || '')
    setDescription(summary.Description || '')
    setContent(found.Content || '')
    setLoading(false)
  }, [account, region, policyId])

  const loadTargets = useCallback(async () => {
    if (!account || !policyId) return
    const answer = await orgCall(account, region, 'list-targets-for-policy', {
      PolicyId: policyId,
    })
    setTargets(answer.ok ? orgPayload(answer).Targets || [] : [])
  }, [account, region, policyId])

  const loadTags = useCallback(async () => {
    if (!account || !policyId) return
    const answer = await orgCall(account, region, 'list-tags-for-resource', {
      ResourceId: policyId,
    })
    if (!answer.ok) return
    const rows = tagRowsFromList(orgPayload(answer).Tags || [])
    setTagRows(rows)
    setSavedTags(rows)
  }, [account, region, policyId])

  useEffect(() => {
    loadPolicy()
    loadTargets()
    loadTags()
  }, [loadPolicy, loadTargets, loadTags])

  const run = async (operation, payload, what) => {
    setBusy(true)
    setError('')
    const answer = await orgCall(account, region, operation, payload)
    setBusy(false)
    const failure = orgReply(answer, what)
    if (failure) {
      setError(failure)
      return false
    }
    return true
  }

  const savePolicy = async () => {
    if (policyProblem(content)) {
      setError(policyProblem(content))
      return
    }
    const ok = await run(
      'update-policy',
      { PolicyId: policyId, Name: name.trim(), Description: description.trim(), Content: content },
      'update the policy',
    )
    if (!ok) return
    setNotice('Policy saved.')
    await loadPolicy()
  }

  const deletePolicy = async () => {
    const ok = await run('delete-policy', { PolicyId: policyId }, 'delete the policy')
    if (ok) setNotice(`Policy '${policy?.Name || policyId}' deleted.`)
  }

  const detachTarget = async (targetId) => {
    const ok = await run(
      'detach-policy',
      { PolicyId: policyId, TargetId: targetId },
      'detach the policy',
    )
    if (ok) await loadTargets()
  }

  const attachTarget = async () => {
    const targetId = targetDraft.trim()
    if (!targetId) return
    const ok = await run(
      'attach-policy',
      { PolicyId: policyId, TargetId: targetId },
      'attach the policy',
    )
    if (!ok) return
    setTargetDraft('')
    await loadTargets()
  }

  const saveTags = async () => {
    const kept = filledTagRows(tagRows)
    const keptKeys = new Set(kept.map((row) => row.key))
    const removed = filledTagRows(savedTags)
      .map((row) => row.key)
      .filter((key) => !keptKeys.has(key))
    if (removed.length) {
      const ok = await run(
        'untag-resource',
        { ResourceId: policyId, TagKeys: removed.join(', ') },
        'remove the tags',
      )
      if (!ok) return
    }
    if (kept.length) {
      const ok = await run(
        'tag-resource',
        { ResourceId: policyId, Tags: tagRowsToText(kept) },
        'save the tags',
      )
      if (!ok) return
    }
    await loadTags()
    setNotice('Tags saved.')
  }

  const managed = Boolean(policy?.AwsManaged)

  if (meta && !organizationOf(meta)) return <Redirect to="/organizations/home" />

  return (
    <Shell
      activeHref="/organizations/policies"
      breadcrumbs={organizationsBreadcrumbs(
        { text: 'Policies', href: '/organizations/policies' },
        { text: policyKind.label, href: `/organizations/policies/${type.toLowerCase()}` },
        {
          text: policy?.Name || policyId,
          href: `/organizations/policies/${type.toLowerCase()}/${policyId}`,
        },
      )}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={managed ? 'An AWS managed policy cannot be changed or deleted.' : policyKind.description}
            actions={
              <ButtonDropdown
                items={[{ id: 'delete', text: 'Delete policy', disabled: managed }]}
                onItemClick={({ detail }) => {
                  if (detail.id === 'delete') deletePolicy()
                }}
              >
                Actions
              </ButtonDropdown>
            }
          >
            {policy?.Name || policyId}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && <Alert type="error">{error}</Alert>}
          {notice && (
            <Alert type="success" dismissible onDismiss={() => setNotice('')}>
              {notice}
            </Alert>
          )}
          <Tabs
            tabs={[
              {
                id: 'details',
                label: 'Details',
                content: loading && !policy ? (
                  <Box color="text-body-secondary">Loading…</Box>
                ) : (
                  <Container>
                    <ColumnLayout columns={2} variant="text-grid">
                      <div>
                        <Box variant="awsui-key-label">Policy name</Box>
                        <Box>{policy?.Name || '—'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Policy ID</Box>
                        <CopyValue value={policy?.Id || policyId} label="policy ID" />
                      </div>
                      <div>
                        <Box variant="awsui-key-label">ARN</Box>
                        <CopyValue value={policy?.Arn || ''} label="policy ARN" />
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Type</Box>
                        <Box>{policyTypeOf(policy?.Type || type).label}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">AWS managed</Box>
                        <Box>{managed ? 'Yes' : 'No'}</Box>
                      </div>
                      <div>
                        <Box variant="awsui-key-label">Description</Box>
                        <Box>{policy?.Description || '—'}</Box>
                      </div>
                    </ColumnLayout>
                  </Container>
                ),
              },
              {
                id: 'content',
                label: 'Content',
                content: managed ? (
                  <SpaceBetween size="m">
                    <Alert type="info">
                      AWS managed policies cannot be modified. This is the document the emulator
                      holds.
                    </Alert>
                    <PolicyView value={content} label="Policy content (JSON)" />
                  </SpaceBetween>
                ) : (
                  <Form
                    actions={
                      <Button variant="primary" loading={busy} onClick={savePolicy}>
                        Save changes
                      </Button>
                    }
                  >
                    <SpaceBetween size="m">
                      <FormField label="Policy name">
                        <Input
                          value={name}
                          onChange={({ detail }) => setName(detail.value)}
                          ariaLabel="Policy name"
                        />
                      </FormField>
                      <FormField label="Policy description">
                        <Input
                          value={description}
                          onChange={({ detail }) => setDescription(detail.value)}
                          ariaLabel="Policy description"
                        />
                      </FormField>
                      <PolicyEditor
                        value={content}
                        onChange={setContent}
                        label="Policy content (JSON)"
                        constraintText={policyProblem(content)}
                        rows={14}
                        mode="resource"
                      />
                    </SpaceBetween>
                  </Form>
                ),
              },
              {
                id: 'targets',
                label: 'Targets',
                content: (
                  <SpaceBetween size="m">
                    <ConsoleTable
                      tableId="organizations-policy-targets"
                      items={targets}
                      trackBy="TargetId"
                      itemNoun="targets"
                      preferencesTitle="Target preferences"
                      empty={
                        <Box textAlign="center" color="text-body-secondary">
                          This policy is not attached to a root, OU or account.
                        </Box>
                      }
                      columnDefinitions={[
                        {
                          id: 'name',
                          header: 'Name',
                          cell: (item) => item.Name || '—',
                          sortingField: 'Name',
                        },
                        {
                          id: 'id',
                          header: 'Target ID',
                          cell: (item) => <span className="mono">{item.TargetId}</span>,
                        },
                        {
                          id: 'type',
                          header: 'Type',
                          cell: (item) => targetLabel(item.TargetId),
                        },
                        {
                          id: 'actions',
                          header: 'Actions',
                          cell: (item) => (
                            <Button
                              variant="link"
                              loading={busy}
                              onClick={() => detachTarget(item.TargetId)}
                            >
                              Detach
                            </Button>
                          ),
                        },
                      ]}
                    />
                    <FormField
                      label="Attach to a target"
                      description="A root ID (r-…), an organizational unit ID (ou-…) or an account ID."
                    >
                      <SpaceBetween direction="horizontal" size="xs">
                        <Input
                          value={targetDraft}
                          onChange={({ detail }) => setTargetDraft(detail.value)}
                          placeholder="ou-xxxx"
                          ariaLabel="Target ID"
                        />
                        <Button loading={busy} disabled={!targetDraft.trim()} onClick={attachTarget}>
                          Attach policy
                        </Button>
                      </SpaceBetween>
                    </FormField>
                  </SpaceBetween>
                ),
              },
              {
                id: 'tags',
                label: 'Tags',
                content: (
                  <Form
                    actions={
                      <Button variant="primary" loading={busy} onClick={saveTags}>
                        Save tags
                      </Button>
                    }
                  >
                    <KeyValueEditor items={tagRows} onChange={setTagRows} noun="Tag" />
                  </Form>
                ),
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
