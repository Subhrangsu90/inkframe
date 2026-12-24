import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** The tests that need real minutes. Chromium only, as they are about the server. */
export default defineConfig(base, {
  testIgnore: [],
  retries: 0,
  projects: base
    .projects!.map((project) =>
      project.name === 'chromium' ? { ...project, testMatch: 'long.spec.ts' } : project,
    )
    .filter((project) => ['account', 'clean-up', 'chromium'].includes(project.name!)),
});
