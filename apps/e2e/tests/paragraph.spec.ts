import { expect, test, type Page } from '@playwright/test';
import { newDocument, openDocument } from './documents';

const choose = async (page: Page, list: string, option: string) => {
  await page.getByRole('combobox', { name: list }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};

test('alignment, line spacing and indent are saved, and someone else sees them', async ({
  page,
  context,
}) => {
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id);
  const other = await openDocument(await context.newPage(), id);
  await editor.click();
  await page.keyboard.type('A centered line');
  await choose(page, 'Alignment', 'Center');
  await choose(page, 'Line spacing', 'Double');
  await page.getByRole('button', { name: 'Increase indent' }).click();
  await expect(editor).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.type('goes on');

  const check = async (lines: ReturnType<Page['locator']>) => {
    await expect(lines).toHaveText(['A centered line', 'goes on']);
    for (const line of await lines.all()) {
      await expect(line).toHaveCSS('text-align', 'center');
      // 36 points, and twice the height of a line of Plex.
      await expect(line).toHaveCSS('margin-left', '48px');
      await expect
        .poll(() => line.evaluate((p) => Math.round(parseFloat(getComputedStyle(p).lineHeight))))
        .toBe(38);
    }
  };
  await check(editor.locator('p'));
  await check(other.editor.locator('p'));
  await expect(status).toHaveText('Saved');
  await page.reload();
  await check(editor.locator('p'));
});

test('the keys align and indent, and do nothing else in the browser', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const line = editor.locator('p');
  await editor.click();
  await page.keyboard.type('One');
  await page.evaluate(() => Object.assign(window, { stillHere: true }));
  for (const [key, align] of [
    ['r', 'right'],
    ['e', 'center'],
    ['j', 'justify'],
    ['l', 'start'],
    ['Shift+R', 'right'],
    ['Shift+E', 'center'],
    ['Shift+J', 'justify'],
    ['Shift+L', 'start'],
  ]) {
    await page.keyboard.press(`ControlOrMeta+${key}`);
    await expect(line).toHaveCSS('text-align', align);
  }
  await page.keyboard.press('ControlOrMeta+]');
  await page.keyboard.press('ControlOrMeta+]');
  await expect(line).toHaveCSS('margin-left', '96px');
  await page.keyboard.press('ControlOrMeta+[');
  await expect(line).toHaveCSS('margin-left', '48px');
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await expect(line).toHaveCSS('margin-left', '0px');
  await expect(editor).toHaveText('One');
  expect(await page.evaluate(() => 'stillHere' in window)).toBe(true);
});

test.describe('in a narrow window', () => {
  test.use({ viewport: { width: 800, height: 700 } });

  test('what does not fit in the toolbar is in "More tools"', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    const more = page.getByRole('button', { name: 'More tools' });
    const quote = page.getByRole('button', { name: 'Quote' });
    await editor.click();
    await page.keyboard.type('Wise words');
    await expect(quote).toHaveCount(0);
    await more.click();
    await expect(editor).toBeFocused();
    await quote.click();
    await expect(quote).toHaveAttribute('aria-pressed', 'true');
    await choose(page, 'Alignment', 'Right');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(editor.locator('blockquote p')).toHaveCSS('text-align', 'right');
    await page.keyboard.type('!');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(editor).toHaveText('Wise words!');

    // One row, and everything is back in a wide window.
    const bar = (await page.getByRole('toolbar').boundingBox())!;
    expect(bar.height).toBe(48);
    await page.setViewportSize({ width: 1500, height: 700 });
    await expect(more).toHaveCount(0);
    await expect(quote).toBeVisible();
  });

  test('"More tools" works with the keyboard alone', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    const more = page.getByRole('button', { name: 'More tools' });
    await editor.click();
    await page.keyboard.type('One');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('End');
    await expect(more).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await expect(page.getByRole('button', { name: 'Image', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Increase indent' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(editor.locator('p')).toHaveCSS('margin-left', '96px');
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Tab');
    await expect(editor).toBeFocused();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('a tap nests an item, and eight steps still leave room for text', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    const increase = page.getByRole('button', { name: 'Increase indent' });
    await editor.tap();
    await page.keyboard.type('- one');
    await page.keyboard.press('Enter');
    await page.keyboard.type('two');
    await increase.tap();
    await expect(editor.locator('ul ul li')).toHaveText('two');
    await expect(page.getByRole('button', { name: 'More tools' })).toHaveCount(0);

    await page.keyboard.press('Enter');
    for (let i = 0; i < 2; i++) await page.keyboard.press('Enter');
    await page.keyboard.type('far');
    for (let i = 0; i < 8; i++) await increase.tap();
    await expect(increase).toBeDisabled();
    const far = (await editor.getByText('far').boundingBox())!;
    expect(far.width).toBeGreaterThan(120);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});
