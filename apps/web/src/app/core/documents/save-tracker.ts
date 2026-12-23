/** What the app says about the person's latest edits (product plan, section 4.4). */
export type SaveStatus = 'saved' | 'saving' | 'offline' | 'not_saved';

/** A short interruption is not worth a word, so the status stays "Saving…" this long. */
export const PATIENCE_MS = 5_000;

interface SaveTrackerOptions {
  /** Asks the server to answer with `id` once everything sent so far is in the database. */
  ask: (id: number) => void;
  onStatus: (status: SaveStatus) => void;
}

/**
 * Knows which edits are in the database. Sending an edit proves nothing, so an
 * edit counts as saved only after the server has answered a question asked after it.
 */
export class SaveTracker {
  private edits = 0;
  private savedEdits = 0;
  private isWaiting = false;
  private isConnected = false;
  private isGone = false;
  private isLate = false;
  private goneTimer?: ReturnType<typeof setTimeout>;
  private lateTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly options: SaveTrackerOptions) {}

  get hasUnsaved(): boolean {
    return this.edits > this.savedEdits;
  }

  get status(): SaveStatus {
    if (this.isGone) return 'offline';
    if (this.hasUnsaved) return this.isLate ? 'not_saved' : 'saving';
    return this.isConnected ? 'saved' : 'saving';
  }

  /** Call it after the edit was handed to the connection. */
  edited(): void {
    this.edits++;
    this.lateTimer ??= setTimeout(() => {
      this.isLate = true;
      this.changed();
    }, PATIENCE_MS);
    this.askNext();
    this.changed();
  }

  /** The server and this tab have exchanged everything the other one was missing. */
  connected(): void {
    this.isConnected = true;
    this.isGone = false;
    clearTimeout(this.goneTimer);
    this.goneTimer = undefined;
    this.askNext();
    this.changed();
  }

  disconnected(): void {
    this.isConnected = false;
    // The answer went to the old connection, so the question is asked again.
    this.isWaiting = false;
    this.goneTimer ??= setTimeout(() => {
      this.isGone = true;
      this.changed();
    }, PATIENCE_MS);
    this.changed();
  }

  /** The server's answer. */
  confirmed(id: number): void {
    // Never more than was asked about, whatever the answer says.
    this.savedEdits = Math.max(this.savedEdits, Math.min(id, this.edits));
    this.isWaiting = false;
    this.isLate = false;
    clearTimeout(this.lateTimer);
    this.lateTimer = undefined;
    if (this.hasUnsaved) {
      this.lateTimer = setTimeout(() => {
        this.isLate = true;
        this.changed();
      }, PATIENCE_MS);
    }
    this.askNext();
    this.changed();
  }

  destroy(): void {
    clearTimeout(this.goneTimer);
    clearTimeout(this.lateTimer);
  }

  /** One question at a time, so fast typing doesn't send one for each key. */
  private askNext(): void {
    if (!this.isConnected || this.isWaiting || !this.hasUnsaved) return;
    this.isWaiting = true;
    this.options.ask(this.edits);
  }

  private changed(): void {
    this.options.onStatus(this.status);
  }
}
