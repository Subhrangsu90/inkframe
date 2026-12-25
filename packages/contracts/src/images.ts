import * as z from 'zod/mini';

/** The kinds of files browsers and Word can both show. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;
export const ImageType = z.enum(IMAGE_TYPES);
export type ImageType = z.infer<typeof ImageType>;

/** 10 MB (product plan, section 4.11). */
export const MAX_IMAGE_BYTES = 10_000_000;

/** An image without its file. */
export const Image = z.object({
  id: z.uuid(),
  /** False while its file is on the way. Only then can the file be sent. */
  uploaded: z.boolean(),
});
export type Image = z.infer<typeof Image>;

/** The app makes the id, so that the image is in the text before it is on the server. */
const ImageId = z.uuid().check(z.toLowerCase());

/** `POST /v1/documents/:id/images`. Repeating it with the same id gives a new address. */
export const CreateImageBody = z.object({
  id: ImageId,
  type: ImageType,
  size: z.int().check(z.minimum(1), z.maximum(MAX_IMAGE_BYTES)),
});
export type CreateImageBody = z.infer<typeof CreateImageBody>;

/** Where to send the file, with a `PUT` and exactly these headers. */
export const ImageUpload = z.object({
  url: z.url(),
  headers: z.record(z.string(), z.string()),
});
export type ImageUpload = z.infer<typeof ImageUpload>;

/** `POST /v1/documents/:id/images/copy`: the server gets the image from the web. */
export const CopyImageBody = z.object({
  id: ImageId,
  address: z.url({ protocol: /^https?$/ }).check(z.maxLength(2000)),
});
export type CopyImageBody = z.infer<typeof CopyImageBody>;
