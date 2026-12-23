import { ErrorBody, HealthResponse } from '@inkframe/contracts';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { loadConfig } from './common/config/env';

let server: Server;
let base: string;

beforeAll(async () => {
  const app = createApp(
    loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://unused@localhost/inkframe',
      DATABASE_SYSTEM_URL: 'postgres://unused@localhost/inkframe',
      VALKEY_URL: 'redis://localhost:6379',
    }),
  );
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('GET /v1/health', () => {
  it('reports the schema version and is never cached', async () => {
    const res = await fetch(`${base}/v1/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(HealthResponse.parse(await res.json())).toEqual({ status: 'ok', schemaVersion: 1 });
  });

  it('does not say which framework serves it', async () => {
    const res = await fetch(`${base}/v1/health`);
    expect(res.headers.get('x-powered-by')).toBeNull();
  });
});

describe('unknown routes', () => {
  it('answer 404 with the standard error body', async () => {
    const res = await fetch(`${base}/v1/nothing-here`);
    expect(res.status).toBe(404);
    expect(ErrorBody.parse(await res.json()).code).toBe('not_found');
  });
});
