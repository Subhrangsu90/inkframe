/**
 * Where images are kept. The app gives one to `images(store)`, so that the editor
 * knows nothing about a server. The document holds only the ids.
 */
export interface ImageStore {
  /** The types of files it takes, such as `image/png`. */
  readonly types: readonly string[];
  readonly maxBytes: number;
  /** The address of an image. It may send the browser on to another one. */
  url(id: string): string;
  /** Whether the file is there. False while someone else still sends it. */
  isReady(id: string): Promise<boolean>;
  /** The editor makes the id. Called again with the same id when the person tries again. */
  upload(id: string, file: Blob, options: UploadOptions): Promise<void>;
  /** Gets an image from the web and keeps it under this id. */
  copy(id: string, address: string, options: { signal: AbortSignal }): Promise<void>;
  /**
   * Images that were pasted from other documents. The store keeps them for this one
   * too, so that they stay when the other is deleted. Returns those it could.
   */
  link(ids: string[]): Promise<string[]>;
}

export interface UploadOptions {
  readonly signal: AbortSignal;
  /** From 0 to 1. */
  readonly onProgress: (part: number) => void;
}

/**
 * - `wrong_type`: the file is not an image that can be shown.
 * - `too_large`: it is larger than `maxBytes`.
 * - `not_reachable`: there is no image at the address.
 * - `failed`: anything else, such as no connection. Trying again can help.
 */
export type ImageProblem = 'wrong_type' | 'too_large' | 'not_reachable' | 'failed';

/** What a store throws to say what went wrong. Any other error counts as `failed`. */
export class ImageStoreError extends Error {
  override readonly name = 'ImageStoreError';

  constructor(readonly problem: ImageProblem) {
    super(problem);
  }
}
