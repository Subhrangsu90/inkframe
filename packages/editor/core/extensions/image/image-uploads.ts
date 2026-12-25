import { ImageStoreError, type ImageProblem, type ImageStore } from './image-store';

/** An image this editor adds. It exists only in memory until the store has it. */
export interface Upload {
  /** A file, or the address of an image on the web. */
  readonly source: Blob | string;
  readonly state: 'sending' | 'failed' | 'done';
  /** From 0 to 1. Null while nobody knows. */
  readonly progress: number | null;
  readonly problem: ImageProblem | null;
  /** An address of the file in memory, to show it at once. */
  readonly preview: string | null;
}

/** The images one editor sends to the store, and what became of them. */
export class ImageUploads {
  private readonly uploads = new Map<string, Upload>();
  private readonly watchers = new Set<(id: string | null) => void>();
  private readonly stop = new AbortController();

  constructor(readonly store: ImageStore) {
    // Those that failed without a connection start again when it is back.
    globalThis.addEventListener?.(
      'online',
      () => {
        for (const [id, { problem }] of this.uploads) if (problem === 'failed') this.send(id);
      },
      { signal: this.stop.signal },
    );
  }

  get(id: string): Upload | undefined {
    return this.uploads.get(id);
  }

  /** Called with the id of each upload that changes, or null for all. Returns what ends it. */
  watch(watcher: (id: string | null) => void): () => void {
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  }

  /** Has every image drawn again. */
  redraw(): void {
    this.tell(null);
  }

  /** Begins at once, and returns the id for the document. */
  add(source: Blob | string): string {
    const id = crypto.randomUUID();
    const isFile = typeof source !== 'string';
    const problem = isFile ? this.problemOf(source) : null;
    this.uploads.set(id, {
      source,
      state: problem ? 'failed' : 'sending',
      progress: null,
      problem,
      preview: isFile && !problem ? URL.createObjectURL(source) : null,
    });
    if (!problem) this.send(id);
    return id;
  }

  retry(id: string): void {
    if (this.uploads.get(id)?.state === 'failed') this.send(id);
  }

  /** Whether trying again could help. A file of the wrong type stays that. */
  canRetry(id: string): boolean {
    const { problem } = this.uploads.get(id) ?? {};
    return problem === 'failed' || problem === 'not_reachable';
  }

  /** Whether there are images that exist only in this editor. */
  hasUnfinished(): boolean {
    return [...this.uploads.values()].some(({ state }) => state !== 'done');
  }

  destroy(): void {
    this.stop.abort();
    this.watchers.clear();
    for (const { preview } of this.uploads.values()) if (preview) URL.revokeObjectURL(preview);
    this.uploads.clear();
  }

  private problemOf({ type, size }: Blob): ImageProblem | null {
    if (!this.store.types.includes(type)) return 'wrong_type';
    return size > this.store.maxBytes ? 'too_large' : null;
  }

  private change(id: string, change: Partial<Upload>): void {
    const upload = this.uploads.get(id);
    if (!upload) return;
    this.uploads.set(id, { ...upload, ...change });
    this.tell(id);
  }

  private tell(id: string | null): void {
    for (const watcher of [...this.watchers]) watcher(id);
  }

  private async send(id: string): Promise<void> {
    const upload = this.uploads.get(id);
    if (!upload) return;
    const { signal } = this.stop;
    this.change(id, { state: 'sending', progress: null, problem: null });
    try {
      if (typeof upload.source === 'string') await this.store.copy(id, upload.source, { signal });
      else {
        const onProgress = (progress: number) => this.change(id, { progress });
        await this.store.upload(id, upload.source, { signal, onProgress });
      }
      this.change(id, { state: 'done', progress: 1 });
    } catch (error) {
      const problem = error instanceof ImageStoreError ? error.problem : 'failed';
      this.change(id, { state: 'failed', problem });
    }
  }
}
