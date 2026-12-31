// The ACM pages: certificate list, detail tabs, request and import forms, and the action dialogs.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const ISSUED_ARN = `arn:aws:acm:us-east-1:${ACCOUNT}:certificate/issued-1`
const IMPORTED_ARN = `arn:aws:acm:us-east-1:${ACCOUNT}:certificate/imported-1`
const CERT_PEM = '-----BEGIN CERTIFICATE-----\nAQIDBAUGBwgJCgsMDQ4PEA==\n-----END CERTIFICATE-----\n'
const CHAIN_PEM = '-----BEGIN CERTIFICATE-----\nCgsMDQ4PEA==\n-----END CERTIFICATE-----\n'

const issued = () => ({
  CertificateArn: ISSUED_ARN,
  DomainName: 'issued.example.test',
  SubjectAlternativeNames: ['issued.example.test', 'www.issued.example.test'],
  Status: 'ISSUED',
  Type: 'AMAZON_ISSUED',
  KeyAlgorithm: 'RSA_2048',
  SignatureAlgorithm: 'SHA256WITHRSA',
  CreatedAt: 1764000000,
  IssuedAt: 1764000000,
  NotBefore: 1764000000,
  NotAfter: 1893456000,
  InUseBy: [],
  Options: {
    CertificateTransparencyLoggingPreference: 'ENABLED',
    Export: 'DISABLED',
  },
  DomainValidationOptions: [
    {
      DomainName: 'issued.example.test',
      ValidationMethod: 'DNS',
      ValidationStatus: 'SUCCESS',
      ResourceRecord: {
        Type: 'CNAME',
        Name: '_acme-challenge.issued.example.test.',
        Value: 'fake-validation.acm.amazonaws.com.',
      },
    },
  ],
  _pem: CERT_PEM,
  _chain: '',
})

const imported = () => ({
  CertificateArn: IMPORTED_ARN,
  DomainName: 'imported.example.test',
  SubjectAlternativeNames: ['imported.example.test'],
  Status: 'ISSUED',
  Type: 'IMPORTED',
  KeyAlgorithm: 'RSA_2048',
  SignatureAlgorithm: 'SHA256WITHRSA',
  CreatedAt: 1764000000,
  IssuedAt: 1764000000,
  NotBefore: 1764000000,
  NotAfter: 1893456000,
  InUseBy: [],
  Options: {
    CertificateTransparencyLoggingPreference: 'DISABLED',
    Export: 'DISABLED',
  },
  DomainValidationOptions: [],
  _pem: CERT_PEM,
  _chain: CHAIN_PEM,
})

const parseTags = (text) =>
  String(text || '')
    .split(',')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const [key, ...rest] = pair.split('=')
      return { Key: key.trim(), Value: rest.join('=').trim() }
    })

const refused = (type, message) => ({
  ok: false,
  status: 400,
  body: JSON.stringify({ __type: type, message }),
  error: message,
})

