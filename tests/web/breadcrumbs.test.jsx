// A breadcrumb is navigation: every crumb but the page you are on must lead somewhere.

import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

// The crumbs above the current page on each route, as the reader sees them.
const PAGES = [
  { route: '/Account', crumbs: ['Billing and Cost Management'] },
  { route: '/about', crumbs: ['Home'] },
  { route: '/s3/create', crumbs: ['Amazon S3', 'Buckets'] },
  { route: '/s3/access-points/create', crumbs: ['Amazon S3', 'Access Points'] },
  { route: '/iam/dashboard', crumbs: ['IAM'] },
  { route: '/ecr/home', crumbs: ['Amazon ECR'] },
  { route: '/ecr/create', crumbs: ['Amazon ECR', 'Private registry', 'Repositories'] },
  { route: '/ecr/registry', crumbs: ['Amazon ECR', 'Private registry'] },
  { route: '/ecr/repositories/team%2Fapi', crumbs: ['Amazon ECR', 'Private registry', 'Repositories'] },
]

// The exact trail each S3 page reads as, including the page it is on.
const TRAILS = [
  { route: '/s3/home', trail: ['Home', 'Amazon S3', 'Buckets'] },
  { route: '/s3/table-buckets', trail: ['Home', 'Amazon S3', 'Table Buckets'] },
  { route: '/s3/files', trail: ['Home', 'Amazon S3', 'File Systems'] },
]

describe('breadcrumbs', () => {
  it.each(PAGES)('$route makes every crumb above it a link', async ({ route, crumbs }) => {
    installFetch()
    renderAt(<App />, [route])
    await screen.findAllByText(crumbs[0])
    for (const crumb of crumbs) {
      const linked = screen
        .getAllByText(crumb)
        .some((element) => element.closest('a')?.getAttribute('href'))
      expect(linked, `${crumb} is not a link on ${route}`).toBe(true)
    }
  })

  it.each(TRAILS)('$route reads as the expected trail', async ({ route, trail }) => {
    installFetch()
    renderAt(<App />, [route])
    const nav = await screen.findByRole('navigation', { name: 'Breadcrumb group' })
    for (const crumb of trail) {
      expect(within(nav).getAllByText(crumb).length).toBeGreaterThan(0)
    }
  })
})
