import { expect, test, type Page } from '@playwright/test';
import { newDocument, openDocument } from './documents';

const menu = (page: Page) => page.getByRole('toolbar', { name: 'Selected text' });

test('a menu above the selected text formats it', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  // Near the top. A click in the middle of the tall page scrolls it, and the menu
  // goes below the text when there is no room above.
  await editor.click({ position: { x: 120, y: 100 } });
  await page.keyboard.type('Some words');
  await expect(menu(page)).toHaveCount(0);

  await editor.getByText('Some words').dblclick({ position: { x: 5, y: 5 } });
  await expect(menu(page)).toBeVisible();
  const box = (await menu(page).boundingBox())!;
  const text = (await editor.locator('p').boundingBox())!;
  expect(box.y + box.height).toBeLessThan(text.y);
  expect(box.y + box.height).toBeGreaterThan(text.y - 16);

  await menu(page).getByRole('button', { name: 'Bold' }).click();
  await expect(editor.locator('strong')).toHaveText('Some');
  await expect(menu(page).getByRole('button', { name: 'Bold' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(editor).toBeFocused();
  await page.keyboard.type('New');
  await expect(menu(page)).toHaveCount(0);
  await expect(editor).toHaveText('New words');
  await expect(editor.locator('strong')).toHaveText('New');
  await expect(status).toHaveText('Saved');
});

test('the menu works with the keyboard, and closes with Esc', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('Two keys');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(editor.locator('em')).toHaveText('keys');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.type('more');
  await expect(editor).toHaveText('Two more');
});

test('the menu follows the text when it scrolls, and never covers the bars', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 500 });
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  for (let i = 0; i < 30; i++) await page.keyboard.press('Enter');
  await page.keyboard.type('Down here');
  await page.keyboard.press('Shift+Home');
  await expect(menu(page)).toBeVisible();
  const top = () => menu(page).evaluate((element) => element.getBoundingClientRect().top);
  const before = await top();
  await page.mouse.move(500, 300);
  await page.mouse.wheel(0, 60);
  await expect.poll(top).toBe(before - 60);
  await page.mouse.wheel(0, -2_000);
  await expect(menu(page)).toHaveCount(0);
  await page.mouse.wheel(0, 2_000);
  await expect(menu(page)).toBeVisible();

  await page.keyboard.press('ControlOrMeta+a');
  await expect(menu(page)).toBeVisible();
  expect((await menu(page).boundingBox())!.y).toBeGreaterThanOrEqual(52 + 48);
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 700 } });
  test.skip(({ browserName }) => browserName === 'firefox', 'Firefox has no phone mode here.');

  test('the phone shows its own menu instead', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    await editor.tap();
    await page.keyboard.type('Phone');
    await page.keyboard.press('Shift+Home');
    await page.waitForTimeout(500);
    await expect(menu(page)).toHaveCount(0);
  });
});
