// The generic service page: the resource table alone, with no service chooser or action runner above it.

import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

beforeEach(installFetch)

describe('generic service page', () => {
  it('shows the resource list without the old tabs or action runner', async () => {
    installFetch({
      '/api/actions': {
        services: {
          sqs: { description: 'Queues and messages.', operations: [] },
        },
        groups: [{ label: 'Extended', services: ['sqs'] }],
      },
    })
    renderAt(<App />, ['/sqs/home?region=us-east-1'])

    expect(await screen.findByText('ops-queue')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Actions' })).toBeNull()
    expect(screen.queryByText('Choose an action')).toBeNull()
    expect(screen.queryByText('Choose a service')).toBeNull()
  })
})
