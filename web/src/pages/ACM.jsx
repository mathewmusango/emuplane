// AWS Certificate Manager: the certificate list, Request certificate and Import certificate
// forms, and a certificate's details, domains, tags and PEM body.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

const SERVICE = 'acm'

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

function statusType(value) {
  if (/ISSUED|SUCCESS|ACTIVE/i.test(String(value || ''))) return 'success'
  if (/FAILED|EXPIRED|REVOKED|ERROR/i.test(String(value || ''))) return 'error'
  return 'in-progress'
}

function typeLabel(value) {
  if (value === 'AMAZON_ISSUED') return 'Amazon issued'
  if (value === 'IMPORTED') return 'Imported'
  if (value === 'PRIVATE') return 'Private'
  return text(value)
}

function inUseText(details) {
  const entries = details?.InUseBy || []
  return entries.length ? entries.join(', ') : 'No'
}

function certificateId(arn) {
  return String(arn || '').split('/').pop()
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

function acmBreadcrumbs(region, ...rest) {
  const home = `/acm/home?region=${region}`
  return [
    { text: 'AWS Certificate Manager', href: home },
    { text: 'Certificates', href: home },
    ...rest,
  ]
}

export function ACMCertificates() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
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
        operation: 'list-certificates',
        params: {},
      })
      if (!answer.ok) {
        setError(reply(answer, 'read certificates') || '')
        setRows([])
        return
      }
      const summaries = payloadOf(answer).CertificateSummaryList || []
      // ListCertificates carries only the ARN, domain and status; the page describes each
      // certificate for its type, key algorithm and expiry.
      const described = await Promise.all(
        summaries.map((summary) =>
          run({
            account,
            region,
            service: SERVICE,
            operation: 'describe-certificate',
            params: { CertificateArn: summary.CertificateArn },
          }),
        ),
      )
      setRows(
        summaries.map((summary, index) => {
          const certificate = described[index].ok
            ? payloadOf(described[index]).Certificate || {}
            : {}
          return { ...summary, ...certificate, CertificateArn: summary.CertificateArn }
        }),
      )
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
    navigate(`/acm/certificates/${encodeURIComponent(item.CertificateArn)}?region=${region}`)

  return (
    <Shell activeHref="/acm/home" breadcrumbs={acmBreadcrumbs(region, { text: 'Certificates' }).slice(0, 2)}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Certificates in this account and the region the console is reading."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button onClick={() => navigate(`/acm/import?region=${region}`)}>
                  Import certificate
                </Button>
                <Button variant="primary" onClick={() => navigate(`/acm/request?region=${region}`)}>
                  Request certificate
                </Button>
              </SpaceBetween>
            }
          >
            Certificates
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read certificates">
              {error}
            </Alert>
          )}
          <ConsoleTable
            tableId="acm-certificates"
            items={rows}
            paginated
            itemNoun="certificates"
            preferencesTitle="Certificate preferences"
            filterPlaceholder="Find a certificate by domain"
            loading={loading}
            loadingText="Reading certificates"
            trackBy={(item) => item.CertificateArn}
            columnDefinitions={[
              {
                id: 'domain',
                header: 'Common name',
                cell: (item) => (
                  <Button variant="inline-link" onClick={() => open(item)}>
                    {item.DomainName || certificateId(item.CertificateArn)}
                  </Button>
                ),
                sortingField: 'DomainName',
              },
              {
                id: 'status',
                header: 'Status',
                cell: (item) => (
                  <StatusIndicator type={statusType(item.Status)}>
                    {text(item.Status)}
                  </StatusIndicator>
                ),
                sortingField: 'Status',
                width: 150,
              },
              {
                id: 'type',
                header: 'Type',
                cell: (item) => typeLabel(item.Type),
                sortingField: 'Type',
                width: 150,
              },
              {
                id: 'key',
                header: 'Key algorithm',
                cell: (item) => text(item.KeyAlgorithm),
                sortingField: 'KeyAlgorithm',
                width: 150,
              },
              {
                id: 'inUse',
                header: 'In use',
                cell: (item) => ((item.InUseBy || []).length ? 'Yes' : 'No'),
                sortingValue: (item) => (item.InUseBy || []).length,
                width: 110,
              },
              {
                id: 'expires',
                header: 'Not after',
                cell: (item) => stamp(item.NotAfter),
                sortingValue: (item) => Number(item.NotAfter) || 0,
                width: 220,
              },
              {
                id: 'arn',
                header: 'Certificate ID',
                cell: (item) => certificateId(item.CertificateArn),
              },
            ]}
            header={<Header counter={`(${rows.length})`}>Certificates</Header>}
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box color="text-body-secondary">
                    No certificates in this account and region yet.
                  </Box>
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/acm/request?region=${region}`)}
                  >
                    Request certificate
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

export function ACMRequestCertificate() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [domain, setDomain] = useState('')
  const [sans, setSans] = useState([])
  const [validationMethod, setValidationMethod] = useState('DNS')
  const [keyAlgorithm, setKeyAlgorithm] = useState('RSA_2048')
  const [exportChoice, setExportChoice] = useState('DISABLED')
  const [transparency, setTransparency] = useState('ENABLED')
  const [tags, setTags] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const name = domain.trim()
    if (!name || busy) return
    setBusy(true)
    setError('')
    try {
      const params = {
        DomainName: name,
        ValidationMethod: validationMethod,
        KeyAlgorithm: keyAlgorithm,
        Export: exportChoice,
        CertificateTransparencyLoggingPreference: transparency,
      }
      const extra = sans.map((value) => value.trim()).filter(Boolean)
      if (extra.length) params.SubjectAlternativeNames = extra.join(', ')
      if (tags.trim()) params.Tags = tags.trim()
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'request-certificate',
        params,
      })
      const problem = reply(answer, 'request the certificate')
      if (problem) {
        setError(problem)
        return
      }
      const arn = payloadOf(answer).CertificateArn || ''
      if (arn) {
        navigate(`/acm/certificates/${encodeURIComponent(arn)}?region=${region}`)
      } else {
        navigate(`/acm/home?region=${region}`)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/acm/home"
      breadcrumbs={acmBreadcrumbs(region, { text: 'Request certificate' })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="The emulator issues a synthetic certificate and marks DNS validation successful at creation."
          >
            Request certificate
          </Header>
        }
      >
          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => navigate(`/acm/home?region=${region}`)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!domain.trim()}
                  onClick={submit}
                >
                  Request
                </Button>
              </SpaceBetween>
            }
          >
            <SpaceBetween size="l">
              {error && (
                <Alert type="error" header="The certificate was not requested">
                  {error}
                </Alert>
              )}
              <Container header={<Header variant="h2">Domain names</Header>}>
                <SpaceBetween size="m">
                  <FormField
                    label="Fully qualified domain name"
                    description="The exact domain and subdomain names your website uses."
                  >
                    <Input
                      value={domain}
                      onChange={({ detail }) => setDomain(detail.value)}
                      placeholder="www.example.com"
                      ariaLabel="Fully qualified domain name"
                    />
                  </FormField>
                  {sans.map((value, index) => (
                    <SpaceBetween key={index} direction="horizontal" size="xs">
                      <Input
                        value={value}
                        onChange={({ detail }) =>
                          setSans((all) =>
                            all.map((item, position) =>
                              position === index ? detail.value : item,
                            ),
                          )
                        }
                        placeholder="api.example.com"
                        ariaLabel={`Additional domain name ${index + 1}`}
                      />
                      <Button
                        variant="inline-link"
                        onClick={() =>
                          setSans((all) => all.filter((_, position) => position !== index))
                        }
                      >
                        Remove
                      </Button>
                    </SpaceBetween>
                  ))}
                  <Button onClick={() => setSans((all) => [...all, ''])}>
                    Add another name to this certificate
                  </Button>
                </SpaceBetween>
              </Container>

              <Container header={<Header variant="h2">Certificate settings</Header>}>
                <SpaceBetween size="m">
                  <FormField
                    label="Validation method"
                    description="Choose how you want to validate domain ownership."
                  >
                    <RadioGroup
                      value={validationMethod}
                      onChange={({ detail }) => setValidationMethod(detail.value)}
                      items={[
                        { value: 'DNS', label: 'DNS validation' },
                        { value: 'EMAIL', label: 'Email validation' },
                      ]}
                    />
                  </FormField>
                  <FormField label="Key algorithm" description="Choose an encryption algorithm.">
                    <RadioGroup
                      value={keyAlgorithm}
                      onChange={({ detail }) => setKeyAlgorithm(detail.value)}
                      items={[
                        { value: 'RSA_2048', label: 'RSA 2048' },
                        { value: 'ECDSA_P256', label: 'ECDSA P-256' },
                        { value: 'ECDSA_P384', label: 'ECDSA P-384' },
                      ]}
                    />
                  </FormField>
                  <FormField label="Allow export" description="Allow the private key to be exported for AWS services.">
                    <RadioGroup
                      value={exportChoice}
                      onChange={({ detail }) => setExportChoice(detail.value)}
                      items={[
                        { value: 'DISABLED', label: 'Disable export' },
                        { value: 'ENABLED', label: 'Enable export' },
                      ]}
                    />
                  </FormField>
                  <FormField
                    label="Certificate transparency logging"
                    description="Choose whether the certificate is logged in public transparency logs."
                  >
                    <RadioGroup
                      value={transparency}
                      onChange={({ detail }) => setTransparency(detail.value)}
                      items={[
                        { value: 'ENABLED', label: 'Enabled' },
                        { value: 'DISABLED', label: 'Disabled' },
                      ]}
                    />
                  </FormField>
                </SpaceBetween>
              </Container>

              <Container header={<Header variant="h2">Tags</Header>}>
                <FormField
                  label="Tags - optional"
                  description="One tag per key=value pair, separated by commas."
                >
                  <Input
                    value={tags}
                    onChange={({ detail }) => setTags(detail.value)}
                    placeholder="team=platform, env=dev"
                    ariaLabel="Tags"
                  />
                </FormField>
              </Container>
            </SpaceBetween>
          </Form>
      </ContentLayout>
    </Shell>
  )
}

export function ACMImportCertificate() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [certificateArn, setCertificateArn] = useState('')
  const [certificate, setCertificate] = useState('')
  const [chain, setChain] = useState('')
  const [privateKey, setPrivateKey] = useState('')
  const [tags, setTags] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const valid = certificate.trim() && privateKey.trim() && !busy

  const submit = async () => {
    if (!valid) return
    setBusy(true)
    setError('')
    try {
      const params = { Certificate: certificate, PrivateKey: privateKey }
      if (certificateArn.trim()) params.CertificateArn = certificateArn.trim()
      if (chain.trim()) params.CertificateChain = chain
      if (tags.trim()) params.Tags = tags.trim()
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'import-certificate',
        params,
      })
      const problem = reply(answer, 'import the certificate')
      if (problem) {
        setError(problem)
        return
      }
      const arn = payloadOf(answer).CertificateArn || ''
      if (arn) {
        navigate(`/acm/certificates/${encodeURIComponent(arn)}?region=${region}`)
      } else {
        navigate(`/acm/home?region=${region}`)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      activeHref="/acm/home"
      breadcrumbs={acmBreadcrumbs(region, { text: 'Import certificate' })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Import a certificate you obtained from a third-party provider."
          >
            Import certificate
          </Header>
        }
      >
          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => navigate(`/acm/home?region=${region}`)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} disabled={!valid} onClick={submit}>
                  Import
                </Button>
              </SpaceBetween>
            }
          >
            <SpaceBetween size="l">
              {error && (
                <Alert type="error" header="The certificate was not imported">
                  {error}
                </Alert>
              )}
              <Container header={<Header variant="h2">Certificate details</Header>}>
                <SpaceBetween size="m">
                  <FormField
                    label="Certificate ARN - optional"
                    description="Leave blank to have the emulator assign an ARN; an existing ARN replaces that certificate."
                  >
                    <Input
                      value={certificateArn}
                      onChange={({ detail }) => setCertificateArn(detail.value)}
                      placeholder="arn:aws:acm:us-east-1:111111111111:certificate/…"
                      ariaLabel="Certificate ARN"
                    />
                  </FormField>
                  <FormField label="Certificate body" description="The PEM-encoded certificate.">
                    <Textarea
                      value={certificate}
                      onChange={({ detail }) => setCertificate(detail.value)}
                      placeholder="-----BEGIN CERTIFICATE-----"
                      ariaLabel="Certificate"
                      rows={5}
                    />
                  </FormField>
                  <FormField label="Certificate chain - optional" description="The PEM-encoded intermediate certificates.">
                    <Textarea
                      value={chain}
                      onChange={({ detail }) => setChain(detail.value)}
                      ariaLabel="Certificate chain"
                      rows={4}
                    />
                  </FormField>
                  <FormField
                    label="Private key"
                    description="The emulator stores the key and never returns it from GetCertificate."
                  >
                    <Textarea
                      value={privateKey}
                      onChange={({ detail }) => setPrivateKey(detail.value)}
                      placeholder="Paste the PEM private key matching the certificate"
                      ariaLabel="Private key"
                      rows={4}
                    />
                  </FormField>
                  <FormField
                    label="Tags - optional"
                    description="One tag per key=value pair, separated by commas."
                  >
                    <Input
                      value={tags}
                      onChange={({ detail }) => setTags(detail.value)}
                      placeholder="team=platform, env=dev"
                      ariaLabel="Tags"
                    />
                  </FormField>
                </SpaceBetween>
              </Container>
            </SpaceBetween>
          </Form>
      </ContentLayout>
    </Shell>
  )
}

export function ACMCertificateDetail() {
  const { arn: rawArn } = useParams()
  const arn = rawArn || ''
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [tab, setTab] = useState('details')
  const [details, setDetails] = useState(null)
  const [tags, setTags] = useState([])
  const [pem, setPem] = useState({ certificate: '', chain: '' })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState('')
  const [transparency, setTransparency] = useState('ENABLED')
  const [resend, setResend] = useState({ domain: '', validationDomain: '' })
  const [tagKey, setTagKey] = useState('')
  const [tagValue, setTagValue] = useState('')

  const load = useCallback(async () => {
    if (!account || !arn) return
    setLoading(true)
    try {
      const [described, listed, got] = await Promise.all([
        run({
          account,
          region,
          service: SERVICE,
          operation: 'describe-certificate',
          params: { CertificateArn: arn },
        }),
        run({
          account,
          region,
          service: SERVICE,
          operation: 'list-tags-for-certificate',
          params: { CertificateArn: arn },
        }),
        run({
          account,
          region,
          service: SERVICE,
          operation: 'get-certificate',
          params: { CertificateArn: arn },
        }),
      ])
      const problem = reply(described, 'read the certificate')
      if (problem) {
        setError(problem)
        setDetails(null)
      } else {
        setDetails(payloadOf(described).Certificate || null)
        setError('')
      }
      setTags(listed.ok ? payloadOf(listed).Tags || [] : [])
      setPem(
        got.ok
          ? {
              certificate: payloadOf(got).Certificate || '',
              chain: payloadOf(got).CertificateChain || '',
            }
          : { certificate: '', chain: '' },
      )
    } catch (err) {
      setError(err.message)
      setDetails(null)
    } finally {
      setLoading(false)
    }
  }, [account, region, arn])

  useEffect(() => {
    load()
  }, [load])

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
      setModal('')
      await load()
      return true
    } finally {
      setBusy(false)
    }
  }

  const renew = () =>
    act('renew-certificate', { CertificateArn: arn }, 'renew the certificate')

  const updateOptions = () =>
    act(
      'update-certificate-options',
      { CertificateArn: arn, CertificateTransparencyLoggingPreference: transparency },
      'update the certificate options',
    )

  const sendValidationEmail = () =>
    act(
      'resend-validation-email',
      {
        CertificateArn: arn,
        Domain: resend.domain.trim(),
        ValidationDomain: resend.validationDomain.trim(),
      },
      'resend the validation email',
    )

  const addTag = () => {
    if (!tagKey.trim()) return
    const params = {
      CertificateArn: arn,
      Tags: `${tagKey.trim()}=${tagValue}`,
    }
    return act('add-tags-to-certificate', params, 'add the tag').then((ok) => {
      if (ok) {
        setTagKey('')
        setTagValue('')
      }
      return ok
    })
  }

  const removeTag = (tag) =>
    act(
      'remove-tags-from-certificate',
      { CertificateArn: arn, TagKeys: tag.Key },
      `remove the tag ${tag.Key}`,
    )

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: SERVICE,
        operation: 'delete-certificate',
        params: { CertificateArn: arn },
      })
      const problem = reply(answer, 'delete the certificate')
      if (problem) {
        addFlash('error', problem)
        return
      }
      navigate(`/acm/home?region=${region}`)
    } finally {
      setBusy(false)
    }
  }

  const notImported = Boolean(details) && details.Type !== 'IMPORTED'
  const validation = details?.DomainValidationOptions || []
  const domainNames = (details?.SubjectAlternativeNames || []).map((name) => ({ name }))
  const options = details?.Options || {}

  const openOptions = () => {
    setTransparency(options.CertificateTransparencyLoggingPreference || 'ENABLED')
    setModal('options')
  }

  const openResend = () => {
    const name = details?.DomainName || ''
    setResend({ domain: name, validationDomain: name })
    setModal('resend')
  }

  const openAddTag = () => {
    setTagKey('')
    setTagValue('')
    setModal('add-tag')
  }

  return (
    <Shell
      activeHref="/acm/home"
      breadcrumbs={acmBreadcrumbs(region, {
        text: details?.DomainName || certificateId(arn),
      })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={<span className="mono">{arn}</span>}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                {notImported && (
                  <Button onClick={openResend}>Resend validation email</Button>
                )}
                {notImported && (
                  <Button onClick={() => setModal('renew')}>Renew certificate</Button>
                )}
                {notImported && (
                  <Button onClick={openOptions}>Update certificate options</Button>
                )}
                <Button onClick={() => setModal('delete')}>Delete certificate</Button>
              </SpaceBetween>
            }
          >
            {details?.DomainName || certificateId(arn) || 'Certificate'}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header="Could not read the certificate">
              {error}
            </Alert>
          )}
          {loading && !details ? (
            <Box>Reading the certificate…</Box>
          ) : (
            details && (
              <Tabs
                activeTabId={tab}
                onChange={({ detail }) => setTab(detail.activeTabId)}
                tabs={[
                  {
                    id: 'details',
                    label: 'Details',
                    content: (
                      <SpaceBetween size="l">
                        <Container header={<Header variant="h2">Certificate details</Header>}>
                          <ColumnLayout columns={3} variant="text-grid">
                            <Box>
                              <Box variant="awsui-key-label">Certificate ARN</Box>
                              <CopyToClipboard
                                variant="inline"
                                textToCopy={arn}
                                copyButtonAriaLabel="Copy ARN"
                                copySuccessText="Certificate ARN copied"
                                copyErrorText="Could not copy the ARN"
                                wrapText={false}
                              />
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Domain name</Box>
                              {text(details.DomainName)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Status</Box>
                              <StatusIndicator type={statusType(details.Status)}>
                                {text(details.Status)}
                              </StatusIndicator>
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Type</Box>
                              {typeLabel(details.Type)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Key algorithm</Box>
                              {text(details.KeyAlgorithm)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Signature algorithm</Box>
                              {text(details.SignatureAlgorithm)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Created at</Box>
                              {stamp(details.CreatedAt)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Issued at</Box>
                              {stamp(details.IssuedAt)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Not before</Box>
                              {stamp(details.NotBefore)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Not after</Box>
                              {stamp(details.NotAfter)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">In use by</Box>
                              {inUseText(details)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Managed by</Box>
                              {text(details.ManagedBy)}
                            </Box>
                          </ColumnLayout>
                        </Container>
                        <Container header={<Header variant="h2">Certificate options</Header>}>
                          <ColumnLayout columns={2} variant="text-grid">
                            <Box>
                              <Box variant="awsui-key-label">
                                Certificate transparency logging
                              </Box>
                              {text(options.CertificateTransparencyLoggingPreference)}
                            </Box>
                            <Box>
                              <Box variant="awsui-key-label">Export</Box>
                              {text(options.Export)}
                            </Box>
                          </ColumnLayout>
                        </Container>
                      </SpaceBetween>
                    ),
                  },
                  {
                    id: 'domains',
                    label: 'Domains',
                    content: (
                      <SpaceBetween size="l">
                        <ConsoleTable
                          tableId="acm-certificate-domains"
                          items={domainNames}
                          paginated={false}
                          itemNoun="domain names"
                          preferencesTitle="Domain preferences"
                          trackBy={(item) => item.name}
                          header={
                            <Header counter={`(${domainNames.length})`}>
                              Subject alternative names
                            </Header>
                          }
                          columnDefinitions={[
                            {
                              id: 'domain',
                              header: 'Domain name',
                              cell: (item) => item.name,
                              sortingField: 'name',
                            },
                          ]}
                          empty={
                            <Box textAlign="center">No domain names reported.</Box>
                          }
                        />
                        <ConsoleTable
                          tableId="acm-certificate-validation"
                          items={validation}
                          paginated={false}
                          itemNoun="validation records"
                          preferencesTitle="Validation preferences"
                          trackBy={(item) => item.DomainName || ''}
                          header={
                            <Header counter={`(${validation.length})`}>
                              Domain validation options
                            </Header>
                          }
                          columnDefinitions={[
                            {
                              id: 'domain',
                              header: 'Domain name',
                              cell: (item) => text(item.DomainName),
                              sortingField: 'DomainName',
                            },
                            {
                              id: 'method',
                              header: 'Validation method',
                              cell: (item) => text(item.ValidationMethod),
                              sortingField: 'ValidationMethod',
                              width: 150,
                            },
                            {
                              id: 'status',
                              header: 'Validation status',
                              cell: (item) => (
                                <StatusIndicator type={statusType(item.ValidationStatus)}>
                                  {text(item.ValidationStatus)}
                                </StatusIndicator>
                              ),
                              sortingField: 'ValidationStatus',
                              width: 160,
                            },
                            {
                              id: 'recordType',
                              header: 'Record type',
                              cell: (item) => text(item.ResourceRecord?.Type),
                              width: 120,
                            },
                            {
                              id: 'recordName',
                              header: 'Record name',
                              cell: (item) => text(item.ResourceRecord?.Name),
                            },
                            {
                              id: 'recordValue',
                              header: 'Record value',
                              cell: (item) => text(item.ResourceRecord?.Value),
                            },
                          ]}
                          empty={
                            <Box textAlign="center">
                              This certificate has no domain validation records.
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
                        tableId="acm-certificate-tags"
                        items={tags}
                        paginated={false}
                        itemNoun="tags"
                        preferencesTitle="Tag preferences"
                        trackBy={(item) => item.Key}
                        header={
                          <Header
                            counter={`(${tags.length})`}
                            actions={<Button onClick={openAddTag}>Add tag</Button>}
                          >
                            Tags
                          </Header>
                        }
                        columnDefinitions={[
                          {
                            id: 'key',
                            header: 'Key',
                            cell: (item) => text(item.Key),
                            sortingField: 'Key',
                          },
                          {
                            id: 'value',
                            header: 'Value',
                            cell: (item) => text(item.Value),
                            sortingField: 'Value',
                          },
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
                        empty={<Box textAlign="center">No tags on this certificate.</Box>}
                      />
                    ),
                  },
                  {
                    id: 'pem',
                    label: 'Certificate body',
                    content: (
                      <SpaceBetween size="l">
                        <Container header={<Header variant="h2">Certificate body</Header>}>
                          <pre className="result-body">
                            {pem.certificate || 'No certificate body.'}
                          </pre>
                        </Container>
                        <Container header={<Header variant="h2">Certificate chain</Header>}>
                          {pem.chain ? (
                            <pre className="result-body">{pem.chain}</pre>
                          ) : (
                            <Box color="text-body-secondary">No certificate chain.</Box>
                          )}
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
        visible={modal === 'delete'}
        onDismiss={() => setModal('')}
        header="Delete certificate"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={remove}>
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Delete <span className="mono">{details?.DomainName || certificateId(arn)}</span>?
          </Box>
          <Box color="text-body-secondary">
            Deleting a certificate cannot be undone. Services using it lose their TLS
            certificate.
          </Box>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'renew'}
        onDismiss={() => setModal('')}
        header="Renew certificate"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={renew}>
                Renew
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>Renew this certificate now?</Box>
          <Box color="text-body-secondary">
            The emulator's RenewCertificate keeps the certificate ISSUED; no CA issues a new
            PEM.
          </Box>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'options'}
        onDismiss={() => setModal('')}
        header="Update certificate options"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={updateOptions}>
                Save
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField
            label="Certificate transparency logging"
            description="Choose whether the certificate is logged in public transparency logs."
          >
            <RadioGroup
              value={transparency}
              onChange={({ detail }) => setTransparency(detail.value)}
              items={[
                { value: 'ENABLED', label: 'Enabled' },
                { value: 'DISABLED', label: 'Disabled' },
              ]}
            />
          </FormField>
          <Box color="text-body-secondary">
            Export cannot be changed after the certificate is requested.
          </Box>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'resend'}
        onDismiss={() => setModal('')}
        header="Resend validation email"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setModal('')}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!resend.domain.trim() || !resend.validationDomain.trim()}
                onClick={sendValidationEmail}
              >
                Send
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Domain">
            <Input
              value={resend.domain}
              onChange={({ detail }) =>
                setResend((current) => ({ ...current, domain: detail.value }))
              }
              ariaLabel="Domain"
            />
          </FormField>
          <FormField label="Validation domain">
            <Input
              value={resend.validationDomain}
              onChange={({ detail }) =>
                setResend((current) => ({ ...current, validationDomain: detail.value }))
              }
              ariaLabel="Validation domain"
            />
          </FormField>
          <Box color="text-body-secondary">
            The emulator records the request and sends no email.
          </Box>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={modal === 'add-tag'}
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
              value={tagKey}
              onChange={({ detail }) => setTagKey(detail.value)}
              ariaLabel="Tag key"
            />
          </FormField>
          <FormField label="Value">
            <Input
              value={tagValue}
              onChange={({ detail }) => setTagValue(detail.value)}
              ariaLabel="Tag value"
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </Shell>
  )
}