const acmFetch = ({ certificates = [issued(), imported()], posts = [] } = {}) => {
  let next = 1
  const state = {
    certs: certificates.map((entry) => ({ ...entry })),
    tags: {
      [ISSUED_ARN]: [{ Key: 'env', Value: 'prod' }],
      [IMPORTED_ARN]: [],
    },
  }
  const find = (arn) => state.certs.find((entry) => entry.CertificateArn === arn)
  installFetch({
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      const params = sent.params || {}
      const cert = find(params.CertificateArn)
      const ok = (body = {}) => ({ ok: true, status: 200, body: JSON.stringify(body) })
      switch (sent.operation) {
        case 'list-certificates': {
          const statuses = String(params.CertificateStatuses || '')
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean)
          return ok({
            CertificateSummaryList: state.certs
              .filter((entry) => !statuses.length || statuses.includes(entry.Status))
              .map((entry) => ({
                CertificateArn: entry.CertificateArn,
                DomainName: entry.DomainName,
                Status: entry.Status,
              })),
          })
        }
        case 'describe-certificate':
          if (!cert) return refused('ResourceNotFoundException', 'Certificate not found')
          return ok({ Certificate: cert })
        case 'get-certificate':
          if (!cert) return refused('ResourceNotFoundException', 'Certificate not found')
          return ok({ Certificate: cert._pem, CertificateChain: cert._chain })
        case 'request-certificate': {
          const domain = params.DomainName
          const names = [domain, ...String(params.SubjectAlternativeNames || '').split(',').map((n) => n.trim()).filter(Boolean)]
          const arn = `arn:aws:acm:us-east-1:${ACCOUNT}:certificate/created-${next++}`
          state.certs.push({
            ...issued(),
            CertificateArn: arn,
            DomainName: domain,
            SubjectAlternativeNames: [...new Set(names)],
            KeyAlgorithm: params.KeyAlgorithm || 'RSA_2048',
            Options: {
              CertificateTransparencyLoggingPreference:
                params.CertificateTransparencyLoggingPreference || 'ENABLED',
              Export: params.Export || 'DISABLED',
            },
          })
          state.tags[arn] = parseTags(params.Tags)
          return ok({ CertificateArn: arn })
        }
        case 'import-certificate': {
          const arn = params.CertificateArn || `arn:aws:acm:us-east-1:${ACCOUNT}:certificate/imported-new-${next++}`
          state.certs = state.certs.filter((entry) => entry.CertificateArn !== arn)
          state.certs.push({
            ...imported(),
            CertificateArn: arn,
            DomainName: 'imported.example.test',
            _pem: params.Certificate,
            _chain: params.CertificateChain || '',
          })
          state.tags[arn] = parseTags(params.Tags)
          return ok({ CertificateArn: arn })
        }
        case 'delete-certificate':
          state.certs = state.certs.filter((entry) => entry.CertificateArn !== params.CertificateArn)
          delete state.tags[params.CertificateArn]
          return ok()
        case 'renew-certificate':
          if (!cert) return refused('ResourceNotFoundException', 'Certificate not found')
          return ok()
        case 'update-certificate-options':
          if (!cert) return refused('ResourceNotFoundException', 'Certificate not found')
          if (cert.Type === 'IMPORTED') {
            return refused('InvalidStateException', 'Not permitted for imported certificates.')
          }
          cert.Options = {
            ...cert.Options,
            CertificateTransparencyLoggingPreference:
              params.CertificateTransparencyLoggingPreference,
          }
          return ok()
        case 'resend-validation-email':
          if (!cert) return refused('ResourceNotFoundException', 'Certificate not found')
          return ok()
        case 'list-tags-for-certificate':
          if (!cert) return refused('ResourceNotFoundException', 'Certificate not found')
          return ok({ Tags: state.tags[params.CertificateArn] || [] })
        case 'add-tags-to-certificate': {
          if (!cert) return refused('ResourceNotFoundException', 'Certificate not found')
          const existing = new Map((state.tags[params.CertificateArn] || []).map((tag) => [tag.Key, tag]))
          for (const tag of parseTags(params.Tags)) existing.set(tag.Key, tag)
          state.tags[params.CertificateArn] = [...existing.values()]
          return ok()
        }
        case 'remove-tags-from-certificate': {
          if (!cert) return refused('ResourceNotFoundException', 'Certificate not found')
          const keys = String(params.TagKeys || '')
            .split(',')
            .map((key) => key.trim())
            .filter(Boolean)
          state.tags[params.CertificateArn] = (state.tags[params.CertificateArn] || []).filter(
            (tag) => !keys.includes(tag.Key),
          )
          return ok()
        }
        default:
          return refused('InvalidAction', `unknown action ${sent.operation}`)
      }
    },
  })
  return { posts, state }
}

