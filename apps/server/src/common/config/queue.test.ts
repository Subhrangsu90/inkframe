import { randomUUID } from 'node:crypto';
import { Queue, QueueEvents, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';
import { serviceUrl } from '../../test/services';
import { createValkey } from './queue';

const url = serviceUrl('VALKEY_URL');

describe.runIf(url)('the Valkey job queue', () => {
  const connections: Redis[] = [];
  const connect = () => {
    const connection = createValkey(url!);
    connections.push(connection);
    return connection;
  };
  afterAll(() => Promise.all(connections.map((c) => c.quit())));

  it('never evicts jobs when memory runs short', async () => {
    const [, policy] = (await connect().config('GET', 'maxmemory-policy')) as [string, string];
    expect(policy).toBe('noeviction');
  });

  it('runs a job from start to finish', async () => {
    const name = `test-${randomUUID()}`;
    const queue = new Queue(name, { connection: connect() });
    const events = new QueueEvents(name, { connection: connect() });
    const worker = new Worker(name, async (job) => `done ${job.data.documentId}`, {
      connection: connect(),
    });
    try {
      await events.waitUntilReady();
      const job = await queue.add('merge', { documentId: 'doc-1' });
      await expect(job.waitUntilFinished(events, 10_000)).resolves.toBe('done doc-1');
    } finally {
      await worker.close();
      await events.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });
});
