import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { newDocument, openDocument, otherBrowser } from './documents';

// The tests share one account, so each looks only for documents with its own names.
const newName = () => `Letter ${randomUUID().slice(0, 8)}`;
const card = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

const namedDocument = async (page: Page) => {
  const id = await newDocument(page);
  const name = newName();
  const response = await page.request.patch(`/v1/documents/${id}`, {
    data: { title: name },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(response.ok()).toBe(true);
  return { id, name };
};
const choose = async (page: Page, name: string, action: string) => {
  await page.getByRole('button', { name: `More for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
};

test.beforeEach(({ page }) => page.goto('/docs').then(() => undefined));

test('a new document opens, and typing in it moves it to the top', async ({ page }) => {
  const { id } = await namedDocument(page);
  await page.getByRole('button', { name: 'New document' }).click();
  await expect(page).toHaveURL(/\/doc\/[\w-]{36}$/);

  // As if the older document had not been touched for a while.
  await page.waitForTimeout(5_500);
  await page.goto(`/doc/${id}`);
  await page.getByRole('textbox', { name: 'Document' }).pressSequentially('Dear Asha');
  await expect(page.locator('.save-status')).toHaveText('Saved');
  const answer = await page.request.get('/v1/documents?limit=100');
  const { items } = (await answer.json()) as { items: { id: string; updatedAt: string }[] };
  const { updatedAt } = items.find((item) => item.id === id)!;
  expect(Date.now() - Date.parse(updatedAt)).toBeLessThan(5_000);
});

test('renames with the keyboard only', async ({ page }) => {
  const { name } = await namedDocument(page);
  // A newer one, so that the new name moves the first one up in the list.
  await namedDocument(page);
  await page.reload();
  await page.getByRole('button', { name: `More for ${name}` }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeFocused();
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Rename document' });
  const field = dialog.getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(name);
  expect((await dialog.boundingBox())?.width).toBe(480);
  await field.fill('');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('Enter a name.');
  const newer = newName();
  await field.fill(newer);
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: `More for ${newer}` })).toBeFocused();
  await expect(page.getByRole('link', { name: newer })).toBeVisible();
  await expect(page.getByRole('link', { name })).toHaveCount(0);
});

test('moves a document to the trash, back with Undo, and restores it', async ({ page }) => {
  const { name } = await namedDocument(page);
  await page.reload();
  await choose(page, name, 'Move to trash');
  await expect(card(page, name)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page, name)).toBeVisible();

  await choose(page, name, 'Move to trash');
  await expect(card(page, name)).toHaveCount(0);
  await page.getByRole('link', { name: 'Trash' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trash');
  await expect(card(page, name)).toContainText('Deleted just now');
  await choose(page, name, 'Restore');
  await expect(card(page, name)).toHaveCount(0);
  await page.getByRole('link', { name: 'All documents' }).click();
  await expect(card(page, name)).toContainText('Edited just now');
});

test('duplicates a document with its text', async ({ page }) => {
  test.slow();
  const { id, name } = await namedDocument(page);
  const original = await openDocument(page, id);
  await original.editor.pressSequentially('Dear Asha');
  await expect(original.status).toHaveText('Saved');

  await page.goto('/docs');
  // One that is refused says why, and changes nothing.
  await page.route('**/duplicate', (route) =>
    route.fulfill({ status: 429, json: { code: 'too_many_requests', message: 'x' } }),
  );
  await choose(page, name, 'Duplicate');
  await expect(page.getByRole('alert')).toContainText('Wait a minute');
  await page.unroute('**/duplicate');

  await choose(page, name, 'Duplicate');
  const copy = page.getByRole('link', { name: `Copy of ${name}` });
  await expect(page.getByRole('status')).toContainText(`Created “Copy of ${name}”`);
  await copy.click();
  await expect(page).not.toHaveURL(new RegExp(id));
  const editor = page.getByRole('textbox', { name: 'Document' });
  await expect(editor).toHaveText('Dear Asha');
  // It is a document of its own.
  await editor.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' and Ravi');
  await expect(page.locator('.save-status')).toHaveText('Saved');
  await expect((await openDocument(page, id)).editor).toHaveText('Dear Asha');
});

test('deletes for good with the keyboard, also where it is open', async ({ page, browser }) => {
  test.slow();
  const { id, name } = await namedDocument(page);
  await page.reload();
  await choose(page, name, 'Move to trash');
  await page.getByRole('link', { name: 'Trash' }).click();
  const other = await otherBrowser(page, browser);
  await expect((await openDocument(other, id)).editor).toBeVisible();

  const more = page.getByRole('button', { name: `More for ${name}` });
  const dialog = page.getByRole('dialog', { name: `Delete “${name}” for good?` });
  const open = async () => {
    await more.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await expect(page.getByRole('menuitem', { name: 'Delete for good' })).toBeFocused();
    await page.keyboard.press('Enter');
    // The safe choice comes first.
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  };
  await open();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(more).toBeFocused();

  await open();
  await dialog.getByRole('button', { name: 'Delete document' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText(`Deleted “${name}”`);
  await expect(card(page, name)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  // Its text stays on the screen there, with the reason why it can't be changed.
  await expect(other.locator('.banner')).toContainText("This document doesn't exist.");
  await other.context().close();
  expect((await page.request.get(`/v1/documents/${id}`)).status()).toBe(404);
});

test('shows a loaded list at once, says when it is unreachable, and stores nothing', async ({
  page,
}) => {
  const { name } = await namedDocument(page);
  await page.reload();
  const link = page.getByRole('link', { name });
  await expect(link).toHaveAttribute('href', /^\/doc\//);

  await page.getByRole('link', { name: 'Trash' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trash');
  // The server doesn't answer any more, so what appears comes from memory.
  let refuse = () => undefined as void;
  const held = new Promise<void>((resolve) => (refuse = resolve));
  await page.route('**/v1/documents?*', async (route) => {
    await held;
    await route.abort();
  });
  await page.getByRole('link', { name: 'All documents' }).click();
  await expect(card(page, name)).toBeVisible();

  refuse();
  await expect(page.getByRole('alert')).toContainText("can't be reached");
  await expect(card(page, name).getByText(name)).toHaveAttribute('aria-disabled', 'true');
  await page.unroute('**/v1/documents?*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(link).toHaveAttribute('href', /^\/doc\//);

  const stored = await page.evaluate(async () => [
    localStorage.length,
    sessionStorage.length,
    (await indexedDB.databases()).length,
    (await caches.keys()).length,
  ]);
  expect(stored).toEqual([0, 0, 0, 0]);
});

test('signing out leaves no list behind', async ({ page }) => {
  const { name } = await namedDocument(page);
  await page.reload();
  await expect(card(page, name)).toBeVisible();
  // Not the real sign-out: the other tests use the same session.
  await page.route('**/api/auth/sign-out', (route) => route.fulfill({ json: { success: true } }));
  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/signin');

  // Both are asked for at once. The worst order: the list arrives first.
  let end = () => undefined as void;
  const ended = new Promise<void>((resolve) => (end = resolve));
  await page.route('**/api/auth/get-session', async (route) => {
    await ended;
    await route.fulfill({ json: null });
  });
  const list = page.waitForResponse('**/v1/documents?*');
  await page.goBack();
  await (await list).finished();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('All documents');
  await expect(page.getByText(name)).toHaveCount(0);
  end();
  await expect(page).toHaveURL('/signin?next=%2Fdocs');
  await expect(page.getByText(name)).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 700 } });

  test('has a menu and a New button, and nothing scrolls sideways', async ({ page }) => {
    const { name } = await namedDocument(page);
    await page.reload();
    await expect(card(page, name)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Trash' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trash');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'New', exact: true }).click();
    await expect(page).toHaveURL(/\/doc\//);
  });
});
