import type { AttributeSpec, NodeSpec } from 'prosemirror-model';

const PREFIX = 'nib-image:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** How wide an image can be, as parts of 100 of the text around it. */
export const IMAGE_WIDTH = { min: 10, max: 100 } as const;
/** Long enough for a careful description, and as in the field for it. */
export const MAX_ALT_LENGTH = 1000;
/** More than any image file has. */
const MAX_PIXELS = 100_000;

/** What a document stores for an uploaded image: `nib-image:<id>`, never an address. */
export const toImageSource = (id: string): string => PREFIX + id;

/** The id in an image's `src`, or null when it isn't one of nib0's. */
export const toImageId = (src: unknown): string | null => {
  if (typeof src !== 'string' || !src.startsWith(PREFIX)) return null;
  const id = src.slice(PREFIX.length);
  return UUID.test(id) ? id : null;
};

const isWidth = (value: unknown): value is number =>
  typeof value === 'number' && value >= IMAGE_WIDTH.min && value <= IMAGE_WIDTH.max;
const isPixels = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) > 0 && Number(value) <= MAX_PIXELS;
const isAlt = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_ALT_LENGTH;

/** Null is not set. Yjs stores nothing for it. */
const nullOr = (isKnown: (value: unknown) => boolean): AttributeSpec => ({
  default: null,
  validate: (value) => {
    if (value !== null && !isKnown(value)) throw new RangeError('Not a value an image can have.');
  },
});

/** The parts of an HTML element used here. This package also runs on the server, without a DOM. */
interface HtmlElement {
  getAttribute(name: string): string | null;
  querySelector(selector: string): HtmlElement | null;
}

const readImage = (image: HtmlElement) => {
  const src = image.getAttribute('src');
  // Images from other pages would tell their server who reads the document.
  if (!toImageId(src)) return false;
  const width = Number(image.getAttribute('data-width'));
  const [pixelWidth, pixelHeight] = ['width', 'height'].map((name) =>
    Number(image.getAttribute(name)),
  );
  const isMeasured = isPixels(pixelWidth) && isPixels(pixelHeight);
  return {
    src,
    alt: image.getAttribute('alt')?.slice(0, MAX_ALT_LENGTH) || null,
    width: isWidth(width) ? width : null,
    pixel_width: isMeasured ? pixelWidth : null,
    pixel_height: isMeasured ? pixelHeight : null,
  };
};

/**
 * An uploaded image. The file is on the server, and only its id is in the document.
 * It can hold several captions, though the editor adds one: two people can add one at
 * the same time, and the Yjs binding deletes a block that isn't valid.
 */
export const image: NodeSpec = {
  group: 'block',
  content: 'caption*',
  isolating: true,
  draggable: true,
  attrs: {
    src: {
      validate: (src) => {
        if (!toImageId(src)) throw new RangeError('Not an image of nib0.');
      },
    },
    /** What someone who can't see it should know. Null when nobody wrote that yet. */
    alt: nullOr(isAlt),
    /** In parts of 100 of the text's width. Null is its own size, or less if it doesn't fit. */
    width: nullOr(isWidth),
    /** The size of the file, so that the page doesn't jump while it loads. */
    pixel_width: nullOr(isPixels),
    pixel_height: nullOr(isPixels),
  },
  parseDOM: [
    {
      tag: 'figure',
      getAttrs: (figure: HtmlElement) => {
        const image = figure.querySelector(':scope > img');
        // The captions are in the element beside it, or the image would be read twice.
        return image && figure.querySelector(':scope > div') ? readImage(image) : false;
      },
      contentElement: ':scope > div',
    },
    { tag: 'img[src]', getAttrs: readImage },
  ],
  toDOM: ({ attrs: { src, alt, width, pixel_width, pixel_height } }) => [
    'figure',
    [
      'img',
      {
        src: toImageId(src) ? src : '',
        alt: isAlt(alt) ? alt : '',
        ...(isWidth(width) && { 'data-width': width, style: `width: ${width}%` }),
        ...(isPixels(pixel_width) && { width: pixel_width }),
        ...(isPixels(pixel_height) && { height: pixel_height }),
      },
    ],
    ['div', 0],
  ],
};

/** The text below an image. */
export const caption: NodeSpec = {
  content: 'inline*',
  defining: true,
  parseDOM: [{ tag: 'figcaption', context: 'image/' }],
  toDOM: () => ['figcaption', 0],
};
