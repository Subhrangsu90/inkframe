type ServiceName =
  'DATABASE_URL' | 'DATABASE_SYSTEM_URL' | 'DATABASE_OWNER_URL' | 'VALKEY_URL' | 'STORAGE_URL';

/**
 * Addresses of the Docker services for integration tests. Locally, tests that
 * need them are skipped when .env is missing. In CI they must run, so a missing
 * address fails instead of skipping quietly.
 *
 * Database and storage addresses always point at a test database and a test bucket,
 * so tests never touch the documents you make while developing.
 */
const serviceUrl = (name: ServiceName): string | undefined => {
  const value = process.env[name];
  if (!value) {
    if (process.env['CI']) {
      throw new Error(`${name} must be set in CI: integration tests may not be skipped there.`);
    }
    return undefined;
  }
  if (name === 'VALKEY_URL') return value;

  const url = new URL(value);
  url.pathname = name === 'STORAGE_URL' ? '/inkframe-test' : '/inkframe_test';
  return url.href;
};

export { serviceUrl };
