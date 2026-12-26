import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { storageUrl } from '../settings';
import { deleteForGood, newDocument, openDocument, otherBrowser, trash } from './documents';

/** A real PNG in one color. */
const png = (width = 300, height = 150): Buffer => {
  const part = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const [size, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, check]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  // 8 bits for each of red, green and blue.
  head.set([8, 2], 8);
  const row = Buffer.concat([
    Buffer.alloc(1),
    Buffer.alloc(width * 3, Buffer.from([70, 130, 120])),
  ]);
  const rows = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    part('IHDR', head),
    part('IDAT', deflateSync(rows)),
    part('IEND', Buffer.alloc(0)),
  ]);
};
const file = (buffer = png(), mimeType = 'image/png') => ({ name: 'a.png', mimeType, buffer });

const picker = (page: Page) => page.getByRole('dialog', { name: 'Add an image' });
const tool = (page: Page, name: string) =>
  page.getByRole('toolbar', { name: 'Image' }).getByRole('button', { name, exact: true });
/** Adds an image as a person does, on the line with the cursor. */
const add = async (page: Page, files = file()) => {
  await page.keyboard.type('/image');
  await page.keyboard.press('Enter');
  const chosen = page.waitForEvent('filechooser');
  await picker(page).getByRole('button', { name: 'Choose from this device' }).click();
  await (await chosen).setFiles(files);
};
const isShown = (image: Locator) =>
  expect
    .poll(() => image.evaluate((one: HTMLImageElement) => one.complete && one.naturalWidth))
    .toBe(300);
/** What a browser gives for files that are pasted or dropped. */
const transfer = (page: Page) =>
  page.evaluateHandle((data) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    const items = new DataTransfer();
    items.items.add(new File([bytes], 'a.png', { type: 'image/png' }));
    return items;
  }, png().toString('base64'));

test('an image from this device is shown at once, and is still there later', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  await add(page);
  await expect(editor).toBeFocused();
  await page.keyboard.type('Below');
  const image = editor.locator('figure img');
  await isShown(image);
  await expect(editor.locator('figure + p')).toHaveText('Below');
  await expect(editor.locator('figure')).toHaveAttribute('data-state', 'ready');
  await expect(status).toHaveText('Saved');

  await page.reload();
  await isShown(image);
  // Its size is known before the file is, so the text doesn't jump.
  await expect(image).toHaveAttribute('width', '300');
  await expect(image).toHaveAttribute('src', /^\/v1\/images\/[0-9a-f-]{36}\/file$/);
});

test('images are pasted and dropped into the text', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.keyboard.type('One');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Two');
  const data = await transfer(page);
  await editor.evaluate((dom, clipboardData) => {
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    // Firefox leaves files out of an event that a script makes.
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    dom.dispatchEvent(event);
  }, data);
  await expect(editor.locator('> *')).toHaveCount(4);
  await expect(editor.locator('p + figure')).toHaveCount(1);

  const first = (await editor.locator('p').first().boundingBox())!;
  const at = { clientX: first.x + 5, clientY: first.y + 3, bubbles: true, cancelable: true };
  await editor.dispatchEvent('dragover', { ...at, dataTransfer: data });
  await expect(page.locator('.nib-drop-line')).toBeVisible();
  await editor.dispatchEvent('drop', { ...at, dataTransfer: data });
  await expect(editor.locator('> *').first()).toHaveJSProperty('tagName', 'FIGURE');
  await expect(editor.locator('figure[data-state="ready"]')).toHaveCount(2);
  await expect(status).toHaveText('Saved');

  // Beside the text, the browser would open the file in place of the document.
  const isRefused = await page.locator('header').evaluate((header, dataTransfer) => {
    const event = { dataTransfer, bubbles: true, cancelable: true };
    return ['dragover', 'drop'].map((type) => !header.dispatchEvent(new DragEvent(type, event)));
  }, data);
  expect(isRefused).toEqual([true, true]);
  await expect(editor.locator('figure')).toHaveCount(2);
});

