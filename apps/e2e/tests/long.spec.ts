import { expect } from '@playwright/test';
import {
  controlConnection,
  mergeState,
  newDocument,
  openDocument,
  otherBrowser,
} from './documents';
import { test } from './own-services';

const MINUTE = 60_000;

// Phase 0 gate. In ten real minutes the token expires, the other edits are
// merged, and the server forgets the document because its last tab closes.
test('after 10 minutes offline with edits on both sides, everything merges', async ({
  page,
  browser,
  own,
}) => {
  test.setTimeout(13 * MINUTE);
  const id = await newDocument(page);
  await own.worker.start();
  const connection = await controlConnection(page);
  const here = await openDocument(page, id, own.url);
  const other = await otherBrowser(page, browser);
  const there = await openDocument(other, id, own.url);
  await here.editor.click();
  // See the 30-second test: ProseMirror needs a moment before it takes Home.
  await page.waitForTimeout(300);
  await page.keyboard.type('middle');
  await expect(there.editor).toHaveText('middle');

  connection.cut();
  await page.keyboard.press('Home');
  await page.keyboard.type('start ');
  await there.editor.click();
  await other.keyboard.press('End');
  await other.keyboard.type(' end');
  await expect(here.status).toHaveText('Offline', { timeout: 10_000 });

  await page.waitForTimeout(5 * MINUTE);
  await page.keyboard.type('still ');
  await other.keyboard.type(' later');
  await expect(there.status).toHaveText('Saved');
  await other.context().close();

  await page.waitForTimeout(5 * MINUTE);
  await expect(here.status).toHaveText('Offline');
  await expect(here.editor).toHaveText('start still middle');
  expect(await mergeState(id)).toEqual({ waiting: 0, text: 'middle end later' });

  connection.restore();
  const all = 'start still middle end later';
  await expect(here.editor).toHaveText(all, { timeout: 20_000 });
  await expect(here.status).toHaveText('Saved');
  const fresh = await otherBrowser(page, browser);
  await expect((await openDocument(fresh, id, own.url)).editor).toHaveText(all);
  await fresh.context().close();
  await expect.poll(() => mergeState(id), { timeout: 20_000 }).toEqual({ waiting: 0, text: all });
});
