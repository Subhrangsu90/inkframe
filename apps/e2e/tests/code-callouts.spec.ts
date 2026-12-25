import { expect, test, type Page } from '@playwright/test';
import { newDocument, openDocument, otherBrowser } from './documents';

const codeBlock = (page: Page) => {
  const block = page.locator('.nib-code');
  return {
    block,
    code: block.locator('pre code'),
    language: block.getByRole('combobox', { name: 'Language' }),
    button: (name: string) => block.getByRole('button', { name }),
  };
};
/** The words the browser paints in one of the colors. */
const colored = (page: Page, kind: string) =>
  page.evaluate(
    (name) =>
      [...(CSS.highlights.get(name) ?? [])].map(({ startContainer, startOffset, endOffset }) =>
        startContainer.textContent!.slice(startOffset, endOffset),
      ),
    `nib-token-${kind}`,
  );
const tops = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top));

test('code is written with the keyboard, colored, and saved', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  const { block, code, language } = codeBlock(page);
  await editor.click();
  await page.keyboard.type('```ts ');
  await expect(language).toHaveValue('typescript');
  await page.keyboard.type('if (total > 0) {');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('save("report");');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('}');
  const text = 'if (total > 0) {\n  save("report");\n}';
  const check = async () => {
    expect(await code.textContent()).toBe(text);
    await expect.poll(() => colored(page, 'keyword')).toEqual(['if']);
    await expect.poll(() => colored(page, 'string')).toEqual(['"report"']);
    await expect(block.locator('.nib-code-lines > div')).toHaveCount(3);
  };
  await check();
  await page.keyboard.press('ControlOrMeta+Enter');
  await page.keyboard.type('After');
  await expect(editor.locator('> p')).toHaveText('After');
  await expect(status).toHaveText('Saved');
  await page.reload();
  await check();
  // The numbers are beside their lines.
  const lineTops = await tops(page, '.nib-code-lines > div');
  expect(lineTops[1]! - lineTops[0]!).toBe(20);
  const first = await code.evaluate((element) => {
    const range = document.createRange();
    range.setStart(element.firstChild!, 0);
    range.setEnd(element.firstChild!, 2);
    const { top, height } = range.getBoundingClientRect();
    return top + height / 2;
  });
  expect(Math.abs(first - (lineTops[0]! + 10))).toBeLessThan(2);
});

test('the cursor moves through the lines, empty ones too', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const { code } = codeBlock(page);
  await editor.click();
  await page.keyboard.type('```js ');
  await page.keyboard.type('one');
  for (let i = 0; i < 2; i++) await page.keyboard.press('Enter');
  await page.keyboard.type('three');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('2');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Home');
  await page.keyboard.type('1');
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  expect(await code.textContent()).toBe('1one\n2\nthree!');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('Below');
  await expect(editor.locator('> p')).toHaveText('Below');
});

test('long lines scroll, or wrap with their numbers in place', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const { block, button } = codeBlock(page);
  const pre = block.locator('pre');
  await editor.click();
  await page.keyboard.type('``` ');
  await page.keyboard.insertText(`${'long words '.repeat(30)}end`);
  await page.keyboard.press('Enter');
  await page.keyboard.type('second');
  const isScrolled = () => pre.evaluate((one) => one.scrollWidth > one.clientWidth);
  expect(await isScrolled()).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const wrap = button('Wrap long lines');
  await expect(wrap).toHaveAttribute('aria-pressed', 'false');
  await wrap.click();
  await expect(wrap).toHaveAttribute('aria-pressed', 'true');
  await expect(editor).toBeFocused();
  expect(await isScrolled()).toBe(false);
  const numbers = await tops(page, '.nib-code-lines > div');
  const [top, second] = await pre.evaluate((one) => {
    const text = document.createTreeWalker(one, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const topOf = (word: string) => {
      text.currentNode = one;
      for (let node = text.nextNode(); node; node = text.nextNode()) {
        const at = node.textContent!.indexOf(word);
        if (at < 0) continue;
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        return range.getBoundingClientRect().top;
      }
      return NaN;
    };
    return [topOf('long'), topOf('second')] as const;
  });
  expect(second - top).toBeGreaterThan(40);
  expect(Math.abs(numbers[1]! - numbers[0]! - (second - top))).toBeLessThan(1);

  await button('Line numbers').click();
  await expect(block.locator('.nib-code-lines > div')).toHaveCount(0);
  await page.keyboard.type('!');
  await expect(pre).toContainText('second!');
});

