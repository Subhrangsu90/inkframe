import { z } from 'zod';
import { defineJob, type createJobQueue } from '../../common/utils/jobs';
import { log } from '../../common/utils/logger';
import type { CollabRepository } from './collab.repository';

const MergeJobData = z.object({ documentId: z.uuid() });
type MergeJobData = z.infer<typeof MergeJobData>;
type MergeQueue = Pick<ReturnType<typeof createJobQueue<MergeJobData>>, 'add'>;

/** Merges a document's waiting edits and refreshes its JSON copy (product plan, section 4.4). */
const createMergeJob = (repository: Pick<CollabRepository, 'merge'>) =>
  defineJob({
    name: 'merge-document',
    data: MergeJobData,
    concurrency: 2,
    run: async ({ documentId }) => {
      const result = await repository.merge(documentId);
      // Someone has to look at it. Nothing is lost: its edits stay as they are.
      if (result.status === 'held' && result.isNew) {
        log.error('document held back, it is not valid', { documentId, reason: result.reason });
      }
    },
  });

/** The document is the job's id, so only one waits for each document. */
const addMerge = (queue: MergeQueue, documentId: string): Promise<void> =>
  queue.add({ documentId }, { jobId: documentId });

/**
 * For the web process: asks for a merge some seconds after an edit was stored,
 * once for all the edits in between. It may fail or be lost in a restart,
 * because the worker's sweep finds the document again.
 */
const createMergeRequests = (queue: MergeQueue, { delayMs = 5_000 } = {}) => {
  const timers = new Map<string, NodeJS.Timeout>();
  let failing = false;

  const send = async (documentId: string): Promise<void> => {
    timers.delete(documentId);
    try {
      await addMerge(queue, documentId);
      failing = false;
    } catch (error) {
      if (!failing) log.warn('merge not queued, the worker will find it', { documentId, error });
      failing = true;
    }
  };

  return {
    request: (documentId: string): void => {
      if (timers.has(documentId)) return;
      timers.set(
        documentId,
        setTimeout(() => void send(documentId), delayMs),
      );
    },
    close: (): void => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    },
  };
};

/**
 * For the worker: looks every minute for documents whose edits have waited too
 * long, for example because Valkey was down when they were stored.
 */
const createMergeSweep = (
  repository: Pick<CollabRepository, 'findUnmerged'>,
  queue: MergeQueue,
  { intervalMs = 60_000 } = {},
) => {
  let running: Promise<void> | undefined;

  const sweep = async (): Promise<void> => {
    try {
      // One after another, so it stops at the first failure while Valkey is down.
      for (const documentId of await repository.findUnmerged()) await addMerge(queue, documentId);
    } catch (error) {
      log.warn('looking for unmerged edits failed, trying again', { error });
    }
  };
  const run = (): Promise<void> => (running ??= sweep().finally(() => (running = undefined)));

  const timer = setInterval(() => void run(), intervalMs);
  return {
    run,
    close: async (): Promise<void> => {
      clearInterval(timer);
      await running;
    },
  };
};

export { createMergeJob, createMergeRequests, createMergeSweep };
