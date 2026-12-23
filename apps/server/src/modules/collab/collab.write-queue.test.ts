import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { output } from '../../common/utils/logger';
import { DocumentGoneError, type NewUpdate } from './collab.repository';
import { createWriteQueue } from './collab.write-queue';

const edit = (value: number, userId = 'alice'): NewUpdate => ({
  userId,
  update: Uint8Array.of(value),
});
const values = (updates: NewUpdate[]) => updates.map(({ update }) => update[0]);

/** Follows a promise without waiting for it. */
const follow = (promise: Promise<void>) => {
  const state = { is: 'waiting' };
  promise.then(
    () => (state.is = 'saved'),
    () => (state.is = 'refused'),
  );
  return state;
};

const store = vi.fn<(documentId: string, updates: NewUpdate[]) => Promise<void>>();
const lines: string[] = [];
const events = () => lines.map((line) => JSON.parse(line).event as string);

beforeEach(() => {
  vi.useFakeTimers();
  store.mockReset().mockResolvedValue(undefined);
  lines.length = 0;
  vi.spyOn(output, 'write').mockImplementation((line) => void lines.push(line));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the write queue', () => {
  it('stores the edits of a short moment together and in order', async () => {
    const queue = createWriteQueue({ store });
    const saved = [
      queue.add('doc', edit(1)),
      queue.add('doc', edit(2, 'bob')),
      queue.add('doc', edit(3)),
    ];
    await vi.advanceTimersByTimeAsync(199);
    expect(store).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all(saved);
    expect(store).toHaveBeenCalledExactlyOnceWith('doc', [edit(1), edit(2, 'bob'), edit(3)]);
  });

  it('can tell when everything that waits is stored', async () => {
    const queue = createWriteQueue({ store });
    expect(await queue.whenStored('doc')).toBeUndefined();
    store.mockRejectedValueOnce(new Error('down'));
    queue.add('doc', edit(1)).catch(() => undefined);
    const all = follow(queue.whenStored('doc'));
    await vi.advanceTimersByTimeAsync(200);
    expect(all.is).toBe('waiting');
    await vi.advanceTimersByTimeAsync(400);
    expect(all.is).toBe('saved');

    store.mockRejectedValueOnce(new DocumentGoneError());
    queue.add('doc', edit(2)).catch(() => undefined);
    const lost = follow(queue.whenStored('doc'));
    await vi.advanceTimersByTimeAsync(200);
    expect(lost.is).toBe('refused');
  });

  it('says saved only after the database has answered', async () => {
    let answer = () => {};
    store.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const queue = createWriteQueue({ store });
    const first = follow(queue.add('doc', edit(1)));
    await vi.advanceTimersByTimeAsync(10_000);
    // Added while the first is being stored: it belongs to the next write.
    const second = follow(queue.add('doc', edit(2)));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(store).toHaveBeenCalledTimes(1);
    expect([first.is, second.is]).toEqual(['waiting', 'waiting']);

    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect([first.is, second.is]).toEqual(['saved', 'waiting']);
    await vi.advanceTimersByTimeAsync(200);
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(second.is).toBe('saved');
    expect(store.mock.calls.map(([, updates]) => values(updates))).toEqual([[1], [2]]);
  });

  it('keeps a copy, as the network layer may use its buffer again', async () => {
    const queue = createWriteQueue({ store });
    const buffer = Uint8Array.of(1);
    void queue.add('doc', { userId: 'alice', update: buffer });
    buffer[0] = 9;
    await vi.advanceTimersByTimeAsync(200);
    expect(values(store.mock.calls[0]![1])).toEqual([1]);
  });

  it('tries again until it works, in the same order, and logs an outage once', async () => {
    store.mockRejectedValue(new Error('connection refused for SECRET'));
    const queue = createWriteQueue({ store });
    const first = follow(queue.add('doc', edit(1)));
    await vi.advanceTimersByTimeAsync(20_000);
    const second = follow(queue.add('doc', edit(2)));
    await vi.advanceTimersByTimeAsync(20_000);
    expect([first.is, second.is]).toEqual(['waiting', 'waiting']);
    // It waits longer each time, but never more than 5 seconds.
    expect(store.mock.calls.length).toBeGreaterThan(8);
    expect(store.mock.calls.length).toBeLessThan(15);
    expect(events()).toEqual(['edits not stored, trying again']);
    expect(lines.join('')).not.toContain('SECRET');

    store.mockResolvedValue(undefined);
    await vi.advanceTimersByTimeAsync(5_000);
    expect([first.is, second.is]).toEqual(['saved', 'saved']);
    expect(values(store.mock.lastCall![1])).toEqual([1, 2]);
    expect(events()).toEqual(['edits not stored, trying again', 'edits are stored again']);
  });

  it('does not let one document hold up another', async () => {
    store.mockImplementation((documentId) =>
      documentId === 'slow' ? new Promise(() => undefined) : Promise.resolve(),
    );
    const queue = createWriteQueue({ store });
    const slow = follow(queue.add('slow', edit(1)));
    const fast = follow(queue.add('fast', edit(2)));
    await vi.advanceTimersByTimeAsync(200);
    expect([slow.is, fast.is]).toEqual(['waiting', 'saved']);
  });

  it('refuses the edits of a document that is gone, and does not try again', async () => {
    store.mockRejectedValueOnce(new DocumentGoneError());
    const queue = createWriteQueue({ store });
    const refused = follow(queue.add('doc', edit(1)));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refused.is).toBe('refused');
    expect(store).toHaveBeenCalledTimes(1);
  });

  it('says when a document is full and when it has room again, and loses nothing', async () => {
    store.mockRejectedValue(new Error('down'));
    const onFullChange = vi.fn();
    const queue = createWriteQueue({ store, onFullChange, maxWaitingBytes: 10 });
    const big = (size: number) => ({ userId: 'alice', update: new Uint8Array(size) });
    const saved = [follow(queue.add('doc', big(10)))];
    expect(queue.isFull('doc')).toBe(false);
    saved.push(follow(queue.add('doc', big(1))), follow(queue.add('doc', big(50))));
    expect(queue.isFull('doc')).toBe(true);
    expect(queue.isFull('other')).toBe(false);
    expect(onFullChange.mock.calls).toEqual([['doc', true]]);

    store.mockResolvedValue(undefined);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(saved.map(({ is }) => is)).toEqual(['saved', 'saved', 'saved']);
    expect(onFullChange.mock.calls).toEqual([
      ['doc', true],
      ['doc', false],
    ]);
    expect(queue.isFull('doc')).toBe(false);
  });

  it('splits a large backlog into several writes', async () => {
    const queue = createWriteQueue({ store });
    const saved = Array.from({ length: 1_200 }, (_, i) => queue.add('doc', edit(i % 256)));
    const large = [1, 2, 3].map(() =>
      queue.add('doc', { userId: 'alice', update: new Uint8Array(1_500_000) }),
    );
    await vi.advanceTimersByTimeAsync(3_000);
    await Promise.all([...saved, ...large]);
    expect(store.mock.calls.map(([, updates]) => updates.length)).toEqual([500, 500, 200, 1, 1, 1]);
  });
});

describe('closing the write queue', () => {
  it('stores what waits at once, also edits that arrive meanwhile', async () => {
    const queue = createWriteQueue({ store });
    const saved = [follow(queue.add('a', edit(1))), follow(queue.add('b', edit(2)))];
    const closed = queue.close();
    saved.push(follow(queue.add('a', edit(3))));
    await vi.advanceTimersByTimeAsync(5);
    await expect(closed).resolves.toBe(true);
    expect(saved.map(({ is }) => is)).toEqual(['saved', 'saved', 'saved']);
    await expect(queue.add('a', edit(4))).rejects.toThrow('closed');
  });

  it('gives up after its time, and says so instead of confirming', async () => {
    store.mockRejectedValue(new Error('down'));
    const queue = createWriteQueue({ store });
    const lost = follow(queue.add('doc', edit(1)));
    const closed = queue.close(1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(closed).resolves.toBe(false);
    expect(lost.is).toBe('refused');
    expect(events()).toContain('server stopped with edits not stored');
    const calls = store.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(store).toHaveBeenCalledTimes(calls);
  });

  it('has nothing to wait for when it is empty', async () => {
    await expect(createWriteQueue({ store }).close()).resolves.toBe(true);
  });
});
