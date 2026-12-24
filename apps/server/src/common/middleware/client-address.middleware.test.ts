import { ErrorBody } from '@inkframe/contracts';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { CLIENT_ADDRESS_HEADER, clientAddress } from './client-address.middleware';
import { errorHandler } from './error.middleware';

const SECRET = 's'.repeat(32);
const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

/** Answers with the headers the rest of the server would see. */
const start = async (originSecret?: string) => {
  const app = express();
  app.use(clientAddress(originSecret));
  app.get('/', (req, res) => void res.json(req.headers));
  app.use(errorHandler);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  servers.push(server);
  return async (headers: Record<string, string>) => {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/`, { headers });
    return { status: response.status, body: (await response.json()) as Record<string, string> };
  };
};

describe('the address of the visitor', () => {
  it('is the first one, seen by the host of the app', async () => {
    const get = await start(SECRET);
    const { body } = await get({
      'x-origin-secret': SECRET,
      'x-forwarded-for': '203.0.113.7, 198.51.100.1, 10.0.0.1',
    });
    expect(body[CLIENT_ADDRESS_HEADER]).toBe('203.0.113.7');
    expect(body['x-origin-secret']).toBeUndefined();
  });

  it('is refused from anyone who does not know the secret', async () => {
    const get = await start(SECRET);
    for (const secret of [undefined, '', 'wrong', `${SECRET}x`]) {
      const { status, body } = await get({
        'x-forwarded-for': '203.0.113.7',
        ...(secret === undefined ? {} : { 'x-origin-secret': secret }),
      });
      expect(status).toBe(403);
      expect(ErrorBody.parse(body).code).toBe('invalid_origin');
    }
  });

  it('cannot be set directly, with or without a secret', async () => {
    const claim = { [CLIENT_ADDRESS_HEADER]: '203.0.113.7' };
    const withSecret = await (await start(SECRET))({ ...claim, 'x-origin-secret': SECRET });
    expect(withSecret.body[CLIENT_ADDRESS_HEADER]).toBeUndefined();
    const without = await (await start())({ ...claim, 'x-forwarded-for': '203.0.113.7' });
    expect(without.status).toBe(200);
    expect(without.body[CLIENT_ADDRESS_HEADER]).toBeUndefined();
  });

  it('is left out when it is not an address', async () => {
    const get = await start(SECRET);
    const { body } = await get({ 'x-origin-secret': SECRET, 'x-forwarded-for': 'made up' });
    expect(body[CLIENT_ADDRESS_HEADER]).toBeUndefined();
  });
});
