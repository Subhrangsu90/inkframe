import { expect, test, type Page } from '@playwright/test';
import { newDocument, openDocument, otherBrowser } from './documents';

const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Formatting' });
const choose = async (page: Page, list: string, option: string) => {
  await toolbar(page).getByRole('combobox', { name: list, exact: true }).click();
  await page
    .getByRole('listbox', { name: list, exact: true })
    .getByRole('option', { name: option, exact: true })
    .click();
};
const styleOf = (page: Page, selector: string, property: string) =>
  page
    .locator(`.nib-document ${selector}`)
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

test('font, size, color and highlight change the selected text and are saved', async ({
  page,
  browser,
}) => {
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id);
  await editor.click();
  await page.keyboard.type('Styled');
  await page.keyboard.press('ControlOrMeta+a');
  await choose(page, 'Font', 'Georgia');
  await choose(page, 'Font size in points', '24');
  await choose(page, 'Text color', 'Red');
  await choose(page, 'Highlight', 'Yellow');
  await expect(editor).toBeFocused();
  await expect(editor.locator('[data-font=georgia] [data-size="24"] mark span')).toHaveText(
    'Styled',
  );
  expect(await styleOf(page, '[data-size]', 'font-size')).toBe('32px');
  // On a highlight, the tone with more contrast.
  expect(await styleOf(page, 'span[data-color]', 'color')).toBe('rgb(142, 0, 11)');
  expect(await styleOf(page, 'mark', 'background-color')).toBe('rgb(255, 240, 163)');
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await styleOf(page, 'span[data-color]', 'color')).toBe('rgb(254, 166, 156)');

  await expect(status).toHaveText('Saved');
  const other = await otherBrowser(page, browser);
  const { editor: theirs } = await openDocument(other, id);
  await expect(theirs.locator('[data-font=georgia] [data-size="24"] mark span')).toHaveText(
    'Styled',
  );
  await other.context().close();
});

test('fonts load from the app, and only when they are used', async ({ page }) => {
  const fonts: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('.woff2')) fonts.push(request.url());
  });
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Wide');
  await page.evaluate(() => document.fonts.ready);
  expect(fonts.filter((url) => /Carlito|Gelasio|Arimo/.test(url))).toEqual([]);
  await page.keyboard.press('ControlOrMeta+a');
  const width = () =>
    editor.locator('p').evaluate((p) => {
      const range = document.createRange();
      range.selectNodeContents(p);
      return range.getBoundingClientRect().width;
    });
  const before = await width();
  await choose(page, 'Font', 'Calibri');
  await expect.poll(() => fonts.some((url) => /Carlito-400-normal/.test(url))).toBe(true);
  await expect.poll(width).not.toBe(before);
  for (const url of fonts) expect(new URL(url).origin).toBe(new URL(page.url()).origin);
});

test('a size can be typed, and the text to change stays visible', async ({ page, browserName }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Big words');
  await page.keyboard.press('ControlOrMeta+a');
  const size = toolbar(page).getByRole('combobox', { name: 'Font size in points' });
  await size.click();
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => CSS.highlights.has('nib-selection'))).toBe(true);
  }
  await page.keyboard.type('30');
  await page.keyboard.press('Enter');
  await expect(editor).toBeFocused();
  await expect(editor.locator('[data-size="30"]')).toHaveText('Big words');
  await toolbar(page).getByRole('button', { name: 'Larger text' }).click();
  await expect(editor.locator('[data-size="31"]')).toHaveText('Big words');
  await expect(size).toHaveValue('31');
  // The selection is back, so typing replaces it.
  await expect.poll(() => page.evaluate(() => getSelection()?.isCollapsed)).toBe(false);
  await page.keyboard.type('New');
  await expect(editor).toHaveText('New');
});

test('Ctrl+K makes a link that can be opened, changed and removed', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Read this');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+k');
  const field = page.getByRole('textbox', { name: 'Link address' });
  // Without waiting: what is typed at once must not replace the selected text.
  await page.keyboard.type('not an address');
  await expect(field).toHaveValue('not an address');
  await expect(editor).toHaveText('Read this');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Enter a web or email address');
  await field.fill('example.com/page');
  await page.keyboard.press('Enter');
  await expect(editor.locator('a')).toHaveAttribute('href', 'https://example.com/page');
  await expect(editor).toBeFocused();

  await editor.locator('a').click();
  const card = page.getByRole('group', { name: 'Link' });
  await expect(card).toBeVisible();
  const open = card.getByRole('link');
  await expect(open).toHaveAttribute('href', 'https://example.com/page');
  await expect(open).toHaveAttribute('rel', /noopener/);
  await card.getByRole('button', { name: 'Change link' }).click();
  await expect(field).toHaveValue('https://example.com/page');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await editor.locator('a').click();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('button', { name: 'Remove link' }).click();
  await expect(editor.locator('a')).toHaveCount(0);
  await expect(editor).toHaveText('Read this');
  await expect(status).toHaveText('Saved');
});

test('the browser keeps none of the new shortcuts for itself', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('a');
  await page.keyboard.press('ControlOrMeta+a');
  for (const [keys, tag] of [
    ['ControlOrMeta+Alt+h', 'mark'],
    ['ControlOrMeta+Alt+7', 'small'],
    ['ControlOrMeta+Shift+Comma', 'sub'],
    ['ControlOrMeta+Shift+Period', 'sup'],
  ] as const) {
    await page.keyboard.press(keys);
    await expect(editor.locator(tag)).toHaveText('a');
  }
  await page.keyboard.press('ControlOrMeta+Backslash');
  await expect(editor.locator('p > :is(mark, small, sub, sup)')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('colors and links fit the screen and are easy to tap', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    await editor.tap();
    await page.keyboard.type('Small screen');
    await page.keyboard.press('ControlOrMeta+a');
    await toolbar(page).getByRole('combobox', { name: 'Text color' }).tap();
    const list = page.getByRole('listbox', { name: 'Text color' });
    const box = (await list.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    const red = list.getByRole('option', { name: 'Red', exact: true });
    const cell = (await red.boundingBox())!;
    expect([cell.width, cell.height]).toEqual([44, 44]);
    await red.tap();
    await expect(editor.locator('span[data-color=red]')).toHaveText('Small screen');

    await toolbar(page).getByRole('button', { name: 'Link' }).tap();
    const field = page.getByRole('textbox', { name: 'Link address' });
    await expect(field).toBeFocused();
    const dialog = (await page.getByRole('dialog', { name: 'Add link' }).boundingBox())!;
    expect(dialog.x).toBeGreaterThanOrEqual(0);
    expect(dialog.x + dialog.width).toBeLessThanOrEqual(320);
    expect((await field.boundingBox())!.height).toBe(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});