test('an image pasted into another document stays when the first is deleted', async ({ page }) => {
  const first = await newDocument(page);
  const { editor, status } = await openDocument(page, first);
  await editor.click();
  await add(page);
  await isShown(editor.locator('figure img'));
  await expect(status).toHaveText('Saved');
  // Until then its address is a preview, without the id.
  await page.reload();
  await isShown(editor.locator('figure img'));
  const src = await editor.locator('figure img').getAttribute('src');
  const id = /^\/v1\/images\/([0-9a-f-]{36})\/file$/.exec(src ?? '')?.[1];
  expect(id).toBeDefined();

  const second = await newDocument(page);
  await openDocument(page, second);
  await editor.click();
  await editor.evaluate((dom, html) => {
    const clipboardData = {
      files: [],
      types: ['text/html'],
      getData: (t: string) => (t === 'text/html' ? html : ''),
    };
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    dom.dispatchEvent(event);
  }, `<figure data-pm-slice="0 0 []"><img src="nib-image:${id}"></figure>`);
  await isShown(editor.locator('figure img'));
  await expect(status).toHaveText('Saved');

  await deleteForGood(first);
  await page.reload();
  await isShown(editor.locator('figure img'));
});

test('an upload that fails says so, and can be tried again or removed', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  const uploads = `${storageUrl}/**`;
  await page.route(uploads, (route) => route.abort());
  await editor.click();
  await add(page);
  await expect(editor.getByRole('status')).toHaveText(
    "The image wasn't uploaded. Check your connection and try again.",
  );
  await expect(status).toHaveText('Not saved');
  const warns = () =>
    page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await warns()).toBe(true);

  await page.unroute(uploads);
  // With the keyboard: up to the image, and Tab to its buttons.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(editor.locator('figure')).toHaveAttribute('data-state', 'ready');
  await expect(status).toHaveText('Saved');
  expect(await warns()).toBe(false);

  await editor.locator('p').last().click();
  await add(page, file(Buffer.from('%PDF-1.7'), 'application/pdf'));
  await expect(editor.getByRole('status').last()).toContainText("This file can't be shown.");
  await page.getByRole('button', { name: 'Remove image' }).click();
  await expect(editor.locator('figure')).toHaveCount(1);
  await expect(editor).toBeFocused();
  // Its type says PNG, but the server looks into the file.
  await add(page, file(Buffer.from('not an image at all')));
  await expect(editor.getByRole('status').last()).toContainText("This file can't be shown.");
});

test('an address without an image says so', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  const address = picker(page).getByLabel('Or its web address');
  await address.fill('a cat');
  await page.keyboard.press('Enter');
  await expect(picker(page).getByRole('alert')).toContainText('Enter the address of an image');
  // Our own server never asks for anything on its own network.
  await address.fill('http://127.0.0.1/cat.png');
  await page.keyboard.press('Enter');
  await expect(picker(page)).toHaveCount(0);
  await expect(editor.getByRole('status')).toHaveText('There is no image to get at this address.');
});

