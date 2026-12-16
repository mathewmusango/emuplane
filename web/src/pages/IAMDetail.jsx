// IAM detail pages: users, groups, roles, policies, instance profiles and server certificates as routed windows.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Container from '@cloudscape-design/components/container'
import ExpandableSection from '@cloudscape-design/components/expandable-section'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Multiselect from '@cloudscape-design/components/multiselect'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import qrcode from 'qrcode-generator'
import { api } from '../api'
import { useSession } from '../context'
import ConsoleTable from '../components/ConsoleTable'
import PasswordInput from '../components/PasswordInput'
import { column, documentText, members, text, values } from '../iam'
import {
  AttachedPoliciesPanel,
  ErrorAlert,
  InlinePoliciesPanel,
  Page,
  PolicyEditor,
  TagsPanel,
  TRUST,
  prettyDocument,
  useIam,
} from './IAMSection'

const decode = (value = '') => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function policyList(doc) {
  return members(doc, 'Policies')
    .map((policy) => ({ name: text(policy, 'PolicyName'), arn: text(policy, 'Arn') }))
    .filter((policy) => policy.arn)
}

function attachedList(doc) {
  return members(doc, 'AttachedPolicies')
    .map((policy) => ({ name: text(policy, 'PolicyName'), arn: text(policy, 'PolicyArn') }))
    .filter((policy) => policy.arn)
}

function DetailHeader({ title, subtitle, actions }) {
  return (
    <Header variant="h1" description={subtitle} actions={actions}>
      {title}
    </Header>
  )
}

function BackLink({ href, text: label }) {
  const navigate = useNavigate()
  return (
    <Button variant="link" onClick={() => navigate(href)}>
      {label}
    </Button>
  )
}

// ---------------------------------------------------------------------- users

