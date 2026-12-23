/**
 * Addresses of the Docker services for integration tests. Locally, tests that
 * need them are skipped when .env is missing. In CI they must run, so a missing
 * address fails instead of skipping quietly.
 */
export function serviceUrl(
  name: 'DATABASE_URL' | 'DATABASE_SYSTEM_URL' | 'VALKEY_URL',
): string | undefined {
  const url = process.env[name];
  if (!url && process.env['CI']) {
    throw new Error(`${name} must be set in CI: integration tests may not be skipped there.`);
  }
  return url;
}
