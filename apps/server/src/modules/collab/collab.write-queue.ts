import { log } from '../../common/utils/logger';
import { DocumentGoneError, type NewUpdate } from './collab.repository';

interface WriteQueueOptions {
  /** Stores all the updates of one document, or none of them. */
  store: (documentId: string, updates: NewUpdate[]) => Promise<void>;
  /**
   * Called with `true` when too much is waiting for a document, and with `false`
   * once most of it is stored. In between, the document must be read-only.
   */
  onFullChange?: (documentId: string, full: boolean) => void;
  /** How long edits are collected before they are stored together. */
  intervalMs?: number;
  /** The longest wait between two attempts while storing fails. */
  maxRetryMs?: number;
  /** The document is full above this many waiting bytes. */
  maxWaitingBytes?: number;
}

interface Waiting extends NewUpdate {
  saved: Promise<void>;
  stored: () => void;
  refused: (error: Error) => void;
}

/** What waits for one document. Exists only while something waits. */
interface DocumentQueue {
  waiting: Waiting[];
  bytes: number;
  full: boolean;
  storing: boolean;
  failures: number;
  timer?: NodeJS.Timeout;
}

const MAX_BATCH_ROWS = 500;
const MAX_BATCH_BYTES = 1_000_000;

/** The oldest updates, at least one. */
const nextBatch = (waiting: Waiting[]): Waiting[] => {
  let bytes = 0;
  let count = 0;
  for (const { update } of waiting) {
    bytes += update.byteLength;
    if (count > 0 && (count === MAX_BATCH_ROWS || bytes > MAX_BATCH_BYTES)) break;
    count++;
  }
  return waiting.slice(0, count);
};

/**
 * Holds edits in memory for a moment, so many small ones become one database
 * write (product plan, section 4.4). Documents don't wait for each other.
 *
 * An edit counts as saved only when `add` resolves. Until then the browser keeps
 * it, so losing this queue loses nothing. Storing is tried again until it works.
 * After a lost connection that can store an edit twice, which is harmless: a Yjs
 * update has no effect the second time.
 */
const createWriteQueue = ({
  store,
  onFullChange,
  intervalMs = 200,
  maxRetryMs = 5_000,
  maxWaitingBytes = 2_000_000,
}: WriteQueueOptions) => {
  const queues = new Map<string, DocumentQueue>();
  let closing = false;
  let stopped = false;
  let whenEmpty: (() => void) | undefined;

  const setFull = (documentId: string, queue: DocumentQueue): void => {
    // Opens again only when half is stored, so it doesn't flicker at the limit.
    const full = queue.bytes > (queue.full ? maxWaitingBytes / 2 : maxWaitingBytes);
    if (full === queue.full) return;
    queue.full = full;
    onFullChange?.(documentId, full);
  };

  const remove = (documentId: string): void => {
    queues.delete(documentId);
    if (queues.size === 0) whenEmpty?.();
  };

  const schedule = (documentId: string, queue: DocumentQueue, delay: number): void => {
    if (stopped || queue.storing || queue.timer) return;
    queue.timer = setTimeout(() => void storeNext(documentId, queue), delay);
  };

  const refuseAll = (documentId: string, queue: DocumentQueue, error: Error): void => {
    clearTimeout(queue.timer);
    const refused = queue.waiting.splice(0);
    queue.bytes = 0;
    setFull(documentId, queue);
    remove(documentId);
    for (const item of refused) item.refused(error);
  };

  const storeNext = async (documentId: string, queue: DocumentQueue): Promise<void> => {
    queue.timer = undefined;
    queue.storing = true;
    const batch = nextBatch(queue.waiting);
    try {
      await store(
        documentId,
        batch.map(({ userId, update }) => ({ userId, update })),
      );
    } catch (error) {
      queue.storing = false;
      if (stopped) return;
      if (error instanceof DocumentGoneError) {
        log.warn('edits refused, the document is gone', { documentId });
        refuseAll(documentId, queue, error);
        return;
      }
      queue.failures++;
      // Once for each outage, not for each attempt.
      if (queue.failures === 1) log.error('edits not stored, trying again', { documentId, error });
      const wait = intervalMs * 2 ** Math.min(queue.failures, 10);
      schedule(documentId, queue, Math.min(wait, closing ? intervalMs : maxRetryMs));
      return;
    }
    queue.storing = false;
    if (stopped) return;

    if (queue.failures > 0) log.info('edits are stored again', { documentId });
    queue.failures = 0;
    queue.waiting.splice(0, batch.length);
    for (const { update } of batch) queue.bytes -= update.byteLength;
    setFull(documentId, queue);
    if (queue.waiting.length > 0) schedule(documentId, queue, closing ? 0 : intervalMs);
    else remove(documentId);
    for (const item of batch) item.stored();
  };

  /**
   * Resolves once the edit is in the database. Rejects if it never will be: the
   * document is gone, or the server stops. Never refuses because the queue is
   * full, since other people may already have received the edit.
   */
  const add = (documentId: string, { userId, update }: NewUpdate): Promise<void> => {
    if (stopped) return Promise.reject(new Error('the write queue is closed'));

    let queue = queues.get(documentId);
    if (!queue) {
      queue = { waiting: [], bytes: 0, full: false, storing: false, failures: 0 };
      queues.set(documentId, queue);
    }
    // A copy, as the network layer may use its buffer again.
    const own = update.slice();
    const { waiting } = queue;
    let stored!: () => void;
    let refused!: (error: Error) => void;
    const saved = new Promise<void>((resolve, reject) => {
      stored = resolve;
      refused = reject;
    });
    waiting.push({ userId, update: own, saved, stored, refused });
    queue.bytes += own.byteLength;
    setFull(documentId, queue);
    schedule(documentId, queue, closing ? 0 : intervalMs);
    return saved;
  };

  /**
   * Resolves once everything that waits for the document now is stored. Rejects
   * if the last of it never will be.
   */
  const whenStored = (documentId: string): Promise<void> =>
    queues.get(documentId)?.waiting.at(-1)?.saved ?? Promise.resolve();

  const isFull = (documentId: string): boolean => queues.get(documentId)?.full ?? false;

  /**
   * Stores everything that waits, for a deploy. Close the live connections first.
   * Returns false if time ran out; those edits are refused, so no browser takes
   * them for saved.
   */
  const close = async (timeoutMs = 10_000): Promise<boolean> => {
    closing = true;
    if (queues.size > 0) {
      let timer: NodeJS.Timeout | undefined;
      const empty = new Promise<void>((resolve) => (whenEmpty = resolve));
      const timeout = new Promise<void>((resolve) => (timer = setTimeout(resolve, timeoutMs)));
      for (const [documentId, queue] of queues) {
        clearTimeout(queue.timer);
        queue.timer = undefined;
        schedule(documentId, queue, 0);
      }
      await Promise.race([empty, timeout]);
      clearTimeout(timer);
    }
    stopped = true;
    const allStored = queues.size === 0;
    for (const [documentId, queue] of queues) {
      log.error('server stopped with edits not stored', { documentId });
      refuseAll(documentId, queue, new Error('the server stopped before the edit was stored'));
    }
    return allStored;
  };

  return { add, isFull, whenStored, close };
};

type WriteQueue = ReturnType<typeof createWriteQueue>;

export { createWriteQueue };
export type { WriteQueue };