describe('acm', () => {
  it('lists certificates with status, type, key algorithm and expiry', async () => {
    const { posts } = acmFetch()
    renderAt(<App />, ['/acm/home'])

    expect(await screen.findByText('issued.example.test')).toBeTruthy()
    expect(await screen.findByText('imported.example.test')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Common name' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Type' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Not after' })).toBeTruthy()
    expect(screen.getAllByText('Amazon issued').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Imported').length).toBeGreaterThan(0)
    expect(screen.getAllByText('RSA_2048').length).toBeGreaterThan(0)
    expect(screen.getAllByText('2030-01-01 00:00:00 UTC').length).toBeGreaterThan(0)
    expect(
      posts.some(
        (post) =>
          post.operation === 'describe-certificate' &&
          post.params.CertificateArn === ISSUED_ARN,
      ),
    ).toBe(true)
  })

  it('opens a certificate detail with details, domains, tags and body tabs', async () => {
    acmFetch()
    renderAt(<App />, [`/acm/certificates/${encodeURIComponent(ISSUED_ARN)}?region=us-east-1`])

    expect(await screen.findByRole('heading', { name: 'issued.example.test' })).toBeTruthy()
    expect(await screen.findByText('Amazon issued')).toBeTruthy()
    expect(screen.getByText('RSA_2048')).toBeTruthy()
    expect(screen.getByText('ENABLED')).toBeTruthy()

    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Domains' }))
    expect(await screen.findByText('www.issued.example.test')).toBeTruthy()
    expect(await screen.findByText('_acme-challenge.issued.example.test.')).toBeTruthy()
    expect(screen.getAllByText('SUCCESS').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('env')).toBeTruthy()
    expect(screen.getByText('prod')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Certificate body' }))
    expect(await screen.findByText(/BEGIN CERTIFICATE/)).toBeTruthy()
  })

  it('requests a certificate from the form with its SANs, settings and tags', async () => {
    const { posts } = acmFetch({ certificates: [] })
    const user = userEvent.setup()
    renderAt(<App />, ['/acm/request'])

    await user.type(await screen.findByLabelText('Fully qualified domain name'), 'www.example.com')
    await user.click(screen.getByRole('button', { name: 'Add another name to this certificate' }))
    await user.type(screen.getByLabelText('Additional domain name 1'), 'api.example.com')
    await user.click(screen.getByRole('radio', { name: /Email validation/ }))
    await user.click(screen.getByRole('radio', { name: /ECDSA P-384/ }))
    await user.click(screen.getByRole('radio', { name: /Enable export/ }))
    await user.click(screen.getByRole('radio', { name: /^Disabled$/ }))
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    await user.type(screen.getByLabelText('Tag key 1'), 'team')
    await user.type(screen.getByLabelText('Tag value 1'), 'platform')
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    await user.type(screen.getByLabelText('Tag key 2'), 'env')
    await user.type(screen.getByLabelText('Tag value 2'), 'dev')
    await user.click(screen.getByRole('button', { name: 'Request' }))

    expect(await screen.findByRole('heading', { name: 'www.example.com' })).toBeTruthy()
    const sent = posts.find((post) => post.operation === 'request-certificate')
    expect(sent.params).toMatchObject({
      DomainName: 'www.example.com',
      SubjectAlternativeNames: 'api.example.com',
      ValidationMethod: 'EMAIL',
      KeyAlgorithm: 'ECDSA_P384',
      Export: 'ENABLED',
      CertificateTransparencyLoggingPreference: 'DISABLED',
      Tags: 'team=platform, env=dev',
    })
  })

  it('imports a certificate from the form and opens it', async () => {
    const { posts } = acmFetch({ certificates: [] })
    const user = userEvent.setup()
    renderAt(<App />, ['/acm/import'])

    await user.type(await screen.findByLabelText('Certificate'), CERT_PEM)
    await user.type(screen.getByLabelText('Certificate chain'), CHAIN_PEM)
    await user.type(screen.getByLabelText('Private key'), 'placeholder-key-the-emulator-never-parses')
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    await user.type(screen.getByLabelText('Tag key 1'), 'origin')
    await user.type(screen.getByLabelText('Tag value 1'), 'console')
    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(await screen.findByRole('heading', { name: /imported.example.test/ })).toBeTruthy()
    const sent = posts.find((post) => post.operation === 'import-certificate')
    expect(sent.params.Certificate).toBe(CERT_PEM)
    expect(sent.params.PrivateKey).toBe('placeholder-key-the-emulator-never-parses')
    expect(sent.params.Tags).toBe('origin=console')
    // An imported certificate is not renewed or re-optioned.
    expect(screen.queryByRole('button', { name: 'Renew certificate' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Update certificate options' })).toBeNull()
  })

  it('runs renew, update options, resend validation and the tag actions', async () => {
    const { posts } = acmFetch()
    const user = userEvent.setup()
    renderAt(<App />, [`/acm/certificates/${encodeURIComponent(ISSUED_ARN)}?region=us-east-1`])
    await screen.findByRole('heading', { name: 'issued.example.test' })

    await user.click(screen.getByRole('button', { name: 'Renew certificate' }))
    const renewDialog = await screen.findByRole('dialog', { name: 'Renew certificate' })
    await user.click(within(renewDialog).getByRole('button', { name: 'Renew' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'renew-certificate')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Update certificate options' }))
    const optionsDialog = await screen.findByRole('dialog', {
      name: 'Update certificate options',
    })
    await user.click(within(optionsDialog).getByRole('radio', { name: 'Disabled' }))
    await user.click(within(optionsDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const sent = posts.find((post) => post.operation === 'update-certificate-options')
      expect(sent?.params.CertificateTransparencyLoggingPreference).toBe('DISABLED')
    })

    await user.click(screen.getByRole('button', { name: 'Resend validation email' }))
    const resendDialog = await screen.findByRole('dialog', {
      name: 'Resend validation email',
    })
    expect(within(resendDialog).getByLabelText('Domain').value).toBe('issued.example.test')
    expect(within(resendDialog).getByLabelText('Validation domain').value).toBe(
      'issued.example.test',
    )
    await user.click(within(resendDialog).getByRole('button', { name: 'Send' }))
    await waitFor(() => {
      const sent = posts.find((post) => post.operation === 'resend-validation-email')
      expect(sent?.params).toMatchObject({
        CertificateArn: ISSUED_ARN,
        Domain: 'issued.example.test',
        ValidationDomain: 'issued.example.test',
      })
    })

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    await screen.findByText('env')
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    const tagDialog = await screen.findByRole('dialog', { name: 'Add tag' })
    await user.type(within(tagDialog).getByLabelText('Tag key 1'), 'team')
    await user.type(within(tagDialog).getByLabelText('Tag value 1'), 'platform')
    await user.click(within(tagDialog).getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'add-tags-to-certificate' &&
            post.params.Tags === 'team=platform',
        ),
      ).toBe(true),
    )
    const platform = await screen.findByText('platform')
    const row = platform.closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'remove-tags-from-certificate' &&
            post.params.TagKeys === 'team',
        ),
      ).toBe(true),
    )
    await waitFor(() => expect(screen.queryByText('platform')).toBeNull())
  })

  it('deletes a certificate and returns to the list', async () => {
    const { posts } = acmFetch({ certificates: [issued()] })
    const user = userEvent.setup()
    renderAt(<App />, [`/acm/certificates/${encodeURIComponent(ISSUED_ARN)}?region=us-east-1`])
    await screen.findByRole('heading', { name: 'issued.example.test' })

    await user.click(screen.getByRole('button', { name: 'Delete certificate' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete certificate' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-certificate')).toBe(true),
    )
    expect(
      await screen.findByText('No certificates in this account and region yet.'),
    ).toBeTruthy()
  })
})
