import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright configuration.
 *
 * Section 11 of the build brief: the E2E suite visits every route, asserts the
 * main heading renders, clicks the primary interaction, and fails on any
 * console error. The four projects below are the four widths section 7
 * requires to be free of horizontal scrolling.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list']],
  timeout: 60_000,
  expect: { timeout: 10_000 },

  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: '1920',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
    {
      name: '1600',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 950 } },
    },
    {
      name: '1366',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 820 } },
    },
    {
      name: '1280',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],

  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
