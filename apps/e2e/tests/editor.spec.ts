import { expect, test, type Page } from '@playwright/test';
import {
  addUnknownBlock,
  controlConnection,
  makeNewer,
  mergeState,
  newDocument,
  openDocument,
  otherBrowser,
  trash,
} from './documents';
import { webUrl } from '../settings';

test('typing, a new paragraph, undo and redo', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Hello  world');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second');
  // toHaveText collapses spaces, so the double space is checked on its own.
  await expect(editor.locator('p')).toHaveText(['Hello world', 'Second']);
  expect(await editor.locator('p').first().textContent()).toBe('Hello  world');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor).not.toContainText('Second');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(editor.locator('p')).toHaveText(['Hello world', 'Second']);
});

test('the browser checks the spelling', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  expect(await editor.evaluate((dom: HTMLElement) => dom.spellcheck)).toBe(true);
});

test('text that is saved is there again after a reload', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Kept');
  await expect(status).toHaveText('Saved');
  await page.reload();
  await expect(editor).toHaveText('Kept');
});

// Decision D13: nothing the person writes is kept in the browser.
test('the text is not stored in the browser', async ({ page, context }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Private');
  await expect(status).toHaveText('Saved');

  const storedIn = (tab: Page) =>
    tab.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
    }));
  const nothing = { local: 0, session: 0, databases: 0, caches: 0 };
  expect(await storedIn(page)).toEqual(nothing);
  const cookies = await context.cookies();
  expect(cookies.map((cookie) => [cookie.name, cookie.httpOnly])).toEqual([
    ['better-auth.session_token', true],
  ]);

  // The same after the tab with the document is closed.
  await page.close();
  const next = await context.newPage();
  await next.goto('/');
  expect(await storedIn(next)).toEqual(nothing);
});

test('two browsers edit one document live', async ({ page, browser }) => {
  const id = await newDocument(page);
  const other = await otherBrowser(page, browser);
  const here = await openDocument(page, id);
  const there = await openDocument(other, id);

  await here.editor.click();
  await page.keyboard.type('Hello');
  await expect(there.editor).toHaveText('Hello');
  await there.editor.click();
  await other.keyboard.press('End');
  await other.keyboard.type(' world');
  await expect(here.editor).toHaveText('Hello world');
  await expect(here.status).toHaveText('Saved');
  await expect(there.status).toHaveText('Saved');
  await other.context().close();
});

test('both sides keep typing through 30 seconds offline, then end up the same', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const id = await newDocument(page);
  const connection = await controlConnection(page);
  const other = await otherBrowser(page, browser);
  const here = await openDocument(page, id);
  const there = await openDocument(other, id);
  await here.editor.click();
  // ProseMirror ignores a jump to the very start within 200 ms of getting focus,
  // and the test would press Home sooner than a person can.
  await page.waitForTimeout(300);
  await page.keyboard.type('middle');
  await expect(there.editor).toHaveText('middle');

  connection.cut();
  await page.keyboard.press('Home');
  await page.keyboard.type('start ');
  await there.editor.click();
  await other.keyboard.press('End');
  await other.keyboard.type(' end');
  await expect(here.status).toHaveText('Saving…');
  await expect(here.status).toHaveText('Offline', { timeout: 10_000 });
  await expect(here.banner).toContainText("You're offline. Keep this tab open.");
  await expect(there.status).toHaveText('Saved');
  await page.waitForTimeout(25_000);
  await expect(here.editor).toHaveText('start middle');

  connection.restore();
  await expect(here.editor).toHaveText('start middle end', { timeout: 20_000 });
  await expect(there.editor).toHaveText('start middle end');
  await expect(here.status).toHaveText('Saved');
  await expect(here.banner).toHaveCount(0);
  await other.context().close();
});

test('closing the tab warns only while something is not saved', async ({ page }) => {
  const connection = await controlConnection(page);
  const { editor, status } = await openDocument(page, await newDocument(page));
  let warnings = 0;
  page.on('dialog', (dialog) => {
    warnings++;
    void dialog.accept();
  });
  await editor.click();
  await page.keyboard.type('Saved text');
  await expect(status).toHaveText('Saved');
  await page.reload();
  await expect(editor).toHaveText('Saved text');
  expect(warnings).toBe(0);

  await editor.click();
  connection.cut();
  await page.keyboard.type('more');
  await expect(status).toHaveText('Saving…');
  await page.reload();
  expect(warnings).toBe(1);
});

