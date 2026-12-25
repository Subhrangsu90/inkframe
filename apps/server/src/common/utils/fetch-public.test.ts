import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { fetchPublic, isPublicAddress } from './fetch-public';

describe('isPublicAddress', () => {
  it.each(['1.1.1.1', '8.8.8.8', '172.32.0.1', '2606:4700:4700::1111'])('%s is public', (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });

  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    // Where cloud hosts keep the settings and keys of a server.
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '64:ff9b::7f00:1',
    'fc00::1',
    'fe80::1',
    '2002:7f00:1::',
    '2001:db8::1',
    'not an address',
  ])('%s is not', (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });
});

describe('fetchPublic', () => {
  let server: Server | undefined;
  afterEach(() => server?.close());
  const listen = async (answer: RequestListener): Promise<string> => {
    server = createServer(answer);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    return `http://localhost:${(server.address() as AddressInfo).port}`;
  };
  /** The test server is on this computer, so the checks are off for it. */
  const local = { maxBytes: 100, isAllowed: () => true, anyPort: true };

  it('gets a file, and sends nothing about the person', async () => {
    let headers: object = {};
    const base = await listen((req, res) => {
      headers = req.headers;
      res.end('hello');
    });
    const file = await fetchPublic(`${base}/a.png`, local);
    expect(Buffer.from(file).toString()).toBe('hello');
    expect(Object.keys(headers).sort()).toEqual([
      'accept',
      'accept-encoding',
      'connection',
      'host',
      'user-agent',
    ]);
  });

  it('never connects to an address that is not public', async () => {
    let asked = 0;
    const base = await listen((_req, res) => {
      asked++;
      res.end('secret');
    });
    const { port } = new URL(base);
    for (const host of ['localhost', '127.0.0.1', '[::1]', '2130706433', '0x7f.1']) {
      await expect(
        fetchPublic(`http://${host}:${port}/`, { maxBytes: 100, anyPort: true }),
      ).rejects.toThrow();
    }
    expect(asked).toBe(0);
  });

  it('checks the address again after a redirect', async () => {
    const paths: string[] = [];
    const base = await listen((req, res) => {
      paths.push(req.url ?? '');
      res.writeHead(302, { location: `http://127.0.0.1:${req.socket.localPort}/inside` }).end();
    });
    const isAllowed = (address: string) => address !== '127.0.0.1' || paths.length === 0;
    await expect(fetchPublic(`${base}/a`, { ...local, isAllowed })).rejects.toThrow('public');
    expect(paths).toEqual(['/a']);
  });

  it('follows a few redirects, and not many', async () => {
    const base = await listen((req, res) => {
      const left = Number(req.url!.slice(1));
      if (left) res.writeHead(301, { location: `/${left - 1}` }).end();
      else res.end('there');
    });
    expect((await fetchPublic(`${base}/3`, local)).length).toBe(5);
    await expect(fetchPublic(`${base}/4`, local)).rejects.toThrow('redirects');
  });

  it('stops at a file that is too large, also when the server does not say so', async () => {
    const base = await listen((req, res) => {
      if (req.url === '/said') res.setHeader('content-length', 101);
      res.write('x'.repeat(60));
      res.end('x'.repeat(41));
    });
    await expect(fetchPublic(`${base}/said`, local)).rejects.toThrow('large');
    await expect(fetchPublic(`${base}/quiet`, local)).rejects.toThrow('large');
  });

  it('gives up on a server that does not answer', async () => {
    const base = await listen(() => undefined);
    await expect(fetchPublic(base, { ...local, timeoutMs: 100 })).rejects.toThrow();
    server?.closeAllConnections();
  });

  it.each(['ftp://example.com/a', 'http://a:b@example.com/', 'http://example.com:8080/'])(
    'refuses %s',
    async (address) => {
      await expect(fetchPublic(address, { maxBytes: 100 })).rejects.toThrow('web address');
    },
  );
});
