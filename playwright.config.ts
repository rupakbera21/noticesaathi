import { defineConfig, devices } from '@playwright/test'

const executablePath = process.env['PLAYWRIGHT_CHROME_PATH']

export default defineConfig({
  testDir: './__tests__/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: process.env['CI'] ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    // Default to installed Chrome unless a local Chromium executable is specified.
    ...(executablePath ? { launchOptions: { executablePath } } : { channel: 'chrome' }),
  },
  projects: [
    {
      name: 'layout',
      testMatch: '**/*.layout.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'layout-mobile-360',
      testMatch: '**/*.layout.spec.ts',
      use: { viewport: { width: 360, height: 800 } },
    },
    {
      name: 'layout-mobile-390',
      testMatch: '**/*.layout.spec.ts',
      use: { viewport: { width: 390, height: 844 } },
    },
    {
      name: 'layout-tablet',
      testMatch: '**/*.layout.spec.ts',
      use: { viewport: { width: 768, height: 1024 } },
    },
    {
      name: 'e2e',
      testMatch: '**/*.e2e.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run start',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env['CI'],
    timeout: 120000,
    env: {
      UPSTASH_REDIS_REST_URL: '',
      UPSTASH_REDIS_REST_TOKEN: '',
    },
  },
})
