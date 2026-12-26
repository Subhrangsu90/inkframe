import { expect, test, type Locator, type Page } from '@playwright/test';
import { newDocument, openDocument, otherBrowser, trash } from './documents';

const texts = (editor: Locator) =>
  editor
    .locator('tr')
    .evaluateAll((rows) => rows.map((row) => [...row.children].map((c) => c.textContent)));

/** A table of three by three with a letter in each cell. */
const openTable = async (page: Page) => {
  const id = await newDocument(page);
  const opened = await openDocument(page, id);
  await opened.editor.click();
  await page.keyboard.type('/table');
  await page.keyboard.press('Enter');
  for (const letter of 'abcdefghi') {
    await page.keyboard.type(letter);
    if (letter !== 'i') await page.keyboard.press('Tab');
  }
  const { editor } = opened;
  const cell = (text: string) =>
    editor.locator('td, th').filter({ hasText: new RegExp(`^${text}$`) });
  await expect(cell('i')).toBeVisible();
  return { id, cell, ...opened };
};
const handle = (page: Page, name: string) => page.getByRole('button', { name: `${name} options` });
const item = (page: Page, name: string) =>
  page
    .getByRole('menu')
    .getByRole(name === 'Header row' ? 'menuitemcheckbox' : 'menuitem', { name });

test('a table is made with the slash menu, filled with Tab and kept', async ({ page }) => {
  const { editor, status, cell } = await openTable(page);
  await expect(editor.locator('th')).toHaveText(['a', 'b', 'c']);
  await cell('i').click();
  await page.keyboard.press('Tab');
  await page.keyboard.type('j');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('I');
  await expect(status).toHaveText('Saved');
  await page.reload();
  await expect
    .poll(() => texts(editor))
    .toEqual([
      ['a', 'b', 'c'],
      ['d', 'e', 'f'],
      ['g', 'h', 'I'],
      ['j', '', ''],
    ]);
});

test('handles for the column, the row and the table change it with the mouse', async ({ page }) => {
  const { editor, cell } = await openTable(page);
  await cell('e').hover();
  await handle(page, 'Column').click();
  await expect(editor.locator('.selectedCell')).toHaveText(['b', 'e', 'h']);
  await item(page, 'Insert column right').click();
  await expect(editor).toBeFocused();
  await page.keyboard.type('new');
  expect((await texts(editor))[0]).toEqual(['a', 'b', 'new', 'c']);

  await cell('e').hover();
  await handle(page, 'Row').click();
  await item(page, 'Delete row').click();
  await expect(editor.locator('tr')).toHaveCount(2);

  await cell('g').hover();
  await handle(page, 'Table').click();
  await expect(item(page, 'Header row')).toHaveAttribute('aria-checked', 'true');
  await item(page, 'Header row').click();
  await expect(editor.locator('th')).toHaveCount(0);

  // The toolbar works on the whole column that a handle selected.
  await cell('g').hover();
  await handle(page, 'Column').click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.press('ControlOrMeta+b');
  await expect(editor.locator('strong')).toHaveText(['a', 'g']);

  await handle(page, 'Table').click();
  await item(page, 'Delete table').click();
  await expect(editor.locator('table')).toHaveCount(0);
});

test('no handle covers the cell it belongs to, wherever the page is scrolled', async ({ page }) => {
  const { editor, cell } = await openTable(page);
  const scroller = page.locator('main');
  for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
  for (const [from, name] of [
    ['start', 'a'],
    ['start', 'd'],
    ['end', 'i'],
  ] as const) {
    await editor
      .locator('table')
      .evaluate((table, block) => table.scrollIntoView({ block }), from as ScrollLogicalPosition);
    await cell(name).scrollIntoViewIfNeeded();
    await cell(name).hover();
    await expect(handle(page, 'Column')).toBeVisible();
    await expect(handle(page, 'Row')).toBeVisible();
    const box = (await cell(name).boundingBox())!;
    const area = (await scroller.boundingBox())!;
    for (const part of ['Column', 'Row', 'Table']) {
      const at = (await handle(page, part).boundingBox())!;
      const across = Math.min(at.x + at.width, box.x + box.width) - Math.max(at.x, box.x);
      const down = Math.min(at.y + at.height, box.y + box.height) - Math.max(at.y, box.y);
      expect(across > 0 && down > 8, `${part} of ${name}`).toBe(false);
      expect(at.y).toBeGreaterThanOrEqual(area.y);
      expect(at.y + at.height).toBeLessThanOrEqual(area.y + area.height);
    }
  }
});