function UserAccessKeys({ iam, userName, busy, setBusy, onError }) {
  const [keys, setKeys] = useState([])
  const [loading, setLoading] = useState(true)
  const [created, setCreated] = useState(null)
  const [lastUsed, setLastUsed] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const doc = await iam('list-access-keys', { UserName: userName })
      setKeys(
        members(doc, 'AccessKeyMetadata').map((key) => ({
          id: text(key, 'AccessKeyId'),
          status: text(key, 'Status'),
          created: text(key, 'CreateDate'),
        })),
      )
    } catch (err) {
      onError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam, userName, onError])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, after) => {
    setBusy(true)
    onError('')
    try {
      await iam(operation, params)
      if (after) await after()
      await load()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const create = async () => {
    setBusy(true)
    onError('')
    setCreated(null)
    try {
      const doc = await iam('create-access-key', { UserName: userName })
      const key = doc?.getElementsByTagName('AccessKey')[0]
      setCreated({
        id: text(key, 'AccessKeyId'),
        secret: text(key, 'SecretAccessKey'),
        status: text(key, 'Status'),
      })
      await load()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const lastUsedFor = async (id) => {
    setBusy(true)
    onError('')
    try {
      const doc = await iam('get-access-key-last-used', { AccessKeyId: id })
      setLastUsed(
        `${id}: service ${text(doc, 'ServiceName') || 'N/A'}, region ${text(doc, 'Region') || 'N/A'}` +
          (text(doc, 'LastUsedDate') ? `, last used ${text(doc, 'LastUsedDate')}` : ', never used'),
      )
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {created && (
        <Alert type="success" header={`Access key ${created.id} created`}>
          Secret access key: <span className="mono">{created.secret}</span>. Copy it now;
          the emulator shows it once.
        </Alert>
      )}
      {lastUsed && <Alert type="info">{lastUsed}</Alert>}
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${keys.length})`}
            actions={
              <Button variant="primary" loading={busy} onClick={create}>
                Create access key
              </Button>
            }
          >
            Access keys
          </Header>
        }
      >
        <Table
          items={keys}
          loading={loading}
          loadingText="Reading access keys"
          trackBy="id"
          ariaLabels={{ tableLabel: 'Access keys' }}
          columnDefinitions={[
            { id: 'id', header: 'Access key ID', cell: (row) => <span className="mono">{row.id}</span> },
            { id: 'status', header: 'Status', cell: (row) => row.status || '—' },
            { id: 'created', header: 'Created', cell: (row) => row.created || '—' },
            {
              id: 'actions',
              header: 'Actions',
              cell: (row) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    variant="inline-link"
                    disabled={busy}
                    onClick={() =>
                      act('update-access-key', {
                        UserName: userName,
                        AccessKeyId: row.id,
                        Status: row.status === 'Active' ? 'Inactive' : 'Active',
                      })
                    }
                  >
                    {row.status === 'Active' ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button variant="inline-link" disabled={busy} onClick={() => lastUsedFor(row.id)}>
                    Last used
                  </Button>
                  <Button
                    variant="inline-link"
                    disabled={busy}
                    onClick={() => act('delete-access-key', { AccessKeyId: row.id })}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No access keys.</Box>}
        />
      </Container>
    </SpaceBetween>
  )
}

function UserMfa({ iam, userName, busy, setBusy, onError }) {
  const { account } = useSession()
  const [state, setState] = useState({ enabled: false, serial: '' })
  const [loading, setLoading] = useState(true)
  const [mfaOpen, setMfaOpen] = useState(false)
  const [mfa, setMfa] = useState(null)
  const [code, setCode] = useState('')
  const [devices, setDevices] = useState([])
  const [devicesLoading, setDevicesLoading] = useState(true)
  const [serialChoice, setSerialChoice] = useState(null)
  const [code1, setCode1] = useState('')
  const [code2, setCode2] = useState('')
  const [resyncNotice, setResyncNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setState(await api.userMfa(userName, account))
    } catch (err) {
      onError(err.message)
    } finally {
      setLoading(false)
    }
  }, [userName, account, onError])

  const loadDevices = useCallback(async () => {
    setDevicesLoading(true)
    try {
      const doc = await iam('list-virtual-m-f-a-devices', { AssignmentStatus: 'Any' })
      setDevices(
        members(doc, 'VirtualMFADevices')
          .map((device) => ({
            serial: text(device, 'SerialNumber'),
            assigned: text(device, 'UserName'),
          }))
          .filter((device) => device.serial),
      )
    } catch (err) {
      onError(err.message)
    } finally {
      setDevicesLoading(false)
    }
  }, [iam, onError])

  useEffect(() => {
    load()
    loadDevices()
  }, [load, loadDevices])

  const resyncDevice = async () => {
    if (!serialChoice?.value) {
      onError('Select a virtual MFA device to resync.')
      return
    }
    setBusy(true)
    onError('')
    setResyncNotice('')
    try {
      await iam('resync-m-f-a-device', {
        UserName: userName,
        SerialNumber: serialChoice.value,
        AuthenticationCode1: code1.trim(),
        AuthenticationCode2: code2.trim(),
      })
      setResyncNotice(`Resynced ${serialChoice.value}.`)
      setSerialChoice(null)
      setCode1('')
      setCode2('')
      await loadDevices()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const qrSrc = useMemo(() => {
    if (!mfa?.seed) return ''
    const uri = `otpauth://totp/${encodeURIComponent(`Emuplane:${userName}`)}?secret=${encodeURIComponent(mfa.seed)}&issuer=Emuplane`
    try {
      const qr = qrcode(0, 'M')
      qr.addData(uri)
      qr.make()
      return qr.createDataURL(4, 8)
    } catch {
      return ''
    }
  }, [mfa, userName])

  const startMfa = async () => {
    setBusy(true)
    onError('')
    try {
      setMfa(await api.startUserMfa(userName, account))
      setCode('')
      setMfaOpen(true)
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const enableMfa = async () => {
    setBusy(true)
    onError('')
    try {
      await api.enrolUserMfa(userName, {
        account,
        serial: mfa.serial,
        seed: mfa.seed,
        code,
      })
      setMfaOpen(false)
      setMfa(null)
      await load()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const disableMfa = async () => {
    setBusy(true)
    onError('')
    try {
      await api.disableUserMfa(userName, account)
      await load()
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Container
        header={
          <Header variant="h2" description="Multi-factor authentication for this user.">
            MFA
          </Header>
        }
      >
        <SpaceBetween size="m">
          {loading ? (
            <Box>Reading MFA state…</Box>
          ) : (
            <SpaceBetween direction="horizontal" size="m">
              <StatusIndicator type={state.enabled ? 'success' : 'warning'}>
                {state.enabled ? 'MFA enabled' : 'MFA disabled'}
              </StatusIndicator>
              {state.enabled ? (
                <Button loading={busy} onClick={disableMfa}>
                  Disable MFA
                </Button>
              ) : (
                <Button loading={busy} onClick={startMfa}>
                  Enable MFA
                </Button>
              )}
            </SpaceBetween>
          )}
        </SpaceBetween>
      </Container>
      <ExpandableSection
        variant="container"
        headerText="Virtual MFA devices (advanced)"
        headerDescription="List virtual MFA devices and resync an assigned device."
      >
        <SpaceBetween size="m">
          {resyncNotice && <Alert type="success">{resyncNotice}</Alert>}
          <Table
            items={devices}
            loading={devicesLoading}
            loadingText="Reading virtual MFA devices"
            trackBy="serial"
            ariaLabels={{ tableLabel: 'Virtual MFA devices' }}
            columnDefinitions={[
              { id: 'serial', header: 'Serial number', cell: (row) => <span className="mono">{row.serial}</span> },
              { id: 'assigned', header: 'Assigned user', cell: (row) => row.assigned || 'Unassigned' },
            ]}
            empty={<Box textAlign="center">No virtual MFA devices.</Box>}
          />
          <FormField label="Serial number" description="The virtual MFA device to resync.">
            <Select
              selectedOption={serialChoice}
              placeholder="Select a virtual MFA device"
              options={devices.map((device) => ({
                label: device.assigned ? `${device.serial} (${device.assigned})` : device.serial,
                value: device.serial,
              }))}
              onChange={({ detail }) => setSerialChoice(detail.selectedOption)}
            />
          </FormField>
          <FormField label="Authentication code 1">
            <Input
              value={code1}
              onChange={({ detail }) => setCode1(detail.value)}
              placeholder="123456"
            />
          </FormField>
          <FormField label="Authentication code 2">
            <Input
              value={code2}
              onChange={({ detail }) => setCode2(detail.value)}
              placeholder="654321"
            />
          </FormField>
          <SpaceBetween direction="horizontal" size="xs">
            <Button
              variant="primary"
              loading={busy}
              disabled={!serialChoice || !code1.trim() || !code2.trim()}
              onClick={resyncDevice}
            >
              Resync MFA device
            </Button>
            <Button variant="link" loading={devicesLoading} onClick={loadDevices}>
              Refresh devices
            </Button>
          </SpaceBetween>
        </SpaceBetween>
      </ExpandableSection>
      <Modal
        visible={mfaOpen}
        onDismiss={() => setMfaOpen(false)}
        header="Enable MFA"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setMfaOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!/^\d{6}$/.test(code)}
                onClick={enableMfa}
              >
                Enable device
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Add <strong>{userName}</strong> to an authenticator app by scanning the QR
            code or entering the seed by hand.
          </Box>
          <div>
            <Box variant="awsui-key-label">Base32 seed</Box>
            <CopyToClipboard
              variant="inline"
              textToCopy={mfa?.seed || ''}
              textToDisplay={<span className="mono">{mfa?.seed}</span>}
              copyButtonAriaLabel="Copy seed"
              copySuccessText="Seed copied"
              copyErrorText="Could not copy the seed"
              wrapText={false}
            />
          </div>
          {qrSrc && (
            <img
              src={qrSrc}
              alt="QR code for the virtual MFA device"
              width="180"
              height="180"
            />
          )}
          <FormField label="Code" description="The six-digit code from the app.">
            <Input
              value={code}
              onChange={({ detail }) => setCode(detail.value)}
              placeholder="123456"
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </>
  )
}

function UserSignInProfile({ iam, userName, busy, setBusy, onError }) {
  const { account } = useSession()
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [password, setPassword] = useState('')
  const [generate, setGenerate] = useState(false)
  const [reset, setReset] = useState(false)
  const [sendEmail, setSendEmail] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeType, setNoticeType] = useState('success')
  const [created, setCreated] = useState('')
  const [emulator, setEmulator] = useState(null)
  const [emulatorLoading, setEmulatorLoading] = useState(true)
  const [emulatorPassword, setEmulatorPassword] = useState('')
  const [emulatorReset, setEmulatorReset] = useState(false)
  const [emulatorNotice, setEmulatorNotice] = useState('')
  const [emulatorError, setEmulatorError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const next = await api.signInProfile(userName, account)
      setProfile(next)
      setReset(Boolean(next.password_reset_required))
    } catch (err) {
      onError(err.message)
      setProfile(null)
    } finally {
      setLoading(false)
    }
  }, [userName, account, onError])

  const loadEmulator = useCallback(async () => {
    setEmulatorLoading(true)
    setEmulatorError('')
    try {
      const doc = await iam('get-login-profile', { UserName: userName })
      const entry = doc?.getElementsByTagName('LoginProfile')[0]
      if (!entry) {
        setEmulator(null)
        return
      }
      const resetRequired = text(entry, 'PasswordResetRequired') === 'true'
      setEmulator({
        userName: text(entry, 'UserName') || userName,
        createDate: text(entry, 'CreateDate'),
        reset: resetRequired,
      })
      setEmulatorReset(resetRequired)
    } catch (err) {
      setEmulator(null)
      setEmulatorError(err.message)
    } finally {
      setEmulatorLoading(false)
    }
  }, [iam, userName])

  useEffect(() => {
    load()
    loadEmulator()
  }, [load, loadEmulator])

  const runEmulator = async (operation, params, message) => {
    setBusy(true)
    onError('')
    setEmulatorNotice('')
    setEmulatorError('')
    try {
      await iam(operation, params)
      setEmulatorNotice(message)
      setEmulatorPassword('')
      await loadEmulator()
    } catch (err) {
      setEmulatorError(err.message)
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const createEmulatorProfile = () => {
    if (!emulatorPassword) {
      onError('Enter a password for the emulator login profile.')
      return
    }
    runEmulator(
      'create-login-profile',
      {
        UserName: userName,
        Password: emulatorPassword,
        PasswordResetRequired: emulatorReset ? 'true' : 'false',
      },
      'Emulator login profile created.',
    )
  }

  const updateEmulatorProfile = () => {
    if (!emulatorPassword) {
      onError('Enter a password for the emulator login profile.')
      return
    }
    runEmulator(
      'update-login-profile',
      {
        UserName: userName,
        Password: emulatorPassword,
        PasswordResetRequired: emulatorReset ? 'true' : 'false',
      },
      'Emulator login profile updated.',
    )
  }

  const deleteEmulatorProfile = () =>
    runEmulator('delete-login-profile', { UserName: userName }, 'Emulator login profile deleted.')

  const save = async (payload, message, keepPassword = false) => {
    setBusy(true)
    onError('')
    setNotice('')
    setCreated('')
    try {
      const result = await api.saveSignInProfile(userName, { account, ...payload })
      setProfile(result)
      setReset(Boolean(result.password_reset_required))
      if (result.password) setCreated(result.password)
      if (!keepPassword) setPassword('')
      setGenerate(false)
      setSendEmail(false)
      const emailNote = result.emailed
        ? ' The password was emailed to the user.'
        : result.mail_error
          ? ` The email could not be sent: ${result.mail_error}`
          : ''
      setNoticeType(result.mail_error ? 'warning' : 'success')
      setNotice(`${message}${emailNote}`)
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const toggleConsole = (enabled) =>
    save({ enabled }, enabled ? 'Console sign-in enabled.' : 'Console sign-in disabled.')

  const savePassword = () => {
    if (sendEmail && !generate && !password) {
      onError('Set or generate a password before emailing it.')
      return
    }
    const changing = generate || Boolean(password)
    save(
      {
        ...(changing ? { generate, password: generate ? undefined : password } : {}),
        reset_required: reset,
        ...(sendEmail ? { send_email: true } : {}),
      },
      changing ? 'Console password updated.' : 'Sign-in settings saved.',
    )
  }

  if (loading) return <Box>Reading console sign-in…</Box>
  if (!profile) {
    return <Box color="text-status-inactive">This user has no console sign-in profile.</Box>
  }
  const emailReady = Boolean(profile.email) && profile.mail_configured

  return (
    <SpaceBetween size="l">
      {notice && <Alert type={noticeType}>{notice}</Alert>}
      {created && (
        <Alert type="success" header="Generated password">
          <SpaceBetween size="s">
            <Box>Copy this password now; it is not shown again.</Box>
            <CopyToClipboard
              variant="inline"
              textToCopy={created}
              textToDisplay={<span className="mono">{created}</span>}
              copyButtonAriaLabel="Copy password"
              copySuccessText="Password copied"
              copyErrorText="Could not copy the password"
              wrapText={false}
            />
          </SpaceBetween>
        </Alert>
      )}
      <Container header={<Header variant="h2">Console sign-in</Header>}>
        <SpaceBetween size="m">
          <Checkbox
            checked={profile.console_enabled}
            disabled={busy}
            onChange={({ detail }) => toggleConsole(detail.checked)}
          >
            Console sign-in enabled
          </Checkbox>
          <Box color="text-body-secondary" fontSize="body-s">
            CLI access with access keys stays available whether console sign-in is on or off.
          </Box>
          <ColumnLayout columns={3} variant="text-grid">
            <div>
              <Box variant="awsui-key-label">Password reset required</Box>
              <Box>{profile.password_reset_required ? 'Yes' : 'No'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Email</Box>
              <Box>{profile.email || '—'}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">MFA</Box>
              <Box>{profile.mfa_enabled ? 'Enabled' : 'Disabled'}</Box>
            </div>
          </ColumnLayout>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Password</Header>}>
        <SpaceBetween size="m">
          <Checkbox
            checked={generate}
            onChange={({ detail }) => {
              setGenerate(detail.checked)
              if (detail.checked) setPassword('')
            }}
          >
            Generate a password automatically
          </Checkbox>
          {!generate && (
            <FormField label="New password" description="At least 8 characters.">
              <PasswordInput
                value={password}
                autoComplete="new-password"
                onChange={({ detail }) => setPassword(detail.value)}
              />
            </FormField>
          )}
          <Checkbox checked={reset} onChange={({ detail }) => setReset(detail.checked)}>
            Require a password reset on next sign-in
          </Checkbox>
          <Checkbox
            checked={sendEmail}
            disabled={!emailReady}
            onChange={({ detail }) => setSendEmail(detail.checked)}
          >
            Email the new password to the user
          </Checkbox>
          {!emailReady && (
            <Box color="text-body-secondary" fontSize="body-s">
              {profile.email
                ? 'No mail relay is configured on this server.'
                : 'Add an email address to this user before emailing a password.'}
            </Box>
          )}
          <SpaceBetween direction="horizontal" size="xs">
            <Button
              variant="primary"
              loading={busy}
              disabled={
                !generate && !password && reset === Boolean(profile.password_reset_required)
              }
              onClick={savePassword}
            >
              Save password
            </Button>
          </SpaceBetween>
        </SpaceBetween>
      </Container>
      <ExpandableSection
        variant="container"
        headerText="Emulator login profile (advanced)"
        headerDescription="Read, create, update or delete the emulator's own login profile."
      >
        <SpaceBetween size="m">
          {emulatorError && <Alert type="error">{emulatorError}</Alert>}
          {emulatorNotice && <Alert type="success">{emulatorNotice}</Alert>}
          {emulatorLoading ? (
            <Box>Reading emulator login profile…</Box>
          ) : emulator ? (
            <ColumnLayout columns={3} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">User name</Box>
                <Box>{emulator.userName}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Created</Box>
                <Box>{emulator.createDate || '—'}</Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Password reset required</Box>
                <Box>{emulator.reset ? 'Yes' : 'No'}</Box>
              </div>
            </ColumnLayout>
          ) : (
            <Box color="text-status-inactive">This user has no emulator login profile.</Box>
          )}
          <FormField
            label="Emulator login password"
            description="Used to create or update the emulator login profile."
          >
            <PasswordInput
              value={emulatorPassword}
              autoComplete="new-password"
              onChange={({ detail }) => setEmulatorPassword(detail.value)}
            />
          </FormField>
          <Checkbox
            checked={emulatorReset}
            onChange={({ detail }) => setEmulatorReset(detail.checked)}
          >
            Require a password reset on next emulator sign-in
          </Checkbox>
          <SpaceBetween direction="horizontal" size="xs">
            <Button
              variant="primary"
              loading={busy}
              disabled={!emulatorPassword}
              onClick={createEmulatorProfile}
            >
              Create login profile
            </Button>
            <Button
              loading={busy}
              disabled={!emulatorPassword || !emulator}
              onClick={updateEmulatorProfile}
            >
              Update login profile
            </Button>
            <Button loading={busy} disabled={!emulator} onClick={deleteEmulatorProfile}>
              Delete login profile
            </Button>
            <Button variant="link" loading={emulatorLoading} onClick={loadEmulator}>
              Refresh login profile
            </Button>
          </SpaceBetween>
        </SpaceBetween>
      </ExpandableSection>
    </SpaceBetween>
  )
}

function UserServiceCredentials({ iam, userName, busy, setBusy, onError }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [service, setService] = useState('')
  const [created, setCreated] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const doc = await iam('list-service-specific-credentials', { UserName: userName })
      setRows(
        members(doc, 'ServiceSpecificCredentials').map((cred) => ({
          id: text(cred, 'ServiceSpecificCredentialId'),
          service: text(cred, 'ServiceName'),
          userName: text(cred, 'ServiceUserName'),
          status: text(cred, 'Status'),
        })),
      )
    } catch (err) {
      onError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam, userName, onError])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, after) => {
    setBusy(true)
    onError('')
    try {
      const doc = await iam(operation, params)
      if (after) after(doc)
      await load()
      return doc
    } catch (err) {
      onError(err.message)
      return null
    } finally {
      setBusy(false)
    }
  }

  const create = async () => {
    setCreated(null)
    await act('create-service-specific-credential', { UserName: userName, ServiceName: service.trim() }, (doc) => {
      const cred = doc?.getElementsByTagName('ServiceSpecificCredential')[0]
      setCreated({
        id: text(cred, 'ServiceSpecificCredentialId'),
        userName: text(cred, 'ServiceUserName'),
        password: text(cred, 'ServicePassword'),
      })
      setService('')
    })
  }

  return (
    <SpaceBetween size="l">
      {created && (
        <Alert type="success" header={`Credential ${created.id} created`}>
          User name: <span className="mono">{created.userName}</span> · Password:{' '}
          <span className="mono">{created.password}</span>
        </Alert>
      )}
      <Container header={<Header variant="h2" counter={`(${rows.length})`}>Service-specific credentials</Header>}>
        <SpaceBetween size="m">
          <SpaceBetween direction="horizontal" size="xs">
            <Input value={service} onChange={({ detail }) => setService(detail.value)} placeholder="codecommit.amazonaws.com" />
            <Button variant="primary" disabled={!service.trim() || busy} loading={busy} onClick={create}>
              Create credential
            </Button>
          </SpaceBetween>
          <Table
            items={rows}
            loading={loading}
            loadingText="Reading service-specific credentials"
            trackBy="id"
            ariaLabels={{ tableLabel: 'Service-specific credentials' }}
            columnDefinitions={[
              { id: 'id', header: 'Credential ID', cell: (row) => <span className="mono">{row.id}</span> },
              { id: 'service', header: 'Service', cell: (row) => row.service },
              { id: 'userName', header: 'Service user name', cell: (row) => row.userName || '—' },
              { id: 'status', header: 'Status', cell: (row) => row.status || '—' },
              {
                id: 'actions',
                header: 'Actions',
                cell: (row) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={() =>
                        act('update-service-specific-credential', {
                          UserName: userName,
                          ServiceSpecificCredentialId: row.id,
                          Status: row.status === 'Active' ? 'Inactive' : 'Active',
                        })
                      }
                    >
                      {row.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </Button>
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={() => act('reset-service-specific-credential', { UserName: userName, ServiceSpecificCredentialId: row.id })}
                    >
                      Reset
                    </Button>
                    <Button
                      variant="inline-link"
                      disabled={busy}
                      onClick={() => act('delete-service-specific-credential', { UserName: userName, ServiceSpecificCredentialId: row.id })}
                    >
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
              },
            ]}
            empty={<Box textAlign="center">No service-specific credentials.</Box>}
          />
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  )
}

export function IAMUserDetail() {
  const params = useParams()
  const userName = decode(params.name)
  const iam = useIam()
  const navigate = useNavigate()
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [busy, setBusy] = useState(false)
  const [allGroups, setAllGroups] = useState([])
  const [allPolicies, setAllPolicies] = useState([])
  const [groups, setGroups] = useState([])
  const [groupChoice, setGroupChoice] = useState([])
  const [attached, setAttached] = useState([])
  const [inline, setInline] = useState([])
  const [boundary, setBoundary] = useState('')
  const [boundaryChoice, setBoundaryChoice] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [userDoc, groupsDoc, attachedDoc, inlineDoc, groupsList, policiesList] = await Promise.all([
        iam('get-user', { UserName: userName }),
        iam('list-groups-for-user', { UserName: userName }).catch(() => null),
        iam('list-attached-user-policies', { UserName: userName }).catch(() => null),
        iam('list-user-policies', { UserName: userName }).catch(() => null),
        iam('list-groups').catch(() => null),
        iam('list-policies').catch(() => null),
      ])
      const user = userDoc?.getElementsByTagName('User')[0] || userDoc
      if (!user) throw new Error(`User ${userName} not found.`)
      setInfo({
        name: text(user, 'UserName') || userName,
        arn: text(user, 'Arn'),
        userId: text(user, 'UserId'),
        path: text(user, 'Path') || '/',
        created: text(user, 'CreateDate'),
        boundary: text(user, 'PermissionsBoundaryArn'),
      })
      setGroups(column(groupsDoc, 'Groups', 'GroupName'))
      setAttached(attachedList(attachedDoc))
      setInline(values(inlineDoc, 'PolicyNames'))
      setBoundary(text(user, 'PermissionsBoundaryArn'))
      setAllGroups(column(groupsList, 'Groups', 'GroupName'))
      setAllPolicies(policyList(policiesList))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam, userName])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, after) => {
    setBusy(true)
    setDetailError('')
    try {
      await iam(operation, params)
      if (after) after()
      await load()
    } catch (err) {
      setDetailError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const availableGroups = allGroups
    .filter((group) => !groups.includes(group))
    .map((group) => ({ label: group, value: group }))

  if (loading || !info) {
    return (
      <Page
        section="users"
        activeHref="/iam/users"
        title={userName}
        description="IAM user"
        breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'IAM users', href: '/iam/users' }, { text: userName }]}
      >
        <ErrorAlert error={error} />
        {loading ? <Box>Reading the user…</Box> : null}
      </Page>
    )
  }

  return (
    <Page
      section="users"
      activeHref="/iam/users"
      title={info.name}
      description="IAM user"
      breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'IAM users', href: '/iam/users' }, { text: info.name }]}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <BackLink href="/iam/users" text="Back to users" />
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error || detailError} />
      <Container>
        <ColumnLayout columns={3} variant="text-grid">
          <div><Box variant="awsui-key-label">Path</Box><Box>{info.path}</Box></div>
          <div><Box variant="awsui-key-label">Created</Box><Box>{info.created || '—'}</Box></div>
          <div><Box variant="awsui-key-label">User ID</Box><Box className="mono">{info.userId || '—'}</Box></div>
        </ColumnLayout>
        {info.arn && (
          <Box variant="small" color="text-status-inactive">
            <CopyToClipboard
              variant="inline"
              textToCopy={info.arn}
              copyButtonAriaLabel="Copy ARN"
              copySuccessText="ARN copied"
              copyErrorText="Could not copy the ARN"
              wrapText={false}
            />
          </Box>
        )}
      </Container>
      <Tabs
        tabs={[
          {
            id: 'permissions',
            label: 'Permissions',
            content: (
              <SpaceBetween size="l">
                <Container
                  header={<Header variant="h2" counter={`(${groups.length})`}>Groups</Header>}
                >
                  <SpaceBetween size="m">
                    {groups.length ? (
                      groups.map((group) => (
                        <Box key={group}>
                          {group}{' '}
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={() => act('remove-user-from-group', { GroupName: group, UserName: info.name })}
                          >
                            Remove
                          </Button>
                        </Box>
                      ))
                    ) : (
                      <Box color="text-status-inactive">This user is not in a group.</Box>
                    )}
                    <SpaceBetween direction="horizontal" size="xs">
                      <Multiselect
                        selectedOptions={groupChoice}
                        onChange={({ detail }) => setGroupChoice(detail.selectedOptions)}
                        options={availableGroups}
                        placeholder="Select groups"
                        filteringType="auto"
                        ariaLabel="Groups to add"
                      />
                      <Button
                        variant="primary"
                        disabled={!groupChoice.length || busy}
                        loading={busy}
                        onClick={async () => {
                          setBusy(true)
                          setDetailError('')
                          try {
                            for (const group of groupChoice) {
                              await iam('add-user-to-group', { GroupName: group.value, UserName: info.name })
                            }
                            setGroupChoice([])
                            await load()
                          } catch (err) {
                            setDetailError(err.message)
                          } finally {
                            setBusy(false)
                          }
                        }}
                      >
                        Add selected groups
                      </Button>
                    </SpaceBetween>
                  </SpaceBetween>
                </Container>
                <Container header={<Header variant="h2">Permissions boundary</Header>}>
                  <SpaceBetween size="m">
                    {boundary ? (
                      <Box>
                        <span className="mono">{boundary}</span>{' '}
                        <Button variant="inline-link" disabled={busy} onClick={() => act('delete-user-permissions-boundary', { UserName: info.name })}>
                          Remove
                        </Button>
                      </Box>
                    ) : (
                      <Box color="text-status-inactive">No permissions boundary.</Box>
                    )}
                    {allPolicies.length > 0 && (
                      <SpaceBetween direction="horizontal" size="xs">
                        <Select
                          selectedOption={boundaryChoice}
                          onChange={({ detail }) => setBoundaryChoice(detail.selectedOption)}
                          options={allPolicies.filter((policy) => !policy.arn.includes('::aws:')).map((policy) => ({ label: policy.name, value: policy.arn, description: policy.arn }))}
                          placeholder="Select a policy"
                          filteringType="auto"
                          ariaLabel="Permissions boundary policy"
                        />
                        <Button
                          disabled={!boundaryChoice || busy}
                          onClick={() => act('put-user-permissions-boundary', { UserName: info.name, PermissionsBoundary: boundaryChoice.value })}
                        >
                          Set boundary
                        </Button>
                      </SpaceBetween>
                    )}
                  </SpaceBetween>
                </Container>
                <AttachedPoliciesPanel
                  attached={attached}
                  allPolicies={allPolicies}
                  iam={iam}
                  ownerParam="UserName"
                  ownerName={info.name}
                  attachOp="attach-user-policy"
                  detachOp="detach-user-policy"
                  busy={busy}
                  setBusy={setBusy}
                  onError={setDetailError}
                  onChanged={load}
                />
                <InlinePoliciesPanel
                  names={inline}
                  iam={iam}
                  ownerParam="UserName"
                  ownerName={info.name}
                  getOp="get-user-policy"
                  putOp="put-user-policy"
                  deleteOp="delete-user-policy"
                  busy={busy}
                  setBusy={setBusy}
                  onError={setDetailError}
                  onChanged={load}
                />
              </SpaceBetween>
            ),
          },
          { id: 'keys', label: 'Access keys', content: <UserAccessKeys iam={iam} userName={info.name} busy={busy} setBusy={setBusy} onError={setDetailError} /> },
          { id: 'mfa', label: 'MFA', content: <UserMfa iam={iam} userName={info.name} busy={busy} setBusy={setBusy} onError={setDetailError} /> },
          { id: 'signin', label: 'Sign-in profile', content: <UserSignInProfile iam={iam} userName={info.name} busy={busy} setBusy={setBusy} onError={setDetailError} /> },
          { id: 'ssc', label: 'Service credentials', content: <UserServiceCredentials iam={iam} userName={info.name} busy={busy} setBusy={setBusy} onError={setDetailError} /> },
          {
            id: 'tags',
            label: 'Tags',
            content: (
              <TagsPanel
                iam={iam}
                ownerParam="UserName"
                ownerName={info.name}
                listOp="list-user-tags"
                tagOp="tag-user"
                untagOp="untag-user"
                busy={busy}
                setBusy={setBusy}
                onError={setDetailError}
              />
            ),
          },
        ]}
      />
    </Page>
  )
}

