import { useEffect, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import ExpandableSection from '@cloudscape-design/components/expandable-section'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import Modal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Toggle from '@cloudscape-design/components/toggle'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import { useSession } from '../context'
import { Shell } from '../components/Shell'

import { COLOR_OPTIONS, DEFAULT_ACCOUNT_COLOR, colorName } from '../accountColor'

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


export default function Account() {
  const { meta, me, account, refresh, region } = useSession()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [record, setRecord] = useState(null)
  const [savingRegion, setSavingRegion] = useState('')
  const [settings, setSettings] = useState(null)
  const [savingSignup, setSavingSignup] = useState(false)
  const [saving, setSaving] = useState(false)

  const [editName, setEditName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [colorDraft, setColorDraft] = useState(DEFAULT_ACCOUNT_COLOR)
  const [editColor, setEditColor] = useState(false)
  const [editContact, setEditContact] = useState(false)
  const [contactDraft, setContactDraft] = useState({})
  const [closing, setClosing] = useState(false)
  const [closeDraft, setCloseDraft] = useState('')
  const [alternate, setAlternate] = useState(null)

  const homeRegion = region || (meta?.regions || [])[0] || 'us-east-1'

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

  const toggleRegion = async (name, enabled) => {
    setSavingRegion(name)
    setError('')
    try {
      await api.setRegion(account, name, enabled)
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingRegion('')
    }
  }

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

  const closeAccount = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = await api.closeAccount(closeDraft)
      setRecord(payload)
      setClosing(false)
      setCloseDraft('')
      setNotice(
        `Account closed. It will be deleted after ${payload.delete_after}.`,
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const regionRows = (meta?.all_regions || []).map((name) => ({
    name,
    enabled: enabledRegions.includes(name),
    automatic: (meta?.auto_regions || []).includes(name),
    locked: name === 'us-east-1',
  }))

  const suspended = record?.status === 'suspended'

  return (
    <Shell
      activeHref="/Account"
      breadcrumbs={[{ text: 'Account', href: '/Account' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="The account, its name, colour and contact details, this session, and the regions it can use."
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
            <Alert type="warning" header="This account is closed">
              Its resources are disabled now and the account is deleted after{' '}
              {record?.delete_after || 'the grace period'}. Sign-in is refused until a platform
              administrator reopens it.
            </Alert>
          )}

          <div className="account-grid">
            <SpaceBetween size="l">
              <Container
                header={
                  <Header
                    variant="h2"
                    description="Emuplane owns the name; it is not taken from the sign-up details."
                    actions={
                      record?.can_edit && !editName ? (
                        <Button onClick={() => setEditName(true)}>Edit</Button>
                      ) : undefined
                    }
                  >
                    Account details
                  </Header>
                }
              >
                <SpaceBetween size="m">
                  <ColumnLayout columns={2} variant="text-grid">
                    <div>
                      <Box variant="awsui-key-label">Name</Box>
                      {editName ? (
                        <SpaceBetween direction="horizontal" size="xs">
                          <Input
                            value={nameDraft}
                            onChange={({ detail }) => setNameDraft(detail.value)}
                            ariaLabel="Account name"
                          />
                          <Button
                            variant="primary"
                            loading={saving}
                            onClick={saveName}
                            disabled={!nameDraft.trim()}
                          >
                            Save
                          </Button>
                          <Button
                            onClick={() => {
                              setNameDraft(record?.name || '')
                              setEditName(false)
                            }}
                          >
                            Cancel
                          </Button>
                        </SpaceBetween>
                      ) : (
                        <Box>{record?.name || '—'}</Box>
                      )}
                    </div>
                    <div>
                      <Box variant="awsui-key-label">Account ID</Box>
                      <CopyToClipboard
                        variant="inline"
                        textToCopy={record?.account_id || account || ''}
                        copyButtonAriaLabel="Copy account ID"
                        copySuccessText="Account ID copied"
                        copyErrorText="Could not copy the account ID"
                        wrapText={false}
                      />
                    </div>
                    <div>
                      <Box variant="awsui-key-label">ARN</Box>
                      <CopyToClipboard
                        variant="inline"
                        textToCopy={
                          record?.account_id
                            ? `arn:aws:account::${record.account_id}:account`
                            : ''
                        }
                        copyButtonAriaLabel="Copy account ARN"
                        copySuccessText="Account ARN copied"
                        copyErrorText="Could not copy the account ARN"
                        wrapText={false}
                      />
                    </div>
                  </ColumnLayout>
                </SpaceBetween>
              </Container>
            <Container
              header={
                <Header
                  variant="h2"
                    description="The colour shown beside the account in the console."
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
            <Container header={<Header variant="h2">AWS Regions</Header>}>
              <ColumnLayout columns={2} variant="text-grid">
                <div>
                  <Box variant="awsui-key-label">Regions the emulator knows</Box>
                  <Box>{meta?.all_regions?.length ?? '—'}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">{homeRegion}</Box>
                  <Box>
                    {enabledRegions.includes(homeRegion) ? 'Enabled' : 'Disabled'}
                  </Box>
                </div>
              </ColumnLayout>
            </Container>
            </SpaceBetween>
            <SpaceBetween size="l">
            <Container header={<Header variant="h2">Session</Header>}>
              <ColumnLayout columns={3} variant="text-grid">
                <div>
                  <Box variant="awsui-key-label">Signed in as</Box>
                  <Box>{me?.user || '—'}</Box>
                </div>
                <div>
                  <Box variant="awsui-key-label">Account</Box>
                  <CopyToClipboard
                    variant="inline"
                    textToCopy={account || ''}
                    copyButtonAriaLabel="Copy account ID"
                    copySuccessText="Account ID copied"
                    copyErrorText="Could not copy the account ID"
                    wrapText={false}
                  />
                </div>
                <div>
                  <Box variant="awsui-key-label">Role</Box>
                  <Box>{me?.role || '—'}</Box>
                </div>
              </ColumnLayout>
            </Container>

              <Container
                header={
                  <Header
                    variant="h2"
                  description="Editable here; the emulator's own contact block stays read-only."
                  actions={
                    record?.can_edit && !editContact ? (
                      <Button onClick={() => setEditContact(true)}>Edit</Button>
                    ) : undefined
                  }
                >
                  Contact information
                </Header>
              }
            >
              <ColumnLayout columns={2} variant="text-grid">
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
                                  setAlternate({ topic, draft: { ...blankAlternate(), ...contact } })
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
                            <Button
                              onClick={() => setAlternate({ topic, draft: blankAlternate() })}
                            >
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
            {meta?.platform_admin && (
              <Container
                header={
                  <Header
                    variant="h2"
                    description="Global admins can turn self-service sign-up on or off. The first account created always becomes a global admin."
                  >
                    Sign-up
                  </Header>
                }
              >
                <Toggle
                  checked={Boolean(settings?.signup_enabled)}
                  disabled={savingSignup || settings === null}
                  onChange={({ detail }) => toggleSignup(detail.checked)}
                >
                  {settings?.signup_enabled ? 'Enabled' : 'Disabled'}
                </Toggle>
              </Container>
            )}
            </SpaceBetween>
          </div>

          <ExpandableSection
            headerText={`Supported regions (${regionRows.filter((row) => row.enabled).length} enabled)`}
            defaultExpanded={false}
          >
            <ConsoleTable
              tableId="account-regions"
              items={regionRows}
              trackBy="name"
              itemNoun="regions"
              preferencesTitle="Region preferences"
              columnDefinitions={[
                {
                  id: 'name',
                  header: 'Region',
                  alwaysVisible: true,
                  cell: (item) => (
                    <SpaceBetween direction="horizontal" size="xs">
                      <span className="mono">{item.name}</span>
                      {item.automatic && (
                        <Box color="text-body-secondary" fontSize="body-s">
                          enabled on first use
                        </Box>
                      )}
                    </SpaceBetween>
                  ),
                  sortingField: 'name',
                },
                {
                  id: 'enabled',
                  header: 'Enabled',
                  sortingValue: (item) => Number(Boolean(item.enabled)),
                  cell: (item) => (
                    <Toggle
                      checked={item.enabled}
                      disabled={item.locked || savingRegion === item.name}
                      onChange={({ detail }) => toggleRegion(item.name, detail.checked)}
                    >
                      {item.enabled ? 'Enabled' : 'Disabled'}
                    </Toggle>
                  ),
                  width: 160,
                },
              ]}
            />
          </ExpandableSection>
        </SpaceBetween>
      </ContentLayout>

      {alternate && (
        <Modal
          visible
          onDismiss={() => setAlternate(null)}
          header={`${(ALTERNATE_COLUMNS.find(([topic]) => topic === alternate.topic) || [])[1] || 'Contact'}`}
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
          header="Edit contact information"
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
            <Box>
              Closing suspends the account now: every session ends and sign-in is refused. The
              account and its resources are deleted after{' '}
              <strong>{record?.close_days ?? 60} days</strong>, or sooner if the deployment sets
              <span className="mono"> EP_ACCOUNT_CLOSE_DAYS</span>.
            </Box>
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
