import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { serviceUrl } from '../../test/services';
import { createValkey } from '../config/queue';
import { createJobQueue, defineJob, runJobs } from './jobs';
import { output } from './logger';

const url = serviceUrl('VALKEY_URL');

describe.runIf(url)('background jobs', () => {
  const lines: string[] = [];
  const events = () => lines.map((line) => JSON.parse(line).event as string);
  const cleanUp: (() => Promise<unknown>)[] = [];

  beforeEach(() => {
    lines.length = 0;
    vi.spyOn(output, 'write').mockImplementation((line) => void lines.push(line));
  });
  afterEach(async () => {
    for (const step of cleanUp.splice(0).reverse()) await step();
    vi.restoreAllMocks();
  });

  /** One kind of job on a queue of its own, which is removed afterwards. */
  const setUp = (run: (data: { documentId: string }) => Promise<void>) => {
    const connection = createValkey(url!);
    const job = defineJob({
      name: `test-${randomUUID()}`,
      data: z.object({ documentId: z.string() }),
      run,
    });
    const queue = createJobQueue(job, connection);
    const raw = new Queue(job.name, { connection });
    cleanUp.push(
      async () => connection.disconnect(),
      async () => {
        await raw.obliterate({ force: true });
        await raw.close();
        await queue.close();
      },
    );
    const start = async () => {
      const running = runJobs([job], connection);
      cleanUp.push(running.close);
      await running.ready();
      return running;
    };
    return { job, queue, raw, connection, start };
  };

  it('runs a job, and leaves nothing behind in Valkey', async () => {
    const run = vi.fn(async () => undefined);
    const { queue, raw, start } = setUp(run);
    await start();
    await queue.add({ documentId: 'doc-1' });
    await vi.waitFor(() => expect(events()).toContain('job done'), 5_000);
    expect(run).toHaveBeenCalledExactlyOnceWith({ documentId: 'doc-1' });
    expect(await raw.getJobCounts('completed', 'failed')).toEqual({ completed: 0, failed: 0 });
  });

  it('keeps one waiting job for an id, and accepts the id again afterwards', async () => {
    const run = vi.fn(async () => undefined);
    const { queue, start } = setUp(run);
    await queue.add({ documentId: 'doc-1' }, { jobId: 'doc-1' });
    await queue.add({ documentId: 'doc-1' }, { jobId: 'doc-1' });
    await start();
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1), 5_000);
    await vi.waitFor(() => expect(events()).toContain('job done'), 5_000);
    await vi.waitFor(async () => {
      await queue.add({ documentId: 'doc-1' }, { jobId: 'doc-1' });
      expect(run).toHaveBeenCalledTimes(2);
    }, 5_000);
  });

  it('refuses data that could be document content', async () => {
    const { queue, raw } = setUp(async () => undefined);
    await expect(queue.add({ documentId: 'My secret letter' })).rejects.toThrow();
    expect(await raw.count()).toBe(0);
  });

  it('tries again after a failure, and stores no error text in Valkey or the log', async () => {
    let calls = 0;
    const { queue, raw, start } = setUp(async () => {
      calls++;
      if (calls === 1) throw new Error('could not merge SECRET');
    });
    await start();
    await queue.add({ documentId: 'doc-1' }, { jobId: 'doc-1' });

    await vi.waitFor(async () => expect(await raw.getDelayedCount()).toBe(1), 5_000);
    const stored = JSON.stringify(await raw.getJob('doc-1'));
    expect(stored).toContain('see the log');
    expect(stored).not.toContain('SECRET');

    await vi.waitFor(() => expect(events()).toContain('job done'), 8_000);
    expect(calls).toBe(2);
    expect(events()).toEqual(['job attempt failed', 'job done']);
    expect(lines.join('')).not.toContain('SECRET');
  }, 15_000);

  it('gives up at once on data it does not know, for example from an older version', async () => {
    const run = vi.fn(async () => undefined);
    const { job, raw, start } = setUp(run);
    await start();
    await raw.add(job.name, { id: 1 }, { attempts: 5, removeOnFail: true });
    await vi.waitFor(() => expect(events()).toContain('job gave up'), 5_000);
    expect(events()).toEqual(['job attempt failed', 'job gave up']);
    expect(run).not.toHaveBeenCalled();
  });

  it('finishes the job in progress before it closes', async () => {
    let finish = () => {};
    let done = false;
    const { queue, start } = setUp(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      done = true;
    });
    const running = await start();
    await queue.add({ documentId: 'doc-1' });
    await vi.waitFor(async () => expect(finish.toString()).not.toBe('() => {}'), 5_000);
    setTimeout(() => finish(), 200);
    await running.close();
    expect(done).toBe(true);
  });
});

describe('adding a job while Valkey is down', () => {
  it('fails after a moment instead of waiting', async () => {
    vi.spyOn(output, 'write').mockImplementation(() => undefined);
    // Nothing listens on port 1.
    const connection: Redis = createValkey('redis://127.0.0.1:1');
    const job = defineJob({ name: 'test-down', data: z.object({}), run: async () => undefined });
    const queue = createJobQueue(job, connection, { timeoutMs: 300 });
    await expect(queue.add({})).rejects.toThrow('Valkey did not answer in time');
    connection.disconnect();
    vi.restoreAllMocks();
  });
});
