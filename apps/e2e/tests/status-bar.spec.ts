import { expect, test, type Page } from '@playwright/test';
import { newDocument, openDocument } from './documents';

const counts = (page: Page) => page.locator('nib-status-bar span');

test('the status bar counts the text, and what is selected', async ({ page }) => {
  await openDocument(page, await newDocument(page));
  await expect(counts(page)).toHaveText(['0 words', '0 characters']);
  await page.getByRole('textbox', { name: 'Document' }).click();
  await page.keyboard.type('One two three');
  await expect(counts(page)).toHaveText(['3 words', '13 characters', '1 min read']);
  await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
  await expect(counts(page)).toHaveText(['1 word selected', '5 characters']);
  await page.keyboard.press('ArrowRight');
  await expect(counts(page)).toHaveText(['3 words', '13 characters', '1 min read']);

  // At the bottom of the window, below what scrolls.
  const box = (await page.locator('nib-status-bar').boundingBox())!;
  expect(box.height).toBe(28);
  expect(box.y + box.height).toBe(page.viewportSize()!.height);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 } });
  test('there is no status bar', async ({ page }) => {
    await openDocument(page, await newDocument(page));
    await expect(page.locator('nib-status-bar')).toBeHidden();
  });
});