test('the controls of code work with the keyboard alone', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const { language, button } = codeBlock(page);
  await editor.click();
  await page.keyboard.type('``` ');
  // Longer than the page is wide: what scrolls must not be one more stop.
  await page.keyboard.insertText('const a = 1; '.repeat(30));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(language).toBeFocused();
  await page.keyboard.type('Go');
  await page.keyboard.press('Tab');
  await expect(language).toHaveValue('go');
  await expect(button('Line numbers')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(button('Wrap long lines')).toHaveAttribute('aria-pressed', 'true');
  await expect(button('Wrap long lines')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button('Copy code')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button('Wrap long lines')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();

  // A callout too, and outside of both Tab leaves the editor at once.
  await page.keyboard.press('ControlOrMeta+Enter');
  await page.keyboard.type('> [!tip]');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  const kinds = editor.getByRole('combobox', { name: 'Kind of callout' });
  await expect(kinds).toBeFocused();
  await page.keyboard.type('Dan');
  await page.keyboard.press('Tab');
  await expect(kinds).toHaveValue('danger');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(editor).not.toBeFocused();
  expect(await editor.evaluate((e) => e.contains(document.activeElement))).toBe(false);
});

test('a click in code that scrolls puts the cursor there, and Tab skips it', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const { code, block } = codeBlock(page);
  await editor.click();
  await page.keyboard.type('``` ');
  await page.keyboard.insertText(`first\n${'long words '.repeat(30)}`);
  await page.keyboard.press('ControlOrMeta+Enter');
  await block.locator('pre').click({ position: { x: 300, y: 20 } });
  await expect(editor).toBeFocused();
  await page.keyboard.type('!');
  expect((await code.textContent())!.split('\n')[0]).toBe('first!');
  await editor.locator('> p').click();
  await page.keyboard.press('Tab');
  expect(await editor.evaluate((e) => e.contains(document.activeElement))).toBe(false);
});

test('copies the code, and pastes lines as they are', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test read the clipboard.');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const { editor } = await openDocument(page, await newDocument(page));
  const { block, code, button } = codeBlock(page);
  await editor.click();
  await page.keyboard.type('``` ');
  await page.evaluate(() => navigator.clipboard.writeText('a {\r\n\r\n    b\r\n}'));
  await page.keyboard.press('ControlOrMeta+v');
  expect(await code.textContent()).toBe('a {\n\n    b\n}');
  await button('Copy code').click();
  await expect(block.getByRole('status')).toHaveText('Copied');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replaceAll('\r', '')).toBe('a {\n\n    b\n}');
  await expect(block.getByRole('status')).toHaveText('');
});

test('a callout changes its kind from its icon, and the other person sees it', async ({
  page,
  browser,
}) => {
  const id = await newDocument(page);
  const { editor } = await openDocument(page, id);
  const { editor: other } = await openDocument(await otherBrowser(page, browser), id);
  await editor.click();
  await page.keyboard.type('> [!NOTE]');
  await page.keyboard.type('Figures are in thousands.');
  const note = editor.getByRole('note');
  await expect(note).toHaveAccessibleName('Information');
  await expect(other.getByRole('note')).toHaveText(/Figures are in thousands\.$/);

  await note.getByRole('combobox', { name: 'Kind of callout' }).selectOption('Warning');
  await expect(note).toHaveAccessibleName('Warning');
  await expect(other.getByRole('note')).toHaveAccessibleName('Warning');
  const color = (one: typeof note) => one.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await color(note)).toBe(await color(other.getByRole('note')));

  await editor.locator('[data-callout] p').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('After');
  await expect(editor.locator('> p')).toHaveText('After');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('the controls are large enough, and three Enters leave the code', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    const { block, language, button } = codeBlock(page);
    await editor.tap();
    await page.keyboard.type('```ts ');
    await page.keyboard.insertText('const total = sum(rows, "a long text that goes on");');
    for (const control of [
      language,
      button('Line numbers'),
      button('Wrap long lines'),
      button('Copy code'),
    ]) {
      const box = (await control.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    await button('Wrap long lines').tap();
    await expect(block).toHaveAttribute('data-wrap');
    await editor.locator('pre').tap();
    await page.keyboard.press('ControlOrMeta+End');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
    await page.keyboard.type('> [!tip]');
    await page.keyboard.type('Done');
    const kinds = editor.getByRole('combobox', { name: 'Kind of callout' });
    const box = (await kinds.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});

test('long code has colors where the screen is', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const { code, button } = codeBlock(page);
  await editor.click();
  await page.keyboard.type('```ts ');
  // Empty lines too, which have no letters to measure.
  await page.keyboard.insertText(
    Array.from({ length: 300 }, (_, i) => `return ${i};\n`).join('\n'),
  );
  const numbers = async () => (await colored(page, 'name')).map(Number);
  /** The first and the last number on the screen. */
  const visible = () =>
    code.evaluate((element) => {
      const { top, height } = element.getBoundingClientRect();
      const line = height / element.textContent!.split('\n').length;
      const at = (y: number) => Math.min(299, Math.max(0, Math.round((y - top) / line / 2)));
      return [at(0), at(innerHeight)];
    });
  const check = async () => {
    await expect
      .poll(async () => {
        const [all, [first, last]] = [await numbers(), await visible()];
        return all.length < 200 && all.includes(first!) && all.includes(last!);
      })
      .toBe(true);
  };
  await check();
  await page.keyboard.press('ControlOrMeta+Home');
  await check();
  expect(await numbers()).toContain(0);
  await code.evaluate((element) => {
    const { top, height } = element.getBoundingClientRect();
    let parent = element.parentElement!;
    while (parent.scrollHeight <= parent.clientHeight || parent.tagName === 'PRE') {
      parent = parent.parentElement!;
    }
    parent.scrollBy(0, top + height / 2);
  });
  await check();
  expect(await numbers()).not.toContain(0);
  await button('Wrap long lines').click();
  await check();
});
