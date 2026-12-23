import { expect, test } from '@playwright/test';

test('typing, a new paragraph, undo and redo', async ({ page }) => {
  await page.goto('/doc/test');
  const editor = page.getByRole('textbox', { name: 'Document' });
  await editor.click();
  await page.keyboard.type('Hello  world');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second');
  // toHaveText collapses spaces, so the double space is checked on its own.
  await expect(editor.locator('p')).toHaveText(['Hello world', 'Second']);
  expect(await editor.locator('p').first().textContent()).toBe('Hello  world');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor).not.toContainText('Second');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(editor.locator('p')).toHaveText(['Hello world', 'Second']);
});

// Decision D13: nothing the person writes is kept in the browser.
test('the text is not stored in the browser', async ({ page, context }) => {
  await page.goto('/doc/test');
  const editor = page.getByRole('textbox', { name: 'Document' });
  await editor.click();
  await page.keyboard.type('Private');
  await expect(editor).toHaveText('Private');

  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
  }));
  expect(stored).toEqual({ local: 0, session: 0, databases: 0, caches: 0 });
  expect(await context.cookies()).toEqual([]);

  await page.reload();
  await expect(editor).toHaveText('');
});
