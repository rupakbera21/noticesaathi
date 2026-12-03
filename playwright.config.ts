import { defineConfig, devices } from '@playwright/test'

const executablePath = process.env['PLAYWRIGHT_CHROME_PATH']
const browser = executablePath
  ? { launchOptions: { executablePath } }
  : { channel: 'chrome' as const }

export default defineConfig({
  testDir: './__tests__/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: process.env['CI'] ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
    ...browser,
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
      use: { viewport: { width: 360, height: 800 }, channel: 'chrome' },
    },
    {
      name: 'layout-mobile-390',
      testMatch: '**/*.layout.spec.ts',
      use: { viewport: { width: 390, height: 844 }, channel: 'chrome' },
    },
    {
      name: 'layout-tablet',
      testMatch: '**/*.layout.spec.ts',
      use: { viewport: { width: 768, height: 1024 }, channel: 'chrome' },
    },
    {
      name: 'e2e',
      testMatch: '**/*.e2e.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run start -- --hostname 127.0.0.1',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: !process.env['CI'],
    timeout: 120000,
  },
})
