import {
  Image,
  IMAGE_TYPES,
  ImageUpload,
  LinkedImages,
  MAX_IMAGE_BYTES,
  type ImageType,
} from '@nib0/contracts';
import { ImageStoreError, type ImageProblem, type ImageStore } from '@nib0-ui/editor/core';
import { ApiError, callApi } from '../api';

const problems: Partial<Record<string, ImageProblem>> = {
  not_an_image: 'wrong_type',
  not_reachable: 'not_reachable',
};

/** Says what went wrong in the editor's words. */
const translate = (error: unknown): never => {
  throw new ImageStoreError((error instanceof ApiError && problems[error.code]) || 'failed');
};

/**
 * Sends the file to the storage. `fetch` can't say how far it is. A 412 means that an
 * earlier try has arrived, though its answer got lost.
 */
const put = (
  { url, headers }: ImageUpload,
  file: Blob,
  { signal, onProgress }: Parameters<ImageStore['upload']>[2],
): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const failed = () => reject(new Error('The file was not sent.'));
    request.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.addEventListener('progress', ({ loaded, total }) => {
      if (total) onProgress(loaded / total);
    });
    request.addEventListener('load', () =>
      request.status === 200 || request.status === 412 ? resolve() : failed(),
    );
    for (const type of ['error', 'abort', 'timeout']) request.addEventListener(type, failed);
    signal.addEventListener('abort', () => request.abort(), { once: true });
    request.send(file);
  });

/** Images of one document, on nib0's server. Nothing about them is kept in the browser. */
export const createImageStore = (documentId: string): ImageStore => ({
  types: IMAGE_TYPES,
  maxBytes: MAX_IMAGE_BYTES,

  url: (id) => `/v1/images/${id}/file`,

  isReady: async (id) => {
    try {
      return Image.parse(await callApi('GET', `/v1/images/${id}`)).uploaded;
    } catch (error) {
      // The other person's browser hasn't told the server about it yet.
      if (error instanceof ApiError && error.status === 404) return false;
      throw error;
    }
  },

  upload: async (id, file, options) => {
    try {
      const type = file.type as ImageType;
      const body = { id, type, size: file.size };
      const path = `/v1/documents/${documentId}/images`;
      await put(ImageUpload.parse(await callApi('POST', path, body)), file, options);
      await callApi('POST', `/v1/images/${id}/uploaded`);
    } catch (error) {
      // An earlier try did all of it.
      if (error instanceof ApiError && error.code === 'already_uploaded') return;
      translate(error);
    }
  },

  link: async (imageIds) => {
    try {
      const path = `/v1/documents/${documentId}/images/link`;
      return LinkedImages.parse(await callApi('POST', path, { imageIds })).imageIds;
    } catch (error) {
      // The person may not change this document any more. Asking again is no use.
      if (error instanceof ApiError && error.status === 404) return [];
      throw error;
    }
  },

  copy: async (id, address) => {
    try {
      await callApi('POST', `/v1/documents/${documentId}/images/copy`, { id, address });
    } catch (error) {
      translate(error);
    }
  },
});
