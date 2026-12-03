import { defineConfig, devices } from '@playwright/test'

import { resolveBaseUrl } from './e2e/target'

/**
 * Browser tests against the approved staging deployment.
 *
 * `resolveBaseUrl` refuses anything that is not the approved staging frontend
 * or a local dev server, and it runs here, at config load, so a misdirected run
 * fails before a browser opens rather than part-way through writing records.
 *
 * Evidence is the point of these runs, so traces, screenshots and video are
 * kept for failures and the trace is kept for the first retry of anything
 * flaky. Directive §19 asks for screenshots and test traces as evidence.
 */
export default defineConfig({
  testDir: './e2e',
  // Each spec signs in and may create records; parallel copies of the same
  // fixture would race each other rather than the application.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'e2e-report', open: 'never' }],
    ['json', { outputFile: 'e2e-report/results.json' }],
  ],
  outputDir: 'e2e-artifacts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: resolveBaseUrl(),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // A real agency's staff use a real browser; nothing here pretends otherwise.
    ignoreHTTPSErrors: false,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