// --------------------------------------------------------------------- groups

export function IAMGroupDetail() {
  const params = useParams()
  const groupName = decode(params.name)
  const iam = useIam()
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [busy, setBusy] = useState(false)
  const [users, setUsers] = useState([])
  const [allUsers, setAllUsers] = useState([])
  const [userChoice, setUserChoice] = useState([])
  const [attached, setAttached] = useState([])
  const [inline, setInline] = useState([])
  const [allPolicies, setAllPolicies] = useState([])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [groupDoc, attachedDoc, inlineDoc, usersDoc, policiesDoc] = await Promise.all([
        iam('get-group', { GroupName: groupName }),
        iam('list-attached-group-policies', { GroupName: groupName }).catch(() => null),
        iam('list-group-policies', { GroupName: groupName }).catch(() => null),
        iam('list-users').catch(() => null),
        iam('list-policies').catch(() => null),
      ])
      const group = groupDoc?.getElementsByTagName('Group')[0] || groupDoc
      if (!group) throw new Error(`Group ${groupName} not found.`)
      setInfo({
        name: text(group, 'GroupName') || groupName,
        arn: text(group, 'Arn'),
        groupId: text(group, 'GroupId'),
        path: text(group, 'Path') || '/',
        created: text(group, 'CreateDate'),
      })
      setUsers(members(groupDoc, 'Users').map((user) => text(user, 'UserName')).filter(Boolean))
      setAttached(attachedList(attachedDoc))
      setInline(values(inlineDoc, 'PolicyNames'))
      setAllUsers(column(usersDoc, 'Users', 'UserName'))
      setAllPolicies(policyList(policiesDoc))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam, groupName])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, after) => {
    setBusy(true)
    setDetailError('')
    try {
      await iam(operation, params)
      if (after) after()
      await load()
    } catch (err) {
      setDetailError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const availableUsers = allUsers
    .filter((user) => !users.includes(user))
    .map((user) => ({ label: user, value: user }))

  if (loading || !info) {
    return (
      <Page
        section="groups"
        activeHref="/iam/groups"
        title={groupName}
        description="IAM user group"
        breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'IAM user groups', href: '/iam/groups' }, { text: groupName }]}
      >
        <ErrorAlert error={error} />
        {loading ? <Box>Reading the group…</Box> : null}
      </Page>
    )
  }

  return (
    <Page
      section="groups"
      activeHref="/iam/groups"
      title={info.name}
      description="IAM user group"
      breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'IAM user groups', href: '/iam/groups' }, { text: info.name }]}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <BackLink href="/iam/groups" text="Back to groups" />
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error || detailError} />
      <Container>
        <ColumnLayout columns={3} variant="text-grid">
          <div><Box variant="awsui-key-label">Path</Box><Box>{info.path}</Box></div>
          <div><Box variant="awsui-key-label">Created</Box><Box>{info.created || '—'}</Box></div>
          <div><Box variant="awsui-key-label">Group ID</Box><Box className="mono">{info.groupId || '—'}</Box></div>
        </ColumnLayout>
        {info.arn && (
          <Box variant="small" color="text-status-inactive">
            <CopyToClipboard
              variant="inline"
              textToCopy={info.arn}
              copyButtonAriaLabel="Copy ARN"
              copySuccessText="ARN copied"
              copyErrorText="Could not copy the ARN"
              wrapText={false}
            />
          </Box>
        )}
      </Container>
      <Tabs
        tabs={[
          {
            id: 'users',
            label: 'Users',
            content: (
              <Container header={<Header variant="h2" counter={`(${users.length})`}>Users</Header>}>
                <SpaceBetween size="m">
                  {users.length ? (
                    users.map((user) => (
                      <Box key={user}>
                        {user}{' '}
                        <Button
                          variant="inline-link"
                          disabled={busy}
                          onClick={() => act('remove-user-from-group', { GroupName: info.name, UserName: user })}
                        >
                          Remove
                        </Button>
                      </Box>
                    ))
                  ) : (
                    <Box color="text-status-inactive">No users in this group.</Box>
                  )}
                  <SpaceBetween direction="horizontal" size="xs">
                    <Multiselect
                      selectedOptions={userChoice}
                      onChange={({ detail }) => setUserChoice(detail.selectedOptions)}
                      options={availableUsers}
                      placeholder="Select users"
                      filteringType="auto"
                      ariaLabel="Users to add"
                    />
                    <Button
                      variant="primary"
                      disabled={!userChoice.length || busy}
                      loading={busy}
                      onClick={async () => {
                        setBusy(true)
                        setDetailError('')
                        try {
                          for (const user of userChoice) {
                            await iam('add-user-to-group', { GroupName: info.name, UserName: user.value })
                          }
                          setUserChoice([])
                          await load()
                        } catch (err) {
                          setDetailError(err.message)
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      Add selected users
                    </Button>
                  </SpaceBetween>
                </SpaceBetween>
              </Container>
            ),
          },
          {
            id: 'permissions',
            label: 'Permissions',
            content: (
              <SpaceBetween size="l">
                <AttachedPoliciesPanel
                  attached={attached}
                  allPolicies={allPolicies}
                  iam={iam}
                  ownerParam="GroupName"
                  ownerName={info.name}
                  attachOp="attach-group-policy"
                  detachOp="detach-group-policy"
                  busy={busy}
                  setBusy={setBusy}
                  onError={setDetailError}
                  onChanged={load}
                />
                <InlinePoliciesPanel
                  names={inline}
                  iam={iam}
                  ownerParam="GroupName"
                  ownerName={info.name}
                  getOp="get-group-policy"
                  putOp="put-group-policy"
                  deleteOp="delete-group-policy"
                  busy={busy}
                  setBusy={setBusy}
                  onError={setDetailError}
                  onChanged={load}
                />
              </SpaceBetween>
            ),
          },
        ]}
      />
    </Page>
  )
}

// ---------------------------------------------------------------------- roles

export function IAMRoleDetail() {
  const params = useParams()
  const roleName = decode(params.name)
  const iam = useIam()
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [busy, setBusy] = useState(false)
  const [description, setDescription] = useState('')
  const [trust, setTrust] = useState(TRUST)
  const [attached, setAttached] = useState([])
  const [inline, setInline] = useState([])
  const [allPolicies, setAllPolicies] = useState([])
  const [boundary, setBoundary] = useState('')
  const [boundaryChoice, setBoundaryChoice] = useState(null)
  const [profiles, setProfiles] = useState([])
  const [allProfiles, setAllProfiles] = useState([])
  const [profileChoice, setProfileChoice] = useState(null)
  const [deletionTask, setDeletionTask] = useState('')
  const [taskStatus, setTaskStatus] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [roleDoc, attachedDoc, inlineDoc, policiesDoc, profileDoc, allProfileDoc] = await Promise.all([
        iam('get-role', { RoleName: roleName }),
        iam('list-attached-role-policies', { RoleName: roleName }).catch(() => null),
        iam('list-role-policies', { RoleName: roleName }).catch(() => null),
        iam('list-policies').catch(() => null),
        iam('list-instance-profiles-for-role', { RoleName: roleName }).catch(() => null),
        iam('list-instance-profiles').catch(() => null),
      ])
      const role = roleDoc?.getElementsByTagName('Role')[0] || roleDoc
      if (!role) throw new Error(`Role ${roleName} not found.`)
      setInfo({
        name: text(role, 'RoleName') || roleName,
        arn: text(role, 'Arn'),
        path: text(role, 'Path') || '/',
        created: text(role, 'CreateDate'),
        max: text(role, 'MaxSessionDuration') || '3600',
        boundary: text(role, 'PermissionsBoundaryArn'),
      })
      setDescription(text(role, 'Description'))
      const docText = documentText(text(role, 'AssumeRolePolicyDocument'))
      setTrust(docText ? prettyDocument(docText) : TRUST)
      setBoundary(text(role, 'PermissionsBoundaryArn'))
      setAttached(attachedList(attachedDoc))
      setInline(values(inlineDoc, 'PolicyNames'))
      setAllPolicies(policyList(policiesDoc))
      setProfiles(members(profileDoc, 'InstanceProfiles').map((profile) => text(profile, 'InstanceProfileName')).filter(Boolean))
      setAllProfiles(members(allProfileDoc, 'InstanceProfiles').map((profile) => text(profile, 'InstanceProfileName')).filter(Boolean))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam, roleName])

  useEffect(() => {
    load()
  }, [load])

  const act = async (operation, params, after) => {
    setBusy(true)
    setDetailError('')
    try {
      await iam(operation, params)
      if (after) after()
      await load()
    } catch (err) {
      setDetailError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (loading || !info) {
    return (
      <Page
        section="roles"
        activeHref="/iam/roles"
        title={roleName}
        description="IAM role"
        breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'Roles', href: '/iam/roles' }, { text: roleName }]}
      >
        <ErrorAlert error={error} />
        {loading ? <Box>Reading the role…</Box> : null}
      </Page>
    )
  }

  const availableProfiles = allProfiles
    .filter((profile) => !profiles.includes(profile))
    .map((profile) => ({ label: profile, value: profile }))

  return (
    <Page
      section="roles"
      activeHref="/iam/roles"
      title={info.name}
      description="IAM role"
      breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'Roles', href: '/iam/roles' }, { text: info.name }]}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <BackLink href="/iam/roles" text="Back to roles" />
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error || detailError} />
      <Container>
        <ColumnLayout columns={3} variant="text-grid">
          <div><Box variant="awsui-key-label">Path</Box><Box>{info.path}</Box></div>
          <div><Box variant="awsui-key-label">Created</Box><Box>{info.created || '—'}</Box></div>
          <div><Box variant="awsui-key-label">Max session</Box><Box>{info.max}s</Box></div>
        </ColumnLayout>
        {info.arn && (
          <Box variant="small" color="text-status-inactive">
            <CopyToClipboard
              variant="inline"
              textToCopy={info.arn}
              copyButtonAriaLabel="Copy ARN"
              copySuccessText="ARN copied"
              copyErrorText="Could not copy the ARN"
              wrapText={false}
            />
          </Box>
        )}
      </Container>
      <Tabs
        tabs={[
          {
            id: 'trust',
            label: 'Trust policy',
            content: (
              <SpaceBetween size="l">
                <Container header={<Header variant="h2">Description</Header>}>
                  <SpaceBetween direction="horizontal" size="xs">
                    <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
                    <Button
                      disabled={busy}
                      onClick={() => act('update-role-description', { RoleName: info.name, Description: description })}
                    >
                      Save description
                    </Button>
                  </SpaceBetween>
                </Container>
                <Container header={<Header variant="h2">Trust policy</Header>}>
                  <SpaceBetween size="m">
                    <PolicyEditor
                      value={trust}
                      onChange={setTrust}
                      label="Trust policy (JSON)"
                      rows={10}
                      mode="trust"
                    />
                    <Button
                      variant="primary"
                      loading={busy}
                      disabled={busy}
                      onClick={() => act('update-assume-role-policy', { RoleName: info.name, PolicyDocument: trust })}
                    >
                      Save trust policy
                    </Button>
                  </SpaceBetween>
                </Container>
                <Container header={<Header variant="h2">Permissions boundary</Header>}>
                  <SpaceBetween size="m">
                    {boundary ? (
                      <Box>
                        <span className="mono">{boundary}</span>{' '}
                        <Button variant="inline-link" disabled={busy} onClick={() => act('delete-role-permissions-boundary', { RoleName: info.name })}>
                          Remove
                        </Button>
                      </Box>
                    ) : (
                      <Box color="text-status-inactive">No permissions boundary.</Box>
                    )}
                    {allPolicies.length > 0 && (
                      <SpaceBetween direction="horizontal" size="xs">
                        <Select
                          selectedOption={boundaryChoice}
                          onChange={({ detail }) => setBoundaryChoice(detail.selectedOption)}
                          options={allPolicies.filter((policy) => !policy.arn.includes('::aws:')).map((policy) => ({ label: policy.name, value: policy.arn, description: policy.arn }))}
                          placeholder="Select a policy"
                          filteringType="auto"
                          ariaLabel="Role permissions boundary policy"
                        />
                        <Button
                          disabled={!boundaryChoice || busy}
                          onClick={() => act('put-role-permissions-boundary', { RoleName: info.name, PermissionsBoundary: boundaryChoice.value })}
                        >
                          Set boundary
                        </Button>
                      </SpaceBetween>
                    )}
                  </SpaceBetween>
                </Container>
              </SpaceBetween>
            ),
          },
          {
            id: 'permissions',
            label: 'Permissions',
            content: (
              <SpaceBetween size="l">
                <AttachedPoliciesPanel
                  attached={attached}
                  allPolicies={allPolicies}
                  iam={iam}
                  ownerParam="RoleName"
                  ownerName={info.name}
                  attachOp="attach-role-policy"
                  detachOp="detach-role-policy"
                  busy={busy}
                  setBusy={setBusy}
                  onError={setDetailError}
                  onChanged={load}
                />
                <InlinePoliciesPanel
                  names={inline}
                  iam={iam}
                  ownerParam="RoleName"
                  ownerName={info.name}
                  getOp="get-role-policy"
                  putOp="put-role-policy"
                  deleteOp="delete-role-policy"
                  busy={busy}
                  setBusy={setBusy}
                  onError={setDetailError}
                  onChanged={load}
                />
              </SpaceBetween>
            ),
          },
          {
            id: 'profiles',
            label: 'Instance profiles',
            content: (
              <Container header={<Header variant="h2" counter={`(${profiles.length})`}>Instance profiles</Header>}>
                <SpaceBetween size="m">
                  {profiles.length ? (
                    profiles.map((profile) => (
                      <Box key={profile}>
                        {profile}{' '}
                        <Button
                          variant="inline-link"
                          disabled={busy}
                          onClick={() => act('remove-role-from-instance-profile', { InstanceProfileName: profile, RoleName: info.name })}
                        >
                          Remove
                        </Button>
                      </Box>
                    ))
                  ) : (
                    <Box color="text-status-inactive">This role is not in an instance profile.</Box>
                  )}
                  {availableProfiles.length > 0 && (
                    <SpaceBetween direction="horizontal" size="xs">
                      <Select
                        selectedOption={profileChoice}
                        onChange={({ detail }) => setProfileChoice(detail.selectedOption)}
                        options={availableProfiles}
                        placeholder="Select an instance profile"
                        filteringType="auto"
                        ariaLabel="Instance profile to join"
                      />
                      <Button
                        disabled={!profileChoice || busy}
                        onClick={() => act('add-role-to-instance-profile', { InstanceProfileName: profileChoice.value, RoleName: info.name })}
                      >
                        Add role to profile
                      </Button>
                    </SpaceBetween>
                  )}
                </SpaceBetween>
              </Container>
            ),
          },
          {
            id: 'tags',
            label: 'Tags',
            content: (
              <TagsPanel
                iam={iam}
                ownerParam="RoleName"
                ownerName={info.name}
                listOp="list-role-tags"
                tagOp="tag-role"
                untagOp="untag-role"
                busy={busy}
                setBusy={setBusy}
                onError={setDetailError}
              />
            ),
          },
          {
            id: 'service-linked',
            label: 'Service-linked',
            content: (
              <Container header={<Header variant="h2">Service-linked role</Header>}>
                <SpaceBetween size="m">
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true)
                        setDetailError('')
                        try {
                          const doc = await iam('delete-service-linked-role', { RoleName: info.name })
                          setDeletionTask(text(doc, 'DeletionTaskId'))
                        } catch (err) {
                          setDetailError(err.message)
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      Delete service-linked role
                    </Button>
                  </SpaceBetween>
                  <SpaceBetween direction="horizontal" size="xs">
                    <Input value={deletionTask} onChange={({ detail }) => setDeletionTask(detail.value)} placeholder="Deletion task ID" />
                    <Button
                      disabled={!deletionTask || busy}
                      onClick={async () => {
                        setBusy(true)
                        setDetailError('')
                        try {
                          const doc = await iam('get-service-linked-role-deletion-status', { DeletionTaskId: deletionTask })
                          setTaskStatus(text(doc, 'Status') || 'Unknown')
                        } catch (err) {
                          setDetailError(err.message)
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      Check status
                    </Button>
                  </SpaceBetween>
                  {taskStatus && <Box>Deletion status: {taskStatus}</Box>}
                </SpaceBetween>
              </Container>
            ),
          },
        ]}
      />
    </Page>
  )
}

// ------------------------------------------------------------------- policies

export function IAMPolicyDetail() {
  const params = useParams()
  const [search] = useSearchParams()
  const policyName = decode(params.name)
  const iam = useIam()
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [busy, setBusy] = useState(false)
  const [documentValue, setDocumentValue] = useState('{}')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('{}')
  const [versions, setVersions] = useState([])
  const [versionDocument, setVersionDocument] = useState(null)
  const [entities, setEntities] = useState({ users: [], groups: [], roles: [] })

  const arn = search.get('arn') || ''

  const resolveArn = useCallback(async () => {
    if (arn) return arn
    const doc = await iam('list-policies')
    const found = members(doc, 'Policies')
      .map((policy) => ({ name: text(policy, 'PolicyName'), arn: text(policy, 'Arn') }))
      .find((policy) => policy.name === policyName)
    if (!found) throw new Error(`Policy ${policyName} not found.`)
    return found.arn
  }, [arn, iam, policyName])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const policyArn = await resolveArn()
      const [policyDoc, versionsDoc, entitiesDoc] = await Promise.all([
        iam('get-policy', { PolicyArn: policyArn }),
        iam('list-policy-versions', { PolicyArn: policyArn }).catch(() => null),
        iam('list-entities-for-policy', { PolicyArn: policyArn }).catch(() => null),
      ])
      const policy = policyDoc?.getElementsByTagName('Policy')[0] || policyDoc
      if (!policy) throw new Error(`Policy ${policyArn} not found.`)
      const defaultVersion = text(policy, 'DefaultVersionId')
      const versionDoc = defaultVersion
        ? await iam('get-policy-version', { PolicyArn: policyArn, VersionId: defaultVersion }).catch(() => null)
        : null
      const raw = documentText(text(versionDoc, 'Document'))
      const pretty = raw ? prettyDocument(raw) : '{}'
      setInfo({
        name: text(policy, 'PolicyName') || policyName,
        arn: text(policy, 'Arn') || policyArn,
        description: text(policy, 'Description'),
        defaultVersion,
        attachments: text(policy, 'AttachmentCount') || '0',
        managed: policyArn.includes('::aws:'),
      })
      setDocumentValue(pretty)
      setDraft(pretty)
      setVersions(
        members(versionsDoc, 'Versions').map((version) => ({
          id: text(version, 'VersionId'),
          isDefault: text(version, 'IsDefaultVersion') === 'true',
          created: text(version, 'CreateDate'),
        })),
      )
      setEntities({
        users: members(entitiesDoc, 'PolicyUsers').map((entry) => text(entry, 'UserName')).filter(Boolean),
        groups: members(entitiesDoc, 'PolicyGroups').map((entry) => text(entry, 'GroupName')).filter(Boolean),
        roles: members(entitiesDoc, 'PolicyRoles').map((entry) => text(entry, 'RoleName')).filter(Boolean),
      })
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [iam, resolveArn])

  useEffect(() => {
    load()
  }, [load])

  if (loading || !info) {
    return (
      <Page
        section="policies"
        activeHref="/iam/policies"
        title={policyName}
        description="IAM policy"
        breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'Policies', href: '/iam/policies' }, { text: policyName }]}
      >
        <ErrorAlert error={error} />
        {loading ? <Box>Reading the policy…</Box> : null}
      </Page>
    )
  }

  return (
    <Page
      section="policies"
      activeHref="/iam/policies"
      title={info.name}
      description="IAM policy"
      breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'Policies', href: '/iam/policies' }, { text: info.name }]}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <BackLink href="/iam/policies" text="Back to policies" />
          <Button iconName="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error || detailError} />
      <Container>
        <ColumnLayout columns={3} variant="text-grid">
          <div><Box variant="awsui-key-label">Type</Box><Box>{info.managed ? 'AWS managed' : 'Customer managed'}</Box></div>
          <div><Box variant="awsui-key-label">Default version</Box><Box>{info.defaultVersion || '—'}</Box></div>
          <div><Box variant="awsui-key-label">Attachments</Box><Box>{info.attachments}</Box></div>
        </ColumnLayout>
        {info.arn && (
          <Box variant="small" color="text-status-inactive">
            <CopyToClipboard
              variant="inline"
              textToCopy={info.arn}
              copyButtonAriaLabel="Copy ARN"
              copySuccessText="ARN copied"
              copyErrorText="Could not copy the ARN"
              wrapText={false}
            />
          </Box>
        )}
      </Container>
      <Tabs
        tabs={[
          {
            id: 'document',
            label: 'Policy document',
            content: (
              <SpaceBetween size="m">
                {editing ? (
                  <>
                    <PolicyEditor 
                      value={draft}
                      onChange={setDraft}
                      label="Policy document (JSON)"
                      rows={12}
                      mode="identity"
                    />
                    <SpaceBetween direction="horizontal" size="xs">
                      <Button
                        variant="link"
                        onClick={() => {
                          setEditing(false)
                          setDraft(documentValue)
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        loading={busy}
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true)
                          setDetailError('')
                          try {
                            await iam('create-policy-version', {
                              PolicyArn: info.arn,
                              PolicyDocument: draft,
                              SetAsDefault: 'true',
                            })
                            setEditing(false)
                            await load()
                          } catch (err) {
                            setDetailError(err.message)
                          } finally {
                            setBusy(false)
                          }
                        }}
                      >
                        Save new version
                      </Button>
                    </SpaceBetween>
                  </>
                ) : (
                  <>
                    <FormField label="Policy document (JSON)">
                      <Textarea rows={14} value={documentValue} readOnly />
                    </FormField>
                    {!info.managed && (
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button
                          onClick={() => {
                            setDraft(documentValue)
                            setEditing(true)
                          }}
                        >
                          Edit policy
                        </Button>
                      </SpaceBetween>
                    )}
                  </>
                )}
              </SpaceBetween>
            ),
          },
          {
            id: 'versions',
            label: `Versions (${versions.length})`,
            content: (
              <SpaceBetween size="m">
                {versionDocument && (
                  <Container header={<Header variant="h2">Version {versionDocument.id}</Header>}>
                    <Textarea rows={10} value={versionDocument.document} readOnly />
                  </Container>
                )}
                <Table
                  items={versions}
                  trackBy="id"
                  ariaLabels={{ tableLabel: 'Policy versions' }}
                  columnDefinitions={[
                    { id: 'id', header: 'Version', cell: (row) => row.id },
                    { id: 'default', header: 'Default', cell: (row) => (row.isDefault ? 'Yes' : 'No') },
                    { id: 'created', header: 'Created', cell: (row) => row.created || '—' },
                    {
                      id: 'actions',
                      header: 'Actions',
                      cell: (row) => (
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button
                            variant="inline-link"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true)
                              setDetailError('')
                              try {
                                const doc = await iam('get-policy-version', { PolicyArn: info.arn, VersionId: row.id })
                                setVersionDocument({ id: row.id, document: prettyDocument(documentText(text(doc, 'Document'))) })
                              } catch (err) {
                                setDetailError(err.message)
                              } finally {
                                setBusy(false)
                              }
                            }}
                          >
                            View
                          </Button>
                          {!row.isDefault && !info.managed && (
                            <Button
                              variant="inline-link"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true)
                                setDetailError('')
                                try {
                                  await iam('delete-policy-version', { PolicyArn: info.arn, VersionId: row.id })
                                  await load()
                                } catch (err) {
                                  setDetailError(err.message)
                                } finally {
                                  setBusy(false)
                                }
                              }}
                            >
                              Delete
                            </Button>
                          )}
                        </SpaceBetween>
                      ),
                    },
                  ]}
                  empty={<Box textAlign="center">No versions.</Box>}
                />
              </SpaceBetween>
            ),
          },
          {
            id: 'entities',
            label: 'Entities',
            content: (
              <Container header={<Header variant="h2">Entities using this policy</Header>}>
                <SpaceBetween size="m">
                  <Box><strong>Users</strong>: {entities.users.join(', ') || '—'}</Box>
                  <Box><strong>Groups</strong>: {entities.groups.join(', ') || '—'}</Box>
                  <Box><strong>Roles</strong>: {entities.roles.join(', ') || '—'}</Box>
                </SpaceBetween>
              </Container>
            ),
          },
          {
            id: 'tags',
            label: 'Tags',
            content: (
              <TagsPanel
                iam={iam}
                ownerParam="PolicyArn"
                ownerName={info.arn}
                listOp="list-policy-tags"
                tagOp="tag-policy"
                untagOp="untag-policy"
                busy={busy}
                setBusy={setBusy}
                onError={setDetailError}
              />
            ),
          },
        ]}
      />
    </Page>
  )
}

