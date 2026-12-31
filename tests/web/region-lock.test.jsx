// A page that shows one resource fixes the region; a list or a shared page leaves it free.

import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const LOCKED = [
  '/dynamodb/tables/metrics?region=us-east-1',
  '/dynamodb/explore?region=us-east-1&table=metrics',
  '/lambda/functions/metrics-writer?region=us-east-1',
  '/logs/groups/%2Faws%2Flambda%2Fmetrics-writer?region=us-east-1',
  '/cloudwatch/log-groups/%2Faws%2Flambda%2Fmetrics-writer?region=us-east-1',
  '/s3/table-buckets/analytics-tables?region=us-east-1',
  '/s3/files/fs-0123456789abcdef?region=us-east-1',
  '/elasticache/caches/cache-one?region=us-east-1',
  '/cloudformation/stacks/console-demo?region=us-east-1',
]

const FREE = [
  '/dynamodb/tables?region=us-east-1',
  '/lambda/home?region=us-east-1',
  '/logs/home?region=us-east-1',
  '/cloudwatch/metrics?region=us-east-1',
  '/cloudformation/home?region=us-east-1',
]

describe('region lock on resource pages', () => {
  it.each(LOCKED)('fixes the region on %s', async (route) => {
    installFetch()
    renderAt(<App />, [route])
    const region = await screen.findByRole('button', { name: /N\. Virginia/ })
    expect(region.disabled).toBe(true)
  })

  it.each(FREE)('leaves the region free on %s', async (route) => {
    installFetch()
    renderAt(<App />, [route])
    const region = await screen.findByRole('button', { name: /N\. Virginia/ })
    expect(region.disabled).toBe(false)
  })
})
