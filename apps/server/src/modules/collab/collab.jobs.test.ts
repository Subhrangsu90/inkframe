import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { output } from '../../common/utils/logger';
import { createMergeJob, createMergeRequests, createMergeSweep } from './collab.jobs';

describe('merge jobs', () => {
  const lines: string[] = [];
  beforeEach(() => {
    lines.length = 0;
    vi.spyOn(output, 'write').mockImplementation((line) => void lines.push(line));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('asks once for all edits of some seconds, and again for later ones', async () => {
    vi.useFakeTimers();
    const add = vi.fn(async () => undefined);
    const merges = createMergeRequests({ add }, { delayMs: 5_000 });
    for (let i = 0; i < 20; i++) {
      merges.request('doc-1');
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(add).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(add).toHaveBeenCalledExactlyOnceWith({ documentId: 'doc-1' }, { jobId: 'doc-1' });
    merges.request('doc-1');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(add).toHaveBeenCalledTimes(2);
    merges.request('doc-1');
    merges.close();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(add).toHaveBeenCalledTimes(2);
  });

  it('goes on without Valkey, and says so once', async () => {
    vi.useFakeTimers();
    const add = vi.fn(() => Promise.reject(new Error('down')));
    const merges = createMergeRequests({ add }, { delayMs: 10 });
    for (let i = 0; i < 3; i++) {
      merges.request('doc-1');
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(add).toHaveBeenCalledTimes(3);
    expect(lines).toHaveLength(1);
  });

  it('sweeps every minute, and stops at the first failure', async () => {
    vi.useFakeTimers();
    const findUnmerged = vi.fn(async () => ['doc-1', 'doc-2']);
    const add = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(undefined);
    const sweep = createMergeSweep({ findUnmerged }, { add });
    await sweep.run();
    expect(add).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(add).toHaveBeenCalledTimes(3);
    await sweep.close();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(findUnmerged).toHaveBeenCalledTimes(2);
  });

  it('reports a document that is held back once, as an error', async () => {
    const documentId = randomUUID();
    const held = { status: 'held', reason: 'unknown_type' } as const;
    const merge = vi
      .fn()
      .mockResolvedValueOnce({ ...held, isNew: true })
      .mockResolvedValueOnce({ ...held, isNew: false });
    const job = createMergeJob({ merge });
    await job.run({ documentId });
    await job.run({ documentId });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(documentId);
    expect(lines[0]).toContain('unknown_type');
  });
});
