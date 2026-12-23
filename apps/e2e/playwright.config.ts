import { defineConfig, devices } from '@playwright/test';
import { SERVER_PORT, serverEnv, sessionFile, webCommand, webEnv, webUrl } from './settings';

const ci = !!process.env['CI'];
const signedIn = { storageState: sessionFile };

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
  projects: [
    { name: 'account', testMatch: 'account.setup.ts', teardown: 'clean-up' },
    { name: 'clean-up', testMatch: 'account.teardown.ts' },
    // The three engines named in the plan: Chrome, Firefox and Safari's engine.
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...signedIn },
      dependencies: ['account'],
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], ...signedIn },
      dependencies: ['account'],
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], ...signedIn },
      dependencies: ['account'],
    },
  ],
  webServer: [
    {
      command: 'pnpm db:migrate && node --import tsx src/web.ts',
      cwd: '../server',
      env: serverEnv,
      url: `http://localhost:${SERVER_PORT}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: webCommand,
      cwd: '../..',
      env: webEnv,
      url: webUrl,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