test('the tools work with the keyboard alone', async ({ page }) => {
  const { editor, cell } = await openTable(page);
  await cell('e').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(handle(page, 'Column')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(handle(page, 'Row')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(item(page, 'Insert row above')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(handle(page, 'Row')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(editor).toBeFocused();
  await page.keyboard.type('new');
  await expect.poll(async () => (await texts(editor))[2]).toEqual(['new', '', '']);
});

test('a border is dragged to make a column wider, and Esc stops it', async ({ page }) => {
  const { editor, cell, status } = await openTable(page);
  const width = async (text: string) => (await cell(text).boundingBox())!.width;
  const drag = async (by: number) => {
    const box = (await cell('d').boundingBox())!;
    await page.mouse.move(box.x + box.width, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + by, box.y + 10, { steps: 4 });
  };
  const before = await width('d');
  const last = await width('f');
  await drag(60);
  await page.mouse.up();
  await expect.poll(async () => Math.round((await width('d')) - before)).toBe(60);
  await expect.poll(async () => Math.round(await width('f'))).toBe(Math.round(last));
  await expect(status).toHaveText('Saved');
  await drag(60);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(async () => Math.round((await width('d')) - before)).toBe(60);
  await page.reload();
  await expect(editor.locator('table')).toBeVisible();
  expect(Math.round((await width('d')) - before)).toBe(60);
});

test('arrow keys go between cells, and leave a table at the edge of a document', async ({
  page,
}) => {
  const { editor, cell } = await openTable(page);
  await cell('b').click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('1');
  await expect.poll(async () => (await texts(editor))[1]!.join()).toMatch(/^d,(1e|e1),f$/);
  await cell('b').click();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('Above');
  await expect(editor.locator('> p').first()).toHaveText('Above');
});

/** Drags over a, b, d and e. */
const selectFour = async (page: Page, { editor, cell }: Awaited<ReturnType<typeof openTable>>) => {
  await cell('a').hover();
  await page.mouse.down();
  await cell('e').hover();
  await page.mouse.up();
  await expect(editor.locator('.selectedCell')).toHaveCount(4);
};

test('cells are selected with the mouse and colored', async ({ page }) => {
  const table = await openTable(page);
  const { editor } = table;
  await selectFour(page, table);
  const color = page.getByRole('combobox', { name: 'Cell color' });
  if (!(await color.isVisible())) await page.getByRole('button', { name: 'More tools' }).click();
  await color.click();
  await page.getByRole('option', { name: 'Teal' }).click();
  await expect(editor.locator('[data-background="teal"]')).toHaveText(['a', 'b', 'd', 'e']);
});

test('cells are copied to another place in the table', async ({ page, browserName }) => {
  // There a test would paste what the person at this computer copied last.
  const isReal = browserName === 'webkit' && process.platform === 'win32';
  test.skip(isReal, 'WebKit on Windows uses the real clipboard.');
  const table = await openTable(page);
  const { editor, cell } = table;
  await selectFour(page, table);
  await page.keyboard.press('ControlOrMeta+c');
  await cell('i').click();
  await page.keyboard.press('ControlOrMeta+v');
  await expect
    .poll(() => texts(editor))
    .toEqual([
      ['a', 'b', 'c', ''],
      ['d', 'e', 'f', ''],
      ['g', 'h', 'a', 'b'],
      ['', '', 'd', 'e'],
    ]);
  await expect(editor.locator('tr').nth(2).locator('th')).toHaveCount(0);
});

test('two people work in one table', async ({ page, browser }) => {
  const { id, editor, cell } = await openTable(page);
  const other = await otherBrowser(page, browser);
  const { editor: theirs } = await openDocument(other, id);
  await expect(theirs.locator('td')).toHaveCount(6);
  await theirs.locator('td').first().click();
  await cell('b').hover();
  await handle(page, 'Column').click();
  await item(page, 'Insert column left').click();
  await page.keyboard.type('mine');
  await expect(theirs.locator('tr').first().locator('th')).toHaveCount(4);
  // Their cursor is still in the same cell.
  await other.keyboard.type('theirs ');
  await expect.poll(async () => (await texts(editor))[1]![0]).toMatch(/theirs/);
  await expect.poll(() => texts(theirs)).toEqual(await texts(editor));
  await other.context().close();
});

test('on a phone one handle has everything, and only the table scrolls', async ({ browser }) => {
  const context = await browser.newContext({
    storageState: await (async () => test.info().project.use.storageState as string)(),
    viewport: { width: 320, height: 640 },
    hasTouch: true,
  });
  const page = await context.newPage();
  const { id, editor, cell } = await openTable(page);
  await cell('d').tap();
  const options = handle(page, 'Table');
  await expect(options).toHaveCount(1);
  const box = (await options.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await options.tap();
  await item(page, 'Insert column right').tap();
  await expect(editor.locator('tr').first().locator('th')).toHaveCount(4);
  const wide = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth - innerWidth,
    table: (({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)(
      document.querySelector('.nib-table')!,
    ),
  }));
  expect(wide.page).toBe(0);
  expect(wide.table).toBeGreaterThan(0);
  await trash(page, id);
  await context.close();
});
