import { Queue, UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { log } from './logger';

/**
 * Jobs carry only ids, storage keys and numbers, never document content
 * (product plan, 4.4 and 9.3). A text with a space or a line break is refused.
 */
const JobData = z.record(
  z.string(),
  z.union([z.string().regex(/^[\w./:-]{1,200}$/), z.number(), z.boolean()]),
);
type JobData = z.infer<typeof JobData>;

/** One kind of background job. Lives in a module's <name>.jobs.ts. */
interface JobDefinition<T extends JobData = JobData> {
  /** Also the name of its queue, so a slow kind never holds up another. */
  name: string;
  data: z.ZodType<T>;
  /** Can run more than once for one job, so doing it twice must be harmless. */
  run(data: T): Promise<void>;
  /** How many run at the same time in one worker process. */
  concurrency?: number;
}

/** Keeps the type of `data` in `run`. */
const defineJob = <T extends JobData>(job: JobDefinition<T>): JobDefinition<T> => job;

interface AddOptions {
  /** While a job with this id waits or runs, adding it again does nothing. */
  jobId?: string;
  /** Milliseconds to wait before it runs. */
  delay?: number;
}

const ATTEMPTS = 5;
const ADD_TIMEOUT_MS = 5_000;

/**
 * Adds jobs of one kind. While Valkey is down `add` fails after a few seconds
 * instead of waiting, so whoever calls it must be able to go on without the job.
 */
const createJobQueue = <T extends JobData>(
  job: JobDefinition<T>,
  connection: Redis,
  { timeoutMs = ADD_TIMEOUT_MS }: { timeoutMs?: number } = {},
) => {
  const queue = new Queue(job.name, {
    connection,
    defaultJobOptions: {
      attempts: ATTEMPTS,
      backoff: { type: 'exponential', delay: 1_000 },
      // A finished job that stays would block a new one with the same id. The
      // log says what failed.
      removeOnComplete: true,
      removeOnFail: true,
    },
  });
  queue.on('error', (error) => log.warn('job queue error', { job: job.name, error }));

  const add = async (data: T, options: AddOptions = {}): Promise<void> => {
    const safe = JobData.parse(job.data.parse(data));
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Valkey did not answer in time')), timeoutMs);
    });
    try {
      await Promise.race([queue.add(job.name, safe, options), timeout]);
    } finally {
      clearTimeout(timer);
    }
  };

  return { add, close: () => queue.close() };
};

/** Runs every kind of job given. `close` lets the ones in progress finish. */
const runJobs = (jobs: JobDefinition[], connection: Redis) => {
  const workers = jobs.map((job) => {
    const worker = new Worker(
      job.name,
      async ({ id, data, attemptsMade }) => {
        const attempt = attemptsMade + 1;
        const start = performance.now();
        try {
          const parsed = job.data.safeParse(data);
          // Trying again can't help, so it fails for good at once.
          if (!parsed.success) throw new UnrecoverableError('invalid job data');
          await job.run(parsed.data);
          const ms = Math.round(performance.now() - start);
          log.info('job done', { job: job.name, jobId: id, attempt, ms });
        } catch (error) {
          log.warn('job attempt failed', { job: job.name, jobId: id, attempt, error });
          // BullMQ stores the message and stack in Valkey, and they can hold
          // document content. It gets an error without either.
          const safe =
            error instanceof UnrecoverableError
              ? new UnrecoverableError('failed, see the log')
              : new Error('failed, see the log');
          safe.stack = safe.message;
          throw safe;
        }
      },
      { connection, concurrency: job.concurrency ?? 1 },
    );
    worker.on('error', (error) => log.warn('worker error', { job: job.name, error }));
    worker.on('failed', (failed) => {
      // Set only when no attempt is left.
      if (failed && !failed.finishedOn) return;
      log.error('job gave up', {
        job: job.name,
        jobId: failed?.id,
        attempt: failed?.attemptsMade,
      });
    });
    return worker;
  });

  return {
    ready: () => Promise.all(workers.map((worker) => worker.waitUntilReady())),
    close: () => Promise.all(workers.map((worker) => worker.close())),
  };
};

export { createJobQueue, defineJob, runJobs };
export type { JobDefinition };
