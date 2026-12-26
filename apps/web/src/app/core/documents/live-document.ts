import { computed, signal } from '@angular/core';
import {
  HocuspocusProvider,
  HocuspocusProviderWebsocket,
  WebSocketStatus,
} from '@hocuspocus/provider';
import { createYDoc } from '@nib0-ui/model/ydoc';
import {
  CollabServerMessage,
  CollabToken,
  type CollabClientMessage,
  type CollabRefusal,
} from '@nib0/contracts';
import { applyUpdate } from 'yjs';
import { ApiError, readAnswer } from '../api';
import type { Answer } from '../send';
import { askForToken, openingOf, type Opening } from './opening';
import { SaveTracker, type SaveStatus } from './save-tracker';

/**
 * Where the live connection goes, such as wss://server.example. Set by the build
 * (vercel.ts). Empty in development, where the app's own address passes it on.
 */
declare const LIVE_SERVER: string;

/** Why the document can't be opened, or why its edits can't be saved. */
export type DocumentProblem =
  | 'signed_out'
  | 'no_access'
  | 'not_found'
  | 'too_large'
  /** The document is newer than this tab, or has content this tab doesn't know. */
  | 'outdated';

const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 10_000;

const problemOf = (error: unknown): DocumentProblem | null => {
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'client_outdated') return 'outdated';
  if (error.status === 401) return 'signed_out';
  if (error.status === 403) return 'no_access';
  return error.status === 404 ? 'not_found' : null;
};

/**
 * One open document: its Yjs copy, held only in this tab's memory, and its live
 * connection. Typing goes on without a connection, and both sides exchange what
 * the other is missing when it returns (product plan, section 4.4).
 */
export class LiveDocument {
  readonly ydoc = createYDoc();

  private readonly trackerStatus = signal<SaveStatus>('saving');
  private readonly hasUnsavedEdits = signal(false);
  private readonly isShown = signal(false);
  private readonly isOpened = signal(false);
  private readonly currentProblem = signal<DocumentProblem | null>(null);
  private readonly hasUnknownContent = signal(false);
  private readonly isViewOnly = signal(false);
  private readonly isPaused = signal(false);

  /** There is a text to show. Until `opened` it can miss the latest edits of others. */
  readonly shown = this.isShown.asReadonly();
  /** The live connection has been there once. */
  readonly opened = this.isOpened.asReadonly();
  readonly problem = computed<DocumentProblem | null>(() =>
    this.hasUnknownContent() ? 'outdated' : this.currentProblem(),
  );
  /** The person may read, but not edit. */
  readonly viewOnly = this.isViewOnly.asReadonly();
  readonly hasUnsaved = this.hasUnsavedEdits.asReadonly();
  /** The server is behind with storing, or can't take edits at all. */
  readonly readOnly = computed(() => {
    const problem = this.problem();
    const isRefused = problem !== null && problem !== 'signed_out';
    return this.viewOnly() || this.isPaused() || isRefused;
  });
  readonly status = computed<SaveStatus>(() => {
    const problem = this.problem();
    if (this.hasUnsaved() && (problem !== null || this.isPaused())) return 'not_saved';
    // It stays disconnected on purpose, which is not the same as being offline.
    if (problem !== null && problem !== 'signed_out') return 'saved';
    return this.trackerStatus();
  });

  private readonly tracker = new SaveTracker({
    ask: (id) => {
      const message: CollabClientMessage = { type: 'save', id };
      this.provider.sendStateless(JSON.stringify(message));
    },
    onStatus: (status) => {
      this.trackerStatus.set(status);
      this.hasUnsavedEdits.set(this.tracker.hasUnsaved);
    },
  });
  private readonly socket: HocuspocusProviderWebsocket;
  private readonly provider: HocuspocusProvider;
  /** Asked for while the connection opens, so that opening waits for one of them only. */
  private firstToken?: Promise<string>;
  private failures = 0;
  private isDestroyed = false;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private readonly onOnline = () => {
    // Doesn't wait for the next attempt once the computer is back online.
    if (this.socket.status !== WebSocketStatus.Connected) void this.socket.connect();
  };

