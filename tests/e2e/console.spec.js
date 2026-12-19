import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const PASSWORD = 'E2ePassword123!'

async function signUp(page, { tour = false } = {}) {
  if (!tour) {
    // The guided tour is part of the fresh-install experience; these tests drive the pages under it.
    await page.addInitScript(() => {
      try {
        localStorage.setItem(
          'emuplane:tour:v1',
          JSON.stringify({ lastSeen: null, seen: [], optedOut: true }),
        )
      } catch {
        // storage denied
      }
    })
  }
  const stamp = `${Date.now()}-${randomUUID().slice(0, 8)}`
  const account = `e2e-${stamp}`
  const email = `${account}@example.com`
  await page.goto('/console/signup')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Account name').fill(account)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/meta') && response.ok()),
    page.getByRole('button', { name: 'Create Account' }).click(),
  ])
  await page.waitForURL(/\/console\/?$/)
  await expect(page.getByRole('banner')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Console navigation' })).toBeVisible()
  await expect(page.getByRole('main')).toBeVisible()
  return { account, email }
}

async function violations(page) {
  await page.waitForLoadState('networkidle')
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze()
  return result.violations.map((item) => ({
    id: item.id,
    impact: item.impact,
    nodes: item.nodes.map((node) => node.target.join(' ')).slice(0, 5),
  }))
}

test('the sign-in screen has no WCAG A/AA violations in light or dark mode', async ({ page }) => {
  await page.goto('/console/login')
  await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible()
  expect(await violations(page)).toEqual([])

  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible()
  expect(await violations(page)).toEqual([])
})

test('a new account signs up and the console shell passes WCAG A/AA', async ({ page }) => {
  await signUp(page)
  expect(await violations(page)).toEqual([])
})

test('a new visitor gets the guided tour once and can skip it', async ({ page }) => {
  await signUp(page, { tour: true })
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Service menu' })).toBeVisible()
  await page.getByRole('button', { name: 'Skip tour' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a signed-in user creates a bucket and reads it back from S3', async ({ page }) => {
  await signUp(page)
  const bucket = `e2e-bucket-${Date.now()}`
  await page.goto('/console/s3/create?region=us-east-1')
  await expect(page.getByRole('heading', { name: 'Create bucket' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Bucket name' }).fill(bucket)
  await page.getByRole('button', { name: 'Create bucket', exact: true }).click()
  await page.waitForURL(/\/console\/s3\/home/)
  await expect(page.getByText(bucket, { exact: true })).toBeVisible()
})

test('an API failure surfaces as a console error alert', async ({ page }) => {
  await signUp(page)
  await page.route('**/api/browse**', (route) =>
    route.fulfill({
      status: 503,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'the emulator is not answering' }),
    }),
  )
  await page.goto('/console/s3/home?region=us-east-1')
  await expect(page.getByText('the emulator is not answering')).toBeVisible()
})
