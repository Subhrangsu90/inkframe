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

/** How long to wait before asking for the images of other documents again, in seconds. */
const WAITS = [1, 2, 4, 8, 15, 30];
/** The most a store is asked for at once. */
const MAX_LINKS = 100;

/** The images one editor sends to the store, and what became of them. */
export class ImageUploads {
  private readonly uploads = new Map<string, Upload>();
  /** Images of other documents, with how often the store said that it hasn't got them. */
  private readonly links = new Map<string, number>();
  private isAsking = false;
  private failures = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly watchers = new Set<(id: string | null) => void>();
  private readonly stop = new AbortController();

  constructor(readonly store: ImageStore) {
    // Those that failed without a connection start again when it is back.
    globalThis.addEventListener?.(
      'online',
      () => {
        for (const [id, { problem }] of this.uploads) if (problem === 'failed') this.send(id);
        void this.askForLinks();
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
  add(source: Blob | string, id: string = crypto.randomUUID()): string {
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

  /** Images that came from another document. Asks until the store has answered. */
  link(ids: Iterable<string>): void {
    for (const id of ids) if (!this.uploads.has(id)) this.links.set(id, 0);
    void this.askForLinks();
  }

  /** Whether the store doesn't know yet that this document shows the image too. */
  isLinking(id: string): boolean {
    return this.links.get(id) === 0;
  }

  retry(id: string): void {
    if (this.uploads.get(id)?.state === 'failed') this.send(id);
  }

  /** Whether trying again could help. A file of the wrong type stays that. */
  canRetry(id: string): boolean {
    const { problem } = this.uploads.get(id) ?? {};
    return problem === 'failed' || problem === 'not_reachable';
  }

  /** Whether there are images that would be lost with this editor. */
  hasUnfinished(): boolean {
    return (
      [...this.uploads.values()].some(({ state }) => state !== 'done') ||
      [...this.links.keys()].some((id) => this.isLinking(id))
    );
  }

  destroy(): void {
    this.stop.abort();
    clearTimeout(this.timer);
    this.links.clear();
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

  /**
   * Without an answer it asks again until there is one. An image the store hasn't got
   * may still be on its way there, so it asks a few times more and then gives up.
   */
  private async askForLinks(): Promise<void> {
    clearTimeout(this.timer);
    if (this.isAsking || !this.links.size || this.stop.signal.aborted) return;
    const ids = [...this.links.keys()].slice(0, MAX_LINKS);
    this.isAsking = true;
    let wait: number;
    try {
      const linked = new Set(await this.store.link(ids));
      this.failures = 0;
      for (const id of ids) {
        const refusals = (this.links.get(id) ?? 0) + 1;
        this.links.delete(id);
        // At the end, so that those not asked for yet come first.
        if (!linked.has(id) && refusals <= WAITS.length) this.links.set(id, refusals);
      }
      wait = Math.min(...[...this.links.values()].map((refusals) => WAITS[refusals - 1] ?? 0));
    } catch {
      wait = WAITS[Math.min(this.failures++, WAITS.length - 1)]!;
    }
    this.isAsking = false;
    if (this.links.size) this.timer = setTimeout(() => void this.askForLinks(), wait * 1000);
    this.tell(null);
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
