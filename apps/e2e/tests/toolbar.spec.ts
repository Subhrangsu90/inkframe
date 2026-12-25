import { expect, test } from '@playwright/test';
import { newDocument, openDocument, trash } from './documents';

test('the toolbar formats the selected text and keeps the selection', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  const toolbar = page.getByRole('toolbar', { name: 'Formatting' });
  const button = (name: string) => toolbar.getByRole('button', { name });
  await editor.click();
  await page.keyboard.type('Some words');
  await page.keyboard.press('ControlOrMeta+a');
  await button('Bold').click();
  await button('Underline').click();
  await expect(editor.locator('strong')).toHaveText('Some words');
  await expect(editor.locator('u')).toHaveText('Some words');
  await expect(button('Bold')).toHaveAttribute('aria-pressed', 'true');
  await expect(button('Italic')).toHaveAttribute('aria-pressed', 'false');

  await expect(editor).toBeFocused();
  await page.keyboard.type('New');
  await expect(editor).toHaveText('New');
  await expect(status).toHaveText('Saved');
});

test('undo and redo buttons apply only when there is something to do', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const undo = page.getByRole('button', { name: 'Undo' });
  const redo = page.getByRole('button', { name: 'Redo' });
  await expect(undo).toBeDisabled();
  await editor.click();
  await page.keyboard.type('Hello');
  await expect(undo).toBeEnabled();
  await expect(redo).toBeDisabled();
  await undo.click();
  await expect(editor).toHaveText('');
  await expect(undo).toBeDisabled();
  await redo.click();
  await expect(editor).toHaveText('Hello');
});

test('the toolbar works with the keyboard alone', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Two keys');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Italic' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(editor.locator('em')).toHaveText('keys');
  await page.keyboard.press('Tab');
  await expect(editor).toBeFocused();
  // ProseMirror puts the selection back 20 ms after the focus. Only a test types sooner.
  await expect.poll(() => page.evaluate(() => String(getSelection()))).toBe('keys');
  await page.keyboard.type('Still selected');
  await expect(editor.locator('em')).toHaveText('Still selected');
  await expect(editor).toHaveText('Two Still selected');
});

test('a toolbar that scrolls is one Tab stop, not two', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('banner').locator(':focus')).toHaveCount(1);
});

test('a view-only document has no toolbar', async ({ page }) => {
  const id = await newDocument(page);
  await trash(page, id);
  const { status } = await openDocument(page, id);
  await expect(status).toHaveText('View only');
  await expect(page.getByRole('toolbar')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('the toolbar scrolls in one row, and a tap keeps the text focused', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    const code = page.getByRole('button', { name: 'Inline code' });
    await editor.tap();
    await code.tap();
    await expect(editor).toBeFocused();
    await page.keyboard.type('x');
    await expect(editor.locator('code')).toHaveText('x');
    const box = (await code.boundingBox())!;
    expect([box.width, box.height]).toEqual([44, 44]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});
