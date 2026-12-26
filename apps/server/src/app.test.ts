import { SCHEMA_VERSION } from '@nib0-ui/model';
import { ErrorBody, HealthResponse } from '@nib0/contracts';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { createDb } from './common/config/db';
import { noRequestLimits } from './common/middleware/limit.middleware';
import { output } from './common/utils/logger';
import { createAuth } from './modules/auth/auth.service';
import { createDocumentsService } from './modules/documents/documents.service';
import { createFoldersService } from './modules/folders/folders.service';
import { createImagesService } from './modules/images/images.service';
import { createUnusedCollab } from './test/collab';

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
  const documents = createDocumentsService(db);
  const collab = createUnusedCollab(documents);
  const images = createImagesService({ db, documents });
  const app = createApp({
    appOrigin: 'http://localhost:4200',
    auth,
    documents,
    folders: createFoldersService(db),
    collab,
    images,
    limits: noRequestLimits,
  });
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
    expect(HealthResponse.parse(await res.json())).toEqual({
      status: 'ok',
      schemaVersion: SCHEMA_VERSION,
    });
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
  const post = (headers: Record<string, string>, body = '{}', path = '/v1/documents') =>
    fetch(`${base}${path}`, {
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
    const path = `/v1/documents/${randomUUID()}/collab-token`;
    const broken = await post(app, '{"title": SECRET', path);
    expect(broken.status).toBe(400);
    expect(await broken.text()).not.toContain('SECRET');
    const large = JSON.stringify({ title: 'a'.repeat(200_000) });
    expect(await read(await post(app, large, path))).toEqual([413, 'bad_request']);
  });

  it('do not read a large document before they know who sends it', async () => {
    const large = JSON.stringify({ title: 'a'.repeat(6_000_000) });
    expect(await read(await post(app, large))).toEqual([401, 'unauthorized']);
  });
});

describe('the request log', () => {
  /** Runs one request and returns its log line. The line is written once the connection is done. */
  const logOf = async (path: string, init?: RequestInit) => {
    const write = vi.spyOn(output, 'write').mockImplementation(() => undefined);
    try {
      const res = await fetch(`${base}${path}`, init);
      await res.text();
      await vi.waitFor(() => expect(write).toHaveBeenCalled());
      const text = write.mock.calls.map(([line]) => line).join('');
      return { res, text, line: JSON.parse(write.mock.calls.at(-1)![0]) };
    } finally {
      write.mockRestore();
    }
  };

  it('ties a line to its answer, and leaves the address out', async () => {
    const { res, text, line } = await logOf('/v1/documents/SECRET-ID?q=SECRET');
    expect(line).toMatchObject({
      event: 'request',
      method: 'GET',
      status: 401,
      requestId: res.headers.get('x-request-id'),
    });
    expect(text).not.toContain('SECRET');
  });

  it('leaves out reset tokens and unknown addresses', async () => {
    const reset = await logOf('/api/auth/reset-password/SECRET?callbackURL=/SECRET');
    expect(reset.line.route).toBe('/api/auth/*path');
    expect(reset.text).not.toContain('SECRET');
    const unknown = await logOf('/v1/SECRET');
    expect(unknown.line).toMatchObject({ status: 404 });
    expect(unknown.text).not.toContain('SECRET');
  });

  it('does not list health checks', async () => {
    const write = vi.spyOn(output, 'write').mockImplementation(() => undefined);
    await (await fetch(`${base}/v1/health`)).text();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});
