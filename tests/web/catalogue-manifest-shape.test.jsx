// A manifest row with no coverage page or journey still renders dashes, not a crash.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'

vi.mock('../../web/src/serviceManifest.json', () => ({
  default: {
    emulator: '1.6.2',
    source: 'https://example.invalid',
    services: [
      {
        name: 'Sparse Service',
        group: 'Other',
        api: null,
        catalogue: false,
        browse: false,
        icon: null,
        tests: null,
        coverage: null,
        gui: null,
        cli: null,
      },
    ],
  },
}))

import ServiceCatalogue from '../../web/src/pages/ServiceCatalogue'
import { installFetch, renderAt } from './fixtures'

beforeEach(installFetch)

describe('service catalogue with a sparse manifest row', () => {
  it('shows dashes for every surface the row has no value for', async () => {
    renderAt(<ServiceCatalogue />, ['/services/catalogue'])
    fireEvent.change(await screen.findByPlaceholderText('Find a service'), {
      target: { value: 'Sparse' },
    })

    const row = (await screen.findByText('Sparse Service')).closest('tr')
    // Catalogue, Browse, Icon, GUI, CLI, Tests and Coverage all have no value to show.
    expect(within(row).getAllByText('—')).toHaveLength(7)
    expect(within(row).queryByRole('link')).toBeNull()
  })
})
