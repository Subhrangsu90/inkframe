import { Document } from '@nib0/contracts';
import { expect, type Browser, type Page, type WebSocketRoute } from '@playwright/test';
import { Client } from 'pg';
import { ownerUrl, webUrl } from '../settings';

const post = async (page: Page, path: string) => {
  const response = await page.request.post(path, { data: {}, headers: { origin: webUrl } });
  expect(response.ok()).toBe(true);
  return Document.parse(await response.json());
};

export const newDocument = async (page: Page): Promise<string> =>
  (await post(page, '/v1/documents')).id;

export const trash = (page: Page, id: string) => post(page, `/v1/documents/${id}/trash`);

export const deleteForGood = (id: string) => query('delete from documents where id = $1', id);

const query = async <Row>(text: string, id: string): Promise<Row[]> => {
  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    return (await client.query(text, [id])).rows as Row[];
  } finally {
    await client.end();
  }
};

/** As if a newer version of the app had upgraded the document. */
export const makeNewer = (id: string) =>
  query('update documents set schema_version = schema_version + 1 where id = $1', id);

/** A Yjs update with an empty block of a kind that doesn't exist, `video`. */
const UNKNOWN_BLOCK = '01010100070104626f64790305766964656f00';

/** As if a server without the version check had stored a newer app's edit. */
export const addUnknownBlock = (id: string) =>
  query(
    `insert into document_updates (document_id, user_id, "update") values ($1, 'test', '\\x${UNKNOWN_BLOCK}')`,
    id,
  );

/** As if the edits that wait for a merge had been stored some minutes ago. */
export const ageEdits = (id: string) =>
  query(
    "update document_updates set created_at = created_at - interval '5 minutes' where document_id = $1",
    id,
  );

/** How many stored edits wait for a merge, and the text of the last merge. */
export const mergeState = async (id: string) => {
  const [row] = await query<{ waiting: number; text: string | null }>(
    `select (select count(*)::int from document_updates where document_id = $1) as waiting,
            (select plain_text from document_content where document_id = $1) as text`,
    id,
  );
  return row!;
};

/** Another person's or computer's browser, signed in to the same account. */
export const otherBrowser = async (page: Page, browser: Browser): Promise<Page> => {
  const context = await browser.newContext({ storageState: await page.context().storageState() });
  return context.newPage();
};

/**
 * Opens the document and waits until it can be typed in. `appUrl` is only
 * needed for a server other than the shared one.
 */
export const openDocument = async (page: Page, id: string, appUrl = webUrl) => {
  await page.goto(`${appUrl}/doc/${id}`);
  const editor = page.getByRole('textbox', { name: 'Document' });
  await expect(editor).toBeVisible();
  return { editor, status: page.locator('.save-status'), banner: page.locator('.banner') };
};

/**
 * Moves the cursor to the start of the line. When it lands at the start of the document
 * within 200 ms of a click, ProseMirror takes that for a mistake of the browser and moves
 * it back. Only a test is that fast.
 */
export const pressHome = async (page: Page, key = 'Home') => {
  await page.waitForTimeout(250);
  await page.keyboard.press(key);
};

/**
 * A live connection that can be cut and restored. Call it before opening the
 * page. The browser's own offline mode leaves open WebSockets connected.
 */
export const controlConnection = async (page: Page, { startCut = false } = {}) => {
  let isCut = startCut;
  const open = new Set<() => void>();
  await page.routeWebSocket(/\/collab$/, (socket: WebSocketRoute) => {
    if (isCut) {
      void socket.close();
      return;
    }
    const server = socket.connectToServer();
    open.add(() => {
      void socket.close();
      void server.close();
    });
  });
  return {
    cut: () => {
      isCut = true;
      for (const close of open) close();
      open.clear();
    },
    restore: () => void (isCut = false),
  };
};
