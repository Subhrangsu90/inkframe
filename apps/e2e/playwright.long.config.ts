import type { PlaywrightTestConfig } from '@playwright/test';
import base from './playwright.config';

const needed = ['account', 'clean-up', 'chromium'];

/**
 * The tests that need real minutes. Chromium only, as they are about the server.
 * Not made with `defineConfig(base, …)`, which would keep the other browsers.
 */
const config: PlaywrightTestConfig = {
  ...base,
  testIgnore: [],
  retries: 0,
  projects: base.projects
    ?.filter(({ name = '' }) => needed.includes(name))
    .map((project) =>
      project.name === 'chromium' ? { ...project, testMatch: 'long.spec.ts' } : project,
    ),
};

export default config;
