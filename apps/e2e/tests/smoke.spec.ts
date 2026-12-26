import { expect, test } from '@playwright/test';
import { newDocument } from './documents';

const ownHosts = new Set(['localhost', '127.0.0.1']);

test('the app loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nib0');
});

// U4 and PLT-02: no tracking and no third-party requests. Add every new page here.
const pages = ['/', '/docs', '/docs/trash', '/signin', '/signup', '/reset'];

// The design tokens (product plan, 7.1): --nib-desk and --nib-text in each theme.
for (const [theme, desk, text] of [
  ['light', 'rgb(236, 237, 241)', 'rgb(28, 29, 38)'],
  ['dark', 'rgb(20, 21, 27)', 'rgb(236, 237, 242)'],
] as const) {
  const other = theme === 'light' ? 'dark' : 'light';

  test(`the app shows the ${theme} theme`, async ({ page }) => {
    const body = page.locator('body');

    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expect(body).toHaveCSS('background-color', desk);
    await expect(body).toHaveCSS('color', text);

    // A chosen theme wins over the computer's setting.
    await page.emulateMedia({ colorScheme: other });
    await expect(body).not.toHaveCSS('background-color', desk);
    await page.evaluate((name) => (document.documentElement.dataset['theme'] = name), theme);
    await expect(body).toHaveCSS('background-color', desk);
  });
}

test('the app shows its own fonts', async ({ page }) => {
  await page.goto('/');
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts].some(
          (font) => font.family.includes('IBM Plex Sans') && font.status === 'loaded',
        ),
      ),
    )
    .toBe(true);
});

test('the app makes no third-party requests', async ({ page }) => {
  test.slow();
  const thirdParty: string[] = [];
  let lastStart = 0;
  page.on('request', (request) => {
    lastStart = Date.now();
    const url = new URL(request.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !ownHosts.has(url.hostname)) {
      thirdParty.push(request.url());
    }
  });

  for (const path of [...pages, `/doc/${await newDocument(page)}`]) {
    await page.goto(path);
    // Only the start of a request matters here. Waiting for `networkidle` needs all of
    // them to end too, which Firefox sometimes never reports.
    await expect.poll(() => Date.now() - lastStart, { timeout: 15_000 }).toBeGreaterThan(1_000);
  }

  expect(thirdParty).toEqual([]);
});