test('size, description, caption and a larger view, with the keyboard alone', async ({ page }) => {
  const { editor, status } = await openDocument(page, await newDocument(page));
  await editor.click();
  await add(page);
  await expect(editor.locator('figure')).toHaveAttribute('data-state', 'ready');
  const frame = editor.locator('.nib-image-frame');
  await page.keyboard.press('ArrowUp');
  await expect(editor.locator('figure')).toHaveClass(/ProseMirror-selectednode/);
  await page.keyboard.press('Tab');
  await expect(tool(page, 'Make smaller')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  const width = await frame.evaluate((one) => one.style.width);
  expect(width).toMatch(/^[678]0%$/);

  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
  await expect(tool(page, 'Describe image')).toBeFocused();
  await page.keyboard.press('Enter');
  const [form, picture] = await Promise.all(
    [page.getByRole('dialog', { name: 'Describe image' }), frame].map((one) => one.boundingBox()),
  );
  // What is described stays in sight.
  expect(form!.x).toBeGreaterThanOrEqual(picture!.x + picture!.width);
  await expect(page.getByLabel('What does the image show?')).toBeFocused();
  await page.keyboard.type('A green field');
  await page.keyboard.press('Enter');
  await expect(editor).toBeFocused();
  const image = editor.getByRole('img', { name: 'A green field' });
  await expect(image).toBeVisible();

  await page.keyboard.press('Tab');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(tool(page, 'View larger')).toBeFocused();
  await page.keyboard.press('Enter');
  const viewer = page.getByRole('dialog', { name: 'Image' });
  await expect(viewer.getByRole('img', { name: 'A green field' })).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'Close image' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(editor).toBeFocused();

  await page.keyboard.press('Tab');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Our field');
  await page.keyboard.press('Enter');
  await page.keyboard.type('After');
  const check = async () => {
    await expect(editor.locator('figcaption')).toHaveText('Our field');
    await expect(editor.locator('figure + p')).toHaveText('After');
    await expect(image).toBeVisible();
    await expect(frame).toHaveAttribute('style', `width: ${width};`);
  };
  await check();
  await expect(status).toHaveText('Saved');
  await page.reload();
  await check();
});

test('a side is dragged to make it smaller, and Esc gives up', async ({ page }) => {
  const { editor } = await openDocument(page, await newDocument(page));
  await editor.click();
  await add(page);
  const frame = editor.locator('.nib-image-frame');
  await expect(editor.locator('figure')).toHaveAttribute('data-state', 'ready');
  const drag = async (by: number) => {
    const box = (await frame.boundingBox())!;
    await page.mouse.move(box.x + box.width - 6, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 6 + by, box.y + box.height / 2, { steps: 4 });
    return box.width;
  };
  const before = await drag(-100);
  await page.mouse.up();
  await expect
    .poll(async () => Math.round((await frame.boundingBox())!.width))
    .toBe(Math.round(before) - 100);
  const width = await frame.evaluate((one) => one.style.width);
  await drag(60);
  expect(await frame.evaluate((one) => one.style.width)).not.toBe(width);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await frame.evaluate((one) => one.style.width)).toBe(width);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(frame).not.toHaveAttribute('data-sized');
});

test('someone else sees it as soon as it is uploaded, and can read it only', async ({
  page,
  browser,
}) => {
  const id = await newDocument(page);
  const { editor } = await openDocument(page, id);
  const otherPage = await otherBrowser(page, browser);
  const { editor: other } = await openDocument(otherPage, id);
  let go = () => {};
  const waits = new Promise<void>((done) => (go = done));
  await page.route(`${storageUrl}/**`, async (route) => {
    await waits;
    await route.continue();
  });
  await editor.click();
  await add(page);
  await expect(editor.getByRole('status')).toHaveText('Uploading…');
  await expect(other.getByRole('status')).toHaveText("This image isn't uploaded yet.");
  go();
  await expect(editor.locator('figure')).toHaveAttribute('data-state', 'ready');
  await isShown(other.locator('figure img'));
  await expect(other.locator('figure')).toHaveAttribute('data-state', 'ready');

  await trash(page, id);
  await otherPage.reload();
  const view = otherPage.getByRole('button', { name: /^View larger/ });
  await view.focus();
  await otherPage.keyboard.press('Enter');
  const viewer = otherPage.getByRole('dialog', { name: 'Image' });
  await expect(viewer).toBeVisible();
  await viewer.getByRole('button', { name: 'Close image' }).click();
  await expect(view).toBeFocused();
  await expect(otherPage.getByRole('toolbar')).toHaveCount(0);
  await otherPage.context().close();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('the question and the tools fit, and are large enough', async ({ page }) => {
    const { editor } = await openDocument(page, await newDocument(page));
    await editor.tap();
    await page.keyboard.type('/image');
    await page.keyboard.press('Enter');
    const fits = async (locator: Locator) => {
      await expect(locator).toBeVisible();
      const box = (await locator.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      for (const button of await locator.getByRole('button').all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    };
    await fits(picker(page));
    const first = picker(page).getByRole('button', { name: 'Choose from this device' });
    await expect(first).toBeFocused();
    const chosen = page.waitForEvent('filechooser');
    await picker(page).getByRole('button', { name: 'Choose from this device' }).tap();
    await (await chosen).setFiles(file(png(900, 300)));
    await expect(editor.locator('figure')).toHaveAttribute('data-state', 'ready');
    await editor.locator('figure img').tap();
    const tools = page.getByRole('toolbar', { name: 'Image' });
    await fits(tools);
    // All in one row.
    expect((await tools.boundingBox())!.height).toBeLessThan(60);
    await tool(page, 'Describe image').tap();
    await fits(page.getByRole('dialog', { name: 'Describe image' }));
    const sideways = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    });
    expect(sideways).toBe(0);
  });
});