// ---------------------------------------------------------- instance profiles

export function IAMInstanceProfiles() {
  const iam = useIam()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ name: '', path: '/' })
  const [detail, setDetail] = useState(null)
  const [roles, setRoles] = useState([])
  const [roleChoice, setRoleChoice] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const doc = await iam('list-instance-profiles')
      setRows(
        members(doc, 'InstanceProfiles').map((profile) => ({
          name: text(profile, 'InstanceProfileName'),
          path: text(profile, 'Path') || '/',
          arn: text(profile, 'Arn'),
          roles: members(profile, 'Roles').map((role) => text(role, 'RoleName')).filter(Boolean),
        })),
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

  const openDetail = async (row) => {
    setDetail({ ...row, loading: true })
    setRoleChoice(null)
    try {
      const [profileDoc, rolesDoc] = await Promise.all([
        iam('get-instance-profile', { InstanceProfileName: row.name }),
        iam('list-roles').catch(() => null),
      ])
      setDetail({
        ...row,
        loading: false,
        created: text(profileDoc, 'CreateDate'),
        instanceProfileId: text(profileDoc, 'InstanceProfileId'),
        roles: members(profileDoc, 'Roles').map((role) => text(role, 'RoleName')).filter(Boolean),
      })
      setRoles(members(rolesDoc, 'Roles').map((role) => text(role, 'RoleName')).filter(Boolean))
    } catch (err) {
      setDetail({ ...row, loading: false })
      setError(err.message)
    }
  }

  const act = async (operation, params, after) => {
    setBusy(true)
    setError('')
    try {
      await iam(operation, params)
      if (after) await after()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const create = async () => {
    setBusy(true)
    setError('')
    try {
      await iam('create-instance-profile', { InstanceProfileName: form.name.trim(), Path: form.path.trim() || '/' })
      setCreateOpen(false)
      setForm({ name: '', path: '/' })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page
      section="instance-profiles"
      activeHref="/iam/roles"
      title="Instance profiles"
      description="A role type for EC2: instance profiles carry a role to EC2 instances."
      breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'Roles', href: '/iam/roles' }, { text: 'Instance profiles' }]}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" onClick={load} loading={loading}>Refresh</Button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>Create instance profile</Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error} />
      <ConsoleTable
        tableId="iam-instance-profiles"
        items={rows}
        loading={loading}
        loadingText="Reading instance profiles"
        trackBy="name"
        itemNoun="instance profiles"
        preferencesTitle="Instance profile preferences"
        columnDefinitions={[
          {
            id: 'name',
            header: 'Name',
            alwaysVisible: true,
            cell: (row) => (
              <Button variant="link" onClick={() => openDetail(row)}>{row.name}</Button>
            ),
            sortingField: 'name',
          },
          { id: 'path', header: 'Path', cell: (row) => row.path, width: 140 },
          { id: 'roles', header: 'Roles', cell: (row) => row.roles.join(', ') || '—' },
          { id: 'arn', header: 'ARN', cell: (row) => <span className="mono">{row.arn}</span> },
        ]}
        empty={<Box textAlign="center">No instance profiles.</Box>}
      />
      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Create instance profile"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={create}>Create instance profile</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Instance profile name">
            <Input value={form.name} onChange={({ detail: change }) => setForm((current) => ({ ...current, name: change.value }))} />
          </FormField>
          <FormField label="Path">
            <Input value={form.path} onChange={({ detail: change }) => setForm((current) => ({ ...current, path: change.value }))} />
          </FormField>
        </SpaceBetween>
      </Modal>
      <Modal
        visible={Boolean(detail)}
        onDismiss={() => setDetail(null)}
        header={`Instance profile ${detail?.name || ''}`}
        size="large"
        footer={<Box float="right"><Button onClick={() => setDetail(null)}>Close</Button></Box>}
      >
        {detail?.loading ? (
          <Box>Reading the instance profile…</Box>
        ) : detail ? (
          <SpaceBetween size="l">
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={() => openDetail(detail)}>Reload</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={busy || Boolean(detail.roles?.length)}
                onClick={() =>
                  act('delete-instance-profile', { InstanceProfileName: detail.name }, async () => setDetail(null))
                }
              >
                Delete instance profile
              </Button>
            </SpaceBetween>
            <Box>
              Path: {detail.path || '/'} · ARN:{' '}
              <CopyToClipboard
                variant="inline"
                textToCopy={detail.arn || ''}
                copyButtonAriaLabel="Copy ARN"
                copySuccessText="ARN copied"
                copyErrorText="Could not copy the ARN"
                wrapText={false}
              />
            </Box>
            <Container header={<Header variant="h2">Roles</Header>}>
              <SpaceBetween size="m">
                {detail.roles?.length ? (
                  detail.roles.map((role) => (
                    <Box key={role}>
                      {role}{' '}
                      <Button
                        variant="inline-link"
                        disabled={busy}
                        onClick={() =>
                          act(
                            'remove-role-from-instance-profile',
                            { InstanceProfileName: detail.name, RoleName: role },
                            () => openDetail(detail),
                          )
                        }
                      >
                        Remove
                      </Button>
                    </Box>
                  ))
                ) : (
                  <Box color="text-status-inactive">No role attached.</Box>
                )}
                {roles.length > 0 && (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Select
                      selectedOption={roleChoice}
                      onChange={({ detail: change }) => setRoleChoice(change.selectedOption)}
                      options={roles.map((role) => ({ label: role, value: role }))}
                      placeholder="Select a role"
                      filteringType="auto"
                      ariaLabel="Role to add"
                    />
                    <Button
                      disabled={!roleChoice || busy}
                      onClick={() =>
                        act(
                          'add-role-to-instance-profile',
                          { InstanceProfileName: detail.name, RoleName: roleChoice.value },
                          () => openDetail(detail),
                        )
                      }
                    >
                      Add role
                    </Button>
                  </SpaceBetween>
                )}
              </SpaceBetween>
            </Container>
            <TagsPanel
              iam={iam}
              ownerParam="InstanceProfileName"
              ownerName={detail.name}
              listOp="list-instance-profile-tags"
              tagOp="tag-instance-profile"
              untagOp="untag-instance-profile"
              busy={busy}
              setBusy={setBusy}
              onError={setError}
            />
          </SpaceBetween>
        ) : null}
      </Modal>
    </Page>
  )
}

