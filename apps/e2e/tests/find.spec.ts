import { expect, test, type Page } from '@playwright/test';
import { newDocument, openDocument, otherBrowser, trash } from './documents';

const bar = (page: Page) => {
  const search = page.getByRole('search', { name: 'Find and replace' });
  return {
    search,
    find: search.getByRole('textbox', { name: 'Find', exact: true }),
    replacement: search.getByRole('textbox', { name: 'Replace with' }),
    count: search.getByRole('status'),
    button: (name: string) => search.getByRole('button', { name, exact: true }),
  };
};
/** How many matches the browser marks. */
const marks = (page: Page, name = 'nib-match') =>
  page.evaluate((name) => CSS.highlights.get(name)?.size ?? 0, name);
const selected = (page: Page) => page.evaluate(() => getSelection()!.toString());

const openWith = async (page: Page, ...lines: string[]) => {
  const id = await newDocument(page);
  const opened = await openDocument(page, id);
  await opened.editor.click();
  for (const [at, line] of lines.entries()) {
    if (at) await page.keyboard.press('Enter');
    await page.keyboard.type(line);
  }
  return { id, ...opened };
};

test('Ctrl+F finds text, goes round and leaves the match selected', async ({ page }) => {
  const { editor } = await openWith(page, 'One apple', 'two', 'one pear');
  // Typed at once: nothing of it may end up in the text.
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('one');
  const { search, find, count } = bar(page);
  await expect(find).toBeFocused();
  await expect(find).toHaveValue('one');
  await expect(count).toHaveText('1 of 2');
  await expect.poll(() => marks(page)).toBe(2);
  expect(await marks(page, 'nib-match-current')).toBe(1);
  await page.keyboard.press('Enter');
  await expect(count).toHaveText('2 of 2');
  await page.keyboard.press('ControlOrMeta+g');
  await expect(count).toHaveText('1 of 2');
  await page.keyboard.press('Shift+Enter');
  await expect(count).toHaveText('2 of 2');
  await expect(find).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(editor).toBeFocused();
  expect(await selected(page)).toBe('one');
  expect(await marks(page)).toBe(0);
  await page.keyboard.type('1');
  await expect(editor.locator('p')).toHaveText(['One apple', 'two', '1 pear']);
});

test('Ctrl+H replaces one or all, in one step to undo, and it is saved', async ({ page }) => {
  const { editor, status } = await openWith(page, 'red and red', '/quote');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Red');
  await page.keyboard.press('ControlOrMeta+h');
  const { find, replacement, count, button } = bar(page);
  await expect(find).toBeFocused();
  await page.keyboard.type('red');
  await replacement.fill('blue');
  await button('Next match').click();
  await button('Next match').click();
  await expect(count).toHaveText(/ of 3$/);
  await button('Replace one').click();
  await expect(count).toHaveText(/ of 2$/);
  await button('Replace all').click();
  await expect(count).toHaveText('2 replaced');
  await expect(editor.locator('p')).toHaveText(['blue and blue', 'blue']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(editor.locator('p').filter({ hasText: /red/i })).not.toHaveCount(0);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(status).toHaveText('Saved');
  await page.reload();
  await expect(editor.locator('p')).toHaveText(['blue and blue', 'blue']);
});

test('the toolbar opens it, and the match case switch narrows it', async ({ page }) => {
  await openWith(page, 'Word word');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByRole('button', { name: 'Find and replace' }).click();
  const { search, find, count, button, replacement } = bar(page);
  await expect(find).toBeFocused();
  await page.keyboard.type('word');
  await expect(count).toHaveText(/ of 2$/);
  await search.getByText('Match case').click();
  await expect(search.getByRole('switch', { name: 'Match case' })).toBeChecked();
  await expect(count).toHaveText('1 of 1');
  await expect(replacement).toBeHidden();
  await button('Replace').click();
  await expect(replacement).toBeVisible();
  await button('Close').click();
  await expect(search).toBeHidden();
});

test('it scrolls to a match, also from outside the text', async ({ page }) => {
  const lines = Array.from({ length: 60 }, (_, at) => (at === 5 ? 'needle' : `line ${at}`));
  const { editor } = await openWith(page, ...lines);
  await page.getByRole('link', { name: 'Back to documents' }).focus();
  await page.keyboard.press('ControlOrMeta+f');
  await expect(editor.getByText('needle')).not.toBeInViewport();
  await page.keyboard.type('needle');
  await expect(editor.getByText('needle')).toBeInViewport();
  // Only near the screen, and it follows the scrolling.
  await bar(page).find.fill('line');
  await expect(bar(page).count).toHaveText(/ of 59$/);
  await expect.poll(() => marks(page)).toBeGreaterThan(10);
  await editor.locator('p').last().scrollIntoViewIfNeeded();
  await expect.poll(() => marks(page)).toBeGreaterThan(10);
});

test('someone else can type meanwhile, and a reader can find but not replace', async ({
  page,
  browser,
}) => {
  // Two browsers and a reload take Firefox a while.
  test.slow();
  const { id, editor, status } = await openWith(page, 'one', 'one');
  await expect(status).toHaveText('Saved');
  const otherPage = await otherBrowser(page, browser);
  const { editor: other } = await openDocument(otherPage, id);
  await page.keyboard.press('ControlOrMeta+f');
  const { find, count } = bar(page);
  await find.fill('one');
  await find.press('Enter');
  await expect(count).toHaveText('2 of 2');
  await other.locator('p').first().click();
  await otherPage.keyboard.press('Home');
  await otherPage.keyboard.type('one ');
  // The same match, now with one more before it.
  await expect(count).toHaveText('3 of 3');
  await expect(find).toBeFocused();

  await trash(page, id);
  await page.reload();
  await expect(editor).toHaveAttribute('aria-readonly', 'true');
  // The latest edits of the other person are here too.
  await expect(status).toHaveText('View only');
  await page.keyboard.press('ControlOrMeta+h');
  await expect(find).toBeFocused();
  await page.keyboard.type('one');
  await expect(count).toHaveText('1 of 3');
  await expect(bar(page).button('Replace')).toHaveCount(0);
  await otherPage.context().close();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('it fits, and its controls are large enough', async ({ page }) => {
    const { editor } = await openWith(page, 'one two one');
    await page.getByRole('button', { name: 'Find and replace' }).tap();
    const { search, find, button, count } = bar(page);
    await find.fill('one');
    await button('Replace').tap();
    await expect(count).toHaveText(/ of 2$/);
    for (const control of await search.locator('button, input[type="text"], label.switch').all()) {
      const box = (await control.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    expect((await find.boundingBox())!.width).toBeGreaterThanOrEqual(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await expect(editor.getByText('one two one')).toBeInViewport();
  });
});
