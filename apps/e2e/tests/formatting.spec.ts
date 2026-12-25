import { expect, test } from '@playwright/test';
import { newDocument, openDocument, otherBrowser } from './documents';

const formats = [
  { key: 'ControlOrMeta+b', tag: 'strong' },
  { key: 'ControlOrMeta+i', tag: 'em' },
  { key: 'ControlOrMeta+u', tag: 'u' },
  { key: 'ControlOrMeta+Shift+s', tag: 's' },
  { key: 'ControlOrMeta+Shift+m', tag: 'code' },
];

test('shortcuts format what is typed next, and the selected text', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  for (const { key, tag } of formats) {
    await page.keyboard.press(key);
    await page.keyboard.type(`${tag} `);
    await page.keyboard.press(key);
  }
  await page.keyboard.type('plain');
  for (const { tag } of formats) await expect(editor.locator(tag)).toHaveText(tag);
  await expect(editor).toHaveText('strong em u s code plain');

  await expect(status).toHaveText('Saved');
  await page.reload();
  for (const { tag } of formats) await expect(editor.locator(tag)).toHaveText(tag);

  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+b');
  await expect(editor.locator('p > strong')).toHaveText('strong em u s code plain');
  await page.keyboard.press('ControlOrMeta+b');
  await expect(editor.locator('strong')).toHaveCount(0);

  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('All new');
  await expect(editor.locator('strong')).toHaveText('All new');
  await expect(editor).toHaveText('All new');
});

test('Markdown characters format text, and Backspace takes it back', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('**bold** _italic_ ~~gone~~ `code` and snake_case_name');
  await expect(editor.locator('strong')).toHaveText('bold');
  await expect(editor.locator('em')).toHaveText('italic');
  await expect(editor.locator('s')).toHaveText('gone');
  await expect(editor.locator('code')).toHaveText('code');
  await expect(editor).toHaveText('bold italic gone code and snake_case_name');

  await page.keyboard.type(' **no**');
  await expect(editor.locator('strong')).toHaveCount(2);
  await page.keyboard.press('Backspace');
  await expect(editor.locator('strong')).toHaveCount(1);
  await expect(editor).toHaveText(/ \*\*no\*\*$/);
});

test('bold and italic use real fonts, served by the app', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.press('ControlOrMeta+i');
  await page.keyboard.type('Both');
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts]
          .filter((font) => font.status === 'loaded' && font.family.includes('Plex Sans'))
          .map((font) => `${font.weight} ${font.style}`),
      ),
    )
    .toContain('600 italic');
});

test('two people format the same words at once', async ({ page, browser }) => {
  const id = await newDocument(page);
  const other = await otherBrowser(page, browser);
  const here = await openDocument(page, id);
  const there = await openDocument(other, id);
  await here.editor.click();
  await page.keyboard.type('Together');
  await expect(there.editor).toHaveText('Together');

  await there.editor.click();
  await Promise.all([page, other].map((tab) => tab.keyboard.press('ControlOrMeta+a')));
  await Promise.all([
    page.keyboard.press('ControlOrMeta+b'),
    other.keyboard.press('ControlOrMeta+Shift+m'),
  ]);
  for (const { editor, status } of [here, there]) {
    await expect(editor.locator('strong code')).toHaveText('Together');
    await expect(status).toHaveText('Saved');
  }
  await other.context().close();
});
