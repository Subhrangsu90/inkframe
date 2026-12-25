import { expect, test } from '@playwright/test';
import { newDocument, openDocument, otherBrowser } from './documents';

test('headings, quotes and dividers can be typed, and are saved', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('# Report');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Intro');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('second line');
  await page.keyboard.press('Enter');
  await page.keyboard.type('---> Quoted');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('## Next');

  const check = async () => {
    await expect(editor.locator('h1')).toHaveText('Report');
    await expect(editor.locator('p').first()).toHaveText('Introsecond line');
    await expect(editor.locator('p > br')).toHaveCount(1);
    await expect(editor.locator('hr + blockquote > p')).toHaveText('Quoted');
    await expect(editor.locator('blockquote + h2')).toHaveText('Next');
  };
  await check();
  await expect(status).toHaveText('Saved');
  await page.reload();
  await check();
});

test('shortcuts set the style, and the other person sees it', async ({ page, browser }) => {
  const id = await newDocument(page);
  const { editor } = await openDocument(page, id);
  const { editor: other } = await openDocument(await otherBrowser(page, browser), id);
  await editor.click();
  await page.keyboard.type('Title');
  for (const level of [1, 2, 3, 4, 5, 6]) {
    await page.keyboard.press(`ControlOrMeta+Alt+${level}`);
    await expect(editor.locator(`h${level}`)).toHaveText('Title');
    await expect(other.locator(`h${level}`)).toHaveText('Title');
  }
  await page.keyboard.press('ControlOrMeta+Alt+0');
  await expect(other.locator('p')).toHaveText('Title');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(other.locator('h1, h2, h3, h4, h5, h6, p')).toHaveCount(1);
});

test('headings differ in size, and blocks have space between them', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  for (const signs of ['#', '##', '###', '####', '#####']) {
    await page.keyboard.type(`${signs} a`);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.type('one');
  await page.keyboard.press('Enter');
  await page.keyboard.type('two');
  const style = (selector: string, name: string) =>
    editor
      .locator(selector)
      .last()
      .evaluate(
        (element, name) => parseFloat(getComputedStyle(element).getPropertyValue(name)),
        name,
      );
  const sizes = await Promise.all(
    ['h1', 'h2', 'h3', 'h4', 'h5'].map((tag) => style(tag, 'font-size')),
  );
  // Firefox rounds later than Chromium.
  expect(sizes.map((size) => size.toFixed(1))).toEqual(['26.7', '21.3', '17.3', '14.7', '13.3']);
  expect(await style('h1', 'margin-top')).toBe(0);
  expect(await style('h2', 'margin-top')).toBe(20);
  expect(await style('p', 'margin-top')).toBe(10);
});

test('the style list changes the text and keeps the cursor in it', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const list = page.getByRole('combobox', { name: 'Style' });
  await editor.click();
  await page.keyboard.type('Plan');
  await expect(list).toHaveText('Normal');
  await list.click();
  await expect(editor).toBeFocused();
  await expect(page.getByRole('option', { name: 'Normal' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('option', { name: 'Heading 1' }).click();
  await expect(list).toHaveText('Heading 1');
  await page.keyboard.type('s');
  await expect(editor.locator('h1')).toHaveText('Plans');

  // A click in the text closes it, and the text keeps its style.
  await list.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await editor.locator('h1').click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(editor.locator('h1')).toHaveText('Plans');
});

for (const choose of ['Enter', 'Space']) {
  test(`the style list works with the keyboard alone: ${choose}`, async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    const list = page.getByRole('combobox', { name: 'Style' });
    await editor.click();
    await page.keyboard.type('Plan');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(list).toBeFocused();
    await page.keyboard.press(choose);
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press(choose);
    await expect(editor.locator('h2')).toHaveText('Plan');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(list).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('combobox', { name: 'Font', exact: true })).toBeFocused();
  });
}

test('a divider can be clicked and deleted', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Above');
  await page.getByRole('button', { name: 'Divider' }).click();
  await page.keyboard.type('Below');
  await editor.locator('hr').click();
  await expect(editor.locator('hr.ProseMirror-selectednode')).toHaveCount(1);
  await page.keyboard.press('Delete');
  await expect(editor.locator('hr')).toHaveCount(0);
  await expect(editor.locator('p')).toHaveText(['Above', 'Below']);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('the style list fits, and a tap keeps the keyboard open', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    await editor.tap();
    await page.getByRole('combobox', { name: 'Style' }).tap();
    const box = (await page.getByRole('listbox').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
    await expect(editor).toBeFocused();
    const option = page.getByRole('option', { name: 'Heading 3' });
    expect((await option.boundingBox())!.height).toBe(44);
    await option.tap();
    await expect(editor).toBeFocused();
    await page.keyboard.type('x');
    await expect(editor.locator('h3')).toHaveText('x');
  });
});
