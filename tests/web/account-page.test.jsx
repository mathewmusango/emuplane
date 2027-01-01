// The account page is Home > Account.
// The name, contact block and colour are Emuplane's; the emulator's stub is not the source.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Account from '../../web/src/pages/Account'
import { installFetch, META, renderAt, RESPONSES } from './fixtures'

const ACCOUNT = RESPONSES['/api/account']
const posted = []

beforeEach(() => {
  posted.length = 0
  installFetch({
    '/api/account': (_url, init) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(init.body)
        posted.push(body)
        return {
          ...ACCOUNT,
          name: body.name ?? ACCOUNT.name,
          color: body.color ?? ACCOUNT.color,
          contact: body.contact ? { ...ACCOUNT.contact, ...body.contact } : ACCOUNT.contact,
        }
      }
      return ACCOUNT
    },
    '/api/account/close': (_url, init) => {
      posted.push({ close: JSON.parse(init.body) })
      return { account: ACCOUNT.account_id, deleted: true, name: ACCOUNT.name }
    },
  })
})

describe('account page', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('is Home > Account, not Billing and Cost Management or Settings', async () => {
    renderAt(<Account />, ['/Account'])

    expect(
      await screen.findByRole('heading', { name: /MiniStack Local Account \(#\d+\)/, level: 1 }),
    ).toBeTruthy()
    expect(screen.queryByText('Billing and Cost Management')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Settings', level: 1 })).toBeNull()
  })

  it('adds and clears an alternate contact for one topic', async () => {
    renderAt(<Account />, ['/Account'])

    expect(await screen.findByRole('heading', { name: 'Alternate contacts', level: 2 })).toBeTruthy()
    expect(screen.getAllByText('None').length).toBe(3)

    const user = userEvent.setup()
    await user.click(screen.getAllByRole('button', { name: 'Add' })[0])
    await user.type(screen.getByLabelText('Email address'), 'billing@example.com')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(posted.at(-1)).toEqual({
      alternate_contacts: {
        billing: { full_name: '', title: '', email: 'billing@example.com', phone: '' },
      },
    })
  })

  it('reads the name and contact block Emuplane owns', async () => {
    renderAt(<Account />, ['/Account'])

    expect((await screen.findAllByText('MiniStack Local Account')).length).toBeGreaterThan(0)
    expect(screen.getByText('1 Localhost Lane')).toBeTruthy()
    expect(screen.getByText('+10000000000')).toBeTruthy()
    // Account details is Name, ID and ARN; nothing else, as AWS shows it.
    expect(screen.getByText(/arn:aws:account::/)).toBeTruthy()
    expect(screen.queryByText('Created')).toBeNull()
    expect(screen.queryByText('Alias')).toBeNull()
    // The Organizations page keeps the same account under its Organization card.
    expect(await screen.findByRole('heading', { name: 'Organization', level: 2 })).toBeTruthy()
  })

  it('edits the name from the Account details Actions menu and sends only that field', async () => {
    renderAt(<Account />, ['/Account'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByText('Update account name'))
    const input = await screen.findByLabelText('Account name')
    fireEvent.change(input, { target: { value: 'Acme Lab' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Acme Lab')).toBeTruthy()
    expect(posted).toContainEqual({ name: 'Acme Lab' })
  })

  it('changes the account colour from the named list without showing the hex value', async () => {
    renderAt(<Account />, ['/Account'])

    // The card reads the colour by name: Red, and never the hex.
    expect(await screen.findByText('Red')).toBeTruthy()
    expect(screen.queryByText('#d13212')).toBeNull()

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit account display settings' }))
    await user.click(screen.getByRole('button', { name: /Red/ }))
    // The list offers None and the nine named colours, AWS's order.
    expect(screen.getAllByRole('option').map((row) => row.textContent)).toEqual([
      'None',
      'Red',
      'Orange',
      'Yellow',
      'Green',
      'Teal',
      'Light blue',
      'Dark blue',
      'Purple',
      'Pink',
    ])
    await user.click(screen.getByRole('option', { name: 'Green' }))
    await user.click(screen.getByRole('button', { name: 'Update' }))

    expect(posted).toContainEqual({ color: '#67a353' })
    expect(screen.queryByText('#67a353')).toBeNull()
  })

  it('lets an IAM user edit the account and colour', async () => {
    installFetch({
      '/api/meta': { ...META, me: { ...META.me, role: 'iam', user: 'deploy' } },
      '/api/account': { ...ACCOUNT, can_edit: true, can_close: false },
    })
    renderAt(<Account />, ['/Account'])

    expect((await screen.findAllByRole('button', { name: /^Edit/ })).length).toBeGreaterThanOrEqual(2)
  })

  it('links Home to the console root, not the emulator root', async () => {
    // The built console lives under `/console/`; a test renders with the same base.
    vi.stubEnv('BASE_URL', '/console/')
    renderAt(<Account />, ['/Account'])

    const homes = await screen.findAllByRole('link', { name: 'Home' })
    expect(homes.length).toBeGreaterThan(0)
    for (const home of homes) {
      expect(home.getAttribute('href')).toBe('/console/')
    }
  })

  it('loads the brand mark from the console root, not the emulator root', async () => {
    vi.stubEnv('BASE_URL', '/console/')
    renderAt(<Account />, ['/Account'])

    const brand = await screen.findByRole('button', { name: 'Emuplane' })
    expect(brand.querySelector('img').getAttribute('src')).toBe('/console/emuplane.png')
  })

  it('offers Close account only to a principal that may close', async () => {
    installFetch({
      '/api/meta': { ...META, me: { ...META.me, role: 'iam', user: 'deploy' } },
      '/api/account': { ...ACCOUNT, can_edit: false, can_close: false },
    })
    renderAt(<Account />, ['/Account'])

    await screen.findByText('MiniStack Local Account')
    expect(screen.queryByRole('button', { name: 'Close account' })).toBeNull()
  })

  it('shows Close account to an IAM principal with the grant', async () => {
    installFetch({
      '/api/meta': { ...META, me: { ...META.me, role: 'iam', user: 'closer' } },
      '/api/account': { ...ACCOUNT, can_edit: false, can_close: true },
    })
    renderAt(<Account />, ['/Account'])

    expect(await screen.findByRole('button', { name: 'Close account' })).toBeTruthy()
  })

  it('closes the account only after the name is typed, and says it deletes it', async () => {
    renderAt(<Account />, ['/Account'])

    fireEvent.click(await screen.findByRole('button', { name: 'Close account' }))
    const confirm = await screen.findByLabelText('Type the account name to confirm')
    const [, modalClose] = screen.getAllByRole('button', { name: 'Close account' })
    expect(modalClose.disabled).toBe(true)
    expect(screen.getByText(/Closing nukes the account/)).toBeTruthy()

    fireEvent.change(confirm, { target: { value: 'MiniStack Local Account' } })
    fireEvent.click(modalClose)

    await waitFor(() =>
      expect(posted).toContainEqual({
        close: { confirm: 'MiniStack Local Account' },
      }),
    )
  })
})
