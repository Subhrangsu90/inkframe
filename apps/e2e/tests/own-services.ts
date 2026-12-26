import { test as base } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { createServer, request } from 'node:http';
import {
  connect,
  createServer as createTcpServer,
  type AddressInfo,
  type Server,
  type Socket,
} from 'node:net';
import { join } from 'node:path';
import { serverEnv, webUrl } from '../settings';

const serverDir = join(import.meta.dirname, '../../server');

const listen = async (server: Server): Promise<number> => {
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  return (server.address() as AddressInfo).port;
};
const freePort = async (): Promise<number> => {
  const server = createTcpServer();
  const port = await listen(server);
  await new Promise((resolve) => server.close(resolve));
  return port;
};

/** Ends both sockets when one ends. */
const linkSockets = (a: Socket, b: Socket, open: Set<Socket>) => {
  for (const socket of [a, b]) {
    open.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => {
      open.delete(socket);
      a.destroy();
      b.destroy();
    });
  }
};

/** The way to a real service, which a test can freeze or cut. The service itself goes on. */
const createGate = async (target: URL) => {
  const open = new Set<Socket>();
  let state: 'open' | 'frozen' | 'cut' = 'open';
  const server = createTcpServer((client) => {
    if (state === 'cut') {
      client.destroy();
      return;
    }
    const service = connect(Number(target.port), target.hostname);
    linkSockets(client, service, open);
    client.on('data', (data) => service.write(data));
    service.on('data', (data) => client.write(data));
    if (state === 'frozen') for (const socket of [client, service]) socket.pause();
  });
  const url = new URL(target);
  url.hostname = 'localhost';
  url.port = String(await listen(server));
  const cut = () => {
    state = 'cut';
    for (const socket of open) socket.destroy();
  };
  return {
    url: url.href,
    /** Connections stay open, but nothing gets through, like a database that hangs. */
    freeze: () => {
      state = 'frozen';
      for (const socket of open) socket.pause();
    },
    cut,
    restore: () => {
      state = 'open';
      for (const socket of open) socket.resume();
    },
    close: () => {
      cut();
      server.close();
    },
  };
};

/** One address for the app that already runs and a server of the test's own. */
const createFront = async (serverPort: number) => {
  const open = new Set<Socket>();
  const portFor = (path = '/') =>
    /^\/(api|v1|collab)(\/|\?|$)/.test(path) ? serverPort : Number(new URL(webUrl).port);
  const front = createServer((incoming, answer) => {
    const { method, url: path, headers } = incoming;
    const outgoing = request(
      { host: 'localhost', port: portFor(path), method, path, headers },
      (response) => {
        answer.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(answer);
      },
    );
    outgoing.on('error', () => {
      if (answer.headersSent) answer.destroy();
      else answer.writeHead(502).end();
    });
    incoming.pipe(outgoing);
  });
  front.on('upgrade', (incoming, client: Socket, head: Buffer) => {
    const service = connect(portFor(incoming.url), 'localhost', () => {
      const lines = [`${incoming.method} ${incoming.url} HTTP/1.1`];
      for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
        lines.push(`${incoming.rawHeaders[i]}: ${incoming.rawHeaders[i + 1]}`);
      }
      service.write(`${lines.join('\r\n')}\r\n\r\n`);
      service.write(head);
      service.pipe(client);
      client.pipe(service);
    });
    linkSockets(client, service, open);
  });
  return {
    url: `http://localhost:${await listen(front)}`,
    close: () => {
      for (const socket of open) socket.destroy();
      front.closeAllConnections();
      front.close();
    },
  };
};

interface Process {
  start: () => Promise<void>;
  /** At once, as in a crash: it can't finish or store anything. */
  kill: () => void;
}

export interface OwnServices {
  /** The app's address, with this test's own server behind it. */
  url: string;
  web: Process;
  /** Not started by itself. */
  worker: Process;
  /** Between the web process and Postgres. */
  database: Pick<Awaited<ReturnType<typeof createGate>>, 'freeze' | 'restore'>;
  /** Between both processes and Valkey. */
  valkey: Pick<Awaited<ReturnType<typeof createGate>>, 'cut' | 'restore'>;
}

/** Services a test may break without disturbing the other tests. */
export const test = base.extend<{ own: OwnServices }>({
  // Playwright needs the braces, also for a fixture that uses no other one.
  // eslint-disable-next-line no-empty-pattern
  own: async ({}, use, testInfo) => {
    const port = await freePort();
    const front = await createFront(port);
    const app = await createGate(new URL(serverEnv.DATABASE_URL));
    const system = await createGate(new URL(serverEnv.DATABASE_SYSTEM_URL));
    // A job queue of its own: another test's worker must not do this one's work.
    const valkeyUrl = new URL(serverEnv.VALKEY_URL);
    valkeyUrl.pathname = `/${2 + (testInfo.parallelIndex % 14)}`;
    const valkey = await createGate(valkeyUrl);

    const processes: ChildProcess[] = [];
    const define = (name: 'web' | 'worker', env: object, isUp: () => Promise<boolean>): Process => {
      let child: ChildProcess | undefined;
      return {
        start: async () => {
          const log = openSync(testInfo.outputPath(`${name}.log`), 'a');
          child = spawn(process.execPath, ['--import', 'tsx', `src/${name}.ts`], {
            cwd: serverDir,
            env: {
              ...process.env,
              ...serverEnv,
              VALKEY_URL: valkey.url,
              // Only one address may send files to the bucket, and that is the shared app's.
              STORAGE_URL: undefined,
              STORAGE_ACCESS_KEY_ID: undefined,
              STORAGE_SECRET_ACCESS_KEY: undefined,
              ...env,
            },
            stdio: ['ignore', log, log],
          });
          closeSync(log);
          processes.push(child);
          await base.expect.poll(isUp, { timeout: 60_000 }).toBe(true);
        },
        kill: () => void child?.kill('SIGKILL'),
      };
    };
    const web = define(
      'web',
      {
        PORT: String(port),
        APP_ORIGIN: front.url,
        DATABASE_URL: app.url,
        DATABASE_SYSTEM_URL: system.url,
      },
      () =>
        fetch(`http://localhost:${port}/v1/health`).then(
          (response) => response.ok,
          () => false,
        ),
    );
    // Has no address to ask. What it does shows in the database.
    const worker = define('worker', {}, async () => true);

    try {
      await web.start();
      await use({
        url: front.url,
        web,
        worker,
        database: {
          freeze: () => [app, system].forEach((gate) => gate.freeze()),
          restore: () => [app, system].forEach((gate) => gate.restore()),
        },
        valkey,
      });
    } finally {
      for (const child of processes) child.kill('SIGKILL');
      for (const part of [front, app, system, valkey]) part.close();
    }
  },
});