// ---------------------------------------------------------- server certificates

export function IAMServerCertificates() {
  const iam = useIam()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ name: '', path: '/', body: '', key: '', chain: '' })
  const [detail, setDetail] = useState(null)
  const [tags, setTags] = useState([])
  const [updateForm, setUpdateForm] = useState({ name: '', path: '/' })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const doc = await iam('list-server-certificates')
      setRows(
        members(doc, 'ServerCertificateMetadataList').map((cert) => ({
          name: text(cert, 'ServerCertificateName'),
          path: text(cert, 'Path') || '/',
          arn: text(cert, 'Arn'),
          id: text(cert, 'ServerCertificateId'),
          uploaded: text(cert, 'UploadDate'),
          expires: text(cert, 'Expiration'),
        })),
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

  const openDetail = async (row) => {
    setDetail({ ...row, loading: true })
    try {
      const doc = await iam('get-server-certificate', { ServerCertificateName: row.name })
      const cert = doc?.getElementsByTagName('ServerCertificate')[0] || doc
      const tagDoc = await iam('list-server-certificate-tags', { ServerCertificateName: row.name }).catch(() => null)
      setDetail({
        ...row,
        loading: false,
        body: text(cert, 'CertificateBody'),
        chain: text(cert, 'CertificateChain'),
      })
      setTags(members(cert, 'Tags').map((tag) => ({ Key: text(tag, 'Key'), Value: text(tag, 'Value') })))
      if (tagDoc) {
        const listed = members(tagDoc, 'Tags').map((tag) => ({ Key: text(tag, 'Key'), Value: text(tag, 'Value') }))
        if (listed.length) setTags(listed)
      }
      setUpdateForm({ name: row.name, path: row.path })
    } catch (err) {
      setDetail({ ...row, loading: false })
      setError(err.message)
    }
  }

  const act = async (operation, params, after) => {
    setBusy(true)
    setError('')
    try {
      await iam(operation, params)
      if (after) await after()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const upload = async () => {
    setBusy(true)
    setError('')
    try {
      const params = {
        ServerCertificateName: form.name.trim(),
        Path: form.path.trim() || '/',
        CertificateBody: form.body,
        PrivateKey: form.key,
      }
      if (form.chain.trim()) params.CertificateChain = form.chain
      await iam('upload-server-certificate', params)
      setCreateOpen(false)
      setForm({ name: '', path: '/', body: '', key: '', chain: '' })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page
      section="server-certificates"
      activeHref="/iam/server-certificates"
      title="Server certificates"
      description="TLS certificates IAM stores for services."
      breadcrumbs={[{ text: 'IAM', href: '/iam/dashboard' }, { text: 'Server certificates' }]}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button iconName="refresh" onClick={load} loading={loading}>Refresh</Button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>Upload certificate</Button>
        </SpaceBetween>
      }
    >
      <ErrorAlert error={error} />
      <ConsoleTable
        tableId="iam-server-certificates"
        items={rows}
        loading={loading}
        loadingText="Reading server certificates"
        trackBy="arn"
        itemNoun="certificates"
        preferencesTitle="Certificate preferences"
        columnDefinitions={[
          {
            id: 'name',
            header: 'Name',
            alwaysVisible: true,
            cell: (row) => (
              <Button variant="link" onClick={() => openDetail(row)}>{row.name}</Button>
            ),
            sortingField: 'name',
          },
          { id: 'path', header: 'Path', cell: (row) => row.path, width: 140 },
          { id: 'uploaded', header: 'Uploaded', cell: (row) => row.uploaded || '—' },
          { id: 'expires', header: 'Expires', cell: (row) => row.expires || '—' },
          { id: 'arn', header: 'ARN', cell: (row) => <span className="mono">{row.arn}</span> },
        ]}
        empty={<Box textAlign="center">No server certificates.</Box>}
      />
      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Upload server certificate"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={upload}>Upload certificate</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Certificate name">
            <Input value={form.name} onChange={({ detail: change }) => setForm((current) => ({ ...current, name: change.value }))} />
          </FormField>
          <FormField label="Path">
            <Input value={form.path} onChange={({ detail: change }) => setForm((current) => ({ ...current, path: change.value }))} />
          </FormField>
          <FormField label="Certificate body (PEM)">
            <Textarea rows={6} value={form.body} onChange={({ detail: change }) => setForm((current) => ({ ...current, body: change.value }))} />
          </FormField>
          <FormField label="Private key (PEM)">
            <Textarea rows={6} value={form.key} onChange={({ detail: change }) => setForm((current) => ({ ...current, key: change.value }))} />
          </FormField>
          <FormField label="Certificate chain (PEM)">
            <Textarea rows={5} value={form.chain} onChange={({ detail: change }) => setForm((current) => ({ ...current, chain: change.value }))} />
          </FormField>
        </SpaceBetween>
      </Modal>
      <Modal
        visible={Boolean(detail)}
        onDismiss={() => setDetail(null)}
        header={`Server certificate ${detail?.name || ''}`}
        size="large"
        footer={<Box float="right"><Button onClick={() => setDetail(null)}>Close</Button></Box>}
      >
        {detail?.loading ? (
          <Box>Reading the certificate…</Box>
        ) : detail ? (
          <SpaceBetween size="l">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() =>
                  act('update-server-certificate', {
                    ServerCertificateName: detail.name,
                    NewServerCertificateName: updateForm.name.trim() || detail.name,
                    NewPath: updateForm.path.trim() || detail.path,
                  }, async () => {
                    setDetail(null)
                  })
                }
              >
                Save rename
              </Button>
              <Button
                disabled={busy}
                onClick={() => act('delete-server-certificate', { ServerCertificateName: detail.name }, async () => setDetail(null))}
              >
                Delete certificate
              </Button>
            </SpaceBetween>
            <SpaceBetween direction="horizontal" size="xs">
              <FormField label="Name"><Input value={updateForm.name} onChange={({ detail: change }) => setUpdateForm((current) => ({ ...current, name: change.value }))} /></FormField>
              <FormField label="Path"><Input value={updateForm.path} onChange={({ detail: change }) => setUpdateForm((current) => ({ ...current, path: change.value }))} /></FormField>
            </SpaceBetween>
            <Box>
              ARN:{' '}
              <CopyToClipboard
                variant="inline"
                textToCopy={detail.arn || ''}
                copyButtonAriaLabel="Copy ARN"
                copySuccessText="ARN copied"
                copyErrorText="Could not copy the ARN"
                wrapText={false}
              />
            </Box>
            <FormField label="Certificate body"><Textarea rows={6} value={detail.body || ''} readOnly /></FormField>
            {tags.length > 0 && (
              <Container header={<Header variant="h2">Tags</Header>}>
                {tags.map((tag) => (
                  <Box key={tag.Key}>{tag.Key} = {tag.Value}</Box>
                ))}
              </Container>
            )}
          </SpaceBetween>
        ) : null}
      </Modal>
    </Page>
  )
}
