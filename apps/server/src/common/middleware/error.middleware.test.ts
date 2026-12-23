import { ErrorBody } from '@inkframe/contracts';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import ApiError from '../utils/api-error';
import { output } from '../utils/logger';
import { errorHandler, notFound } from './error.middleware';

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.get('/refused', () => {
    throw ApiError.forbidden('Ask the owner for access.', 'no_access');
  });
  app.get('/invalid', async () => {
    throw ApiError.badRequest('The request is not valid.', ['title is too long']);
  });
  app.get('/crash', () => {
    throw new Error('password=hunter2');
  });
  app.use(notFound);
  app.use(errorHandler);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const get = async (path: string) => {
  const res = await fetch(`${base}${path}`);
  return { status: res.status, body: ErrorBody.parse(await res.json()) };
};

describe('errorHandler', () => {
  it('sends the status, code and message of an ApiError', async () => {
    expect(await get('/refused')).toEqual({
      status: 403,
      body: { code: 'no_access', message: 'Ask the owner for access.' },
    });
  });

  it('sends details, also from an async handler', async () => {
    expect(await get('/invalid')).toEqual({
      status: 400,
      body: {
        code: 'bad_request',
        message: 'The request is not valid.',
        details: ['title is too long'],
      },
    });
  });

  it('hides the message of any other error, and logs it', async () => {
    const log = vi.spyOn(output, 'write').mockImplementation(() => undefined);
    const { status, body } = await get('/crash');
    expect(status).toBe(500);
    expect(body).toEqual({ code: 'internal', message: 'Something went wrong on the server.' });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('answers 404 when no route matched', async () => {
    expect(await get('/nothing')).toMatchObject({ status: 404, body: { code: 'not_found' } });
  });
});
