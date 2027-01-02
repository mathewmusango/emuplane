// AWS Organizations: the AWS accounts page — the hierarchy and list views, organizational units,
// the selected node's details, attached policies and tags — and the Add an AWS account page.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, Folder, Hexagon } from 'lucide-react'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Modal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import SegmentedControl from '@cloudscape-design/components/segmented-control'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import TextFilter from '@cloudscape-design/components/text-filter'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import EmuplaneOnly from '../components/EmuplaneOnly'
import KeyValueEditor from '../components/KeyValueEditor'
import { Shell } from '../components/Shell'
import Redirect from '../components/Redirect'
import { useSession } from '../context'
import { emptyTagRows, filledTagRows, tagRowsFromList, tagRowsToText } from '../tags'
import { organizationOf } from './Organizations'
import {
  accountsCsv,
  downloadCsv,
  joinedLabel,
  orgCall,
  orgPayload,
  orgReply,
  organizationsBreadcrumbs,
  POLICY_TYPES,
  policyTypeOf,
  targetLabel,
} from './organizationsShared'

const DEFAULT_ROLE = 'OrganizationAccountAccessRole'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const statusType = (status) =>
  status === 'ACTIVE' ? 'success' : status === 'SUSPENDED' ? 'warning' : 'stopped'

const policyTypeOptions = POLICY_TYPES.map((entry) => ({
  label: entry.label,
  value: entry.type,
}))
const policyOption = (value) =>
  policyTypeOptions.find((option) => option.value === value) || policyTypeOptions[0]

const accountNode = (account, managementId, managementEmail = '') => {
  const email = account.Id === managementId && managementEmail ? managementEmail : account.Email
  return {
    id: account.Id,
    kind: 'account',
    name: account.Name,
    email,
    status: account.Status,
    subtitle: `${account.Id} | ${email}`,
    badge: account.Id === managementId ? 'management account' : '',
    date: joinedLabel(account),
    expandable: false,
  }
}

const ouNode = (unit) => ({
  id: unit.Id,
  kind: 'ou',
  name: unit.Name,
  subtitle: unit.Id,
  badge: '',
  date: '',
  expandable: true,
})

