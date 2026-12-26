import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

// Settings for a server of its own, next to the one `pnpm dev` runs. Locally the
// addresses come from apps/server/.env, in CI from the job's environment.
const envFile = join(import.meta.dirname, '../server/.env');
// Not loaded into process.env: the web server would take the PORT in it as its own.
const fileEnv = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};

const WEB_PORT = 4300;
export const SERVER_PORT = 3300;
export const webUrl = `http://localhost:${WEB_PORT}`;
export const mailUrl = process.env['MAIL_UI_URL'] ?? 'http://localhost:8025';
/** The session of the person `account.setup.ts` creates. */
export const sessionFile = join(import.meta.dirname, 'test-results/session.json');
/** Every test account, so that the clean-up finds them and nothing else. */
export const EMAIL_DOMAIN = 'e2e.nib0.test';

const testDatabase = (name: string): string => {
  const value = process.env[name] ?? fileEnv[name];
  if (!value) throw new Error(`${name} is not set. Copy apps/server/.env.example to .env there.`);
  const url = new URL(value);
  url.pathname = '/inkframe_test';
  return url.href;
};
/** Files of the tests go to a bucket of their own, as those of the server's tests. */
const storage = new URL(
  process.env['STORAGE_URL'] ?? fileEnv['STORAGE_URL'] ?? 'http://localhost:9000/inkframe',
);
storage.pathname = '/inkframe-test';
export const storageUrl = storage.href;
const storageValue = (name: string) => process.env[name] ?? fileEnv[name] ?? '';
export const storageKeys = {
  accessKeyId: storageValue('STORAGE_ACCESS_KEY_ID'),
  secretAccessKey: storageValue('STORAGE_SECRET_ACCESS_KEY'),
};
const valkey = new URL(
  process.env['VALKEY_URL'] ?? fileEnv['VALKEY_URL'] ?? 'redis://localhost:6390',
);
valkey.pathname = '/1';
const valkeyUrl = valkey.href;
export const ownerUrl = testDatabase('DATABASE_OWNER_URL');

export const webCommand = `pnpm ng serve web --port ${WEB_PORT}`;
export const webEnv = { NIB0_SERVER_PORT: String(SERVER_PORT) };
export const serverEnv = {
  ...fileEnv,
  NODE_ENV: 'development',
  PORT: String(SERVER_PORT),
  APP_ORIGIN: webUrl,
  // Made up: the tests answer in Google's place.
  GOOGLE_CLIENT_ID: 'e2e',
  GOOGLE_CLIENT_SECRET: 'e2e',
  DATABASE_URL: testDatabase('DATABASE_URL'),
  DATABASE_SYSTEM_URL: testDatabase('DATABASE_SYSTEM_URL'),
  DATABASE_OWNER_URL: ownerUrl,
  // Apart from the jobs of `pnpm dev`, whose worker uses the other database.
  VALKEY_URL: valkeyUrl,
  STORAGE_URL: storageUrl,
  REQUEST_LIMITS: 'off',
};
