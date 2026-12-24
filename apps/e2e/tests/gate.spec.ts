import { expect, type Browser, type Page } from '@playwright/test';
import { sessionFile } from '../settings';
import { ageEdits, mergeState, newDocument, openDocument } from './documents';
import { test, type OwnServices } from './own-services';

// Phase 0 gate (product plan, section 6): what was called "Saved" survives any
// part of the server failing.

/**
 * What the database alone holds. The tab is closed, as it would send a new
 * server what the old one lost, and a new server has nothing in memory.
 */
const expectStored = async (
  { page, browser, own }: { page: Page; browser: Browser; own: OwnServices },
  id: string,
  text: string,
) => {
  own.web.kill();
  await page.close();
  await own.web.start();
  const fresh = await browser.newPage({ storageState: sessionFile });
  const { editor } = await openDocument(fresh, id, own.url);
  await expect(editor).toHaveText(text);
  await fresh.close();
};

test('a server killed the moment "Saved" appears has lost nothing', async ({
  page,
  browser,
  own,
}) => {
  test.setTimeout(60_000);
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id, own.url);
  await editor.click();
  await expect(status).toHaveText('Saved');

  // Reacts within the same moment. Looking for the text from here could be so
  // late that an edit which was called saved too early is stored by then.
  await page.exposeFunction('onSaved', () => own.web.kill());
  await status.evaluate((element) => {
    let wasSaving = false;
    new MutationObserver((_changes, observer) => {
      if (element.textContent !== 'Saved') wasSaving = true;
      else if (wasSaving) {
        observer.disconnect();
        void (window as unknown as { onSaved: () => void }).onSaved();
      }
    }).observe(element, { characterData: true, childList: true, subtree: true });
  });
  // One edit, so that "Saved" is about all of it.
  await page.keyboard.insertText('Every word of it');
  await expect(status).toHaveText('Offline', { timeout: 15_000 });

  await expectStored({ page, browser, own }, id, 'Every word of it');
});

test('while the database hangs it says "Not saved", and stores the edits afterwards', async ({
  page,
  browser,
  own,
}) => {
  test.setTimeout(90_000);
  const id = await newDocument(page);
  const { editor, status, banner } = await openDocument(page, id, own.url);
  await editor.click();
  await page.keyboard.type('Before');
  await expect(status).toHaveText('Saved');

  own.database.freeze();
  await page.keyboard.type(', during');
  await expect(status).toHaveText('Not saved', { timeout: 10_000 });
  await expect(banner).toContainText("Your latest changes aren't saved yet.");
  await page.keyboard.type(' and later');
  // Longer than the server waits for one answer, so it has to try again.
  await page.waitForTimeout(6_000);
  await expect(status).toHaveText('Not saved');

  own.database.restore();
  await expect(status).toHaveText('Saved', { timeout: 20_000 });
  await expect(banner).toHaveCount(0);
  await expectStored({ page, browser, own }, id, 'Before, during and later');
});

test('without the worker or Valkey edits are still saved, and are merged later', async ({
  page,
  browser,
  own,
}) => {
  // The worker looks for forgotten edits once a minute.
  test.setTimeout(180_000);
  const id = await newDocument(page);
  const { editor, status } = await openDocument(page, id, own.url);
  const write = async (text: string) => {
    await page.keyboard.insertText(text);
    await expect(status).toHaveText('Saving…');
    await expect(status).toHaveText('Saved');
  };
  const expectMerged = (text: string, timeout: number) =>
    expect.poll(() => mergeState(id), { timeout }).toEqual({ waiting: 0, text });

  await own.worker.start();
  await editor.click();
  await write('One');
  await expectMerged('One', 20_000);

  own.worker.kill();
  await write(' two');
  // Longer than a merge would take.
  await page.waitForTimeout(8_000);
  expect(await mergeState(id)).toEqual({ waiting: 1, text: 'One' });
  await own.worker.start();
  await expectMerged('One two', 45_000);

  own.valkey.cut();
  await write(' three');
  await page.waitForTimeout(8_000);
  expect(await mergeState(id)).toEqual({ waiting: 1, text: 'One two' });
  await ageEdits(id);
  own.valkey.restore();
  // Nobody types any more: the worker finds the edits by itself.
  await expectMerged('One two three', 75_000);
  await expectStored({ page, browser, own }, id, 'One two three');
});
