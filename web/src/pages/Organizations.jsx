// AWS Organizations: the landing page and Create an organization for an account with none,
// the combined "This AWS account" page (the Account menu entry opens the same page), the
// Invitations surface, and the organization settings.
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check, ChevronDown } from 'lucide-react'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import ExpandableSection from '@cloudscape-design/components/expandable-section'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Modal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Toggle from '@cloudscape-design/components/toggle'
import { api } from '../api'
import ArnValue from '../components/ArnValue'
import ConsoleTable from '../components/ConsoleTable'
import CopyValue from '../components/CopyValue'
import Redirect from '../components/Redirect'
import { useSession } from '../context'
import { Shell } from '../components/Shell'
import { COLOR_OPTIONS, DEFAULT_ACCOUNT_COLOR, colorName } from '../accountColor'
import { regionName } from '../regionNames'
import {
  featureSetLabel,
  orgCall,
  orgPayload,
  orgReply,
  organizationsBreadcrumbs,
  policyTypeOf,
} from './organizationsShared'

const CONTACT_FIELDS = [
  ['full_name', 'Full name'],
  ['company', 'Company name'],
  ['address', 'Address'],
  ['city', 'City'],
  ['postal', 'Postal code'],
  ['country', 'Country code'],
  ['phone', 'Phone number'],
  ['website', 'Website URL'],
]

const ALTERNATE_COLUMNS = [
  ['billing', 'Billing contact'],
  ['operations', 'Operations contact'],
  ['security', 'Security contact'],
]

const ALTERNATE_FORM = [
  ['full_name', 'Full name'],
  ['title', 'Title'],
  ['email', 'Email address'],
  ['phone', 'Phone number'],
]

const blankAlternate = () => ({ full_name: '', title: '', email: '', phone: '' })

// The organization this account manages, as Emuplane records it; an account starts with none.
export const organizationOf = (meta) => meta?.me?.organization || null

const LANDING_STEPS = [
  ['Add accounts', 'Create new accounts or invite existing accounts to your organization.'],
  ['Group accounts', 'Group accounts into organizational units (OUs) by use-case or function.'],
  [
    'Apply policies',
    'Apply policies to accounts or OUs, such as service control policies (SCPs), tag policies and backup policies.',
  ],
  [
    'Enable AWS services',
    'Enable multi-account experiences through AWS services integrated with Organizations.',
  ],
]

