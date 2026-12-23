import { defineConfig, devices } from '@playwright/test';

const ci = !!process.env['CI'];
const webUrl = 'http://localhost:4200';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 2 : 0,
  reporter: ci ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: webUrl,
    trace: 'on-first-retry',
  },
  // The three engines named in the plan: Chrome, Firefox and Safari's engine.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'pnpm ng serve web',
    cwd: '../..',
    url: webUrl,
    reuseExistingServer: !ci,
    timeout: 120_000,
  },
});