  constructor(id: string) {
    const { token, stored } = openingOf(id);
    this.firstToken = this.readToken(token);
    // It failed, so the connection asks for another when it opens.
    this.firstToken.catch(() => (this.firstToken = undefined));
    this.socket = new HocuspocusProviderWebsocket({
      url: new URL('/collab', LIVE_SERVER || location.href.replace(/^http/, 'ws')).href,
      maxDelay: MAX_RETRY_MS,
    });
    this.provider = new HocuspocusProvider({
      name: id,
      document: this.ydoc,
      websocketProvider: this.socket,
      token: () => {
        // Works once. If it is too old by now, the server says so and the next one is new.
        const token = this.firstToken ?? this.readToken(askForToken(id));
        this.firstToken = undefined;
        return token;
      },
      onAuthenticated: () => {
        this.isViewOnly.set(this.provider.authorizedScope === 'readonly');
      },
      onAuthenticationFailed: ({ reason }) => this.refused(reason as CollabRefusal),
      onOpen: () => clearTimeout(this.retryTimer),
      onStateless: ({ payload }) => this.received(payload),
    });
    this.provider.on('synced', () => {
      this.failures = 0;
      this.currentProblem.set(null);
      this.isShown.set(true);
      this.isOpened.set(true);
      this.tracker.connected();
    });
    this.provider.on('close', ({ event }: { event: { reason: string } }) =>
      this.closed(event.reason),
    );
    // After the provider's own listener, so an edit is sent before the question
    // whether it is saved.
    this.ydoc.on('update', (_update: Uint8Array, origin: unknown) => {
      if (origin !== this.provider) this.tracker.edited();
    });
    window.addEventListener('online', this.onOnline);
    this.tracker.disconnected();
    this.provider.attach();
    void this.showEarly(this.firstToken, stored);
  }

  /**
   * The editor stopped, because it would delete content it doesn't know. The
   * connection stays, so edits made before are still saved.
   */
  foundUnknownContent(): void {
    this.hasUnknownContent.set(true);
  }

  destroy(): void {
    this.isDestroyed = true;
    window.removeEventListener('online', this.onOnline);
    clearTimeout(this.retryTimer);
    this.tracker.destroy();
    this.provider.destroy();
    this.socket.destroy();
    this.ydoc.destroy();
  }

  /**
   * Shows the stored text once the server has said whether the person may edit, so that
   * typing can start at once. The live connection then brings only what is newer.
   */
  private async showEarly(token: Promise<string>, stored: Opening['stored']): Promise<void> {
    const [update, isAllowed] = await Promise.all([
      stored,
      token.then(
        () => true,
        () => false,
      ),
    ]);
    if (!update || !isAllowed || this.isDestroyed || this.opened()) return;
    // As if it came over the connection, so it isn't sent back as an edit.
    applyUpdate(this.ydoc, update, this.provider);
    this.isShown.set(true);
  }

  private async readToken(answer: Promise<Answer>): Promise<string> {
    try {
      const { token, readOnly } = CollabToken.parse(readAnswer(await answer));
      this.isViewOnly.set(readOnly);
      return token;
    } catch (error) {
      this.currentProblem.set(problemOf(error));
      throw error;
    }
  }

  private received(payload: string): void {
    const message = CollabServerMessage.parse(JSON.parse(payload));
    if (message.type === 'saved') this.tracker.confirmed(message.id);
    else this.isPaused.set(message.paused);
  }

  /** The token was not accepted, or there was none to send. */
  private refused(reason: CollabRefusal): void {
    if (reason === 'no_access' || reason === 'not_found') this.currentProblem.set(reason);
    if (reason === 'client_outdated') this.currentProblem.set('outdated');
    this.retry();
  }

  /** The connection is lost, or the server closed only this document. */
  private closed(reason: string): void {
    this.isPaused.set(false);
    this.tracker.disconnected();
    // The same edit would be refused again.
    if (reason === ('too_large' satisfies CollabRefusal)) this.currentProblem.set('too_large');
    else this.retry();
  }

  /**
   * Asks for a new token on the open connection. When the connection itself is
   * lost this does nothing, because the socket connects again by itself.
   */
  private retry(): void {
    clearTimeout(this.retryTimer);
    const problem = this.currentProblem();
    // Signing in again in another tab helps. The others don't change by waiting.
    if (problem !== null && problem !== 'signed_out') return;
    const wait = Math.min(MIN_RETRY_MS * 2 ** this.failures++, MAX_RETRY_MS);
    this.retryTimer = setTimeout(() => void this.provider.authenticate(), wait);
  }
}
