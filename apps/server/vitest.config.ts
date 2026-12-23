import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Tests that need Postgres or Valkey read their addresses from .env locally
// and from the job's environment in CI (see src/test/services.ts).
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: './src/test/global-setup.ts',
  },
});
