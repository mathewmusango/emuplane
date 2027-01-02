// The catalogue lists every service the emulator answers, not just the ones the menu can open.

import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ServiceCatalogue from '../../web/src/pages/ServiceCatalogue'
import App from '../../web/src/App'
import manifest from '../../web/src/serviceManifest.json'
import { installFetch, renderAt } from './fixtures'

beforeEach(installFetch)

const filterTo = async (text) => {
  const box = await screen.findByPlaceholderText('Find a service')
  fireEvent.change(box, { target: { value: text } })
}

describe('service catalogue', () => {
  it('lists the whole upstream surface, not only the menu', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])

    expect(await screen.findByRole('heading', { name: 'Service catalogue' })).toBeTruthy()
    expect(screen.getByLabelText('Find a service')).toBeTruthy()
    // The manifest is the 94 services the emulator advertises; the menu offers far fewer.
    expect(screen.getByText(`(${manifest.services.length})`)).toBeTruthy()
    expect(manifest.services.length).toBe(94)
  })

  it('leaves out the behaviour rows the emulator documents under a service', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])
    await filterTo('Async Status')

    expect(await screen.findByText('No services match the filter.')).toBeTruthy()
  })

  it('shows a service the console has no surface for as dashes, without a link', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])
    await filterTo('Athena')

    const row = (await screen.findByText('Athena')).closest('tr')
    expect(within(row).queryByRole('link', { name: 'Athena' })).toBeNull()
    expect(within(row).getAllByText('—')).toHaveLength(2)
    expect(within(row).getByRole('link', { name: /Coverage/ })).toBeTruthy()
  })

  it('opens a CloudWatch row on the CloudWatch console', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])
    await filterTo('CloudWatch Logs')

    const name = await screen.findByRole('link', { name: 'CloudWatch Logs' })
    expect(name.getAttribute('href')).toBe('/cloudwatch/log-groups')
    expect(within(name.closest('tr')).getAllByText('🟢 Complete')).toHaveLength(2)
  })

  it('opens a catalogued service in the console and links its coverage page', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])
    await filterTo('S3')

    const name = await screen.findByRole('link', { name: 'S3' })
    expect(name.getAttribute('href')).toBe('/s3/home')

    const row = name.closest('tr')
    const coverage = within(row).getByRole('link', { name: /Coverage/ })
    expect(coverage.getAttribute('href')).toBe(
      'https://mathewmusango.github.io/emuplane/docs/reference/s3-coverage/',
    )
  })

  it('counts the surfaces the console already carries', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])

    expect(
      screen.getByText(/30 with console actions · 23 browsable · 85 with a mark · 92 tested · 94 with a coverage page/),    ).toBeTruthy()
  })

  it('sorts by a surface column and keeps the filter', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])
    await filterTo('Stack')

    const rows = () => screen.getAllByRole('row').slice(1)
    expect(within(rows()[0]).getByText('Stack Operations')).toBeTruthy()
    expect(within(rows()[1]).getByText('StackSets')).toBeTruthy()

    const header = screen.getByRole('columnheader', { name: /Tests/ })
    const sort = within(header).getByRole('button')
    const user = userEvent.setup()
    await user.click(sort)
    await user.click(sort)
    // Both rows are tested, so the filter stays and the name order holds.
    expect(within(rows()[0]).getByText('Stack Operations')).toBeTruthy()
    expect(rows()).toHaveLength(2)
  })

  it('says when the filter matches nothing', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])
    await filterTo('definitely-not-a-service')

    expect(await screen.findByText('No services match the filter.')).toBeTruthy()
  })

  it('is wired into the console router', async () => {
    renderAt(<App />, ['/services/catalogue'])

    expect(await screen.findByRole('heading', { name: 'Service catalogue' })).toBeTruthy()
  })

  it('renders without the catalogue API, because the manifest is static', async () => {
    installFetch({
      '/api/actions': () => {
        throw new Error('the emulator is down')
      },
    })
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])

    expect(await screen.findByText(`(${manifest.services.length})`)).toBeTruthy()
  })
})