function ColorChoice({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const current = COLOR_OPTIONS.find((option) => option.value === value) || COLOR_OPTIONS[0]
  return (
    <div className="colour-choice">
      <button
        type="button"
        className="colour-choice__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {current.value ? <ColorDot color={current.value} size={14} /> : null}
        <span>{current.label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <ul className="colour-choice__list" role="listbox" aria-label="Account color">
          {COLOR_OPTIONS.map((option) => (
            <li
              key={option.label}
              role="option"
              aria-selected={option.value === value}
              tabIndex={0}
              onClick={() => {
                onChange(option.value)
                setOpen(false)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                onChange(option.value)
                setOpen(false)
              }}
            >
              {option.value ? (
                <ColorDot color={option.value} size={14} />
              ) : (
                <span className="colour-choice__none" aria-hidden="true" />
              )}
              <span>{option.label}</span>
              {option.value === value && <Check size={14} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ColorDot({ color, size = 16 }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        backgroundColor: color || DEFAULT_ACCOUNT_COLOR,
        border: '1px solid rgba(0,0,0,0.2)',
        verticalAlign: 'middle',
      }}
    />
  )
}

// The AWS Organizations landing page, what an account without an organization opens on.
export function OrganizationsHome() {
  const { meta } = useSession()
  const navigate = useNavigate()
  if (organizationOf(meta)) return <Redirect to="/organizations/accounts" />
  return (
    <Shell
      activeHref="/organizations/home"
      breadcrumbs={organizationsBreadcrumbs({
        text: 'AWS Organizations',
        href: '/organizations/home',
      })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Centrally manage your multi-account environment as you scale your AWS resources."
          >
            AWS Organizations
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Container>
            <div className="org-hero">
              <div className="org-hero__text">
                <Box variant="awsui-key-label">Management &amp; Governance</Box>
                <Box variant="h2">
                  Centrally manage your multi-account environment as you scale your AWS resources
                </Box>
                <Box>
                  AWS Organizations enables central governance and management of your AWS resources
                  across multiple accounts as you scale your workloads on AWS. You can organize
                  accounts by business needs and apply security and budget controls while
                  simplifying billing.
                </Box>
              </div>
              <div className="org-hero__box">
                <SpaceBetween size="s">
                  <Box>Create an organization to manage multiple AWS accounts.</Box>
                  <Button variant="primary" onClick={() => navigate('/organizations/create')}>
                    Create an organization
                  </Button>
                  <Box color="text-body-secondary" fontSize="body-s">
                    This creates an organization with all features enabled.
                  </Box>
                </SpaceBetween>
              </div>
            </div>
          </Container>
          <Container header={<Header variant="h2">About</Header>}>
            <Box>
              An account starts with no organization. Creating one here makes this account its
              management account: the emulator initialises a single-master-account organization on
              its first Organizations call, and the console records that organization on this
              account. Accounts and organizational units are then records of that organization.
            </Box>
          </Container>
          <Container header={<Header variant="h2">How it works</Header>}>
            <div className="org-how">
              {LANDING_STEPS.map(([title, text]) => (
                <div key={title} className="org-how__tile">
                  <Box variant="h3">{title}</Box>
                  <Box color="text-body-secondary" fontSize="body-s">
                    {text}
                  </Box>
                </div>
              ))}
            </div>
          </Container>
          <Container header={<Header variant="h2">Pricing</Header>}>
            <Box>There is no cost to use AWS Organizations.</Box>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

// The confirmation AWS asks for before the organization exists.
export function OrganizationsCreate() {
  const { meta, refresh } = useSession()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (organizationOf(meta)) return <Redirect to="/organizations/accounts" />

  const create = async () => {
    setBusy(true)
    setError('')
    try {
      await api.createOrganization()
      await refresh()
      navigate('/organizations/accounts')
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/organizations/home"
      breadcrumbs={organizationsBreadcrumbs(
        { text: 'AWS Organizations', href: '/organizations/home' },
        { text: 'Creating an organization', href: '/organizations/create' },
      )}
    >
      <ContentLayout header={<Header variant="h1">Creating an organization</Header>}>
        <SpaceBetween size="l">
          {error && <Alert type="error">{error}</Alert>}
          <Container header={<Header variant="h2">Consideration for the management account</Header>}>
            <SpaceBetween size="s">
              <ul className="org-considerations">
                <li>This account will become the management account of your organization</li>
                <li>We recommend to use an account with no resources or workloads</li>
                <li>The management account can&apos;t be changed after creating an organization</li>
              </ul>
              <Box>
                This organization is being created with recommended security defaults for account
                management. You can modify these settings at a later time.
              </Box>
              <Box color="text-body-secondary" fontSize="body-s">
                The emulator initialises its single organization on the first Organizations call,
                so creating it here records that organization on this account.
              </Box>
            </SpaceBetween>
          </Container>
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={() => navigate('/organizations/home')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={create}>
                Create an organization
              </Button>
            </SpaceBetween>
          </Box>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

// The account page AWS Organizations keeps as "This AWS account", and the Account menu entry
// opens here: the account, its organization, display settings, contacts and regions.
export function OrganizationsAccount() {
  const { meta, me, account, refresh } = useSession()
  const location = useLocation()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [record, setRecord] = useState(null)
  const [org, setOrg] = useState(null)
  const [orgError, setOrgError] = useState('')
  const [selectedRegions, setSelectedRegions] = useState([])
  const [settings, setSettings] = useState(null)
  const [savingSignup, setSavingSignup] = useState(false)
  const [saving, setSaving] = useState(false)

  const [editName, setEditName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [rootEmail, setRootEmail] = useState('')
  const [emailDraft, setEmailDraft] = useState('')
  const [editEmail, setEditEmail] = useState(false)
  const [colorDraft, setColorDraft] = useState(DEFAULT_ACCOUNT_COLOR)
  const [editColor, setEditColor] = useState(false)
  const [editContact, setEditContact] = useState(false)
  const [contactDraft, setContactDraft] = useState({})
  const [closing, setClosing] = useState(false)
  const [closeDraft, setCloseDraft] = useState('')
  const [alternate, setAlternate] = useState(null)

  const onAccountRoute = location.pathname === '/Account'
  const organization = organizationOf(meta)
  const organizationId = organization?.id || ''
  const orgRegion = (meta?.regions || [])[0] || 'us-east-1'

  const load = () => {
    api
      .account()
      .then((payload) => {
        setRecord(payload)
        setNameDraft(payload.name || '')
        setContactDraft(payload.contact || {})
        setColorDraft(payload.color || DEFAULT_ACCOUNT_COLOR)
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => {
    if (!account) return
    load()
  }, [account])

  // The root principal's sign-in address: the account's own email, editable here.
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

  // Only an account with an organization reads it: DescribeOrganization would create one.
  useEffect(() => {
    if (!account || !organizationId) {
      setOrg(null)
      setOrgError('')
      return
    }
    let cancelled = false
    const read = async () => {
      const answer = await orgCall(account, orgRegion, 'describe-organization')
      if (cancelled) return
      if (!answer.ok) {
        setOrgError(orgReply(answer, 'read the organization') || '')
        return
      }
      setOrgError('')
      setOrg(orgPayload(answer).Organization || null)
    }
    read()
    return () => {
      cancelled = true
    }
  }, [account, organizationId, orgRegion])

  useEffect(() => {
    if (!meta?.platform_admin) return
    let cancelled = false
    api
      .settings()
      .then((payload) => {
        if (!cancelled) setSettings(payload)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [meta?.platform_admin])

  const toggleSignup = async (enabled) => {
    setSavingSignup(true)
    setError('')
    try {
      const payload = await api.setSettings({ signup_enabled: enabled })
      setSettings(payload)
      refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingSignup(false)
    }
  }

  const enabledRegions = meta?.regions || []

  const saveName = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = await api.updateAccount({ name: nameDraft })
      setRecord(payload)
      setNameDraft(payload.name || '')
      setEditName(false)
      setNotice('Account name saved.')
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const saveEmail = async () => {
    setSaving(true)
    setError('')
    try {
      const result = await api.setUserEmail('root', emailDraft.trim(), account)
      setRootEmail(result.email || '')
      setEmailDraft(result.email || '')
      setEditEmail(false)
      setNotice('Root user email saved.')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const saveColor = async (color) => {
    setSaving(true)
    setError('')
    try {
      const payload = await api.updateAccount({ color })
      setRecord(payload)
      setColorDraft(payload.color || DEFAULT_ACCOUNT_COLOR)
      setNotice('Colour saved.')
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const saveContact = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = await api.updateAccount({ contact: contactDraft })
      setRecord(payload)
      setContactDraft(payload.contact || {})
      setEditContact(false)
      setNotice('Contact information saved.')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const saveAlternate = async (topic, value) => {
    setSaving(true)
    setError('')
    try {
      const payload = await api.updateAccount({ alternate_contacts: { [topic]: value } })
      setRecord(payload)
      setAlternate(null)
      setNotice(`${topic[0].toUpperCase()}${topic.slice(1)} contact saved.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Closing nukes the account: Emuplane deletes it and everything it holds, then the session is gone.
  const closeAccount = async () => {
    setSaving(true)
    setError('')
    try {
      await api.closeAccount(closeDraft)
      setClosing(false)
      navigate('/login')
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const autoRegions = meta?.auto_regions || []
  const regionRows = (meta?.all_regions || []).map((name) => ({
    name,
    enabled: enabledRegions.includes(name),
    automatic: autoRegions.includes(name),
    locked: name === 'us-east-1',
  }))
  const optionalRegions = regionRows.filter((row) => !row.locked)
  const defaultRegions = regionRows.filter((row) => row.locked)

  const changeRegions = async (enabled) => {
    const targets = selectedRegions.filter((row) => row.enabled !== enabled && !row.locked)
    if (!targets.length) return
    setError('')
    setSaving(true)
    try {
      for (const row of targets) await api.setRegion(account, row.name, enabled)
      await refresh()
      setSelectedRegions([])
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const suspended = record?.status === 'suspended'
  const accountHref = onAccountRoute ? '/Account' : '/organizations/account'
  const breadcrumbs = onAccountRoute
    ? [{ text: 'Account', href: '/Account' }]
    : organizationsBreadcrumbs({ text: 'This AWS account', href: '/organizations/account' })

  return (
    <Shell activeHref={accountHref} breadcrumbs={breadcrumbs}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            actions={
              record?.can_close && !suspended ? (
                <Button variant="primary" onClick={() => setClosing(true)}>
                  Close account
                </Button>
              ) : undefined
            }
          >
            {record ? `${record.name} (#${record.account_id})` : 'Account'}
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
          {suspended && (
            <Alert type="warning" header="This account is suspended">
              Its resources are disabled now. A platform administrator can re-enable it, or it is
              deleted after {record?.delete_after || 'the grace period'}.
            </Alert>
          )}

          <Container
            header={
              <Header
                variant="h2"
                actions={
                  record?.can_edit && !suspended ? (
                    <ButtonDropdown
                      items={[
                        { id: 'update-name', text: 'Update account name' },
                        ...((me?.role || 'root') === 'root'
                          ? [{ id: 'update-email', text: 'Update root user email' }]
                          : []),
                      ]}
                      onItemClick={({ detail }) => {
                        if (detail.id === 'update-name') {
                          setNameDraft(record?.name || '')
                          setEditName(true)
                        }
                        if (detail.id === 'update-email') {
                          setEmailDraft(rootEmail)
                          setEditEmail(true)
                        }
                      }}
                    >
                      Actions
                    </ButtonDropdown>
                  ) : undefined
                }
              >
                Account details
              </Header>
            }
          >
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Name</Box>
                <Box>{record?.name || '—'}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">ARN</Box>
                <ArnValue
                  value={
                    record?.account_id
                      ? `arn:aws:account::${record.account_id}:account`
                      : ''
                  }
                  label="account ARN"
                />
              </div>
              <div>
                <Box variant="awsui-key-label">ID</Box>
                <CopyValue value={record?.account_id || account || ''} label="account ID" />
              </div>
              <div>
                <Box variant="awsui-key-label">Root user email</Box>
                <Box>{rootEmail || '—'}</Box>
              </div>
            </ColumnLayout>
          </Container>

          {organization ? (
            <Container
              header={
                <Header
                  variant="h2"
                  description="The organization this account is the management account of."
                  actions={
                    <Button onClick={() => navigate('/organizations/accounts')}>
                      View organization
                    </Button>
                  }
                >
                  Organization
                </Header>
              }
            >
              {orgError && <Alert type="error">{orgError}</Alert>}
              {org ? (
                <ColumnLayout columns={3} variant="text-grid">
                  <div>
                    <Box variant="awsui-key-label">Organization ID</Box>
                    <CopyValue value={org.Id} label="organization ID" />
                  </div>
                  <div>
                    <Box variant="awsui-key-label">Organization ARN</Box>
                    <ArnValue value={org.Arn} label="organization ARN" />
                  </div>
                  <div>
                    <Box variant="awsui-key-label">Feature set</Box>
                    <Box>{featureSetLabel(org.FeatureSet)}</Box>
                  </div>
                  <div>
                    <Box variant="awsui-key-label">Management account ID</Box>
                    <CopyValue value={org.MasterAccountId} label="management account ID" />
                  </div>
                  <div>
                    <Box variant="awsui-key-label">Management account email</Box>
                    <Box>{organization?.email || rootEmail || '—'}</Box>
                  </div>
                </ColumnLayout>
              ) : (
                <Box color="text-body-secondary">{orgError ? '—' : 'Loading…'}</Box>
              )}
            </Container>
          ) : (
            <Container
              header={
                <Header
                  variant="h2"
                  actions={
                    record?.can_edit && !suspended ? (
                      <Button variant="primary" onClick={() => navigate('/organizations/create')}>
                        Create an Organization
                      </Button>
                    ) : undefined
                  }
                >
                  Organization
                </Header>
              }
            >
              <Box>
                This account is not part of an organization. Create an organization to set up
                multiple accounts and follow AWS best practices.
              </Box>
            </Container>
          )}

          <Container
            header={
              <Header
                variant="h2"
                actions={
                  record?.can_edit && !editColor ? (
                    <Button
                      ariaLabel="Edit account display settings"
                      onClick={() => {
                        setColorDraft(record?.color ?? DEFAULT_ACCOUNT_COLOR)
                        setEditColor(true)
                      }}
                    >
                      Edit
                    </Button>
                  ) : undefined
                }
              >
                Account display settings
              </Header>
            }
          >
            {editColor ? (
              <SpaceBetween size="m">
                <FormField
                  label="Account color - optional"
                  description="Set a color for your account."
                >
                  <ColorChoice value={colorDraft} onChange={setColorDraft} />
                </FormField>
                <Box float="right">
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      onClick={() => {
                        setColorDraft(record?.color ?? DEFAULT_ACCOUNT_COLOR)
                        setEditColor(false)
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      loading={saving}
                      disabled={colorDraft === (record?.color ?? DEFAULT_ACCOUNT_COLOR)}
                      onClick={async () => {
                        await saveColor(colorDraft)
                        setEditColor(false)
                      }}
                    >
                      Update
                    </Button>
                  </SpaceBetween>
                </Box>
              </SpaceBetween>
            ) : (
              <SpaceBetween direction="horizontal" size="xs">
                {record?.color ? <ColorDot color={record.color} /> : null}
                <Box>{colorName(record?.color)}</Box>
              </SpaceBetween>
            )}
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                description="Updating the contact information here does not change an invoice: Emuplane stores this block with the account, and the emulator's own contact block stays read-only."
                actions={
                  record?.can_edit && !editContact ? (
                    <Button onClick={() => setEditContact(true)}>Edit</Button>
                  ) : undefined
                }
              >
                Primary contact
              </Header>
            }
          >
            <ColumnLayout columns={3} variant="text-grid">
              {CONTACT_FIELDS.map(([key, label]) => (
                <div key={key}>
                  <Box variant="awsui-key-label">{label}</Box>
                  <Box>{record?.contact?.[key] || '—'}</Box>
                </div>
              ))}
            </ColumnLayout>
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                description="Alternate contacts for billing, operations and security communications. Emuplane stores them with the account; no mail is sent to them."
              >
                Alternate contacts
              </Header>
            }
          >
            <ColumnLayout columns={3} variant="text-grid">
              {ALTERNATE_COLUMNS.map(([topic, label]) => {
                const contact = record?.alternate_contacts?.[topic]
                return (
                  <div key={topic}>
                    <Box variant="h3">{label}</Box>
                    {contact ? (
                      <SpaceBetween size="xs">
                        {ALTERNATE_FORM.map(([key, name]) => (
                          <div key={key}>
                            <Box variant="awsui-key-label">{name}</Box>
                            <Box>{contact[key] || '—'}</Box>
                          </div>
                        ))}
                        {record?.can_edit && (
                          <SpaceBetween direction="horizontal" size="xs">
                            <Button
                              onClick={() =>
                                setAlternate({
                                  topic,
                                  draft: { ...blankAlternate(), ...contact },
                                })
                              }
                            >
                              Edit
                            </Button>
                            <Button loading={saving} onClick={() => saveAlternate(topic, {})}>
                              Delete
                            </Button>
                          </SpaceBetween>
                        )}
                      </SpaceBetween>
                    ) : (
                      <SpaceBetween size="xs">
                        <Box>None</Box>
                        {record?.can_edit && (
                          <Button onClick={() => setAlternate({ topic, draft: blankAlternate() })}>
                            Add
                          </Button>
                        )}
                      </SpaceBetween>
                    )}
                  </div>
                )
              })}
            </ColumnLayout>
          </Container>

          <ExpandableSection
            variant="container"
            headerText={`Regions (${optionalRegions.length})`}
            headerDescription="Enable the Regions where you would like to operate."
            headerActions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  loading={saving}
                  disabled={!selectedRegions.some((row) => !row.enabled && !row.locked)}
                  onClick={() => changeRegions(true)}
                >
                  Enable
                </Button>
                <Button
                  loading={saving}
                  disabled={!selectedRegions.some((row) => row.enabled && !row.locked)}
                  onClick={() => changeRegions(false)}
                >
                  Disable
                </Button>
              </SpaceBetween>
            }
            defaultExpanded={false}
          >
            <SpaceBetween size="l">
              <ConsoleTable
                tableId="account-regions"
                items={optionalRegions}
                trackBy="name"
                itemNoun="regions"
                preferencesTitle="Region preferences"
                selectionType="multi"
                selectedItems={selectedRegions}
                onSelectionChange={({ detail }) => setSelectedRegions(detail.selectedItems)}
                columnDefinitions={[
                  {
                    id: 'name',
                    header: 'Region',
                    alwaysVisible: true,
                    cell: (item) => (
                      <span>
                        {regionName(item.name)} - <span className="mono">{item.name}</span>
                      </span>
                    ),
                    sortingField: 'name',
                  },
                  {
                    id: 'status',
                    header: 'Status',
                    sortingValue: (item) => Number(Boolean(item.enabled)),
                    cell: (item) => (
                      <SpaceBetween direction="horizontal" size="xs">
                        <StatusIndicator type={item.enabled ? 'success' : 'stopped'}>
                          {item.enabled ? 'Enabled' : 'Disabled'}
                        </StatusIndicator>
                        {item.automatic && (
                          <Box color="text-body-secondary" fontSize="body-s">
                            enabled on first use
                          </Box>
                        )}
                      </SpaceBetween>
                    ),
                    width: 240,
                  },
                ]}
              />
              <ExpandableSection
                headerText={`Default Regions (${defaultRegions.length})`}
                headerDescription="The below Regions are enabled by default and cannot be disabled."
                defaultExpanded={false}
              >
                <ConsoleTable
                  tableId="account-default-regions"
                  items={defaultRegions}
                  trackBy="name"
                  itemNoun="regions"
                  preferencesTitle="Default region preferences"
                  columnDefinitions={[
                    {
                      id: 'name',
                      header: 'Region',
                      alwaysVisible: true,
                      cell: (item) => (
                        <span>
                          {regionName(item.name)} - <span className="mono">{item.name}</span>
                        </span>
                      ),
                      sortingField: 'name',
                    },
                    {
                      id: 'status',
                      header: 'Status',
                      cell: () => <StatusIndicator type="success">Enabled</StatusIndicator>,
                      width: 160,
                    },
                  ]}
                />
              </ExpandableSection>
            </SpaceBetween>
          </ExpandableSection>

          <Container header={<Header variant="h2">Other settings</Header>}>
            <SpaceBetween size="l">
              <div>
                <Box variant="h3">Session</Box>
                <ColumnLayout columns={3} variant="text-grid">
                  <div>
                    <Box variant="awsui-key-label">Signed in as</Box>
                    <Box>{me?.user || '—'}</Box>
                  </div>
                  <div>
                    <Box variant="awsui-key-label">Account</Box>
                    <CopyValue value={account || ''} label="account ID" />
                  </div>
                  <div>
                    <Box variant="awsui-key-label">Role</Box>
                    <Box>{me?.role || '—'}</Box>
                  </div>
                </ColumnLayout>
              </div>
              {meta?.platform_admin && (
                <div>
                  <Box variant="h3">Sign-up</Box>
                  <SpaceBetween size="xs">
                    <Box color="text-body-secondary">
                      Global admins can turn self-service sign-up on or off. The first account
                      created always becomes a global admin.
                    </Box>
                    <Toggle
                      checked={Boolean(settings?.signup_enabled)}
                      disabled={savingSignup || settings === null}
                      onChange={({ detail }) => toggleSignup(detail.checked)}
                    >
                      {settings?.signup_enabled ? 'Enabled' : 'Disabled'}
                    </Toggle>
                  </SpaceBetween>
                </div>
              )}
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </ContentLayout>

      {alternate && (
        <Modal
          visible
          onDismiss={() => setAlternate(null)}
          header={
            (ALTERNATE_COLUMNS.find(([topic]) => topic === alternate.topic) || [])[1] ||
            'Contact'
          }
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setAlternate(null)}>Cancel</Button>
                <Button
                  variant="primary"
                  loading={saving}
                  onClick={() => saveAlternate(alternate.topic, alternate.draft)}
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Form>
            <SpaceBetween size="s">
              {ALTERNATE_FORM.map(([key, label]) => (
                <FormField key={key} label={label}>
                  <Input
                    value={alternate.draft[key] || ''}
                    ariaLabel={label}
                    onChange={({ detail }) =>
                      setAlternate({
                        ...alternate,
                        draft: { ...alternate.draft, [key]: detail.value },
                      })
                    }
                  />
                </FormField>
              ))}
            </SpaceBetween>
          </Form>
        </Modal>
      )}

      {editContact && (
        <Modal
          visible
          onDismiss={() => {
            setContactDraft(record?.contact || {})
            setEditContact(false)
          }}
          header="Edit primary contact"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  onClick={() => {
                    setContactDraft(record?.contact || {})
                    setEditContact(false)
                  }}
                >
                  Cancel
                </Button>
                <Button variant="primary" loading={saving} onClick={saveContact}>
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Form>
            <SpaceBetween size="m">
              {CONTACT_FIELDS.map(([key, label]) => (
                <FormField key={key} label={label}>
                  <Input
                    value={contactDraft?.[key] || ''}
                    onChange={({ detail }) =>
                      setContactDraft((current) => ({ ...current, [key]: detail.value }))
                    }
                  />
                </FormField>
              ))}
            </SpaceBetween>
          </Form>
        </Modal>
      )}

      {editName && (
        <Modal
          visible
          onDismiss={() => setEditName(false)}
          header="Update account name"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  onClick={() => {
                    setNameDraft(record?.name || '')
                    setEditName(false)
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={saving}
                  disabled={!nameDraft.trim()}
                  onClick={saveName}
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Form>
            <FormField
              label="Account name"
              description="Emuplane owns the name; it is not taken from the sign-up details."
            >
              <Input
                value={nameDraft}
                onChange={({ detail }) => setNameDraft(detail.value)}
                ariaLabel="Account name"
              />
            </FormField>
          </Form>
        </Modal>
      )}

      {editEmail && (
        <Modal
          visible
          onDismiss={() => setEditEmail(false)}
          header="Update root user email"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setEditEmail(false)}>Cancel</Button>
                <Button variant="primary" loading={saving} onClick={saveEmail}>
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Form>
            <FormField
              label="Root user email"
              description="The root user signs in and receives password mail at this address."
            >
              <Input
                type="email"
                value={emailDraft}
                onChange={({ detail }) => setEmailDraft(detail.value)}
                placeholder="root@example.com"
                ariaLabel="Root user email"
              />
            </FormField>
          </Form>
        </Modal>
      )}

      {closing && (
        <Modal
          visible
          onDismiss={() => {
            setClosing(false)
            setCloseDraft('')
          }}
          header="Close account?"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  onClick={() => {
                    setClosing(false)
                    setCloseDraft('')
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={saving}
                  disabled={!closeDraft.trim()}
                  onClick={closeAccount}
                >
                  Close account
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Alert type="warning" header="This deletes the account now">
              Closing nukes the account: every user, access key, session and bucket-name claim
              Emuplane holds for it goes immediately, and nothing can be recovered. Closing is
              Emuplane&apos;s own action, not an AWS account-closure workflow.
            </Alert>
            <FormField
              label="Type the account name to confirm"
              description={record?.name || record?.alias || ''}
            >
              <Input
                value={closeDraft}
                onChange={({ detail }) => setCloseDraft(detail.value)}
                placeholder={record?.name || record?.alias || ''}
                ariaLabel="Type the account name to confirm"
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
    </Shell>
  )
}

// The emulator has no handshake operations, so the page shows AWS's own empty state and the
// note naming what it cannot call. It is in the menu for an account with no organization.
export function OrganizationsInvitations() {
  return (
    <Shell
      activeHref="/organizations/invitations"
      breadcrumbs={organizationsBreadcrumbs({
        text: 'Invitations',
        href: '/organizations/invitations',
      })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Invitations for this account to join an organization."
          >
            Invitations
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Alert type="info" header="Not available in this emulator">
            The emulator implements none of ListHandshakesForAccount,
            ListHandshakesForOrganization, AcceptHandshake or DeclineHandshake, so invitations
            cannot be listed or answered.
          </Alert>
          <Container>
            <Box>There are no invitations for this account to join an organization.</Box>
          </Container>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function OrganizationsSettings() {
  const { meta, account, refresh } = useSession()
  const navigate = useNavigate()
  const [root, setRoot] = useState(null)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  const organization = organizationOf(meta)
  const organizationId = organization?.id || ''
  const orgRegion = (meta?.regions || [])[0] || 'us-east-1'

  useEffect(() => {
    if (!account || !organizationId) return
    let cancelled = false
    const read = async () => {
      const roots = await orgCall(account, orgRegion, 'list-roots')
      if (!cancelled && roots.ok) setRoot(orgPayload(roots).Roots?.[0] || null)
    }
    read()
    return () => {
      cancelled = true
    }
  }, [account, organizationId, orgRegion])

  if (meta && !organization) return <Redirect to="/organizations/home" />

  const enabledTypes = (root?.PolicyTypes || [])
    .filter((entry) => entry.Status === 'ENABLED')
    .map((entry) => policyTypeOf(entry.Type).label)

  const deleteOrganization = async () => {
    setBusy(true)
    setError('')
    try {
      await api.leaveOrganization(confirm.trim())
      await refresh()
      setDeleting(false)
      navigate('/organizations/home')
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/organizations/settings"
      breadcrumbs={organizationsBreadcrumbs({ text: 'Settings', href: '/organizations/settings' })}
    >
      <ContentLayout header={<Header variant="h1">Settings</Header>}>
        <SpaceBetween size="l">
          {error && <Alert type="error">{error}</Alert>}
          <Container header={<Header variant="h2">Organization details</Header>}>
            {organization ? (
              <ColumnLayout columns={3} variant="text-grid">
                <div>
                  <Box variant="awsui-key-label">Organization ID</Box>
                  <CopyValue value={organization.id} label="organization ID" />
                </div>
                <div>
                  <Box variant="awsui-key-label">Organization ARN</Box>
                  <ArnValue value={organization.arn} label="organization ARN" />
                </div>
                <div>
                  <Box variant="awsui-key-label">Feature set</Box>
                  <Box>All features</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Management account ID</Box>
                  <CopyValue value={account || ''} label="management account ID" />
                </div>
                <div>
                  <Box variant="awsui-key-label">Root ID</Box>
                  <CopyValue value={root?.Id || ''} label="root ID" />
                </div>
                <div>
                  <Box variant="awsui-key-label">Enabled policy types</Box>
                  <Box>{enabledTypes.length ? enabledTypes.join(', ') : '—'}</Box>
                </div>
              </ColumnLayout>
            ) : (
              <Box color="text-body-secondary">Loading…</Box>
            )}
          </Container>
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <Button disabled={!organization} onClick={() => setDeleting(true)}>
                    Delete organization
                  </Button>
                }
              >
                Delete organization
              </Header>
            }
          >
            <SpaceBetween size="s">
              <Box>
                Deleting the organization removes it and all its policies. The management account
                becomes a standalone account.
              </Box>
              <Box color="text-body-secondary" fontSize="body-s">
                Emuplane deletes the organization&apos;s record for this account. The emulator
                implements no DeleteOrganization, so what it holds under the old organization stays
                in the emulator, unreachable once this account creates a new one.
              </Box>
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </ContentLayout>

      {deleting && organization && (
        <Modal
          visible
          onDismiss={() => {
            setDeleting(false)
            setConfirm('')
          }}
          header="Delete organization"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  onClick={() => {
                    setDeleting(false)
                    setConfirm('')
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={confirm.trim() !== organization.id}
                  onClick={deleteOrganization}
                >
                  Delete organization
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box>Deleted organizations cannot be recovered.</Box>
            <FormField label={`To confirm, enter ${organization.id} in the field.`}>
              <Input
                value={confirm}
                onChange={({ detail }) => setConfirm(detail.value)}
                ariaLabel={`To confirm, enter ${organization.id} in the field.`}
              />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
    </Shell>
  )
}
