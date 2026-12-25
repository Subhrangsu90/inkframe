import { IMAGE_WIDTH } from '@nib0-ui/model';
import { COPY_FROM } from '../image/pasted-images';
import { toPoints } from './text-looks';

/** The width of the text on a page of nib0: A4 with an inch on each side, in points. */
const TEXT_WIDTH = 451;

/** Google keeps the pictures of a document here. Any other address could tell who pastes. */
const isGoogle = (src: string) =>
  /^https:\/\/[a-z0-9-]+\.(?:googleusercontent|google)\.com\//.test(src);

/**
 * Pictures are in the lines of the text there, and blocks in nib0. One after some text
 * goes below its paragraph, so that the text stays together.
 */
export function readImages(body: HTMLElement, isDocs: boolean): void {
  const doc = body.ownerDocument;
  /** The last picture put below a block. The next one goes after it. */
  const below = new Map<Element, Element>();
  for (const picture of body.querySelectorAll('img')) {
    const src = picture.getAttribute('src') ?? '';
    const block = picture.closest('p, h1, h2, h3, h4, h5, h6');
    // Word names files on the computer, which a page can't read.
    if (/^data:image\//.test(src) || (isDocs && isGoogle(src))) {
      const image = doc.createElement('img');
      image.setAttribute(COPY_FROM, src);
      image.alt = picture.alt;
      const width = toPoints(picture.style.width || `${picture.getAttribute('width')}px`);
      // In a cell the page's width says nothing.
      if (width && !picture.closest('td, th')) {
        const part = Math.round((width / TEXT_WIDTH) * 1000) / 10;
        image.dataset['width'] = String(Math.max(IMAGE_WIDTH.min, Math.min(part, IMAGE_WIDTH.max)));
      }
      if (block) {
        const before = doc.createRange();
        before.setStart(block, 0);
        before.setEndBefore(picture);
        if (before.toString().trim()) {
          (below.get(block) ?? block).after(image);
          below.set(block, image);
        } else block.before(image);
      } else picture.before(image);
      picture.remove();
      if (block && !block.textContent!.trim() && !block.querySelector('img')) block.remove();
    } else picture.remove();
  }
}
