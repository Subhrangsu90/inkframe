import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serviceUrl } from '../../test/services';
import { createStorage, type Storage } from './storage';

const url = serviceUrl('STORAGE_URL');
const ORIGIN = 'http://localhost:4300';

it('is undefined without settings', () => {
  expect(createStorage({ STORAGE_REGION: 'us-east-1' })).toBeUndefined();
});

describe.runIf(url)('file storage', () => {
  let storage: Storage;
  const keys: string[] = [];
  const newKey = () => {
    const key = `images/${randomUUID()}`;
    keys.push(key);
    return key;
  };
  const file = new TextEncoder().encode('0123456789');
  beforeAll(async () => {
    storage = createStorage({
      STORAGE_URL: url,
      STORAGE_REGION: 'us-east-1',
      STORAGE_ACCESS_KEY_ID: process.env['STORAGE_ACCESS_KEY_ID'],
      STORAGE_SECRET_ACCESS_KEY: process.env['STORAGE_SECRET_ACCESS_KEY'],
    })!;
    await storage.prepare(ORIGIN);
    // The bucket is there now.
    await storage.prepare(ORIGIN);
  });
  afterAll(() => Promise.all(keys.map((key) => storage.remove(key))));

  it('takes one file of the promised size and type, once', async () => {
    const key = newKey();
    const { url, headers } = await storage.uploadAddress(key, { type: 'image/png', size: 10 });
    const put = async (body: Uint8Array<ArrayBuffer>, extra = {}) =>
      (await fetch(url, { method: 'PUT', body, headers: { ...headers, ...extra } })).status;
    expect(await put(file.slice(1))).toBe(403);
    expect(await put(file, { 'content-type': 'text/html' })).toBe(403);
    expect(await storage.readStart(key, 4)).toBeNull();
    expect(await put(file)).toBe(200);
    // It was checked by then, so it may not be replaced.
    expect(await put(file)).toBe(412);
    const start = await storage.readStart(key, 4);
    expect(start).toEqual({ start: file.slice(0, 4), size: 10 });
  });

  it('gives a file only to a signed address, as the type that was found', async () => {
    const key = newKey();
    await storage.put(key, file, 'text/html');
    expect((await fetch(`${url}/${key}`)).status).toBe(403);
    const response = await fetch(await storage.downloadAddress(key, 'image/png'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(file);
    await storage.remove(key);
    await storage.remove(key);
    expect(await storage.readStart(key, 4)).toBeNull();
  });

  it('lets only pages of the app send files', async () => {
    const { url } = await storage.uploadAddress(newKey(), { type: 'image/png', size: 10 });
    const ask = async (origin: string) =>
      (
        await fetch(url, {
          method: 'OPTIONS',
          headers: {
            origin,
            'access-control-request-method': 'PUT',
            'access-control-request-headers': 'content-type,if-none-match',
          },
        })
      ).headers.get('access-control-allow-origin');
    expect(await ask(ORIGIN)).toBe(ORIGIN);
    expect(await ask('https://example.com')).toBeNull();
  });
});
