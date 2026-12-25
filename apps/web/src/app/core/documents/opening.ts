import { SCHEMA_VERSION } from '@nib0-ui/model';
import type { CreateCollabTokenBody } from '@nib0/contracts';
import { send, type Answer } from '../send';

/** What the server is asked for when a document opens. */
export interface Opening {
  /** The answer with the token for the live connection. */
  token: Promise<Answer>;
  /** The text as it is stored, to show it before that connection is there. Null if it isn't to be had. */
  stored: Promise<Uint8Array | null>;
}

const pathOf = (id: string) => `/v1/documents/${encodeURIComponent(id)}`;

export const askForToken = (id: string): Promise<Answer> => {
  const body: CreateCollabTokenBody = { schemaVersion: SCHEMA_VERSION };
  return send('POST', `${pathOf(id)}/collab-token`, body);
};

const askForStored = async (id: string): Promise<Uint8Array | null> => {
  try {
    const answer = await fetch(`${pathOf(id)}/state?schemaVersion=${SCHEMA_VERSION}`);
    return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null;
  } catch {
    // The live connection brings the text too, and says what is wrong.
    return null;
  }
};

const ask = (id: string): Opening => ({ token: askForToken(id), stored: askForStored(id) });

let early: { id: string; opening: Opening } | undefined;

/**
 * For main.ts: when the page is a document, asks for it while the editor's code is
 * still on its way.
 */
export const openEarly = (path: string): void => {
  const id = /^\/doc\/([^/]+)$/.exec(path)?.[1];
  if (!id) return;
  const opening = ask(id);
  // Whoever opens the document handles it.
  opening.token.catch(() => undefined);
  early = { id, opening };
};

/** The answers asked for early, once, or new ones. */
export const openingOf = (id: string): Opening => {
  const opening = early?.id === id ? early.opening : ask(id);
  early = undefined;
  return opening;
};
