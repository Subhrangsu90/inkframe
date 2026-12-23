import { expect, test } from '@playwright/test';

const ownHosts = new Set(['localhost', '127.0.0.1']);

test('the app loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inkframe');
});

// U4 and PLT-02: no tracking and no third-party requests. Add every new page here.
const pages = ['/', '/doc/test'];

test('the app makes no third-party requests', async ({ page }) => {
  const thirdParty: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !ownHosts.has(url.hostname)) {
      thirdParty.push(request.url());
    }
  });

  for (const path of pages) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }

  expect(thirdParty).toEqual([]);
});
