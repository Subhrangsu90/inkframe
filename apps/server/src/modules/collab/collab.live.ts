import {
  Hocuspocus,
  isTransactionOrigin,
  type Connection,
  type Document,
  type WebSocketLike,
} from '@hocuspocus/server';
import { CollabClientMessage, type CollabServerMessage } from '@inkframe/contracts';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { setTimeout } from 'node:timers/promises';
import { WebSocketServer, type WebSocket } from 'ws';
import { messageYjsSyncStep1 } from 'y-protocols/sync';
import { applyUpdate, encodeStateAsUpdate, snapshot, snapshotContainsUpdate } from 'yjs';
import { log } from '../../common/utils/logger';
import type { CollabRepository } from './collab.repository';
import { RefusedError, type CollabService } from './collab.service';
import { createWriteQueue } from './collab.write-queue';

const PATH = '/collab';
const PING_MS = 25_000;
/** The browser reconnects after this close code. */
const SERVICE_RESTART = 1012;

interface LiveOptions {
  appOrigin: string;
  service: Pick<CollabService, 'connect'>;
  repository: Pick<CollabRepository, 'append' | 'load' | 'upgrade'>;
  /** Called after edits of the document are in the database. */
  onStored?: (documentId: string) => void;
  /** One message, such as a large paste. */
  maxMessageBytes?: number;
  /** The whole document, with its editing history. */
  maxDocumentBytes?: number;
  /** For the write queue. */
  maxWaitingBytes?: number;
  /** How long older tabs get to send their last edits before an upgrade. */
  upgradeGraceMs?: number;
}

/** What is known about a live connection once it is accepted. */
interface Context {
  userId: string;
  accessVersion: number;
  upgradeVersion: number;
}

/** Closed while the database is behind. Edits wait in front of it. */
interface Gate {
  opened: Promise<void>;
  open: () => void;
}

/** Marks the changes of an upgrade in memory. They are stored already. */
const UPGRADE = Symbol('upgrade');
const UPGRADE_TIMEOUT_MS = 5_000;

const send = (connection: Connection, message: CollabServerMessage): void =>
  connection.sendStateless(JSON.stringify(message));

const parseMessage = (payload: string): CollabClientMessage | undefined => {
  try {
    return CollabClientMessage.parse(JSON.parse(payload));
  } catch {
    return undefined;
  }
};

/**
 * Live editing: Hocuspocus keeps open documents in memory and passes edits on,
 * and the write queue stores them (product plan, section 4.4).
 */