test('a document moved to the trash becomes view only', async ({ page }) => {
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id);
  await editor.click();
  await page.keyboard.type('Old');
  await expect(status).toHaveText('Saved');
  await trash(page, id);
  await expect(status).toHaveText('View only');
  await expect(editor).toHaveAttribute('contenteditable', 'false');
  await expect(editor).toHaveText('Old');
});

test('an older app is asked to reload, and may copy what is not saved first', async ({ page }) => {
  const id = await newDocument(page);
  const connection = await controlConnection(page);
  const { editor, status, banner } = await openDocument(page, id);
  await editor.click();
  await page.keyboard.type('Saved.');
  await expect(status).toHaveText('Saved');
  connection.cut();
  await page.keyboard.type(' Only here.');
  await makeNewer(id);
  connection.restore();

  await expect(banner).toContainText("your latest changes aren't saved", { timeout: 15_000 });
  await expect(status).toHaveText('Not saved');
  await expect(editor).toHaveText('Saved. Only here.');
  await expect(editor).toHaveAttribute('contenteditable', 'false');
  await expect(page.getByRole('button', { name: 'Bold' })).toBeDisabled();

  page.on('dialog', (dialog) => void dialog.accept());
  await banner.getByRole('button', { name: 'Reload' }).click();
  await expect(banner).toContainText('nib0 has been updated. Reload to keep editing.');
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('a document with content this version does not know is left alone', async ({ page }) => {
  const id = await newDocument(page);
  await addUnknownBlock(id);
  await page.goto(`/doc/${id}`);
  await expect(page.locator('.banner')).toContainText('nib0 has been updated.');
  await expect(page.getByRole('textbox', { name: 'Document' })).toHaveCount(0);
  // Deleting the block would have been stored as a second edit.
  await page.waitForTimeout(1_000);
  expect((await mergeState(id)).waiting).toBe(1);
});

test('the stored text can be edited before the live connection is there', async ({ page }) => {
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id);
  await editor.click();
  await page.keyboard.type('Stored text');
  await expect(status).toHaveText('Saved');

  const connection = await controlConnection(page, { startCut: true });
  await page.reload();
  await expect(editor).toHaveText('Stored text');
  // Nothing has been said about saving yet, and nothing was edited.
  await expect(status).toHaveCount(0);
  await editor.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(', and more');
  await expect(status).toHaveText('Saving…');
  await expect(editor).toHaveText('Stored text, and more');
  await expect(page.locator('.banner')).toContainText('Keep this tab open', { timeout: 10_000 });

  connection.restore();
  await expect(status).toHaveText('Saved', { timeout: 15_000 });
  await page.reload();
  await expect(editor).toHaveText('Stored text, and more');
});

test('showing the stored text is not an edit', async ({ page }) => {
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id);
  await editor.click();
  await page.keyboard.type('Stored text');
  await expect(status).toHaveText('Saved');
  const { waiting } = await mergeState(id);
  await page.reload();
  await expect(status).toHaveText('Saved');
  await page.waitForTimeout(500);
  expect((await mergeState(id)).waiting).toBe(waiting);
});

test('a document in the trash cannot be edited before the live connection is there', async ({
  page,
}) => {
  const id = await newDocument(page);
  await trash(page, id);
  await controlConnection(page, { startCut: true });
  const { editor } = await openDocument(page, id);
  await page.waitForTimeout(500);
  await expect(editor).toHaveAttribute('contenteditable', 'false');
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0);
});

test('a document opens also when its stored text cannot be read', async ({ page }) => {
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id);
  await editor.click();
  await page.keyboard.type('Only live');
  await expect(status).toHaveText('Saved');
  await page.route('**/state?*', (route) => route.abort());
  await page.reload();
  await expect(status).toHaveText('Saved');
  await expect(editor).toHaveText('Only live');
});

