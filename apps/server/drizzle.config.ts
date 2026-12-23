import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

if (existsSync('.env')) process.loadEnvFile('.env');

const url = process.env['DATABASE_OWNER_URL'];
if (!url) throw new Error('DATABASE_OWNER_URL is not set. Migrations run as inkframe_owner.');

export default defineConfig({
  dialect: 'postgresql',
  // Each module owns its tables (product plan, 4.2): src/modules/<name>/<name>.tables.ts
  schema: './src/modules/*/*.tables.ts',
  out: './drizzle',
  casing: 'snake_case',
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
