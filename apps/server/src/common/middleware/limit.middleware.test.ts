import { ErrorBody } from '@nib0/contracts';
import express, { type RequestHandler } from 'express';
import type { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { serviceUrl } from '../../test/services';
import { createValkey } from '../config/queue';
import { output } from '../utils/logger';
import { errorHandler } from './error.middleware';
import { createLimit, createRequestLimits } from './limit.middleware';

const valkeyUrl = serviceUrl('VALKEY_URL');

const servers: Server[] = [];
afterAll(() => {
  for (const server of servers) server.close();
});

/** Answers 200 to all that the limits let through. The header is the person. */
const start = async (...limits: RequestHandler[]) => {
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    req.user = { id: req.get('x-test-user')!, name: 'Test', email: 'test@example.test' };
    next();
  });
  app.use(...limits, (_req, res) => void res.json({}));
  app.use(errorHandler);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  servers.push(server);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return (person: string, method = 'POST', body?: object) =>
    fetch(base, {
      method,
      headers: { 'x-test-user': person, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
};

describe.runIf(valkeyUrl)('limits on requests', () => {
  let valkey: Redis;
  beforeAll(async () => {
    valkey = createValkey(valkeyUrl!, { failFast: true });
    await valkey.ping();
  });
  afterAll(() => valkey.disconnect());

  // A long time, so that no test runs into the next period.
  const limit = (max: number) => ({ name: `test-${randomUUID()}`, max, seconds: 1_000_000_000 });

  it('refuses what is over the limit and says when to come back', async () => {
    const send = await start(createLimit(valkey, limit(3)));
    const alice = randomUUID();
    // At the same time, so that two requests can't both be the third.
    const answers = await Promise.all([1, 2, 3, 4, 5].map(() => send(alice)));
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 200, 200, 429, 429]);
    const refused = answers.find(({ status }) => status === 429)!;
    expect(ErrorBody.parse(await refused.json()).code).toBe('too_many_requests');
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    // Each person has their own.
    expect((await send(randomUUID())).status).toBe(200);
  });

  it('starts again in the next period, and leaves nothing in Valkey for good', async () => {
    const name = `test-${randomUUID()}`;
    const send = await start(createLimit(valkey, { name, max: 1, seconds: 60 }));
    const alice = randomUUID();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-01-01T00:00:45Z'));
    expect((await send(alice)).status).toBe(200);
    const refused = await send(alice);
    expect([refused.status, refused.headers.get('retry-after')]).toEqual([429, '15']);
    clock.mockReturnValue(Date.parse('2026-01-01T00:01:00Z'));
    expect((await send(alice)).status).toBe(200);
    clock.mockRestore();
    const keys = await valkey.keys(`limit:${name}:*`);
    expect(keys).toHaveLength(2);
    for (const key of keys) expect(await valkey.ttl(key)).not.toBe(-1);
  });

  it('counts changes, and content only when there is some', async () => {
    const limits = createRequestLimits(valkey);
    const alice = randomUUID();
    const status = async (answer: Promise<Response>) => (await answer).status;
    /** In parts, because one server doesn't accept hundreds of connections at once. */
    const repeat = async (times: number, send: () => Promise<Response>) => {
      for (let sent = 0; sent < times; sent += 30) {
        await Promise.all(Array.from({ length: 30 }, send));
      }
    };
    // So that a new minute doesn't begin in the middle.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const change = await start(...limits.changes);
    await repeat(210, () => change(alice));
    expect(
      (await Promise.all(Array.from({ length: 30 }, () => change(alice)))).every(({ ok }) => ok),
    ).toBe(true);
    expect(await status(change(alice))).toBe(429);
    expect(await status(change(alice, 'GET'))).toBe(200);

    const create = await start(...limits.newContent);
    const copy = await start(...limits.duplicates);
    await repeat(30, () => create(alice, 'POST', { content: {} }));
    expect(await status(create(alice, 'POST', { content: {} }))).toBe(429);
    expect(await status(copy(alice))).toBe(429);
    expect(await status(create(alice, 'POST', { title: 'Empty' }))).toBe(200);
    clock.mockRestore();
  });
});

describe('limits without Valkey', () => {
  it('let requests through at once', async () => {
    const multi = vi.fn();
    const send = await start(
      createLimit({ status: 'reconnecting', multi } as never, { name: 'x', max: 0, seconds: 60 }),
    );
    expect((await send('alice')).status).toBe(200);
    expect(multi).not.toHaveBeenCalled();
  });

  it('let a request through when it could not be counted', async () => {
    const log = vi.spyOn(output, 'write').mockImplementation(() => undefined);
    const failed = { exec: () => Promise.reject(new Error('timeout')) };
    const chain = { incr: () => ({ expire: () => failed }) };
    const send = await start(
      createLimit({ status: 'ready', multi: () => chain } as never, {
        name: 'x',
        max: 0,
        seconds: 60,
      }),
    );
    expect((await send('alice')).status).toBe(200);
    log.mockRestore();
  });
});
