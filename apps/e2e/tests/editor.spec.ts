import { expect, test } from '@playwright/test';
import { controlConnection, makeNewer, newDocument, openDocument, trash } from './documents';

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

  const stored = () =>
    page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
    }));
  expect(await stored()).toEqual({ local: 0, session: 0, databases: 0, caches: 0 });
  const cookies = await context.cookies();
  expect(cookies.map((cookie) => [cookie.name, cookie.httpOnly])).toEqual([
    ['better-auth.session_token', true],
  ]);

  // The same after the tab with the document is closed.
  await page.goto('/');
  expect(await stored()).toEqual({ local: 0, session: 0, databases: 0, caches: 0 });
});

test('two browsers edit one document live', async ({ page, browser }) => {
  const id = await newDocument(page);
  const other = await (
    await browser.newContext({ storageState: await page.context().storageState() })
  ).newPage();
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
  const other = await (
    await browser.newContext({ storageState: await page.context().storageState() })
  ).newPage();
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

  page.on('dialog', (dialog) => void dialog.accept());
  await banner.getByRole('button', { name: 'Reload' }).click();
  await expect(banner).toContainText('Inkframe has been updated. Reload to keep editing.');
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('says why a document cannot be opened', async ({ page, context }) => {
  const banner = page.locator('.banner');
  await page.goto(`/doc/${crypto.randomUUID()}`);
  await expect(banner).toHaveText("This document doesn't exist.");

  const id = await newDocument(page);
  await context.clearCookies();
  await page.goto(`/doc/${id}`);
  await expect(banner).toContainText('You are signed out.');
  await expect(page.getByRole('textbox')).toHaveCount(0);
});
