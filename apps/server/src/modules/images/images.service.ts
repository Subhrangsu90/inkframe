import {
  MAX_IMAGE_BYTES,
  type CopyImageBody,
  type CreateImageBody,
  type Image,
  type ImageUpload,
  type LinkedImages,
  type LinkImagesBody,
} from '@nib0/contracts';
import { z } from 'zod';
import { withUser, type Db } from '../../common/config/db';
import type { Storage } from '../../common/config/storage';
import ApiError from '../../common/utils/api-error';
import { fetchPublic } from '../../common/utils/fetch-public';
import { log } from '../../common/utils/logger';
import type { DocumentsService } from '../documents/documents.service';
import { findImageType, START_LENGTH } from './images.file-type';
import * as repository from './images.repository';
import type { ImageRow } from './images.repository';

const NOT_FOUND = 'This image does not exist.';

const toImage = ({ id, type }: ImageRow): Image => ({ id, uploaded: type !== null });

interface ImagesOptions {
  db: Db;
  documents: Pick<DocumentsService, 'findToEdit'>;
  /** Without it, every request for an image answers that images aren't available. */
  storage?: Storage;
  /** Gets a file from the web. */
  fetchFile?: (address: string) => Promise<Uint8Array<ArrayBuffer>>;
}

const fetchImage = (address: string) =>
  fetchPublic(address, { maxBytes: MAX_IMAGE_BYTES, accept: 'image/*' });

/**
 * Images in documents (product plan, 4.11). The browser sends a file directly to the
 * storage. An image can be opened once its file is there and was found to be one.
 */
const createImagesService = ({ db, documents, storage, fetchFile = fetchImage }: ImagesOptions) => {
  const useStorage = (): Storage => {
    if (!storage) throw ApiError.unavailable('Images are not available right now.');
    return storage;
  };

  const find = async (userId: string, id: string): Promise<ImageRow> => {
    if (!z.uuid().safeParse(id).success) throw ApiError.notFound(NOT_FOUND);
    const row = await withUser(db, userId, (tx) => repository.findById(tx, id));
    if (!row) throw ApiError.notFound(NOT_FOUND);
    return row;
  };

  /** The row for a new image, or the one an earlier try made. */
  const start = async (userId: string, documentId: string, id: string): Promise<ImageRow> => {
    const row = await withUser(db, userId, async (tx) => {
      const isNew = await repository.insert(tx, {
        id,
        ownerId: userId,
        storageKey: `images/${id}`,
      });
      if (isNew) await repository.show(tx, documentId, id);
      else if (!(await repository.findShown(tx, documentId, [id])).length) return undefined;
      return repository.findById(tx, id);
    });
    // The id belongs to someone else's image, or to one in another document.
    if (row?.ownerId !== userId) throw ApiError.conflict('This image id is already used.');
    return row;
  };

  const finish = async (
    userId: string,
    row: ImageRow,
    file: { start: Uint8Array; size: number },
  ): Promise<Image> => {
    const type = findImageType(file.start);
    if (!type || file.size > MAX_IMAGE_BYTES) {
      throw new ApiError(400, 'not_an_image', 'This file is not an image nib0 can show.');
    }
    await withUser(db, userId, (tx) =>
      repository.setChecked(tx, row.id, { type, size: file.size }),
    );
    return { id: row.id, uploaded: true };
  };

  return {
    /** Repeating it gives a new address, until the file is there. */
    create: async (
      userId: string,
      documentId: string,
      { id, type, size }: CreateImageBody,
    ): Promise<ImageUpload> => {
      const files = useStorage();
      const { documentId: found } = await documents.findToEdit(userId, documentId);
      const row = await start(userId, found, id);
      if (row.type) throw ApiError.conflict('This image is already there.', 'already_uploaded');
      return files.uploadAddress(row.storageKey, { type, size });
    },

    /** Checks the file the browser has sent. Repeating it changes nothing. */
    finish: async (userId: string, id: string): Promise<Image> => {
      const files = useStorage();
      const row = await find(userId, id);
      if (row.type) return toImage(row);
      if (row.ownerId !== userId) throw ApiError.notFound(NOT_FOUND);
      const file = await files.readStart(row.storageKey, START_LENGTH);
      if (!file) throw ApiError.conflict('The file has not arrived.', 'not_uploaded');
      try {
        return await finish(userId, row, file);
      } catch (error) {
        // What is not an image doesn't stay in the storage.
        if (error instanceof ApiError) await files.remove(row.storageKey);
        throw error;
      }
    },

    /** Gets an image from the web, so that readers never ask another website for it. */
    copy: async (
      userId: string,
      documentId: string,
      { id, address }: CopyImageBody,
    ): Promise<Image> => {
      const files = useStorage();
      const { documentId: found } = await documents.findToEdit(userId, documentId);
      const row = await start(userId, found, id);
      if (row.type) return toImage(row);
      let file: Uint8Array<ArrayBuffer>;
      try {
        file = await fetchFile(address);
      } catch {
        // The reason could tell what is reachable from here, so nobody is told.
        log.info('image could not be copied from the web');
        throw new ApiError(400, 'not_reachable', 'There is no image nib0 can get at this address.');
      }
      const type = findImageType(file);
      if (type) await files.put(row.storageKey, file, type);
      return finish(userId, row, { start: file, size: file.length });
    },

    /**
     * Images that were pasted from other documents. Answers with those the document
     * shows now. The others don't exist, or this person can't open them.
     */
    link: async (
      userId: string,
      documentId: string,
      { imageIds }: LinkImagesBody,
    ): Promise<LinkedImages> => {
      const { documentId: found } = await documents.findToEdit(userId, documentId);
      const shown = await withUser(db, userId, async (tx) => {
        await repository.showReadable(tx, found, imageIds);
        return repository.findShown(tx, found, imageIds);
      });
      return { imageIds: shown };
    },

    open: async (userId: string, id: string): Promise<Image> => toImage(await find(userId, id)),

    /** Where the file is, for some minutes. */
    file: async (userId: string, id: string): Promise<string> => {
      const files = useStorage();
      const row = await find(userId, id);
      if (!row.type) throw ApiError.notFound('This image is not uploaded yet.');
      return files.downloadAddress(row.storageKey, row.type);
    },
  };
};

type ImagesService = ReturnType<typeof createImagesService>;

export { createImagesService };
export type { ImagesService };