export function OrganizationsAccounts() {
  const { meta, account, region, refresh } = useSession()
  const navigate = useNavigate()
  const organization = organizationOf(meta)
  const closedIds = organization?.closed || []

  const [org, setOrg] = useState(null)
  const [rootEmail, setRootEmail] = useState('')
  const [root, setRoot] = useState(null)
  const [children, setChildren] = useState({})
  const [allAccounts, setAllAccounts] = useState([])
  const [expanded, setExpanded] = useState({})
  const [selected, setSelected] = useState([])
  const [search, setSearch] = useState('')
  const [searchOu, setSearchOu] = useState(null)
  const [view, setView] = useState('hierarchy')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const [modal, setModal] = useState('')
  const [ouName, setOuName] = useState('')
  const [ouTags, setOuTags] = useState(emptyTagRows())
  const [destination, setDestination] = useState(null)
  const [closeUnderstood, setCloseUnderstood] = useState(false)
  const [closeDraft, setCloseDraft] = useState('')

  const [ouDetail, setOuDetail] = useState(null)
  const [accountDetail, setAccountDetail] = useState(null)
  const [passwordTarget, setPasswordTarget] = useState(null)
  const [passwordDraft, setPasswordDraft] = useState('')
  const [passwordGenerate, setPasswordGenerate] = useState(true)
  const [passwordResetRequired, setPasswordResetRequired] = useState(true)
  const [passwordResult, setPasswordResult] = useState(null)
  const [parentOf, setParentOf] = useState(null)
  const [policyType, setPolicyType] = useState('SERVICE_CONTROL_POLICY')
  const [targetPolicies, setTargetPolicies] = useState([])
  const [policyChoices, setPolicyChoices] = useState([])
  const [attachChoice, setAttachChoice] = useState(null)
  const [tagRows, setTagRows] = useState(emptyTagRows())
  const [savedTags, setSavedTags] = useState(emptyTagRows())

  const selectedList = selected
  const single = selectedList.length === 1 ? selectedList[0] : null
  const singleId = single?.id || ''
  const query = search.trim()
  const closedKey = closedIds.join(',')

  const loadChildren = useCallback(
    async (parentId) => {
      const [unitsAnswer, accountsAnswer] = await Promise.all([
        orgCall(account, region, 'list-organizational-units-for-parent', {
          ParentId: parentId,
        }),
        orgCall(account, region, 'list-accounts-for-parent', { ParentId: parentId }),
      ])
      setChildren((current) => ({
        ...current,
        [parentId]: {
          ous: unitsAnswer.ok ? orgPayload(unitsAnswer).OrganizationalUnits || [] : [],
          accounts: accountsAnswer.ok ? orgPayload(accountsAnswer).Accounts || [] : [],
        },
      }))
    },
    [account, region],
  )

  const load = useCallback(async () => {
    if (!account || !organization) return
    setLoading(true)
    setError('')
    const answer = await orgCall(account, region, 'describe-organization')
    if (!answer.ok) {
      setError(orgReply(answer, 'read the organization') || '')
      setLoading(false)
      return
    }
    setOrg(orgPayload(answer).Organization || null)
    const roots = await orgCall(account, region, 'list-roots')
    const first = roots.ok ? (orgPayload(roots).Roots || [])[0] || null : null
    setRoot(first)
    if (!roots.ok) setError(orgReply(roots, 'list the roots') || '')
    const accountsAnswer = await orgCall(account, region, 'list-accounts')
    setAllAccounts(accountsAnswer.ok ? orgPayload(accountsAnswer).Accounts || [] : [])
    if (first) {
      setExpanded((current) => ({ ...current, [first.Id]: true }))
      await loadChildren(first.Id)
    }
    setLoading(false)
  }, [account, region, organization, loadChildren])

  useEffect(() => {
    if (!account) return
    let cancelled = false
    api
      .signInProfile('root', account)
      .then((profile) => {
        if (!cancelled) setRootEmail(profile.email || '')
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [account])

  useEffect(() => {
    if (!account || !organization) return
    setChildren({})
    setSelected([])
    load()
    // `closedKey` is part of the load: closing accounts changes what the organization holds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, organization?.id, closedKey, load])

  // Find an organizational unit by its exact ID, as the filter's placeholder promises.
  useEffect(() => {
    if (!/^ou-/i.test(query)) {
      setSearchOu(null)
      return
    }
    let cancelled = false
    orgCall(account, region, 'describe-organizational-unit', {
      OrganizationalUnitId: query,
    }).then((answer) => {
      if (cancelled) return
      setSearchOu(answer.ok ? orgPayload(answer).OrganizationalUnit || null : null)
    })
    return () => {
      cancelled = true
    }
  }, [query, account, region])

  // The selected node's own reads: Describe*, ListParents and its tags.
  useEffect(() => {
    if (!singleId) return
    setOuDetail(null)
    setAccountDetail(null)
    setParentOf(null)
    let cancelled = false
    const kind = single?.kind
    const read = async () => {
      const parents = await orgCall(account, region, 'list-parents', { ChildId: singleId })
      if (!cancelled && parents.ok) setParentOf((orgPayload(parents).Parents || [])[0] || null)
      if (kind === 'ou') {
        const answer = await orgCall(account, region, 'describe-organizational-unit', {
          OrganizationalUnitId: singleId,
        })
        if (!cancelled && answer.ok) {
          setOuDetail(orgPayload(answer).OrganizationalUnit || null)
        }
      }
      if (kind === 'account') {
        const answer = await orgCall(account, region, 'describe-account', {
          AccountId: singleId,
        })
        if (!cancelled && answer.ok) setAccountDetail(orgPayload(answer).Account || null)
      }
      const tags = await orgCall(account, region, 'list-tags-for-resource', {
        ResourceId: singleId,
      })
      if (!cancelled && tags.ok) {
        const rows = tagRowsFromList(orgPayload(tags).Tags || [])
        setTagRows(rows)
        setSavedTags(rows)
      }
    }
    read()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [singleId, account, region])

  // What is attached to the selected node, and what could be attached.
  useEffect(() => {
    if (!singleId) return
    let cancelled = false
    setAttachChoice(null)
    const read = async () => {
      const attached = await orgCall(account, region, 'list-policies-for-target', {
        TargetId: singleId,
        Filter: policyType,
      })
      if (!cancelled) {
        setTargetPolicies(attached.ok ? orgPayload(attached).Policies || [] : [])
      }
      const available = await orgCall(account, region, 'list-policies', {
        Filter: policyType,
      })
      if (!cancelled) {
        setPolicyChoices(available.ok ? orgPayload(available).Policies || [] : [])
      }
    }
    read()
    return () => {
      cancelled = true
    }
  }, [singleId, policyType, account, region])

  const toggleExpanded = (id) => {
    const open = !expanded[id]
    setExpanded((current) => ({ ...current, [id]: open }))
    if (open && !children[id]) loadChildren(id)
  }

  const toggleSelected = (node) => {
    setSelected((current) => {
      const found = current.some((entry) => entry.id === node.id)
      return found
        ? current.filter((entry) => entry.id !== node.id)
        : [...current, node]
    })
  }

  // The management account's email is the account's own, not the emulator's master+<id> placeholder.
  const managementEmail = organization?.email || rootEmail

  const rows = useMemo(() => {
    const closed = new Set(closedKey ? closedKey.split(',') : [])
    if (query || view === 'list') {
      const visible = allAccounts.filter((entry) => !closed.has(entry.Id))
      const needle = query.toLowerCase()
      if (!needle) {
        return visible.map((entry) => ({
          ...accountNode(entry, org?.MasterAccountId, managementEmail),
          depth: 0,
        }))
      }
      const matching = visible.filter((entry) =>
        [entry.Name, entry.Email, entry.Id].some((value) =>
          String(value || '').toLowerCase().includes(needle),
        ),
      )
      const list = matching.map((entry) => ({
        ...accountNode(entry, org?.MasterAccountId, managementEmail),
        depth: 0,
      }))
      if (searchOu) list.unshift({ ...ouNode(searchOu), depth: 0 })
      return list
    }
    const list = []
    if (!root) return list
    list.push({
      ...ouNode({ Id: root.Id, Name: root.Name }),
      kind: 'root',
      depth: 0,
      expandable: true,
    })
    const walk = (parentId, depth) => {
      const kids = children[parentId]
      if (!kids) return
      for (const unit of kids.ous) {
        list.push({ ...ouNode(unit), depth })
        if (expanded[unit.Id]) walk(unit.Id, depth + 1)
      }
      for (const entry of kids.accounts) {
        if (closed.has(entry.Id)) continue
        list.push({ ...accountNode(entry, org?.MasterAccountId, managementEmail), depth })
      }
    }
    if (expanded[root.Id]) walk(root.Id, 1)
    return list
  }, [query, view, allAccounts, searchOu, root, children, expanded, org, closedKey, managementEmail])

  const createTarget =
    selectedList.length === 0
      ? root
        ? { id: root.Id, name: root.Name }
        : null
      : selectedList.length === 1 && selectedList[0].kind !== 'account'
        ? selectedList[0]
        : null

  const selectedAccounts = selectedList.filter((node) => node.kind === 'account')
  const canCloseAccounts =
    selectedAccounts.length > 0 && selectedAccounts.length === selectedList.length
  const closesSelf = selectedAccounts.some((node) => node.id === account)
  const selfName = selectedAccounts.find((node) => node.id === account)?.name || ''
  const closeReady =
    closeUnderstood && (!closesSelf || closeDraft.trim().toLowerCase() === selfName.toLowerCase())

  const actionItems = [
    {
      text: 'Organizational unit',
      items: [
        { id: 'create-ou', text: 'Create new', disabled: !createTarget },
        { id: 'rename-ou', text: 'Rename', disabled: !(single && single.kind === 'ou') },
        {
          id: 'delete-ou',
          text: 'Delete',
          disabled: !(
            selectedList.length > 0 && selectedList.every((node) => node.kind === 'ou')
          ),
        },
      ],
    },
    {
      text: 'AWS account',
      items: [
        {
          id: 'move',
          text: 'Move',
          disabled: !(
            selectedList.length > 0 &&
            selectedList.every((node) => node.kind === 'account')
          ),
        },
        {
          id: 'close',
          text: 'Close account',
          disabled: !canCloseAccounts,
        },
        { id: 'remove', text: 'Remove from organization', disabled: true },
        { id: 'export', text: 'Export account list' },
      ],
    },
  ]

  const openModal = (id) => {
    if (id === 'export') {
      downloadCsv('aws-accounts.csv', accountsCsv(allAccounts))
      return
    }
    if (id === 'create-ou') {
      setOuName('')
      setOuTags(emptyTagRows())
    }
    if (id === 'move') setDestination(null)
    if (id === 'close') {
      setCloseUnderstood(false)
      setCloseDraft('')
    }
    if (!['create-ou', 'delete-ou', 'move', 'close'].includes(id)) return
    setModal(id)
  }

  const run = async (operation, params, what, done) => {
    setBusy(true)
    setError('')
    const answer = await orgCall(account, region, operation, params)
    setBusy(false)
    const failure = orgReply(answer, what)
    if (failure) {
      setError(failure)
      return false
    }
    done?.(answer)
    return true
  }

  const createOu = async () => {
    const name = ouName.trim()
    if (!name || !createTarget) return
    const ok = await run(
      'create-organizational-unit',
      {
        ParentId: createTarget.id,
        Name: name,
        ...(filledTagRows(ouTags).length ? { Tags: tagRowsToText(ouTags) } : {}),
      },
      'create the organizational unit',
    )
    if (!ok) return
    setModal('')
    setNotice(`Successfully created organizational unit '${name}'.`)
    await loadChildren(createTarget.id)
    setExpanded((current) => ({ ...current, [createTarget.id]: true }))
  }

  const deleteOus = async () => {
    const targets = selectedList.filter((node) => node.kind === 'ou')
    for (const node of targets) {
      const ok = await run(
        'delete-organizational-unit',
        { OrganizationalUnitId: node.id },
        'delete the organizational unit',
      )
      if (!ok) return
    }
    setModal('')
    setSelected([])
    setNotice(
      targets.length === 1
        ? `Successfully deleted organizational unit '${targets[0].name}'.`
        : `Successfully deleted ${targets.length} organizational units.`,
    )
    await load()
  }

  const moveAccounts = async () => {
    if (!destination) return
    const targets = selectedList.filter((node) => node.kind === 'account')
    for (const node of targets) {
      const parents = await orgCall(account, region, 'list-parents', { ChildId: node.id })
      const source = parents.ok ? (orgPayload(parents).Parents || [])[0]?.Id || '' : ''
      if (!source) {
        setError(`Could not read the current parent of '${node.name}'.`)
        return
      }
      const ok = await run(
        'move-account',
        {
          AccountId: node.id,
          SourceParentId: source,
          DestinationParentId: destination.id,
        },
        'move the AWS account',
      )
      if (!ok) return
    }
    setModal('')
    setSelected([])
    setNotice(
      targets.length === 1
        ? `Successfully moved the AWS account '${targets[0].name}' to '${destination.name}'.`
        : `Successfully moved ${targets.length} AWS accounts to '${destination.name}'.`,
    )
    await load()
  }

  // Emuplane's Close account for the organization: the emulator's CloseAccount, then everything
  // Emuplane holds for the account goes, and it leaves the organization.
  const closeAccounts = async () => {
    const targets = selectedList.filter((node) => node.kind === 'account')
    if (!targets.length) return
    setBusy(true)
    setError('')
    try {
      const payload = await api.closeOrganizationAccounts(targets.map((node) => node.id))
      setModal('')
      setSelected([])
      if (payload.deleted) {
        // This account was one of them: the session is gone with it.
        navigate('/login')
        return
      }
      const plural = targets.length === 1 ? 'account' : 'accounts'
      setNotice(
        `Closed ${targets.length} ${plural}: removed from the organization and every Emuplane record for them is gone.`,
      )
      if (payload.problems?.length) setError(payload.problems.join(' '))
      await refresh()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // Emuplane's own addition: a member account's root sign-in, set from the management account.
  const openMemberPassword = (node) => {
    setPasswordTarget(node)
    setPasswordResult(null)
    setPasswordDraft('')
    setPasswordGenerate(true)
    setPasswordResetRequired(true)
  }

  const closeMemberPassword = () => {
    setPasswordTarget(null)
    setPasswordDraft('')
    setPasswordResult(null)
  }

  const submitMemberPassword = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await api.resetMemberPassword({
        account,
        target: passwordTarget.id,
        generate: passwordGenerate,
        ...(passwordGenerate ? {} : { password: passwordDraft }),
        reset_required: passwordResetRequired,
      })
      setPasswordResult(result)
      setPasswordDraft('')
      setNotice(`Root password set for ${passwordTarget.name} (${passwordTarget.id}).`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const reloadTargetPolicies = async () => {
    const attached = await orgCall(account, region, 'list-policies-for-target', {
      TargetId: singleId,
      Filter: policyType,
    })
    setTargetPolicies(attached.ok ? orgPayload(attached).Policies || [] : [])
  }

  const detachPolicy = async (policyId) => {
    const ok = await run(
      'detach-policy',
      { PolicyId: policyId, TargetId: singleId },
      'detach the policy',
      () => setNotice(`Successfully detached policy '${policyId}'.`),
    )
    if (ok) await reloadTargetPolicies()
  }

  const attachPolicy = async () => {
    if (!attachChoice) return
    const ok = await run(
      'attach-policy',
      { PolicyId: attachChoice.value, TargetId: singleId },
      'attach the policy',
      () => setNotice(`Successfully attached policy '${attachChoice.value}'.`),
    )
    if (!ok) return
    setAttachChoice(null)
    await reloadTargetPolicies()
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
        { ResourceId: singleId, TagKeys: removed.join(', ') },
        'remove the tags',
      )
      if (!ok) return
    }
    if (kept.length) {
      const ok = await run(
        'tag-resource',
        { ResourceId: singleId, Tags: tagRowsToText(kept) },
        'save the tags',
      )
      if (!ok) return
    }
    const tags = await orgCall(account, region, 'list-tags-for-resource', {
      ResourceId: singleId,
    })
    if (tags.ok) {
      const refreshed = tagRowsFromList(orgPayload(tags).Tags || [])
      setTagRows(refreshed)
      setSavedTags(refreshed)
    }
    setNotice('Tags saved.')
  }

  const destinationChoices = useMemo(() => {
    if (!root) return []
    const options = [{ label: `${root.Name} (${root.Id})`, value: root.Id, name: root.Name }]
    const walk = (parentId, depth) => {
      const kids = children[parentId]
      if (!kids) return
      for (const unit of kids.ous) {
        options.push({
          label: `${'\u00a0\u00a0'.repeat(depth)}${unit.Name} (${unit.Id})`,
          value: unit.Id,
          name: unit.Name,
        })
        walk(unit.Id, depth + 1)
      }
    }
    walk(root.Id, 1)
    return options
  }, [root, children])

  const availablePolicies = policyChoices
    .filter((policy) => !targetPolicies.some((attached) => attached.Id === policy.Id))
    .map((policy) => ({ label: policy.Name, value: policy.Id }))

  const detailRows = single
    ? single.kind === 'account'
      ? [
          ['Name', single.name],
          ['Account ID', single.id],
          ['Email', accountDetail?.Email || '—'],
          ['ARN', accountDetail?.Arn || '—'],
          ['Status', accountDetail?.Status || '—'],
          ['Joined method', accountDetail?.JoinedMethod || '—'],
          ['Joined date', joinedLabel(accountDetail) || '—'],
          ['Parent ID', parentOf?.Id || '—'],
        ]
      : single.kind === 'ou'
        ? [
            ['Name', ouDetail?.Name || single.name],
            ['Organizational unit ID', single.id],
            ['ARN', ouDetail?.Arn || '—'],
            ['Path', ouDetail?.Path || '—'],
            ['Parent ID', parentOf?.Id || '—'],
          ]
        : [
            ['Name', root?.Name || single.name],
            ['Root ID', root?.Id || single.id],
            ['ARN', root?.Arn || '—'],
            [
              'Enabled policy types',
              (root?.PolicyTypes || [])
                .map((entry) => policyTypeOf(entry.Type).label)
                .join(', ') || '—',
            ],
          ]
    : []

  const listMode = Boolean(query) || view === 'list'

  const hierarchyColumns = [
    {
      id: 'structure',
      header: 'Organizational structure',
      alwaysVisible: true,
      cell: (row) => {
        const open = Boolean(expanded[row.id])
        return (
          <div className="org-cell" style={{ paddingLeft: row.depth * 28 }}>
            <span className="org-expander">
              {row.expandable && (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${open ? 'Collapse' : 'Expand'} ${row.name}`}
                  onClick={() => toggleExpanded(row.id)}
                >
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
              )}
            </span>
            <span className="org-icon" aria-hidden="true">
              {row.kind === 'account' ? <Hexagon size={16} /> : <Folder size={16} />}
            </span>
            <div className="org-text">
              <div className="org-title">
                <button type="button" className="org-name" onClick={() => toggleSelected(row)}>
                  {row.name}
                </button>
                {row.badge && <span className="org-badge">{row.badge}</span>}
              </div>
              <div className="org-subtitle">{row.subtitle}</div>
            </div>
          </div>
        )
      },
      sortingComparator: () => 0,
    },
    {
      id: 'date',
      header: 'Account created/joined date',
      cell: (row) => row.date,
      sortingComparator: () => 0,
      width: 220,
    },
  ]

  const listColumns = [
    {
      id: 'name',
      header: 'AWS account',
      alwaysVisible: true,
      cell: (row) => (
        <div className="org-cell">
          <span className="org-icon" aria-hidden="true">
            {row.kind === 'account' ? <Hexagon size={16} /> : <Folder size={16} />}
          </span>
          <div className="org-text">
            <div className="org-title">
              <button type="button" className="org-name" onClick={() => toggleSelected(row)}>
                {row.name}
              </button>
              {row.badge && <span className="org-badge">{row.badge}</span>}
            </div>
            <div className="org-subtitle">{row.kind === 'account' ? row.email : row.subtitle}</div>
          </div>
        </div>
      ),
      sortingField: 'name',
    },
    {
      id: 'id',
      header: 'Account ID',
      cell: (row) => <span className="mono">{row.id}</span>,
      sortingField: 'id',
      width: 160,
    },
    {
      id: 'status',
      header: 'Status',
      cell: (row) =>
        row.kind === 'account' ? (
          <StatusIndicator type={statusType(row.status)}>{row.status || '—'}</StatusIndicator>
        ) : (
          '—'
        ),
      sortingField: 'status',
      width: 140,
    },
    {
      id: 'date',
      header: 'Account created/joined date',
      cell: (row) => row.date,
      sortingComparator: () => 0,
      width: 220,
    },
  ]

  const columns = listMode ? listColumns : hierarchyColumns

  if (meta && !organization) return <Redirect to="/organizations/home" />

  return (
    <Shell
      activeHref="/organizations/accounts"
      breadcrumbs={organizationsBreadcrumbs({
        text: 'AWS accounts',
        href: '/organizations/accounts',
      })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={
              <span>
                <Box variant="span" display="block">
                  The accounts listed below are members of your organization. The
                  organization&apos;s management account is responsible for paying the bills for
                  all accounts in the organization.
                </Box>
                <Box variant="span" display="block" color="text-body-secondary">
                  Organization ID {organization?.id || '—'}
                </Box>
              </span>
            }
            actions={
              <Button variant="primary" onClick={() => navigate('/organizations/accounts/add')}>
                Add an AWS account
              </Button>
            }
          >
            AWS accounts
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

          <Container
            header={
              <Header
                variant="h2"
                description="Organizational units (OUs) enable you to group several accounts together and administer them as a single unit instead of one at a time."
                actions={
                  <ButtonDropdown
                    items={actionItems}
                    onItemClick={({ detail }) => openModal(detail.id)}
                  >
                    Actions
                  </ButtonDropdown>
                }
              >
                Organization
              </Header>
            }
          >
            <SpaceBetween size="m">
              <div className="org-toolbar">
                <TextFilter
                  filteringText={search}
                  filteringPlaceholder="Find AWS accounts by name, email, or account ID. Find an OU by the exact OU ID."
                  filteringAriaLabel="Find AWS accounts"
                  onChange={({ detail }) => setSearch(detail.filteringText)}
                />
                <SegmentedControl
                  label="View"
                  selectedId={view}
                  onChange={({ detail }) => setView(detail.selectedId)}
                  options={[
                    { text: 'Hierarchy', id: 'hierarchy' },
                    { text: 'List', id: 'list' },
                  ]}
                />
              </div>
              <ConsoleTable
                tableId={`organizations-accounts-${listMode ? 'list' : 'hierarchy'}`}
                items={rows}
                trackBy="id"
                itemNoun="rows"
                preferencesTitle="Organization preferences"
                loading={loading}
                loadingText="Loading the organization"
                selectionType="multi"
                selectedItems={selected}
                onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
                columnDefinitions={columns}
                empty={
                  <Box textAlign="center" color="text-body-secondary">
                    {query ? 'No matching AWS accounts.' : 'No AWS accounts.'}
                  </Box>
                }
              />
              <Box color="text-body-secondary" fontSize="body-s">
                Close account is Emuplane&apos;s own action: it calls the emulator&apos;s
                CloseAccount, removes the account from this organization and deletes every
                Emuplane record for it — selecting the management account closes this account.
                Rename (UpdateOrganizationalUnit) and Remove from organization
                (RemoveAccountFromOrganization) stay greyed until the emulator implements them.
              </Box>
            </SpaceBetween>
          </Container>

          {single && (
            <Container
              header={
                <Header
                  variant="h2"
                  description={`The ${targetLabel(single.id)} selected in the organization.`}
                  actions={
                    single.kind === 'account' && single.id !== org?.MasterAccountId ? (
                      <Button onClick={() => openMemberPassword(single)}>
                        Reset root password <EmuplaneOnly />
                      </Button>
                    ) : undefined
                  }
                >
                  {single.name}
                </Header>
              }
            >
              <Tabs
                tabs={[
                  {
                    id: 'details',
                    label: 'Details',
                    content: (
                      <ColumnLayout columns={2} variant="text-grid">
                        {detailRows.map(([label, value]) => (
                          <div key={label}>
                            <Box variant="awsui-key-label">{label}</Box>
                            <Box>{value || '—'}</Box>
                          </div>
                        ))}
                      </ColumnLayout>
                    ),
                  },
                  {
                    id: 'policies',
                    label: 'Policies',
                    content: (
                      <SpaceBetween size="m">
                        <FormField
                          label="Policy type"
                          description="List the policies of one type attached to this target."
                        >
                          <Select
                            selectedOption={policyOption(policyType)}
                            options={policyTypeOptions}
                            onChange={({ detail }) => setPolicyType(detail.selectedOption.value)}
                          />
                        </FormField>
                        <ConsoleTable
                          tableId="organizations-target-policies"
                          items={targetPolicies}
                          trackBy="Id"
                          itemNoun="policies"
                          preferencesTitle="Policy preferences"
                          empty={
                            <Box textAlign="center" color="text-body-secondary">
                              No policies of this type are attached to this target.
                            </Box>
                          }
                          columnDefinitions={[
                            {
                              id: 'name',
                              header: 'Name',
                              cell: (item) => item.Name,
                              sortingField: 'Name',
                            },
                            {
                              id: 'kind',
                              header: 'Type',
                              cell: (item) =>
                                item.AwsManaged ? 'AWS managed' : 'Customer managed',
                            },
                            {
                              id: 'description',
                              header: 'Description',
                              cell: (item) => item.Description || '—',
                            },
                            {
                              id: 'actions',
                              header: 'Actions',
                              cell: (item) => (
                                <Button
                                  variant="link"
                                  loading={busy}
                                  onClick={() => detachPolicy(item.Id)}
                                >
                                  Detach
                                </Button>
                              ),
                            },
                          ]}
                        />
                        <FormField
                          label="Attach policy"
                          description="Only the policies of the chosen type that are not attached yet."
                        >
                          <SpaceBetween direction="horizontal" size="xs">
                            <Select
                              selectedOption={attachChoice}
                              options={availablePolicies}
                              placeholder="Choose a policy"
                              onChange={({ detail }) => setAttachChoice(detail.selectedOption)}
                            />
                            <Button loading={busy} disabled={!attachChoice} onClick={attachPolicy}>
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
            </Container>
          )}
        </SpaceBetween>
      </ContentLayout>

      {modal === 'create-ou' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header="Create organizational unit"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!ouName.trim()}
                  onClick={createOu}
                >
                  Create organizational unit
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Form>
            <SpaceBetween size="m">
              <Box>
                The new OU is created in <b>{createTarget?.name}</b>.
              </Box>
              <FormField
                label="Organizational unit name"
                description="OU names must be unique within the parent."
              >
                <Input
                  value={ouName}
                  onChange={({ detail }) => setOuName(detail.value)}
                  ariaLabel="Organizational unit name"
                />
              </FormField>
              <FormField label="Tags - optional">
                <KeyValueEditor items={ouTags} onChange={setOuTags} noun="Tag" />
              </FormField>
            </SpaceBetween>
          </Form>
        </Modal>
      )}

      {modal === 'delete-ou' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={
            selectedList.length === 1
              ? `Delete organizational unit '${selectedList[0].name}'?`
              : `Delete ${selectedList.length} organizational units?`
          }
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setModal('')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={deleteOus}>
                  Delete
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Box>
            An OU can be deleted only after all accounts and child OUs have been moved out of it.
          </Box>
        </Modal>
      )}

      {modal === 'move' && (
        <Modal
          visible
          size="large"
          onDismiss={() => setModal('')}
          header="Move AWS account"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!destination}
                  onClick={moveAccounts}
                >
                  Move AWS account
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box>
              Choose the root or OU to move{' '}
              <b>{selectedList.map((node) => node.name).join(', ')}</b> to.
            </Box>
            <FormField label="Destination">
              <Select
                selectedOption={destination}
                options={destinationChoices}
                placeholder="Choose a destination"
                onChange={({ detail }) => setDestination(detail.selectedOption)}
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}

      {passwordTarget && (
        <Modal
          visible
          onDismiss={closeMemberPassword}
          header={
            <span>
              Set the root password for {passwordTarget.name} <EmuplaneOnly />
            </span>
          }
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={closeMemberPassword}>
                  {passwordResult ? 'Done' : 'Cancel'}
                </Button>
                {!passwordResult && (
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={!passwordGenerate && passwordDraft.length < 8}
                    onClick={submitMemberPassword}
                  >
                    Set password
                  </Button>
                )}
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box color="text-body-secondary" fontSize="body-s">
              AWS gives the management account no way into a member account&apos;s console.
              Emuplane adds this: it gives the member account a root sign-in at its account
              email, so the member account can be administered from this console.
            </Box>
            {passwordResult ? (
              <SpaceBetween size="s">
                <Alert type="success" header="Root password set">
                  {passwordResult.created
                    ? 'The member account now has a console root sign-in.'
                    : 'The existing root password was replaced.'}
                </Alert>
                {passwordResult.password && (
                  <Box>
                    <Box variant="awsui-key-label">Password (shown once)</Box>
                    <Box className="org-password">{passwordResult.password}</Box>
                  </Box>
                )}
                <Box variant="awsui-key-label">Sign-in address</Box>
                <Box>{passwordResult.email || '—'}</Box>
                <Box color="text-body-secondary" fontSize="body-s">
                  It signs in on the root user screen with that email and the password above.
                </Box>
              </SpaceBetween>
            ) : (
              <SpaceBetween size="m">
                <Checkbox
                  checked={passwordGenerate}
                  onChange={({ detail }) => setPasswordGenerate(detail.checked)}
                >
                  Generate a password automatically
                </Checkbox>
                {!passwordGenerate && (
                  <FormField label="New password" description="At least 8 characters.">
                    <Input
                      value={passwordDraft}
                      onChange={({ detail }) => setPasswordDraft(detail.value)}
                      ariaLabel="New password"
                      type="password"
                    />
                  </FormField>
                )}
                <Checkbox
                  checked={passwordResetRequired}
                  onChange={({ detail }) => setPasswordResetRequired(detail.checked)}
                >
                  Require a password reset at first sign-in
                </Checkbox>
              </SpaceBetween>
            )}
          </SpaceBetween>
        </Modal>
      )}

      {modal === 'close' && (
        <Modal
          visible
          onDismiss={() => setModal('')}
          header={
            selectedAccounts.length === 1
              ? `Close account '${selectedAccounts[0].name}'?`
              : `Close ${selectedAccounts.length} accounts?`
          }
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setModal('')}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!closeReady}
                  onClick={closeAccounts}
                >
                  {selectedAccounts.length === 1 ? 'Close account' : 'Close accounts'}
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Alert type="warning" header="Closing is Emuplane's own action">
              Closing deletes everything Emuplane holds about each account: for a member account
              the emulator&apos;s CloseAccount marks it SUSPENDED, its Emuplane records and
              bucket-name claims go, and the console removes it from this organization; the
              management account is this account, so closing it deletes the account you are
              signed in to. The emulator implements no RemoveAccountFromOrganization or
              DeleteOrganization, so its own records stay in the emulator, unreachable from the
              organization once this console removes them. Nothing here is recoverable.
            </Alert>
            <Box>
              <b>{selectedAccounts.map((node) => node.name).join(', ')}</b>
            </Box>
            {closesSelf && (
              <FormField
                label="Type the management account's name to confirm closing this account"
                description={selfName}
              >
                <Input
                  value={closeDraft}
                  onChange={({ detail }) => setCloseDraft(detail.value)}
                  ariaLabel="Type the management account's name to confirm closing this account"
                />
              </FormField>
            )}
            <Checkbox
              checked={closeUnderstood}
              onChange={({ detail }) => setCloseUnderstood(detail.checked)}
            >
              I understand these accounts are closed, removed from the organization and deleted.
            </Checkbox>
          </SpaceBetween>
        </Modal>
      )}
    </Shell>
  )
}

export function OrganizationsAddAccount() {
  const { meta, account, region } = useSession()
  const navigate = useNavigate()
  const organization = organizationOf(meta)
  const [method, setMethod] = useState('create')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [roleName, setRoleName] = useState(DEFAULT_ROLE)
  const [tags, setTags] = useState(emptyTagRows())
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)

  const nameProblem = touched && !name.trim() ? 'Enter an AWS account name.' : undefined
  const emailProblem =
    touched && !EMAIL_PATTERN.test(email.trim()) ? 'Enter a valid email address.' : undefined

  const create = async () => {
    setTouched(true)
    if (!name.trim() || !EMAIL_PATTERN.test(email.trim())) return
    setBusy(true)
    setError('')
    const params = {
      AccountName: name.trim(),
      Email: email.trim(),
      RoleName: roleName.trim() || DEFAULT_ROLE,
    }
    if (filledTagRows(tags).length) params.Tags = tagRowsToText(tags)
    const answer = await orgCall(account, region, 'create-account', params)
    if (!answer.ok) {
      setError(orgReply(answer, 'create the AWS account') || '')
      setBusy(false)
      return
    }
    const created = orgPayload(answer).CreateAccountStatus || {}
    let final = created
    if (created.Id) {
      const readBack = await orgCall(account, region, 'describe-create-account-status', {
        CreateAccountRequestId: created.Id,
      })
      if (readBack.ok) final = orgPayload(readBack).CreateAccountStatus || created
    }
    setStatus(final)
    setBusy(false)
  }

  if (meta && !organization) return <Redirect to="/organizations/home" />

  return (
    <Shell
      activeHref="/organizations/accounts"
      breadcrumbs={organizationsBreadcrumbs(
        { text: 'AWS accounts', href: '/organizations/accounts' },
        { text: 'Add an AWS account', href: '/organizations/accounts/add' },
      )}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="You can add an AWS account to your organization either by creating an account or by inviting an existing AWS account to join your organization."
          >
            Add an AWS account
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && <Alert type="error">{error}</Alert>}
          {status && (
            <Alert
              type={status.State === 'SUCCEEDED' ? 'success' : 'info'}
              header={`Account creation request ${status.Id}`}
              dismissible
              onDismiss={() => setStatus(null)}
            >
              {status.State === 'SUCCEEDED'
                ? `Created account '${status.AccountName}' (#${status.AccountId}). It appears in the root of the organization.`
                : `${status.State}: ${status.FailureReason || 'the emulator reports the request as in progress.'}`}
            </Alert>
          )}

          <FormField label="How to add the account">
            <RadioGroup
              value={method}
              onChange={({ detail }) => setMethod(detail.value)}
              items={[
                {
                  value: 'create',
                  label: 'Create an AWS account',
                  description: 'Create an AWS account that is added to your organization.',
                },
                {
                  value: 'invite',
                  label: 'Invite an existing AWS account',
                  description: 'Not available in this emulator yet.',
                  disabled: true,
                },
              ]}
            />
          </FormField>

          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => navigate('/organizations/accounts')}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={create}>
                  Create AWS account
                </Button>
              </SpaceBetween>
            }
          >
            <SpaceBetween size="l">
              <Container header={<Header variant="h2">Create an AWS account</Header>}>
                <SpaceBetween size="m">
                  <FormField label="AWS account name" errorText={nameProblem}>
                    <Input
                      value={name}
                      onChange={({ detail }) => setName(detail.value)}
                      ariaLabel="AWS account name"
                    />
                  </FormField>
                  <FormField
                    label="Email address of the account's owner"
                    errorText={emailProblem}
                  >
                    <Input
                      type="email"
                      value={email}
                      onChange={({ detail }) => setEmail(detail.value)}
                      ariaLabel="Email address of the account's owner"
                    />
                  </FormField>
                  <FormField
                    label="IAM role name"
                    description="The management account can use this IAM role to access resources in the member account."
                  >
                    <Input
                      value={roleName}
                      onChange={({ detail }) => setRoleName(detail.value)}
                      ariaLabel="IAM role name"
                    />
                  </FormField>
                </SpaceBetween>
              </Container>
              <Container
                header={
                  <Header
                    variant="h2"
                    description="Tags are key-value pairs that you can add to AWS resources to help identify, organize, and secure your AWS resources."
                  >
                    Tags
                  </Header>
                }
              >
                <KeyValueEditor items={tags} onChange={setTags} noun="Tag" />
              </Container>
              <Box color="text-body-secondary" fontSize="body-s">
                New accounts are created in the root. Move them to an OU from the AWS accounts
                page.
              </Box>
            </SpaceBetween>
          </Form>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