const createCollabLive = ({
  appOrigin,
  service,
  repository,
  onStored,
  maxMessageBytes = 5_000_000,
  maxDocumentBytes = 20_000_000,
  maxWaitingBytes,
  upgradeGraceMs = 1_000,
}: LiveOptions) => {
  const allowedOrigin = new URL(appOrigin).origin;
  const gates = new Map<string, Gate>();
  /** Size of each open document. Grows with every edit, exact again after loading. */
  const sizes = new WeakMap<Document, number>();
  /** Documents with an edit that was refused, so nothing in them counts as saved. */
  const incomplete = new WeakSet<Document>();
  /** Documents being upgraded. Nobody new is let in until it is done. */
  const upgrades = new Map<string, { to: number; done: Promise<boolean> }>();
  /** Connections that are fully set up. From then on they are closed one by one. */
  const admitted = new WeakSet<Connection>();
  // Raised by every change, so a connection that was checked before it is noticed.
  let accessVersion = 0;
  let upgradeVersion = 0;
  let closing = false;

  const queue = createWriteQueue({
    store: async (documentId, updates) => {
      await repository.append(documentId, updates);
      onStored?.(documentId);
    },
    maxWaitingBytes,
    onFullChange: (documentId, full) => {
      if (full) {
        let open = (): void => undefined;
        const opened = new Promise<void>((resolve) => (open = resolve));
        gates.set(documentId, { opened, open });
      } else {
        gates.get(documentId)?.open();
        gates.delete(documentId);
      }
      const document = hocuspocus.documents.get(documentId);
      for (const connection of document?.getConnections() ?? []) {
        send(connection, { type: 'paused', paused: full });
      }
    },
  });

  /** Stops reading from the browser, so what it sends doesn't pile up in memory. */
  const waitForGate = async (documentId: string, connection: Connection): Promise<void> => {
    const socket = connection.webSocket as unknown as WebSocket;
    socket.pause();
    for (let gate = gates.get(documentId); gate; gate = gates.get(documentId)) await gate.opened;
    socket.resume();
  };

  const storeEdit = (document: Document, update: Uint8Array, origin: unknown): void => {
    if (origin === UPGRADE) return;
    if (!isTransactionOrigin(origin) || origin.source !== 'connection') {
      throw new Error('collab: an edit without a person');
    }
    const { userId } = origin.connection.context as Context;
    sizes.set(document, (sizes.get(document) ?? 0) + update.byteLength);
    queue.add(document.name, { userId, update }).catch(() => {
      // The document was deleted or the server stops. The queue has logged it.
      incomplete.add(document);
      hocuspocus.closeConnections(document.name);
    });
  };

  /** It was checked before someone's access or a document's version changed. */
  const isStale = (context: Context): boolean =>
    context.accessVersion !== accessVersion || context.upgradeVersion !== upgradeVersion;

  /** Closes the document's connections, also those that are still being set up. */
  const disconnectOlder = (documentId: string): void => {
    upgradeVersion++;
    hocuspocus.closeConnections(documentId);
  };

  const setPaused = (documentId: string, paused: boolean): void => {
    for (const connection of hocuspocus.documents.get(documentId)?.getConnections() ?? []) {
      send(connection, { type: 'paused', paused });
    }
  };

  /** Lets open tabs stop typing and finish saving. False if the database is behind. */
  const settleEdits = async (documentId: string): Promise<boolean> => {
    if (hocuspocus.documents.get(documentId)?.getConnections().length) {
      setPaused(documentId, true);
      await setTimeout(upgradeGraceMs);
    }
    const stored = queue.whenStored(documentId).then(
      () => true,
      () => false,
    );
    return Promise.race([stored, setTimeout(UPGRADE_TIMEOUT_MS, false, { ref: false })]);
  };

  /**
   * Upgrades a document for a tab that is newer than it (product plan, section
   * 4.3). The tabs that have it open are older, so they are disconnected first,
   * and refused when they come back.
   */
  const upgradeDocument = async (documentId: string, to: number): Promise<void> => {
    if (!(await settleEdits(documentId))) {
      setPaused(documentId, gates.has(documentId));
      throw new Error('the last edits before an upgrade are not stored');
    }
    disconnectOlder(documentId);
    const update = await repository.upgrade(documentId, to);
    // Whoever came in before the new version was stored.
    disconnectOlder(documentId);
    // A copy in memory was loaded without the changes. Applying them twice is harmless.
    const loading = hocuspocus.loadingDocuments.get(documentId)?.catch(() => undefined);
    const document = (await loading) ?? hocuspocus.documents.get(documentId);
    if (document) applyUpdate(document, update, UPGRADE);
    log.info('document upgraded', { documentId });
  };

  /** False if it failed. The document is then as it was. */
  const upgradeOnce = (documentId: string, to: number): Promise<boolean> => {
    const done = upgradeDocument(documentId, to)
      .then(() => true)
      .catch((error: unknown) => {
        log.error('document could not be upgraded', { documentId, error });
        return false;
      })
      .finally(() => upgrades.delete(documentId));
    upgrades.set(documentId, { to, done });
    return done;
  };

  const hocuspocus = new Hocuspocus<Context>({
    quiet: true,
    authenticationTimeout: 10_000,
    maxUnauthenticatedQueueSize: maxMessageBytes,
    maxPendingDocuments: 10,

    onAuthenticate: async ({ token, documentName, connectionConfig }): Promise<Context> => {
      if (closing) throw new RefusedError('unavailable');
      await upgrades.get(documentName)?.done;
      const context = { accessVersion, upgradeVersion };
      const { userId, canEdit, upgradeTo } = await service.connect(token, documentName);
      if (upgradeTo !== undefined) {
        // Another newer tab may have started it in the meantime.
        const running = upgrades.get(documentName);
        const upgraded = await (running?.done ?? upgradeOnce(documentName, upgradeTo));
        if (!upgraded || (running && running.to !== upgradeTo))
          throw new RefusedError('unavailable');
        // Not `accessVersion`: access may have changed while this waited.
        context.upgradeVersion = upgradeVersion;
      }
      connectionConfig.readOnly = !canEdit;
      return { userId, ...context };
    },

    onLoadDocument: async ({ document, documentName }) => {
      try {
        const updates = await repository.load(documentName);
        document.transact(() => {
          for (const update of updates) applyUpdate(document, update);
        });
        sizes.set(document, encodeStateAsUpdate(document).byteLength);
      } catch (error) {
        log.error('document could not be loaded', { documentId: documentName, error });
        throw new RefusedError('unavailable');
      }
    },

    // Not `onChange`: hooks run a moment later, and by then the browser may have
    // asked whether this edit is saved.
    afterLoadDocument: async ({ document }) => {
      document.on('update', (update: Uint8Array, origin: unknown) =>
        storeEdit(document, update, origin),
      );
    },

    connected: async ({ connection, context, documentName }) => {
      if (isStale(context)) {
        connection.close();
        return;
      }
      admitted.add(connection);
      if (gates.has(documentName)) send(connection, { type: 'paused', paused: true });
    },

    // The first messages are answered before `connected`, so it is checked here too.
    // Otherwise a tab that was just refused would still receive the document.
    beforeHandleMessage: async ({ context, connection }) => {
      if (!admitted.has(connection) && isStale(context)) throw new RefusedError('unavailable');
    },

    beforeSync: async ({ type, payload, connection, document, documentName }) => {
      if (type === messageYjsSyncStep1 || connection.readOnly) return;
      const isTooLarge = (sizes.get(document) ?? 0) + payload.byteLength > maxDocumentBytes;
      if (!isTooLarge && !gates.has(documentName)) return;
      // Every browser sends such a message when it connects, mostly with nothing new.
      if (snapshotContainsUpdate(snapshot(document), payload)) return;
      if (isTooLarge) throw new RefusedError('too_large');
      await waitForGate(documentName, connection);
    },

    onStateless: async ({ payload, connection, document }) => {
      const message = parseMessage(payload);
      if (!message || connection.readOnly) return;
      try {
        await queue.whenStored(document.name);
      } catch {
        return;
      }
      if (incomplete.has(document) || !document.hasConnection(connection)) return;
      send(connection, { type: 'saved', id: message.id });
    },

    // Edits are stored by the queue. This keeps the document in memory until they
    // are, so that nobody loads it again without them.
    onStoreDocument: ({ documentName }) => queue.whenStored(documentName).catch(() => undefined),
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: maxMessageBytes });

  const accept = (socket: WebSocket): void => {
    // Hocuspocus gets no headers, as it needs none and they hold the session cookie.
    const client = hocuspocus.handleConnection(
      socket as unknown as WebSocketLike,
      new Request(`http://localhost${PATH}`),
    );
    const ping = setInterval(() => {
      // A paused socket can't receive the answer.
      if (socket.isPaused) client.touch();
      else socket.ping();
    }, PING_MS);
    socket.on('pong', () => client.touch());
    socket.on('message', (data, isBinary) => {
      if (isBinary) client.handleMessage(new Uint8Array(data as Buffer));
      else socket.close(1003);
    });
    socket.on('error', (error) => log.warn('live connection failed', { error }));
    socket.on('close', (code) => {
      clearInterval(ping);
      client.handleClose({ code, reason: '' });
    });
  };

  const upgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const refuse = (status: string): void => {
      socket.on('error', () => undefined);
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    };
    if (request.url?.split('?')[0] !== PATH) refuse('404 Not Found');
    else if (closing) refuse('503 Service Unavailable');
    else if (request.headers.origin !== allowedOrigin) refuse('403 Forbidden');
    else sockets.handleUpgrade(request, socket, head, accept);
  };

  return {
    /** Accepts live connections on the server that also answers REST. */
    attach: (server: Server): void => void server.on('upgrade', upgrade),

    /**
     * Someone's access to the document changed. Closes its connections, and each
     * browser that connects again is checked again.
     */
    accessChanged: (documentId: string): void => {
      accessVersion++;
      hocuspocus.closeConnections(documentId);
    },

    /** For a deploy: ends the connections, then stores what still waits. */
    close: async (timeoutMs?: number): Promise<void> => {
      closing = true;
      hocuspocus.closeConnections();
      for (const socket of sockets.clients) socket.close(SERVICE_RESTART);
      await queue.close(timeoutMs);
      for (const socket of sockets.clients) socket.terminate();
      await hocuspocus.destroy();
    },
  };
};

type CollabLive = ReturnType<typeof createCollabLive>;

export { createCollabLive };
export type { CollabLive };
