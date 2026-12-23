import { DrizzleQueryError } from 'drizzle-orm/errors';
import express, { Router } from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../middleware/error.middleware';
import { requestLog } from '../middleware/request-log.middleware';
import ApiError from './api-error';
import { captureConsole, log, output } from './logger';

const lines: string[] = [];
beforeEach(() => {
  lines.length = 0;
  vi.spyOn(output, 'write').mockImplementation((line) => void lines.push(line));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** What a failed insert looks like: the message and `params` hold the title. */
const failedQuery = () => {
  const cause = Object.assign(new Error('value SECRET is too long'), {
    code: '22001',
    table: 'documents',
    detail: 'Failing row contains (SECRET).',
  });
  return new DrizzleQueryError('insert into documents', ['SECRET'], cause);
};

describe('log', () => {
  it('writes one line of JSON', () => {
    log.info('request', { method: 'GET', status: 200 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/\n$/);
    expect(JSON.parse(lines[0]!)).toMatchObject({
      level: 'info',
      event: 'request',
      method: 'GET',
      status: 200,
    });
  });

  it('accepts only a text written in the code', () => {
    const title = String('SECRET');
    // @ts-expect-error A value may not be mixed into the text.
    log.info(`renamed to ${title}`);
    // @ts-expect-error Only the listed fields exist.
    log.info('renamed', { title });
  });

  it('keeps the type, code and place of an error, but not its values', () => {
    log.error('request failed', { error: failedQuery() });
    expect(lines[0]).not.toContain('SECRET');
    const { error } = JSON.parse(lines[0]!);
    expect(error).toMatchObject({
      type: 'DrizzleQueryError',
      cause: { type: 'Error', code: '22001', table: 'documents' },
    });
    expect(error.stack[0]).toContain('logger.test.ts');
  });

  it('is not fooled by a message that looks like a stack', () => {
    log.error('request failed', { error: new Error('a\n    at SECRET\n    at SECRET') });
    const changed = new Error('at SECRET');
    changed.message = 'something else';
    log.error('request failed', { error: changed });
    log.error('request failed', { error: 'SECRET' });
    log.error('request failed', { error: Object.assign(new Error(), { code: 'a SECRET' }) });
    expect(lines).toHaveLength(4);
    expect(lines.join('')).not.toContain('SECRET');
  });

  it('shows messages only when NODE_ENV says development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    log.error('request failed', { status: 500, error: new Error('the reason') });
    expect(lines[0]).toContain('request failed status=500');
    expect(lines[0]).toContain('the reason');

    vi.stubEnv('NODE_ENV', undefined);
    log.error('request failed', { error: new Error('SECRET') });
    expect(lines[1]).not.toContain('SECRET');
  });
});

describe('captureConsole', () => {
  it('drops the text a library prints, and keeps where it came from', () => {
    const original = { ...console };
    try {
      captureConsole();
      console.error('Sign-up attempt for SECRET@example.test');
      console.warn('SECRET', failedQuery(), { email: 'SECRET' });
    } finally {
      Object.assign(console, original);
    }
    expect(lines.join('')).not.toContain('SECRET');
    expect(JSON.parse(lines[0]!)).toMatchObject({
      level: 'error',
      event: 'console message',
      error: { type: 'ConsoleMessage' },
    });
    expect(lines[0]).toContain('logger.test.ts');
    expect(JSON.parse(lines[1]!).error.type).toBe('DrizzleQueryError');
  });
});

describe('an error in a request', () => {
  it('is logged without content, under the id the client got', async () => {
    const app = express();
    app.use(requestLog);
    app.get('/fails', () => {
      throw failedQuery();
    });
    app.get('/fails-late', (_req, res) => {
      res.write('half');
      throw failedQuery();
    });
    const things = Router();
    things.post('/:id/trash', () => {
      throw ApiError.notFound();
    });
    app.use('/v1/things', things);
    app.use(errorHandler);
    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const res = await fetch(`${base}/fails`);
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain('SECRET');
      expect(JSON.parse(lines[0]!)).toMatchObject({
        event: 'request failed',
        requestId: res.headers.get('x-request-id'),
      });

      // The pattern of the route, not the address that was asked for.
      lines.length = 0;
      await fetch(`${base}/v1/things/SECRET/trash?q=SECRET`, { method: 'POST' });
      await vi.waitFor(() => expect(lines).toHaveLength(1));
      expect(JSON.parse(lines[0]!)).toMatchObject({ route: '/v1/things/:id/trash', status: 404 });

      // Nothing may be printed by Express itself either.
      const printed = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await expect(fetch(`${base}/fails-late`).then((r) => r.text())).rejects.toThrow();
      expect(printed).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(lines.at(-1)).toContain('"aborted":true'));
      expect(lines.join('')).not.toContain('SECRET');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
