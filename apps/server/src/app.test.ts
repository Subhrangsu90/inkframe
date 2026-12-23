import { ErrorBody, HealthResponse } from '@inkframe/contracts';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { createDb } from './common/config/db';
import { createAuth } from './modules/auth/auth.service';

let server: Server;
let base: string;

beforeAll(async () => {
  // Nothing here reaches the database, so it never connects.
  const { db } = createDb('postgres://unused@localhost/inkframe');
  const auth = createAuth({
    config: { APP_ORIGIN: 'http://localhost:4200', AUTH_SECRET: 'x'.repeat(32) },
    db,
    sendMail: async () => undefined,
  });
  const app = createApp({ appOrigin: 'http://localhost:4200', auth, db });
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

describe('changes under /v1', () => {
  const post = (headers: Record<string, string>, body = '{}') =>
    fetch(`${base}/v1/documents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body,
    });
  const app = { origin: 'http://localhost:4200' };
  const read = async (res: Response) => [res.status, ErrorBody.parse(await res.json()).code];

  it('are refused from another website, or without an origin', async () => {
    expect(await read(await post({ origin: 'https://evil.test' }))).toEqual([
      403,
      'invalid_origin',
    ]);
    expect(await read(await post({ origin: 'null' }))).toEqual([403, 'invalid_origin']);
    expect(await read(await post({}))).toEqual([403, 'invalid_origin']);
  });

  it('need a session', async () => {
    expect(await read(await post(app))).toEqual([401, 'unauthorized']);
  });

  it('answer 400 to broken JSON and 413 to a body that is too large', async () => {
    const broken = await post(app, '{"title": SECRET');
    expect(broken.status).toBe(400);
    expect(await broken.text()).not.toContain('SECRET');
    const large = JSON.stringify({ title: 'a'.repeat(200_000) });
    expect(await read(await post(app, large))).toEqual([413, 'bad_request']);
  });
});
