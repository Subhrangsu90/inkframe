import { expect, test, type Locator, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// The tests share one account, so each looks only for its own names.
const newName = (kind: string) => `${kind} ${randomUUID().slice(0, 8)}`;
const ask = async (page: Page, path: string, data: object) => {
  const headers = { origin: new URL(page.url()).origin };
  const response = await page.request.post(`/v1/${path}`, { data, headers });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { id: string }).id;
};
const newFolder = async (page: Page, parentId: string | null = null) => {
  const name = newName('Folder');
  return { id: await ask(page, 'folders', { name, parentId }), name };
};
const newLetter = async (page: Page, folderId: string | null = null) => {
  const name = newName('Letter');
  return { id: await ask(page, 'documents', { title: name, folderId }), name };
};
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Documents' });
const link = (page: Page, name: string) => sidebar(page).getByRole('link', { name });
/** The arrow that opens a folder in the sidebar. */
const contents = (page: Page, name: string) =>
  sidebar(page).getByRole('button', { name: `Contents of ${name}` });
const card = (page: Page, name: string) =>
  page.getByRole('main').getByRole('listitem').filter({ hasText: name });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const choose = async (page: Page, name: string, action: string) => {
  await page.getByRole('button', { name: `More for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
};
/**
 * Moves and waits the way a person does. The first move onto the target only enters it,
 * and the next ones are over it.
 */
const drag = async (page: Page, what: Locator, target: Locator, isTaken = true) => {
  await what.hover();
  const from = (await what.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2, { steps: 4 });
  // The sidebar is long when many tests have made folders. Scrolled before the drag has
  // started, another row would be dragged.
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.move(x + 4, y, { steps: 2 });
  if (isTaken) await expect(target).toHaveClass(/outline-dashed/);
  else await expect(target).not.toHaveClass(/outline-dashed/);
  await page.mouse.up();
};
const isIn = async (page: Page, folder: Locator, name: string) => {
  await folder.click();
  await expect(card(page, name)).toBeVisible();
};

test.beforeEach(({ page }) => page.goto('/docs').then(() => undefined));

test('makes folders with the keyboard, and documents in them', async ({ page }) => {
  await page.getByRole('button', { name: 'New folder' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'New folder' });
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New folder' })).toBeFocused();

  const [clients, asha] = [newName('Clients'), newName('Asha')];
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('Enter a name.');
  await page.keyboard.type(clients);
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText(clients);
  await expect(heading(page)).toBeFocused();
  await expect(page).toHaveTitle(`${clients} - nib0`);
  await expect(link(page, clients)).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('No documents in this folder')).toBeVisible();

  await choose(page, clients, 'New folder inside');
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.type(asha);
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText(asha);
  // The same page stays for another folder, so it has to load that one.
  await expect(page.getByText('No documents in this folder')).toBeVisible();
  await page.getByRole('button', { name: 'New document' }).click();
  await expect(page).toHaveURL(/\/doc\//);
  await page.goBack();
  await expect(heading(page)).toHaveText(asha);
  await expect(card(page, 'Untitled document')).toHaveCount(1);
  // What is open on the page is open in the sidebar too.
  await expect(contents(page, asha)).toHaveAttribute('aria-expanded', 'true');
  await expect(link(page, 'Untitled document')).toHaveCount(1);
  await link(page, clients).click();
  await expect(page.getByText('No documents in this folder')).toBeVisible();

  // Closing it hides what is inside. Opening it from elsewhere shows it again.
  const fold = contents(page, clients);
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await fold.press('Enter');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(link(page, asha)).toHaveCount(0);
  await page.goBack();
  await expect(heading(page)).toHaveText(asha);
  await expect(link(page, asha)).toBeVisible();

  const renamed = newName('Ravi');
  await choose(page, asha, 'Rename');
  await page.getByRole('textbox', { name: 'Name' }).fill(renamed);
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText(renamed);
  await expect(page.getByRole('button', { name: `More for ${renamed}` })).toBeFocused();
  await expect(link(page, renamed)).toBeVisible();
});

test('shows the documents of a folder in the sidebar', async ({ page }) => {
  const [folder, empty] = [await newFolder(page), await newFolder(page)];
  const inside = await newFolder(page, folder.id);
  const [older, newer] = [await newLetter(page, folder.id), await newLetter(page, folder.id)];
  await page.reload();
  const arrow = contents(page, folder.name);
  await expect(arrow).toHaveAttribute('aria-expanded', 'false');
  await expect(link(page, newer.name)).toHaveCount(0);

  await arrow.press('Enter');
  await expect(arrow).toHaveAttribute('aria-expanded', 'true');
  await expect(arrow).toBeFocused();
  const group = sidebar(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: `Contents of ${folder.name}` }) });
  await expect(group.getByRole('link')).toHaveText([
    folder.name,
    inside.name,
    newer.name,
    older.name,
  ]);
  await expect(page).toHaveURL('/docs');
  await contents(page, empty.name).click();
  await expect(sidebar(page).getByText('Empty folder')).toBeVisible();

  // What is changed on the page changes here too.
  const renamed = newName('Letter');
  await choose(page, older.name, 'Rename');
  await page.getByRole('textbox', { name: 'Name' }).fill(renamed);
  await page.keyboard.press('Enter');
  await expect(group.getByRole('link')).toHaveText([folder.name, inside.name, renamed, newer.name]);
  await choose(page, newer.name, 'Move to trash');
  await expect(link(page, newer.name)).toHaveCount(0);

  await link(page, renamed).press('Enter');
  await expect(page).toHaveURL(`/doc/${older.id}`);
  // Changed elsewhere while the library was not on the screen. The folder is still open.
  const added = await newLetter(page, folder.id);
  await page.goBack();
  await expect(link(page, added.name)).toBeVisible();

  // Opening its page keeps it open. Closing it leaves the page as it is.
  await link(page, folder.name).click();
  await expect(heading(page)).toHaveText(folder.name);
  await expect(arrow).toHaveAttribute('aria-expanded', 'true');
  await arrow.click();
  await expect(link(page, added.name)).toHaveCount(0);
  await expect(card(page, added.name)).toBeVisible();
});

test('opens the deepest folder there can be', async ({ page }) => {
  let folder = await newFolder(page);
  for (let level = 2; level <= 10; level++) folder = await newFolder(page, folder.id);
  const { name } = await newLetter(page, folder.id);
  await page.goto(`/docs/folder/${folder.id}`);
  await expect(card(page, name)).toBeVisible();
  await expect(link(page, name)).toBeVisible();
});

test('shows more documents of a large folder in the sidebar', async ({ page }) => {
  const folder = await newFolder(page);
  const names = [];
  for (let at = 0; at < 52; at++) names.push((await newLetter(page, folder.id)).name);
  await page.reload();
  await contents(page, folder.name).click();
  await expect(link(page, names[2]!)).toBeVisible();
  await expect(link(page, names[0]!)).toHaveCount(0);
  await page.getByRole('button', { name: `Show more in ${folder.name}` }).click();
  await expect(link(page, names[0]!)).toBeVisible();
  await expect(page.getByRole('button', { name: `Show more in ${folder.name}` })).toHaveCount(0);
});

test('a long name takes no room from the buttons', async ({ page }) => {
  const name = `${newName('Folder')} ${'with a long name '.repeat(12)}`.trim();
  const id = await ask(page, 'folders', { name });
  await newFolder(page, id);
  await page.goto(`/docs/folder/${id}`);
  const right = async (button: Locator) => {
    const box = await button.boundingBox();
    return box!.x + box!.width;
  };
  const edge = await right(page.getByRole('complementary'));
  expect(await right(page.getByRole('button', { name: 'New folder' }))).toBeLessThan(edge);
  expect(await right(contents(page, name))).toBeLessThan(edge);
  expect(await right(page.getByRole('button', { name: `More for ${name}` }))).toBeLessThan(1280);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);
});

test('moves a document by menu, with the keyboard, and back with Undo', async ({ page }) => {
  const [from, to] = [await newFolder(page), await newFolder(page)];
  const { name } = await newLetter(page, from.id);
  await page.goto(`/docs/folder/${from.id}`);

  await page.getByRole('button', { name: `More for ${name}` }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Move to folder' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: `Move “${name}”` });
  await expect(dialog.getByRole('radio', { name: from.name })).toBeFocused();
  await expect(dialog.getByRole('radio', { name: from.name })).toBeChecked();
  await dialog.getByRole('radio', { name: to.name }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'Move' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText(`Moved “${name}” to “${to.name}”`);
  await expect(card(page, name)).toHaveCount(0);
  await expect(heading(page)).toBeFocused();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page, name)).toBeVisible();

  await choose(page, name, 'Move to folder');
  await dialog.getByRole('radio', { name: 'No folder' }).check();
  await dialog.getByRole('button', { name: 'Move' }).click();
  await expect(card(page, name)).toHaveCount(0);
  await link(page, 'All documents').click();
  await expect(card(page, name)).toBeVisible();
  // It stays in this list, so the focus stays on it.
  await choose(page, name, 'Move to folder');
  await expect(dialog.getByRole('radio', { name: 'No folder' })).toBeFocused();
  await dialog.getByRole('radio', { name: to.name }).check();
  await dialog.getByRole('button', { name: 'Move' }).click();
  await expect(page.getByRole('button', { name: `More for ${name}` })).toBeFocused();
  await isIn(page, link(page, to.name), name);
});

test('says why a document was not moved', async ({ page }) => {
  const [folder, { name }] = [await newFolder(page), await newLetter(page)];
  await page.reload();
  await choose(page, name, 'Move to folder');
  const dialog = page.getByRole('dialog', { name: `Move “${name}”` });
  await dialog.getByRole('radio', { name: folder.name }).check();
  // Deleted in another tab in the meantime.
  const headers = { origin: new URL(page.url()).origin };
  await page.request.delete(`/v1/folders/${folder.id}`, { headers });
  await dialog.getByRole('button', { name: 'Move' }).click();
  await expect(dialog.getByRole('alert')).toContainText('This folder no longer exists.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(card(page, name)).toBeVisible();
});

test('moves documents and folders by dragging', async ({ page }) => {
  const [first, second] = [await newFolder(page), await newFolder(page)];
  const inside = await newFolder(page, first.id);
  const { name } = await newLetter(page);
  await page.reload();
  await drag(page, card(page, name).getByRole('link'), link(page, second.name));
  await expect(page.getByRole('status')).toContainText(`Moved “${name}” to “${second.name}”`);
  await expect(page).toHaveURL('/docs');

  // Not into itself or what is inside it: nothing happens.
  let requests = 0;
  page.on('request', (request) => (requests += request.method() === 'PATCH' ? 1 : 0));
  await contents(page, first.name).click();
  await drag(page, link(page, first.name), link(page, inside.name), false);
  await drag(page, link(page, first.name), link(page, second.name));
  await expect(page.getByRole('status')).toContainText(`Moved “${first.name}” to “${second.name}”`);
  expect(requests).toBe(1);
  await contents(page, second.name).click();
  await expect(link(page, first.name)).toBeVisible();

  // Also a document of the sidebar, out of a folder and into the one inside the other.
  await drag(page, link(page, name), link(page, inside.name));
  await expect(page.getByRole('status')).toContainText(`Moved “${name}” to “${inside.name}”`);
  await expect(link(page, name)).toHaveCount(0);
  await isIn(page, link(page, inside.name), name);
});

test('deletes a folder, and its documents are in the trash', async ({ page }) => {
  const outer = await newFolder(page);
  const inner = await newFolder(page, outer.id);
  const { name } = await newLetter(page, inner.id);
  await page.goto(`/docs/folder/${outer.id}`);
  await choose(page, outer.name, 'Delete folder');
  const dialog = page.getByRole('dialog', {
    name: `Delete the folder “${outer.name}” and the folder inside it?`,
  });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: `More for ${outer.name}` })).toBeFocused();

  await choose(page, outer.name, 'Delete folder');
  await dialog.getByRole('button', { name: 'Delete folder' }).click();
  await expect(page).toHaveURL('/docs');
  await expect(heading(page)).toBeFocused();
  await expect(page.getByRole('status')).toContainText(
    `Deleted “${outer.name}”. 1 document moved to the trash`,
  );
  await expect(link(page, outer.name)).toHaveCount(0);
  await expect(link(page, inner.name)).toHaveCount(0);
  await expect(card(page, name)).toHaveCount(0);

  await link(page, 'Trash').click();
  await choose(page, name, 'Restore');
  await link(page, 'All documents').click();
  await expect(card(page, name)).toBeVisible();

  // Its old address, and one that never was.
  for (const id of [outer.id, 'typo']) {
    await page.goto(`/docs/folder/${id}`);
    await expect(page.getByText("This folder doesn't exist")).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Go to all documents' }).click();
  await expect(heading(page)).toHaveText('All documents');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('has the folders in the menu, and moves by menu', async ({ page }) => {
    const folder = await newFolder(page);
    const { name } = await newLetter(page);
    await page.reload();
    await choose(page, name, 'Move to folder');
    const radio = page.getByRole('radio', { name: folder.name });
    const row = page.getByRole('dialog').locator('label').filter({ hasText: folder.name });
    expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await row.click();
    await expect(radio).toBeChecked();
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    const arrow = contents(page, folder.name);
    const { width, height } = (await arrow.boundingBox())!;
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    await arrow.click();
    await expect(menu.getByRole('link', { name })).toBeVisible();
    await menu.getByRole('link', { name: folder.name }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(heading(page)).toHaveText(folder.name);
    await expect(card(page, name)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await page.getByRole('button', { name: 'Open menu' }).click();
    await menu.getByRole('button', { name: 'New folder' }).click();
    await expect(menu).toHaveCount(0);
    const another = newName('Folder');
    await page.getByRole('dialog', { name: 'New folder' }).getByRole('textbox').fill(another);
    await page.keyboard.press('Enter');
    await expect(heading(page)).toHaveText(another);
  });
});
