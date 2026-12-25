import { expect, test } from '@playwright/test';
import { newDocument, openDocument, otherBrowser } from './documents';

const HINT = 'Type / for commands…';

test('a block is inserted with the keyboard alone, and is saved', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  const menu = page.getByRole('listbox', { name: 'Insert a block' });
  await expect(editor).toHaveAttribute('aria-placeholder', HINT);
  await editor.click();
  await page.keyboard.type('/');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('option', { name: 'Heading 2' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Enter');
  await page.keyboard.type('Plan');
  await expect(editor.locator('h2')).toHaveText('Plan');

  await page.keyboard.press('Enter');
  await page.keyboard.type('/todo');
  await expect(menu.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await page.keyboard.type('Buy milk');
  const check = async () => {
    await expect(editor).toHaveText('PlanBuy milk');
    await expect(editor.getByRole('checkbox', { name: 'Buy milk' })).toBeVisible();
  };
  await check();
  await expect(editor).not.toHaveAttribute('aria-placeholder');
  await expect(status).toHaveText('Saved');
  await page.reload();
  await check();
});

test('Esc keeps the text, and a / in a text opens nothing', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const menu = page.getByRole('listbox', { name: 'Insert a block' });
  await editor.click();
  await page.keyboard.type('and/or /');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await page.keyboard.type('x');
  await page.keyboard.press('Enter');
  await expect(editor.locator('p')).toHaveText(['and/or /x', '']);
  await page.keyboard.type('1 / 2');
  await expect(menu).toHaveCount(0);
});

test('a click inserts below the text, and the other person sees it', async ({ page, browser }) => {
  const id = await newDocument(page);
  const { editor } = await openDocument(page, id);
  const { editor: other } = await openDocument(await otherBrowser(page, browser), id);
  await editor.click();
  await page.keyboard.type('Intro /');
  await page.getByRole('option', { name: 'Quote' }).click();
  await expect(editor).toBeFocused();
  await page.keyboard.type('Quoted');
  for (const view of [editor, other]) {
    await expect(view.locator('> p')).toHaveText('Intro');
    await expect(view.locator('p + blockquote')).toHaveText('Quoted');
  }
});

for (const [name, width] of [
  ['a computer', 1280],
  ['a phone', 320],
] as const) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport: { width, height: 640 }, hasTouch: width === 320 });

    test('the menu stays in the window and at the text', async ({ page }) => {
      const { editor } = await openDocument(page, await newDocument(page));
      const menu = page.getByRole('listbox', { name: 'Insert a block' });
      await editor.click();
      const check = async () => {
        await expect(menu).toBeVisible();
        const box = (await menu.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(640);
        const line = (await editor.locator('p').last().boundingBox())!;
        const gap = Math.min(
          Math.abs(box.y - (line.y + line.height)),
          Math.abs(line.y - (box.y + box.height)),
        );
        expect(gap).toBeLessThan(8);
        return box.y > line.y;
      };
      await page.keyboard.type('/');
      expect(await check()).toBe(true);
      const option = menu.getByRole('option').first();
      if (width === 320) {
        expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.keyboard.press('Escape');
      await page.keyboard.press('Backspace');
      for (let i = 0; i < 30; i++) await page.keyboard.press('Enter');
      await page.keyboard.type('/');
      expect(await check()).toBe(false);
      // The last item can be reached with the keys.
      for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('option', { name: 'Callout' })).toBeInViewport();
      await page.keyboard.press('Enter');
      await expect(editor.getByRole('note')).toHaveCount(1);
    });
  });
}