test('what someone else typed since the text was stored appears too', async ({ page, browser }) => {
  const id = await newDocument(page);
  const there = await openDocument(await otherBrowser(page, browser), id);
  await there.editor.click();
  await there.editor.pressSequentially('First.');
  await expect(there.status).toHaveText('Saved');

  const connection = await controlConnection(page, { startCut: true });
  await page.goto(`/doc/${id}`);
  const editor = page.getByRole('textbox', { name: 'Document' });
  await expect(editor).toHaveText('First.');
  await there.editor.pressSequentially(' Second.');
  connection.restore();
  await expect(editor).toHaveText('First. Second.', { timeout: 15_000 });
  await editor.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' Third.');
  await expect(there.editor).toHaveText('First. Second. Third.');
});

test('says why a document cannot be opened', async ({ page }) => {
  const banner = page.locator('.banner');
  await page.goto(`/doc/${crypto.randomUUID()}`);
  await expect(banner).toHaveText("This document doesn't exist.");
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('the title bar renames the document, and leads back to the library', async ({ page }) => {
  const id = await newDocument(page);
  const { editor } = await openDocument(page, id);
  const name = `Report ${id.slice(-8)}`;
  const field = page.getByRole('textbox', { name: 'Name', exact: true });
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Untitled document');

  await title.getByRole('button').click();
  await field.fill('Not this');
  await page.keyboard.press('Escape');
  await expect(title).toHaveText('Untitled document');
  await expect(title.getByRole('button')).toBeFocused();

  // Without an answer the field keeps what was typed.
  await page.route(`**/v1/documents/${id}`, (route) => route.abort());
  await page.keyboard.press('Enter');
  await field.fill(name);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText("can't be reached");
  await expect(field).toHaveValue(name);
  await page.unroute(`**/v1/documents/${id}`);

  // Leaving the field saves too, and doesn't pull the focus back.
  await editor.click();
  await expect(title).toHaveText(name);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page).toHaveTitle(`${name} - nib0`);
  await expect(editor).toBeFocused();

  await page.getByRole('link', { name: 'Back to documents' }).click();
  await expect(page).toHaveURL('/docs');
  await expect(page.getByRole('link', { name })).toBeVisible();
});

test('a document in the trash cannot be renamed', async ({ page }) => {
  const id = await newDocument(page);
  await trash(page, id);
  const { status } = await openDocument(page, id);
  await expect(status).toHaveText('View only');
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Untitled document');
  await expect(title.getByRole('button')).toHaveCount(0);
});

test('a click on the empty part of the page starts typing there', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const page1 = (await editor.boundingBox())!;
  // An A4 sheet at 96 dots per inch.
  expect(Math.round(page1.width)).toBe(794);
  await page.mouse.click(page1.x + page1.width / 2, page1.y + 500);
  await page.keyboard.type('Here');
  // The desk above the page stays in view: 24 px under the title bar and the toolbar.
  expect((await editor.boundingBox())!.y).toBe(52 + 48 + 24);
  await expect(editor).toHaveText('Here');
});

test('on a phone the page fills the width, and the status stays visible', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const id = await newDocument(page);
  await page.request.patch(`/v1/documents/${id}`, {
    data: { title: 'A very long name for a document that does not fit on a phone' },
    headers: { origin: webUrl },
  });
  const { editor, status } = await openDocument(page, id);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('A very long name');
  await expect(status).toBeInViewport({ ratio: 1 });
  expect((await editor.boundingBox())?.width).toBe(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('asks for access while the connection opens, not after', async ({ page }) => {
  const id = await newDocument(page);
  // Connections that never open.
  await page.addInitScript(() => {
    window.WebSocket = class extends EventTarget {
      readyState = 0;
      close() {}
      send() {}
    } as unknown as typeof WebSocket;
  });
  const asked = page.waitForRequest(`**/v1/documents/${id}/collab-token`);
  await page.goto(`/doc/${id}`);
  await asked;
});

test('opens a document when the first request for access fails', async ({ page }) => {
  const id = await newDocument(page);
  await page.route(`**/v1/documents/${id}/collab-token`, (route) => route.abort(), { times: 1 });
  await openDocument(page, id);
});
