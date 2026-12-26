import { expect, test, type Locator, type Page } from '@playwright/test';
import { newDocument, openDocument, otherBrowser } from './documents';

/** As the browser does it, but with what another program would have copied. */
const paste = (page: Page, data: Record<string, string>) =>
  page.getByRole('textbox', { name: 'Document' }).evaluate((dom, data) => {
    const clipboardData = new DataTransfer();
    for (const [type, value] of Object.entries(data)) clipboardData.setData(type, value);
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    dom.dispatchEvent(event);
  }, data);

const wordItem = (text: string, marker: string, level: number) =>
  `<p class=MsoListParagraph style='text-indent:-18.0pt;mso-list:l1 level${level} lfo1'><![if !supportLists]><span
style='font-family:Symbol'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;
</span></span></span><![endif]>${text}<o:p></o:p></p>`;

test('text from Word keeps its lists and structure, for everyone, and is saved', async ({
  page,
  browser,
}) => {
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id);
  const someoneElse = await openDocument(await otherBrowser(page, browser), id);
  await editor.click();
  await paste(page, {
    'text/plain': 'Plan',
    'text/html': `<html xmlns:w="urn:schemas-microsoft-com:office:word"><head><style>h1 {color:#2F5496; font-size:20pt}</style></head><body>
<h1 align=center style='text-align:center'>Plan</h1><p class=MsoNormal style='margin-left:36.0pt'><span style='font-size:30.0pt;font-family:Arial;color:black'>Indented</span></p>
${wordItem('One', '·', 1)}${wordItem('Inner', 'o', 2)}${wordItem('Two', '·', 1)}
<table><tr><td width=300><p class=MsoNormal>a</p></td><td width=100><p class=MsoNormal>b</p></td></tr></table></body></html>`,
  });
  const check = async (editor: Locator) => {
    await expect(editor.locator('h1')).toHaveCSS('text-align', 'center');
    await expect(editor.locator('h1 *')).toHaveCount(0);
    await expect(editor.locator('p[data-indent="36"] [data-size]')).toHaveCSS('font-size', '40px');
    await expect(editor.locator('> ul > li')).toHaveCount(2);
    await expect(editor.locator('> ul > li ul > li')).toHaveText('Inner');
    await expect(editor.locator('td')).toHaveText(['a', 'b']);
  };
  await check(editor);
  await check(someoneElse.editor);
  await expect(status).toHaveText('Saved');
  await page.reload();
  await check(editor);

  // One step back takes all of it away.
  await editor.click();
  // The first and the last one join the text at the cursor.
  await paste(page, { 'text/html': '<p>x</p><h2>Once</h2><p>y</p>' });
  await expect(editor.locator('h2')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor.locator('h2')).toHaveCount(0);
  await check(editor);
});

test('a page from Google Docs keeps its large title, fonts and pictures', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  // 40 by 20 pixels in one color.
  const src = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 20 });
    canvas.getContext('2d')!.fillRect(0, 0, 40, 20);
    return canvas.toDataURL('image/png');
  });
  const text = (text: string, style: string) =>
    `<p dir="ltr" style="line-height:1.38;"><span style="font-weight:400;${style}">${text}</span></p>`;
  const picture = `<span style="border:none;display:inline-block;overflow:hidden;width:301px;height:150px;"><img src="${src}" width="301" height="150" /></span>`;
  await editor.click();
  await paste(page, {
    'text/plain': 'Our town',
    'text/html': `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">${text('Our town', 'font-size:34pt;font-family:Roboto,sans-serif;color:#283592;')}${text('A letter', "font-size:11pt;font-family:'Times New Roman',serif;color:#000000;")}${text(`Beside a picture${picture}`, 'font-size:11pt;font-family:Arial,sans-serif;color:#000000;')}</b>`,
  });
  const check = async () => {
    await expect(editor.getByText('Our town')).toHaveCSS('font-size', /^45\.3/);
    await expect(editor.locator('[data-font]')).toHaveText('A letter');
    const picture = editor.locator('p:has-text("Beside a picture") + figure');
    await expect(picture).toHaveAttribute('data-state', 'ready');
    const image = picture.locator('img');
    await expect
      .poll(() => image.evaluate((one: HTMLImageElement) => one.complete && one.naturalWidth))
      .toBe(40);
    // Half of the width of the text, as on the page it comes from.
    const [all, own] = [await editor.locator('p').first().boundingBox(), await image.boundingBox()];
    expect(own!.width / all!.width).toBeCloseTo(0.5, 1);
  };
  await check();
  await expect(status).toHaveText('Saved');
  await page.reload();
  await check();
});

test('lines from VS Code become a code block', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await paste(page, {
    'text/plain': 'let a;\n  b();',
    'text/html': `<meta charset='utf-8'><div style="color: #cccccc;background-color: #1f1f1f;font-family: Consolas, 'Courier New', monospace;white-space: pre;"><div><span style="color: #569cd6;">let</span><span> a;</span></div><div><span>  b();</span></div></div>`,
    'vscode-editor-data': '{"version":1,"mode":"typescript"}',
  });
  const code = editor.locator('pre code');
  expect(await code.textContent()).toBe('let a;\n  b();');
  await expect(editor.locator('.nib-code select')).toHaveValue('typescript');
});

test('pasted HTML runs nothing and loads nothing', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('evil.example')) asked.push(request.url());
  });
  await editor.click();
  await paste(page, {
    'text/html':
      '<p onclick="window.hacked=1">Safe</p><img src="https://evil.example/a.png" onerror="window.hacked=1"><img src="x" onerror="window.hacked=1"><script>window.hacked=1</script><svg onload="window.hacked=1"></svg><iframe src="https://evil.example/"></iframe><style>@import "https://evil.example/a.css"; body { display: none }</style><a href="javascript:window.hacked=1">bad</a>',
  });
  await expect(editor).toContainText('Safe');
  await expect(editor.locator('a, img, iframe, script, svg[onload]')).toHaveCount(0);
  // Longer than an image or a script needs to fail.
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  expect(asked).toEqual([]);
});
