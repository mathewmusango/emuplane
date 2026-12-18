import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.EMUPLANE_E2E_URL || 'http://127.0.0.1:4570'

export default defineConfig({
  testDir: '../tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  outputDir: '../.cache/playwright',
  use: {
    baseURL,
    headless: true,
    // The app collapses colour transitions under prefers-reduced-motion; without this an
    // axe scan right after the theme switch can catch an in-between colour and fail.
    reducedMotion: 'reduce',
    ignoreHTTPSErrors: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
