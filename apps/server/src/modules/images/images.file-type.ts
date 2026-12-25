import type { ImageType } from '@nib0/contracts';

/** Enough to know every kind of image. */
const START_LENGTH = 16;

const SIGNATURES: readonly { type: ImageType; fits: (text: string) => boolean }[] = [
  { type: 'image/png', fits: (text) => text.startsWith('\x89PNG\r\n\x1a\n') },
  { type: 'image/jpeg', fits: (text) => text.startsWith('\xff\xd8\xff') },
  { type: 'image/gif', fits: (text) => /^GIF8[79]a/.test(text) },
  { type: 'image/webp', fits: (text) => /^RIFF[^]{4}WEBPVP8/.test(text) },
];

/** What a file really is, from its first bytes. A name or a header can say anything. */
const findImageType = (start: Uint8Array): ImageType | undefined => {
  const text = Buffer.from(start.subarray(0, START_LENGTH)).toString('latin1');
  return SIGNATURES.find(({ fits }) => fits(text))?.type;
};

export { findImageType, START_LENGTH };
