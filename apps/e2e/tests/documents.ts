import { Document } from '@inkframe/contracts';
import { expect, type Page, type WebSocketRoute } from '@playwright/test';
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

/** As if a newer version of the app had upgraded the document. */
export const makeNewer = async (id: string) => {
  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  await client.query('update documents set schema_version = schema_version + 1 where id = $1', [
    id,
  ]);
  await client.end();
};

/** Opens the document and waits until it can be typed in. */
export const openDocument = async (page: Page, id: string) => {
  await page.goto(`/doc/${id}`);
  const editor = page.getByRole('textbox', { name: 'Document' });
  await expect(editor).toBeVisible();
  return { editor, status: page.locator('.save-status'), banner: page.locator('.banner') };
};

/**
 * A live connection that can be cut and restored. Call it before opening the
 * page. The browser's own offline mode leaves open WebSockets connected.
 */
export const controlConnection = async (page: Page) => {
  let isCut = false;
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
