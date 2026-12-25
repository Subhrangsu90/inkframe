import { expect, test } from '@playwright/test';
import { newDocument, openDocument, otherBrowser, trash } from './documents';

test('lists can be typed and nested, and are saved', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('- Fruit');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Apples');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Pears');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('Bread');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('3. Third');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Fourth');

  const check = async () => {
    const outer = editor.locator('> ul > li > div > p');
    await expect(outer).toHaveText(['Fruit', 'Bread']);
    await expect(editor.locator('ul ul p')).toHaveText(['Apples', 'Pears']);
    await expect(editor.locator('ol[start="3"] p')).toHaveText(['Third', 'Fourth']);
    await expect(editor.locator('ol')).toHaveCSS('margin-top', '10px');
    await expect(editor.locator('ul ul')).toHaveCSS('margin-top', '4px');
  };
  await check();
  await expect(editor).toBeFocused();
  await expect(status).toHaveText('Saved');
  await page.reload();
  await check();
});

test('two people share a task list, and typing survives a change of its kind', async ({
  page,
  browser,
}) => {
  const id = await newDocument(page);
  const { editor } = await openDocument(page, id);
  const otherPage = await otherBrowser(page, browser);
  const { editor: other } = await openDocument(otherPage, id);
  await editor.click();
  await page.keyboard.type('[ ] Buy milk');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Call home');
  const [first, second] = [other.getByRole('checkbox').first(), other.getByRole('checkbox').last()];
  await expect(second).toHaveAccessibleName('Call home');

  // A click doesn't move the cursor of the person who types.
  await editor.getByRole('checkbox', { name: 'Buy milk' }).click();
  await expect(first).toBeChecked();
  await page.keyboard.type(' today');
  await expect(second).toHaveAccessibleName('Call home today');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(second).toBeChecked();

  await other.getByText('Buy milk').click();
  await otherPage.keyboard.press('End');
  await Promise.all([
    otherPage.keyboard.type(' and some bread', { delay: 20 }),
    page.getByRole('button', { name: 'Bullet list' }).click(),
  ]);
  for (const view of [editor, other]) {
    await expect(view.locator('ul:not([data-kind]) p')).toHaveText([
      'Buy milk and some bread',
      'Call home today',
    ]);
    await expect(view.getByRole('checkbox')).toHaveCount(0);
  }
});

test('the toolbar shows and changes the kind, and shortcuts do the same', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const button = (name: string) => page.getByRole('button', { name });
  await editor.click();
  await page.keyboard.type('One');
  await button('Numbered list').click();
  await expect(editor).toBeFocused();
  await expect(editor.locator('ol p')).toHaveText('One');
  await expect(button('Numbered list')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ControlOrMeta+Shift+6');
  await expect(editor.getByRole('checkbox')).toHaveCount(1);
  await expect(button('Task list')).toHaveAttribute('aria-pressed', 'true');
  await expect(button('Numbered list')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ControlOrMeta+Shift+7');
  await expect(editor.locator('ol p')).toHaveText('One');
  await page.keyboard.press('ControlOrMeta+Shift+8');
  await expect(editor.locator('ul p')).toHaveText('One');
  await button('Bullet list').click();
  await expect(editor.locator('> p')).toHaveText('One');
});

test('Esc and then Tab leaves a list with the keyboard', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('- One');
  await page.keyboard.press('Tab');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('toolbar').locator(':focus')).toHaveCount(1);
  await expect(editor.locator('ul p')).toHaveText('One');
});

test('a task cannot be checked in a document that is view only', async ({ page }) => {
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id);
  await editor.click();
  await page.keyboard.type('[x] Done');
  await expect(status).toHaveText('Saved');
  await trash(page, id);
  await expect(editor).toHaveAttribute('aria-readonly', 'true');
  await editor.getByRole('checkbox').click();
  await expect(editor.getByRole('checkbox')).toBeChecked();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('a tap beside a checkbox checks it, and long items wrap', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    await editor.tap();
    await page.keyboard.type(`[ ] ${'long '.repeat(20)}${'x'.repeat(60)}`);
    const box = editor.getByRole('checkbox');
    const place = (await box.boundingBox())!;
    await page.touchscreen.tap(place.x - 12, place.y + 9);
    await expect(box).toBeChecked();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(320);
    expect((await editor.locator('li p').boundingBox())!.width).toBeLessThan(320);
  });
});
